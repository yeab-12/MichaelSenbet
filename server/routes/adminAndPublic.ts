import crypto from 'crypto';
import express from 'express';
import { EmailDeliveryResult, EmailProvider, isEmailDeliveryConfigured } from '../email.ts';
import { validateStartupEnv } from '../env.ts';
import { repo } from '../db/repository.ts';
import {
  addAuditLog,
  createNotification,
  enforceRetentionPolicies,
  generateStudentCode,
} from '../helpers.ts';
import { getRequestUser, requireAdmin, requireAuth, requireTeacher } from '../middleware.ts';
import { escapeCsvCell, hashPassword, rateLimiter, sanitizeUserForCaller } from '../security.ts';
import { Announcement, UserRecord, UserRole } from '../types.ts';
import {
  adminCreateUserSchema,
  adminUpdateUserSchema,
  contactMessageSchema,
  dataRequestSchema,
  validateBody,
} from '../validation.ts';

export function createAdminAndPublicRouter(emailProvider: EmailProvider): express.Router {
  const router = express.Router();

  // ================= HEALTH & OBSERVABILITY =================
  // Public liveness endpoint — strictly secret-free and minimal
  router.get('/health', (_req, res) => {
    const dbHealth = repo.getHealth();
    res.json({
      success: true,
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      storageMode: dbHealth.mode,
      maintenanceMode: repo.data.schoolSettings.maintenanceMode,
    });
  });

  // Full system diagnostics — restricted to SYSTEM_ADMIN only
  router.get('/admin/diagnostics', requireAdmin, async (_req, res) => {
    await repo.refreshAuthAdminHealth();
    const dbHealth = repo.getHealth();
    const envReport = validateStartupEnv();
    res.json({
      success: true,
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      storage: {
        mode: dbHealth.mode,
        projectId: dbHealth.firestoreProjectId,
        databaseId: dbHealth.firestoreDatabaseId,
        lastSyncedAt: dbHealth.lastSyncedAt,
        lastError: dbHealth.lastError || null,
        reason: dbHealth.reason,
      },
      firebaseAuth: dbHealth.authAdmin || { status: 'uninitialized' },
      emailProvider: emailProvider.name,
      emailConfigured: isEmailDeliveryConfigured(emailProvider),
      maintenanceMode: repo.data.schoolSettings.maintenanceMode,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      envValid: envReport.ok,
      envWarningsCount: envReport.warnings.length,
      envErrorsCount: envReport.errors.length,
    });
  });

  // ================= PUBLIC SITE CONFIG, DAILY VERSE, EVENTS, CONTACT, CMS =================
  router.get('/site/public-bundle', (req, res) => {
    const today = new Date().toISOString().slice(0, 10);
    const activeVerse =
      repo.data.dailyVerses.find((v) => v.activeDate === today) || repo.data.dailyVerses[0] || null;
    res.json({
      success: true,
      schoolSettings: repo.data.schoolSettings,
      siteContent: repo.data.siteContent,
      dailyVerse: activeVerse,
      events: repo.data.events.filter((e) => e.isPublic),
      emailDeliveryConfigured: isEmailDeliveryConfigured(emailProvider),
    });
  });

  router.get('/school-settings', (req, res) => {
    res.json({ success: true, settings: repo.data.schoolSettings });
  });

  router.patch('/admin/school-settings', requireAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const b = req.body || {};
    const fields = [
      'schoolNameAm', 'schoolNameEn', 'schoolNameOm', 'parishNameAm', 'parishNameEn', 'parishNameOm',
      'logoUrl', 'maintenanceMessage', 'studentIdFormat', 'contactEmail', 'contactPhone',
      'addressAm', 'addressEn', 'addressOm',
    ];
    fields.forEach((f) => {
      if (b[f] !== undefined) (repo.data.schoolSettings as any)[f] = String(b[f]);
    });
    if (b.registrationOpen !== undefined) repo.data.schoolSettings.registrationOpen = Boolean(b.registrationOpen);
    if (b.maintenanceMode !== undefined) repo.data.schoolSettings.maintenanceMode = Boolean(b.maintenanceMode);
    if (b.retentionDaysAuditLogs !== undefined) {
      repo.data.schoolSettings.retentionDaysAuditLogs = Math.max(30, Number(b.retentionDaysAuditLogs) || 365);
    }
    if (b.retentionDaysAiHistory !== undefined) {
      repo.data.schoolSettings.retentionDaysAiHistory = Math.max(7, Number(b.retentionDaysAiHistory) || 90);
    }
    repo.data.schoolSettings.updatedAt = new Date().toISOString();
    enforceRetentionPolicies();
    addAuditLog(reqUser.id, reqUser.name, 'SCHOOL_SETTINGS_UPDATED', 'Updated platform school settings');
    repo.save();
    res.json({ success: true, settings: repo.data.schoolSettings });
  });

  router.get('/site-content', (req, res) => {
    res.json({ success: true, siteContent: repo.data.siteContent });
  });

  router.patch('/admin/site-content', requireAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const b = req.body || {};
    ['aboutAm', 'aboutEn', 'aboutOm', 'privacyAm', 'privacyEn', 'privacyOm', 'termsAm', 'termsEn', 'termsOm'].forEach(
      (f) => {
        if (b[f] !== undefined) (repo.data.siteContent as any)[f] = String(b[f]);
      }
    );
    if (Array.isArray(b.faqs)) repo.data.siteContent.faqs = b.faqs;
    if (Array.isArray(b.gallery)) repo.data.siteContent.gallery = b.gallery;
    repo.data.siteContent.updatedAt = new Date().toISOString();
    addAuditLog(reqUser.id, reqUser.name, 'SITE_CONTENT_UPDATED', 'Updated About/Privacy/Terms/FAQ/Gallery CMS');
    repo.save();
    res.json({ success: true, siteContent: repo.data.siteContent });
  });

  // Daily Verses
  router.get('/daily-verses', (req, res) => {
    const today = new Date().toISOString().slice(0, 10);
    const active = repo.data.dailyVerses.find((v) => v.activeDate === today) || repo.data.dailyVerses[0] || null;
    res.json({ success: true, activeVerse: active, verses: repo.data.dailyVerses });
  });

  router.post('/admin/daily-verses', requireAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const b = req.body || {};
    const verse = {
      id: `verse-${Date.now()}`,
      reference: String(b.reference || b.referenceAm || 'Psalm 119:105'),
      referenceAm: String(b.referenceAm || b.reference || 'መዝሙር ፻፲፱፥፻፭'),
      referenceOm: String(b.referenceOm || b.reference || 'Faarfannaa 119:105'),
      textEn: String(b.textEn || ''),
      textAm: String(b.textAm || ''),
      textOm: String(b.textOm || b.textEn || ''),
      reflectionEn: b.reflectionEn ? String(b.reflectionEn) : '',
      reflectionAm: b.reflectionAm ? String(b.reflectionAm) : '',
      reflectionOm: b.reflectionOm ? String(b.reflectionOm) : '',
      activeDate: String(b.activeDate || new Date().toISOString().slice(0, 10)),
      updatedAt: new Date().toISOString(),
    };
    repo.data.dailyVerses.unshift(verse);
    addAuditLog(reqUser.id, reqUser.name, 'DAILY_VERSE_ADDED', `Published daily verse ${verse.reference}`, verse.id);
    repo.save();
    res.status(201).json({ success: true, verse });
  });

  router.delete('/admin/daily-verses/:id', requireAdmin, (req, res) => {
    const idx = repo.data.dailyVerses.findIndex((v) => v.id === req.params.id);
    if (idx === -1) return res.status(404).json({ success: false, message: 'Verse not found' });
    repo.data.dailyVerses.splice(idx, 1);
    repo.save();
    res.json({ success: true });
  });

  // School Events Calendar CRUD
  router.get('/events', (req, res) => {
    const caller = getRequestUser(req);
    const items = caller.role === 'PUBLIC' ? repo.data.events.filter((e) => e.isPublic) : repo.data.events;
    res.json({ success: true, events: items });
  });

  router.post('/admin/events', requireAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const b = req.body || {};
    if (!b.title && !b.titleAm) return res.status(400).json({ success: false, message: 'Event title required' });
    const evt = {
      id: `evt-${Date.now()}`,
      title: String(b.title || b.titleAm),
      titleAm: String(b.titleAm || b.title),
      titleOm: String(b.titleOm || b.title || b.titleAm),
      description: String(b.description || ''),
      descriptionAm: String(b.descriptionAm || b.description || ''),
      descriptionOm: String(b.descriptionOm || b.description || ''),
      eventDate: String(b.eventDate || new Date().toISOString().slice(0, 10)),
      startTime: String(b.startTime || '09:00'),
      endTime: b.endTime ? String(b.endTime) : '',
      location: String(b.location || 'Main Church Hall'),
      category: ['LITURGY', 'FEAST', 'ACADEMIC', 'REHEARSAL', 'COMMUNITY'].includes(b.category) ? b.category : 'FEAST',
      isPublic: b.isPublic !== undefined ? Boolean(b.isPublic) : true,
      createdBy: reqUser.id,
    };
    repo.data.events.unshift(evt);
    addAuditLog(reqUser.id, reqUser.name, 'EVENT_CREATED', `Created event: ${evt.title}`, evt.id);
    repo.save();
    res.status(201).json({ success: true, event: evt });
  });

  router.delete('/admin/events/:id', requireAdmin, (req, res) => {
    const idx = repo.data.events.findIndex((e) => e.id === req.params.id);
    if (idx === -1) return res.status(404).json({ success: false, message: 'Event not found' });
    repo.data.events.splice(idx, 1);
    repo.save();
    res.json({ success: true });
  });

  // Public Contact Form -> Admin Inbox
  const contactLimit = rateLimiter.middleware('contact', 5, 15 * 60 * 1000);
  router.post('/contact', contactLimit, validateBody(contactMessageSchema), (req, res) => {
    const b = (req as any).validatedBody;
    const msg = {
      id: `cnt-${Date.now()}`,
      name: b.name,
      email: b.email,
      phone: b.phone || '',
      subject: b.subject,
      message: b.message,
      status: 'NEW' as const,
      createdAt: new Date().toISOString(),
    };
    repo.data.contactMessages.unshift(msg);
    repo.data.users
      .filter((u) => u.role === 'SYSTEM_ADMIN')
      .forEach((adm) => {
        createNotification(adm.id, {
          type: 'SYSTEM',
          titleAm: 'አዲስ የመገኛ መልእክት ደርሷል',
          titleEn: `New Contact Message: ${msg.subject}`,
          titleOm: `Ergaa Quunnamtii Haaraa: ${msg.subject}`,
          bodyAm: `${msg.name}: ${msg.subject}`,
          bodyEn: `From ${msg.name} (${msg.email})`,
          bodyOm: `${msg.name} irraa`,
          linkTab: 'inbox',
        });
      });
    repo.save();
    res.status(201).json({ success: true, message: 'Message received. Administration will reply shortly.' });
  });

  router.get('/admin/contact-messages', requireAdmin, (req, res) => {
    res.json({ success: true, messages: repo.data.contactMessages });
  });

  router.patch('/admin/contact-messages/:id', requireAdmin, (req, res) => {
    const msg = repo.data.contactMessages.find((m) => m.id === req.params.id);
    if (!msg) return res.status(404).json({ success: false, message: 'Message not found' });
    if (['NEW', 'READ', 'REPLIED', 'ARCHIVED'].includes(req.body?.status)) msg.status = req.body.status;
    if (req.body?.adminNote !== undefined) msg.adminNote = String(req.body.adminNote);
    repo.save();
    res.json({ success: true, contactMessage: msg });
  });

  // ================= ANNOUNCEMENTS (PUBLIC, TARGETED, PINNED, TEACHER CLASS) =================
  router.get('/announcements', (req, res) => {
    const caller = getRequestUser(req);
    const nowStr = new Date().toISOString().slice(0, 10);
    const list = repo.data.announcements
      .filter((a) => {
        if (caller.role === 'SYSTEM_ADMIN') return true;
        if (a.publishAt && a.publishAt > nowStr) return false;
        if (a.expiresAt && a.expiresAt < nowStr) return false;
        if (Array.isArray(a.targetRoles) && a.targetRoles.length > 0 && !a.targetRoles.includes(caller.role)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)));
    res.json({ success: true, announcements: list });
  });

  router.post('/announcements', requireTeacher, (req, res) => {
    const reqUser = (req as any).user;
    const b = req.body || {};
    // Teachers may only post announcements scoped to a course (no private chat with minors!)
    if (reqUser.role === 'TEACHER' && !b.courseId) {
      return res.status(403).json({
        success: false,
        message: 'Teachers may only publish class-scoped announcements. Global notices require System Admin.',
      });
    }
    const newAnn: Announcement = {
      id: `ann-${Date.now()}`,
      title: b.title || b.titleAm || 'New Parish Notice',
      titleAm: b.titleAm || 'አዲስ ማስታወቂያ',
      titleOm: b.titleOm || b.title || 'Beeksisa Haaraa',
      body: b.body || b.bodyAm || '',
      bodyAm: b.bodyAm || b.body || '',
      bodyOm: b.bodyOm || b.body || '',
      category: b.category || 'GENERAL',
      date: b.date || new Date().toISOString().split('T')[0],
      author: reqUser.name,
      authorId: reqUser.id,
      courseId: b.courseId || undefined,
      targetRoles: Array.isArray(b.targetRoles) ? b.targetRoles : undefined,
      targetCohorts: Array.isArray(b.targetCohorts) ? b.targetCohorts : undefined,
      isPinned: Boolean(b.isPinned),
      publishAt: b.publishAt || undefined,
      expiresAt: b.expiresAt || undefined,
    };
    repo.data.announcements.unshift(newAnn);
    addAuditLog(reqUser.id, reqUser.name, 'ANNOUNCEMENT_CREATED', `Published announcement: ${newAnn.titleAm}`, newAnn.id);
    repo.save();
    res.status(201).json({ success: true, announcement: newAnn });
  });

  router.patch('/announcements/:id', requireAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const ann = repo.data.announcements.find((a) => a.id === req.params.id);
    if (!ann) return res.status(404).json({ success: false, message: 'Announcement not found' });
    const b = req.body || {};
    ['title', 'titleAm', 'titleOm', 'body', 'bodyAm', 'bodyOm', 'category', 'date', 'publishAt', 'expiresAt'].forEach(
      (f) => {
        if (b[f] !== undefined) (ann as any)[f] = b[f];
      }
    );
    if (b.isPinned !== undefined) ann.isPinned = Boolean(b.isPinned);
    if (Array.isArray(b.targetRoles)) ann.targetRoles = b.targetRoles;
    addAuditLog(reqUser.id, reqUser.name, 'ANNOUNCEMENT_UPDATED', `Updated announcement: ${ann.titleAm}`, ann.id);
    repo.save();
    res.json({ success: true, announcement: ann });
  });

  router.delete('/announcements/:id', requireTeacher, (req, res) => {
    const reqUser = (req as any).user;
    const idx = repo.data.announcements.findIndex((a) => a.id === req.params.id);
    if (idx === -1) return res.status(404).json({ success: false, message: 'Announcement not found' });
    const target = repo.data.announcements[idx];
    if (reqUser.role !== 'SYSTEM_ADMIN' && target.authorId !== reqUser.id) {
      return res.status(403).json({ success: false, message: 'Permission denied' });
    }
    repo.data.announcements.splice(idx, 1);
    addAuditLog(reqUser.id, reqUser.name, 'ANNOUNCEMENT_DELETED', `Deleted announcement: ${target.titleAm}`, target.id);
    repo.save();
    res.json({ success: true, message: 'Announcement deleted' });
  });

  // ================= USERS, REGISTRATIONS, DUPLICATE DETECTION & PERMISSIONS =================
  router.get('/students', requireTeacher, (req, res) => {
    const caller = (req as any).user;
    addAuditLog(caller.id, caller.name, 'SENSITIVE_STUDENTS_READ', 'Accessed active students directory', undefined, true);
    repo.save();
    const activeStudents = repo.data.users
      .filter((u) => u.role === 'STUDENT' && u.status === 'ACTIVE')
      .map((u) => sanitizeUserForCaller(u, caller, repo.data.rolePermissions));
    res.json({ success: true, students: activeStudents });
  });

  router.get('/users', requireAdmin, (req, res) => {
    const caller = (req as any).user;
    addAuditLog(caller.id, caller.name, 'SENSITIVE_USERS_READ', 'Accessed full platform users directory', undefined, true);
    repo.save();
    res.json({
      success: true,
      users: repo.data.users.map((u) => sanitizeUserForCaller(u, caller, repo.data.rolePermissions)),
    });
  });

  router.post('/users', requireAdmin, validateBody(adminCreateUserSchema), (req, res) => {
    const reqUser = (req as any).user;
    const b = (req as any).validatedBody;
    const email = String(b.email).toLowerCase().trim();
    if (repo.data.users.some((u) => u.email.toLowerCase() === email)) {
      return res.status(400).json({ success: false, message: 'Email already exists' });
    }
    const newUser: UserRecord = {
      id: `user-${Date.now()}`,
      studentCode: generateStudentCode(repo.data.users.length),
      name: String(b.name).trim(),
      baptismalName: b.baptismalName || '',
      baptismStatus: b.baptismStatus || 'UNKNOWN',
      email,
      passwordHash: hashPassword(String(b.password || 'StMichael@2026')),
      role: b.role || 'STUDENT',
      status: b.status || 'ACTIVE',
      spiritualFather: b.spiritualFather || '',
      phone: b.phone || '',
      cohort: b.cohort || 'ክፍል ፲ (Grade 10)',
      gradeLevel: b.gradeLevel || 'Grade 10',
      canViewPastoralFields: Boolean(b.canViewPastoralFields),
      createdAt: new Date().toISOString(),
    };
    repo.data.users.push(newUser);
    addAuditLog(reqUser.id, reqUser.name, 'USER_CREATED', `Admin created user ${newUser.name} (${newUser.role})`, newUser.id);
    repo.save();
    res.status(201).json({
      success: true,
      user: sanitizeUserForCaller(newUser, reqUser, repo.data.rolePermissions),
    });
  });

  router.get('/registrations/pending', requireAdmin, (req, res) => {
    const reqUser = (req as any).user;
    addAuditLog(reqUser.id, reqUser.name, 'SENSITIVE_PENDING_REGISTRATIONS_READ', 'Viewed pending student registration queue', undefined, true);
    repo.save();
    const pending = repo.data.users
      .filter((u) => u.status === 'PENDING_APPROVAL')
      .map((u) => {
        const possibleDuplicates = repo.data.users
          .filter(
            (other) =>
              other.id !== u.id &&
              (other.name.toLowerCase().trim() === u.name.toLowerCase().trim() ||
                (u.phone && other.phone && other.phone.replace(/\s+/g, '') === u.phone.replace(/\s+/g, '')))
          )
          .map((d) => ({ id: d.id, name: d.name, email: d.email, status: d.status }));
        return {
          ...sanitizeUserForCaller(u, reqUser, repo.data.rolePermissions),
          possibleDuplicates,
        };
      });
    res.json({ success: true, pending });
  });

  async function approveOneUser(
    adminUser: any,
    userId: string
  ): Promise<{ user: UserRecord; emailDelivery: EmailDeliveryResult } | null> {
    const user = repo.data.users.find((u) => u.id === userId);
    if (!user) return null;
    user.status = 'ACTIVE';
    if (user.role === 'STUDENT' && !repo.data.enrollments.some((e) => e.studentId === user.id && e.courseId === 'course-1')) {
      repo.data.enrollments.push({
        id: `${user.id}_course-1`,
        studentId: user.id,
        courseId: 'course-1',
        status: 'ENROLLED',
        progressPercent: 0,
        completedLessonIds: [],
        enrolledAt: new Date().toISOString(),
      });
    }
    createNotification(user.id, {
      type: 'REGISTRATION',
      titleAm: 'ምዝገባዎ ጸድቋል!',
      titleEn: 'Registration Approved!',
      titleOm: 'Galmeen Keessan Mirkanaa’eera!',
      bodyAm: 'አሁን ወደ ተማሪው መማሪያ ገጽ መግባት ይችላሉ።',
      bodyEn: 'Welcome to Alena Gena St. Michael Sunday School. You can now access your courses.',
      bodyOm: 'Amma poortaalii barattootaa seenuu dandeessu.',
      linkTab: 'dashboard',
    });
    let emailDelivery: EmailDeliveryResult;
    if (isEmailDeliveryConfigured(emailProvider)) {
      emailDelivery = await emailProvider.sendEmail({
        to: user.email,
        subject: 'Alena Gena St. Michael Sunday School — Registration Approved',
        text: `Peace be with you ${user.name},\n\nYour Sunday School registration has been approved. You can now sign in and begin your lessons.`,
      });
      if (!emailDelivery.delivered) {
        addAuditLog(
          adminUser.id,
          adminUser.name,
          'EMAIL_DELIVERY_FAILED',
          `Approval email failed for ${user.name} via ${emailDelivery.provider}: ${emailDelivery.error || 'unknown error'}`,
          user.id
        );
      }
    } else {
      emailDelivery = {
        delivered: false,
        configured: false,
        provider: emailProvider.name,
        attempts: 0,
      };
      addAuditLog(
        adminUser.id,
        adminUser.name,
        'REGISTRATION_EMAIL_SKIPPED',
        `Approval email skipped for ${user.name} because email delivery is not configured`,
        user.id
      );
    }
    addAuditLog(adminUser.id, adminUser.name, 'REGISTRATION_APPROVED', `Approved registration for ${user.name}`, user.id);
    return { user, emailDelivery };
  }

  router.post('/registrations/:id/approve', requireAdmin, async (req, res) => {
    const reqUser = (req as any).user;
    const result = await approveOneUser(reqUser, req.params.id);
    if (!result) return res.status(404).json({ success: false, message: 'User not found' });
    repo.save();
    const { user, emailDelivery } = result;
    const emailConfigured = isEmailDeliveryConfigured(emailProvider);
    res.json({
      success: true,
      emailConfigured,
      emailSent: emailDelivery.delivered,
      emailDelivery: {
        configured: emailConfigured,
        sent: emailDelivery.delivered,
        provider: emailDelivery.provider,
        messageId: emailDelivery.messageId,
        error: emailDelivery.error,
      },
      message: !emailConfigured
        ? 'Student registration approved. Notification email was not sent because email delivery is not configured (in-app notification created).'
        : emailDelivery.delivered
        ? 'Student registration approved and notification email sent.'
        : 'Student registration approved, but email delivery failed (in-app notification created).',
      user: sanitizeUserForCaller(user, reqUser, repo.data.rolePermissions),
    });
  });

  router.post('/registrations/:id/reject', requireAdmin, async (req, res) => {
    const reqUser = (req as any).user;
    const reason = String(req.body?.reason || '').trim() || 'ያልተሟላ መረጃ (Incomplete details)';
    const user = repo.data.users.find((u) => u.id === req.params.id);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    user.status = 'REJECTED';
    user.rejectionReason = reason;
    const emailConfigured = isEmailDeliveryConfigured(emailProvider);
    let emailDelivery: EmailDeliveryResult;
    if (emailConfigured) {
      emailDelivery = await emailProvider.sendEmail({
        to: user.email,
        subject: 'Alena Gena St. Michael Sunday School — Registration Update',
        text: `Peace be with you ${user.name},\n\nYour registration could not be approved at this time.\nReason: ${reason}\n\nPlease contact the Sunday School administration if you need assistance.`,
      });
      if (!emailDelivery.delivered) {
        addAuditLog(
          reqUser.id,
          reqUser.name,
          'EMAIL_DELIVERY_FAILED',
          `Rejection email failed for ${user.name} via ${emailDelivery.provider}: ${emailDelivery.error || 'unknown error'}`,
          user.id
        );
      }
    } else {
      emailDelivery = {
        delivered: false,
        configured: false,
        provider: emailProvider.name,
        attempts: 0,
      };
      addAuditLog(
        reqUser.id,
        reqUser.name,
        'REGISTRATION_EMAIL_SKIPPED',
        `Rejection email skipped for ${user.name} because email delivery is not configured`,
        user.id
      );
    }
    addAuditLog(reqUser.id, reqUser.name, 'REGISTRATION_REJECTED', `Rejected registration for ${user.name}: ${reason}`, user.id);
    repo.save();
    res.json({
      success: true,
      emailConfigured,
      emailSent: emailDelivery.delivered,
      emailDelivery: {
        configured: emailConfigured,
        sent: emailDelivery.delivered,
        provider: emailDelivery.provider,
        messageId: emailDelivery.messageId,
        error: emailDelivery.error,
      },
      message: !emailConfigured
        ? 'Registration rejected. Notification email was not sent because email delivery is not configured.'
        : emailDelivery.delivered
        ? 'Registration rejected and notification email sent.'
        : 'Registration rejected, but email delivery failed.',
      user: sanitizeUserForCaller(user, reqUser, repo.data.rolePermissions),
    });
  });

  router.post('/registrations/bulk', requireAdmin, async (req, res) => {
    const reqUser = (req as any).user;
    const { userIds, action, reason } = req.body || {};
    if (!Array.isArray(userIds) || !['APPROVE', 'REJECT'].includes(action)) {
      return res.status(400).json({ success: false, message: 'userIds and action (APPROVE/REJECT) required' });
    }
    const emailConfigured = isEmailDeliveryConfigured(emailProvider);
    let processed = 0;
    let emailsSent = 0;
    let emailsFailed = 0;
    for (const id of userIds) {
      if (action === 'APPROVE') {
        const result = await approveOneUser(reqUser, id);
        if (result) {
          processed++;
          if (result.emailDelivery.delivered) emailsSent++;
          else if (emailConfigured) emailsFailed++;
        }
      } else {
        const u = repo.data.users.find((x) => x.id === id);
        if (u) {
          u.status = 'REJECTED';
          u.rejectionReason = reason || 'Bulk rejection by administration';
          if (emailConfigured) {
            const emailDelivery = await emailProvider.sendEmail({
              to: u.email,
              subject: 'Alena Gena St. Michael Sunday School — Registration Update',
              text: `Peace be with you ${u.name},\n\nYour registration could not be approved at this time.\nReason: ${u.rejectionReason}`,
            });
            if (emailDelivery.delivered) emailsSent++;
            else {
              emailsFailed++;
              addAuditLog(
                reqUser.id,
                reqUser.name,
                'EMAIL_DELIVERY_FAILED',
                `Bulk rejection email failed for ${u.name}: ${emailDelivery.error || 'unknown error'}`,
                u.id
              );
            }
          }
          processed++;
        }
      }
    }
    addAuditLog(reqUser.id, reqUser.name, `BULK_REGISTRATION_${action}`, `Processed ${processed} pending registrations (emailConfigured=${emailConfigured}, emailsSent=${emailsSent}, emailsFailed=${emailsFailed})`);
    repo.save();
    res.json({ success: true, emailConfigured, processed, emailsSent, emailsFailed });
  });

  router.patch('/users/:id', requireAdmin, validateBody(adminUpdateUserSchema), (req, res) => {
    const reqUser = (req as any).user;
    const user = repo.data.users.find((u) => u.id === req.params.id);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    const b = (req as any).validatedBody;

    // Prevent demoting or deactivating the last active System Administrator
    if (user.role === 'SYSTEM_ADMIN' && user.status === 'ACTIVE') {
      const nextRole = b.role ?? user.role;
      const nextStatus = b.status ?? user.status;
      if (nextRole !== 'SYSTEM_ADMIN' || nextStatus !== 'ACTIVE') {
        const otherActiveAdmins = repo.data.users.filter(
          (u) => u.id !== user.id && u.role === 'SYSTEM_ADMIN' && u.status === 'ACTIVE'
        );
        if (otherActiveAdmins.length === 0) {
          return res.status(400).json({
            success: false,
            message: 'Cannot demote or deactivate the last active System Administrator.',
          });
        }
      }
    }

    ['name', 'baptismalName', 'baptismStatus', 'role', 'status', 'spiritualFather', 'phone', 'cohort', 'gradeLevel'].forEach(
      (f) => {
        if (b[f] !== undefined) (user as any)[f] = b[f];
      }
    );
    if (b.canViewPastoralFields !== undefined) user.canViewPastoralFields = Boolean(b.canViewPastoralFields);
    addAuditLog(reqUser.id, reqUser.name, 'USER_UPDATED', `Updated user ${user.name} (${user.role})`, user.id);
    repo.save();
    res.json({ success: true, user: sanitizeUserForCaller(user, reqUser, repo.data.rolePermissions) });
  });

  router.delete('/users/:id', requireAdmin, (req, res) => {
    const reqUser = (req as any).user;
    if (req.params.id === reqUser.id) {
      return res.status(400).json({ success: false, message: 'Cannot delete active administrator account' });
    }
    const index = repo.data.users.findIndex((u) => u.id === req.params.id);
    if (index === -1) return res.status(404).json({ success: false, message: 'User not found' });
    const deleted = repo.data.users.splice(index, 1)[0];
    addAuditLog(reqUser.id, reqUser.name, 'USER_DELETED', `Deleted user: ${deleted.name}`, deleted.id);
    repo.save();
    res.json({ success: true, message: 'User deleted successfully' });
  });

  router.post('/admin/promote-students', requireAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const { studentIds, targetCohort, targetGradeLevel } = req.body || {};
    if (!Array.isArray(studentIds)) return res.status(400).json({ success: false, message: 'studentIds array required' });
    let count = 0;
    repo.data.users.forEach((u) => {
      if (studentIds.includes(u.id)) {
        u.cohort = targetCohort || 'ክፍል ፲፩ (Grade 11)';
        u.gradeLevel = targetGradeLevel || targetCohort || 'Grade 11';
        count++;
      }
    });
    addAuditLog(reqUser.id, reqUser.name, 'STUDENTS_PROMOTED', `Promoted ${count} students to ${targetCohort || 'Next Grade'}`);
    repo.save();
    res.json({ success: true, message: `Successfully promoted ${count} students!`, count });
  });

  router.get('/admin/export-students', requireAdmin, (req, res) => {
    const reqUser = (req as any).user;
    addAuditLog(reqUser.id, reqUser.name, 'SENSITIVE_EXPORT_STUDENTS', 'Exported student directory CSV', undefined, true);
    repo.save();
    const students = repo.data.users.filter((u) => u.role === 'STUDENT');
    const csvRows = ['ID,StudentCode,Name,BaptismalName,Email,Phone,Status,Cohort,Minor,GuardianConsent,CreatedAt'];
    students.forEach((s) => {
      csvRows.push(
        [
          escapeCsvCell(s.id),
          escapeCsvCell(s.studentCode || ''),
          escapeCsvCell(s.name),
          escapeCsvCell(s.baptismalName || ''),
          escapeCsvCell(s.email),
          escapeCsvCell(s.phone || ''),
          escapeCsvCell(s.status),
          escapeCsvCell(s.cohort || ''),
          escapeCsvCell(String(Boolean(s.isMinor))),
          escapeCsvCell(String(Boolean(s.guardianConsent))),
          escapeCsvCell(s.createdAt),
        ].join(',')
      );
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="st_michael_students.csv"');
    res.send('\uFEFF' + csvRows.join('\n'));
  });

  // Permission Matrix Editor
  router.get('/admin/permissions', requireAdmin, (req, res) => {
    res.json({ success: true, permissions: repo.data.rolePermissions });
  });

  router.patch('/admin/permissions/:role', requireAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const role = req.params.role as UserRole;
    if (!repo.data.rolePermissions[role]) {
      return res.status(404).json({ success: false, message: 'Role not found' });
    }
    const existing = repo.data.rolePermissions[role];
    repo.data.rolePermissions[role] = { ...existing, ...(req.body || {}) };
    addAuditLog(reqUser.id, reqUser.name, 'PERMISSION_MATRIX_UPDATED', `Updated permissions matrix for role ${role}`);
    repo.save();
    res.json({ success: true, permissions: repo.data.rolePermissions });
  });

  // ================= AUDIT LOGS & EXPORT + STATS =================
  router.get('/audit-logs', requireAdmin, (req, res) => {
    const action = req.query.action ? String(req.query.action) : '';
    const logs = action ? repo.data.auditLogs.filter((l) => l.action.includes(action)) : repo.data.auditLogs;
    res.json({ success: true, logs });
  });

  router.get('/audit-logs/export', requireAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const rows = ['ID,Timestamp,ActorID,ActorName,Action,SensitiveRead,Details'];
    repo.data.auditLogs.forEach((l) => {
      rows.push(
        [
          escapeCsvCell(l.id),
          escapeCsvCell(l.timestamp),
          escapeCsvCell(l.actorId),
          escapeCsvCell(l.actorName),
          escapeCsvCell(l.action),
          escapeCsvCell(String(Boolean(l.sensitiveRead))),
          escapeCsvCell(l.details),
        ].join(',')
      );
    });
    addAuditLog(reqUser.id, reqUser.name, 'AUDIT_LOGS_EXPORTED', `Exported ${repo.data.auditLogs.length} audit log records`);
    repo.save();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="st_michael_audit_logs.csv"');
    res.send('\uFEFF' + rows.join('\n'));
  });

  router.get('/stats', requireAdmin, (req, res) => {
    res.json({
      success: true,
      stats: {
        totalStudents: repo.data.users.filter((u) => u.role === 'STUDENT' && u.status === 'ACTIVE').length,
        pendingRegistrations: repo.data.users.filter((u) => u.status === 'PENDING_APPROVAL').length,
        totalTeachers: repo.data.users.filter((u) => u.role === 'TEACHER').length,
        totalCourses: repo.data.courses.length,
        publishedCourses: repo.data.courses.filter((c) => c.isPublished).length,
        totalMezmurs: repo.data.mezmurs.length,
        totalAttendanceSessions: repo.data.attendanceSessions.length,
        openContactMessages: repo.data.contactMessages.filter((m) => m.status === 'NEW').length,
        openDataRequests: repo.data.dataRequests.filter((d) => d.status === 'PENDING').length,
        recentAuditLogs: repo.data.auditLogs.slice(0, 8),
      },
    });
  });

  // ================= BACKUP EXPORT & GUARDED RESTORE =================
  router.get('/admin/backup', requireAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const snapshot = repo.exportBackupSnapshot();
    addAuditLog(reqUser.id, reqUser.name, 'BACKUP_EXPORTED', 'Exported full platform JSON backup');
    repo.save();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="stmichael-backup-${new Date().toISOString().slice(0, 10)}.json"`);
    res.send(JSON.stringify(snapshot, null, 2));
  });

  router.post('/admin/restore', requireAdmin, async (req, res) => {
    const reqUser = (req as any).user;
    const { confirmPhrase, snapshot } = req.body || {};
    if (confirmPhrase !== 'RESTORE_STMICHAEL_DATA') {
      return res.status(400).json({
        success: false,
        message: 'Confirmation phrase "RESTORE_STMICHAEL_DATA" is required for disaster recovery restore.',
      });
    }
    try {
      const payload = snapshot?.data || snapshot;
      await repo.restoreFromBackupSnapshot(payload);
      addAuditLog(reqUser.id, reqUser.name, 'BACKUP_RESTORED', 'Restored platform dataset from validated backup snapshot');
      repo.save();
      res.json({ success: true, message: 'Platform data restored cleanly from backup.' });
    } catch (err) {
      return res.status(400).json({ success: false, message: err instanceof Error ? err.message : 'Restore failed' });
    }
  });

  // ================= PRIVACY: SELF DATA EXPORT & DELETION REQUESTS =================
  router.get('/privacy/export-my-data', requireAuth, (req, res) => {
    const reqUser = (req as any).user;
    const u = repo.data.users.find((x) => x.id === reqUser.id);
    const bundle = {
      exportedAt: new Date().toISOString(),
      profile: u ? sanitizeUserForCaller(u, { id: u.id, role: u.role }) : reqUser,
      enrollments: repo.data.enrollments.filter((e) => e.studentId === reqUser.id),
      lessonNotes: repo.data.lessonNotes.filter((n) => n.studentId === reqUser.id),
      examAttempts: repo.data.examAttempts.filter((a) => a.studentId === reqUser.id),
      mezmurMemorizations: repo.data.mezmurMemorizations.filter((m) => m.userId === reqUser.id),
      achievements: repo.data.studentAchievements.filter((a) => a.studentId === reqUser.id),
      certificates: repo.data.issuedCertificates.filter((c) => c.studentId === reqUser.id),
      aiConversations: repo.data.aiConversations.filter((m) => m.userId === reqUser.id),
    };
    addAuditLog(reqUser.id, reqUser.name, 'PERSONAL_DATA_EXPORTED', 'User exported personal data bundle', reqUser.id, true);
    repo.save();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="my-stmichael-data-${reqUser.id}.json"`);
    res.send(JSON.stringify(bundle, null, 2));
  });

  const privacyDeleteLimit = rateLimiter.middleware('privacy-delete', 5, 60 * 60 * 1000, (req) => (req as any).user?.id || '');
  router.post('/privacy/deletion-request', requireAuth, privacyDeleteLimit, validateBody(dataRequestSchema), (req, res) => {
    const reqUser = (req as any).user;
    const { type, reason } = (req as any).validatedBody;
    const rec = {
      id: `dr-${Date.now()}`,
      userId: reqUser.id,
      userName: reqUser.name,
      userEmail: reqUser.email,
      type,
      reason: reason || '',
      status: 'PENDING' as const,
      createdAt: new Date().toISOString(),
    };
    repo.data.dataRequests.unshift(rec);
    addAuditLog(reqUser.id, reqUser.name, `PRIVACY_${type}_REQUESTED`, `Submitted privacy ${type} request`, rec.id);
    repo.save();
    res.status(201).json({ success: true, request: rec });
  });

  router.get('/admin/data-requests', requireAdmin, (req, res) => {
    res.json({ success: true, requests: repo.data.dataRequests });
  });

  router.patch('/admin/data-requests/:id', requireAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const item = repo.data.dataRequests.find((d) => d.id === req.params.id);
    if (!item) return res.status(404).json({ success: false, message: 'Data request not found' });
    const { status, adminNote } = req.body || {};
    if (!['COMPLETED', 'REJECTED'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Status must be COMPLETED or REJECTED' });
    }
    item.status = status;
    item.adminNote = adminNote ? String(adminNote) : '';
    item.resolvedAt = new Date().toISOString();
    addAuditLog(reqUser.id, reqUser.name, 'PRIVACY_REQUEST_RESOLVED', `${status} ${item.type} request for ${item.userName}`, item.id);
    repo.save();
    res.json({ success: true, request: item });
  });

  // ================= NOTIFICATIONS & GLOBAL SEARCH =================
  router.get('/notifications/my', requireAuth, (req, res) => {
    const reqUser = (req as any).user;
    const items = repo.data.notifications.filter((n) => n.userId === reqUser.id);
    res.json({
      success: true,
      notifications: items,
      unreadCount: items.filter((i) => !i.read).length,
    });
  });

  router.post('/notifications/:id/read', requireAuth, (req, res) => {
    const reqUser = (req as any).user;
    const item = repo.data.notifications.find((n) => n.id === req.params.id && n.userId === reqUser.id);
    if (!item) return res.status(404).json({ success: false, message: 'Notification not found' });
    item.read = true;
    repo.save();
    res.json({ success: true, notification: item });
  });

  router.post('/notifications/mark-all-read', requireAuth, (req, res) => {
    const reqUser = (req as any).user;
    repo.data.notifications.forEach((n) => {
      if (n.userId === reqUser.id) n.read = true;
    });
    repo.save();
    res.json({ success: true });
  });

  router.get('/search', (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const caller = getRequestUser(req);
    if (!q) {
      return res.json({ success: true, courses: [], lessons: [], mezmurs: [], announcements: [], events: [] });
    }
    const publishedIds = new Set(repo.data.courses.filter((c) => c.isPublished).map((c) => c.id));
    const courses = repo.data.courses
      .filter((c) => c.isPublished && `${c.title} ${c.titleAm} ${c.titleOm || ''} ${c.description}`.toLowerCase().includes(q))
      .slice(0, 10);
    const lessons =
      caller.role === 'PUBLIC'
        ? []
        : repo.data.lessons
            .filter((l) => publishedIds.has(l.courseId) && `${l.title} ${l.titleAm} ${l.titleOm || ''} ${l.contentBody || ''}`.toLowerCase().includes(q))
            .slice(0, 12);
    const mezmurs = repo.data.mezmurs
      .filter((m) => m.isPublished && `${m.title} ${m.titleAm} ${m.titleOm || ''} ${m.lyricsGeEz}`.toLowerCase().includes(q))
      .slice(0, 10);
    const announcements = repo.data.announcements
      .filter((a) => `${a.title} ${a.titleAm} ${a.body}`.toLowerCase().includes(q))
      .slice(0, 8);
    const events = repo.data.events
      .filter((e) => (caller.role !== 'PUBLIC' || e.isPublic) && `${e.title} ${e.titleAm} ${e.description}`.toLowerCase().includes(q))
      .slice(0, 8);

    res.json({ success: true, courses, lessons, mezmurs, announcements, events });
  });

  return router;
}
