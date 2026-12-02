import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext.tsx';
import {
  AchievementCategory,
  AchievementRule,
  CertificateTemplate,
  CourseCertificateEligibility,
  IssuedCertificate,
  StudentAchievement,
  StudentAchievementMetrics,
  StudentLearningStreak,
} from '../types.ts';
import { pickLang } from '../i18n/translations.ts';
import { apiFetch } from '../utils/authFetch.ts';
import { CertificatePreviewModal } from './CertificatePreviewModal.tsx';
import {
  Award,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Flame,
  GraduationCap,
  Lock,
  Music,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';

export const StudentAchievementsSection: React.FC = () => {
  const { lang, t, showToast, refreshTimestamp, triggerRefresh } = useApp();

  const [rules, setRules] = useState<AchievementRule[]>([]);
  const [earned, setEarned] = useState<StudentAchievement[]>([]);
  const [metrics, setMetrics] = useState<StudentAchievementMetrics>({
    completedCourses: 0,
    memorizedMezmurs: 0,
    attendanceMilestones: 0,
    currentStreak: 0,
    longestStreak: 0,
  });
  const [streak, setStreak] = useState<StudentLearningStreak | null>(null);

  const [certificates, setCertificates] = useState<IssuedCertificate[]>([]);
  const [eligibilities, setEligibilities] = useState<CourseCertificateEligibility[]>([]);
  const [templates, setTemplates] = useState<CertificateTemplate[]>([]);
  const [defaultTemplate, setDefaultTemplate] = useState<CertificateTemplate | null>(null);

  const [badgeStatusFilter, setBadgeStatusFilter] = useState<'ALL' | 'EARNED' | 'LOCKED'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | AchievementCategory>('ALL');
  const [issuingCourseId, setIssuingCourseId] = useState<string | null>(null);
  const [previewTarget, setPreviewTarget] = useState<{
    cert: IssuedCertificate;
    template: CertificateTemplate;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    apiFetch('/api/v1/achievements/my')
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          setRules(data.rules || []);
          setEarned(data.earned || []);
          if (data.metrics) setMetrics(data.metrics);
          if (data.streak) setStreak(data.streak);
        }
      })
      .catch(() => {});

    apiFetch('/api/v1/certificates/my')
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          setCertificates(data.certificates || []);
          setEligibilities(data.coursesEligibility || []);
          setTemplates(data.templates || []);
          if (data.defaultTemplate) setDefaultTemplate(data.defaultTemplate);
        }
      })
      .catch(() => {});
  }, [refreshTimestamp]);

  const getMetricForCategory = (cat: AchievementCategory): number => {
    switch (cat) {
      case 'COURSE':
        return metrics.completedCourses;
      case 'MEZMUR':
        return metrics.memorizedMezmurs;
      case 'ATTENDANCE':
        return metrics.attendanceMilestones;
      case 'STREAK':
        return Math.max(metrics.currentStreak, metrics.longestStreak);
      default:
        return 0;
    }
  };

  const renderBadgeIcon = (icon: AchievementRule['badgeIcon']) => {
    switch (icon) {
      case 'GRADUATION':
        return <GraduationCap className="w-5 h-5" />;
      case 'MUSIC':
        return <Music className="w-5 h-5" />;
      case 'CALENDAR':
        return <Calendar className="w-5 h-5" />;
      case 'FLAME':
        return <Flame className="w-5 h-5" />;
      case 'BOOK':
        return <BookOpen className="w-5 h-5" />;
      default:
        return <Award className="w-5 h-5" />;
    }
  };

  const getTemplateForCert = (cert: IssuedCertificate): CertificateTemplate | null => {
    return (
      templates.find((tpl) => tpl.id === cert.templateId) ||
      defaultTemplate ||
      templates[0] ||
      null
    );
  };

  const handleIssueCertificate = async (courseId: string) => {
    setIssuingCourseId(courseId);
    try {
      const res = await apiFetch('/api/v1/certificates/issue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ courseId }),
      });
      const data = await res.json();
      if (data.success && data.certificate) {
        showToast(
          pickLang(
            lang,
            'የምስክር ወረቀት በተሳካ ሁኔታ ተሰጥቷል!',
            'Course completion certificate issued!',
            'Waraqaan ragaa xumura koorsee kennameera!'
          ),
          'success'
        );
        triggerRefresh();
        const tpl = data.template || getTemplateForCert(data.certificate);
        if (tpl) {
          setPreviewTarget({ cert: data.certificate, template: tpl });
        }
      } else {
        showToast(data.message || 'Unable to issue certificate', 'error');
      }
    } catch {
      showToast('Failed to issue certificate', 'error');
    } finally {
      setIssuingCourseId(null);
    }
  };

  const handleCopyVerification = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(code);
      showToast(t.copiedToClipboard, 'success');
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      showToast(code, 'info');
    }
  };

  const enabledRules = rules.filter((r) => r.isEnabled);
  const earnedRuleIds = new Set(earned.map((e) => e.ruleId));

  const visibleRules = enabledRules.filter((rule) => {
    const isUnlocked = earnedRuleIds.has(rule.id);
    if (badgeStatusFilter === 'EARNED' && !isUnlocked) return false;
    if (badgeStatusFilter === 'LOCKED' && isUnlocked) return false;
    if (categoryFilter !== 'ALL' && rule.category !== categoryFilter) return false;
    return true;
  });

  return (
    <div className="space-y-8">
      {/* Header & Summary Metrics */}
      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Award className="w-5 h-5 text-[#9C761B] dark:text-[#C9A646]" />
            <span>{t.achievementsHeading}</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t.achievementsSubtitle}</p>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-1">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>{t.learningStreakLabel}</span>
              <Flame className="w-4 h-4 text-amber-500 dark:text-amber-400" />
            </div>
            <div className="text-2xl font-extrabold text-[#9C761B] dark:text-[#C9A646] font-mono tabular-nums">
              {streak?.currentStreak ?? metrics.currentStreak}{' '}
              <span className="text-xs font-sans font-medium text-slate-500 dark:text-slate-400">{t.daysUnit}</span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Max: {streak?.longestStreak ?? metrics.longestStreak} {t.daysUnit}
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-1">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>{t.earnedBadges}</span>
              <Sparkles className="w-4 h-4 text-[#9C761B] dark:text-[#C9A646]" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900 dark:text-white font-mono tabular-nums">
              {earned.length}{' '}
              <span className="text-sm font-normal text-slate-500 dark:text-slate-400">/ {enabledRules.length}</span>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-1">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>{t.completedCoursesCount}</span>
              <GraduationCap className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 font-mono tabular-nums">
              {metrics.completedCourses}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-1">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>{t.memorizedSongsCount}</span>
              <Music className="w-4 h-4 text-amber-600 dark:text-amber-300" />
            </div>
            <div className="text-2xl font-extrabold text-amber-600 dark:text-amber-300 font-mono tabular-nums">
              {metrics.memorizedMezmurs}
            </div>
          </div>
        </div>
      </section>

      {/* Course Completion Certificates */}
      <section className="space-y-4 pt-4 border-t border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between gap-4">
          <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <FileText className="w-5 h-5 text-[#9C761B] dark:text-[#C9A646]" />
            <span>{t.certificatesHeading}</span>
          </h3>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {certificates.length}
          </span>
        </div>

        {/* Issued Certificate History */}
        {certificates.length > 0 && (
          <div className="space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#9C761B] dark:text-amber-300">
              {t.certificateHistory}
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {certificates.map((cert) => {
                const tpl = getTemplateForCert(cert);
                const isRevoked = cert.status === 'REVOKED';
                return (
                  <div
                    key={cert.id}
                    className={`p-5 rounded-2xl bg-white dark:bg-[#111C33] border shadow-sm space-y-3 ${
                      isRevoked ? 'border-rose-500/40' : 'border-[#C9A646]/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h5 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {pickLang(lang, cert.courseTitleAm, cert.courseTitle, cert.courseTitleOm)}
                        </h5>
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                          {cert.certificateCode} · {cert.completionDate}
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded border shrink-0 ${
                          isRevoked
                            ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-500/40'
                            : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
                        }`}
                      >
                        {isRevoked ? (
                          <ShieldAlert className="w-3 h-3" />
                        ) : (
                          <CheckCircle2 className="w-3 h-3" />
                        )}
                        <span>{isRevoked ? t.certStatusRevoked : t.certStatusValid}</span>
                      </span>
                    </div>

                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      <span>{t.gradeLabel}: </span>
                      <strong className="font-mono tabular-nums text-[#9C761B] dark:text-[#C9A646]">
                        {cert.gradeLabel}
                      </strong>
                    </div>

                    {isRevoked && cert.revokeReason && (
                      <p className="text-xs text-rose-700 dark:text-rose-300/90 bg-rose-50 dark:bg-rose-950/40 border border-rose-500/30 rounded-xl p-2.5">
                        {cert.revokeReason}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                      <button
                        type="button"
                        onClick={() => handleCopyVerification(cert.certificateCode)}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-[#121E36] hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedId === cert.certificateCode ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{t.copyVerificationId}</span>
                      </button>

                      {tpl && (
                        <button
                          type="button"
                          onClick={() => setPreviewTarget({ cert, template: tpl })}
                          className="min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-bold bg-[#C9A646] hover:bg-[#D4AF37] text-[#0C1425] flex items-center gap-1.5 cursor-pointer ml-auto"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>{t.previewDownloadPdf}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Course Eligibility Checklist */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {eligibilities.map((item) => {
            const matchedCert = item.existingCertificateId
              ? certificates.find((c) => c.id === item.existingCertificateId)
              : undefined;
            const tpl = matchedCert ? getTemplateForCert(matchedCert) : null;

            return (
              <div
                key={item.courseId}
                className="p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <h5 className="text-sm font-bold text-slate-900 dark:text-white">
                    {pickLang(lang, item.courseTitleAm, item.courseTitle, item.courseTitleOm)}
                  </h5>
                  <span className="text-xs font-mono tabular-nums font-bold text-[#9C761B] dark:text-amber-300 shrink-0">
                    {item.progressPercent}%
                  </span>
                </div>

                <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2 font-mono tabular-nums">
                  <span>
                    {t.lessonsCompletedLabel}: {item.completedLessons}/{item.totalLessons}
                  </span>
                  <span>·</span>
                  <span>
                    {t.assessmentPassedLabel}: {item.passedAssessments}/{item.requiredAssessments}
                  </span>
                  {item.passedAssessments > 0 && (
                    <>
                      <span>·</span>
                      <span>{item.bestGradePercent}%</span>
                    </>
                  )}
                </div>

                <div className="w-full h-2 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-linear-to-r from-[#C9A646] to-amber-300 rounded-full transition-all"
                    style={{ width: `${item.progressPercent}%` }}
                  />
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  {matchedCert && tpl ? (
                    <button
                      type="button"
                      onClick={() => setPreviewTarget({ cert: matchedCert, template: tpl })}
                      className="min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-bold bg-[#0C1425] dark:bg-[#16243F] hover:bg-[#C9A646] text-white dark:text-amber-200 hover:text-[#0C1425] border border-[#C9A646]/40 transition-colors cursor-pointer"
                    >
                      {t.previewDownloadPdf}
                    </button>
                  ) : item.eligible ? (
                    <button
                      type="button"
                      disabled={issuingCourseId === item.courseId}
                      onClick={() => handleIssueCertificate(item.courseId)}
                      className="min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold bg-[#C9A646] hover:bg-[#D4AF37] text-[#0C1425] flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <Award className="w-4 h-4" />
                      <span>
                        {issuingCourseId === item.courseId ? '...' : t.issueCertificate}
                      </span>
                    </button>
                  ) : (
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {item.missingReason || t.requirementsPending}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Earned & Locked Badges */}
      <section className="space-y-4 pt-4 border-t border-slate-200 dark:border-slate-800">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-[#9C761B] dark:text-[#C9A646]" />
            <span>
              {t.earnedBadges} ({earned.length}/{enabledRules.length})
            </span>
          </h3>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#090F1C] rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
              {(
                [
                  { id: 'ALL', label: t.allBadges },
                  { id: 'EARNED', label: t.earnedBadges },
                  { id: 'LOCKED', label: t.lockedBadges },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setBadgeStatusFilter(tab.id)}
                  className={`min-h-[36px] px-3 py-1 rounded-lg font-semibold cursor-pointer ${
                    badgeStatusFilter === tab.id
                      ? 'bg-[#C9A646] text-[#0C1425]'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | AchievementCategory)}
              aria-label="Category filter"
              className="min-h-[40px] bg-white dark:bg-[#0F182B] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#C9A646]"
            >
              <option value="ALL">{t.all}</option>
              <option value="COURSE">COURSE</option>
              <option value="MEZMUR">MEZMUR</option>
              <option value="ATTENDANCE">ATTENDANCE</option>
              <option value="STREAK">STREAK</option>
            </select>
          </div>
        </div>

        {visibleRules.length === 0 ? (
          <div className="p-8 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500 dark:text-slate-400">
            {t.empty}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleRules.map((rule) => {
              const award = earned.find((e) => e.ruleId === rule.id);
              const isUnlocked = Boolean(award);
              const currentValue = getMetricForCategory(rule.category);
              const progressPct = Math.min(100, Math.round((currentValue / rule.threshold) * 100));

              return (
                <div
                  key={rule.id}
                  className={`p-5 rounded-2xl border shadow-sm space-y-3 transition-colors ${
                    isUnlocked
                      ? 'bg-white dark:bg-[#111C33] border-[#C9A646]/60'
                      : 'bg-slate-50 dark:bg-[#0B1221] border-slate-200 dark:border-slate-800/80 opacity-85'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                        isUnlocked
                          ? 'bg-[#C9A646]/20 text-[#9C761B] dark:text-[#C9A646] border-[#C9A646]/40'
                          : 'bg-slate-200 dark:bg-slate-900 text-slate-500 border-slate-300 dark:border-slate-800'
                      }`}
                    >
                      {renderBadgeIcon(rule.badgeIcon)}
                    </div>

                    <div className="text-right text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-[#9C761B] dark:text-amber-300">{rule.tier}</span>
                      <span> · </span>
                      <span>{rule.category}</span>
                    </div>
                  </div>

                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <span>{pickLang(lang, rule.titleAm, rule.title, rule.titleOm)}</span>
                      {!isUnlocked && <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                      {pickLang(lang, rule.descriptionAm, rule.description, rule.descriptionOm)}
                    </p>
                  </div>

                  {isUnlocked && award ? (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs text-emerald-700 dark:text-emerald-300">
                      <span className="flex items-center gap-1 font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{t.earnedOn}</span>
                      </span>
                      <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {new Date(award.earnedAt).toLocaleDateString()}
                      </span>
                    </div>
                  ) : (
                    <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                        <span>{t.progressLabel}</span>
                        <span className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
                          {Math.min(currentValue, rule.threshold)} / {rule.threshold}
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#C9A646]/80 rounded-full"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {previewTarget && (
        <CertificatePreviewModal
          certificate={previewTarget.cert}
          template={previewTarget.template}
          onClose={() => setPreviewTarget(null)}
        />
      )}
    </div>
  );
};
