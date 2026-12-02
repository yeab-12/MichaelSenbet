export interface EnvValidationReport {
  isProduction: boolean;
  ok: boolean;
  errors: string[];
  warnings: string[];
  flags: {
    sessionSecretConfigured: boolean;
    allowedOriginsConfigured: boolean;
    firebaseServiceAccountConfigured: boolean;
    allowGcpAdcInProduction: boolean;
    resendConfigured: boolean;
    emailFromConfigured: boolean;
    emailDeliveryEnabled: boolean;
    geminiConfigured: boolean;
    appUrlConfigured: boolean;
    demoRoleSwitcherEnabled: boolean;
  };
}

const PLACEHOLDER_VALUES = new Set([
  'my_gemini_api_key',
  'my_app_url',
  'changeme',
  'replace_me',
  'example',
  'your_secret_here',
  'placeholder',
  'replace_with_64_char_random_hex_secret',
]);

export function isRealEnvValue(val: string | undefined): boolean {
  const s = (val || '').trim();
  if (!s) return false;
  return !PLACEHOLDER_VALUES.has(s.toLowerCase());
}

export function isValidEmailAddress(raw: string | undefined): boolean {
  const s = (raw || '').trim();
  if (!isRealEnvValue(s)) return false;
  const extracted = s.replace(/^.*<([^>]+)>$/, '$1').trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(extracted);
}

export function isProductionEnv(env: Record<string, string | undefined> = process.env): boolean {
  return env.NODE_ENV === 'production';
}

export function isDemoRoleSwitcherEnabled(env: Record<string, string | undefined> = process.env): boolean {
  const raw = (env.ENABLE_DEMO_ROLE_SWITCHER || '').trim().toLowerCase();
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  // Enabled by default ONLY outside production so live deployments never allow unauthenticated role switching
  return !isProductionEnv(env);
}

export function parseAllowedOriginsEnv(raw: string | undefined): {
  origins: string[];
  invalidEntries: string[];
  insecureHttpEntries: string[];
} {
  const entries = (raw || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const origins: string[] = [];
  const invalidEntries: string[] = [];
  const insecureHttpEntries: string[] = [];

  for (const entry of entries) {
    if (!isRealEnvValue(entry)) {
      invalidEntries.push(entry);
      continue;
    }
    try {
      const parsed = new URL(entry);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        invalidEntries.push(entry);
        continue;
      }
      if (parsed.protocol !== 'https:') {
        insecureHttpEntries.push(parsed.origin);
      }
      origins.push(parsed.origin);
    } catch {
      invalidEntries.push(entry);
    }
  }

  return { origins, invalidEntries, insecureHttpEntries };
}

export function resolvePublicBaseUrl(
  req?: { protocol?: string; headers?: Record<string, unknown>; get?(name: string): string | undefined },
  env: Record<string, string | undefined> = process.env
): string {
  const appUrl = (env.APP_URL || '').trim();
  if (isRealEnvValue(appUrl)) {
    try {
      return new URL(appUrl).origin;
    } catch {
      // fall through
    }
  }

  const host = req?.get?.('host') || (typeof req?.headers?.host === 'string' ? req.headers.host : '');
  const fwdProto =
    typeof req?.headers?.['x-forwarded-proto'] === 'string'
      ? req.headers['x-forwarded-proto'].split(',')[0].trim()
      : '';
  const proto = fwdProto || req?.protocol || (isProductionEnv(env) ? 'https' : 'http');

  const { origins } = parseAllowedOriginsEnv(env.ALLOWED_ORIGINS);
  if (host) {
    const hostOrigin = `${proto}://${host}`;
    if (origins.includes(hostOrigin)) return hostOrigin;
  }
  if (origins.length > 0) return origins[0];

  const vercelProd = (env.VERCEL_PROJECT_PRODUCTION_URL || '').trim();
  if (vercelProd) return `https://${vercelProd.replace(/^https?:\/\//, '')}`;

  const vercelUrl = (env.VERCEL_URL || '').trim();
  if (vercelUrl) return `https://${vercelUrl.replace(/^https?:\/\//, '')}`;

  return host ? `${proto}://${host}` : 'http://localhost:3000';
}

export interface ParsedServiceAccount {
  projectId: string;
  clientEmail: string;
  privateKey: string;
  project_id: string;
  client_email: string;
  private_key: string;
  [key: string]: unknown;
}

export function parseServiceAccountJson(raw: string | undefined): {
  ok: boolean;
  value?: ParsedServiceAccount;
  error?: string;
} {
  let candidate = (raw || '').trim();
  if (!candidate) {
    return { ok: false, error: 'FIREBASE_SERVICE_ACCOUNT_JSON is empty.' };
  }

  // Strip accidental matching outer quotes copied from shell/.env/Vercel UI
  if (
    (candidate.startsWith("'") && candidate.endsWith("'")) ||
    (candidate.startsWith('"') && candidate.endsWith('"'))
  ) {
    const inner = candidate.slice(1, -1).trim();
    if (inner.startsWith('{') || inner.startsWith('eyJ')) {
      candidate = inner;
    }
  }

  // Support base64-encoded service account JSON if provided
  if (!candidate.startsWith('{') && /^[A-Za-z0-9+/=]+$/.test(candidate)) {
    try {
      const decoded = Buffer.from(candidate, 'base64').toString('utf-8').trim();
      if (decoded.startsWith('{')) {
        candidate = decoded;
      }
    } catch {
      // fall through to JSON.parse check
    }
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(candidate) as Record<string, unknown>;
  } catch {
    // Handle literal unescaped newlines inside private_key if pasted multi-line
    try {
      const normalizedNewlines = candidate.replace(/\r\n/g, '\n').replace(/\n/g, '\\n');
      parsed = JSON.parse(normalizedNewlines) as Record<string, unknown>;
    } catch {
      return { ok: false, error: 'FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON.' };
    }
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'FIREBASE_SERVICE_ACCOUNT_JSON did not parse to a JSON object.' };
  }

  if (typeof parsed.type === 'string' && parsed.type.trim() !== 'service_account') {
    return {
      ok: false,
      error: 'FIREBASE_SERVICE_ACCOUNT_JSON must have type="service_account".',
    };
  }

  const projectId = typeof parsed.project_id === 'string' ? parsed.project_id.trim() : '';
  const clientEmail = typeof parsed.client_email === 'string' ? parsed.client_email.trim() : '';
  const rawPrivateKey = typeof parsed.private_key === 'string' ? parsed.private_key : '';
  const privateKey = rawPrivateKey.replace(/\\\\n|\\n/g, '\n').trim();

  if (!projectId || !clientEmail || !privateKey || !privateKey.includes('PRIVATE KEY')) {
    return {
      ok: false,
      error: 'FIREBASE_SERVICE_ACCOUNT_JSON is missing required project_id, client_email, or private_key fields.',
    };
  }

  return {
    ok: true,
    value: {
      ...parsed,
      projectId,
      clientEmail,
      privateKey,
      project_id: projectId,
      client_email: clientEmail,
      private_key: privateKey,
    },
  };
}

export function validateStartupEnv(env: Record<string, string | undefined> = process.env): EnvValidationReport {
  const isProduction = isProductionEnv(env);
  const errors: string[] = [];
  const warnings: string[] = [];

  const sessionSecret = (env.SESSION_SIGNING_SECRET || '').trim();
  const allowedOriginsRaw = (env.ALLOWED_ORIGINS || '').trim();
  const saJson = (env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  const allowGcpAdcInProduction = env.ALLOW_GCP_ADC_IN_PRODUCTION === 'true';
  const resendKey = (env.RESEND_API_KEY || '').trim();
  const emailFrom = (env.EMAIL_FROM || '').trim();
  const geminiKey = (env.GEMINI_API_KEY || '').trim();
  const appUrl = (env.APP_URL || '').trim();
  const allowHttpInProd = env.ALLOW_HTTP_IN_PRODUCTION === 'true';

  // REQUIRED IN PRODUCTION #1: SESSION_SIGNING_SECRET
  const sessionSecretConfigured = isRealEnvValue(sessionSecret) && sessionSecret.length >= 32;
  if (!sessionSecretConfigured) {
    const msg = 'SESSION_SIGNING_SECRET must be set to at least 32 non-placeholder characters.';
    if (isProduction) errors.push(msg);
    else warnings.push(`${msg} Using ephemeral per-process development signing secret.`);
  }

  // REQUIRED IN PRODUCTION #2: ALLOWED_ORIGINS
  const parsedOrigins = parseAllowedOriginsEnv(allowedOriginsRaw);
  const allowedOriginsConfigured =
    parsedOrigins.origins.length > 0 && parsedOrigins.invalidEntries.length === 0;
  if (!allowedOriginsRaw) {
    const msg =
      'ALLOWED_ORIGINS must be set in production to your deployment origin(s), e.g. https://your-app.vercel.app.';
    if (isProduction) errors.push(msg);
    else warnings.push(`${msg} Localhost origins are permitted automatically in development.`);
  } else {
    if (parsedOrigins.invalidEntries.length > 0) {
      const msg = 'ALLOWED_ORIGINS contains one or more invalid URL entries.';
      if (isProduction) errors.push(msg);
      else warnings.push(msg);
    }
    if (isProduction && !allowHttpInProd && parsedOrigins.insecureHttpEntries.length > 0) {
      errors.push('ALLOWED_ORIGINS entries must use https:// in production.');
    }
  }

  // SAFETY GUARD: Demo Role Switcher must NEVER be enabled in production
  const demoRoleSwitcherEnabled = isDemoRoleSwitcherEnabled(env);
  if (isProduction && demoRoleSwitcherEnabled) {
    errors.push('ENABLE_DEMO_ROLE_SWITCHER must NOT be set to true in production.');
  }

  // OPTIONAL #1: FIREBASE_SERVICE_ACCOUNT_JSON & ALLOW_GCP_ADC_IN_PRODUCTION
  let firebaseServiceAccountConfigured = false;
  const envProjectId = (env.FIREBASE_PROJECT_ID || '').trim();
  if (saJson) {
    const parsedSa = parseServiceAccountJson(saJson);
    if (parsedSa.ok && parsedSa.value) {
      firebaseServiceAccountConfigured = true;
      if (envProjectId && parsedSa.value.project_id !== envProjectId) {
        const mismatchMsg = `FIREBASE_SERVICE_ACCOUNT_JSON project_id ("${parsedSa.value.project_id}") does not match FIREBASE_PROJECT_ID ("${envProjectId}").`;
        if (isProduction) errors.push(mismatchMsg);
        else warnings.push(mismatchMsg);
      }
    } else {
      const msg = parsedSa.error || 'FIREBASE_SERVICE_ACCOUNT_JSON is invalid.';
      if (isProduction) errors.push(msg);
      else warnings.push(msg);
    }
  } else if (!allowGcpAdcInProduction) {
    warnings.push(
      'FIREBASE_SERVICE_ACCOUNT_JSON is unset. Set it (or ALLOW_GCP_ADC_IN_PRODUCTION=true on GCP) when using persistent Cloud Firestore in production.'
    );
  }

  // OPTIONAL #2: RESEND_API_KEY & EMAIL_FROM (Resend optional without verified custom domain)
  const resendConfigured = isRealEnvValue(resendKey);
  const emailFromIsDefaultPlaceholder =
    emailFrom.toLowerCase().includes('yourdomain.org') || emailFrom.toLowerCase().includes('example.com');
  const emailFromConfigured = !emailFromIsDefaultPlaceholder && isValidEmailAddress(emailFrom);
  const emailDeliveryEnabled = resendConfigured && emailFromConfigured;

  if (resendConfigured && !emailFromConfigured) {
    const msg = 'EMAIL_FROM must be a valid verified sender email address when RESEND_API_KEY is configured.';
    if (isProduction) errors.push(msg);
    else warnings.push(msg);
  } else if (!resendConfigured && emailFrom && !emailFromIsDefaultPlaceholder && !isValidEmailAddress(emailFrom)) {
    warnings.push('EMAIL_FROM format is invalid and will remain inactive until RESEND_API_KEY is set.');
  } else if (!emailDeliveryEnabled) {
    warnings.push(
      'Resend email delivery is disabled (RESEND_API_KEY / EMAIL_FROM not configured). Registration and login remain active; password reset will inform users email delivery is unavailable.'
    );
  }

  // OPTIONAL #3: GEMINI_API_KEY
  const geminiConfigured = isRealEnvValue(geminiKey);
  if (!geminiConfigured) {
    warnings.push(
      'GEMINI_API_KEY is not set; the Orthodox AI Learning Assistant will return safe offline curriculum guidance.'
    );
  }

  // OPTIONAL #4: APP_URL (Vercel provides host/VERCEL_URL dynamically)
  let appUrlConfigured = false;
  if (isRealEnvValue(appUrl)) {
    try {
      const parsedUrl = new URL(appUrl);
      appUrlConfigured = true;
      if (isProduction && parsedUrl.protocol !== 'https:' && !allowHttpInProd) {
        errors.push('APP_URL must use https:// when configured in production.');
      }
    } catch {
      const msg = 'APP_URL is not a valid URL.';
      if (isProduction) errors.push(msg);
      else warnings.push(msg);
    }
  } else {
    warnings.push(
      'APP_URL is unset; base URLs will derive automatically from ALLOWED_ORIGINS or Vercel deployment headers.'
    );
  }

  return {
    isProduction,
    ok: errors.length === 0,
    errors,
    warnings,
    flags: {
      sessionSecretConfigured,
      allowedOriginsConfigured,
      firebaseServiceAccountConfigured,
      allowGcpAdcInProduction,
      resendConfigured,
      emailFromConfigured,
      emailDeliveryEnabled,
      geminiConfigured,
      appUrlConfigured,
      demoRoleSwitcherEnabled,
    },
  };
}
