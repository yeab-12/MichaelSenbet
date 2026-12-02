import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import { AddressInfo } from 'net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../server/app.ts';
import { LmsRepository, repo } from '../../server/db/repository.ts';
import { parseServiceAccountJson, validateStartupEnv } from '../../server/env.ts';
import { DisabledEmailProvider, EmailDeliveryResult, EmailPayload, EmailProvider, ResendEmailProvider } from '../../server/email.ts';
import { escapeCsvCell, isSafeUrl, rateLimiter } from '../../server/security.ts';
import vercelHandler from '../../server/vercelHandler.ts';

const mockVerifyIdToken = vi.hoisted(() => ({
  fn: null as null | ((token: string, checkRevoked?: boolean) => Promise<any>),
}));

const mockAdminAuthOps = vi.hoisted(() => ({
  getUserByEmail: null as null | ((email: string) => Promise<any>),
  createUser: null as null | ((props: any) => Promise<any>),
  deleteUser: null as null | ((uid: string) => Promise<void>),
}));

vi.mock('firebase-admin/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase-admin/auth')>();
  return {
    ...actual,
    getAuth: (app?: any) => {
      if (mockVerifyIdToken.fn || mockAdminAuthOps.getUserByEmail || mockAdminAuthOps.createUser) {
        return {
          verifyIdToken: mockVerifyIdToken.fn,
          getUserByEmail: mockAdminAuthOps.getUserByEmail,
          createUser: mockAdminAuthOps.createUser,
          deleteUser: mockAdminAuthOps.deleteUser || (async () => {}),
        } as any;
      }
      return actual.getAuth(app);
    },
  };
});

class TestCookieClient {
  private cookies: Record<string, string> = {};
  constructor(private readonly baseUrl: string) {}

  private updateCookies(res: Response) {
    const headers = (res.headers as any).getSetCookie ? (res.headers as any).getSetCookie() : [];
    const single = res.headers.get('set-cookie');
    const rawList: string[] = headers.length > 0 ? headers : single ? [single] : [];
    for (const raw of rawList) {
      const firstPart = raw.split(';')[0];
      const eq = firstPart.indexOf('=');
      if (eq > 0) {
        const name = firstPart.slice(0, eq).trim();
        const val = decodeURIComponent(firstPart.slice(eq + 1).trim());
        if (!val) delete this.cookies[name];
        else this.cookies[name] = val;
      }
    }
  }

  async req(
    method: string,
    reqPath: string,
    body?: unknown,
    opts: { headers?: Record<string, string>; rawText?: boolean } = {}
  ): Promise<{ status: number; json: any; text: string; headers: Headers }> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(opts.headers || {}),
    };
    if (Object.keys(this.cookies).length > 0) {
      headers['Cookie'] = Object.entries(this.cookies)
        .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
        .join('; ');
    }
    if (method !== 'GET' && this.cookies['stmichael_csrf']) {
      headers['X-CSRF-Token'] = this.cookies['stmichael_csrf'];
    }
    const res = await fetch(`${this.baseUrl}${reqPath}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    this.updateCookies(res);
    const text = await res.text();
    let json: any = null;
    if (!opts.rawText) {
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
    }
    return { status: res.status, json, text, headers: res.headers };
  }

  async switchRole(role: string) {
    return this.req('POST', '/api/v1/auth/switch-role', { role });
  }
}

describe('1. Environment & Production Startup Validation', () => {
  it('flags missing or invalid required production variables without exposing secret values', () => {
    const fakeSecret = 'super-secret-value-never-log-me-123456';
    const report = validateStartupEnv({
      NODE_ENV: 'production',
      SESSION_SIGNING_SECRET: 'short',
      ALLOWED_ORIGINS: '',
      GEMINI_API_KEY: 'MY_GEMINI_API_KEY',
      APP_URL: 'http://insecure.example.com',
      RESEND_API_KEY: fakeSecret,
      EMAIL_FROM: 'invalid-email',
      FIREBASE_SERVICE_ACCOUNT_JSON: 'not-json',
      ENABLE_DEMO_ROLE_SWITCHER: 'true',
    });
    expect(report.ok).toBe(false);
    expect(report.errors.some((e) => e.includes('SESSION_SIGNING_SECRET'))).toBe(true);
    expect(report.errors.some((e) => e.includes('ALLOWED_ORIGINS'))).toBe(true);
    expect(report.errors.some((e) => e.includes('APP_URL'))).toBe(true);
    expect(report.errors.some((e) => e.includes('EMAIL_FROM'))).toBe(true);
    expect(report.errors.some((e) => e.includes('FIREBASE_SERVICE_ACCOUNT_JSON'))).toBe(true);
    expect(report.errors.some((e) => e.includes('ENABLE_DEMO_ROLE_SWITCHER'))).toBe(true);
    expect(report.warnings.some((w) => w.includes('GEMINI_API_KEY'))).toBe(true);
    expect(report.errors.join(' ')).not.toContain(fakeSecret);
  });

  it('passes validation with only required Vercel production variables (email, Gemini, and APP_URL optional)', () => {
    const report = validateStartupEnv({
      NODE_ENV: 'production',
      SESSION_SIGNING_SECRET: 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4',
      ALLOWED_ORIGINS: 'https://alemgena-stmichael.vercel.app',
      ENABLE_DEMO_ROLE_SWITCHER: 'false',
    });
    expect(report.ok).toBe(true);
    expect(report.errors).toHaveLength(0);
    expect(report.flags.sessionSecretConfigured).toBe(true);
    expect(report.flags.allowedOriginsConfigured).toBe(true);
    expect(report.flags.emailDeliveryEnabled).toBe(false);
    expect(report.warnings.length).toBeGreaterThan(0);
  });

  it('passes validation cleanly when full optional production variables are also supplied', () => {
    const validSa = JSON.stringify({
      type: 'service_account',
      project_id: 'alemgena-saint-michael',
      client_email: 'firebase-admin@alemgena-saint-michael.iam.gserviceaccount.com',
      private_key: '-----BEGIN PRIVATE KEY-----\nMIIEvAIBADANBgkqhkiG9w0BAQEFAASCBKY=\n-----END PRIVATE KEY-----\n',
    });
    const report = validateStartupEnv({
      NODE_ENV: 'production',
      SESSION_SIGNING_SECRET: 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4',
      ALLOWED_ORIGINS: 'https://alemgena-stmichael.vercel.app',
      FIREBASE_SERVICE_ACCOUNT_JSON: validSa,
      RESEND_API_KEY: 're_live_example_placeholder',
      EMAIL_FROM: 'St. Michael <noreply@stmichael.org>',
      GEMINI_API_KEY: 'AIzaSyTestLiveKeyFormat123456',
      APP_URL: 'https://stmichael.example.org',
      ENABLE_DEMO_ROLE_SWITCHER: 'false',
    });
    expect(report.ok).toBe(true);
    expect(report.errors).toHaveLength(0);
    expect(report.flags.emailDeliveryEnabled).toBe(true);
  });

  it('normalizes double-escaped private_key newlines, outer quotes, and base64 service account JSON', () => {
    const rawWithEscapedNewlines = JSON.stringify({
      type: 'service_account',
      project_id: 'alemgena-saint-michael',
      client_email: 'firebase-adminsdk@alemgena-saint-michael.iam.gserviceaccount.com',
      private_key: '-----BEGIN PRIVATE KEY-----\\\\nMIIEvAIBADAN\\\\n-----END PRIVATE KEY-----\\\\n',
    });
    const parsedEscaped = parseServiceAccountJson(`'${rawWithEscapedNewlines}'`);
    expect(parsedEscaped.ok).toBe(true);
    expect(parsedEscaped.value?.private_key).toContain('\nMIIEvAIBADAN\n');
    expect(parsedEscaped.value?.private_key).not.toContain('\\n');

    const b64 = Buffer.from(rawWithEscapedNewlines, 'utf-8').toString('base64');
    const parsedB64 = parseServiceAccountJson(b64);
    expect(parsedB64.ok).toBe(true);
    expect(parsedB64.value?.project_id).toBe('alemgena-saint-michael');

    const nonSa = parseServiceAccountJson(
      JSON.stringify({ type: 'authorized_user', project_id: 'alemgena-saint-michael', client_email: 'a@b.c', private_key: 'PRIVATE KEY' })
    );
    expect(nonSa.ok).toBe(false);

    const mismatchReport = validateStartupEnv({
      NODE_ENV: 'production',
      SESSION_SIGNING_SECRET: 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4',
      ALLOWED_ORIGINS: 'https://michaelsenbet.vercel.app',
      FIREBASE_PROJECT_ID: 'alemgena-saint-michael',
      FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({
        type: 'service_account',
        project_id: 'different-old-project',
        client_email: 'sa@different-old-project.iam.gserviceaccount.com',
        private_key: '-----BEGIN PRIVATE KEY-----\nMIIEvA=\n-----END PRIVATE KEY-----\n',
      }),
      ENABLE_DEMO_ROLE_SWITCHER: 'false',
    });
    expect(mismatchReport.ok).toBe(false);
    expect(mismatchReport.errors.some((e) => e.includes('does not match FIREBASE_PROJECT_ID'))).toBe(true);
  });
});

describe('2. Database Fail-Closed Guarantee & Persistence Survival', () => {
  it('refuses JSON fallback and throws fatal error in NODE_ENV=production when Firestore is unreachable', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevSa = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    process.env.NODE_ENV = 'production';
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = '';

    try {
      const prodRepo = new LmsRepository();
      await expect(prodRepo.init()).rejects.toThrow(/FATAL:/);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      if (prevSa === undefined) delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
      else process.env.FIREBASE_SERVICE_ACCOUNT_JSON = prevSa;
    }
  });

  it('honors FIREBASE_PROJECT_ID and FIRESTORE_DATABASE_ID environment overrides over config defaults', () => {
    const prevProj = process.env.FIREBASE_PROJECT_ID;
    const prevDb = process.env.FIRESTORE_DATABASE_ID;
    process.env.FIREBASE_PROJECT_ID = 'custom-override-proj';
    process.env.FIRESTORE_DATABASE_ID = 'custom-override-db';
    try {
      const customRepo = new LmsRepository();
      const health = customRepo.getHealth();
      expect(health.firestoreProjectId).toBe('custom-override-proj');
      expect(health.firestoreDatabaseId).toBe('custom-override-db');
    } finally {
      if (prevProj === undefined) delete process.env.FIREBASE_PROJECT_ID;
      else process.env.FIREBASE_PROJECT_ID = prevProj;
      if (prevDb === undefined) delete process.env.FIRESTORE_DATABASE_ID;
      else process.env.FIRESTORE_DATABASE_ID = prevDb;
    }
  });

  it('persists CRUD records across repository restart and restore cycles', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stmichael-persist-'));
    const storeFile = path.join(tmpDir, 'runtime-store.json');
    try {
      const r1 = new LmsRepository();
      (r1 as any).fallbackStorePath = storeFile;
      (r1 as any).canUseLocalFallbackFile = () => true;
      await r1.init();

      const customCourseId = `course-persist-${Date.now()}`;
      r1.data.courses.push({
        id: customCourseId,
        title: 'Persistence Survival Course',
        titleAm: 'የመረጃ ጽናት ኮርስ',
        description: 'Restart durability test',
        descriptionAm: 'ሙከራ',
        category: 'DOGMA',
        level: 'BEGINNER',
        teacherId: 'user-teacher-1',
        teacherName: 'Memhir Tesfaye',
        coverImage: '/src/assets/images/course_orthodox_theology_1794468953037.jpg',
        isPublished: true,
        modulesCount: 1,
        lessonsCount: 0,
        durationWeeks: 4,
      });
      await r1.flush();

      // Simulate process restart reading persisted store
      const r2 = new LmsRepository();
      (r2 as any).fallbackStorePath = storeFile;
      (r2 as any).canUseLocalFallbackFile = () => true;
      (r2 as any).firestore = null; // Force load from local store snapshot on restart test
      await r2.init();

      expect(r2.data.courses.some((c) => c.id === customCourseId)).toBe(true);

      // Verify delete + restore cycle removes sessions
      const snap = r2.exportBackupSnapshot();
      snap.data.sessions = { fake: { sidHash: 'fake', userId: 'u1', csrfToken: 'c', userAgent: 'ua', createdAt: '', lastActiveAt: '', expiresAt: '' } };
      await r2.restoreFromBackupSnapshot(snap.data);
      expect(Object.keys(r2.data.sessions)).toHaveLength(0);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('3. Email Provider Confirmation & Retry Behavior', () => {
  it('retries transient 500 responses with backoff and confirms delivery only when message id exists', async () => {
    const originalFetch = globalThis.fetch;
    let callCount = 0;

    globalThis.fetch = (async () => {
      callCount++;
      if (callCount === 1) {
        return new Response('Upstream temporary 503', { status: 503 });
      }
      return new Response(JSON.stringify({ id: 're_confirmed_123' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    try {
      const provider = new ResendEmailProvider('re_test_key', 'St. Michael <noreply@stmichael.org>', {
        maxAttempts: 3,
        baseDelayMs: 10,
      });
      const result = await provider.sendEmail({
        to: 'student@example.org',
        subject: 'Approval',
        text: 'Approved',
      });
      expect(callCount).toBe(2);
      expect(result.delivered).toBe(true);
      expect(result.messageId).toBe('re_confirmed_123');
      expect(result.attempts).toBe(2);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('reports delivered: false after exhausting retries or when provider omits message id', async () => {
    const originalFetch = globalThis.fetch;
    let calls = 0;

    globalThis.fetch = (async () => {
      calls++;
      return new Response('Resend outage', { status: 502 });
    }) as typeof fetch;

    try {
      const provider = new ResendEmailProvider('re_test_key', 'St. Michael <noreply@stmichael.org>', {
        maxAttempts: 3,
        baseDelayMs: 5,
      });
      const res = await provider.sendEmail({
        to: 'student@example.org',
        subject: 'Reset',
        text: 'Token',
      });
      expect(calls).toBe(3);
      expect(res.delivered).toBe(false);
      expect(res.error).toContain('HTTP 502');
    } finally {
      globalThis.fetch = originalFetch;
    }

    // 200 OK without id must also fail closed
    globalThis.fetch = (async () => new Response(JSON.stringify({ ok: true }), { status: 200 })) as typeof fetch;
    try {
      const provider = new ResendEmailProvider('re_test_key', 'St. Michael <noreply@stmichael.org>', {
        maxAttempts: 1,
      });
      const resNoId = await provider.sendEmail({
        to: 'student@example.org',
        subject: 'Reset',
        text: 'Token',
      });
      expect(resNoId.delivered).toBe(false);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('never claims notification email was sent when provider fails during approval/rejection/reset', async () => {
    const failingEmailProvider: EmailProvider = {
      name: 'mock-failing-smtp',
      async sendEmail(_payload: EmailPayload): Promise<EmailDeliveryResult> {
        return { delivered: false, provider: 'mock-failing-smtp', error: '550 Mailbox unavailable' };
      },
    };

    await repo.init();
    const app = createApp({ emailProvider: failingEmailProvider });
    const srv = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => srv.once('listening', () => resolve()));
    const addr = srv.address() as AddressInfo;
    const url = `http://127.0.0.1:${addr.port}`;

    try {
      const client = new TestCookieClient(url);
      const pendingEmail = `failmail-${Date.now()}@example.org`;
      const reg = await client.req('POST', '/api/v1/auth/register', {
        name: 'Tesfa Email Test',
        email: pendingEmail,
        password: 'Password123',
        dateOfBirth: '1999-01-01',
      });
      expect(reg.status).toBe(201);
      expect(reg.json.emailDelivery.sent).toBe(false);

      const admin = new TestCookieClient(url);
      await admin.switchRole('SYSTEM_ADMIN');
      const approve = await admin.req('POST', `/api/v1/registrations/${reg.json.user.id}/approve`, {});
      expect(approve.status).toBe(200);
      expect(approve.json.emailSent).toBe(false);
      expect(approve.json.message.toLowerCase()).toContain('failed');

      const reset = await client.req('POST', '/api/v1/auth/forgot-password', { email: pendingEmail });
      expect(reset.status).toBe(200);

      const logs = await admin.req('GET', '/api/v1/audit-logs?action=FAILED');
      expect(logs.status).toBe(200);
      expect(logs.json.logs.some((l: any) => l.action === 'EMAIL_DELIVERY_FAILED')).toBe(true);
      expect(logs.json.logs.some((l: any) => l.action === 'PASSWORD_RESET_EMAIL_FAILED')).toBe(true);
    } finally {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
  });

  it('allows registration, login, and admin approval with DisabledEmailProvider and reports unavailable password reset honestly', async () => {
    const disabledProvider = new DisabledEmailProvider();
    await repo.init();
    const app = createApp({ emailProvider: disabledProvider });
    const srv = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => srv.once('listening', () => resolve()));
    const addr = srv.address() as AddressInfo;
    const url = `http://127.0.0.1:${addr.port}`;

    try {
      const client = new TestCookieClient(url);
      const me = await client.req('GET', '/api/v1/auth/me');
      expect(me.status).toBe(200);
      expect(me.json.emailDeliveryConfigured).toBe(false);

      const userEmail = `noemail-${Date.now()}@example.org`;
      const reg = await client.req('POST', '/api/v1/auth/register', {
        name: 'Dawit NoEmail Test',
        email: userEmail,
        password: 'Password123',
        dateOfBirth: '1999-05-01',
      });
      expect(reg.status).toBe(201);
      expect(reg.json.emailDelivery.configured).toBe(false);
      expect(reg.json.emailDelivery.sent).toBe(false);

      const admin = new TestCookieClient(url);
      await admin.switchRole('SYSTEM_ADMIN');
      const approve = await admin.req('POST', `/api/v1/registrations/${reg.json.user.id}/approve`, {});
      expect(approve.status).toBe(200);
      expect(approve.json.emailConfigured).toBe(false);
      expect(approve.json.emailSent).toBe(false);

      const login = await client.req('POST', '/api/v1/auth/login', {
        email: userEmail,
        password: 'Password123',
      });
      expect(login.status).toBe(200);
      expect(login.json.user.email).toBe(userEmail);

      const forgot = await client.req('POST', '/api/v1/auth/forgot-password', {
        email: userEmail,
      });
      expect(forgot.status).toBe(200);
      expect(forgot.json.emailDeliveryAvailable).toBe(false);
      expect(forgot.json.emailSent).toBe(false);
      expect(forgot.json.message.toLowerCase()).toContain('unavailable');
    } finally {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
  });
});

describe('4. Security Hardening, Headers, URLs, CSV Injection & Production Auth Guards', () => {
  let server: http.Server;
  let baseUrl: string;

  beforeAll(async () => {
    await repo.init();
    const app = createApp();
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('sets security headers, omits x-powered-by, keeps /health minimal, and gates /admin/diagnostics', async () => {
    const anon = new TestCookieClient(baseUrl);
    const health = await anon.req('GET', '/api/v1/health');
    expect(health.status).toBe(200);
    expect(health.headers.get('x-powered-by')).toBeNull();
    expect(health.headers.get('x-content-type-options')).toBe('nosniff');
    expect(health.headers.get('content-security-policy')).toContain('alemgena-saint-michael.firebaseapp.com');
    expect(health.headers.get('permissions-policy')).toContain('camera=()');
    expect(health.json.storage).toBeUndefined();

    const blockedDiag = await anon.req('GET', '/api/v1/admin/diagnostics');
    expect(blockedDiag.status).toBe(403);

    const admin = new TestCookieClient(baseUrl);
    await admin.switchRole('SYSTEM_ADMIN');
    const okDiag = await admin.req('GET', '/api/v1/admin/diagnostics');
    expect(okDiag.status).toBe(200);
    expect(okDiag.json.storage.projectId).toBe('alemgena-saint-michael');
    expect(okDiag.json.storage.databaseId).toBe('(default)');
  });

  it('rejects disallowed cross-origin requests cleanly with 403 CORS_ORIGIN_DENIED', async () => {
    const anon = new TestCookieClient(baseUrl);
    const evilRes = await anon.req('GET', '/api/v1/courses', undefined, {
      headers: { Origin: 'https://evil-attacker.example.com' },
    });
    expect(evilRes.status).toBe(403);
    expect(evilRes.json.code).toBe('CORS_ORIGIN_DENIED');
  });

  it('blocks demo role switching in NODE_ENV=production and blocks spoofed Google logins', async () => {
    const anon = new TestCookieClient(baseUrl);
    const rawEmailAttempt = await anon.req('POST', '/api/v1/auth/google', {
      email: 'admin@stmichael.org',
      name: 'Attacker',
    });
    expect(rawEmailAttempt.status).toBe(400);

    const fakeTokenAttempt = await anon.req('POST', '/api/v1/auth/google', {
      idToken: 'eyJhbGciOiJSUzI1NiJ9.forgedpayloadvalue1234567890.forgedsig',
    });
    expect([401, 503]).toContain(fakeTokenAttempt.status);

    const prevEnv = process.env.NODE_ENV;
    const prevDemo = process.env.ENABLE_DEMO_ROLE_SWITCHER;
    process.env.NODE_ENV = 'production';
    delete process.env.ENABLE_DEMO_ROLE_SWITCHER;
    try {
      const blockedSwitch = await anon.req('POST', '/api/v1/auth/switch-role', { role: 'SYSTEM_ADMIN' });
      expect(blockedSwitch.status).toBe(403);
      expect(blockedSwitch.json.code).toBe('DEMO_ROLE_SWITCH_DISABLED');
    } finally {
      process.env.NODE_ENV = prevEnv;
      if (prevDemo !== undefined) process.env.ENABLE_DEMO_ROLE_SWITCHER = prevDemo;
    }
  });

  it('blocks unpublished course modules/lessons for students and rejects unsafe javascript:/data: URLs', async () => {
    const courseAdmin = new TestCookieClient(baseUrl);
    await courseAdmin.switchRole('COURSE_ADMIN');

    const unsafeCourse = await courseAdmin.req('POST', '/api/v1/courses', {
      title: 'XSS Course',
      coverImage: 'javascript:alert(1)',
    });
    expect(unsafeCourse.status).toBe(400);

    const draftCourse = await courseAdmin.req('POST', '/api/v1/courses', {
      title: 'Draft Unpublished Course',
      titleAm: 'ያልታተመ ኮርስ',
    });
    expect(draftCourse.status).toBe(201);
    const cid = draftCourse.json.course.id;
    expect(draftCourse.json.course.isPublished).toBe(false);

    const student = new TestCookieClient(baseUrl);
    await student.switchRole('STUDENT');
    expect((await student.req('GET', `/api/v1/courses/${cid}/modules`)).status).toBe(403);
    expect((await student.req('GET', `/api/v1/courses/${cid}/lessons`)).status).toBe(403);

    expect(isSafeUrl('https://stmichael.org/cover.jpg')).toBe(true);
    expect(isSafeUrl('/src/assets/images/logo.png')).toBe(true);
    expect(isSafeUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeUrl('//evil.example.com/payload.js')).toBe(false);
  });

  it('neutralizes CSV formula injection in exports and rejects forged file upload magic bytes', async () => {
    expect(escapeCsvCell('=CMD("calc")')).toBe(`"'=CMD(""calc"")"`);
    expect(escapeCsvCell('+SUM(A1:A2)')).toBe(`"'+SUM(A1:A2)"`);

    const admin = new TestCookieClient(baseUrl);
    await admin.switchRole('SYSTEM_ADMIN');

    const created = await admin.req('POST', '/api/v1/users', {
      name: '=HYPERLINK("http://evil","Click")',
      email: `csvinj-${Date.now()}@example.org`,
      role: 'STUDENT',
    });
    expect(created.status).toBe(201);

    const csv = await admin.req('GET', '/api/v1/admin/export-students', undefined, { rawText: true });
    expect(csv.status).toBe(200);
    expect(csv.text).toContain(`"'=HYPERLINK`);

    const forgedPng = await admin.req('POST', '/api/v1/files/upload', {
      fileName: 'malware.png',
      mimeType: 'image/png',
      dataBase64: Buffer.from('<html><script>alert(1)</script></html>').toString('base64'),
    });
    expect(forgedPng.status).toBe(400);
    expect(forgedPng.json.code).toBe('INVALID_FILE_SIGNATURE');

    // Last active admin protection
    const adminsList = (await admin.req('GET', '/api/v1/users')).json.users.filter(
      (u: any) => u.role === 'SYSTEM_ADMIN' && u.status === 'ACTIVE'
    );
    if (adminsList.length === 1) {
      const demoteLast = await admin.req('PATCH', `/api/v1/users/${adminsList[0].id}`, { role: 'STUDENT' });
      expect(demoteLast.status).toBe(400);
    }
  });

  it('enforces AI feature toggles on streaming endpoint /api/v1/ai/chat-stream', async () => {
    const admin = new TestCookieClient(baseUrl);
    await admin.switchRole('SYSTEM_ADMIN');
    await admin.req('PATCH', '/api/v1/ai/admin/settings', { allowQuizPrep: false });

    const student = new TestCookieClient(baseUrl);
    await student.switchRole('STUDENT');
    const streamBlocked = await student.req('POST', '/api/v1/ai/chat-stream', {
      message: 'Help me prepare for quiz',
      mode: 'QUIZ_PREP',
      lang: 'en',
    });
    expect(streamBlocked.status).toBe(403);
    expect(streamBlocked.json.code).toBe('MODE_DISABLED');

    await admin.req('PATCH', '/api/v1/ai/admin/settings', { allowQuizPrep: true });
  });

  it('permits *.vercel.app origins via ALLOWED_ORIGINS/VERCEL_URL and handles Vercel serverless __vpath rewrites', async () => {
    const prevAllowed = process.env.ALLOWED_ORIGINS;
    const prevVercelUrl = process.env.VERCEL_URL;
    process.env.ALLOWED_ORIGINS = 'https://alemgena-stmichael.vercel.app';
    process.env.VERCEL_URL = 'alemgena-stmichael-preview.vercel.app';

    try {
      const vercelApp = createApp({ serverless: true });
      const vsrv = vercelApp.listen(0, '127.0.0.1');
      await new Promise<void>((resolve) => vsrv.once('listening', () => resolve()));
      const addr = vsrv.address() as AddressInfo;
      const vUrl = `http://127.0.0.1:${addr.port}`;

      try {
        const resAllowed = await fetch(`${vUrl}/api/v1/health`, {
          headers: { Origin: 'https://alemgena-stmichael.vercel.app' },
        });
        expect(resAllowed.status).toBe(200);
        expect(resAllowed.headers.get('access-control-allow-origin')).toBe('https://alemgena-stmichael.vercel.app');

        const resPreview = await fetch(`${vUrl}/api/v1/health`, {
          headers: { Origin: 'https://alemgena-stmichael-preview.vercel.app' },
        });
        expect(resPreview.status).toBe(200);
        expect(resPreview.headers.get('access-control-allow-origin')).toBe('https://alemgena-stmichael-preview.vercel.app');

        const resBlocked = await fetch(`${vUrl}/api/v1/health`, {
          headers: { Origin: 'https://untrusted-site.example.com' },
        });
        expect(resBlocked.status).toBe(403);
      } finally {
        await new Promise<void>((resolve) => vsrv.close(() => resolve()));
      }

      // Smoke-test serverless entrypoint directly with Vercel rewrite query parameter
      const handlerSrv = http.createServer((req, res) => {
        void vercelHandler(req, res);
      });
      await new Promise<void>((resolve) => handlerSrv.listen(0, '127.0.0.1', () => resolve()));
      const hAddr = handlerSrv.address() as AddressInfo;
      try {
        const hRes = await fetch(`http://127.0.0.1:${hAddr.port}/api?__vpath=/api/v1/health`);
        expect(hRes.status).toBe(200);
        const hJson = await hRes.json();
        expect(hJson.status).toBe('ok');

        const robotsRes = await fetch(`http://127.0.0.1:${hAddr.port}/api?__vpath=/robots.txt`);
        expect(robotsRes.status).toBe(200);
        expect(await robotsRes.text()).toContain('Sitemap:');

        const sitemapRes = await fetch(`http://127.0.0.1:${hAddr.port}/api?__vpath=/sitemap.xml`);
        expect(sitemapRes.status).toBe(200);
        const sitemapXml = await sitemapRes.text();
        expect(sitemapXml).toContain('<urlset');
        expect(sitemapXml).toContain('tab=courses&amp;courseId=');
      } finally {
        await new Promise<void>((resolve) => handlerSrv.close(() => resolve()));
      }
    } finally {
      if (prevAllowed === undefined) delete process.env.ALLOWED_ORIGINS;
      else process.env.ALLOWED_ORIGINS = prevAllowed;
      if (prevVercelUrl === undefined) delete process.env.VERCEL_URL;
      else process.env.VERCEL_URL = prevVercelUrl;
    }
  });
});

describe('5. AI Assistant, Google Auth Fallback, SEO & Core LMS Flows', () => {
  let server: http.Server;
  let baseUrl: string;

  beforeAll(async () => {
    await repo.init();
    const app = createApp();
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('serves /robots.txt and /sitemap.xml with HTTPS/request-derived canonical URLs', async () => {
    const robots = await fetch(`${baseUrl}/robots.txt`);
    expect(robots.status).toBe(200);
    expect(robots.headers.get('content-type')).toContain('text/plain');
    expect(await robots.text()).toContain('/sitemap.xml');

    const sitemap = await fetch(`${baseUrl}/sitemap.xml`);
    expect(sitemap.status).toBe(200);
    expect(sitemap.headers.get('content-type')).toContain('application/xml');
    const xml = await sitemap.text();
    expect(xml).toContain('<?xml version="1.0"');
    expect(xml).toContain('<loc>');
  });

  it('provides AI status, grounded offline curriculum fallback when GEMINI_API_KEY is unset, and persistent history', async () => {
    const prevGemini = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;

    try {
      const student = new TestCookieClient(baseUrl);
      await student.switchRole('STUDENT');

      const statusRes = await student.req('GET', '/api/v1/ai/status');
      expect(statusRes.status).toBe(200);
      expect(statusRes.json.status.enabled).toBe(true);

      const chatRes = await student.req('POST', '/api/v1/ai/chat', {
        message: 'What does this course teach about faith?',
        mode: 'LESSON_QA',
        lang: 'en',
        courseId: 'course-1',
      });
      expect(chatRes.status).toBe(200);
      expect(chatRes.json.success).toBe(true);
      expect(chatRes.json.fallback).toBe(true);
      expect(chatRes.json.reply.length).toBeGreaterThan(10);

      const historyRes = await student.req('GET', '/api/v1/ai/history');
      expect(historyRes.status).toBe(200);
      expect(historyRes.json.messages.some((m: any) => m.id === chatRes.json.messageId)).toBe(true);

      const clearRes = await student.req('DELETE', '/api/v1/ai/history');
      expect(clearRes.status).toBe(200);
      const afterClear = await student.req('GET', '/api/v1/ai/history');
      expect(afterClear.json.messages).toHaveLength(0);
    } finally {
      if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
    }
  });

  it('handles Google Auth IAM revocation-check fallback safely while still rejecting revoked tokens', async () => {
    const adminAppSpy = vi.spyOn(repo, 'getAdminApp').mockReturnValue({ name: 'mock-firebase-app' } as any);
    const googleEmail = `google-fallback-${Date.now()}@example.org`;

    try {
      mockVerifyIdToken.fn = async (_token: string, checkRevoked?: boolean) => {
        if (checkRevoked) {
          const err: any = new Error('Missing Firebase Auth IAM viewer permission');
          err.code = 'auth/insufficient-permission';
          throw err;
        }
        return {
          uid: 'uid-google-fallback',
          email: googleEmail,
          email_verified: true,
          name: 'Google Fallback Student',
        };
      };

      const anon = new TestCookieClient(baseUrl);
      const regRes = await anon.req('POST', '/api/v1/auth/google', {
        idToken: 'eyJhbGciOiJSUzI1NiJ9.valid_mock_payload_token_12345.sig',
      });
      expect(regRes.status).toBe(202);
      expect(regRes.json.pendingApproval).toBe(true);

      // Verify SYSTEM_ADMIN received an in-app notification for the Google sign-up
      const sysAdmin = repo.data.users.find((u) => u.role === 'SYSTEM_ADMIN');
      if (sysAdmin) {
        expect(
          repo.data.notifications.some(
            (n) => n.userId === sysAdmin.id && n.bodyEn.includes(googleEmail)
          )
        ).toBe(true);
      }

      // Now simulate an actually revoked token — must reject 401 without falling back
      mockVerifyIdToken.fn = async () => {
        const err: any = new Error('Firebase ID token has been revoked');
        err.code = 'auth/id-token-revoked';
        throw err;
      };
      const revokedRes = await anon.req('POST', '/api/v1/auth/google', {
        idToken: 'eyJhbGciOiJSUzI1NiJ9.revoked_mock_payload_token_12345.sig',
      });
      expect(revokedRes.status).toBe(401);
      expect(revokedRes.json.code).toBe('INVALID_GOOGLE_TOKEN');
    } finally {
      mockVerifyIdToken.fn = null;
      adminAppSpy.mockRestore();
      repo.data.users = repo.data.users.filter((u) => u.email !== googleEmail);
    }
  });

  it('completes student enrollment, lesson progress, assessment grading, and attendance persistence flows', async () => {
    const student = new TestCookieClient(baseUrl);
    await student.switchRole('STUDENT');
    const teacher = new TestCookieClient(baseUrl);
    await teacher.switchRole('TEACHER');
    const courseAdmin = new TestCookieClient(baseUrl);
    await courseAdmin.switchRole('COURSE_ADMIN');

    // Create & publish a fresh test course with a lesson and assessment
    const createdCourse = await courseAdmin.req('POST', '/api/v1/courses', {
      title: 'E2E Flow Course',
      titleAm: 'የፍሰት ሙከራ ኮርስ',
    });
    expect(createdCourse.status).toBe(201);
    const courseId = createdCourse.json.course.id;

    const pubRes = await courseAdmin.req('PATCH', `/api/v1/courses/${courseId}/publish`);
    expect(pubRes.status).toBe(200);
    expect(pubRes.json.course.isPublished).toBe(true);

    const createdLesson = await teacher.req('POST', `/api/v1/courses/${courseId}/lessons`, {
      title: 'Lesson 1',
      titleAm: 'ትምህርት ፩',
      contentType: 'TEXT',
      contentBody: 'Orthodox Tewahedo foundational teaching.',
    });
    expect(createdLesson.status).toBe(201);
    const lessonId = createdLesson.json.lesson.id;

    const createdQuiz = await teacher.req('POST', '/api/v1/assessments', {
      courseId,
      title: 'Course Check Quiz',
      titleAm: 'የሙከራ ጥያቄ',
      type: 'QUIZ',
      maxAttempts: 2,
      questions: [
        {
          id: 'q-e2e-1',
          prompt: 'Select first option',
          promptAm: 'የመጀመሪያውን ይምረጡ',
          type: 'MULTIPLE_CHOICE',
          options: ['A', 'B'],
          optionsAm: ['ሀ', 'ለ'],
          correctOptionIndex: 0,
          points: 10,
        },
        {
          id: 'q-e2e-2',
          prompt: 'Reflect briefly',
          promptAm: 'አጭር ማብራሪያ',
          type: 'SHORT_ANSWER',
          points: 10,
        },
      ],
    });
    expect(createdQuiz.status).toBe(201);
    const assessmentId = createdQuiz.json.assessment.id;

    // Student enrolls, completes lesson, saves note, submits assessment
    const enrollRes = await student.req('POST', '/api/v1/enrollments', { courseId });
    expect(enrollRes.status).toBe(201);

    const completeRes = await student.req('POST', `/api/v1/enrollments/${courseId}/complete-lesson`, { lessonId });
    expect(completeRes.status).toBe(200);
    expect(completeRes.json.enrollment.progressPercent).toBe(100);

    const submitRes = await student.req('POST', `/api/v1/assessments/${assessmentId}/submit`, {
      answers: { 'q-e2e-1': 0, 'q-e2e-2': 'Grounded in apostolic tradition' },
    });
    expect(submitRes.status).toBe(200);
    const attemptId = submitRes.json.attempt.id;

    // Teacher grades short answer & releases grade + records attendance
    const gradeRes = await teacher.req('PATCH', `/api/v1/grades/${attemptId}`, {
      questionScores: { 'q-e2e-1': 10, 'q-e2e-2': 10 },
      teacherFeedback: 'Well reasoned answer.',
      releaseNow: true,
    });
    expect(gradeRes.status).toBe(200);
    expect(gradeRes.json.attempt.score).toBe(20);
    expect(gradeRes.json.attempt.passed).toBe(true);

    const studentMe = (await student.req('GET', '/api/v1/auth/me')).json.user;
    const attSession = await teacher.req('POST', '/api/v1/attendance/sessions', {
      courseId,
      sessionDate: '2026-03-01',
      cohort: studentMe.cohort || 'Grade 10',
      records: [{ studentId: studentMe.id, studentName: studentMe.name, status: 'PRESENT' }],
    });
    expect(attSession.status).toBe(201);

    const myGrades = await student.req('GET', '/api/v1/grades/my');
    expect(myGrades.status).toBe(200);
    expect(myGrades.json.grades.some((g: any) => g.id === attemptId && g.score === 20)).toBe(true);

    const myReportCard = await student.req('GET', '/api/v1/grades/report-card');
    expect(myReportCard.status).toBe(200);
    expect(myReportCard.json.courses.some((c: any) => c.courseId === courseId)).toBe(true);

    const myAttendance = await student.req('GET', '/api/v1/attendance/my');
    expect(myAttendance.status).toBe(200);
    expect(myAttendance.json.records.some((r: any) => r.courseId === courseId && r.status === 'PRESENT')).toBe(true);
  });
});

describe('6. Student Registration Integrity, Duplicates, Invalid Input & Rollback', () => {
  let server: http.Server;
  let baseUrl: string;

  beforeAll(async () => {
    await repo.init();
    const app = createApp();
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('registers a student cleanly as PENDING_APPROVAL STUDENT, rejects duplicate email (409), and returns JSON on bad input', async () => {
    const anon = new TestCookieClient(baseUrl);
    const email = `reg-success-${Date.now()}@example.org`;

    const okRes = await anon.req('POST', '/api/v1/auth/register', {
      name: 'Selamawit Reg Test',
      baptismalName: 'Wolde Mikael',
      email,
      password: 'Password123',
      dateOfBirth: '2000-03-15',
      spiritualFather: 'Kesis Tesfaye',
      role: 'SYSTEM_ADMIN', // Must be ignored/overridden server-side
      status: 'ACTIVE',
    });
    expect(okRes.status).toBe(201);
    expect(okRes.json.success).toBe(true);
    expect(okRes.json.data?.user?.email).toBe(email);
    expect(okRes.json.user.role).toBe('STUDENT');
    expect(okRes.json.user.status).toBe('PENDING_APPROVAL');

    // Duplicate email must fail with 409 JSON
    const dupRes = await anon.req('POST', '/api/v1/auth/register', {
      name: 'Duplicate User',
      email,
      password: 'Password123',
      dateOfBirth: '2000-03-15',
    });
    expect(dupRes.status).toBe(409);
    expect(dupRes.json.success).toBe(false);
    expect(dupRes.json.code).toBe('EMAIL_ALREADY_REGISTERED');

    // Invalid input (bad email & weak password) must return 400 JSON
    const badRes = await anon.req('POST', '/api/v1/auth/register', {
      name: 'A',
      email: 'not-an-email',
      password: '123',
    });
    expect(badRes.status).toBe(400);
    expect(badRes.json.success).toBe(false);
    expect(badRes.json.code).toBe('VALIDATION_ERROR');

    // Malformed raw JSON body must return 400 JSON (never HTML/plain-text 500)
    const malformed = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"name": "broken"',
    });
    expect(malformed.status).toBe(400);
    const malformedJson = await malformed.json();
    expect(malformedJson.success).toBe(false);
    expect(malformedJson.code).toBe('INVALID_JSON_BODY');

    repo.data.users = repo.data.users.filter((u) => u.email !== email);
  });

  it('rejects duplicate Firebase Auth email (409) and rolls back Firebase Auth user if Firestore write fails', async () => {
    const anon = new TestCookieClient(baseUrl);
    const activeSpy = vi.spyOn(repo, 'isFirestoreActive').mockReturnValue(true);
    const adminAppSpy = vi.spyOn(repo, 'getAdminApp').mockReturnValue({ name: 'mock-admin' } as any);
    const deletedUids: string[] = [];

    try {
      // Case 1: Email already exists in Firebase Authentication
      mockAdminAuthOps.getUserByEmail = async (em: string) => ({ uid: 'existing-fb-uid', email: em });
      mockAdminAuthOps.createUser = async () => ({ uid: 'should-not-create' });
      const existingAuthEmail = `fb-dup-${Date.now()}@example.org`;
      const dupAuthRes = await anon.req('POST', '/api/v1/auth/register', {
        name: 'Existing FB Auth',
        email: existingAuthEmail,
        password: 'Password123',
        dateOfBirth: '1998-07-20',
      });
      expect(dupAuthRes.status).toBe(409);
      expect(dupAuthRes.json.code).toBe('EMAIL_ALREADY_REGISTERED');
      expect(repo.data.users.some((u) => u.email === existingAuthEmail)).toBe(false);

      // Case 2: Firebase Auth createUser succeeds, then Firestore persist throws -> rolls back Auth user & memory
      mockAdminAuthOps.getUserByEmail = async () => {
        const err: any = new Error('User not found');
        err.code = 'auth/user-not-found';
        throw err;
      };
      mockAdminAuthOps.createUser = async () => ({ uid: 'uid-to-rollback-123' });
      mockAdminAuthOps.deleteUser = async (uid: string) => {
        deletedUids.push(uid);
      };
      const persistSpy = vi
        .spyOn(repo, 'persistNewUserRegistration')
        .mockRejectedValueOnce(new Error('Simulated Firestore write outage'));

      const failEmail = `rollback-${Date.now()}@example.org`;
      const failRes = await anon.req('POST', '/api/v1/auth/register', {
        name: 'Rollback Student',
        email: failEmail,
        password: 'Password123',
        dateOfBirth: '1998-07-20',
      });
      expect(failRes.status).toBe(500);
      expect(failRes.json.success).toBe(false);
      expect(failRes.json.code).toBe('REGISTRATION_FAILED');
      expect(deletedUids).toEqual(['uid-to-rollback-123']);
      expect(repo.data.users.some((u) => u.email === failEmail)).toBe(false);

      persistSpy.mockRestore();

      // Case 3: New Firebase Auth email succeeds end-to-end (createUser + Firestore batch + PENDING_APPROVAL STUDENT)
      const createdPayloads: any[] = [];
      mockAdminAuthOps.createUser = async (payload: any) => {
        createdPayloads.push(payload);
        return { uid: 'uid-new-student-ok' };
      };
      const newAuthEmail = `fb-new-ok-${Date.now()}@example.org`;
      const okAuthRes = await anon.req('POST', '/api/v1/auth/register', {
        name: 'Dawit New Auth',
        email: newAuthEmail,
        password: 'Password123',
        dateOfBirth: '1999-04-10',
      });
      expect(okAuthRes.status).toBe(201);
      expect(okAuthRes.json.success).toBe(true);
      expect(okAuthRes.json.user.role).toBe('STUDENT');
      expect(okAuthRes.json.user.status).toBe('PENDING_APPROVAL');
      expect(createdPayloads[0]?.email).toBe(newAuthEmail);
      repo.data.users = repo.data.users.filter((u) => u.email !== newAuthEmail);

      // Case 4: Firebase Admin Auth failure modes return accurate 503 structured JSON without leaking credentials
      const errScenarios: Array<{ err: any; expectedStatus: number; expectedCode: string }> = [
        {
          err: Object.assign(new Error('Missing Firebase Authentication Admin IAM role'), {
            code: 'auth/insufficient-permission',
            httpResponse: { status: 403 },
          }),
          expectedStatus: 503,
          expectedCode: 'FIREBASE_AUTH_PERMISSION_DENIED',
        },
        {
          err: Object.assign(new Error('CONFIGURATION_NOT_FOUND'), {
            code: 'auth/configuration-not-found',
            httpResponse: { status: 400 },
          }),
          expectedStatus: 503,
          expectedCode: 'FIREBASE_AUTH_NOT_CONFIGURED',
        },
        {
          err: Object.assign(new Error('An internal error occurred while extracting error code'), {
            code: 'auth/internal-error',
            httpResponse: {
              status: 403,
              data: {
                error: {
                  status: 'PERMISSION_DENIED',
                  message: 'Identity Toolkit API has not been used in project 245413276617 or it is disabled.',
                },
              },
            },
          }),
          expectedStatus: 503,
          expectedCode: 'FIREBASE_AUTH_PERMISSION_DENIED',
        },
        {
          err: Object.assign(new Error('invalid_grant: Invalid JWT Signature'), {
            code: 'auth/invalid-credential',
          }),
          expectedStatus: 503,
          expectedCode: 'FIREBASE_AUTH_MISCONFIGURED',
        },
        {
          err: Object.assign(new Error('Network request failed'), {
            code: 'auth/network-request-failed',
          }),
          expectedStatus: 503,
          expectedCode: 'FIREBASE_AUTH_UNAVAILABLE',
        },
      ];

      for (const scenario of errScenarios) {
        rateLimiter.clear();
        mockAdminAuthOps.getUserByEmail = async () => {
          throw scenario.err;
        };
        const res = await anon.req('POST', '/api/v1/auth/register', {
          name: 'Auth Error Test',
          email: `fb-err-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.org`,
          password: 'Password123',
          dateOfBirth: '1999-04-10',
        });
        expect(res.status).toBe(scenario.expectedStatus);
        expect(res.json.success).toBe(false);
        expect(res.json.code).toBe(scenario.expectedCode);
        expect(JSON.stringify(res.json)).not.toContain('PRIVATE KEY');
        expect(JSON.stringify(res.json)).not.toContain('invalid_grant');
      }

      // Case 5: createUser throws auth/operation-not-allowed -> 503 FIREBASE_AUTH_PROVIDER_DISABLED
      mockAdminAuthOps.getUserByEmail = async () => {
        const err: any = new Error('User not found');
        err.code = 'auth/user-not-found';
        throw err;
      };
      mockAdminAuthOps.createUser = async () => {
        const err: any = new Error('PASSWORD_LOGIN_DISABLED');
        err.code = 'auth/operation-not-allowed';
        throw err;
      };
      const disabledProviderEmail = `fb-disabled-${Date.now()}@example.org`;
      const disabledRes = await anon.req('POST', '/api/v1/auth/register', {
        name: 'Disabled Provider Test',
        email: disabledProviderEmail,
        password: 'Password123',
        dateOfBirth: '1999-04-10',
      });
      expect(disabledRes.status).toBe(503);
      expect(disabledRes.json.code).toBe('FIREBASE_AUTH_PROVIDER_DISABLED');
      expect(repo.data.users.some((u) => u.email === disabledProviderEmail)).toBe(false);
    } finally {
      mockAdminAuthOps.getUserByEmail = null;
      mockAdminAuthOps.createUser = null;
      mockAdminAuthOps.deleteUser = null;
      activeSpy.mockRestore();
      adminAppSpy.mockRestore();
    }
  });
});
