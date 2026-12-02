import type { IncomingMessage, ServerResponse } from 'http';
import { createApp } from './app.ts';
import { repo } from './db/repository.ts';
import { isProductionEnv, validateStartupEnv } from './env.ts';
import { enforceRetentionPolicies } from './helpers.ts';

let appPromise: Promise<ReturnType<typeof createApp>> | null = null;

async function getReadyApp() {
  const envReport = validateStartupEnv();
  if (envReport.warnings.length > 0) {
    console.warn('[Vercel Startup Env Warnings]\n - ' + envReport.warnings.join('\n - '));
  }
  if (!envReport.ok) {
    console.error('[Vercel Startup Env Errors]\n - ' + envReport.errors.join('\n - '));
    if (isProductionEnv()) {
      throw new Error(
        `Invalid production environment configuration (${envReport.errors.length} error(s)).`
      );
    }
  }

  await repo.ensureInitialized();
  enforceRetentionPolicies();
  return createApp({ serverless: true });
}

function normalizeVercelRewriteUrl(req: IncomingMessage) {
  if (!req.url) return;
  try {
    const parsed = new URL(req.url, 'https://vercel.local');
    const vpath = parsed.searchParams.get('__vpath');
    if (vpath) {
      parsed.searchParams.delete('__vpath');
      const targetPath =
        parsed.pathname === '/api' || parsed.pathname === '/api/index' ? vpath : parsed.pathname;
      const qs = parsed.searchParams.toString();
      req.url = qs ? `${targetPath}?${qs}` : targetPath;
    }
  } catch {
    // preserve original URL
  }
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  normalizeVercelRewriteUrl(req);
  try {
    if (!appPromise) {
      appPromise = getReadyApp().catch((err) => {
        appPromise = null;
        throw err;
      });
    }
    const app = await appPromise;
    return await new Promise<void>((resolve) => {
      const done = () => resolve();
      res.once('finish', done);
      res.once('close', done);
      app(req as any, res as any, (err?: unknown) => {
        if (err) {
          console.error('[Vercel Express Unhandled Error]', err instanceof Error ? err.message : err);
          if (!res.headersSent) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(
              JSON.stringify({
                success: false,
                code: 'INTERNAL_SERVER_ERROR',
                message: 'Internal server error',
              })
            );
          }
        }
        resolve();
      });
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Server initialization error';
    console.error('[Vercel Handler Init Error]', msg);
    if (!res.headersSent) {
      res.statusCode = 503;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          success: false,
          code: 'SERVER_CONFIG_OR_DB_ERROR',
          message:
            'Service configuration or database initialization error. Check Vercel environment variables and Firestore credentials.',
        })
      );
    }
  }
}
