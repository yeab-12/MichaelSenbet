// Cookie-based httpOnly session fetch utility with double-submit CSRF protection.
// Zero session tokens are stored in localStorage.

const RAW_API_BASE_URL = String(import.meta.env.VITE_API_BASE_URL || '')
  .trim()
  .replace(/\/+$/, '');

export function getEffectiveApiBaseUrl(
  rawBase: string = RAW_API_BASE_URL,
  loc: { origin: string; protocol: string } | undefined = typeof window !== 'undefined' ? window.location : undefined
): string {
  const clean = String(rawBase || '').trim().replace(/\/+$/, '');
  if (!clean) return '';
  if (!loc) return clean;
  try {
    const parsed = new URL(clean);
    if (parsed.origin === loc.origin) {
      return '';
    }
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
      return '';
    }
    if (loc.protocol === 'https:' && parsed.protocol === 'http:') {
      return '';
    }
    return clean;
  } catch {
    return '';
  }
}

export function resolveApiUrl(url: string): string {
  const baseUrl = getEffectiveApiBaseUrl();
  if (!baseUrl || /^https?:\/\//i.test(url)) return url;
  return `${baseUrl}${url.startsWith('/') ? url : `/${url}`}`;
}

export function getCookieValue(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const parts = document.cookie ? document.cookie.split(';') : [];
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

const CSRF_EXEMPT_ENDPOINTS = new Set([
  '/api/v1/auth/login',
  '/api/v1/auth/register',
  '/api/v1/auth/google',
  '/api/v1/auth/forgot-password',
  '/api/v1/auth/reset-password',
  '/api/v1/auth/switch-role',
  '/api/v1/contact',
]);

async function ensureCsrfToken(): Promise<string | null> {
  const existing = getCookieValue('stmichael_csrf');
  if (existing) return existing;
  try {
    const res = await fetch(resolveApiUrl('/api/v1/auth/csrf'), { credentials: 'include' });
    const data = await res.json().catch(() => null);
    return data?.csrfToken || getCookieValue('stmichael_csrf');
  } catch {
    return null;
  }
}

export async function apiFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const method = String(options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers || {});

  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    const pathname = url.split('?')[0];
    if (!CSRF_EXEMPT_ENDPOINTS.has(pathname) && !headers.has('X-CSRF-Token')) {
      const token = await ensureCsrfToken();
      if (token) {
        headers.set('X-CSRF-Token', token);
      }
    }
  }

  return fetch(resolveApiUrl(url), {
    ...options,
    headers,
    credentials: 'include',
  });
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}
