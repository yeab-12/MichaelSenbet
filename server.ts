import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { createApp } from './server/app.ts';
import { repo } from './server/db/repository.ts';
import { isProductionEnv, validateStartupEnv } from './server/env.ts';
import { enforceRetentionPolicies } from './server/helpers.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const envReport = validateStartupEnv();
  if (envReport.warnings.length > 0) {
    console.warn('[Startup Env Warnings]\n - ' + envReport.warnings.join('\n - '));
  }
  if (!envReport.ok) {
    console.error('[Startup Env Errors]\n - ' + envReport.errors.join('\n - '));
    if (isProductionEnv()) {
      throw new Error(`Startup aborted due to invalid production environment configuration (${envReport.errors.length} error(s)).`);
    }
  }

  const health = await repo.init();
  enforceRetentionPolicies();
  console.info(
    `[Repository] Initialized in mode="${health.mode}" project="${health.firestoreProjectId}" db="${health.firestoreDatabaseId}"`
  );

  const app = createApp();
  const isProd = isProductionEnv();
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd || !fs.existsSync(distDir)) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT || 3000);
  const server = app.listen(PORT, '0.0.0.0', () => {
    console.info(`Debre Mihret St. Michael Sunday School Server listening on http://0.0.0.0:${PORT}`);
  });

  const gracefulShutdown = async (signal: string) => {
    console.info(`[Shutdown] Received ${signal}, flushing repository...`);
    try {
      await repo.flush();
    } catch (err) {
      console.error('[Shutdown] Flush failed:', err instanceof Error ? err.message : err);
    }
    server.close(() => process.exit(0));
  };

  process.once('SIGTERM', () => void gracefulShutdown('SIGTERM'));
  process.once('SIGINT', () => void gracefulShutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start server:', err instanceof Error ? err.message : err);
  process.exit(1);
});
