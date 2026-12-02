export type FirebaseAuthErrorCategory =
  | 'NOT_FOUND'
  | 'DUPLICATE_EMAIL'
  | 'VALIDATION_ERROR'
  | 'AUTH_PROVIDER_DISABLED'
  | 'AUTH_NOT_CONFIGURED'
  | 'PERMISSION_OR_API_DISABLED'
  | 'CREDENTIAL_OR_PROJECT_ERROR'
  | 'TRANSIENT_UNAVAILABLE'
  | 'UNKNOWN_AUTH_ERROR';

export interface ClassifiedFirebaseAuthError {
  category: FirebaseAuthErrorCategory;
  httpStatus: number;
  apiCode: string;
  userMessage: string;
  rawCode: string;
  upstreamHttpStatus?: number;
  safeDiagnostic: string;
}

function sanitizeDiagnosticText(raw: string): string {
  return raw
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(/-----BEGIN[^-]+PRIVATE KEY-----[\s\S]*?-----END[^-]+PRIVATE KEY-----/g, '[REDACTED_PRIVATE_KEY]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 320);
}

export function classifyFirebaseAuthError(err: unknown): ClassifiedFirebaseAuthError {
  const anyErr = err as {
    code?: unknown;
    message?: unknown;
    errorInfo?: { code?: unknown; message?: unknown };
    httpResponse?: { status?: unknown; data?: any };
    cause?: { code?: unknown; message?: unknown; response?: { status?: unknown; data?: any } };
  } | null;

  const rawCode = String(anyErr?.code || anyErr?.errorInfo?.code || anyErr?.cause?.code || '').trim();
  const normalizedCode = rawCode.toLowerCase();

  const upstreamHttpStatusRaw =
    anyErr?.httpResponse?.status ?? anyErr?.cause?.response?.status;
  const upstreamHttpStatus =
    typeof upstreamHttpStatusRaw === 'number' ? upstreamHttpStatusRaw : undefined;

  const serverErrorData = anyErr?.httpResponse?.data ?? anyErr?.cause?.response?.data;
  let serverErrorDetail = '';
  if (typeof serverErrorData === 'string') {
    serverErrorDetail = serverErrorData;
  } else if (serverErrorData && typeof serverErrorData === 'object') {
    const nestedErr = (serverErrorData as { error?: { message?: unknown; status?: unknown } }).error;
    if (nestedErr) {
      serverErrorDetail = [nestedErr.status, nestedErr.message].filter(Boolean).join(': ');
    }
  }

  const baseMsg = String(anyErr?.message || anyErr?.errorInfo?.message || anyErr?.cause?.message || '');
  const combinedDetail = [baseMsg, serverErrorDetail].filter(Boolean).join(' | ');
  const detailLower = combinedDetail.toLowerCase();
  const safeDiagnostic = sanitizeDiagnosticText(combinedDetail || rawCode || 'Unknown Firebase Auth error');

  if (normalizedCode === 'auth/user-not-found' || normalizedCode === 'user-not-found') {
    return {
      category: 'NOT_FOUND',
      httpStatus: 404,
      apiCode: 'USER_NOT_FOUND',
      userMessage: 'User not found',
      rawCode,
      upstreamHttpStatus,
      safeDiagnostic,
    };
  }

  if (normalizedCode === 'auth/email-already-exists' || normalizedCode === 'email-already-exists') {
    return {
      category: 'DUPLICATE_EMAIL',
      httpStatus: 409,
      apiCode: 'EMAIL_ALREADY_REGISTERED',
      userMessage:
        'በዚህ ኢሜይል አድራሻ የተመዘገበ መለያ አለ (An account with this email already exists)',
      rawCode,
      upstreamHttpStatus,
      safeDiagnostic,
    };
  }

  if (
    normalizedCode === 'auth/invalid-email' ||
    normalizedCode === 'auth/invalid-password' ||
    normalizedCode === 'auth/invalid-display-name'
  ) {
    return {
      category: 'VALIDATION_ERROR',
      httpStatus: 400,
      apiCode: 'VALIDATION_ERROR',
      userMessage:
        'የገባው ኢሜይል ወይም የይለፍ ቃል ትክክል አይደለም (Invalid email or password format)',
      rawCode,
      upstreamHttpStatus,
      safeDiagnostic,
    };
  }

  if (
    normalizedCode === 'auth/operation-not-allowed' ||
    detailLower.includes('operation_not_allowed') ||
    detailLower.includes('password sign-in is disabled')
  ) {
    return {
      category: 'AUTH_PROVIDER_DISABLED',
      httpStatus: 503,
      apiCode: 'FIREBASE_AUTH_PROVIDER_DISABLED',
      userMessage:
        'የተማሪ መለያ መመዝገቢያ አገልግሎት ለጊዜው አልተከፈተም። እባክዎ የሰንበት ትምህርት ቤቱን አስተዳዳሪ ያነጋግሩ። (Email/Password sign-up is not currently enabled in Firebase Authentication.)',
      rawCode,
      upstreamHttpStatus,
      safeDiagnostic,
    };
  }

  if (
    normalizedCode === 'auth/configuration-not-found' ||
    detailLower.includes('configuration_not_found')
  ) {
    return {
      category: 'AUTH_NOT_CONFIGURED',
      httpStatus: 503,
      apiCode: 'FIREBASE_AUTH_NOT_CONFIGURED',
      userMessage:
        'የFirebase ማረጋገጫ አገልግሎት ገና አልተዋቀረም። እባክዎ የሰንበት ትምህርት ቤቱን አስተዳዳሪ ያነጋግሩ። (Firebase Authentication service is not yet configured for this project.)',
      rawCode,
      upstreamHttpStatus,
      safeDiagnostic,
    };
  }

  if (
    normalizedCode === 'auth/insufficient-permission' ||
    upstreamHttpStatus === 403 ||
    detailLower.includes('insufficient permission') ||
    detailLower.includes('permission_denied') ||
    detailLower.includes('permission denied') ||
    detailLower.includes('identity toolkit api has not been used') ||
    detailLower.includes('identitytoolkit.googleapis.com') ||
    detailLower.includes('service_disabled') ||
    detailLower.includes('caller does not have permission')
  ) {
    return {
      category: 'PERMISSION_OR_API_DISABLED',
      httpStatus: 503,
      apiCode: 'FIREBASE_AUTH_PERMISSION_DENIED',
      userMessage:
        'የማረጋገጫ አገልግሎቱ የአስተዳደር ፈቃድ ችግር ስላለበት ምዝገባውን አሁን ማጠናቀቅ አልተቻለም። እባክዎ አስተዳዳሪውን ያነጋግሩ። (Authentication service permissions or Identity Toolkit API need administrator configuration.)',
      rawCode,
      upstreamHttpStatus,
      safeDiagnostic,
    };
  }

  if (
    normalizedCode === 'auth/invalid-credential' ||
    normalizedCode === 'app/invalid-credential' ||
    normalizedCode === 'auth/project-not-found' ||
    normalizedCode === 'auth/invalid-project-id' ||
    detailLower.includes('invalid_grant') ||
    detailLower.includes('invalid_service_account') ||
    detailLower.includes('could not load the default credentials') ||
    detailLower.includes('failed to determine project id') ||
    detailLower.includes('project_id')
  ) {
    return {
      category: 'CREDENTIAL_OR_PROJECT_ERROR',
      httpStatus: 503,
      apiCode: 'FIREBASE_AUTH_MISCONFIGURED',
      userMessage:
        'የማረጋገጫ አገልግሎቱ ውቅር ችግር ስላለበት ምዝገባውን አሁን ማጠናቀቅ አልተቻለም። እባክዎ አስተዳዳሪውን ያነጋግሩ። (Authentication service credentials or project configuration require administrator review.)',
      rawCode,
      upstreamHttpStatus,
      safeDiagnostic,
    };
  }

  if (
    normalizedCode === 'auth/too-many-requests' ||
    normalizedCode === 'auth/network-request-failed' ||
    normalizedCode === 'auth/quota-exceeded' ||
    normalizedCode === 'etimedout' ||
    normalizedCode === 'econnreset' ||
    normalizedCode === 'econnrefused' ||
    normalizedCode === 'enotfound' ||
    normalizedCode === 'eai_again' ||
    normalizedCode === 'und_err_connect_timeout' ||
    (upstreamHttpStatus !== undefined && upstreamHttpStatus >= 500) ||
    detailLower.includes('timeout') ||
    detailLower.includes('network error') ||
    detailLower.includes('socket hang up')
  ) {
    return {
      category: 'TRANSIENT_UNAVAILABLE',
      httpStatus: 503,
      apiCode: 'FIREBASE_AUTH_UNAVAILABLE',
      userMessage:
        'የማረጋገጫ አገልግሎቱ ለጊዜው አይገኝም። እባክዎ ጥቂት ቆይተው እንደገና ይሞክሩ። (Authentication service is temporarily unavailable. Please try again shortly.)',
      rawCode,
      upstreamHttpStatus,
      safeDiagnostic,
    };
  }

  return {
    category: 'UNKNOWN_AUTH_ERROR',
    httpStatus: 500,
    apiCode: 'FIREBASE_AUTH_ERROR',
    userMessage:
      'የተማሪ ምዝገባ ማረጋገጥ አልተቻለም። እባክዎ ትንሽ ቆይተው እንደገና ይሞክሩ። (Unable to verify authentication account availability right now.)',
    rawCode,
    upstreamHttpStatus,
    safeDiagnostic,
  };
}
