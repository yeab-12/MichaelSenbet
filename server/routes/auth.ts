import crypto from 'crypto';
import express from 'express';
import { getAuth } from 'firebase-admin/auth';
import { EmailProvider, isEmailDeliveryConfigured } from '../email.ts';
import { isDemoRoleSwitcherEnabled, resolvePublicBaseUrl } from '../env.ts';
import { classifyFirebaseAuthError } from '../firebaseErrors.ts';
import { repo } from '../db/repository.ts';
import { addAuditLog, createNotification, generateStudentCode } from '../helpers.ts';
import {
  AuthContext,
  createSessionForUser,
  getAuthContext,
  GUEST_USER,
  requireAuth,
  revokeSessionFromReq,
} from '../middleware.ts';
import {
  calculateAgeYears,
  hashPassword,
  parseCookies,
  rateLimiter,
  sanitizeUserForCaller,
  setCsrfOnlyCookie,
  sha256Hex,
  verifyPassword,
} from '../security.ts';
import { UserRecord } from '../types.ts';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  googleLoginSchema,
  loginSchema,
  profileUpdateSchema,
  registerSchema,
  resetPasswordSchema,
  switchRoleSchema,
  validateBody,
} from '../validation.ts';

export function createAuthRouter(emailProvider: EmailProvider): express.Router {
  const router = express.Router();

  router.get('/csrf', (req, res) => {
    const ctx = getAuthContext(req);
    const cookies = parseCookies(req.headers.cookie);
    const token = ctx.session?.csrfToken || cookies['stmichael_csrf'] || crypto.randomBytes(24).toString('hex');
    setCsrfOnlyCookie(req, res, token);
    res.json({ success: true, csrfToken: token });
  });

  router.get('/me', (req, res) => {
    const ctx = getAuthContext(req);
    res.json({
      success: true,
      user: ctx.user,
      csrfToken: ctx.session?.csrfToken || null,
      registrationOpen: repo.data.schoolSettings.registrationOpen,
      maintenanceMode: repo.data.schoolSettings.maintenanceMode,
      demoRoleSwitcherEnabled: isDemoRoleSwitcherEnabled(),
      emailDeliveryConfigured: isEmailDeliveryConfigured(emailProvider),
    });
  });

  router.post('/switch-role', validateBody(switchRoleSchema), async (req, res) => {
    try {
      if (!isDemoRoleSwitcherEnabled()) {
        return res.status(403).json({
          success: false,
          code: 'DEMO_ROLE_SWITCH_DISABLED',
          message: 'Quick role switching is disabled in production. Please sign in with email and password.',
        });
      }

      const { role } = (req as any).validatedBody;
      revokeSessionFromReq(req, res);

      if (role === 'PUBLIC') {
        await repo.persistSessionMutation();
        return res.json({ success: true, user: GUEST_USER });
      }

      const match = repo.data.users.find((u) => u.role === role && u.status === 'ACTIVE');
      if (!match) {
        return res.status(400).json({ success: false, message: 'Role account not found' });
      }

      const { csrfToken } = createSessionForUser(req, res, match.id, undefined, { deferSave: true });
      addAuditLog(match.id, match.name, 'ROLE_SWITCH', `Switched active browser session to role: ${role}`, match.id);
      const latestLog = repo.data.auditLogs[0];
      await repo.persistSessionMutation({
        newAuditLogs: latestLog ? [latestLog] : [],
      });

      const safe = sanitizeUserForCaller(
        match,
        {
          id: match.id,
          role: match.role,
          canViewPastoralFields: match.canViewPastoralFields,
        },
        repo.data.rolePermissions
      );
      return res.json({ success: true, user: safe, csrfToken });
    } catch (err) {
      console.error('[Switch Role Error]', err instanceof Error ? err.message : err);
      if (!res.headersSent) {
        return res.status(500).json({
          success: false,
          code: 'SWITCH_ROLE_FAILED',
          message: 'Unable to switch role right now. Please try again.',
        });
      }
    }
  });

  const registerLimit = rateLimiter.middleware('register', 10, 15 * 60 * 1000);
  router.post('/register', registerLimit, validateBody(registerSchema), async (req, res) => {
    let createdFirebaseUid: string | null = null;
    let pushedUser = false;
    const createdAuditLogs: import('../types.ts').AuditLog[] = [];
    const createdNotifications: import('../types.ts').NotificationItem[] = [];
    let newUserId = '';

    try {
      if (!repo.data.schoolSettings.registrationOpen) {
        return res.status(403).json({
          success: false,
          code: 'REGISTRATION_CLOSED',
          message: 'ምዝገባ ለጊዜው ተዘግቷል (Student registration is currently closed by administration)',
        });
      }

      const body = (req as any).validatedBody;
      const email = body.email.toLowerCase().trim();

      const existing = await repo.findUserByEmail(email);
      if (existing) {
        return res.status(409).json({
          success: false,
          code: 'EMAIL_ALREADY_REGISTERED',
          message: 'በዚህ ኢሜይል አድራሻ የተመዘገበ መለያ አለ (An account with this email already exists)',
        });
      }

      // Minor Safeguarding Check (<18 requires guardian details + consent)
      const age = calculateAgeYears(body.dateOfBirth);
      const isMinor = age !== null ? age < 18 : true;
      if (isMinor) {
        if (!body.guardianName || !body.guardianName.trim()) {
          return res.status(400).json({
            success: false,
            code: 'GUARDIAN_REQUIRED',
            message: 'ከ18 ዓመት በታች ለሆኑ ተማሪዎች የወላጅ/አሳዳጊ ስም ያስፈልጋል (Guardian name is required for students under 18)',
          });
        }
        if ((!body.guardianPhone || !body.guardianPhone.trim()) && (!body.guardianEmail || !body.guardianEmail.trim())) {
          return res.status(400).json({
            success: false,
            code: 'GUARDIAN_CONTACT_REQUIRED',
            message: 'የወላጅ/አሳዳጊ ስልክ ወይም ኢሜይል ያስፈልጋል (Guardian phone or email is required for minors)',
          });
        }
        if (body.guardianConsent !== true) {
          return res.status(400).json({
            success: false,
            code: 'GUARDIAN_CONSENT_REQUIRED',
            message: 'ከ18 ዓመት በታች ለሆኑ ተማሪዎች የወላጅ/አሳዳጊ ፈቃድ ማረጋገጥ ግዴታ ነው (Parent/guardian consent is required for minors)',
          });
        }
      }

      const adminApp = repo.getAdminApp();
      const shouldSyncFirebaseAuth = repo.isFirestoreActive() && Boolean(adminApp);
      if (shouldSyncFirebaseAuth && adminApp) {
        const authClient = getAuth(adminApp);
        try {
          const existingAuthUser = await authClient.getUserByEmail(email);
          if (existingAuthUser) {
            return res.status(409).json({
              success: false,
              code: 'EMAIL_ALREADY_REGISTERED',
              message:
                'በዚህ ኢሜይል አድራሻ መለያ አስቀድሞ አለ። እባክዎ ይግቡ ወይም በGoogle ይግቡ። (An account with this email already exists in authentication. Please sign in instead.)',
            });
          }
        } catch (authLookupErr: unknown) {
          const classified = classifyFirebaseAuthError(authLookupErr);
          if (classified.category !== 'NOT_FOUND') {
            const dbHealth = repo.getHealth();
            const logFn =
              classified.category === 'AUTH_NOT_CONFIGURED' || classified.category === 'AUTH_PROVIDER_DISABLED'
                ? console.warn
                : console.error;
            logFn(
              `[Register Firebase Auth Lookup Error] project=${dbHealth.firestoreProjectId} category=${classified.category} code=${classified.rawCode || 'none'} upstreamStatus=${classified.upstreamHttpStatus ?? 'n/a'} detail=${classified.safeDiagnostic}`
            );
            return res.status(classified.httpStatus).json({
              success: false,
              code: classified.apiCode,
              message: classified.userMessage,
            });
          }
        }

        try {
          const createdAuth = await authClient.createUser({
            email,
            password: body.password,
            displayName: body.name,
            disabled: false,
          });
          createdFirebaseUid = createdAuth.uid;
        } catch (authCreateErr: unknown) {
          const classified = classifyFirebaseAuthError(authCreateErr);
          const dbHealth = repo.getHealth();
          const logFn =
            classified.category === 'AUTH_NOT_CONFIGURED' || classified.category === 'AUTH_PROVIDER_DISABLED'
              ? console.warn
              : console.error;
          logFn(
            `[Register Firebase Auth Create Error] project=${dbHealth.firestoreProjectId} category=${classified.category} code=${classified.rawCode || 'none'} upstreamStatus=${classified.upstreamHttpStatus ?? 'n/a'} detail=${classified.safeDiagnostic}`
          );
          if (classified.category === 'DUPLICATE_EMAIL') {
            return res.status(409).json({
              success: false,
              code: 'EMAIL_ALREADY_REGISTERED',
              message: classified.userMessage,
            });
          }
          if (classified.category === 'VALIDATION_ERROR') {
            return res.status(400).json({
              success: false,
              code: 'VALIDATION_ERROR',
              message: classified.userMessage,
            });
          }
          return res.status(classified.httpStatus >= 500 ? classified.httpStatus : 503).json({
            success: false,
            code: classified.apiCode === 'FIREBASE_AUTH_ERROR' ? 'FIREBASE_AUTH_CREATE_FAILED' : classified.apiCode,
            message:
              classified.apiCode === 'FIREBASE_AUTH_ERROR'
                ? 'የተማሪ መለያ በFirebase Auth መፍጠር አልተቻለም። እባክዎ ትንሽ ቆይተው ይሞክሩ። (Could not create student authentication account. Please try again later.)'
                : classified.userMessage,
          });
        }
      }

      const studentCount = repo.data.users.filter((u) => u.role === 'STUDENT').length;
      const nowIso = new Date().toISOString();
      newUserId = `user-student-${Date.now()}-${crypto.randomInt(100, 999)}`;

      const newUser: UserRecord = {
        id: newUserId,
        ...(createdFirebaseUid ? { firebaseUid: createdFirebaseUid } : {}),
        studentCode: generateStudentCode(studentCount),
        name: body.name,
        baptismalName: body.baptismalName || '',
        baptismStatus: body.baptismStatus || (body.baptismalName ? 'BAPTIZED' : 'UNKNOWN'),
        email,
        passwordHash: hashPassword(body.password),
        phone: body.phone || '',
        spiritualFather: body.spiritualFather || '',
        ...(body.dateOfBirth ? { dateOfBirth: body.dateOfBirth } : {}),
        isMinor,
        guardianName: body.guardianName || '',
        guardianPhone: body.guardianPhone || '',
        guardianEmail: body.guardianEmail || '',
        guardianConsent: isMinor ? Boolean(body.guardianConsent) : true,
        ...(body.guardianConsent ? { guardianConsentAt: nowIso } : {}),
        role: 'STUDENT',
        status: 'PENDING_APPROVAL',
        cohort: body.cohort || 'ክፍል ፲ (Grade 10)',
        gradeLevel: 'Grade 10',
        preferredLang: 'am',
        createdAt: nowIso,
      };

      repo.data.users.push(newUser);
      pushedUser = true;

      addAuditLog(
        newUser.id,
        newUser.name,
        'REGISTRATION_SUBMITTED',
        `New student registration submitted (minor=${isMinor}, guardianConsent=${newUser.guardianConsent})`,
        newUser.id
      );
      if (repo.data.auditLogs[0]) createdAuditLogs.push(repo.data.auditLogs[0]);

      // Notify System Admins
      repo.data.users
        .filter((u) => u.role === 'SYSTEM_ADMIN')
        .forEach((adm) => {
          const notif = createNotification(adm.id, {
            type: 'REGISTRATION',
            titleAm: 'አዲስ የተማሪ ምዝገባ ቀርቧል',
            titleEn: 'New Student Registration Pending',
            titleOm: 'Galmeen Barataa Haaraa Dhufeera',
            bodyAm: `${newUser.name} ማጽደቂያ በመጠባበቅ ላይ ነው።`,
            bodyEn: `${newUser.name} is awaiting administrator review.`,
            bodyOm: `${newUser.name} mirkaneessa eeggachaa jira.`,
            linkTab: 'registrations',
          });
          createdNotifications.push(notif);
        });

      const emailConfigured = isEmailDeliveryConfigured(emailProvider);
      let delivery: import('../email.ts').EmailDeliveryResult = {
        delivered: false,
        configured: emailConfigured,
        provider: emailProvider.name,
      };

      if (emailConfigured) {
        try {
          const sent = await emailProvider.sendEmail({
            to: newUser.email,
            subject: 'Alena Gena St. Michael Sunday School — Registration Received',
            text: `Peace be with you ${newUser.name},\n\nWe have received your Sunday School student registration (${newUser.studentCode}). It is currently awaiting review by a System Administrator. You will receive another notification once approved.`,
          });
          delivery = { ...sent, configured: emailConfigured };

          if (!sent.delivered) {
            addAuditLog(
              newUser.id,
              newUser.name,
              'EMAIL_DELIVERY_FAILED',
              `Registration confirmation email failed via ${sent.provider}: ${sent.error || 'unknown error'}`,
              newUser.id
            );
            if (repo.data.auditLogs[0]) createdAuditLogs.push(repo.data.auditLogs[0]);
          }

          if (isMinor && newUser.guardianEmail) {
            const guardianDelivery = await emailProvider.sendEmail({
              to: newUser.guardianEmail,
              subject: 'Alena Gena St. Michael Sunday School — Guardian Consent Confirmation',
              text: `Peace be with you ${newUser.guardianName || 'Parent/Guardian'},\n\nThis confirms that a student registration was submitted for ${newUser.name} with guardian consent recorded. Please contact the Sunday School office if you have any questions.`,
            });
            if (!guardianDelivery.delivered) {
              addAuditLog(
                newUser.id,
                newUser.name,
                'EMAIL_DELIVERY_FAILED',
                `Guardian confirmation email failed via ${guardianDelivery.provider}: ${guardianDelivery.error || 'unknown error'}`,
                newUser.id
              );
              if (repo.data.auditLogs[0]) createdAuditLogs.push(repo.data.auditLogs[0]);
            }
          }
        } catch (mailErr) {
          console.error('[Register Email Error]', mailErr instanceof Error ? mailErr.message : mailErr);
        }
      } else {
        addAuditLog(
          newUser.id,
          newUser.name,
          'REGISTRATION_EMAIL_SKIPPED',
          `Registration confirmation email skipped because email provider (${emailProvider.name}) is not configured`,
          newUser.id
        );
        if (repo.data.auditLogs[0]) createdAuditLogs.push(repo.data.auditLogs[0]);
      }

      await repo.persistNewUserRegistration(newUser, createdAuditLogs, createdNotifications);

      const safeUser = sanitizeUserForCaller(newUser, { id: newUser.id, role: 'STUDENT' });
      const emailDeliveryPayload = {
        configured: emailConfigured,
        sent: delivery.delivered,
        provider: delivery.provider,
        messageId: delivery.messageId,
      };

      return res.status(201).json({
        success: true,
        message:
          'ምዝገባዎ በተሳካ ሁኔታ ተልኳል! በሰንበት ትምህርት ቤቱ አስተዳዳሪ ተገምግሞ ሲጸድቅ መግባት ይችላሉ። (Registration submitted! Awaiting administrator approval.)',
        data: {
          user: safeUser,
          emailDelivery: emailDeliveryPayload,
        },
        emailDelivery: emailDeliveryPayload,
        user: safeUser,
      });
    } catch (err) {
      console.error('[Register Unexpected Error]', err instanceof Error ? err.message : err);

      if (pushedUser && newUserId) {
        repo.data.users = repo.data.users.filter((u) => u.id !== newUserId);
      }
      if (createdAuditLogs.length > 0) {
        const logIds = new Set(createdAuditLogs.map((l) => l.id));
        repo.data.auditLogs = repo.data.auditLogs.filter((l) => !logIds.has(l.id));
      }
      if (createdNotifications.length > 0) {
        const notifIds = new Set(createdNotifications.map((n) => n.id));
        repo.data.notifications = repo.data.notifications.filter((n) => !notifIds.has(n.id));
      }
      if (createdFirebaseUid) {
        const adminApp = repo.getAdminApp();
        if (adminApp) {
          await getAuth(adminApp)
            .deleteUser(createdFirebaseUid)
            .catch((delErr) =>
              console.error(
                '[Register Rollback Error]',
                delErr instanceof Error ? delErr.message : delErr
              )
            );
        }
      }

      if (!res.headersSent) {
        const errText = (err instanceof Error ? err.message : String(err)).toLowerCase();
        const isTransientOrFirestorePerm =
          errText.includes('unavailable') ||
          errText.includes('deadline_exceeded') ||
          errText.includes('permission_denied');
        return res.status(isTransientOrFirestorePerm ? 503 : 500).json({
          success: false,
          code: isTransientOrFirestorePerm ? 'FIRESTORE_UNAVAILABLE' : 'REGISTRATION_FAILED',
          message:
            'ምዝገባውን ማስቀመጥ አልተቻለም። እባክዎ እንደገና ይሞክሩ። (Could not complete student registration. Please try again.)',
        });
      }
    }
  });

  const loginLimit = rateLimiter.middleware('login', 15, 15 * 60 * 1000);
  router.post('/login', loginLimit, validateBody(loginSchema), async (req, res) => {
    try {
      const { email, password } = (req as any).validatedBody;
      const normalized = email.toLowerCase().trim();
      const user = await repo.findUserByEmail(normalized);

      if (user && user.lockedUntil && new Date(user.lockedUntil).getTime() > Date.now()) {
        const waitMins = Math.ceil((new Date(user.lockedUntil).getTime() - Date.now()) / 60000);
        return res.status(423).json({
          success: false,
          code: 'ACCOUNT_LOCKED',
          message: `ተደጋጋሚ የተሳሳተ ሙከራ ስለተደረገ መለያው ለ ${waitMins} ደቂቃ ተቆልፏል። (Account temporarily locked for ${waitMins} minutes after repeated failed logins.)`,
        });
      }

      if (!user || !verifyPassword(password, user.passwordHash)) {
        if (user) {
          user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;
          if (user.failedLoginAttempts >= 5) {
            user.lockedUntil = new Date(Date.now() + 15 * 60 * 1000).toISOString();
            addAuditLog(user.id, user.name, 'ACCOUNT_LOCKED', 'Locked 15m after 5 consecutive failed logins', user.id);
          } else {
            addAuditLog(user.id, user.name, 'LOGIN_FAILED', `Failed password attempt #${user.failedLoginAttempts}`, user.id);
          }
          const failLog = repo.data.auditLogs[0];
          await repo.persistSessionMutation({
            updatedUser: user,
            newAuditLogs: failLog ? [failLog] : [],
          });
        }
        return res.status(401).json({
          success: false,
          code: 'INVALID_CREDENTIALS',
          message: 'የገባው ኢሜይል ወይም የይለፍ ቃል ትክክል አይደለም (Invalid email or password)',
        });
      }

      if (user.status === 'PENDING_APPROVAL') {
        return res.status(403).json({
          success: false,
          code: 'PENDING_APPROVAL',
          message: 'የተጠቃሚ መለያዎ እስካሁን አልጸደቀም። እባክዎ የአስተዳዳሪውን ውሳኔ በትዕግሥት ይጠብቁ። (Registration pending administrator approval)',
        });
      }
      if (user.status === 'REJECTED') {
        return res.status(403).json({
          success: false,
          code: 'REGISTRATION_REJECTED',
          message: `ምዝገባዎ ውድቅ ተደርጓል: ${user.rejectionReason || 'ያልተሟላ መረጃ'}`,
        });
      }

      const hadFailureState = Boolean(user.failedLoginAttempts || user.lockedUntil);
      user.failedLoginAttempts = 0;
      delete user.lockedUntil;
      const { csrfToken } = createSessionForUser(req, res, user.id, undefined, { deferSave: true });
      addAuditLog(user.id, user.name, 'USER_LOGIN', 'User logged in via email/password', user.id);
      const loginLog = repo.data.auditLogs[0];
      await repo.persistSessionMutation({
        ...(hadFailureState ? { updatedUser: user } : {}),
        newAuditLogs: loginLog ? [loginLog] : [],
      });

      return res.json({
        success: true,
        user: sanitizeUserForCaller(
          user,
          { id: user.id, role: user.role, canViewPastoralFields: user.canViewPastoralFields },
          repo.data.rolePermissions
        ),
        csrfToken,
      });
    } catch (err) {
      console.error('[Login Unexpected Error]', err instanceof Error ? err.message : err);
      if (!res.headersSent) {
        return res.status(500).json({
          success: false,
          code: 'LOGIN_FAILED',
          message: 'መግባት አልተቻለም። እባክዎ ትንሽ ቆይተው እንደገና ይሞክሩ። (Unable to complete sign in right now. Please try again.)',
        });
      }
    }
  });

  // Cryptographically verify Firebase ID token before authenticating Google users
  router.post('/google', loginLimit, validateBody(googleLoginSchema), async (req, res) => {
    const { idToken, name } = (req as any).validatedBody;
    const adminApp = repo.getAdminApp();
    if (!adminApp) {
      return res.status(503).json({
        success: false,
        code: 'GOOGLE_AUTH_UNAVAILABLE',
        message: 'Google ID token verification is unavailable because Firebase Admin SDK is not initialized.',
      });
    }

    const authClient = getAuth(adminApp);
    let decoded;
    try {
      decoded = await authClient.verifyIdToken(idToken, true);
    } catch (err: any) {
      const code = String(err?.code || '');
      const msg = String(err?.message || '').toLowerCase();
      const isIamOrCredError =
        code === 'auth/insufficient-permission' ||
        msg.includes('permission') ||
        msg.includes('credential') ||
        msg.includes('metadata') ||
        msg.includes('access token');
      if (!isIamOrCredError) {
        return res.status(401).json({
          success: false,
          code: 'INVALID_GOOGLE_TOKEN',
          message: 'Invalid or expired Google authentication token.',
        });
      }
      try {
        decoded = await authClient.verifyIdToken(idToken, false);
      } catch {
        return res.status(401).json({
          success: false,
          code: 'INVALID_GOOGLE_TOKEN',
          message: 'Invalid or expired Google authentication token.',
        });
      }
    }

    if (!decoded.email || decoded.email_verified !== true) {
      return res.status(403).json({
        success: false,
        code: 'UNVERIFIED_GOOGLE_EMAIL',
        message: 'Verified email address required for Google Sign-In.',
      });
    }

    const normalizedEmail = decoded.email.toLowerCase().trim();
    const existing = repo.data.users.find((u) => u.email.toLowerCase() === normalizedEmail);
    if (existing) {
      if (existing.status === 'PENDING_APPROVAL') {
        return res.status(403).json({
          success: false,
          message: 'የተጠቃሚ መለያዎ የአስተዳዳሪ ማጽደቂያ በመጠባበቅ ላይ ነው (Account pending approval)',
        });
      }
      if (existing.status === 'REJECTED') {
        return res.status(403).json({
          success: false,
          message: `ምዝገባዎ ውድቅ ተደርጓል: ${existing.rejectionReason || ''}`,
        });
      }
      const { csrfToken } = createSessionForUser(req, res, existing.id);
      addAuditLog(existing.id, existing.name, 'GOOGLE_LOGIN', 'Logged in via verified Firebase Google ID token', existing.id);
      repo.save();
      return res.json({
        success: true,
        user: sanitizeUserForCaller(
          existing,
          { id: existing.id, role: existing.role, canViewPastoralFields: existing.canViewPastoralFields },
          repo.data.rolePermissions
        ),
        csrfToken,
      });
    }

    if (!repo.data.schoolSettings.registrationOpen) {
      return res.status(403).json({ success: false, message: 'Registration is currently closed' });
    }

    const studentCount = repo.data.users.filter((u) => u.role === 'STUDENT').length;
    const displayName = String(decoded.name || name || normalizedEmail.split('@')[0]).slice(0, 120);
    const newUser: UserRecord = {
      id: `user-google-${Date.now()}`,
      studentCode: generateStudentCode(studentCount),
      name: displayName,
      email: normalizedEmail,
      passwordHash: hashPassword(crypto.randomBytes(24).toString('hex')),
      role: 'STUDENT',
      status: 'PENDING_APPROVAL',
      cohort: 'ክፍል ፲ (Grade 10)',
      gradeLevel: 'Grade 10',
      createdAt: new Date().toISOString(),
    };
    repo.data.users.push(newUser);
    repo.data.users
      .filter((u) => u.role === 'SYSTEM_ADMIN')
      .forEach((adm) => {
        createNotification(adm.id, {
          type: 'REGISTRATION',
          titleAm: 'አዲስ የGoogle ተማሪ ምዝገባ ቀርቧል',
          titleEn: 'New Google Student Registration Pending',
          titleOm: 'Galmeen Barataa Google Haaraa Dhufeera',
          bodyAm: `${newUser.name} ማጽደቂያ በመጠባበቅ ላይ ነው።`,
          bodyEn: `${newUser.name} (${newUser.email}) is awaiting administrator review.`,
          bodyOm: `${newUser.name} mirkaneessa eeggachaa jira.`,
          linkTab: 'registrations',
        });
      });
    addAuditLog(newUser.id, newUser.name, 'GOOGLE_REGISTRATION_SUBMITTED', 'New verified Google sign-in queued for approval', newUser.id);
    repo.save();

    return res.status(202).json({
      success: false,
      pendingApproval: true,
      message: 'የGoogle ምዝገባዎ ተልኳል! በአስተዳዳሪ ሲጸድቅ መግባት ይችላሉ። (Google registration submitted for admin approval.)',
    });
  });

  router.post('/logout', async (req, res) => {
    const ctx = getAuthContext(req);
    revokeSessionFromReq(req, res);
    if (ctx.user.id !== 'guest') {
      addAuditLog(ctx.user.id, ctx.user.name, 'USER_LOGOUT', 'User logged out of session', ctx.user.id);
      const log = repo.data.auditLogs[0];
      await repo.persistSessionMutation({ newAuditLogs: log ? [log] : [] });
    } else {
      await repo.persistSessionMutation();
    }
    res.json({ success: true, message: 'Logged out successfully', user: GUEST_USER });
  });

  // Active Sessions Management & Sign Out Everywhere
  router.get('/sessions', requireAuth, (req, res) => {
    const ctx = (req as any).authContext as AuthContext;
    const sessions = Object.values(repo.data.sessions)
      .filter((s) => s.userId === ctx.user.id && new Date(s.expiresAt).getTime() > Date.now())
      .map((s) => ({
        sessionId: s.sidHash.slice(0, 16),
        isCurrent: s.sidHash === ctx.sidHash,
        userAgent: s.userAgent,
        createdAt: s.createdAt,
        lastActiveAt: s.lastActiveAt,
        expiresAt: s.expiresAt,
      }));
    res.json({ success: true, sessions });
  });

  router.delete('/sessions/:sessionPrefix', requireAuth, async (req, res) => {
    const ctx = (req as any).authContext as AuthContext;
    const prefix = req.params.sessionPrefix;
    const matchKey = Object.keys(repo.data.sessions).find(
      (k) => repo.data.sessions[k].userId === ctx.user.id && k.startsWith(prefix)
    );
    if (!matchKey) return res.status(404).json({ success: false, message: 'Session not found' });
    delete repo.data.sessions[matchKey];
    if (matchKey === ctx.sidHash) {
      revokeSessionFromReq(req, res);
    }
    addAuditLog(ctx.user.id, ctx.user.name, 'SESSION_REVOKED', `Revoked active session (${prefix})`, ctx.user.id);
    const log = repo.data.auditLogs[0];
    await repo.persistSessionMutation({ newAuditLogs: log ? [log] : [] });
    res.json({ success: true, message: 'Session revoked' });
  });

  router.post('/logout-all', requireAuth, async (req, res) => {
    const ctx = (req as any).authContext as AuthContext;
    let count = 0;
    for (const [k, s] of Object.entries(repo.data.sessions)) {
      if (s.userId === ctx.user.id) {
        delete repo.data.sessions[k];
        count++;
      }
    }
    revokeSessionFromReq(req, res);
    addAuditLog(ctx.user.id, ctx.user.name, 'LOGOUT_ALL_SESSIONS', `Signed out everywhere (${count} sessions revoked)`, ctx.user.id);
    const log = repo.data.auditLogs[0];
    await repo.persistSessionMutation({ newAuditLogs: log ? [log] : [] });
    res.json({ success: true, message: 'Signed out from all devices successfully', user: GUEST_USER });
  });

  // Forgot Password — honest availability & uniform anti-enumeration response
  const forgotLimit = rateLimiter.middleware('forgot-password', 5, 15 * 60 * 1000);
  router.post('/forgot-password', forgotLimit, validateBody(forgotPasswordSchema), async (req, res) => {
    try {
      const emailConfigured = isEmailDeliveryConfigured(emailProvider);
      const { email } = (req as any).validatedBody;
      const normalized = email.toLowerCase().trim();
      const user = repo.data.users.find((u) => u.email.toLowerCase() === normalized);

      if (!emailConfigured) {
        if (user) {
          addAuditLog(
            user.id,
            user.name,
            'PASSWORD_RESET_UNAVAILABLE',
            'Password reset requested while transactional email delivery is unconfigured',
            user.id
          );
          repo.save();
        }
        return res.json({
          success: true,
          emailDeliveryAvailable: false,
          emailSent: false,
          message:
            'የኢሜይል አገልግሎት በአሁኑ ጊዜ አልተዋቀረም፤ ስለዚህ የይለፍ ቃል መቀየሪያ ኢሜይል አልተላከም። እባክዎ የሰንበት ትምህርት ቤቱን ዋና አስተዳዳሪ ያነጋግሩ። (Email delivery is currently unavailable, so no password reset email was sent. Please contact your Sunday School System Administrator for assistance.)',
        });
      }

      if (user) {
        repo.data.passwordResets = repo.data.passwordResets.filter((r) => r.userId !== user.id);

        const rawToken = crypto.randomBytes(16).toString('hex');
        const tokenHash = sha256Hex(rawToken);
        const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

        repo.data.passwordResets.push({
          id: `rst-${Date.now()}-${crypto.randomInt(100, 999)}`,
          userId: user.id,
          email: user.email,
          tokenHash,
          expiresAt,
          createdAt: new Date().toISOString(),
        });

        const appUrl = resolvePublicBaseUrl(req);
        const resetLink = `${appUrl}/?resetToken=${rawToken}&email=${encodeURIComponent(user.email)}`;

        const delivery = await emailProvider.sendEmail({
          to: user.email,
          subject: 'Alena Gena St. Michael Sunday School — Password Reset Request',
          text: [
            `Peace be with you ${user.name},`,
            '',
            'We received a request to reset your Sunday School account password.',
            `Your single-use reset token (valid for 30 minutes): ${rawToken}`,
            `Or open this link: ${resetLink}`,
            '',
            'If you did not request this, you can safely ignore this message.',
          ].join('\n'),
        });

        if (delivery.delivered) {
          addAuditLog(
            user.id,
            user.name,
            'PASSWORD_RESET_REQUESTED',
            `Reset email delivered via ${delivery.provider} (messageId=${delivery.messageId || 'n/a'})`,
            user.id
          );
        } else {
          addAuditLog(
            user.id,
            user.name,
            'PASSWORD_RESET_EMAIL_FAILED',
            `Reset email delivery failed via ${delivery.provider}: ${delivery.error || 'unknown error'}`,
            user.id
          );
        }
        repo.save();
      }

      // Identical status and message regardless of account existence (anti-enumeration)
      return res.json({
        success: true,
        emailDeliveryAvailable: true,
        message:
          'በዚህ ኢሜይል የተመዘገበ መለያ ካለ የይለፍ ቃል መቀየሪያ መመሪያ ወደ ኢሜይልዎ ተልኳል (ለ30 ደቂቃ ያገለግላል)። (If an account matches this email, single-use reset instructions valid for 30 minutes have been sent.)',
      });
    } catch (err) {
      console.error('[Forgot Password Error]', err instanceof Error ? err.message : err);
      if (!res.headersSent) {
        return res.status(500).json({
          success: false,
          code: 'PASSWORD_RESET_FAILED',
          message: 'Unable to process password reset request right now.',
        });
      }
    }
  });

  const resetLimit = rateLimiter.middleware('reset-password', 10, 15 * 60 * 1000);
  router.post('/reset-password', resetLimit, validateBody(resetPasswordSchema), (req, res) => {
    const { email, token, newPassword } = (req as any).validatedBody;
    const normalized = email.toLowerCase().trim();
    const user = repo.data.users.find((u) => u.email.toLowerCase() === normalized);
    if (!user) {
      return res.status(400).json({ success: false, message: 'Invalid or expired reset token.' });
    }

    const tokenHash = sha256Hex(token.trim());
    const resetRec = repo.data.passwordResets.find(
      (r) =>
        r.userId === user.id &&
        r.tokenHash === tokenHash &&
        !r.usedAt &&
        new Date(r.expiresAt).getTime() > Date.now()
    );

    if (!resetRec) {
      return res.status(400).json({ success: false, message: 'Invalid, already used, or expired reset token.' });
    }

    resetRec.usedAt = new Date().toISOString();
    user.passwordHash = hashPassword(newPassword);
    user.failedLoginAttempts = 0;
    delete user.lockedUntil;
    user.updatedAt = new Date().toISOString();

    for (const [sid, s] of Object.entries(repo.data.sessions)) {
      if (s.userId === user.id) delete repo.data.sessions[sid];
    }

    addAuditLog(user.id, user.name, 'PASSWORD_RESET_COMPLETED', 'Password updated with single-use reset token', user.id);
    repo.save();

    res.json({
      success: true,
      message: 'የይለፍ ቃልዎ በተሳካ ሁኔታ ተቀይሯል! አሁን መግባት ይችላሉ። (Password reset successful! You may now sign in.)',
    });
  });

  router.post('/change-password', requireAuth, validateBody(changePasswordSchema), (req, res) => {
    const ctx = (req as any).authContext as AuthContext;
    const user = repo.data.users.find((u) => u.id === ctx.user.id);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });

    const { currentPassword, newPassword } = (req as any).validatedBody;
    if (!verifyPassword(currentPassword, user.passwordHash)) {
      return res.status(400).json({ success: false, message: 'የአሁኑ የይለፍ ቃል ትክክል አይደለም (Current password is incorrect)' });
    }

    user.passwordHash = hashPassword(newPassword);
    user.updatedAt = new Date().toISOString();

    // Revoke all other sessions for security while keeping current active session
    for (const [sid, s] of Object.entries(repo.data.sessions)) {
      if (s.userId === user.id && sid !== ctx.sidHash) {
        delete repo.data.sessions[sid];
      }
    }

    addAuditLog(user.id, user.name, 'PASSWORD_CHANGED', 'User updated password and invalidated other sessions', user.id);
    repo.save();
    res.json({ success: true, message: 'Password updated successfully' });
  });

  router.patch('/profile/me', requireAuth, validateBody(profileUpdateSchema), (req, res) => {
    const reqUser = (req as any).user;
    const user = repo.data.users.find((u) => u.id === reqUser.id);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });

    const body = (req as any).validatedBody;
    if (body.name !== undefined) user.name = body.name;
    if (body.baptismalName !== undefined) user.baptismalName = body.baptismalName;
    if (body.phone !== undefined) user.phone = body.phone;
    if (body.spiritualFather !== undefined) user.spiritualFather = body.spiritualFather;
    if (body.baptismStatus !== undefined) user.baptismStatus = body.baptismStatus;
    if (body.profilePhotoUrl !== undefined) user.profilePhotoUrl = body.profilePhotoUrl;
    if (body.preferredLang !== undefined) user.preferredLang = body.preferredLang;
    if (body.notificationPrefs !== undefined) user.notificationPrefs = body.notificationPrefs;
    user.updatedAt = new Date().toISOString();

    addAuditLog(user.id, user.name, 'PROFILE_UPDATED', 'Updated own profile details', user.id);
    repo.save();
    res.json({
      success: true,
      user: sanitizeUserForCaller(
        user,
        { id: user.id, role: user.role, canViewPastoralFields: user.canViewPastoralFields },
        repo.data.rolePermissions
      ),
    });
  });

  return router;
}
