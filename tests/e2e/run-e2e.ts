import 'dotenv/config';
process.env.DISABLE_HMR = 'true';
import express from 'express';
import fs from 'fs';
import path from 'path';
import http from 'http';
import { AddressInfo } from 'net';
import { createServer as createViteServer, ViteDevServer } from 'vite';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { createApp } from '../../server/app.ts';
import { repo } from '../../server/db/repository.ts';

function resolveChromiumPath(): string | undefined {
  const candidates = [
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell',
    '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
  ].filter(Boolean) as string[];

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

async function runE2E() {
  await repo.init();
  const app = createApp();
  const distDir = path.resolve(process.cwd(), 'dist');
  let vite: ViteDevServer | null = null;

  if (fs.existsSync(path.join(distDir, 'index.html'))) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  const execPath = resolveChromiumPath();
  console.info(`[E2E] Starting Chromium (${execPath || 'default playwright binary'}) at ${baseUrl}`);

  const browser = await chromium.launch({
    headless: true,
    executablePath: execPath,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const httpErrors: string[] = [];

  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        // Ignore harmless Vite HMR websocket warnings if any
        if (!text.includes('WebSocket') && !text.includes('favicon')) {
          consoleErrors.push(text);
        }
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });
    page.on('response', (res) => {
      if (res.status() >= 400) {
        httpErrors.push(`${res.status()} ${res.url()}`);
      }
    });

    // 1. Load Public Portal
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 25000 });
    await page.waitForSelector('header button', { timeout: 25000 });
    const bodyText = await page.innerText('body');
    if (!bodyText.trim()) throw new Error('Public portal rendered empty body');

    // 2. Test Trilingual Switching (አማ / ORO / EN)
    await page.getByRole('button', { name: 'EN', exact: true }).click();
    await page.waitForTimeout(250);
    const enText = await page.innerText('header');
    if (!enText.includes('Courses') && !enText.includes('Home')) {
      throw new Error('English language switch did not update navigation labels');
    }

    await page.getByRole('button', { name: 'ORO', exact: true }).click();
    await page.waitForTimeout(250);
    const omText = await page.innerText('header');
    if (!omText.includes('Koorsootaa') && !omText.includes('Mana') && !omText.includes('Faarfannaa')) {
      throw new Error(`Afaan Oromoo language switch did not update labels: ${omText}`);
    }

    await page.getByRole('button', { name: 'አማ', exact: true }).click();
    await page.waitForTimeout(250);

    // 3. Accessibility check on Public Home
    const axePublic = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .disableRules(['color-contrast'])
      .analyze();
    const criticalPublic = axePublic.violations.filter((v) => v.impact === 'critical');
    if (criticalPublic.length > 0) {
      throw new Error(
        `Critical accessibility violations on Public Home: ${criticalPublic.map((v) => v.id).join(', ')}`
      );
    }

    // 4. Switch to English & walk all Public Navigation tabs
    await page.getByRole('button', { name: 'EN', exact: true }).click();
    await page.waitForTimeout(150);

    const publicNavBtns = page.locator('nav[aria-label="Main Navigation"] button');
    const publicNavCount = await publicNavBtns.count();
    for (let i = 0; i < publicNavCount; i++) {
      await publicNavBtns.nth(i).click();
      await page.waitForTimeout(200);
    }

    // 5. Verify switching across all 5 authenticated portals & clicking every sidebar tab
    const portals: Array<{ roleBtn: string; expectedText: string }> = [
      { roleBtn: 'Student', expectedText: 'Student' },
      { roleBtn: 'Teacher', expectedText: 'Teacher' },
      { roleBtn: 'Course Admin', expectedText: 'Course' },
      { roleBtn: 'Mezmur Admin', expectedText: 'Mezmur' },
      { roleBtn: 'System Admin', expectedText: 'System' },
    ];

    for (const p of portals) {
      const btn = page.locator('button', { hasText: p.roleBtn }).first();
      await btn.click();
      await page.waitForTimeout(450);
      const text = await page.innerText('body');
      if (!text.includes(p.expectedText)) {
        throw new Error(`Portal for role "${p.roleBtn}" failed to render expected content`);
      }

      const sidebarTabs = page.locator('aside nav[aria-label="Portal Navigation"] button');
      const tabCount = await sidebarTabs.count();
      for (let i = 0; i < tabCount; i++) {
        await sidebarTabs.nth(i).click();
        await page.waitForTimeout(250);
      }

      const publicBtn = page.locator('button', { hasText: 'Public Site' }).first();
      if (await publicBtn.isVisible()) {
        await publicBtn.click();
        await page.waitForTimeout(250);
      }
    }

    if (pageErrors.length > 0) {
      throw new Error(`Uncaught page errors detected: ${pageErrors.join(' | ')}`);
    }
    if (consoleErrors.length > 0) {
      throw new Error(`Console errors detected (${consoleErrors.length}): ${consoleErrors.join(' | ')}`);
    }
    if (httpErrors.length > 0) {
      throw new Error(`HTTP >= 400 responses detected (${httpErrors.length}): ${httpErrors.join(' | ')}`);
    }

    console.info('[E2E] Passed! Verified Public + all 5 authenticated portals + all tabs + am/om/en i18n + Axe critical=0 + 0 console/page/HTTP errors.');
  } finally {
    await browser.close();
    if (vite) await vite.close();
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

runE2E()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[E2E] FAILED:', err);
    process.exit(1);
  });
