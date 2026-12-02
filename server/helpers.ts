import crypto from 'crypto';
import { repo } from './db/repository.ts';
import { scrubAuditText } from './security.ts';
import {
  CertificateTemplate,
  Course,
  NotificationItem,
  StudentAchievement,
  StudentLearningStreak,
} from './types.ts';

export function addAuditLog(
  actorId: string,
  actorName: string,
  action: string,
  details: string,
  targetId?: string,
  sensitiveRead = false
) {
  repo.data.auditLogs.unshift({
    id: `log-${Date.now()}-${crypto.randomInt(100, 999)}`,
    actorId: scrubAuditText(actorId),
    actorName: scrubAuditText(actorName),
    action,
    details: scrubAuditText(details),
    targetId,
    sensitiveRead,
    timestamp: new Date().toISOString(),
  });
  if (repo.data.auditLogs.length > 2000) {
    repo.data.auditLogs = repo.data.auditLogs.slice(0, 2000);
  }
}

export function createNotification(
  userId: string,
  payload: Omit<NotificationItem, 'id' | 'userId' | 'read' | 'createdAt'>
): NotificationItem {
  const item: NotificationItem = {
    id: `notif-${Date.now()}-${crypto.randomInt(100, 999)}`,
    userId,
    ...payload,
    read: false,
    createdAt: new Date().toISOString(),
  };
  repo.data.notifications.unshift(item);
  if (repo.data.notifications.length > 3000) {
    repo.data.notifications = repo.data.notifications.slice(0, 3000);
  }
  return item;
}

export function enforceRetentionPolicies(): void {
  const nowMs = Date.now();
  // Remove expired sessions
  for (const [sid, session] of Object.entries(repo.data.sessions)) {
    if (new Date(session.expiresAt).getTime() <= nowMs) {
      delete repo.data.sessions[sid];
    }
  }
  // Remove expired/used password resets older than 24h
  repo.data.passwordResets = repo.data.passwordResets.filter((r) => {
    const expMs = new Date(r.expiresAt).getTime();
    return expMs + 86400000 > nowMs;
  });

  // 90-day retention policy on AI logs & AI conversations
  const aiRetentionDays = Math.max(7, repo.data.schoolSettings.retentionDaysAiHistory || repo.data.aiConfig.retentionDays || 90);
  const aiCutoff = nowMs - aiRetentionDays * 86400000;
  repo.data.aiUsage.logs = repo.data.aiUsage.logs.filter(
    (l) => new Date(l.timestamp).getTime() >= aiCutoff
  );
  repo.data.aiConversations = repo.data.aiConversations.filter(
    (m) => new Date(m.timestamp).getTime() >= aiCutoff
  );

  // Audit log retention policy
  const auditDays = Math.max(30, repo.data.schoolSettings.retentionDaysAuditLogs || 365);
  const auditCutoff = nowMs - auditDays * 86400000;
  repo.data.auditLogs = repo.data.auditLogs.filter(
    (a) => new Date(a.timestamp).getTime() >= auditCutoff
  );
}

export function generateStudentCode(existingCount: number): string {
  const fmt = repo.data.schoolSettings.studentIdFormat || 'STMS-{YEAR}-{SEQ}';
  const year = String(new Date().getFullYear());
  const seq = String(existingCount + 1).padStart(3, '0');
  return fmt.replace('{YEAR}', year).replace('{SEQ}', seq);
}

export function computeStreakDays(dates: string[]): { currentStreak: number; longestStreak: number } {
  const uniqueSorted = Array.from(new Set(dates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))).sort();
  if (uniqueSorted.length === 0) return { currentStreak: 0, longestStreak: 0 };

  let longest = 1;
  let run = 1;
  for (let i = 1; i < uniqueSorted.length; i++) {
    const prev = new Date(`${uniqueSorted[i - 1]}T00:00:00Z`).getTime();
    const curr = new Date(`${uniqueSorted[i]}T00:00:00Z`).getTime();
    if (Math.round((curr - prev) / 86400000) === 1) {
      run += 1;
      if (run > longest) longest = run;
    } else {
      run = 1;
    }
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  const yesterdayStr = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const lastDate = uniqueSorted[uniqueSorted.length - 1];
  let current = 0;
  if (lastDate === todayStr || lastDate === yesterdayStr) {
    current = 1;
    for (let i = uniqueSorted.length - 1; i > 0; i--) {
      const prev = new Date(`${uniqueSorted[i - 1]}T00:00:00Z`).getTime();
      const curr = new Date(`${uniqueSorted[i]}T00:00:00Z`).getTime();
      if (Math.round((curr - prev) / 86400000) === 1) {
        current += 1;
      } else {
        break;
      }
    }
  }

  return { currentStreak: current, longestStreak: longest };
}

export function recordStudentActivity(userId: string): StudentLearningStreak {
  const today = new Date().toISOString().slice(0, 10);
  let entry = repo.data.learningStreaks[userId];
  if (!entry) {
    entry = {
      userId,
      currentStreak: 1,
      longestStreak: 1,
      activeDates: [today],
      lastActiveDate: today,
    };
    repo.data.learningStreaks[userId] = entry;
    return entry;
  }
  if (!entry.activeDates.includes(today)) {
    entry.activeDates.push(today);
  }
  const computed = computeStreakDays(entry.activeDates);
  entry.currentStreak = computed.currentStreak;
  entry.longestStreak = Math.max(entry.longestStreak, computed.longestStreak);
  entry.lastActiveDate = today;
  return entry;
}

export function computeStudentMetrics(userId: string) {
  const completedCourses = repo.data.enrollments.filter(
    (e) => e.studentId === userId && (e.status === 'COMPLETED' || e.progressPercent >= 100)
  ).length;
  const memorizedMezmurs = repo.data.mezmurMemorizations.filter(
    (m) => m.userId === userId && m.songMemorized
  ).length;
  const attendanceMilestones = repo.data.attendanceSessions.filter((s) =>
    s.records.some((r) => r.studentId === userId && (r.status === 'PRESENT' || r.status === 'LATE'))
  ).length;

  const streakEntry = repo.data.learningStreaks[userId];
  const streakStats = streakEntry
    ? computeStreakDays(streakEntry.activeDates)
    : { currentStreak: 0, longestStreak: 0 };

  return {
    completedCourses,
    memorizedMezmurs,
    attendanceMilestones,
    currentStreak: streakEntry
      ? Math.max(
          streakStats.currentStreak,
          streakEntry.currentStreak > 0 && streakEntry.lastActiveDate === new Date().toISOString().slice(0, 10)
            ? streakEntry.currentStreak
            : streakStats.currentStreak
        )
      : 0,
    longestStreak: streakEntry ? Math.max(streakStats.longestStreak, streakEntry.longestStreak) : 0,
  };
}

export function evaluateStudentAchievements(userId: string, userName?: string): StudentAchievement[] {
  const metrics = computeStudentMetrics(userId);
  const newlyUnlocked: StudentAchievement[] = [];

  repo.data.achievementRules
    .filter((rule) => rule.isEnabled)
    .forEach((rule) => {
      const already = repo.data.studentAchievements.some(
        (a) => a.studentId === userId && a.ruleId === rule.id
      );
      if (already) return;

      let value = 0;
      if (rule.category === 'COURSE') value = metrics.completedCourses;
      else if (rule.category === 'MEZMUR') value = metrics.memorizedMezmurs;
      else if (rule.category === 'ATTENDANCE') value = metrics.attendanceMilestones;
      else if (rule.category === 'STREAK') value = metrics.longestStreak;

      if (value >= rule.threshold) {
        const award: StudentAchievement = {
          id: `award-${Date.now()}-${crypto.randomInt(100, 999)}`,
          studentId: userId,
          ruleId: rule.id,
          ruleCode: rule.code,
          earnedAt: new Date().toISOString(),
        };
        repo.data.studentAchievements.push(award);
        newlyUnlocked.push(award);
        addAuditLog(
          userId,
          userName || userId,
          'ACHIEVEMENT_EARNED',
          `Earned badge "${rule.title}" (${rule.code})`
        );
        createNotification(userId, {
          type: 'ACHIEVEMENT',
          titleAm: `አዲስ የብቃት ባጅ ተሸለሙ፡ ${rule.titleAm}`,
          titleEn: `New Achievement Unlocked: ${rule.title}`,
          titleOm: `Baajii Haaraa Argatteetta: ${rule.titleOm || rule.title}`,
          bodyAm: rule.descriptionAm,
          bodyEn: rule.description,
          bodyOm: rule.descriptionOm || rule.description,
          linkTab: 'progress',
        });
      }
    });

  return newlyUnlocked;
}

export function checkCourseCertificateEligibility(studentId: string, course: Course) {
  const courseLessons = repo.data.lessons.filter((l) => l.courseId === course.id);
  const enrollment = repo.data.enrollments.find((e) => e.studentId === studentId && e.courseId === course.id);
  const totalLessons = courseLessons.length;
  const completedLessons = enrollment
    ? enrollment.completedLessonIds.filter((id) => courseLessons.some((l) => l.id === id)).length
    : 0;
  const progressPercent =
    totalLessons > 0
      ? Math.min(100, Math.round((completedLessons / totalLessons) * 100))
      : enrollment?.progressPercent || 0;
  const lessonsDone = totalLessons > 0 ? completedLessons >= totalLessons : progressPercent >= 100;

  const courseAssessments = repo.data.assessments.filter((a) => a.courseId === course.id);
  const studentAttempts = repo.data.examAttempts.filter(
    (att) => att.studentId === studentId && att.courseId === course.id
  );
  const passedAttempts = studentAttempts.filter((att) => att.passed);
  const assessmentRequirementMet = courseAssessments.length === 0 || passedAttempts.length > 0;

  let bestGradePercent = 100;
  if (studentAttempts.length > 0) {
    bestGradePercent = Math.max(
      ...studentAttempts.map((att) =>
        att.maxScore > 0 ? Math.round((att.score / att.maxScore) * 100) : 0
      )
    );
  }

  const existingCert = repo.data.issuedCertificates.find(
    (c) => c.studentId === studentId && c.courseId === course.id
  );

  let missingReason: string | undefined;
  if (!lessonsDone) {
    missingReason = `Complete all course lessons (${completedLessons}/${totalLessons})`;
  } else if (!assessmentRequirementMet) {
    missingReason = 'Pass at least one course quiz or final exam';
  } else if (existingCert?.status === 'REVOKED') {
    missingReason = existingCert.revokeReason || 'Certificate revoked by System Administration';
  }

  return {
    courseId: course.id,
    courseTitle: course.title,
    courseTitleAm: course.titleAm,
    courseTitleOm: course.titleOm,
    completedLessons,
    totalLessons,
    progressPercent,
    passedAssessments: passedAttempts.length,
    requiredAssessments: courseAssessments.length > 0 ? 1 : 0,
    bestGradePercent,
    eligible: Boolean(lessonsDone && assessmentRequirementMet && !existingCert),
    alreadyIssued: Boolean(existingCert),
    existingCertificateId: existingCert?.id,
    existingCertificateCode: existingCert?.certificateCode,
    existingStatus: existingCert?.status,
    missingReason,
  };
}

export function formatGradeLabel(percent: number): string {
  if (percent >= 90) return `${percent}% (Distinction / በልዩነት)`;
  if (percent >= 80) return `${percent}% (Very Good / በጣም ጥሩ)`;
  if (percent >= 70) return `${percent}% (Pass / አልፏል)`;
  return `${percent}% (Completed)`;
}

export function getDefaultCertificateTemplate(): CertificateTemplate {
  return (
    repo.data.certificateTemplates.find((tpl) => tpl.isDefault) ||
    repo.data.certificateTemplates[0]
  );
}
