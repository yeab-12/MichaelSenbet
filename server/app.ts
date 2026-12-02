import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { repo } from './db/repository.ts';
import { EmailProvider, resolveEmailProvider } from './email.ts';
import { isProductionEnv, parseAllowedOriginsEnv, resolvePublicBaseUrl } from './env.ts';
import { getAuthContext, csrfProtection } from './middleware.ts';
import { createAuthRouter } from './routes/auth.ts';
import { createFilesRouter } from './routes/files.ts';
import { createAiRouter } from './routes/ai.ts';
import { createLmsRouter } from './routes/lms.ts';
import { createMezmurRouter } from './routes/mezmur.ts';
import { createCertificatesRouter } from './routes/certificates.ts';
import { createAdminAndPublicRouter } from './routes/adminAndPublic.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

export { resolveEmailProvider };

export interface CreateAppOptions {
  uploadsDir?: string;
  emailProvider?: EmailProvider;
  serverless?: boolean;
}

function resolveUploadsDir(customDir?: string): string {
  if (customDir) return customDir;
  if (process.env.VERCEL === '1') {
    return path.join(os.tmpdir(), 'stmichael-uploads');
  }
  const preferred = path.resolve(ROOT_DIR, '.data', 'uploads');
  try {
    fs.mkdirSync(preferred, { recursive: true });
    return preferred;
  } catch {
    return path.join(os.tmpdir(), 'stmichael-uploads');
  }
}

export function getAllowedOrigins(env: Record<string, string | undefined> = process.env): Set<string> {
  const allowed = new Set<string>();
  const addOrigin = (raw?: string) => {
    if (!raw) return;
    try {
      const u = new URL(raw.trim());
      allowed.add(u.origin);
    } catch {
      // ignore invalid URL
    }
  };
  addOrigin(env.APP_URL);
  parseAllowedOriginsEnv(env.ALLOWED_ORIGINS).origins.forEach((o) => allowed.add(o));

  // Automatically trust first-party Vercel deployment hostnames when running on Vercel
  const vercelHosts = [
    env.VERCEL_PROJECT_PRODUCTION_URL,
    env.VERCEL_URL,
    env.VERCEL_BRANCH_URL,
  ];
  for (const host of vercelHosts) {
    if (host && host.trim()) {
      const clean = host.trim().replace(/^https?:\/\//, '');
      addOrigin(`https://${clean}`);
    }
  }
  return allowed;
}

export function isOriginAllowed(origin: string, reqHost?: string, allowedSet?: Set<string>): boolean {
  try {
    const parsed = new URL(origin);
    if (reqHost && parsed.host === reqHost) return true;
    if (allowedSet && allowedSet.has(parsed.origin)) return true;
    if (
      !isProductionEnv() &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function createApp(options: CreateAppOptions = {}): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '25mb' }));

  const uploadsDir = resolveUploadsDir(options.uploadsDir);
  const emailProvider = options.emailProvider || resolveEmailProvider();
  const allowedOrigins = getAllowedOrigins();
  const isServerless = options.serverless ?? process.env.VERCEL === '1';

  // Ensure repository readiness + serverless freshness & write flushing
  app.use(['/api', '/robots.txt', '/sitemap.xml'], async (req, res, next) => {
    try {
      await repo.ensureInitialized();
      if (isServerless) {
        await repo.refreshIfStaleOnServerless();
      }
    } catch (err) {
      console.error('[Repository Init Error]', err instanceof Error ? err.message : err);
      return res.status(503).json({
        success: false,
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database connection is unavailable in this environment.',
      });
    }

    if (isServerless && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase())) {
      const origEnd = res.end.bind(res) as (...args: any[]) => express.Response;
      let flushed = false;
      (res as any).end = (...args: any[]) => {
        if (flushed) return origEnd(...args);
        flushed = true;
        repo
          .flushPending()
          .catch((err) => {
            console.error('[Serverless Flush Error]', err instanceof Error ? err.message : err);
          })
          .finally(() => {
            origEnd(...args);
          });
        return res;
      };
    }

    next();
  });

  // Security headers + strict CORS/Origin enforcement
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-XSS-Protection', '0');
    res.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=(), payment=(), usb=()'
    );
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline' https://apis.google.com https://www.gstatic.com",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' data: https://fonts.gstatic.com",
        "img-src 'self' data: blob: https:",
        "media-src 'self' blob: https:",
        "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://alemgena-saint-michael.firebaseapp.com https://accounts.google.com",
        "connect-src 'self' https://apis.google.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.googleapis.com https://firestore.googleapis.com https://cdn.freesound.org https://fonts.googleapis.com https://fonts.gstatic.com",
        "frame-ancestors 'self' https://aistudio.google.com https://*.google.com",
        "object-src 'none'",
        "base-uri 'self'",
      ].join('; ')
    );

    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
    if (isProductionEnv() && isHttps) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    const originHeader = req.headers.origin;
    if (typeof originHeader === 'string' && originHeader.length > 0) {
      const host = req.get('host');
      const forwardedHost = String(req.headers['x-forwarded-host'] || '')
        .split(',')[0]
        .trim();
      const allowed =
        isOriginAllowed(originHeader, host, allowedOrigins) ||
        (forwardedHost ? isOriginAllowed(originHeader, forwardedHost, allowedOrigins) : false);
      if (allowed) {
        res.setHeader('Access-Control-Allow-Origin', originHeader);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-CSRF-Token');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      } else if (req.path.startsWith('/api/')) {
        return res.status(403).json({
          success: false,
          code: 'CORS_ORIGIN_DENIED',
          message: 'Origin not permitted by server policy.',
        });
      }
    }

    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    next();
  });

  // Maintenance mode guard on mutating non-admin API routes
  app.use('/api', (req, res, next) => {
    if (!repo.data.schoolSettings.maintenanceMode) return next();
    const method = req.method.toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return next();
    if (req.path.startsWith('/v1/auth/')) return next();
    const ctx = getAuthContext(req);
    if (ctx.user.role === 'SYSTEM_ADMIN') return next();
    return res.status(503).json({
      success: false,
      code: 'MAINTENANCE_MODE',
      message:
        repo.data.schoolSettings.maintenanceMessage ||
        'Platform is temporarily in maintenance mode. Only System Administrators can make changes.',
    });
  });

  // CSRF validation for cookie-authenticated mutations
  app.use(csrfProtection);

  // SEO endpoints
  app.get('/robots.txt', (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req);
    res.type('text/plain').send(
      [
        'User-agent: *',
        'Allow: /',
        'Disallow: /api/',
        `Sitemap: ${baseUrl}/sitemap.xml`,
      ].join('\n')
    );
  });

  app.get('/sitemap.xml', (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req);
    const publishedCourses = repo.data.courses.filter((c) => c.isPublished);
    const urls = [
      '/',
      '/?tab=courses',
      '/?tab=mezmurs',
      '/?tab=events',
      '/?tab=announcements',
      '/?tab=about',
      '/?tab=verify',
      '/?tab=faq',
      '/?tab=privacy',
      '/?tab=terms',
      ...publishedCourses.map((c) => `/?tab=courses&courseId=${encodeURIComponent(c.id)}`),
    ];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
      .map(
        (u) =>
          `  <url><loc>${baseUrl}${u.replace(/&/g, '&amp;')}</loc><changefreq>weekly</changefreq></url>`
      )
      .join('\n')}\n</urlset>`;
    res.type('application/xml').send(xml);
  });

  // Mount API v1 Routers
  app.use('/api/v1/auth', createAuthRouter(emailProvider));
  app.use('/api/v1/files', createFilesRouter(uploadsDir));
  app.use('/api/v1/ai', createAiRouter());
  app.use('/api/v1', createLmsRouter());
  app.use('/api/v1', createMezmurRouter());
  app.use('/api/v1', createCertificatesRouter());
  app.use('/api/v1', createAdminAndPublicRouter(emailProvider));

  // API JSON 404 fallback
  app.use('/api', (_req, res) => {
    res.status(404).json({ success: false, message: 'API endpoint not found' });
  });

  // Global error handler (always returns valid JSON and never leaks internal stack/details)
  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      const errObj = err as { status?: number; type?: string; message?: string } | null;
      if (errObj?.type === 'entity.parse.failed' || (err instanceof SyntaxError && errObj?.status === 400)) {
        if (!res.headersSent) {
          return res.status(400).json({
            success: false,
            code: 'INVALID_JSON_BODY',
            message: 'Invalid JSON request payload.',
          });
        }
        return;
      }
      console.error('[Server Error]', err instanceof Error ? err.message : err);
      if (!res.headersSent) {
        res.status(500).json({
          success: false,
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Internal server error',
        });
      }
    }
  );

  return app;
}
