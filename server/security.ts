import crypto from 'crypto';
import type express from 'express';
import { RolePermissionMatrix, UserRecord, UserRole } from './types.ts';

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

export function getSigningSecret(): string {
  const configured = process.env.SESSION_SIGNING_SECRET?.trim();
  if (configured && configured.length >= 32) {
    return configured;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('FATAL: SESSION_SIGNING_SECRET (>= 32 chars) is required in production.');
  }
  return configured || EPHEMERAL_FALLBACK_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function isSecureRequest(req: express.Request): boolean {
  if (req.secure) return true;
  const fwdProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  if (fwdProto.includes('https')) return true;
  if (process.env.FORCE_SECURE_COOKIES === 'true') return true;
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_INSECURE_LOCAL_HTTP !== 'true') {
    return true;
  }
  return false;
}

export function parseCookies(cookieHeader?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  cookieHeader.split(';').forEach((pair) => {
    const idx = pair.indexOf('=');
    if (idx > 0) {
      const key = pair.slice(0, idx).trim();
      const val = pair.slice(idx + 1).trim();
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  });
  return result;
}

export function buildCookieHeader(
  name: string,
  value: string,
  opts: { httpOnly: boolean; maxAgeSeconds: number; secure: boolean; sameSite?: 'Lax' | 'Strict' | 'None' }
): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    `SameSite=${opts.sameSite || 'Lax'}`,
    `Max-Age=${Math.max(0, Math.floor(opts.maxAgeSeconds))}`,
  ];
  if (opts.httpOnly) parts.push('HttpOnly');
  if (opts.secure) parts.push('Secure');
  return parts.join('; ');
}

export function resolveCookieSameSite(req: express.Request, secure: boolean): 'Lax' | 'None' {
  if (!secure) return 'Lax';
  const fetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  const fetchDest = String(req.headers['sec-fetch-dest'] || '').toLowerCase();
  const referer = String(req.headers['referer'] || '').toLowerCase();
  if (fetchSite === 'cross-site' || fetchDest === 'iframe' || referer.includes('aistudio.google.com')) {
    return 'None';
  }
  return 'Lax';
}

export function setAuthCookies(
  req: express.Request,
  res: express.Response,
  rawSessionToken: string,
  csrfToken: string,
  maxAgeSeconds = 604800
): void {
  const secure = isSecureRequest(req);
  const sameSite = resolveCookieSameSite(req, secure);
  res.setHeader('Set-Cookie', [
    buildCookieHeader('stmichael_sid', rawSessionToken, {
      httpOnly: true,
      maxAgeSeconds,
      secure,
      sameSite,
    }),
    buildCookieHeader('stmichael_csrf', csrfToken, {
      httpOnly: false,
      maxAgeSeconds,
      secure,
      sameSite,
    }),
  ]);
}

export function clearAuthCookies(req: express.Request, res: express.Response): void {
  const secure = isSecureRequest(req);
  const sameSite = resolveCookieSameSite(req, secure);
  res.setHeader('Set-Cookie', [
    buildCookieHeader('stmichael_sid', '', { httpOnly: true, maxAgeSeconds: 0, secure, sameSite }),
    buildCookieHeader('stmichael_csrf', '', { httpOnly: false, maxAgeSeconds: 0, secure, sameSite }),
  ]);
}

export function setCsrfOnlyCookie(req: express.Request, res: express.Response, csrfToken: string): void {
  const secure = isSecureRequest(req);
  const sameSite = resolveCookieSameSite(req, secure);
  res.setHeader(
    'Set-Cookie',
    buildCookieHeader('stmichael_csrf', csrfToken, {
      httpOnly: false,
      maxAgeSeconds: 604800,
      secure,
      sameSite,
    })
  );
}

// Sliding-window rate limiter
interface RateBucket {
  timestamps: number[];
}

export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, RateBucket>();
  private checkCount = 0;

  check(key: string, maxRequests: number, windowMs: number): { allowed: boolean; retryAfterSec: number } {
    const now = Date.now();
    const cutoff = now - windowMs;
    this.checkCount++;
    if (this.checkCount % 250 === 0 && this.buckets.size > 500) {
      for (const [k, b] of this.buckets.entries()) {
        if (b.timestamps.length === 0 || b.timestamps[b.timestamps.length - 1] <= cutoff) {
          this.buckets.delete(k);
        }
      }
    }

    const bucket = this.buckets.get(key) || { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

    if (bucket.timestamps.length >= maxRequests) {
      const oldest = bucket.timestamps[0] || now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      this.buckets.set(key, bucket);
      return { allowed: false, retryAfterSec };
    }

    bucket.timestamps.push(now);
    this.buckets.set(key, bucket);
    return { allowed: true, retryAfterSec: 0 };
  }

  middleware(bucketName: string, maxRequests: number, windowMs: number, keyBy?: (req: express.Request) => string) {
    return (req: express.Request, res: express.Response, next: express.NextFunction) => {
      const ip = String(req.headers['x-forwarded-for'] || req.ip || 'unknown').split(',')[0].trim();
      const extra = keyBy ? keyBy(req) : '';
      const key = `${bucketName}:${ip}:${extra}`;
      const result = this.check(key, maxRequests, windowMs);
      if (!result.allowed) {
        res.setHeader('Retry-After', String(result.retryAfterSec));
        return res.status(429).json({
          success: false,
          code: 'RATE_LIMITED',
          message: `Too many requests. Please try again in ${result.retryAfterSec} seconds.`,
        });
      }
      next();
    };
  }

  clear(): void {
    this.buckets.clear();
  }
}

export const rateLimiter = new SlidingWindowRateLimiter();

// Age & Minor Safeguarding Helper
export function calculateAgeYears(dateOfBirth?: string): number | null {
  if (!dateOfBirth || !/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)) return null;
  const dob = new Date(`${dateOfBirth}T00:00:00Z`);
  if (Number.isNaN(dob.getTime())) return null;
  const now = new Date();
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const m = now.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < dob.getUTCDate())) {
    age--;
  }
  return age;
}

export function isUserMinor(user: Partial<UserRecord>): boolean {
  if (typeof user.isMinor === 'boolean') return user.isMinor;
  const age = calculateAgeYears(user.dateOfBirth);
  return age !== null ? age < 18 : false;
}

// Strict PII, password, token, and confessor scrubber for Audit Logs
export function scrubAuditText(input: string): string {
  if (!input) return '';
  let text = String(input);
  // Mask JWTs, bearer tokens, reset tokens, password key-value pairs, API keys
  text = text.replace(/(password|passwd|pwd|secret|token|apikey|api_key|bearer|sid|csrf)\s*[:=]\s*[^\s,;]+/gi, '$1=[REDACTED]');
  text = text.replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_KEY]');
  text = text.replace(/\b[A-Za-z0-9\-_]{32,}\.[A-Za-z0-9\-_]{16,}\.[A-Za-z0-9\-_]{16,}\b/g, '[REDACTED_JWT]');
  // Ensure spiritual father / confessor counseling notes never leak into audit logs
  text = text.replace(/(spiritual\s*father|confessor|የንስሐ\s*አባት|qeesii\s*gaabbii)\s*[:=]\s*[^,;|\n]+/gi, '$1=[CONFIDENTIAL]');
  return text.slice(0, 500);
}

export function sanitizeUserBase(u: UserRecord) {
  const {
    passwordHash: _ph,
    failedLoginAttempts: _fl,
    ...rest
  } = u;
  return rest;
}

export function sanitizeUserForCaller(
  u: UserRecord,
  caller: { id: string; role: UserRole; canViewPastoralFields?: boolean },
  rolePermissions?: Record<UserRole, RolePermissionMatrix>
) {
  const safe = sanitizeUserBase(u);
  const isOwner = caller.id === u.id;
  const matrixPerm = rolePermissions?.[caller.role]?.canViewPastoralFields === true;
  const explicitlyAuthorized =
    caller.role === 'SYSTEM_ADMIN' || caller.canViewPastoralFields === true || matrixPerm;

  if (!isOwner && !explicitlyAuthorized) {
    // Protect baptism status & spiritual father from unauthorized roles
    delete safe.spiritualFather;
    delete safe.baptismStatus;
  }
  return safe;
}

// Upload validation: allowlist of MIME types, file extensions, magic bytes, and size limits
export interface UploadRule {
  allowedExtensions: string[];
  maxBytes: number;
  category: 'IMAGE' | 'DOCUMENT' | 'AUDIO' | 'VIDEO';
}

export const UPLOAD_ALLOWLIST: Record<string, UploadRule> = {
  'application/pdf': { allowedExtensions: ['.pdf'], maxBytes: 15 * 1024 * 1024, category: 'DOCUMENT' },
  'image/png': { allowedExtensions: ['.png'], maxBytes: 5 * 1024 * 1024, category: 'IMAGE' },
  'image/jpeg': { allowedExtensions: ['.jpg', '.jpeg'], maxBytes: 5 * 1024 * 1024, category: 'IMAGE' },
  'image/webp': { allowedExtensions: ['.webp'], maxBytes: 5 * 1024 * 1024, category: 'IMAGE' },
  'image/gif': { allowedExtensions: ['.gif'], maxBytes: 5 * 1024 * 1024, category: 'IMAGE' },
  'audio/mpeg': { allowedExtensions: ['.mp3'], maxBytes: 18 * 1024 * 1024, category: 'AUDIO' },
  'audio/mp3': { allowedExtensions: ['.mp3'], maxBytes: 18 * 1024 * 1024, category: 'AUDIO' },
  'audio/mp4': { allowedExtensions: ['.m4a', '.mp4'], maxBytes: 18 * 1024 * 1024, category: 'AUDIO' },
  'audio/x-m4a': { allowedExtensions: ['.m4a'], maxBytes: 18 * 1024 * 1024, category: 'AUDIO' },
  'video/mp4': { allowedExtensions: ['.mp4'], maxBytes: 20 * 1024 * 1024, category: 'VIDEO' },
};

export function verifyMagicBytes(mimeType: string, buf: Buffer): boolean {
  if (buf.length < 4) return false;
  switch (mimeType) {
    case 'application/pdf':
      return buf.subarray(0, 4).toString('ascii') === '%PDF';
    case 'image/png':
      return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    case 'image/jpeg':
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    case 'image/gif':
      return buf.subarray(0, 3).toString('ascii') === 'GIF';
    case 'image/webp':
      return buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
    case 'audio/mpeg':
    case 'audio/mp3':
      return (
        buf.subarray(0, 3).toString('ascii') === 'ID3' ||
        (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)
      );
    case 'audio/mp4':
    case 'audio/x-m4a':
    case 'video/mp4':
      return buf.length >= 8 && buf.subarray(4, 8).toString('ascii') === 'ftyp';
    default:
      return false;
  }
}

// Expiring HMAC signed download URLs
export function signFileDownloadUrl(fileId: string, ttlSeconds = 900): { exp: number; sig: string; url: string } {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${fileId}:${exp}`;
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(payload).digest('hex');
  return {
    exp,
    sig,
    url: `/api/v1/files/${encodeURIComponent(fileId)}?exp=${exp}&sig=${sig}`,
  };
}

export function verifyFileSignature(fileId: string, expRaw: string, sigRaw: string): boolean {
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  if (!sigRaw || sigRaw.length !== 64) return false;
  const payload = `${fileId}:${exp}`;
  const expected = crypto.createHmac('sha256', getSigningSecret()).update(payload).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(sigRaw, 'hex'));
  } catch {
    return false;
  }
}

export function sanitizeUploadErrorUrl(rawUrl: string): string {
  const s = String(rawUrl || '').trim();
  if (!s) return '';
  if (s.startsWith('/') && !s.startsWith('//')) return s;
  try {
    const parsed = new URL(s);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
  } catch {
    return '';
  }
  return '';
}

export function isSafeUrl(rawUrl: string | undefined | null): boolean {
  const s = String(rawUrl ?? '').trim();
  if (!s) return true;
  if (s.startsWith('/') && !s.startsWith('//')) return true;
  try {
    const parsed = new URL(s);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

// Prevent CWE-1236 CSV formula injection in spreadsheet exports
export function escapeCsvCell(value: string | number | boolean | undefined | null): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}
