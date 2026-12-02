import React, { useState, useEffect } from 'react';
import { Assessment, Course, ExamAttempt } from '../../types.ts';
import { useApp } from '../../context/AppContext.tsx';
import { pickLang } from '../../i18n/translations.ts';
import { apiFetch } from '../../utils/authFetch.ts';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  Eye,
  Lock,
  Printer,
  Sparkles,
  X,
} from 'lucide-react';

interface StudentExamRunnerProps {
  assessments: Assessment[];
  courses: Course[];
  myGrades: ExamAttempt[];
  activeAssessment: Assessment | null;
  onSelectAssessment: (a: Assessment | null) => void;
  onPrepWithAi: (courseId: string) => void;
  onSubmitted: () => void;
}

export const StudentExamRunner: React.FC<StudentExamRunnerProps> = ({
  assessments,
  courses,
  myGrades,
  activeAssessment,
  onSelectAssessment,
  onPrepWithAi,
  onSubmitted,
}) => {
  const { lang, t, showToast } = useApp();
  const [answers, setAnswers] = useState<Record<string, string | number>>({});
  const [timerSec, setTimerSec] = useState(1200);
  const [currentQIdx, setCurrentQIdx] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submittedAttempt, setSubmittedAttempt] = useState<ExamAttempt | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Resume saved draft when activeAssessment starts
  useEffect(() => {
    if (!activeAssessment) return;
    setSubmittedAttempt(null);
    setCurrentQIdx(0);
    setTimerSec((activeAssessment.timeLimitMinutes || 20) * 60);

    apiFetch(`/api/v1/assessments/${activeAssessment.id}/draft`)
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.draft) {
          setAnswers(data.draft.answers || {});
          const elapsed = Math.floor(
            (Date.now() - new Date(data.draft.startedAt).getTime()) / 1000
          );
          const remaining = Math.max(10, (activeAssessment.timeLimitMinutes || 20) * 60 - elapsed);
          setTimerSec(remaining);
        } else {
          setAnswers({});
        }
      })
      .catch(() => setAnswers({}));
  }, [activeAssessment?.id]);

  // Countdown timer + auto-submit
  useEffect(() => {
    if (!activeAssessment || submittedAttempt) return;
    const id = setInterval(() => {
      setTimerSec((prev) => {
        if (prev <= 1) {
          clearInterval(id);
          handleSubmit(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [activeAssessment?.id, submittedAttempt]);

  const updateAnswer = (qId: string, val: string | number) => {
    const next = { ...answers, [qId]: val };
    setAnswers(next);
    if (activeAssessment) {
      apiFetch(`/api/v1/assessments/${activeAssessment.id}/draft`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers: next }),
      }).catch(() => {});
    }
  };

  const handleSubmit = async (autoTriggered = false) => {
    if (!activeAssessment || submitting || submittedAttempt) return;
    setSubmitting(true);
    setConfirmOpen(false);
    try {
      const res = await apiFetch(`/api/v1/assessments/${activeAssessment.id}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers }),
      });
      const data = await res.json();
      if (data.success && data.attempt) {
        setSubmittedAttempt(data.attempt);
        showToast(
          autoTriggered
            ? pickLang(lang, 'ጊዜው ስላለቀ ፈተናው በራሱ ተልኳል።', 'Time expired — exam auto-submitted.', 'Yeroon xumuramuu isaatiin qormaatni ergameera.')
            : pickLang(lang, 'ፈተናው በተሳካ ሁኔታ ተልኳል!', 'Assessment submitted!', 'Qormaatni ergameera!'),
          'success'
        );
        onSubmitted();
      } else {
        showToast(data.message || 'Submission rejected', 'error');
      }
    } catch {
      showToast('Failed to submit exam', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const quizzes = assessments.filter((a) => a.type === 'QUIZ');
  const exams = assessments.filter((a) => a.type === 'EXAM');
  const now = Date.now();

  if (activeAssessment) {
    const qs = activeAssessment.questions || [];
    const currentQ = qs[currentQIdx];
    const mins = Math.floor(timerSec / 60);
    const secs = timerSec % 60;

    return (
      <div className="space-y-5">
        <div className="p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-center justify-between gap-4">
          <div>
            <button
              type="button"
              onClick={() => onSelectAssessment(null)}
              className="text-xs font-semibold text-slate-500 hover:text-[#C9A646] cursor-pointer mb-1"
            >
              ← {t.back}
            </button>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {pickLang(lang, activeAssessment.titleAm, activeAssessment.title, activeAssessment.titleOm)}
            </h2>
          </div>

          <div className="flex items-center gap-3">
            <div className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 font-mono tabular-nums text-sm font-bold text-[#9C761B] dark:text-[#C9A646] flex items-center gap-2">
              <Clock className="w-4 h-4" />
              <span>
                {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
              </span>
            </div>
            {!submittedAttempt && (
              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                className="px-4 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] text-xs font-bold hover:bg-[#d8b658] cursor-pointer"
              >
                {t.submitExam}
              </button>
            )}
          </div>
        </div>

        {submittedAttempt ? (
          <div className="p-8 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 text-center space-y-4">
            <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
            <h3 className="text-xl font-bold text-slate-900 dark:text-white">{t.examResult}</h3>
            <div className="text-3xl font-bold text-[#C9A646] font-mono tabular-nums">
              {submittedAttempt.score} / {submittedAttempt.maxScore}
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {submittedAttempt.needsManualGrading
                ? 'Essay / short answer items submitted for teacher review.'
                : submittedAttempt.passed
                ? t.passed
                : t.needsReview}
            </p>
            <button
              type="button"
              onClick={() => onSelectAssessment(null)}
              className="px-5 py-2.5 rounded-xl bg-[#0C1425] dark:bg-[#C9A646] text-white dark:text-[#0C1425] text-xs font-bold cursor-pointer"
            >
              {t.back}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Navigator */}
            <div className="lg:col-span-4 p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-3 h-fit">
              <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                {t.question} ({Object.keys(answers).length}/{qs.length})
              </div>
              <div className="grid grid-cols-5 gap-2">
                {qs.map((q, idx) => {
                  const answered = answers[q.id] !== undefined && answers[q.id] !== '';
                  const current = idx === currentQIdx;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setCurrentQIdx(idx)}
                      className={`h-9 rounded-lg text-xs font-mono font-bold border transition cursor-pointer ${
                        current
                          ? 'bg-[#C9A646] text-[#0C1425] border-[#C9A646]'
                          : answered
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                          : 'bg-slate-50 dark:bg-[#0D1628] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Active Question */}
            <div className="lg:col-span-8 p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
              {currentQ ? (
                <>
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold">
                      {t.question} {currentQIdx + 1} / {qs.length}
                    </span>
                    <span className="font-mono tabular-nums">
                      {currentQ.points} {t.points}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white leading-relaxed">
                    {pickLang(lang, currentQ.promptAm, currentQ.prompt, currentQ.promptOm)}
                  </h3>

                  {(currentQ.type === 'MULTIPLE_CHOICE' || currentQ.type === 'TRUE_FALSE') && (
                    <div className="space-y-2.5">
                      {(currentQ.options || ['True', 'False']).map((opt, oIdx) => {
                        const optAm = currentQ.optionsAm?.[oIdx];
                        const optOm = currentQ.optionsOm?.[oIdx];
                        const label =
                          currentQ.optionsAm || currentQ.optionsOm
                            ? pickLang(lang, optAm || opt, opt, optOm)
                            : opt;
                        const selected = Number(answers[currentQ.id]) === oIdx;
                        return (
                          <button
                            key={oIdx}
                            type="button"
                            onClick={() => updateAnswer(currentQ.id, oIdx)}
                            className={`w-full p-3.5 rounded-xl border text-left text-xs sm:text-sm transition cursor-pointer ${
                              selected
                                ? 'bg-[#C9A646]/15 border-[#C9A646] text-slate-900 dark:text-white font-semibold'
                                : 'bg-slate-50 dark:bg-[#0D1628] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-[#C9A646]/60'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {(currentQ.type === 'SHORT_ANSWER' || currentQ.type === 'ESSAY') && (
                    <textarea
                      rows={currentQ.type === 'ESSAY' ? 7 : 3}
                      value={String(answers[currentQ.id] || '')}
                      onChange={(e) => updateAnswer(currentQ.id, e.target.value)}
                      placeholder="Type your response here..."
                      className="w-full rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 p-3.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#C9A646]"
                    />
                  )}

                  <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      disabled={currentQIdx === 0}
                      onClick={() => setCurrentQIdx((i) => Math.max(0, i - 1))}
                      className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      {t.previousLesson}
                    </button>
                    {currentQIdx < qs.length - 1 ? (
                      <button
                        type="button"
                        onClick={() => setCurrentQIdx((i) => Math.min(qs.length - 1, i + 1))}
                        className="px-4 py-2 rounded-xl bg-[#0C1425] dark:bg-[#C9A646] text-white dark:text-[#0C1425] text-xs font-bold cursor-pointer"
                      >
                        {t.nextLesson}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmOpen(true)}
                        className="px-5 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] text-xs font-bold cursor-pointer"
                      >
                        {t.submitExam}
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <div className="text-sm text-slate-500">{t.empty}</div>
              )}
            </div>
          </div>
        )}

        {/* Submit Confirmation Dialog */}
        {confirmOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="max-w-md w-full rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
              <div className="flex items-center gap-2.5 text-amber-600 dark:text-amber-400">
                <AlertTriangle className="w-5 h-5" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">{t.submitExam}?</h3>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Answered {Object.keys(answers).length} of {qs.length} questions. One-attempt rules apply once submitted.
              </p>
              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
                >
                  {t.cancel}
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleSubmit(false)}
                  className="px-4 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] text-xs font-bold cursor-pointer"
                >
                  {t.submit}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  const renderGroup = (heading: string, list: Assessment[]) => (
    <div className="space-y-3">
      <h3 className="text-base font-bold text-slate-900 dark:text-white">{heading}</h3>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {list.map((a) => {
          const course = courses.find((c) => c.id === a.courseId);
          const attempts = myGrades.filter((g) => g.assessmentId === a.id);
          const maxAttempts = a.maxAttempts ?? 1;
          const lockedByAttempts = attempts.length >= maxAttempts;
          const notYetOpen = a.availableFrom && new Date(a.availableFrom).getTime() > now;
          const closed = a.availableUntil && new Date(a.availableUntil).getTime() < now;
          const blocked = lockedByAttempts || Boolean(notYetOpen) || Boolean(closed);

          return (
            <div
              key={a.id}
              className="p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between gap-4"
            >
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-[#9C761B] dark:text-[#C9A646]">
                  {course ? pickLang(lang, course.titleAm, course.title, course.titleOm) : ''} ·{' '}
                  {a.timeLimitMinutes} {t.minutes} · {a.questions?.length || 0} Q
                </div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  {pickLang(lang, a.titleAm, a.title, a.titleOm)}
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Passing: {a.passingScore}% · Attempts: {attempts.length} / {maxAttempts}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => onPrepWithAi(a.courseId)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#C9A646] cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#C9A646]" />
                  <span>{t.aiPrepWithAi}</span>
                </button>

                <button
                  type="button"
                  disabled={blocked}
                  onClick={() => onSelectAssessment(a)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0C1425] dark:bg-[#C9A646] text-white dark:text-[#0C1425] text-xs font-bold disabled:opacity-45 cursor-pointer"
                >
                  {blocked ? <Lock className="w-3.5 h-3.5" /> : <Award className="w-3.5 h-3.5" />}
                  <span>
                    {lockedByAttempts
                      ? 'Completed'
                      : notYetOpen
                      ? 'Opens Later'
                      : closed
                      ? 'Closed'
                      : t.takeAssessment}
                  </span>
                </button>
              </div>
            </div>
          );
        })}
        {list.length === 0 && (
          <div className="col-span-full p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 text-xs text-slate-500">
            {t.empty}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-7">
      {renderGroup('Quizzes', quizzes)}
      {renderGroup('Final Exams', exams)}
    </div>
  );
};

interface StudentGradesViewProps {
  grades: ExamAttempt[];
  courses: Course[];
}

export const StudentGradesView: React.FC<StudentGradesViewProps> = ({ grades, courses }) => {
  const { lang, t } = useApp();
  const [reviewAttempt, setReviewAttempt] = useState<any | null>(null);
  const [reportCard, setReportCard] = useState<any | null>(null);

  const avgPercent =
    grades.length > 0
      ? Math.round(
          grades.reduce((acc, g) => acc + (g.maxScore > 0 ? (g.score / g.maxScore) * 100 : 0), 0) /
            grades.length
        )
      : 0;

  const openReview = (attempt: any) => {
    setReviewAttempt(attempt);
  };

  const loadReportCard = async () => {
    const res = await apiFetch('/api/v1/grades/report-card');
    const data = await res.json();
    if (data.success) setReportCard(data);
  };

  return (
    <div className="space-y-6">
      <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {t.myGrades}
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
            {avgPercent}% Average · {grades.length} Graded
          </div>
        </div>
        <button
          type="button"
          onClick={loadReportCard}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0C1425] dark:bg-[#C9A646] text-white dark:text-[#0C1425] text-xs font-bold cursor-pointer"
        >
          <Printer className="w-4 h-4" />
          <span>{t.printableReportCard}</span>
        </button>
      </div>

      {/* Visual Score Chart */}
      {grades.length > 0 && (
        <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Score Overview</h3>
          <div className="space-y-3">
            {grades.map((g) => {
              const pct = g.maxScore > 0 ? Math.round((g.score / g.maxScore) * 100) : 0;
              return (
                <div key={g.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                      {pickLang(
                        lang,
                        g.assessmentTitleAm || g.assessmentTitle || '',
                        g.assessmentTitle
                      )}
                    </span>
                    <span className="font-mono tabular-nums font-bold text-[#9C761B] dark:text-[#C9A646]">
                      {g.score}/{g.maxScore} ({pct}%)
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${g.passed ? 'bg-emerald-500' : 'bg-amber-500'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Detailed Results Table */}
      <div className="rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {grades.map((g: any) => {
            const course = courses.find((c) => c.id === g.courseId);
            return (
              <div
                key={g.id}
                className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {course ? pickLang(lang, course.titleAm, course.title, course.titleOm) : ''} ·{' '}
                    {new Date(g.submittedAt).toLocaleDateString()}
                  </div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    {pickLang(lang, g.assessmentTitleAm || g.assessmentTitle || '', g.assessmentTitle)}
                  </h4>
                  {g.teacherFeedback && (
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      {t.teacherNotes}: {g.teacherFeedback}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right">
                    <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                      {g.score} / {g.maxScore}
                    </div>
                    <div
                      className={`text-xs font-semibold ${
                        g.passed
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {g.passed ? t.passed : t.needsReview}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openReview(g)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:border-[#C9A646] cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>{t.answerReviewTitle}</span>
                  </button>
                </div>
              </div>
            );
          })}
          {grades.length === 0 && (
            <div className="p-10 text-center text-sm text-slate-500">{t.empty}</div>
          )}
        </div>
      </div>

      {/* Answer Review Modal */}
      {reviewAttempt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-w-lg w-full max-h-[85vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {t.answerReviewTitle}
              </h3>
              <button
                type="button"
                onClick={() => setReviewAttempt(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {!reviewAttempt.allowStudentReview ? (
              <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-700 text-xs text-amber-900 dark:text-amber-200">
                {t.reviewDisabledNotice}
              </div>
            ) : (
              <div className="space-y-3">
                {(reviewAttempt.reviewQuestions || []).map((q: any, i: number) => (
                  <div
                    key={q.id}
                    className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 space-y-1 text-xs"
                  >
                    <div className="font-bold text-slate-900 dark:text-white">
                      Q{i + 1}: {pickLang(lang, q.promptAm, q.prompt, q.promptOm)}
                    </div>
                    <div className="text-slate-600 dark:text-slate-300">
                      Your answer: <strong>{String(reviewAttempt.answers?.[q.id] ?? '—')}</strong>
                    </div>
                    {q.correctOptionIndex !== undefined && (
                      <div className="text-emerald-600 dark:text-emerald-400">
                        Correct option #{q.correctOptionIndex + 1}
                      </div>
                    )}
                    {q.correctAnswerText && (
                      <div className="text-emerald-600 dark:text-emerald-400">
                        Key: {q.correctAnswerText}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Printable Report Card Modal */}
      {reportCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-w-2xl w-full max-h-[90vh] overflow-y-auto rounded-2xl bg-white text-slate-900 border border-slate-300 p-8 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-[#9C761B]">
                  {t.parishName}
                </div>
                <h3 className="text-xl font-bold mt-1">Academic Transcript / Report Card</h3>
                <p className="text-xs text-slate-600 mt-1">
                  Student: <strong>{reportCard.student?.baptismalName || reportCard.student?.name}</strong> (
                  {reportCard.student?.studentCode || '—'})
                </p>
              </div>
              <div className="flex items-center gap-2 print:hidden">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1.5 rounded-lg bg-[#0C1425] text-white text-xs font-bold cursor-pointer"
                >
                  Print
                </button>
                <button
                  type="button"
                  onClick={() => setReportCard(null)}
                  className="p-1.5 rounded-lg border border-slate-200 text-slate-500"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2">Course</th>
                  <th className="py-2">Progress</th>
                  <th className="py-2">Average Grade</th>
                  <th className="py-2">Attendance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(reportCard.rows || []).map((r: any) => (
                  <tr key={r.courseId}>
                    <td className="py-2.5 font-semibold">{pickLang(lang, r.courseTitleAm, r.courseTitle)}</td>
                    <td className="py-2.5 tabular-nums">{r.progressPercent}%</td>
                    <td className="py-2.5 tabular-nums">{r.averageGradePercent ?? '—'}%</td>
                    <td className="py-2.5 tabular-nums">{r.attendancePercent}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
