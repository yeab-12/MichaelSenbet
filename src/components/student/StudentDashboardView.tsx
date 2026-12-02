import React from 'react';
import {
  Announcement,
  Assessment,
  Course,
  Enrollment,
  ExamAttempt,
  Lesson,
  Mezmur,
  RehearsalSchedule,
  SchoolEvent,
} from '../../types.ts';
import { useApp } from '../../context/AppContext.tsx';
import { pickLang } from '../../i18n/translations.ts';
import { formatDualDate } from '../../utils/ethiopianCalendar.ts';
import { computeMezmurProgress } from '../../utils/mezmurVerses.ts';
import {
  ArrowRight,
  Award,
  Bell,
  BookOpen,
  Calendar,
  CheckCircle2,
  Flame,
  Music,
  Play,
  Sparkles,
  TrendingUp,
} from 'lucide-react';

interface StudentDashboardViewProps {
  courses: Course[];
  enrollments: Enrollment[];
  allLessons: Lesson[];
  assessments: Assessment[];
  grades: ExamAttempt[];
  attendanceRecords: { date: string; courseTitle: string; status: string }[];
  mezmurs: Mezmur[];
  announcements: Announcement[];
  events: SchoolEvent[];
  rehearsals: RehearsalSchedule[];
  streakCount: number;
  onResumeLesson: (courseId: string, lessonId?: string) => void;
  onStartQuiz: (assessment: Assessment) => void;
  onNavigate: (page: string) => void;
  onOpenAi: () => void;
}

export const StudentDashboardView: React.FC<StudentDashboardViewProps> = ({
  courses,
  enrollments,
  allLessons,
  assessments,
  grades,
  attendanceRecords,
  mezmurs,
  announcements,
  events,
  rehearsals,
  streakCount,
  onResumeLesson,
  onStartQuiz,
  onNavigate,
  onOpenAi,
}) => {
  const { lang, t, dailyVerse, currentUser, mezmurMemorizations, playMezmur } = useApp();
  const dualToday = formatDualDate(new Date(), lang);

  // Compute real KPIs
  const inProgressCount = enrollments.filter((e) => e.status === 'ENROLLED').length;
  const completedCoursesCount = enrollments.filter((e) => e.status === 'COMPLETED' || e.progressPercent >= 100).length;

  const avgGrade =
    grades.length > 0
      ? Math.round(
          grades.reduce((acc, g) => acc + (g.maxScore > 0 ? (g.score / g.maxScore) * 100 : 0), 0) /
            grades.length
        )
      : 0;

  const attendedCount = attendanceRecords.filter(
    (r) => r.status === 'PRESENT' || r.status === 'LATE'
  ).length;
  const attendanceRate =
    attendanceRecords.length > 0 ? Math.round((attendedCount / attendanceRecords.length) * 100) : 100;

  // Continue Learning target: next incomplete lesson in first enrolled course
  const activeEnrollment =
    enrollments.find((e) => e.status === 'ENROLLED' && e.progressPercent < 100) || enrollments[0];
  const heroCourse = activeEnrollment
    ? courses.find((c) => c.id === activeEnrollment.courseId) || courses[0]
    : courses[0];
  const heroCourseLessons = heroCourse
    ? allLessons
        .filter((l) => l.courseId === heroCourse.id)
        .sort((a, b) => a.orderIndex - b.orderIndex)
    : [];
  const nextIncompleteLesson =
    heroCourseLessons.find((l) => !activeEnrollment?.completedLessonIds.includes(l.id)) ||
    heroCourseLessons[0];

  // Memorization summary
  let memorizedSongs = 0;
  let totalProgressPct = 0;
  mezmurs.forEach((m) => {
    const rec = mezmurMemorizations[m.id];
    const prog = computeMezmurProgress(
      m.lyricsGeEz,
      rec?.memorizedVerseIndices || [],
      rec?.songMemorized || false
    );
    if (prog.isFullyMemorized) memorizedSongs += 1;
    totalProgressPct += prog.percent;
  });
  const avgMezmurPct = mezmurs.length > 0 ? Math.round(totalProgressPct / mezmurs.length) : 0;

  return (
    <div className="space-y-6">
      {/* Header Date & Greeting */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-[#9C761B] dark:text-[#C9A646]">
            {dualToday.ethiopian} · {dualToday.gregorian}
          </p>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white mt-0.5">
            {pickLang(
              lang,
              `ሰላም፣ ${currentUser?.baptismalName || currentUser?.name || ''}`,
              `Welcome back, ${currentUser?.baptismalName || currentUser?.name || ''}`,
              `Baga nagaan dhuftan, ${currentUser?.baptismalName || currentUser?.name || ''}`
            )}
          </h2>
        </div>

        <button
          type="button"
          onClick={onOpenAi}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0C1425] dark:bg-[#C9A646] text-white dark:text-[#0C1425] text-xs font-bold hover:opacity-90 transition cursor-pointer self-start sm:self-auto"
        >
          <Sparkles className="w-4 h-4 text-[#C9A646] dark:text-[#0C1425]" />
          <span>{t.aiAssistantTab}</span>
        </button>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{t.myCourses}</span>
            <BookOpen className="w-4 h-4 text-[#C9A646]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {inProgressCount}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {completedCoursesCount} {t.completedCoursesCount}
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{t.myGrades}</span>
            <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {grades.length > 0 ? `${avgGrade}%` : '—'}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {grades.length} {t.assessmentsTitle}
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{t.attendanceNav}</span>
            <Calendar className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {attendanceRate}%
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {attendedCount} / {attendanceRecords.length || 0} {t.activeSessions}
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{t.learningStreakLabel}</span>
            <Flame className="w-4 h-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {streakCount} {t.daysUnit}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            <button
              type="button"
              onClick={() => onNavigate('progress')}
              className="text-[#9C761B] dark:text-[#C9A646] font-semibold hover:underline cursor-pointer"
            >
              {t.achievementsTab} →
            </button>
          </div>
        </div>
      </div>

      {/* Continue Learning Hero + Admin-Managed Daily Verse */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {heroCourse && (
          <div className="lg:col-span-7 p-6 rounded-2xl bg-[#0C1425] text-white border border-slate-800 shadow-sm flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#C9A646]">
                {t.continueLearning}
              </div>
              <h3 className="text-lg sm:text-xl font-bold">
                {pickLang(lang, heroCourse.titleAm, heroCourse.title, heroCourse.titleOm)}
              </h3>
              {nextIncompleteLesson && (
                <p className="text-xs sm:text-sm text-slate-300">
                  {t.lessonViewer}:{' '}
                  <strong className="text-white">
                    {pickLang(
                      lang,
                      nextIncompleteLesson.titleAm,
                      nextIncompleteLesson.title,
                      nextIncompleteLesson.titleOm
                    )}
                  </strong>
                </p>
              )}
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">{t.learningProgress}</span>
                <span className="font-mono font-bold text-[#C9A646] tabular-nums">
                  {activeEnrollment?.progressPercent || 0}%
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#C9A646] transition-all"
                  style={{ width: `${activeEnrollment?.progressPercent || 0}%` }}
                />
              </div>
              <div className="pt-1 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => onResumeLesson(heroCourse.id, nextIncompleteLesson?.id)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#C9A646] text-[#0C1425] text-xs font-bold hover:bg-[#d8b658] transition cursor-pointer"
                >
                  <span>{t.continueLearning}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('quizzes')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#16233F] text-slate-200 border border-slate-700 text-xs font-semibold hover:border-[#C9A646] transition cursor-pointer"
                >
                  <Award className="w-4 h-4 text-[#C9A646]" />
                  <span>{t.quizzesExamsNav}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Daily Verse */}
        <div className="lg:col-span-5 p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#9C761B] dark:text-[#C9A646]">
              {t.dailyVerseHeading}
            </div>
            {dailyVerse ? (
              <>
                <blockquote className="text-sm sm:text-base font-medium text-slate-900 dark:text-slate-100 leading-relaxed">
                  “{pickLang(lang, dailyVerse.textAm, dailyVerse.textEn, dailyVerse.textOm)}”
                </blockquote>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  — {pickLang(lang, dailyVerse.referenceAm, dailyVerse.reference, dailyVerse.referenceOm)}
                </p>
                {(dailyVerse.reflectionAm || dailyVerse.reflectionEn) && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 pt-2 border-t border-slate-100 dark:border-slate-800 leading-relaxed">
                    {pickLang(
                      lang,
                      dailyVerse.reflectionAm || '',
                      dailyVerse.reflectionEn,
                      dailyVerse.reflectionOm
                    )}
                  </p>
                )}
              </>
            ) : (
              <p className="text-xs text-slate-500">{t.heroVerse}</p>
            )}
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            <span className="text-slate-500 dark:text-slate-400">{t.memorizationSummaryHeading}</span>
            <button
              type="button"
              onClick={() => onNavigate('mezmurs')}
              className="font-bold text-[#9C761B] dark:text-[#C9A646] tabular-nums hover:underline cursor-pointer"
            >
              {memorizedSongs}/{mezmurs.length} ({avgMezmurPct}%) →
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Split: My Courses + Upcoming + Announcements */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* My Courses & Recent Lessons */}
        <div className="lg:col-span-7 space-y-5">
          <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">{t.myCourses}</h3>
              <button
                type="button"
                onClick={() => onNavigate('courses')}
                className="text-xs font-semibold text-[#9C761B] dark:text-[#C9A646] hover:underline cursor-pointer"
              >
                {t.browseCourses} →
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {courses.slice(0, 4).map((course) => {
                const enr = enrollments.find((e) => e.courseId === course.id);
                return (
                  <button
                    key={course.id}
                    type="button"
                    onClick={() => onResumeLesson(course.id)}
                    className="p-4 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 hover:border-[#C9A646] text-left transition space-y-2.5 cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-white line-clamp-2">
                        {pickLang(lang, course.titleAm, course.title, course.titleOm)}
                      </span>
                      {enr && enr.progressPercent >= 100 && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {course.teacherName} · {course.lessonsCount} {t.lessonsTab}
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#C9A646]"
                        style={{ width: `${enr?.progressPercent || 0}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Recent Lessons & Memorization Quick Play */}
          <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {t.recentLessonsHeading}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('resources')}
                className="text-xs font-semibold text-[#9C761B] dark:text-[#C9A646] hover:underline cursor-pointer"
              >
                {t.lessonsResourcesNav} →
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {allLessons.slice(0, 4).map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => onResumeLesson(l.courseId, l.id)}
                  className="w-full py-3 flex items-center justify-between gap-3 text-left hover:opacity-80 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      {pickLang(lang, l.titleAm, l.title, l.titleOm)}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {pickLang(lang, l.moduleTitleAm, l.moduleTitle, l.moduleTitleOm)} ·{' '}
                      {l.durationMinutes} {t.minutes}
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Upcoming Schedule & Announcements */}
        <div className="lg:col-span-5 space-y-5">
          <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {t.upcomingSection}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('calendar')}
                className="text-xs font-semibold text-[#9C761B] dark:text-[#C9A646] hover:underline cursor-pointer"
              >
                {t.calendarNav} →
              </button>
            </div>

            <div className="space-y-2.5">
              {assessments.slice(0, 2).map((a) => (
                <div
                  key={a.id}
                  className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {pickLang(lang, a.titleAm, a.title, a.titleOm)}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {a.type} · {a.timeLimitMinutes} {t.minutes}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onStartQuiz(a)}
                    className="px-3 py-1.5 rounded-lg bg-[#C9A646] text-[#0C1425] text-[11px] font-bold shrink-0 cursor-pointer"
                  >
                    {t.takeAssessment}
                  </button>
                </div>
              ))}

              {rehearsals.slice(0, 2).map((r) => (
                <div
                  key={r.id}
                  className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {pickLang(lang, r.titleAm, r.title, r.titleOm)}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {r.dayOfWeek} · {r.startTime}–{r.endTime} · {r.location}
                    </div>
                  </div>
                  <Music className="w-4 h-4 text-[#C9A646] shrink-0" />
                </div>
              ))}

              {events.slice(0, 2).map((ev) => (
                <div
                  key={ev.id}
                  className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {pickLang(lang, ev.titleAm, ev.title, ev.titleOm)}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {ev.eventDate} · {ev.startTime} · {ev.location}
                    </div>
                  </div>
                  <Calendar className="w-4 h-4 text-sky-500 shrink-0" />
                </div>
              ))}
            </div>
          </div>

          <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#C9A646]" />
                <span>{t.navAnnouncements}</span>
              </h3>
              {mezmurs[0] && (
                <button
                  type="button"
                  onClick={() => playMezmur(mezmurs[0])}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#9C761B] dark:text-[#C9A646] hover:underline cursor-pointer"
                >
                  <Play className="w-3 h-3" />
                  <span>{pickLang(lang, mezmurs[0].titleAm, mezmurs[0].title, mezmurs[0].titleOm)}</span>
                </button>
              )}
            </div>
            <div className="space-y-2.5">
              {announcements.slice(0, 3).map((a) => (
                <div
                  key={a.id}
                  className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 space-y-1"
                >
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    {pickLang(lang, a.titleAm, a.title, a.titleOm)}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                    {pickLang(lang, a.bodyAm, a.body, a.bodyOm)}
                  </p>
                  <div className="text-[11px] text-slate-400">
                    {a.date} · {a.author}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
