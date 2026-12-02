import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext.tsx';
import {
  Announcement,
  Assessment,
  AttendanceExcuseRequest,
  AttendanceRecord,
  AttendanceSession,
  Course,
  CourseModule,
  ExamAttempt,
  Lesson,
  User,
} from '../types.ts';
import { pickLang } from '../i18n/translations.ts';
import { apiFetch } from '../utils/authFetch.ts';
import { formatDualDateText } from '../utils/ethiopianCalendar.ts';
import { PortalNavItem, PortalShell } from './PortalShell.tsx';
import { GlobalSearchModal } from './student/GlobalSearchModal.tsx';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  Edit2,
  FileText,
  LayoutDashboard,
  Megaphone,
  Plus,
  Save,
  Search,
  Send,
  ShieldCheck,
  Table2,
  Trash2,
  Users,
  X,
  XCircle,
} from 'lucide-react';

export const TeacherPortal: React.FC = () => {
  const {
    currentUser,
    lang,
    t,
    showToast,
    refreshTimestamp,
    triggerRefresh,
    portalPage,
    setPortalPage,
  } = useApp();

  const [courses, setCourses] = useState<Course[]>([]);
  const [rosterStudents, setRosterStudents] = useState<User[]>([]);
  const [sessions, setSessions] = useState<AttendanceSession[]>([]);
  const [excuses, setExcuses] = useState<AttendanceExcuseRequest[]>([]);
  const [examAttempts, setExamAttempts] = useState<ExamAttempt[]>([]);
  const [courseAssessments, setCourseAssessments] = useState<Assessment[]>([]);
  const [courseModules, setCourseModules] = useState<CourseModule[]>([]);
  const [courseLessons, setCourseLessons] = useState<Lesson[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);

  // Active course context
  const [selectedCourseId, setSelectedCourseId] = useState<string>('course-1');

  // Search modal
  const [searchOpen, setSearchOpen] = useState(false);

  // Attendance Form
  const [sessionDate, setSessionDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [cohortName, setCohortName] = useState<string>('ክፍል ፲ (Grade 10)');
  const [studentRecords, setStudentRecords] = useState<AttendanceRecord[]>([]);

  // Edit / Delete Attendance Session
  const [editingSession, setEditingSession] = useState<AttendanceSession | null>(null);
  const [editSessionDate, setEditSessionDate] = useState('');
  const [editSessionCohort, setEditSessionCohort] = useState('');
  const [editSessionRecords, setEditSessionRecords] = useState<AttendanceRecord[]>([]);
  const [sessionToDelete, setSessionToDelete] = useState<AttendanceSession | null>(null);

  // Excuse Review
  const [excuseNotes, setExcuseNotes] = useState<Record<string, string>>({});

  // Grading controlled state
  const [gradeFilter, setGradeFilter] = useState<'ALL' | 'NEEDS_GRADING' | 'RELEASED'>('NEEDS_GRADING');
  const [gradeEdits, setGradeEdits] = useState<
    Record<string, { score: string; feedback: string; releaseNow: boolean }>
  >({});

  // Roster Search & Cohort Filter
  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterCohortFilter, setRosterCohortFilter] = useState('ALL');

  // Lesson Authoring state
  const [showLessonModal, setShowLessonModal] = useState(false);
  const [editingLesson, setEditingLesson] = useState<Lesson | null>(null);
  const [lesModuleId, setLesModuleId] = useState('');
  const [lesTitleAm, setLesTitleAm] = useState('');
  const [lesTitleEn, setLesTitleEn] = useState('');
  const [lesTitleOm, setLesTitleOm] = useState('');
  const [lesType, setLesType] = useState<'TEXT' | 'VIDEO' | 'DOCUMENT'>('TEXT');
  const [lesVideoUrl, setLesVideoUrl] = useState('');
  const [lesDocUrl, setLesDocUrl] = useState('');
  const [lesDocName, setLesDocName] = useState('');
  const [lesBody, setLesBody] = useState('');
  const [lesDuration, setLesDuration] = useState(25);
  const [uploadingFile, setUploadingFile] = useState(false);

  // Class Announcement Form
  const [annTitleAm, setAnnTitleAm] = useState('');
  const [annTitleEn, setAnnTitleEn] = useState('');
  const [annBodyAm, setAnnBodyAm] = useState('');
  const [annBodyEn, setAnnBodyEn] = useState('');
  const [annCategory, setAnnCategory] = useState<'GENERAL' | 'EXAM' | 'EVENT' | 'FEAST'>('GENERAL');

  const validPages = new Set([
    'dashboard',
    'roster',
    'attendance',
    'grading',
    'gradebook',
    'lessons',
  ]);
  const activePage = validPages.has(portalPage) ? portalPage : 'dashboard';

  useEffect(() => {
    apiFetch('/api/v1/courses')
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.courses)) {
          setCourses(data.courses);
          if (data.courses.length > 0 && !data.courses.some((c: Course) => c.id === selectedCourseId)) {
            setSelectedCourseId(data.courses[0].id);
          }
        }
      })
      .catch(() => {});

    apiFetch('/api/v1/students')
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.students)) {
          setRosterStudents(data.students);
          setStudentRecords((prev) => {
            const existingMap = new Map<string, AttendanceRecord>(
              prev.map((r) => [r.studentId, r])
            );
            return data.students.map((stu: User) => {
              const prevRec = existingMap.get(stu.id);
              return (
                prevRec || {
                  studentId: stu.id,
                  studentName: stu.name,
                  baptismalName: stu.baptismalName || '-',
                  status: 'PRESENT',
                  note: '',
                }
              );
            });
          });
        }
      })
      .catch(() => {});

    apiFetch('/api/v1/attendance/sessions')
      .then((res) => res.json())
      .then((data) => {
        if (data.success) setSessions(data.sessions || []);
      })
      .catch(() => {});

    apiFetch('/api/v1/attendance/excuses')
      .then((res) => res.json())
      .then((data) => {
        if (data.success) setExcuses(data.excuses || []);
      })
      .catch(() => {});

    apiFetch('/api/v1/grades/all')
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.grades)) {
          setExamAttempts(data.grades);
          const initialEdits: Record<string, { score: string; feedback: string; releaseNow: boolean }> = {};
          data.grades.forEach((g: ExamAttempt) => {
            initialEdits[g.id] = {
              score: String(g.score),
              feedback: g.teacherFeedback || '',
              releaseNow: Boolean(g.gradesReleased ?? !g.needsManualGrading),
            };
          });
          setGradeEdits(initialEdits);
        }
      })
      .catch(() => {});

    apiFetch('/api/v1/announcements')
      .then((res) => res.json())
      .then((data) => {
        if (data.success) setAnnouncements(data.announcements || []);
      })
      .catch(() => {});
  }, [refreshTimestamp]);

  useEffect(() => {
    if (!selectedCourseId) return;
    apiFetch(`/api/v1/assessments/course/${selectedCourseId}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setCourseAssessments(d.assessments || []);
      })
      .catch(() => {});

    apiFetch(`/api/v1/courses/${selectedCourseId}/modules`)
      .then((r) => r.json())
      .then((d) => {
        if (d.success) {
          setCourseModules(d.modules || []);
          if (!lesModuleId && d.modules?.length > 0) setLesModuleId(d.modules[0].id);
        }
      })
      .catch(() => {});

    apiFetch(`/api/v1/courses/${selectedCourseId}/lessons`)
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setCourseLessons(d.lessons || []);
      })
      .catch(() => {});
  }, [selectedCourseId, refreshTimestamp]);

  const pendingGradingCount = examAttempts.filter((a) => a.needsManualGrading).length;
  const pendingExcusesCount = excuses.filter((e) => e.status === 'PENDING').length;

  const navItems: PortalNavItem[] = [
    { id: 'dashboard', label: t.dashboardNav, icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'roster', label: t.studentRoster, icon: <Users className="w-4 h-4" /> },
    {
      id: 'attendance',
      label: t.attendanceNav,
      icon: <CheckCircle2 className="w-4 h-4" />,
      badge: pendingExcusesCount,
    },
    {
      id: 'grading',
      label: t.gradingQueueTab,
      icon: <ClipboardCheck className="w-4 h-4" />,
      badge: pendingGradingCount,
    },
    { id: 'gradebook', label: t.gradebookTab, icon: <Table2 className="w-4 h-4" /> },
    { id: 'lessons', label: t.lessonsTab, icon: <BookOpen className="w-4 h-4" /> },
  ];

  // Attendance Actions
  const handleUpdateRecordStatus = (studentId: string, status: AttendanceRecord['status']) => {
    setStudentRecords((prev) =>
      prev.map((r) => (r.studentId === studentId ? { ...r, status } : r))
    );
  };

  const handleUpdateRecordNote = (studentId: string, note: string) => {
    setStudentRecords((prev) =>
      prev.map((r) => (r.studentId === studentId ? { ...r, note } : r))
    );
  };

  const handleSaveAttendance = async () => {
    const res = await apiFetch('/api/v1/attendance/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        courseId: selectedCourseId,
        sessionDate,
        cohort: cohortName,
        records: studentRecords,
      }),
    });
    const data = await res.json();
    if (data.success) {
      showToast(
        pickLang(lang, 'የክትትል መዝገብ በትክክል ተቀምጧል!', 'Attendance session saved!', 'Hordoffiin argamaa olkaaʼameera!'),
        'success'
      );
      triggerRefresh();
    } else {
      showToast(data.message || 'Failed to save attendance', 'error');
    }
  };

  const openEditSessionModal = (session: AttendanceSession) => {
    setEditingSession(session);
    setEditSessionDate(session.sessionDate);
    setEditSessionCohort(session.cohort);
    setEditSessionRecords(session.records.map((r) => ({ ...r })));
  };

  const handleUpdateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSession) return;
    const res = await apiFetch(`/api/v1/attendance/sessions/${editingSession.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionDate: editSessionDate,
        cohort: editSessionCohort,
        records: editSessionRecords,
      }),
    });
    const data = await res.json();
    if (data.success) {
      showToast(
        pickLang(lang, 'የክትትል መዝገብ ታድሷል!', 'Attendance session updated!', 'Hordoffiin argamaa haaromfameera!'),
        'success'
      );
      setEditingSession(null);
      triggerRefresh();
    } else {
      showToast(data.message || 'Update failed', 'error');
    }
  };

  const confirmDeleteSession = async () => {
    if (!sessionToDelete) return;
    const res = await apiFetch(`/api/v1/attendance/sessions/${sessionToDelete.id}`, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (data.success) {
      showToast(
        pickLang(lang, 'የክትትል መዝገብ ተሰርዟል።', 'Attendance session deleted.', 'Galmeen argamaa haqameera.'),
        'info'
      );
      setSessionToDelete(null);
      triggerRefresh();
    } else {
      showToast(data.message || 'Delete failed', 'error');
    }
  };

  const handleReviewExcuse = async (excuseId: string, status: 'APPROVED' | 'REJECTED') => {
    const res = await apiFetch(`/api/v1/attendance/excuses/${excuseId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status,
        reviewNote: excuseNotes[excuseId] || '',
      }),
    });
    const data = await res.json();
    if (data.success) {
      showToast(
        status === 'APPROVED'
          ? pickLang(lang, 'የይቅርታ ጥያቄው ጸድቋል።', 'Excuse request approved.', 'Hayyamni mirkanaaʼeera.')
          : pickLang(lang, 'የይቅርታ ጥያቄው አልጸደቀም።', 'Excuse request declined.', 'Hayyamni hin mirkanaanne.'),
        status === 'APPROVED' ? 'success' : 'info'
      );
      triggerRefresh();
    } else {
      showToast(data.message || 'Failed to update excuse', 'error');
    }
  };

  // Grading Actions
  const handleSaveGrade = async (attemptId: string) => {
    const edit = gradeEdits[attemptId];
    if (!edit) return;
    const res = await apiFetch(`/api/v1/grades/${attemptId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        score: Number(edit.score),
        teacherFeedback: edit.feedback,
        releaseNow: edit.releaseNow,
      }),
    });
    const data = await res.json();
    if (data.success) {
      showToast(
        pickLang(lang, 'ውጤት እና አስተያየት ተቀምጧል!', 'Grade & feedback saved!', 'Qabxii fi yaadni olkaaʼameera!'),
        'success'
      );
      triggerRefresh();
    } else {
      showToast(data.message || 'Failed to save grade', 'error');
    }
  };

  const handleBulkReleaseGrades = async () => {
    const ids = filteredGrades.map((a) => a.id);
    if (ids.length === 0) return;
    const res = await apiFetch('/api/v1/grades/release', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ attemptIds: ids }),
    });
    const data = await res.json();
    if (data.success) {
      showToast(
        pickLang(
          lang,
          `${data.released} ውጤቶች ለተማሪዎች ተለቀዋል።`,
          `Released ${data.released} grade records to students.`,
          `Qabxiiwwan ${data.released} barattootaaf gad-lakkifamaniiru.`
        ),
        'success'
      );
      triggerRefresh();
    }
  };

  const filteredGrades = examAttempts.filter((a) => {
    if (gradeFilter === 'NEEDS_GRADING') return Boolean(a.needsManualGrading);
    if (gradeFilter === 'RELEASED') return Boolean(a.gradesReleased);
    return true;
  });

  // Gradebook Export CSV
  const exportGradebookCsv = () => {
    const activeCourse = courses.find((c) => c.id === selectedCourseId);
    const headers = [
      'StudentID',
      'StudentName',
      'Cohort',
      ...courseAssessments.map((a) => `${a.title} (/${a.questions.reduce((s, q) => s + q.points, 0)})`),
      'CourseAveragePercent',
    ];
    const rows = [headers.map((h) => `"${h.replace(/"/g, '""')}"`).join(',')];
    rosterStudents.forEach((stu) => {
      const cells: string[] = [stu.studentCode || stu.id, stu.name, stu.cohort || ''];
      let sumPct = 0;
      let count = 0;
      courseAssessments.forEach((asm) => {
        const att = examAttempts.find((g) => g.studentId === stu.id && g.assessmentId === asm.id);
        if (att) {
          const pct = att.maxScore > 0 ? Math.round((att.score / att.maxScore) * 100) : 0;
          cells.push(`${att.score}/${att.maxScore} (${pct}%)`);
          sumPct += pct;
          count++;
        } else {
          cells.push('—');
        }
      });
      cells.push(count > 0 ? `${Math.round(sumPct / count)}%` : '—');
      rows.push(cells.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','));
    });
    const blob = new Blob(['\uFEFF' + rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `gradebook-${activeCourse?.id || 'course'}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // File upload helper for lesson authoring
  const handleFileUpload = (file: File) => {
    setUploadingFile(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await apiFetch('/api/v1/files/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileName: file.name,
            mimeType: file.type || 'application/pdf',
            dataBase64: reader.result as string,
            visibility: 'COURSE',
            courseId: selectedCourseId,
          }),
        });
        const d = await res.json();
        if (d.success && d.file) {
          setLesDocUrl(d.file.url);
          setLesDocName(d.file.originalName);
          showToast(
            pickLang(lang, 'ፋይሉ ተጭኗል።', 'Document uploaded.', 'Faayiliin olkaaʼameera.'),
            'success'
          );
        } else {
          showToast(d.message || 'Upload failed', 'error');
        }
      } finally {
        setUploadingFile(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const openLessonModal = (lesson?: Lesson) => {
    if (lesson) {
      setEditingLesson(lesson);
      setLesModuleId(lesson.moduleId);
      setLesTitleAm(lesson.titleAm);
      setLesTitleEn(lesson.title);
      setLesTitleOm(lesson.titleOm || '');
      setLesType(lesson.contentType);
      setLesVideoUrl(lesson.videoUrl || '');
      setLesDocUrl(lesson.documentUrl || '');
      setLesDocName(lesson.documentName || '');
      setLesBody(lesson.contentBody || '');
      setLesDuration(lesson.durationMinutes || 25);
    } else {
      setEditingLesson(null);
      setLesModuleId(courseModules[0]?.id || '');
      setLesTitleAm('');
      setLesTitleEn('');
      setLesTitleOm('');
      setLesType('TEXT');
      setLesVideoUrl('');
      setLesDocUrl('');
      setLesDocName('');
      setLesBody('');
      setLesDuration(25);
    }
    setShowLessonModal(true);
  };

  const handleSaveLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      moduleId: lesModuleId,
      titleAm: lesTitleAm || lesTitleEn,
      title: lesTitleEn || lesTitleAm,
      titleOm: lesTitleOm || lesTitleEn,
      contentType: lesType,
      videoUrl: lesVideoUrl || undefined,
      documentUrl: lesDocUrl || undefined,
      documentName: lesDocName || undefined,
      contentBody: lesBody,
      durationMinutes: Number(lesDuration) || 25,
    };
    const res = editingLesson
      ? await apiFetch(`/api/v1/courses/${selectedCourseId}/lessons/${editingLesson.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
      : await apiFetch(`/api/v1/courses/${selectedCourseId}/lessons`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
    const d = await res.json();
    if (d.success) {
      showToast(
        pickLang(lang, 'ትምህርቱ ተቀምጧል።', 'Lesson saved!', 'Barnoonni olkaaʼameera!'),
        'success'
      );
      setShowLessonModal(false);
      triggerRefresh();
    } else {
      showToast(d.message || 'Save failed', 'error');
    }
  };

  const handlePostClassAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitleAm.trim() && !annTitleEn.trim()) return;
    const res = await apiFetch('/api/v1/announcements', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        courseId: selectedCourseId,
        titleAm: annTitleAm || annTitleEn,
        title: annTitleEn || annTitleAm,
        titleOm: annTitleEn || annTitleAm,
        bodyAm: annBodyAm || annBodyEn,
        body: annBodyEn || annBodyAm,
        bodyOm: annBodyEn || annBodyAm,
        category: annCategory,
      }),
    });
    const d = await res.json();
    if (d.success) {
      showToast(
        pickLang(lang, 'የክፍል ማስታወቂያ ታትሟል!', 'Class announcement published!', 'Beeksisni kutaa maxxanfameera!'),
        'success'
      );
      setAnnTitleAm('');
      setAnnTitleEn('');
      setAnnBodyAm('');
      setAnnBodyEn('');
      triggerRefresh();
    } else {
      showToast(d.message || 'Failed to publish announcement', 'error');
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    const res = await apiFetch(`/api/v1/announcements/${id}`, { method: 'DELETE' });
    const d = await res.json();
    if (d.success) {
      showToast(pickLang(lang, 'ማስታወቂያው ተሰርዟል።', 'Announcement removed.', 'Beeksisni haqameera.'), 'info');
      triggerRefresh();
    }
  };

  const distinctCohorts = useMemo(
    () => Array.from(new Set(rosterStudents.map((s) => s.cohort).filter(Boolean) as string[])),
    [rosterStudents]
  );

  const filteredRoster = useMemo(() => {
    const q = rosterSearch.toLowerCase().trim();
    return rosterStudents.filter((s) => {
      if (rosterCohortFilter !== 'ALL' && s.cohort !== rosterCohortFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        (s.baptismalName || '').toLowerCase().includes(q) ||
        (s.studentCode || '').toLowerCase().includes(q) ||
        (s.cohort || '').toLowerCase().includes(q)
      );
    });
  }, [rosterStudents, rosterSearch, rosterCohortFilter]);

  const classAnnouncements = announcements.filter(
    (a) => !a.courseId || a.courseId === selectedCourseId
  );

  return (
    <PortalShell
      portalTitle={t.teacherDashboard}
      navItems={navItems}
      activePage={activePage}
      onSelectPage={(p) => setPortalPage(p)}
      onOpenSearch={() => setSearchOpen(true)}
      mobileBottomIds={['dashboard', 'attendance', 'grading', 'roster']}
    >
      <div className="space-y-6">
        {/* Global Course Context Selector Bar */}
        <div className="p-4 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#C9A646]/15 border border-[#C9A646]/30 flex items-center justify-center text-[#9C761B] dark:text-[#C9A646]">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {t.assignedCohorts}
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                {currentUser?.name} {currentUser?.baptismalName ? `(${currentUser.baptismalName})` : ''}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {t.aiCourseContext}:
            </label>
            <select
              value={selectedCourseId}
              onChange={(e) => setSelectedCourseId(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-[#C9A646]"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {pickLang(lang, c.titleAm, c.title, c.titleOm)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 1. OVERVIEW DASHBOARD */}
        {activePage === 'dashboard' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                {
                  label: t.totalCourses,
                  value: courses.length,
                  icon: <BookOpen className="w-4 h-4 text-sky-500" />,
                  onClick: () => setPortalPage('lessons'),
                },
                {
                  label: t.totalStudents,
                  value: rosterStudents.length,
                  icon: <Users className="w-4 h-4 text-emerald-500" />,
                  onClick: () => setPortalPage('roster'),
                },
                {
                  label: t.gradingQueueTab,
                  value: pendingGradingCount,
                  icon: <Award className="w-4 h-4 text-amber-500" />,
                  onClick: () => setPortalPage('grading'),
                },
                {
                  label: t.excuseRequestTitle,
                  value: pendingExcusesCount,
                  icon: <Clock className="w-4 h-4 text-rose-500" />,
                  onClick: () => setPortalPage('attendance'),
                },
              ].map((stat, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={stat.onClick}
                  className="p-4 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm text-left hover:border-[#C9A646] transition cursor-pointer"
                >
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>{stat.label}</span>
                    {stat.icon}
                  </div>
                  <div className="mt-2 text-2xl font-black tabular-nums text-slate-900 dark:text-white">
                    {stat.value}
                  </div>
                </button>
              ))}
            </div>

            {/* Youth Safeguarding Reminder */}
            <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 flex items-center gap-3 text-xs text-emerald-800 dark:text-emerald-200">
              <ShieldCheck className="w-5 h-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>
                {pickLang(
                  lang,
                  'የሕፃናትና ወጣቶች ጥበቃ መመሪያ፡ ከተማሪዎች ጋር የሚደረጉ መልዕክቶች በክፍል ማስታወቂያ ብቻ ይከናወናሉ።',
                  'Safeguarding Policy: Student communications take place exclusively via class-wide announcements; private teacher-minor messaging is disabled.',
                  'Qajeelfama Eegumsaa: Ergaan barattootaaf darbu beeksisa kutaa qofaan raawwatama.'
                )}
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {t.attendanceHistoryTab}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setPortalPage('attendance')}
                    className="text-xs font-bold text-[#9C761B] dark:text-[#C9A646] hover:underline cursor-pointer"
                  >
                    {t.recordAttendance} →
                  </button>
                </div>
                {sessions.slice(0, 4).map((s) => (
                  <div
                    key={s.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">{s.courseTitle}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {s.cohort} · {formatDualDateText(s.sessionDate, lang)}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-bold tabular-nums">
                      {s.records.filter((r) => r.status === 'PRESENT' || r.status === 'LATE').length}/
                      {s.records.length}
                    </span>
                  </div>
                ))}
              </div>

              <div className="p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {t.gradingQueueTab}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setPortalPage('grading')}
                    className="text-xs font-bold text-[#9C761B] dark:text-[#C9A646] hover:underline cursor-pointer"
                  >
                    {t.gradeSubmissions} →
                  </button>
                </div>
                {examAttempts.slice(0, 4).map((att) => (
                  <div
                    key={att.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs"
                  >
                    <div className="min-w-0 pr-2">
                      <div className="font-bold text-slate-900 dark:text-white truncate">
                        {att.studentName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {att.assessmentTitleAm || att.assessmentTitle}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded font-mono font-bold shrink-0 ${
                        att.needsManualGrading
                          ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                          : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {att.score}/{att.maxScore}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 2. CLASS ROSTER (PASTORAL PRIVACY AWARE) */}
        {activePage === 'roster' && (
          <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {t.studentRoster} ({filteredRoster.length})
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={rosterCohortFilter}
                  onChange={(e) => setRosterCohortFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                >
                  <option value="ALL">{t.all}</option>
                  {distinctCohorts.map((coh) => (
                    <option key={coh} value={coh}>
                      {coh}
                    </option>
                  ))}
                </select>
                <div className="relative w-56">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={rosterSearch}
                    onChange={(e) => setRosterSearch(e.target.value)}
                    placeholder={t.search}
                    className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="pb-3 font-semibold">{t.secularName}</th>
                    <th className="pb-3 font-semibold">{t.baptismalName}</th>
                    <th className="pb-3 font-semibold">{t.assignedCohorts}</th>
                    <th className="pb-3 font-semibold">{t.phone}</th>
                    <th className="pb-3 font-semibold">{t.email}</th>
                    <th className="pb-3 font-semibold">{t.spiritualFather}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {filteredRoster.map((stu) => (
                    <tr key={stu.id}>
                      <td className="py-3 font-semibold text-slate-900 dark:text-white">
                        {stu.name}
                        {stu.studentCode && (
                          <span className="block text-[10px] font-mono text-slate-400">
                            {stu.studentCode}
                          </span>
                        )}
                      </td>
                      <td className="py-3 text-[#9C761B] dark:text-[#C9A646] font-medium">
                        {stu.baptismalName || '—'}
                      </td>
                      <td className="py-3 text-slate-600 dark:text-slate-300">{stu.cohort || '—'}</td>
                      <td className="py-3 font-mono text-slate-600 dark:text-slate-300">
                        {stu.phone || '—'}
                      </td>
                      <td className="py-3 text-slate-600 dark:text-slate-300">{stu.email}</td>
                      <td className="py-3 text-slate-500 dark:text-slate-400">
                        {stu.spiritualFather ? (
                          <span>{stu.spiritualFather}</span>
                        ) : (
                          <span className="text-[11px] italic text-slate-400">
                            {pickLang(lang, 'የተገደበ (Pastoral Restricted)', 'Restricted', 'Daangeffame')}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 3. ATTENDANCE & EXCUSE REQUESTS */}
        {activePage === 'attendance' && (
          <div className="space-y-6">
            {/* Record New Attendance Session */}
            <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {t.recordAttendance}
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                    {t.date} — {formatDualDateText(sessionDate, lang)}
                  </label>
                  <input
                    type="date"
                    value={sessionDate}
                    onChange={(e) => setSessionDate(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                    {t.assignedCohorts}
                  </label>
                  <input
                    type="text"
                    value={cohortName}
                    onChange={(e) => setCohortName(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 text-sm text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="space-y-2">
                {studentRecords.map((rec) => (
                  <div
                    key={rec.studentId}
                    className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        {rec.studentName}
                      </div>
                      <div className="text-xs text-[#9C761B] dark:text-[#C9A646]">
                        {rec.baptismalName}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {(['PRESENT', 'LATE', 'EXCUSED', 'ABSENT'] as const).map((statusOption) => (
                        <button
                          key={statusOption}
                          type="button"
                          onClick={() => handleUpdateRecordStatus(rec.studentId, statusOption)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                            rec.status === statusOption
                              ? statusOption === 'PRESENT'
                                ? 'bg-emerald-600 text-white'
                                : statusOption === 'LATE'
                                ? 'bg-amber-500 text-[#0C1425]'
                                : statusOption === 'EXCUSED'
                                ? 'bg-sky-600 text-white'
                                : 'bg-rose-600 text-white'
                              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {statusOption === 'PRESENT'
                            ? t.present
                            : statusOption === 'LATE'
                            ? t.late
                            : statusOption === 'EXCUSED'
                            ? t.excused
                            : t.absent}
                        </button>
                      ))}
                      <input
                        type="text"
                        placeholder={t.teacherNotes}
                        value={rec.note || ''}
                        onChange={(e) => handleUpdateRecordNote(rec.studentId, e.target.value)}
                        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white w-36"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={handleSaveAttendance}
                className="px-6 py-2.5 rounded-xl bg-[#C9A646] hover:bg-[#d8b658] text-[#0C1425] font-bold text-xs inline-flex items-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{t.saveAttendance}</span>
              </button>
            </div>

            {/* Excuse Requests Queue */}
            <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {t.excuseRequestTitle} ({excuses.length})
              </h3>
              {excuses.length === 0 ? (
                <p className="text-xs text-slate-500">{t.empty}</p>
              ) : (
                <div className="space-y-3">
                  {excuses.map((exc) => (
                    <div
                      key={exc.id}
                      className="p-4 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-slate-900 dark:text-white">
                            {exc.studentName}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              exc.status === 'PENDING'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                : exc.status === 'APPROVED'
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                            }`}
                          >
                            {exc.status}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {exc.courseTitle} · {formatDualDateText(exc.sessionDate, lang)}
                        </div>
                        <p className="text-xs text-slate-700 dark:text-slate-200">{exc.reason}</p>
                      </div>

                      {exc.status === 'PENDING' ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            placeholder={t.teacherNotes}
                            value={excuseNotes[exc.id] || ''}
                            onChange={(e) =>
                              setExcuseNotes((p) => ({ ...p, [exc.id]: e.target.value }))
                            }
                            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                          />
                          <button
                            type="button"
                            onClick={() => handleReviewExcuse(exc.id, 'APPROVED')}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {t.approve}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReviewExcuse(exc.id, 'REJECTED')}
                            className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            {t.reject}
                          </button>
                        </div>
                      ) : (
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {exc.reviewedBy} {exc.reviewNote ? `· ${exc.reviewNote}` : ''}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Session History */}
            <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {t.attendanceHistoryTab} ({sessions.length})
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {sessions.map((s) => (
                  <div
                    key={s.id}
                    className="p-4 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                          {s.courseTitle}
                        </h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {s.cohort} · {formatDualDateText(s.sessionDate, lang)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditSessionModal(s)}
                          className="p-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                          aria-label={t.edit}
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setSessionToDelete(s)}
                          className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300 cursor-pointer"
                          aria-label={t.delete}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 4. GRADING QUEUE & BULK RELEASE */}
        {activePage === 'grading' && (
          <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {(['NEEDS_GRADING', 'ALL', 'RELEASED'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setGradeFilter(f)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                      gradeFilter === f
                        ? 'bg-[#C9A646] text-[#0C1425]'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {f === 'NEEDS_GRADING'
                      ? `${t.needsReview} (${pendingGradingCount})`
                      : f === 'ALL'
                      ? t.all
                      : t.certStatusValid}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleBulkReleaseGrades}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{t.releaseAllGrades}</span>
              </button>
            </div>

            {filteredGrades.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">{t.empty}</p>
            ) : (
              <div className="space-y-4">
                {filteredGrades.map((att) => {
                  const edit = gradeEdits[att.id] || {
                    score: String(att.score),
                    feedback: att.teacherFeedback || '',
                    releaseNow: Boolean(att.gradesReleased),
                  };
                  return (
                    <div
                      key={att.id}
                      className="p-4 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <div className="text-sm font-bold text-slate-900 dark:text-white">
                            {att.studentName}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {att.assessmentTitleAm || att.assessmentTitle} ·{' '}
                            {formatDualDateText(att.submittedAt, lang)}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono font-bold text-[#9C761B] dark:text-[#C9A646]">
                            {att.score}/{att.maxScore}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              att.gradesReleased
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            }`}
                          >
                            {att.gradesReleased ? 'RELEASED' : 'DRAFT'}
                          </span>
                        </div>
                      </div>

                      {Object.keys(att.answers || {}).length > 0 && (
                        <div className="p-3 rounded-lg bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 space-y-1 text-xs">
                          {Object.entries(att.answers).map(([qId, ans]) => (
                            <div key={qId} className="text-slate-700 dark:text-slate-300">
                              <span className="font-mono text-[10px] text-slate-400 mr-2">{qId}:</span>
                              <span>{String(ans)}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-center">
                        <input
                          type="number"
                          min={0}
                          max={att.maxScore}
                          value={edit.score}
                          onChange={(e) =>
                            setGradeEdits((p) => ({
                              ...p,
                              [att.id]: { ...edit, score: e.target.value },
                            }))
                          }
                          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-2 text-xs text-slate-900 dark:text-white"
                          aria-label={t.score}
                        />
                        <input
                          type="text"
                          placeholder={t.teacherNotes}
                          value={edit.feedback}
                          onChange={(e) =>
                            setGradeEdits((p) => ({
                              ...p,
                              [att.id]: { ...edit, feedback: e.target.value },
                            }))
                          }
                          className="md:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-2 text-xs text-slate-900 dark:text-white"
                        />
                        <div className="flex items-center justify-end gap-2">
                          <label className="flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={edit.releaseNow}
                              onChange={(e) =>
                                setGradeEdits((p) => ({
                                  ...p,
                                  [att.id]: { ...edit, releaseNow: e.target.checked },
                                }))
                              }
                            />
                            <span>Release</span>
                          </label>
                          <button
                            type="button"
                            onClick={() => handleSaveGrade(att.id)}
                            className="px-3 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] text-xs font-bold cursor-pointer"
                          >
                            {t.save}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 5. GRADEBOOK MATRIX + CSV EXPORT */}
        {activePage === 'gradebook' && (
          <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {t.gradebookTab}
              </h2>
              <button
                type="button"
                onClick={exportGradebookCsv}
                className="px-4 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>{t.exportCsv}</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="pb-3 font-semibold">{t.secularName}</th>
                    <th className="pb-3 font-semibold">{t.assignedCohorts}</th>
                    {courseAssessments.map((asm) => (
                      <th key={asm.id} className="pb-3 font-semibold">
                        {pickLang(lang, asm.titleAm, asm.title, asm.titleOm)}
                      </th>
                    ))}
                    <th className="pb-3 font-semibold text-right">Avg</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {rosterStudents.map((stu) => {
                    let sum = 0;
                    let cnt = 0;
                    return (
                      <tr key={stu.id}>
                        <td className="py-3 font-semibold text-slate-900 dark:text-white">
                          {stu.name}
                        </td>
                        <td className="py-3 text-slate-500 dark:text-slate-400">{stu.cohort}</td>
                        {courseAssessments.map((asm) => {
                          const att = examAttempts.find(
                            (g) => g.studentId === stu.id && g.assessmentId === asm.id
                          );
                          if (att) {
                            const pct = att.maxScore > 0 ? Math.round((att.score / att.maxScore) * 100) : 0;
                            sum += pct;
                            cnt++;
                            return (
                              <td key={asm.id} className="py-3 font-mono tabular-nums">
                                <span className={att.passed ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}>
                                  {att.score}/{att.maxScore} ({pct}%)
                                </span>
                              </td>
                            );
                          }
                          return (
                            <td key={asm.id} className="py-3 text-slate-400 font-mono">
                              —
                            </td>
                          );
                        })}
                        <td className="py-3 font-mono font-bold text-right text-[#9C761B] dark:text-[#C9A646]">
                          {cnt > 0 ? `${Math.round(sum / cnt)}%` : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 6. LESSON AUTHORING & CLASS ANNOUNCEMENTS */}
        {activePage === 'lessons' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Course Lessons Authoring */}
            <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {t.lessonsTab} ({courseLessons.length})
                </h2>
                <button
                  type="button"
                  onClick={() => openLessonModal()}
                  className="px-3.5 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t.addLesson}</span>
                </button>
              </div>
              <div className="space-y-2.5">
                {courseLessons.map((les, idx) => (
                  <div
                    key={les.id}
                    className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {idx + 1}. {pickLang(lang, les.titleAm, les.title, les.titleOm)}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {les.contentType} · {les.durationMinutes} {t.minutes}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openLessonModal(les)}
                      className="p-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                      aria-label={t.edit}
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Class-Scoped Announcements */}
            <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
              <div className="flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-[#C9A646]" />
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {t.announcementsTab}
                </h2>
              </div>
              <form onSubmit={handlePostClassAnnouncement} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    placeholder="Title (Amharic)"
                    value={annTitleAm}
                    onChange={(e) => setAnnTitleAm(e.target.value)}
                    className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 text-xs text-slate-900 dark:text-white"
                  />
                  <input
                    type="text"
                    placeholder="Title (English)"
                    value={annTitleEn}
                    onChange={(e) => setAnnTitleEn(e.target.value)}
                    className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <textarea
                  rows={2}
                  required
                  placeholder="Message body (Amharic)..."
                  value={annBodyAm}
                  onChange={(e) => setAnnBodyAm(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 text-xs text-slate-900 dark:text-white"
                />
                <div className="flex items-center justify-between gap-2">
                  <select
                    value={annCategory}
                    onChange={(e) => setAnnCategory(e.target.value as any)}
                    className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white"
                  >
                    <option value="GENERAL">GENERAL</option>
                    <option value="EXAM">EXAM</option>
                    <option value="EVENT">EVENT</option>
                    <option value="FEAST">FEAST</option>
                  </select>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{t.createAnnouncement}</span>
                  </button>
                </div>
              </form>

              <div className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-3">
                {classAnnouncements.slice(0, 5).map((a) => (
                  <div
                    key={a.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">
                        {pickLang(lang, a.titleAm, a.title, a.titleOm)}
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                        {pickLang(lang, a.bodyAm, a.body, a.bodyOm)}
                      </p>
                    </div>
                    {a.authorId === currentUser?.id && (
                      <button
                        type="button"
                        onClick={() => handleDeleteAnnouncement(a.id)}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/60 cursor-pointer"
                        aria-label={t.delete}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Edit Attendance Session Modal */}
      {editingSession && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-700 p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {t.edit} — {editingSession.courseTitle}
              </h3>
              <button
                type="button"
                onClick={() => setEditingSession(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleUpdateSession} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="date"
                  required
                  value={editSessionDate}
                  onChange={(e) => setEditSessionDate(e.target.value)}
                  className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 text-sm text-slate-900 dark:text-white"
                />
                <input
                  type="text"
                  required
                  value={editSessionCohort}
                  onChange={(e) => setEditSessionCohort(e.target.value)}
                  className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div className="space-y-2">
                {editSessionRecords.map((rec) => (
                  <div
                    key={rec.studentId}
                    className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {rec.studentName}
                    </span>
                    <div className="flex gap-1.5">
                      {(['PRESENT', 'LATE', 'EXCUSED', 'ABSENT'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() =>
                            setEditSessionRecords((prev) =>
                              prev.map((r) =>
                                r.studentId === rec.studentId ? { ...r, status: st } : r
                              )
                            )
                          }
                          className={`px-2 py-1 rounded font-bold cursor-pointer ${
                            rec.status === st
                              ? 'bg-[#C9A646] text-[#0C1425]'
                              : 'bg-white dark:bg-slate-800 text-slate-500'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingSession(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] text-xs font-bold cursor-pointer"
                >
                  {t.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Delete Session Modal */}
      {sessionToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#111C33] border border-rose-500/40 p-6 space-y-4">
            <div className="flex items-center gap-3 text-rose-500">
              <AlertTriangle className="w-6 h-6" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">{t.delete}</h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {sessionToDelete.courseTitle} ({formatDualDateText(sessionToDelete.sessionDate, lang)})
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSessionToDelete(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={confirmDeleteSession}
                className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer"
              >
                {t.delete}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add/Edit Lesson Modal */}
      {showLessonModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="w-full max-w-xl rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-700 p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {editingLesson ? t.editLesson : t.addLesson}
              </h3>
              <button
                type="button"
                onClick={() => setShowLessonModal(false)}
                className="p-1.5 rounded-lg text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveLesson} className="space-y-3 text-xs">
              <select
                value={lesModuleId}
                onChange={(e) => setLesModuleId(e.target.value)}
                className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 text-slate-900 dark:text-white"
              >
                {courseModules.map((m) => (
                  <option key={m.id} value={m.id}>
                    {pickLang(lang, m.titleAm, m.title, m.titleOm)}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  placeholder="Title (Amharic)"
                  value={lesTitleAm}
                  onChange={(e) => setLesTitleAm(e.target.value)}
                  className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 text-slate-900 dark:text-white"
                />
                <input
                  type="text"
                  placeholder="Title (English)"
                  value={lesTitleEn}
                  onChange={(e) => setLesTitleEn(e.target.value)}
                  className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 text-slate-900 dark:text-white"
                />
                <input
                  type="text"
                  placeholder="Title (Oromoo)"
                  value={lesTitleOm}
                  onChange={(e) => setLesTitleOm(e.target.value)}
                  className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 text-slate-900 dark:text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={lesType}
                  onChange={(e) => setLesType(e.target.value as any)}
                  className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 text-slate-900 dark:text-white"
                >
                  <option value="TEXT">TEXT</option>
                  <option value="VIDEO">VIDEO</option>
                  <option value="DOCUMENT">DOCUMENT</option>
                </select>
                <input
                  type="number"
                  min={5}
                  value={lesDuration}
                  onChange={(e) => setLesDuration(Number(e.target.value))}
                  className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 text-slate-900 dark:text-white"
                />
              </div>
              {lesType === 'VIDEO' && (
                <input
                  type="url"
                  placeholder={t.videoUrl}
                  value={lesVideoUrl}
                  onChange={(e) => setLesVideoUrl(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 text-slate-900 dark:text-white"
                />
              )}
              <div className="flex items-center gap-2">
                <input
                  type="file"
                  accept=".pdf,image/*"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFileUpload(f);
                  }}
                  className="text-xs text-slate-500"
                />
                {uploadingFile && <span className="text-amber-500">{t.loading}</span>}
                {lesDocName && <span className="text-emerald-600">{lesDocName}</span>}
              </div>
              <textarea
                rows={4}
                placeholder="Lesson Content Body..."
                value={lesBody}
                onChange={(e) => setLesBody(e.target.value)}
                className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 text-slate-900 dark:text-white"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowLessonModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 font-semibold"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] font-bold cursor-pointer"
                >
                  {t.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNavigateCourse={() => setPortalPage('lessons')}
        onNavigateMezmur={() => setPortalPage('dashboard')}
        onNavigateCalendar={() => setPortalPage('attendance')}
      />
    </PortalShell>
  );
};
