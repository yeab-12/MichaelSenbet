import crypto from 'crypto';
import express from 'express';
import { repo } from '../db/repository.ts';
import {
  addAuditLog,
  checkCourseCertificateEligibility,
  computeStudentMetrics,
  createNotification,
  evaluateStudentAchievements,
  formatGradeLabel,
  getDefaultCertificateTemplate,
  recordStudentActivity,
} from '../helpers.ts';
import { requireAdmin, requireAuth } from '../middleware.ts';
import { escapeCsvCell, rateLimiter } from '../security.ts';
import { AchievementRule, CertificateTemplate, IssuedCertificate } from '../types.ts';

export function createCertificatesRouter(): express.Router {
  const router = express.Router();
  const issueLimit = rateLimiter.middleware('cert-issue', 20, 15 * 60 * 1000, (req) => (req as any).user?.id || '');
  const verifyLimit = rateLimiter.middleware('cert-verify', 60, 15 * 60 * 1000);

  router.get('/achievements/my', requireAuth, (req, res) => {
    const reqUser = (req as any).user;
    if (reqUser.role === 'STUDENT') recordStudentActivity(reqUser.id);
    const newlyUnlocked = evaluateStudentAchievements(reqUser.id, reqUser.name);
    if (newlyUnlocked.length > 0 || reqUser.role === 'STUDENT') repo.save();
    const metrics = computeStudentMetrics(reqUser.id);
    const earned = repo.data.studentAchievements.filter((a) => a.studentId === reqUser.id);
    const streak = repo.data.learningStreaks[reqUser.id] || {
      userId: reqUser.id,
      currentStreak: 0,
      longestStreak: 0,
      activeDates: [],
      lastActiveDate: '',
    };
    res.json({
      success: true,
      rules: repo.data.achievementRules,
      earned,
      newlyUnlocked,
      metrics,
      streak,
    });
  });

  router.get('/certificates/my', requireAuth, (req, res) => {
    const reqUser = (req as any).user;
    const certificates = repo.data.issuedCertificates.filter((c) => c.studentId === reqUser.id);
    const coursesEligibility = repo.data.courses
      .filter((c) => c.isPublished)
      .map((course) => checkCourseCertificateEligibility(reqUser.id, course));

    res.json({
      success: true,
      certificates,
      coursesEligibility,
      defaultTemplate: getDefaultCertificateTemplate(),
      templates: repo.data.certificateTemplates,
    });
  });

  router.post('/certificates/issue', requireAuth, issueLimit, async (req, res) => {
    const reqUser = (req as any).user;
    const { courseId, templateId } = req.body || {};
    if (!courseId) return res.status(400).json({ success: false, message: 'courseId is required' });

    const course = repo.data.courses.find((c) => c.id === courseId);
    if (!course) return res.status(404).json({ success: false, message: 'Course not found' });

    const existingValid = repo.data.issuedCertificates.find(
      (c) => c.studentId === reqUser.id && c.courseId === course.id && c.status === 'VALID'
    );
    if (existingValid) {
      return res.status(409).json({
        success: false,
        code: 'DUPLICATE_CERTIFICATE',
        message: 'A valid certificate has already been issued for this course.',
        certificate: existingValid,
      });
    }

    const existingRevoked = repo.data.issuedCertificates.find(
      (c) => c.studentId === reqUser.id && c.courseId === course.id && c.status === 'REVOKED'
    );
    if (existingRevoked) {
      return res.status(403).json({
        success: false,
        code: 'CERTIFICATE_REVOKED',
        message: 'Your certificate for this course was revoked by System Administration.',
      });
    }

    const eligibility = checkCourseCertificateEligibility(reqUser.id, course);
    if (!eligibility.eligible) {
      return res.status(400).json({
        success: false,
        code: 'REQUIREMENTS_NOT_MET',
        message: eligibility.missingReason || 'Course completion requirements have not been met.',
        eligibility,
      });
    }

    const tpl =
      (templateId && repo.data.certificateTemplates.find((t) => t.id === templateId)) ||
      getDefaultCertificateTemplate();

    const year = new Date().getFullYear();
    let code = '';
    do {
      code = `STMS-${year}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    } while (repo.data.issuedCertificates.some((c) => c.certificateCode === code));

    const nowIso = new Date().toISOString();
    const newCert: IssuedCertificate = {
      id: `cert-${Date.now()}-${crypto.randomInt(100, 999)}`,
      certificateCode: code,
      studentId: reqUser.id,
      studentName: reqUser.name,
      baptismalName: reqUser.baptismalName,
      courseId: course.id,
      courseTitle: course.title,
      courseTitleAm: course.titleAm,
      courseTitleOm: course.titleOm,
      templateId: tpl.id,
      gradeScorePercent: eligibility.bestGradePercent,
      gradeLabel: formatGradeLabel(eligibility.bestGradePercent),
      completionDate: nowIso.slice(0, 10),
      issuedAt: nowIso,
      status: 'VALID',
    };

    try {
      await repo.issueCertificateTransactional(newCert);
      evaluateStudentAchievements(reqUser.id, reqUser.name);
      createNotification(reqUser.id, {
        type: 'CERTIFICATE',
        titleAm: `የምስክር ወረቀት ተሰጥቷል፡ ${newCert.certificateCode}`,
        titleEn: `Certificate Issued: ${newCert.certificateCode}`,
        titleOm: `Waraqaan Ragaa Kennameera: ${newCert.certificateCode}`,
        bodyAm: `ለ${course.titleAm} የማጠናቀቂያ ምስክር ወረቀትዎ ዝግጁ ነው።`,
        bodyEn: `Your completion certificate for ${course.title} is ready to download.`,
        bodyOm: `Waraqaan ragaa xumura koorsee ${course.titleOm || course.title} qophaa'eera.`,
        linkTab: 'progress',
      });
      addAuditLog(reqUser.id, reqUser.name, 'CERTIFICATE_ISSUED', `Issued certificate ${newCert.certificateCode} for "${course.titleAm}"`, newCert.id);
      repo.save();
      res.status(201).json({ success: true, certificate: newCert, template: tpl });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Issuance failed';
      return res.status(msg === 'CERTIFICATE_REVOKED' ? 403 : 409).json({ success: false, code: msg, message: msg });
    }
  });

  // Public Certificate Verification Endpoint (No Auth Required, Zero PII leaked)
  router.get('/certificates/verify/:code', verifyLimit, (req, res) => {
    const lookup = String(req.params.code || '').trim().toUpperCase();
    if (!lookup) {
      return res.status(400).json({ success: false, valid: false, message: 'Certificate verification ID required' });
    }
    const cert = repo.data.issuedCertificates.find((c) => c.certificateCode.toUpperCase() === lookup);
    if (!cert) {
      return res.status(404).json({ success: false, valid: false, message: 'Certificate not found' });
    }
    const tpl =
      repo.data.certificateTemplates.find((t) => t.id === cert.templateId) ||
      getDefaultCertificateTemplate();

    res.json({
      success: true,
      valid: cert.status === 'VALID',
      certificate: {
        id: cert.id,
        certificateCode: cert.certificateCode,
        studentName: cert.studentName,
        baptismalName: cert.baptismalName,
        courseId: cert.courseId,
        courseTitle: cert.courseTitle,
        courseTitleAm: cert.courseTitleAm,
        courseTitleOm: cert.courseTitleOm,
        templateId: cert.templateId,
        gradeScorePercent: cert.gradeScorePercent,
        gradeLabel: cert.gradeLabel,
        completionDate: cert.completionDate,
        issuedAt: cert.issuedAt,
        status: cert.status,
        revokedAt: cert.revokedAt,
        revokeReason: cert.revokeReason,
      },
      template: tpl,
    });
  });

  router.patch('/certificates/:id', requireAdmin, (req, res) => {
    return res.status(403).json({
      success: false,
      message: 'Certificate records are immutable. Use revoke or restore endpoints.',
    });
  });

  router.delete('/certificates/:id', requireAdmin, (req, res) => {
    return res.status(403).json({
      success: false,
      message: 'Certificate records are immutable and cannot be deleted; revoke instead.',
    });
  });

  router.get('/admin/certificates', requireAdmin, (req, res) => {
    res.json({
      success: true,
      certificates: repo.data.issuedCertificates,
      templates: repo.data.certificateTemplates,
    });
  });

  router.post('/admin/certificates/:id/revoke', requireAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const cert = repo.data.issuedCertificates.find((c) => c.id === req.params.id);
    if (!cert) return res.status(404).json({ success: false, message: 'Certificate not found' });

    const reason = String(req.body?.reason || '').trim() || 'Revoked by System Administration';
    cert.status = 'REVOKED';
    cert.revokedAt = new Date().toISOString();
    cert.revokedBy = reqUser.name;
    cert.revokeReason = reason;

    addAuditLog(reqUser.id, reqUser.name, 'CERTIFICATE_REVOKED', `Revoked certificate ${cert.certificateCode}: ${reason}`, cert.id);
    repo.save();
    res.json({ success: true, certificate: cert });
  });

  router.post('/admin/certificates/:id/restore', requireAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const cert = repo.data.issuedCertificates.find((c) => c.id === req.params.id);
    if (!cert) return res.status(404).json({ success: false, message: 'Certificate not found' });

    cert.status = 'VALID';
    delete cert.revokedAt;
    delete cert.revokedBy;
    delete cert.revokeReason;

    addAuditLog(reqUser.id, reqUser.name, 'CERTIFICATE_RESTORED', `Restored certificate ${cert.certificateCode}`, cert.id);
    repo.save();
    res.json({ success: true, certificate: cert });
  });

  router.get('/admin/certificates/export', requireAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const csvRows = [
      'CertificateCode,StudentID,StudentName,BaptismalName,CourseTitle,CourseTitleAm,GradePercent,GradeLabel,CompletionDate,IssuedAt,Status,RevokeReason',
    ];
    const esc = (v: string | number | undefined) => escapeCsvCell(v);
    repo.data.issuedCertificates.forEach((c) => {
      csvRows.push(
        [
          esc(c.certificateCode),
          esc(c.studentId),
          esc(c.studentName),
          esc(c.baptismalName || ''),
          esc(c.courseTitle),
          esc(c.courseTitleAm),
          esc(c.gradeScorePercent),
          esc(c.gradeLabel),
          esc(c.completionDate),
          esc(c.issuedAt),
          esc(c.status),
          esc(c.revokeReason || ''),
        ].join(',')
      );
    });
    addAuditLog(reqUser.id, reqUser.name, 'CERTIFICATES_EXPORTED', `Exported ${repo.data.issuedCertificates.length} certificate records`, undefined, true);
    repo.save();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="st_michael_certificates.csv"');
    res.send('\uFEFF' + csvRows.join('\n'));
  });

  router.get('/admin/certificate-templates', requireAdmin, (req, res) => {
    res.json({ success: true, templates: repo.data.certificateTemplates });
  });

  router.post('/admin/certificate-templates', requireAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const body = req.body || {};
    if (!body.name && !body.nameAm) return res.status(400).json({ success: false, message: 'Template name is required' });
    const makeDefault = Boolean(body.isDefault);
    if (makeDefault) {
      repo.data.certificateTemplates.forEach((t) => {
        t.isDefault = false;
      });
    }
    const tpl: CertificateTemplate = {
      id: `tpl-${Date.now()}`,
      name: body.name || body.nameAm,
      nameAm: body.nameAm || body.name,
      nameOm: body.nameOm || body.name || body.nameAm,
      schoolNameAm: body.schoolNameAm || repo.data.schoolSettings.schoolNameAm,
      schoolNameEn: body.schoolNameEn || repo.data.schoolSettings.schoolNameEn,
      schoolNameOm: body.schoolNameOm || repo.data.schoolSettings.schoolNameOm,
      headerTitleAm: body.headerTitleAm || 'የኮርስ ማጠናቀቂያ የምስክር ወረቀት',
      headerTitleEn: body.headerTitleEn || 'Certificate of Completion',
      headerTitleOm: body.headerTitleOm || 'Waraqaa Ragaa Xumura Barnootaa',
      bodyStatementAm: body.bodyStatementAm || 'ተማሪው የተመደበውን መንፈሳዊ ኮርስ በብቃት ማጠናቀቃቸውን ያረጋግጣል።',
      bodyStatementEn: body.bodyStatementEn || 'This certifies successful completion of the prescribed Orthodox Sunday School course.',
      bodyStatementOm: body.bodyStatementOm || 'Koorsee Mana Barumsa Sanbataa guutummaatti xumuruu isaanii ni mirkaneessa.',
      signatoryLeftTitleAm: body.signatoryLeftTitleAm || 'የሰንበት ት/ቤት ዋና አስተዳዳሪ',
      signatoryLeftTitleEn: body.signatoryLeftTitleEn || 'Sunday School Administrator',
      signatoryLeftTitleOm: body.signatoryLeftTitleOm || 'Bulchaa Mana Barumsa Sanbataa',
      signatoryRightTitleAm: body.signatoryRightTitleAm || 'የትምህርት ክፍል ኃላፊ',
      signatoryRightTitleEn: body.signatoryRightTitleEn || 'Head of Curriculum',
      signatoryRightTitleOm: body.signatoryRightTitleOm || 'Hogganaa Kutaa Barnootaa',
      primaryColor: body.primaryColor || '#8B1E1E',
      accentColor: body.accentColor || '#C9A646',
      isDefault: makeDefault || repo.data.certificateTemplates.length === 0,
      updatedAt: new Date().toISOString(),
    };
    repo.data.certificateTemplates.push(tpl);
    addAuditLog(reqUser.id, reqUser.name, 'TEMPLATE_CREATED', `Created certificate template: ${tpl.name}`, tpl.id);
    repo.save();
    res.status(201).json({ success: true, template: tpl });
  });

  router.patch('/admin/certificate-templates/:id', requireAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const tpl = repo.data.certificateTemplates.find((t) => t.id === req.params.id);
    if (!tpl) return res.status(404).json({ success: false, message: 'Template not found' });
    const body = req.body || {};
    [
      'name', 'nameAm', 'nameOm', 'schoolNameAm', 'schoolNameEn', 'schoolNameOm',
      'headerTitleAm', 'headerTitleEn', 'headerTitleOm', 'bodyStatementAm', 'bodyStatementEn', 'bodyStatementOm',
      'signatoryLeftTitleAm', 'signatoryLeftTitleEn', 'signatoryLeftTitleOm',
      'signatoryRightTitleAm', 'signatoryRightTitleEn', 'signatoryRightTitleOm',
      'primaryColor', 'accentColor',
    ].forEach((field) => {
      if (body[field] !== undefined) (tpl as any)[field] = String(body[field]);
    });
    if (body.isDefault === true) {
      repo.data.certificateTemplates.forEach((t) => {
        t.isDefault = t.id === tpl.id;
      });
    }
    tpl.updatedAt = new Date().toISOString();
    addAuditLog(reqUser.id, reqUser.name, 'TEMPLATE_UPDATED', `Updated template: ${tpl.name}`, tpl.id);
    repo.save();
    res.json({ success: true, template: tpl, templates: repo.data.certificateTemplates });
  });

  router.delete('/admin/certificate-templates/:id', requireAdmin, (req, res) => {
    const reqUser = (req as any).user;
    if (repo.data.certificateTemplates.length <= 1) {
      return res.status(400).json({ success: false, message: 'Cannot delete the only certificate template' });
    }
    const idx = repo.data.certificateTemplates.findIndex((t) => t.id === req.params.id);
    if (idx === -1) return res.status(404).json({ success: false, message: 'Template not found' });
    const target = repo.data.certificateTemplates[idx];
    if (target.isDefault) {
      return res.status(400).json({ success: false, message: 'Set another template as default first' });
    }
    repo.data.certificateTemplates.splice(idx, 1);
    addAuditLog(reqUser.id, reqUser.name, 'TEMPLATE_DELETED', `Deleted template: ${target.name}`, target.id);
    repo.save();
    res.json({ success: true, message: 'Template deleted' });
  });

  router.get('/admin/achievement-rules', requireAdmin, (req, res) => {
    res.json({ success: true, rules: repo.data.achievementRules });
  });

  router.post('/admin/achievement-rules', requireAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const body = req.body || {};
    if (!body.title && !body.titleAm) return res.status(400).json({ success: false, message: 'Rule title required' });
    const rule: AchievementRule = {
      id: `rule-${Date.now()}`,
      code: String(body.code || `CUSTOM_${Date.now()}`).toUpperCase().replace(/[^A-Z0-9_]/g, '_'),
      category: ['COURSE', 'MEZMUR', 'ATTENDANCE', 'STREAK'].includes(body.category) ? body.category : 'COURSE',
      threshold: Math.max(1, Math.round(Number(body.threshold) || 1)),
      title: body.title || body.titleAm,
      titleAm: body.titleAm || body.title,
      titleOm: body.titleOm || body.title || body.titleAm,
      description: body.description || '',
      descriptionAm: body.descriptionAm || body.description || '',
      descriptionOm: body.descriptionOm || body.description || '',
      badgeIcon: ['GRADUATION', 'MUSIC', 'CALENDAR', 'FLAME', 'AWARD', 'BOOK'].includes(body.badgeIcon)
        ? body.badgeIcon
        : 'AWARD',
      tier: ['BRONZE', 'SILVER', 'GOLD'].includes(body.tier) ? body.tier : 'BRONZE',
      isEnabled: body.isEnabled !== undefined ? Boolean(body.isEnabled) : true,
      updatedAt: new Date().toISOString(),
    };
    repo.data.achievementRules.push(rule);
    repo.data.users
      .filter((u) => u.role === 'STUDENT' && u.status === 'ACTIVE')
      .forEach((stu) => evaluateStudentAchievements(stu.id, stu.name));
    addAuditLog(reqUser.id, reqUser.name, 'ACHIEVEMENT_RULE_CREATED', `Created rule ${rule.code}`, rule.id);
    repo.save();
    res.status(201).json({ success: true, rule });
  });

  router.patch('/admin/achievement-rules/:id', requireAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const rule = repo.data.achievementRules.find((r) => r.id === req.params.id);
    if (!rule) return res.status(404).json({ success: false, message: 'Rule not found' });
    const body = req.body || {};
    ['title', 'titleAm', 'titleOm', 'description', 'descriptionAm', 'descriptionOm'].forEach((f) => {
      if (body[f] !== undefined) (rule as any)[f] = String(body[f]);
    });
    if (body.threshold !== undefined && !Number.isNaN(Number(body.threshold))) {
      rule.threshold = Math.max(1, Math.round(Number(body.threshold)));
    }
    if (['COURSE', 'MEZMUR', 'ATTENDANCE', 'STREAK'].includes(body.category)) rule.category = body.category;
    if (['BRONZE', 'SILVER', 'GOLD'].includes(body.tier)) rule.tier = body.tier;
    if (['GRADUATION', 'MUSIC', 'CALENDAR', 'FLAME', 'AWARD', 'BOOK'].includes(body.badgeIcon)) {
      rule.badgeIcon = body.badgeIcon;
    }
    if (body.isEnabled !== undefined) rule.isEnabled = Boolean(body.isEnabled);
    rule.updatedAt = new Date().toISOString();
    if (rule.isEnabled) {
      repo.data.users
        .filter((u) => u.role === 'STUDENT' && u.status === 'ACTIVE')
        .forEach((stu) => evaluateStudentAchievements(stu.id, stu.name));
    }
    addAuditLog(reqUser.id, reqUser.name, 'ACHIEVEMENT_RULE_UPDATED', `Updated rule ${rule.code}`, rule.id);
    repo.save();
    res.json({ success: true, rule });
  });

  router.delete('/admin/achievement-rules/:id', requireAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const idx = repo.data.achievementRules.findIndex((r) => r.id === req.params.id);
    if (idx === -1) return res.status(404).json({ success: false, message: 'Rule not found' });
    const deleted = repo.data.achievementRules.splice(idx, 1)[0];
    repo.data.studentAchievements = repo.data.studentAchievements.filter((a) => a.ruleId !== deleted.id);
    addAuditLog(reqUser.id, reqUser.name, 'ACHIEVEMENT_RULE_DELETED', `Deleted rule ${deleted.code}`, deleted.id);
    repo.save();
    res.json({ success: true, message: 'Rule deleted' });
  });

  router.get('/admin/achievements/stats', requireAdmin, (req, res) => {
    const activeStudents = repo.data.users.filter((u) => u.role === 'STUDENT' && u.status === 'ACTIVE');
    const studentStats = activeStudents.map((stu) => {
      evaluateStudentAchievements(stu.id, stu.name);
      const metrics = computeStudentMetrics(stu.id);
      const earned = repo.data.studentAchievements.filter((a) => a.studentId === stu.id);
      const certs = repo.data.issuedCertificates.filter((c) => c.studentId === stu.id);
      return {
        studentId: stu.id,
        name: stu.name,
        baptismalName: stu.baptismalName || '',
        cohort: stu.cohort || '',
        earnedBadgesCount: earned.length,
        validCertificatesCount: certs.filter((c) => c.status === 'VALID').length,
        revokedCertificatesCount: certs.filter((c) => c.status === 'REVOKED').length,
        ...metrics,
      };
    });
    repo.save();
    res.json({
      success: true,
      totalIssuedCertificates: repo.data.issuedCertificates.length,
      validCertificates: repo.data.issuedCertificates.filter((c) => c.status === 'VALID').length,
      revokedCertificates: repo.data.issuedCertificates.filter((c) => c.status === 'REVOKED').length,
      totalAwardsGranted: repo.data.studentAchievements.length,
      studentStats,
    });
  });

  return router;
}
