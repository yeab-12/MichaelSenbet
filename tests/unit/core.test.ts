import { describe, expect, it } from 'vitest';
import {
  calculateAgeYears,
  hashPassword,
  sanitizeUserForCaller,
  scrubAuditText,
  sha256Hex,
  signFileDownloadUrl,
  verifyFileSignature,
  verifyMagicBytes,
  verifyPassword,
} from '../../server/security.ts';
import {
  formatDualDate,
  formatDualDateText,
  getEthiopianMonthDays,
  isEthiopianLeapYear,
  toEthiopianDate,
} from '../../src/utils/ethiopianCalendar.ts';
import { computeMezmurProgress, parseMezmurVerses } from '../../src/utils/mezmurVerses.ts';
import { getEffectiveApiBaseUrl } from '../../src/utils/authFetch.ts';
import { UserRecord } from '../../server/types.ts';

describe('Security, Safeguarding & Privacy Helpers', () => {
  it('hashes passwords with unique salts and verifies correctly', () => {
    const h1 = hashPassword('Orthodox#2026');
    const h2 = hashPassword('Orthodox#2026');
    expect(h1).not.toEqual(h2);
    expect(verifyPassword('Orthodox#2026', h1)).toBe(true);
    expect(verifyPassword('WrongPass', h1)).toBe(false);
    expect(verifyPassword('Orthodox#2026', 'malformed-hash')).toBe(false);
  });

  it('produces deterministic SHA-256 hex digests', () => {
    const a = sha256Hex('reset-token-123');
    const b = sha256Hex('reset-token-123');
    expect(a).toHaveLength(64);
    expect(a).toEqual(b);
  });

  it('calculates student age accurately for minor <18 safeguarding', () => {
    const now = new Date();
    const y12 = new Date(Date.UTC(now.getUTCFullYear() - 12, now.getUTCMonth(), now.getUTCDate()));
    const y22 = new Date(Date.UTC(now.getUTCFullYear() - 22, now.getUTCMonth(), now.getUTCDate()));
    expect(calculateAgeYears(y12.toISOString().slice(0, 10))).toBe(12);
    expect(calculateAgeYears(y22.toISOString().slice(0, 10))).toBe(22);
    expect(calculateAgeYears('invalid-date')).toBeNull();
  });

  it('scrubs passwords, API keys, JWTs, and confessor notes from audit logs', () => {
    const raw =
      'Attempt failed password=Secret123, token=abc999, key=AIzaSyDummyKey1234567890123456, spiritualFather=Abba Samuel';
    const clean = scrubAuditText(raw);
    expect(clean).not.toContain('Secret123');
    expect(clean).not.toContain('abc999');
    expect(clean).not.toContain('AIzaSyDummyKey');
    expect(clean).not.toContain('Abba Samuel');
    expect(clean).toContain('[REDACTED]');
    expect(clean).toContain('[CONFIDENTIAL]');
  });

  it('redacts pastoral fields for unauthorized roles while allowing owner and System Admin', () => {
    const student: UserRecord = {
      id: 'stu-1',
      name: 'Dawit',
      email: 'dawit@example.org',
      passwordHash: 'salt:hash',
      role: 'STUDENT',
      status: 'ACTIVE',
      spiritualFather: 'Memhir Tesfaye',
      baptismStatus: 'BAPTIZED',
      createdAt: '2026-01-01T00:00:00Z',
    };

    const byTeacher = sanitizeUserForCaller(student, { id: 'teach-1', role: 'TEACHER' });
    expect((byTeacher as any).passwordHash).toBeUndefined();
    expect(byTeacher.spiritualFather).toBeUndefined();
    expect(byTeacher.baptismStatus).toBeUndefined();

    const bySelf = sanitizeUserForCaller(student, { id: 'stu-1', role: 'STUDENT' });
    expect(bySelf.spiritualFather).toBe('Memhir Tesfaye');
    expect(bySelf.baptismStatus).toBe('BAPTIZED');

    const byAdmin = sanitizeUserForCaller(student, { id: 'adm-1', role: 'SYSTEM_ADMIN' });
    expect(byAdmin.spiritualFather).toBe('Memhir Tesfaye');
    expect(byAdmin.baptismStatus).toBe('BAPTIZED');
  });

  it('signs and validates HMAC download URLs and checks magic bytes', () => {
    const signed = signFileDownloadUrl('file-test-01', 120);
    expect(verifyFileSignature('file-test-01', String(signed.exp), signed.sig)).toBe(true);
    expect(verifyFileSignature('file-test-01', String(signed.exp - 5000), signed.sig)).toBe(false);
    expect(verifyFileSignature('file-other', String(signed.exp), signed.sig)).toBe(false);

    expect(verifyMagicBytes('application/pdf', Buffer.from('%PDF-1.7\n'))).toBe(true);
    expect(verifyMagicBytes('application/pdf', Buffer.from('NOTPDF'))).toBe(false);
    expect(verifyMagicBytes('image/png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d]))).toBe(true);
  });
});

describe('Ethiopian Calendar & Trilingual Formatting', () => {
  it('recognizes Ethiopian leap years (year % 4 === 3) and Pagume days', () => {
    expect(isEthiopianLeapYear(2015)).toBe(true);
    expect(isEthiopianLeapYear(2016)).toBe(false);
    expect(getEthiopianMonthDays(2015, 13)).toBe(6);
    expect(getEthiopianMonthDays(2016, 13)).toBe(5);
    expect(getEthiopianMonthDays(2018, 1)).toBe(30);
  });

  it('converts Gregorian dates accurately and formats Amharic, Oromo, and English dual dates', () => {
    // 2025-09-11 is Meskerem 1, 2018 E.C.
    const eth = toEthiopianDate('2025-09-11');
    expect(eth.year).toBe(2018);
    expect(eth.month).toBe(1);
    expect(eth.day).toBe(1);

    const dualAm = formatDualDate('2025-09-11', 'am');
    expect(dualAm.ethiopian).toContain('መስከረም');
    expect(dualAm.gregorian).toContain('Sep');

    const textOm = formatDualDateText('2025-09-11', 'om');
    expect(textOm).toContain('Fulbaana');
    expect(textOm).toContain('2025');
  });
});

describe('Mezmur Stanza Parsing & Memorization Progress', () => {
  it('splits multi-stanza lyrics by blank line and computes progress percentage', () => {
    const lyrics = 'Stanza 1 line A\nStanza 1 line B\n\nStanza 2 line A\nStanza 2 line B';
    const verses = parseMezmurVerses(lyrics);
    expect(verses).toHaveLength(2);

    const partial = computeMezmurProgress(lyrics, [0], false);
    expect(partial.totalVerses).toBe(2);
    expect(partial.memorizedCount).toBe(1);
    expect(partial.percent).toBe(50);
    expect(partial.isFullyMemorized).toBe(false);

    const complete = computeMezmurProgress(lyrics, [0, 1], false);
    expect(complete.percent).toBe(100);
    expect(complete.isFullyMemorized).toBe(true);
  });
});

describe('API Base URL Resolution Safety', () => {
  it('ignores loopback or insecure HTTP VITE_API_BASE_URL overrides so browser fetches stay same-origin', () => {
    expect(
      getEffectiveApiBaseUrl('http://localhost:3000', {
        origin: 'https://ais-dev-example.europe-west1.run.app',
        protocol: 'https:',
      })
    ).toBe('');
    expect(
      getEffectiveApiBaseUrl('http://localhost:3000', {
        origin: 'http://127.0.0.1:3000',
        protocol: 'http:',
      })
    ).toBe('');
    expect(
      getEffectiveApiBaseUrl('http://api.example.com', {
        origin: 'https://alemgena.vercel.app',
        protocol: 'https:',
      })
    ).toBe('');
    expect(
      getEffectiveApiBaseUrl('https://api.example.com', {
        origin: 'https://alemgena.vercel.app',
        protocol: 'https:',
      })
    ).toBe('https://api.example.com');
  });
});
