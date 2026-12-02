import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext.tsx';
import {
  Announcement,
  Assessment,
  Course,
  CourseModule,
  Enrollment,
  ExamAttempt,
  Lesson,
  Mezmur,
  MezmurCategory,
  MezmurSubmission,
  Playlist,
  RehearsalSchedule,
  SchoolEvent,
} from '../types.ts';
import { apiFetch } from '../utils/authFetch.ts';
import { pickLang } from '../i18n/translations.ts';
import { PortalShell, PortalNavItem } from './PortalShell.tsx';
import { GlobalSearchModal } from './student/GlobalSearchModal.tsx';
import { StudentDashboardView } from './student/StudentDashboardView.tsx';
import { StudentLessonViewer, StudentResourcesView } from './student/StudentLessonViewer.tsx';
import { StudentExamRunner, StudentGradesView } from './student/StudentExamRunner.tsx';
import { StudentMezmurView } from './student/StudentMezmurView.tsx';
import {
  StudentAttendanceView,
  StudentCalendarView,
  StudentNotificationsView,
  StudentProfileView,
  StudentSettingsView,
} from './student/StudentCalendarAndCommunity.tsx';
import { StudentAchievementsSection } from './StudentAchievementsSection.tsx';
import { StudentAiAssistant } from './StudentAiAssistant.tsx';
import {
  Award,
  Bell,
  Bookmark,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  FolderOpen,
  GraduationCap,
  LayoutDashboard,
  Music,
  Settings,
  Sparkles,
  User as UserIcon,
} from 'lucide-react';

export const StudentPortal: React.FC = () => {
  const {
    lang,
    t,
    showToast,
    refreshTimestamp,
    triggerRefresh,
    unreadNotificationsCount,
    currentMezmur,
    selectedCourseId,
    setSelectedCourseId,
    selectedLessonId,
    setSelectedLessonId,
    portalPage,
    setPortalPage,
  } = useApp();

  const [courses, setCourses] = useState<Course[]>([]);
  const [modules, setModules] = useState<CourseModule[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [courseLessons, setCourseLessons] = useState<Lesson[]>([]);
  const [libraryLessons, setLibraryLessons] = useState<Lesson[]>([]);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [myGrades, setMyGrades] = useState<ExamAttempt[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<
    { date: string; courseTitle: string; status: string; note?: string }[]
  >([]);
  const [mezmurs, setMezmurs] = useState<Mezmur[]>([]);
  const [mezmurCategories, setMezmurCategories] = useState<MezmurCategory[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [rehearsals, setRehearsals] = useState<RehearsalSchedule[]>([]);
  const [submissions, setSubmissions] = useState<MezmurSubmission[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [events, setEvents] = useState<SchoolEvent[]>([]);
  const [streakCount, setStreakCount] = useState(0);

  const [activeAssessment, setActiveAssessment] = useState<Assessment | null>(null);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [aiPresetMode, setAiPresetMode] = useState<'LESSON_QA' | 'BIBLE_SIMPLE' | 'QUIZ_PREP'>('LESSON_QA');
  const [searchOpen, setSearchOpen] = useState(false);

  const validPages = new Set([
    'dashboard',
    'courses',
    'viewer',
    'resources',
    'quizzes',
    'grades',
    'progress',
    'attendance',
    'mezmurs',
    'saved',
    'notifications',
    'profile',
    'settings',
    'calendar',
    'assistant',
  ]);
  const activePage = validPages.has(portalPage) ? portalPage : 'dashboard';

  useEffect(() => {
    if (!aiDrawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAiDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [aiDrawerOpen]);

  useEffect(() => {
    apiFetch('/api/v1/courses')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) {
          setCourses(d.courses);
          if (!selectedCourseId && d.courses.length > 0) setSelectedCourseId(d.courses[0].id);
        }
      });
    apiFetch('/api/v1/enrollments/my')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setEnrollments(d.enrollments);
      });
    apiFetch('/api/v1/lessons/library')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setLibraryLessons(d.lessons);
      });
    apiFetch('/api/v1/grades/my')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setMyGrades(d.grades);
      });
    apiFetch('/api/v1/attendance/my')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setAttendanceRecords(d.records);
      });
    apiFetch('/api/v1/mezmurs')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setMezmurs(d.mezmurs);
      });
    apiFetch('/api/v1/mezmur-categories')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setMezmurCategories(d.categories);
      });
    apiFetch('/api/v1/playlists')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setPlaylists(d.playlists);
      });
    apiFetch('/api/v1/rehearsals')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setRehearsals(d.rehearsals);
      });
    apiFetch('/api/v1/mezmur-submissions')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setSubmissions(d.submissions);
      });
    apiFetch('/api/v1/announcements')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setAnnouncements(d.announcements);
      });
    apiFetch('/api/v1/events')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setEvents(d.events);
      });
    apiFetch('/api/v1/achievements/my')
      .then((r) => r.json())
      .then((d) => {
        if (d.success && d.streak) setStreakCount(d.streak.currentStreak || 0);
      });
  }, [refreshTimestamp]);

  useEffect(() => {
    if (!selectedCourseId) return;
    apiFetch(`/api/v1/courses/${selectedCourseId}/modules`)
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setModules(d.modules);
      });
    apiFetch(`/api/v1/courses/${selectedCourseId}/lessons`)
      .then((r) => r.json())
      .then((d) => {
        if (d.success) {
          setCourseLessons(d.lessons);
          if (
            d.lessons.length > 0 &&
            (!selectedLessonId || !d.lessons.some((l: Lesson) => l.id === selectedLessonId))
          ) {
            setSelectedLessonId(d.lessons[0].id);
          }
        }
      });
    apiFetch(`/api/v1/assessments/course/${selectedCourseId}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setAssessments(d.assessments);
      });
  }, [selectedCourseId, refreshTimestamp]);

  const activeCourse = courses.find((c) => c.id === selectedCourseId) || courses[0];
  const activeLesson = courseLessons.find((l) => l.id === selectedLessonId) || courseLessons[0];
  const currentEnrollment = enrollments.find((e) => e.courseId === activeCourse?.id);

  const handleEnroll = async (courseId: string) => {
    const res = await apiFetch('/api/v1/enrollments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ courseId }),
    });
    const data = await res.json();
    if (data.success) {
      showToast(
        data.enrollment?.status === 'WAITLISTED'
          ? 'Added to course waitlist'
          : data.enrollment?.status === 'PENDING_JOIN'
          ? 'Join request submitted for approval'
          : 'Enrolled successfully!',
        'success'
      );
      setSelectedCourseId(courseId);
      triggerRefresh();
    } else {
      showToast(data.message || 'Enrollment failed', 'error');
    }
  };

  const handleMarkLessonComplete = async () => {
    if (!activeCourse || !activeLesson) return;
    const res = await apiFetch(`/api/v1/enrollments/${activeCourse.id}/complete-lesson`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lessonId: activeLesson.id }),
    });
    const data = await res.json();
    if (data.success) {
      showToast(t.lessonCompleted, 'success');
      triggerRefresh();
    }
  };

  const navItems: PortalNavItem[] = [
    { id: 'dashboard', label: t.dashboardNav, icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'courses', label: t.myCourses, icon: <BookOpen className="w-4 h-4" /> },
    { id: 'viewer', label: t.lessonViewer, icon: <GraduationCap className="w-4 h-4" /> },
    { id: 'resources', label: t.lessonsResourcesNav, icon: <FolderOpen className="w-4 h-4" /> },
    { id: 'quizzes', label: t.quizzesExamsNav, icon: <ClipboardCheck className="w-4 h-4" /> },
    { id: 'grades', label: t.resultsGradesNav, icon: <FileText className="w-4 h-4" /> },
    { id: 'progress', label: t.progressNav, icon: <Award className="w-4 h-4" /> },
    { id: 'attendance', label: t.attendanceNav, icon: <CheckCircle2 className="w-4 h-4" /> },
    { id: 'mezmurs', label: t.mezmurLibrary, icon: <Music className="w-4 h-4" /> },
    { id: 'saved', label: t.savedMezmurs, icon: <Bookmark className="w-4 h-4" /> },
    { id: 'calendar', label: t.calendarNav, icon: <Calendar className="w-4 h-4" /> },
    { id: 'assistant', label: t.aiAssistantTab, icon: <Sparkles className="w-4 h-4" /> },
    {
      id: 'notifications',
      label: t.notificationsTitle,
      icon: <Bell className="w-4 h-4" />,
      badge: unreadNotificationsCount,
    },
    { id: 'profile', label: t.myProfile, icon: <UserIcon className="w-4 h-4" /> },
    { id: 'settings', label: t.settingsNav, icon: <Settings className="w-4 h-4" /> },
  ];

  const fabBottomClass = currentMezmur ? 'bottom-24' : 'bottom-6';

  return (
    <PortalShell
      portalTitle={t.studentDashboard}
      navItems={navItems}
      activePage={activePage}
      onSelectPage={(p) => {
        setActiveAssessment(null);
        setPortalPage(p);
      }}
      onOpenSearch={() => setSearchOpen(true)}
      onOpenNotifications={() => setPortalPage('notifications')}
      mobileBottomIds={['dashboard', 'courses', 'mezmurs', 'assistant']}
    >
      {activePage === 'dashboard' && (
        <StudentDashboardView
          courses={courses}
          enrollments={enrollments}
          allLessons={libraryLessons}
          assessments={assessments}
          grades={myGrades}
          attendanceRecords={attendanceRecords}
          mezmurs={mezmurs}
          announcements={announcements}
          events={events}
          rehearsals={rehearsals}
          streakCount={streakCount}
          onResumeLesson={(courseId, lessonId) => {
            setSelectedCourseId(courseId);
            if (lessonId) setSelectedLessonId(lessonId);
            setPortalPage('viewer');
          }}
          onStartQuiz={(a) => {
            setActiveAssessment(a);
            setPortalPage('quizzes');
          }}
          onNavigate={(p) => setPortalPage(p)}
          onOpenAi={() => {
            setAiPresetMode('LESSON_QA');
            setAiDrawerOpen(true);
          }}
        />
      )}

      {activePage === 'courses' && (
        <div className="space-y-6">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">{t.browseCourses}</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {courses.map((course) => {
              const enr = enrollments.find((e) => e.courseId === course.id);
              return (
                <div
                  key={course.id}
                  className="rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden flex flex-col"
                >
                  <img
                    src={course.coverImage}
                    alt={course.title}
                    className="w-full h-40 object-cover"
                    referrerPolicy="no-referrer"
                  />
                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold text-[#9C761B] dark:text-[#C9A646]">
                        {course.category} · {course.durationWeeks} {t.weeks}
                      </div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        {pickLang(lang, course.titleAm, course.title, course.titleOm)}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                        {pickLang(lang, course.descriptionAm, course.description, course.descriptionOm)}
                      </p>
                    </div>

                    {enr ? (
                      <div className="space-y-2.5">
                        <div className="flex justify-between text-xs tabular-nums">
                          <span className="text-slate-500">{enr.status}</span>
                          <span className="font-bold text-[#9C761B] dark:text-[#C9A646]">
                            {enr.progressPercent}%
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#C9A646]"
                            style={{ width: `${enr.progressPercent}%` }}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCourseId(course.id);
                            setPortalPage('viewer');
                          }}
                          className="w-full py-2.5 rounded-xl bg-[#0C1425] dark:bg-[#C9A646] text-white dark:text-[#0C1425] text-xs font-bold cursor-pointer"
                        >
                          {t.continueLearning}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleEnroll(course.id)}
                        className="w-full py-2.5 rounded-xl bg-[#C9A646] text-[#0C1425] text-xs font-bold hover:bg-[#d8b658] cursor-pointer"
                      >
                        {course.enrollmentMode === 'APPROVAL_REQUIRED'
                          ? t.requestToJoin
                          : t.enrollNow}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {activePage === 'viewer' && activeCourse && (
        <StudentLessonViewer
          course={activeCourse}
          modules={modules}
          lessons={courseLessons}
          activeLesson={activeLesson}
          enrollment={currentEnrollment}
          onSelectLesson={(id) => setSelectedLessonId(id)}
          onMarkComplete={handleMarkLessonComplete}
          onAskAi={(cId, lId) => {
            setSelectedCourseId(cId);
            setSelectedLessonId(lId);
            setAiPresetMode('LESSON_QA');
            setAiDrawerOpen(true);
          }}
        />
      )}

      {activePage === 'resources' && (
        <StudentResourcesView
          courses={courses}
          lessons={libraryLessons}
          enrollments={enrollments}
          onOpenLesson={(cId, lId) => {
            setSelectedCourseId(cId);
            setSelectedLessonId(lId);
            setPortalPage('viewer');
          }}
        />
      )}

      {activePage === 'quizzes' && (
        <StudentExamRunner
          assessments={assessments}
          courses={courses}
          myGrades={myGrades}
          activeAssessment={activeAssessment}
          onSelectAssessment={(a) => setActiveAssessment(a)}
          onPrepWithAi={(cId) => {
            setSelectedCourseId(cId);
            setAiPresetMode('QUIZ_PREP');
            setAiDrawerOpen(true);
          }}
          onSubmitted={triggerRefresh}
        />
      )}

      {activePage === 'grades' && <StudentGradesView grades={myGrades} courses={courses} />}

      {activePage === 'progress' && (
        <div className="space-y-6">
          <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {t.learningProgress}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {enrollments.map((enr) => {
                const c = courses.find((x) => x.id === enr.courseId);
                if (!c) return null;
                return (
                  <div
                    key={enr.id}
                    className="p-4 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 space-y-2"
                  >
                    <div className="flex justify-between text-xs font-bold">
                      <span>{pickLang(lang, c.titleAm, c.title, c.titleOm)}</span>
                      <span className="font-mono text-[#9C761B] dark:text-[#C9A646]">
                        {enr.progressPercent}%
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#C9A646]"
                        style={{ width: `${enr.progressPercent}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <StudentAchievementsSection />
        </div>
      )}

      {activePage === 'attendance' && (
        <StudentAttendanceView
          records={attendanceRecords}
          courses={courses}
          onRefresh={triggerRefresh}
        />
      )}

      {(activePage === 'mezmurs' || activePage === 'saved') && (
        <StudentMezmurView
          mode={activePage === 'saved' ? 'saved' : 'library'}
          mezmurs={mezmurs}
          categories={mezmurCategories}
          playlists={playlists}
          rehearsals={rehearsals}
          submissions={submissions}
          onRefresh={triggerRefresh}
        />
      )}

      {activePage === 'calendar' && <StudentCalendarView events={events} rehearsals={rehearsals} />}
      {activePage === 'notifications' && <StudentNotificationsView />}
      {activePage === 'profile' && <StudentProfileView />}
      {activePage === 'settings' && <StudentSettingsView />}

      {activePage === 'assistant' && (
        <StudentAiAssistant
          courses={courses}
          activeCourseLessons={courseLessons}
          initialCourseId={selectedCourseId || ''}
          initialLessonId={selectedLessonId || ''}
          initialMode={aiPresetMode}
          onOpenLesson={(cId, lId) => {
            setSelectedCourseId(cId);
            setSelectedLessonId(lId);
            setPortalPage('viewer');
          }}
        />
      )}

      {/* Floating Persistent AI Study Assistant Button */}
      <button
        type="button"
        onClick={() => setAiDrawerOpen(true)}
        aria-label={t.aiAssistantTab}
        className={`fixed right-5 ${fabBottomClass} z-40 inline-flex items-center gap-2 px-4 py-3 rounded-full bg-[#C9A646] hover:bg-[#d8b658] text-[#0C1425] font-bold text-xs shadow-xl border border-amber-200/50 transition-all cursor-pointer`}
      >
        <Sparkles className="w-4 h-4" />
        <span className="hidden sm:inline">{t.aiAssistantTab}</span>
      </button>

      {/* Slide-over AI Drawer */}
      {aiDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs">
          <div className="w-full max-w-xl h-full bg-[#090F1C] border-l border-slate-800 shadow-2xl">
            <StudentAiAssistant
              courses={courses}
              activeCourseLessons={courseLessons}
              initialCourseId={selectedCourseId || ''}
              initialLessonId={selectedLessonId || ''}
              initialMode={aiPresetMode}
              variant="drawer"
              onClose={() => setAiDrawerOpen(false)}
              onOpenLesson={(cId, lId) => {
                setAiDrawerOpen(false);
                setSelectedCourseId(cId);
                setSelectedLessonId(lId);
                setPortalPage('viewer');
              }}
            />
          </div>
        </div>
      )}

      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNavigateCourse={(cId, lId) => {
          setSelectedCourseId(cId);
          if (lId) setSelectedLessonId(lId);
          setPortalPage('viewer');
        }}
        onNavigateMezmur={() => setPortalPage('mezmurs')}
        onNavigateCalendar={() => setPortalPage('calendar')}
      />
    </PortalShell>
  );
};
