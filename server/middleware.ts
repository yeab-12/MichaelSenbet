import crypto from 'crypto';
import type express from 'express';
import { repo } from './db/repository.ts';
import {
  clearAuthCookies,
  parseCookies,
  sanitizeUserForCaller,
  setAuthCookies,
  sha256Hex,
} from './security.ts';
import { SessionEntry, UserRecord, UserRole, UserStatus } from './types.ts';

export const GUEST_USER = {
  id: 'guest',
  name: 'Public Visitor (እንግዳ)',
  email: 'guest@stmichael.org',
  role: 'PUBLIC' as UserRole,
  status: 'ACTIVE' as UserStatus,
  createdAt: new Date().toISOString(),
};

export interface AuthContext {
  user: ReturnType<typeof sanitizeUserForCaller>;
  rawUser?: UserRecord;
  session?: SessionEntry;
  sidHash?: string;
}

export function getAuthContext(req: express.Request): AuthContext {
  const cookies = parseCookies(req.headers.cookie);
  const rawSid = cookies['stmichael_sid'];
  if (!rawSid) return { user: GUEST_USER };

  const sidHash = sha256Hex(rawSid);
  const entry = repo.data.sessions[sidHash];
  if (!entry) return { user: GUEST_USER };

  if (new Date(entry.expiresAt).getTime() <= Date.now()) {
    delete repo.data.sessions[sidHash];
    return { user: GUEST_USER };
  }

  if (entry.userId === 'guest') return { user: GUEST_USER };
  const matched = repo.data.users.find((u) => u.id === entry.userId && u.status === 'ACTIVE');
  if (!matched) return { user: GUEST_USER };

  entry.lastActiveAt = new Date().toISOString();
  const effectiveRole = entry.roleOverride || matched.role;
  const safe = sanitizeUserForCaller(
    matched,
    {
      id: matched.id,
      role: effectiveRole,
      canViewPastoralFields: matched.canViewPastoralFields,
    },
    repo.data.rolePermissions
  );
  if (entry.roleOverride) {
    safe.role = entry.roleOverride;
  }

  return { user: safe, rawUser: matched, session: entry, sidHash };
}

export function getRequestUser(req: express.Request) {
  return getAuthContext(req).user;
}

export function createSessionForUser(
  req: express.Request,
  res: express.Response,
  userId: string,
  roleOverride?: UserRole,
  options?: { deferSave?: boolean }
): { csrfToken: string; expiresAt: string } {
  const rawSid = crypto.randomBytes(32).toString('hex');
  const sidHash = sha256Hex(rawSid);
  const csrfToken = crypto.randomBytes(24).toString('hex');
  const ttlSeconds = 7 * 24 * 60 * 60;
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();

  repo.data.sessions[sidHash] = {
    sidHash,
    userId,
    roleOverride,
    csrfToken,
    userAgent: String(req.headers['user-agent'] || 'Unknown Browser').slice(0, 180),
    createdAt: new Date().toISOString(),
    lastActiveAt: new Date().toISOString(),
    expiresAt,
  };
  if (!options?.deferSave) {
    repo.save();
  }
  setAuthCookies(req, res, rawSid, csrfToken, ttlSeconds);
  return { csrfToken, expiresAt };
}

export function revokeSessionFromReq(req: express.Request, res: express.Response): void {
  const cookies = parseCookies(req.headers.cookie);
  const rawSid = cookies['stmichael_sid'];
  if (rawSid) {
    const sidHash = sha256Hex(rawSid);
    delete repo.data.sessions[sidHash];
  }
  clearAuthCookies(req, res);
}

// CSRF protection middleware for authenticated mutating requests
const CSRF_EXEMPT_PATHS = new Set([
  '/api/v1/auth/login',
  '/api/v1/auth/register',
  '/api/v1/auth/google',
  '/api/v1/auth/forgot-password',
  '/api/v1/auth/reset-password',
  '/api/v1/auth/switch-role',
  '/api/v1/contact',
]);

export function csrfProtection(req: express.Request, res: express.Response, next: express.NextFunction) {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return next();
  }
  if (!req.path.startsWith('/api/') || CSRF_EXEMPT_PATHS.has(req.path)) {
    return next();
  }
  // If play increment from unauthenticated visitor, allow without session
  if (/^\/api\/v1\/mezmurs\/[^/]+\/play$/.test(req.path)) {
    return next();
  }

  const ctx = getAuthContext(req);
  if (!ctx.session) {
    return next();
  }

  const headerToken = String(req.headers['x-csrf-token'] || '').trim();
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies['stmichael_csrf'] || '';

  if (!headerToken || !cookieToken || headerToken !== ctx.session.csrfToken || headerToken !== cookieToken) {
    return res.status(403).json({
      success: false,
      code: 'CSRF_MISMATCH',
      message: 'Security validation failed (CSRF token missing or invalid). Please refresh and retry.',
    });
  }
  next();
}

export function requireAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  const ctx = getAuthContext(req);
  if (!ctx.user || ctx.user.role === 'PUBLIC' || ctx.user.id === 'guest') {
    return res.status(401).json({
      success: false,
      message: 'እባክዎ መጀመሪያ ይግቡ (Authentication required)',
    });
  }
  (req as any).user = ctx.user;
  (req as any).authContext = ctx;
  next();
}

export function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
  const ctx = getAuthContext(req);
  if (ctx.user.role !== 'SYSTEM_ADMIN') {
    return res.status(403).json({
      success: false,
      message: 'ይህን ድርጊት ለመፈጸም የዋና አስተዳዳሪ ፈቃድ ያስፈልጋል (Permission denied: System Admin required)',
    });
  }
  (req as any).user = ctx.user;
  (req as any).authContext = ctx;
  next();
}

export function requireCourseAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
  const ctx = getAuthContext(req);
  if (ctx.user.role !== 'COURSE_ADMIN' && ctx.user.role !== 'SYSTEM_ADMIN') {
    return res.status(403).json({
      success: false,
      message: 'የትምህርት አስተዳዳሪ ፈቃድ ያስፈልጋል (Permission denied: Course Admin required)',
    });
  }
  (req as any).user = ctx.user;
  (req as any).authContext = ctx;
  next();
}

export function requireMezmurAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
  const ctx = getAuthContext(req);
  if (ctx.user.role !== 'MEZMUR_ADMIN' && ctx.user.role !== 'SYSTEM_ADMIN') {
    return res.status(403).json({
      success: false,
      message: 'የመዝሙር አስተዳዳሪ ፈቃድ ያስፈልጋል (Permission denied: Mezmur Admin required)',
    });
  }
  (req as any).user = ctx.user;
  (req as any).authContext = ctx;
  next();
}

export function requireTeacher(req: express.Request, res: express.Response, next: express.NextFunction) {
  const ctx = getAuthContext(req);
  if (!['TEACHER', 'COURSE_ADMIN', 'SYSTEM_ADMIN'].includes(ctx.user.role)) {
    return res.status(403).json({
      success: false,
      message: 'የመምህር ፈቃድ ያስፈልጋል (Permission denied: Teacher required)',
    });
  }
  (req as any).user = ctx.user;
  (req as any).authContext = ctx;
  next();
}
