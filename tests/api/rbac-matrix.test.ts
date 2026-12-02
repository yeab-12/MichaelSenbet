import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import http from 'http';
import { AddressInfo } from 'net';
import { createApp } from '../../server/app.ts';
import { repo } from '../../server/db/repository.ts';

class CookieClient {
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
        if (!val) {
          delete this.cookies[name];
        } else {
          this.cookies[name] = val;
        }
      }
    }
  }

  private cookieHeader(): string {
    return Object.entries(this.cookies)
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
      .join('; ');
  }

  getCsrf(): string {
    return this.cookies['stmichael_csrf'] || '';
  }

  async req(
    method: string,
    path: string,
    body?: unknown,
    opts: { omitCsrf?: boolean; omitCookies?: boolean } = {}
  ): Promise<{ status: number; json: any }> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (!opts.omitCookies && Object.keys(this.cookies).length > 0) {
      headers['Cookie'] = this.cookieHeader();
    }
    if (!opts.omitCsrf && method !== 'GET' && this.cookies['stmichael_csrf']) {
      headers['X-CSRF-Token'] = this.cookies['stmichael_csrf'];
    }
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    this.updateCookies(res);
    let json: any = null;
    try {
      json = await res.json();
    } catch {
      json = null;
    }
    return { status: res.status, json };
  }

  async switchRole(role: string) {
    return this.req('POST', '/api/v1/auth/switch-role', { role }, { omitCsrf: true });
  }
}

describe('API RBAC Matrix, CSRF, Safeguarding & Certificate Guardrails', () => {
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

  it('rejects unauthenticated access to protected student and privacy endpoints (401)', async () => {
    const guest = new CookieClient(baseUrl);
    const r1 = await guest.req('GET', '/api/v1/enrollments/my');
    const r2 = await guest.req('GET', '/api/v1/privacy/export-my-data');
    expect(r1.status).toBe(401);
    expect(r2.status).toBe(401);
  });

  it('enforces CSRF header verification on cookie-authenticated mutations', async () => {
    const student = new CookieClient(baseUrl);
    const sw = await student.switchRole('STUDENT');
    expect(sw.status).toBe(200);
    expect(student.getCsrf()).toBeTruthy();

    const blocked = await student.req(
      'PATCH',
      '/api/v1/auth/profile/me',
      { phone: '+251911000111' },
      { omitCsrf: true }
    );
    expect(blocked.status).toBe(403);

    const allowed = await student.req('PATCH', '/api/v1/auth/profile/me', {
      phone: '+251911000111',
    });
    expect(allowed.status).toBe(200);
  });

  it('enforces role permissions strictly across all 6 personas', async () => {
    const student = new CookieClient(baseUrl);
    await student.switchRole('STUDENT');
    expect((await student.req('GET', '/api/v1/users')).status).toBe(403);
    expect((await student.req('GET', '/api/v1/audit-logs')).status).toBe(403);
    expect(
      (await student.req('POST', '/api/v1/courses', { title: 'Test', titleAm: 'ሙከራ' })).status
    ).toBe(403);
    expect(
      (await student.req('POST', '/api/v1/mezmurs', { title: 'Test', titleAm: 'መዝሙር' })).status
    ).toBe(403);

    const teacher = new CookieClient(baseUrl);
    await teacher.switchRole('TEACHER');
    expect((await teacher.req('GET', '/api/v1/students')).status).toBe(200);
    expect((await teacher.req('GET', '/api/v1/users')).status).toBe(403);
    expect(
      (await teacher.req('POST', '/api/v1/announcements', { title: 'Global Only Notice' })).status
    ).toBe(403);

    const courseAdmin = new CookieClient(baseUrl);
    await courseAdmin.switchRole('COURSE_ADMIN');
    expect((await courseAdmin.req('GET', '/api/v1/admin/backup')).status).toBe(403);

    const mezmurAdmin = new CookieClient(baseUrl);
    await mezmurAdmin.switchRole('MEZMUR_ADMIN');
    expect((await mezmurAdmin.req('GET', '/api/v1/audit-logs')).status).toBe(403);

    const sysAdmin = new CookieClient(baseUrl);
    await sysAdmin.switchRole('SYSTEM_ADMIN');
    expect((await sysAdmin.req('GET', '/api/v1/users')).status).toBe(200);
    expect((await sysAdmin.req('GET', '/api/v1/audit-logs')).status).toBe(200);
  });

  it('returns identical forgot-password response for existing and non-existent emails', async () => {
    const client = new CookieClient(baseUrl);
    const existing = await client.req('POST', '/api/v1/auth/forgot-password', {
      email: 'abebe.student@stmichael.org',
    });
    const missing = await client.req('POST', '/api/v1/auth/forgot-password', {
      email: 'nobody-here-999@example.org',
    });
    expect(existing.status).toBe(200);
    expect(missing.status).toBe(200);
    expect(existing.json.message).toEqual(missing.json.message);
  });

  it('blocks minor (<18) registration without guardian consent, then allows admin approval once consented', async () => {
    const anon = new CookieClient(baseUrl);
    const minorEmail = `minor-${Date.now()}@example.org`;

    const missingConsent = await anon.req('POST', '/api/v1/auth/register', {
      name: 'Yohannes Test Minor',
      baptismalName: 'Haile Michael',
      email: minorEmail,
      password: 'Password123',
      dateOfBirth: '2014-05-10',
      guardianName: 'Ato Kebede',
      guardianPhone: '+251911223344',
      guardianConsent: false,
    });
    expect(missingConsent.status).toBe(400);

    const validMinor = await anon.req('POST', '/api/v1/auth/register', {
      name: 'Yohannes Test Minor',
      baptismalName: 'Haile Michael',
      email: minorEmail,
      password: 'Password123',
      dateOfBirth: '2014-05-10',
      guardianName: 'Ato Kebede',
      guardianPhone: '+251911223344',
      guardianConsent: true,
    });
    expect(validMinor.status).toBe(201);
    expect(validMinor.json.user.isMinor).toBe(true);
    expect(validMinor.json.user.status).toBe('PENDING_APPROVAL');

    const newId = validMinor.json.user.id;
    const sysAdmin = new CookieClient(baseUrl);
    await sysAdmin.switchRole('SYSTEM_ADMIN');
    const pendingRes = await sysAdmin.req('GET', '/api/v1/registrations/pending');
    expect(pendingRes.status).toBe(200);
    expect(pendingRes.json.pending.some((p: any) => p.id === newId)).toBe(true);

    const approveRes = await sysAdmin.req('POST', `/api/v1/registrations/${newId}/approve`, {});
    expect(approveRes.status).toBe(200);
    expect(approveRes.json.user.status).toBe('ACTIVE');
  });

  it('issues a certificate upon 100% completion, verifies publicly, and blocks duplicate issuance (409)', async () => {
    const courseAdmin = new CookieClient(baseUrl);
    await courseAdmin.switchRole('COURSE_ADMIN');

    const createdCourse = await courseAdmin.req('POST', '/api/v1/courses', {
      title: 'Certificate Guardrail Test Course',
      titleAm: 'የምስክር ወረቀት ሙከራ ኮርስ',
      titleOm: 'Koorsee Qormaata Waraqaa Ragaa',
      description: 'Test course for transactional duplicate-certificate prevention.',
      category: 'DOGMA',
      gradeLevel: 'All Grades',
      isPublished: true,
    });
    expect(createdCourse.status).toBe(201);
    const courseId = createdCourse.json.course.id;

    const createdLesson = await courseAdmin.req('POST', `/api/v1/courses/${courseId}/lessons`, {
      title: 'Intro Lesson',
      titleAm: 'መግቢያ ትምህርት',
      type: 'TEXT',
      contentBody: 'Lesson body for completion.',
      durationMinutes: 5,
    });
    expect(createdLesson.status).toBe(201);
    const lessonId = createdLesson.json.lesson.id;

    const student = new CookieClient(baseUrl);
    await student.switchRole('STUDENT');
    const enr = await student.req('POST', '/api/v1/enrollments', { courseId });
    expect([200, 201]).toContain(enr.status);

    const comp = await student.req('POST', `/api/v1/enrollments/${courseId}/complete-lesson`, {
      lessonId,
    });
    expect(comp.status).toBe(200);

    const issued = await student.req('POST', '/api/v1/certificates/issue', { courseId });
    expect(issued.status).toBe(201);
    const certCode = issued.json.certificate.certificateCode;

    const anon = new CookieClient(baseUrl);
    const verified = await anon.req('GET', `/api/v1/certificates/verify/${encodeURIComponent(certCode)}`);
    expect(verified.status).toBe(200);
    expect(verified.json.valid).toBe(true);
    expect(verified.json.certificate.email).toBeUndefined();

    const dup = await student.req('POST', '/api/v1/certificates/issue', { courseId });
    expect(dup.status).toBe(409);
    expect(dup.json.code).toBe('DUPLICATE_CERTIFICATE');
  });
});
