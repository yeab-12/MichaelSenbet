import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext.tsx';
import {
  AcademicTerm,
  AcademicYear,
  Assessment,
  AssessmentQuestion,
  Course,
  CourseModule,
  Enrollment,
  Lesson,
  LessonResourceFile,
  User,
} from '../types.ts';
import { pickLang } from '../i18n/translations.ts';
import { apiFetch, fileToBase64 } from '../utils/authFetch.ts';
import { PortalNavItem, PortalShell } from './PortalShell.tsx';
import { GlobalSearchModal } from './student/GlobalSearchModal.tsx';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Edit2,
  Eye,
  EyeOff,
  FileText,
  FolderOpen,
  GraduationCap,
  HelpCircle,
  Layers,
  Plus,
  Search,
  Settings,
  Trash2,
  Upload,
  Users,
  Video,
  X,
} from 'lucide-react';

interface CourseReport {
  courseId: string;
  enrolledCount: number;
  completedCount: number;
  waitlistedCount: number;
  pendingJoinCount: number;
  avgCompletionPercent: number;
  avgAssessmentScorePercent: number;
  attendanceRatePercent: number;
  assessmentsSubmitted: number;
}

export const CourseAdminPortal: React.FC = () => {
  const { lang, t, showToast, refreshTimestamp, triggerRefresh, portalPage, setPortalPage } = useApp();

  const [courses, setCourses] = useState<Course[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string>('course-1');
  const [modules, setModules] = useState<CourseModule[]>([]);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [students, setStudents] = useState<User[]>([]);
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [academicTerms, setAcademicTerms] = useState<AcademicTerm[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);

  // Filters
  const [courseSearch, setCourseSearch] = useState('');
  const [courseCategoryFilter, setCourseCategoryFilter] = useState('ALL');
  const [yearFilter, setYearFilter] = useState('ALL');

  // Create / Edit Course modal
  const [showCourseModal, setShowCourseModal] = useState(false);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [crsTitleAm, setCrsTitleAm] = useState('');
  const [crsTitleEn, setCrsTitleEn] = useState('');
  const [crsTitleOm, setCrsTitleOm] = useState('');
  const [crsDescAm, setCrsDescAm] = useState('');
  const [crsDescEn, setCrsDescEn] = useState('');
  const [crsDescOm, setCrsDescOm] = useState('');
  const [crsCategory, setCrsCategory] = useState('Theology / ዶግማ');
  const [crsLevel, setCrsLevel] = useState<'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED'>('BEGINNER');
  const [crsDuration, setCrsDuration] = useState('8');
  const [crsCapacity, setCrsCapacity] = useState('100');
  const [crsEnrollmentMode, setCrsEnrollmentMode] = useState<'OPEN' | 'APPROVAL_REQUIRED'>('OPEN');
  const [crsYearId, setCrsYearId] = useState('');
  const [crsTermId, setCrsTermId] = useState('');
  const [crsCoverImage, setCrsCoverImage] = useState('');
  const [uploadingCover, setUploadingCover] = useState(false);

  // Modals: Delete, Duplicate, Report, Student Preview
  const [courseToDelete, setCourseToDelete] = useState<Course | null>(null);
  const [duplicateTarget, setDuplicateTarget] = useState<Course | null>(null);
  const [dupSuffix, setDupSuffix] = useState('2026-27');
  const [dupYearId, setDupYearId] = useState('');
  const [reportTarget, setReportTarget] = useState<{ course: Course; report: CourseReport } | null>(null);
  const [previewCourse, setPreviewCourse] = useState<Course | null>(null);

  // Module CRUD
  const [showModuleModal, setShowModuleModal] = useState(false);
  const [editingModule, setEditingModule] = useState<CourseModule | null>(null);
  const [modTitleAm, setModTitleAm] = useState('');
  const [modTitleEn, setModTitleEn] = useState('');
  const [modTitleOm, setModTitleOm] = useState('');
  const [modDescription, setModDescription] = useState('');
  const [moduleToDelete, setModuleToDelete] = useState<CourseModule | null>(null);

  // Lesson CRUD
  const [showLessonModal, setShowLessonModal] = useState(false);
  const [editingLesson, setEditingLesson] = useState<Lesson | null>(null);
  const [lesModuleId, setLesModuleId] = useState('');
  const [lesTitleAm, setLesTitleAm] = useState('');
  const [lesTitleEn, setLesTitleEn] = useState('');
  const [lesTitleOm, setLesTitleOm] = useState('');
  const [lesType, setLesType] = useState<'TEXT' | 'VIDEO' | 'DOCUMENT'>('TEXT');
  const [lesVideoUrl, setLesVideoUrl] = useState('');
  const [lesDocUrl, setLesDocUrl] = useState('');
  const [lesDocFileId, setLesDocFileId] = useState('');
  const [lesDocName, setLesDocName] = useState('');
  const [lesResources, setLesResources] = useState<LessonResourceFile[]>([]);
  const [lesBody, setLesBody] = useState('');
  const [lesDuration, setLesDuration] = useState('25');
  const [uploadingFile, setUploadingFile] = useState(false);
  const [lessonToDelete, setLessonToDelete] = useState<Lesson | null>(null);

  // Assessment & Question CRUD
  const [showAsmModal, setShowAsmModal] = useState(false);
  const [editingAsm, setEditingAsm] = useState<Assessment | null>(null);
  const [asmTitleAm, setAsmTitleAm] = useState('');
  const [asmTitleEn, setAsmTitleEn] = useState('');
  const [asmTitleOm, setAsmTitleOm] = useState('');
  const [asmType, setAsmType] = useState<'QUIZ' | 'EXAM'>('QUIZ');
  const [asmTimeLimit, setAsmTimeLimit] = useState('20');
  const [asmPassingScore, setAsmPassingScore] = useState('70');
  const [asmMaxAttempts, setAsmMaxAttempts] = useState('1');
  const [asmShuffle, setAsmShuffle] = useState(false);
  const [asmAllowReview, setAsmAllowReview] = useState(true);
  const [asmAvailableFrom, setAsmAvailableFrom] = useState('');
  const [asmAvailableUntil, setAsmAvailableUntil] = useState('');
  const [asmToDelete, setAsmToDelete] = useState<Assessment | null>(null);

  const [questionTargetAsm, setQuestionTargetAsm] = useState<Assessment | null>(null);
  const [qPromptAm, setQPromptAm] = useState('');
  const [qPromptEn, setQPromptEn] = useState('');
  const [qPromptOm, setQPromptOm] = useState('');
  const [qType, setQType] = useState<AssessmentQuestion['type']>('MULTIPLE_CHOICE');
  const [qOptsAm, setQOptsAm] = useState<string[]>(['ምርጫ ሀ', 'ምርጫ ለ', 'ምርጫ ሐ']);
  const [qOptsEn, setQOptsEn] = useState<string[]>(['Option A', 'Option B', 'Option C']);
  const [qCorrectIdx, setQCorrectIdx] = useState(0);
  const [qCorrectText, setQCorrectText] = useState('');
  const [qRubric, setQRubric] = useState('');
  const [qPoints, setQPoints] = useState('10');

  // Bulk Enroll state
  const [bulkCohort, setBulkCohort] = useState('');
  const [bulkEmails, setBulkEmails] = useState('');

  // Settings: Grading Policy, Teachers, Academic Year/Terms
  const [quizWeight, setQuizWeight] = useState(40);
  const [examWeight, setExamWeight] = useState(50);
  const [attWeight, setAttWeight] = useState(10);
  const [passMark, setPassMark] = useState(70);
  const [allowCourseReview, setAllowCourseReview] = useState(true);
  const [teacherIdsInput, setTeacherIdsInput] = useState('');

  const [newYearAm, setNewYearAm] = useState('');
  const [newYearEn, setNewYearEn] = useState('');
  const [newYearStart, setNewYearStart] = useState('');
  const [newYearEnd, setNewYearEnd] = useState('');
  const [newTermYearId, setNewTermYearId] = useState('');
  const [newTermAm, setNewTermAm] = useState('');
  const [newTermEn, setNewTermEn] = useState('');

  const validPages = new Set(['courses', 'curriculum', 'assessments', 'enrollments', 'settings']);
  const activePage = validPages.has(portalPage) ? portalPage : 'courses';

  useEffect(() => {
    apiFetch('/api/v1/courses')
      .then((r) => r.json())
      .then((d) => {
        if (d.success && Array.isArray(d.courses)) {
          setCourses(d.courses);
          if (d.courses.length > 0 && !d.courses.some((c: Course) => c.id === selectedCourseId)) {
            setSelectedCourseId(d.courses[0].id);
          }
        }
      })
      .catch(() => {});

    apiFetch('/api/v1/academic-years')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) {
          setAcademicYears(d.years || []);
          setAcademicTerms(d.terms || []);
          if (!newTermYearId && d.years?.length > 0) setNewTermYearId(d.years[0].id);
        }
      })
      .catch(() => {});

    apiFetch('/api/v1/students')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setStudents(d.students || []);
      })
      .catch(() => {});
  }, [refreshTimestamp]);

  const selectedCourse = useMemo(
    () => courses.find((c) => c.id === selectedCourseId) || courses[0] || null,
    [courses, selectedCourseId]
  );

  useEffect(() => {
    if (!selectedCourse) return;
    setQuizWeight(selectedCourse.gradingPolicy?.quizWeightPercent ?? 40);
    setExamWeight(selectedCourse.gradingPolicy?.examWeightPercent ?? 50);
    setAttWeight(selectedCourse.gradingPolicy?.attendanceWeightPercent ?? 10);
    setPassMark(selectedCourse.gradingPolicy?.passMarkPercent ?? 70);
    setAllowCourseReview(selectedCourse.gradingPolicy?.allowStudentAnswerReview ?? true);
    setTeacherIdsInput((selectedCourse.assignedTeacherIds || [selectedCourse.teacherId]).join(', '));

    apiFetch(`/api/v1/courses/${selectedCourse.id}/modules`)
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setModules(d.modules || []);
      })
      .catch(() => {});

    apiFetch(`/api/v1/courses/${selectedCourse.id}/lessons`)
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setLessons(d.lessons || []);
      })
      .catch(() => {});

    apiFetch(`/api/v1/assessments/course/${selectedCourse.id}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setAssessments(d.assessments || []);
      })
      .catch(() => {});

    apiFetch(`/api/v1/admin/enrollments?courseId=${encodeURIComponent(selectedCourse.id)}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setEnrollments(d.enrollments || []);
      })
      .catch(() => {});
  }, [selectedCourse?.id, refreshTimestamp]);

  const navItems: PortalNavItem[] = [
    { id: 'courses', label: t.navCourses, icon: <BookOpen className="w-4 h-4" />, badge: courses.length },
    { id: 'curriculum', label: t.curriculumModules, icon: <Layers className="w-4 h-4" />, badge: lessons.length },
    { id: 'assessments', label: t.assessmentsTab, icon: <ClipboardCheck className="w-4 h-4" />, badge: assessments.length },
    { id: 'enrollments', label: t.enrollNow, icon: <Users className="w-4 h-4" />, badge: enrollments.filter((e) => e.status === 'PENDING_JOIN' || e.status === 'WAITLISTED').length },
    { id: 'settings', label: t.academicYearsTab, icon: <Settings className="w-4 h-4" /> },
  ];

  // Course CRUD handlers
  const openCourseModal = (c?: Course) => {
    if (c) {
      setEditingCourse(c);
      setCrsTitleAm(c.titleAm);
      setCrsTitleEn(c.title);
      setCrsTitleOm(c.titleOm || '');
      setCrsDescAm(c.descriptionAm);
      setCrsDescEn(c.description);
      setCrsDescOm(c.descriptionOm || '');
      setCrsCategory(c.category);
      setCrsLevel(c.level);
      setCrsDuration(String(c.durationWeeks || 8));
      setCrsCapacity(String(c.capacity || 100));
      setCrsEnrollmentMode(c.enrollmentMode || 'OPEN');
      setCrsYearId(c.academicYearId || '');
      setCrsTermId(c.termId || '');
      setCrsCoverImage(c.coverImage);
    } else {
      setEditingCourse(null);
      setCrsTitleAm('');
      setCrsTitleEn('');
      setCrsTitleOm('');
      setCrsDescAm('');
      setCrsDescEn('');
      setCrsDescOm('');
      setCrsCategory('Theology / ዶግማ');
      setCrsLevel('BEGINNER');
      setCrsDuration('8');
      setCrsCapacity('100');
      setCrsEnrollmentMode('OPEN');
      setCrsYearId(academicYears.find((y) => y.isCurrent)?.id || '');
      setCrsTermId(academicTerms.find((tm) => tm.isCurrent)?.id || '');
      setCrsCoverImage('');
    }
    setShowCourseModal(true);
  };

  const handleCoverUpload = async (file: File) => {
    setUploadingCover(true);
    try {
      const dataBase64 = await fileToBase64(file);
      const res = await apiFetch('/api/v1/files/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type || 'image/jpeg',
          dataBase64,
          visibility: 'PUBLIC',
        }),
      });
      const d = await res.json();
      if (d.success && d.file) {
        setCrsCoverImage(d.file.url);
        showToast(pickLang(lang, 'ምስሉ ተጭኗል።', 'Cover image uploaded.', 'Suuraan olkaaʼameera.'), 'success');
      } else {
        showToast(d.message || 'Upload failed', 'error');
      }
    } finally {
      setUploadingCover(false);
    }
  };

  const handleSaveCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      titleAm: crsTitleAm || crsTitleEn,
      title: crsTitleEn || crsTitleAm,
      titleOm: crsTitleOm || crsTitleEn || crsTitleAm,
      descriptionAm: crsDescAm || crsDescEn,
      description: crsDescEn || crsDescAm,
      descriptionOm: crsDescOm || crsDescEn,
      category: crsCategory,
      level: crsLevel,
      durationWeeks: Number(crsDuration) || 8,
      capacity: Number(crsCapacity) || 100,
      enrollmentMode: crsEnrollmentMode,
      academicYearId: crsYearId || undefined,
      termId: crsTermId || undefined,
      coverImage: crsCoverImage || undefined,
    };
    const res = editingCourse
      ? await apiFetch(`/api/v1/courses/${editingCourse.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
      : await apiFetch('/api/v1/courses', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
    const d = await res.json();
    if (d.success) {
      showToast(editingCourse ? 'Course updated!' : 'Course created!', 'success');
      setShowCourseModal(false);
      if (d.course?.id) setSelectedCourseId(d.course.id);
      triggerRefresh();
    } else {
      showToast(d.message || 'Course save failed', 'error');
    }
  };

  const handleTogglePublish = async (courseId: string) => {
    const res = await apiFetch(`/api/v1/courses/${courseId}/publish`, { method: 'PATCH' });
    const d = await res.json();
    if (d.success) {
      showToast(d.course.isPublished ? 'Course published!' : 'Course set to Draft.', 'info');
      triggerRefresh();
    }
  };

  const handleDuplicateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!duplicateTarget) return;
    const res = await apiFetch(`/api/v1/courses/${duplicateTarget.id}/duplicate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        academicYearId: dupYearId || duplicateTarget.academicYearId,
        titleSuffix: dupSuffix.trim() || undefined,
      }),
    });
    const d = await res.json();
    if (d.success) {
      showToast('Course cloned for new term!', 'success');
      setDuplicateTarget(null);
      if (d.course?.id) setSelectedCourseId(d.course.id);
      triggerRefresh();
    }
  };

  const handleViewCourseReport = async (c: Course) => {
    const res = await apiFetch(`/api/v1/courses/${c.id}/report`);
    const d = await res.json();
    if (d.success && d.report) {
      setReportTarget({ course: c, report: d.report });
    }
  };

  const handleDeleteCourse = async () => {
    if (!courseToDelete) return;
    const res = await apiFetch(`/api/v1/courses/${courseToDelete.id}`, { method: 'DELETE' });
    const d = await res.json();
    if (d.success) {
      showToast('Course deleted.', 'info');
      setCourseToDelete(null);
      triggerRefresh();
    }
  };

  // Module & Lesson Reordering
  const reorderModule = async (idx: number, dir: -1 | 1) => {
    if (!selectedCourse) return;
    const next = [...modules];
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= next.length) return;
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);
    setModules(next);
    await apiFetch(`/api/v1/courses/${selectedCourse.id}/modules/reorder`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderedModuleIds: next.map((m) => m.id) }),
    });
    triggerRefresh();
  };

  const reorderLesson = async (idx: number, dir: -1 | 1) => {
    if (!selectedCourse) return;
    const next = [...lessons];
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= next.length) return;
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);
    setLessons(next);
    await apiFetch(`/api/v1/courses/${selectedCourse.id}/lessons/reorder`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderedLessonIds: next.map((l) => l.id) }),
    });
    triggerRefresh();
  };

  // Module CRUD
  const openModuleModal = (m?: CourseModule) => {
    if (m) {
      setEditingModule(m);
      setModTitleAm(m.titleAm);
      setModTitleEn(m.title);
      setModTitleOm(m.titleOm || '');
      setModDescription(m.description || '');
    } else {
      setEditingModule(null);
      setModTitleAm('');
      setModTitleEn('');
      setModTitleOm('');
      setModDescription('');
    }
    setShowModuleModal(true);
  };

  const handleSaveModule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourse) return;
    const payload = {
      titleAm: modTitleAm || modTitleEn,
      title: modTitleEn || modTitleAm,
      titleOm: modTitleOm || modTitleEn,
      description: modDescription,
    };
    const res = editingModule
      ? await apiFetch(`/api/v1/courses/${selectedCourse.id}/modules/${editingModule.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
      : await apiFetch(`/api/v1/courses/${selectedCourse.id}/modules`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
    const d = await res.json();
    if (d.success) {
      showToast('Module saved!', 'success');
      setShowModuleModal(false);
      triggerRefresh();
    }
  };

  const handleDeleteModule = async () => {
    if (!selectedCourse || !moduleToDelete) return;
    const res = await apiFetch(`/api/v1/courses/${selectedCourse.id}/modules/${moduleToDelete.id}`, {
      method: 'DELETE',
    });
    const d = await res.json();
    if (d.success) {
      showToast('Module deleted.', 'info');
      setModuleToDelete(null);
      triggerRefresh();
    }
  };

  // Lesson CRUD & Multi-Resource upload
  const openLessonModal = (l?: Lesson) => {
    if (l) {
      setEditingLesson(l);
      setLesModuleId(l.moduleId);
      setLesTitleAm(l.titleAm);
      setLesTitleEn(l.title);
      setLesTitleOm(l.titleOm || '');
      setLesType(l.contentType);
      setLesVideoUrl(l.videoUrl || '');
      setLesDocUrl(l.documentUrl || '');
      setLesDocFileId(l.documentFileId || '');
      setLesDocName(l.documentName || '');
      setLesResources(l.resources || []);
      setLesBody(l.contentBody || '');
      setLesDuration(String(l.durationMinutes || 25));
    } else {
      setEditingLesson(null);
      setLesModuleId(modules[0]?.id || '');
      setLesTitleAm('');
      setLesTitleEn('');
      setLesTitleOm('');
      setLesType('TEXT');
      setLesVideoUrl('');
      setLesDocUrl('');
      setLesDocFileId('');
      setLesDocName('');
      setLesResources([]);
      setLesBody('');
      setLesDuration('25');
    }
    setShowLessonModal(true);
  };

  const handleLessonFileUpload = async (file: File, asAttachment = false) => {
    if (!selectedCourse) return;
    setUploadingFile(true);
    try {
      const dataBase64 = await fileToBase64(file);
      const res = await apiFetch('/api/v1/files/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type || 'application/pdf',
          dataBase64,
          visibility: 'COURSE',
          courseId: selectedCourse.id,
        }),
      });
      const d = await res.json();
      if (d.success && d.file) {
        if (asAttachment) {
          setLesResources((prev) => [
            ...prev,
            {
              id: d.file.id,
              name: d.file.originalName,
              url: d.file.url,
              fileId: d.file.id,
              mimeType: d.file.mimeType,
              size: d.file.size,
            },
          ]);
        } else {
          setLesDocUrl(d.file.url);
          setLesDocFileId(d.file.id);
          setLesDocName(d.file.originalName);
        }
        showToast('File uploaded!', 'success');
      } else {
        showToast(d.message || 'Upload failed', 'error');
      }
    } finally {
      setUploadingFile(false);
    }
  };

  const handleSaveLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourse) return;
    const payload = {
      moduleId: lesModuleId || modules[0]?.id,
      titleAm: lesTitleAm || lesTitleEn,
      title: lesTitleEn || lesTitleAm,
      titleOm: lesTitleOm || lesTitleEn,
      contentType: lesType,
      videoUrl: lesVideoUrl || undefined,
      documentUrl: lesDocUrl || undefined,
      documentFileId: lesDocFileId || undefined,
      documentName: lesDocName || undefined,
      resources: lesResources,
      contentBody: lesBody,
      durationMinutes: Number(lesDuration) || 25,
    };
    const res = editingLesson
      ? await apiFetch(`/api/v1/courses/${selectedCourse.id}/lessons/${editingLesson.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
      : await apiFetch(`/api/v1/courses/${selectedCourse.id}/lessons`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
    const d = await res.json();
    if (d.success) {
      showToast('Lesson saved!', 'success');
      setShowLessonModal(false);
      triggerRefresh();
    }
  };

  const handleDeleteLesson = async () => {
    if (!selectedCourse || !lessonToDelete) return;
    const res = await apiFetch(`/api/v1/courses/${selectedCourse.id}/lessons/${lessonToDelete.id}`, {
      method: 'DELETE',
    });
    const d = await res.json();
    if (d.success) {
      showToast('Lesson deleted.', 'info');
      setLessonToDelete(null);
      triggerRefresh();
    }
  };

  // Assessments & Questions
  const openAsmModal = (a?: Assessment) => {
    if (a) {
      setEditingAsm(a);
      setAsmTitleAm(a.titleAm);
      setAsmTitleEn(a.title);
      setAsmTitleOm(a.titleOm || '');
      setAsmType(a.type);
      setAsmTimeLimit(String(a.timeLimitMinutes));
      setAsmPassingScore(String(a.passingScore));
      setAsmMaxAttempts(String(a.maxAttempts || 1));
      setAsmShuffle(Boolean(a.shuffleQuestions));
      setAsmAllowReview(a.allowStudentReview ?? true);
      setAsmAvailableFrom(a.availableFrom || '');
      setAsmAvailableUntil(a.availableUntil || '');
    } else {
      setEditingAsm(null);
      setAsmTitleAm('');
      setAsmTitleEn('');
      setAsmTitleOm('');
      setAsmType('QUIZ');
      setAsmTimeLimit('20');
      setAsmPassingScore('70');
      setAsmMaxAttempts('1');
      setAsmShuffle(false);
      setAsmAllowReview(true);
      setAsmAvailableFrom('');
      setAsmAvailableUntil('');
    }
    setShowAsmModal(true);
  };

  const handleSaveAsm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourse) return;
    const payload = {
      courseId: selectedCourse.id,
      titleAm: asmTitleAm || asmTitleEn,
      title: asmTitleEn || asmTitleAm,
      titleOm: asmTitleOm || asmTitleEn,
      type: asmType,
      timeLimitMinutes: Number(asmTimeLimit) || 20,
      passingScore: Number(asmPassingScore) || 70,
      maxAttempts: Number(asmMaxAttempts) || 1,
      shuffleQuestions: asmShuffle,
      allowStudentReview: asmAllowReview,
      availableFrom: asmAvailableFrom || undefined,
      availableUntil: asmAvailableUntil || undefined,
    };
    const res = editingAsm
      ? await apiFetch(`/api/v1/assessments/${editingAsm.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
      : await apiFetch('/api/v1/assessments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
    const d = await res.json();
    if (d.success) {
      showToast('Assessment saved!', 'success');
      setShowAsmModal(false);
      triggerRefresh();
    }
  };

  const handleAddQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!questionTargetAsm) return;
    const res = await apiFetch(`/api/v1/assessments/${questionTargetAsm.id}/questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        promptAm: qPromptAm || qPromptEn,
        prompt: qPromptEn || qPromptAm,
        promptOm: qPromptOm || qPromptEn,
        type: qType,
        optionsAm: qType === 'MULTIPLE_CHOICE' || qType === 'TRUE_FALSE' ? qOptsAm : undefined,
        options: qType === 'MULTIPLE_CHOICE' || qType === 'TRUE_FALSE' ? qOptsEn : undefined,
        correctOptionIndex: qType === 'MULTIPLE_CHOICE' || qType === 'TRUE_FALSE' ? qCorrectIdx : undefined,
        correctAnswerText: qCorrectText || undefined,
        rubric: qRubric || undefined,
        points: Number(qPoints) || 10,
      }),
    });
    const d = await res.json();
    if (d.success) {
      showToast('Question added!', 'success');
      setQuestionTargetAsm(d.assessment);
      setQPromptAm('');
      setQPromptEn('');
      setQPromptOm('');
      setQCorrectText('');
      setQRubric('');
      triggerRefresh();
    }
  };

  const handleDeleteQuestion = async (asmId: string, qId: string) => {
    const res = await apiFetch(`/api/v1/assessments/${asmId}/questions/${qId}`, { method: 'DELETE' });
    const d = await res.json();
    if (d.success) {
      setQuestionTargetAsm(d.assessment);
      triggerRefresh();
    }
  };

  // Enrollment actions
  const handleUpdateEnrollmentStatus = async (enrId: string, status: Enrollment['status']) => {
    const res = await apiFetch(`/api/v1/admin/enrollments/${enrId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    const d = await res.json();
    if (d.success) {
      showToast(`Enrollment marked ${status}`, 'success');
      triggerRefresh();
    }
  };

  const handleBulkEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourse) return;
    const emails = bulkEmails
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const res = await apiFetch('/api/v1/admin/enrollments/bulk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        courseId: selectedCourse.id,
        cohort: bulkCohort || undefined,
        emails: emails.length > 0 ? emails : undefined,
      }),
    });
    const d = await res.json();
    if (d.success) {
      showToast(`Bulk enrolled ${d.added} students!`, 'success');
      setBulkEmails('');
      triggerRefresh();
    }
  };

  // Course Policy & Academic Calendar handlers
  const handleSaveGradingPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourse) return;
    const res = await apiFetch(`/api/v1/courses/${selectedCourse.id}/grading-policy`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        quizWeightPercent: quizWeight,
        examWeightPercent: examWeight,
        attendanceWeightPercent: attWeight,
        passMarkPercent: passMark,
        allowStudentAnswerReview: allowCourseReview,
      }),
    });
    const d = await res.json();
    if (d.success) {
      showToast('Grading policy saved!', 'success');
      triggerRefresh();
    }
  };

  const handleAssignTeachers = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourse) return;
    const teacherIds = teacherIdsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (teacherIds.length === 0) return;
    const res = await apiFetch(`/api/v1/courses/${selectedCourse.id}/teachers`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ teacherIds }),
    });
    const d = await res.json();
    if (d.success) {
      showToast('Assigned teachers updated!', 'success');
      triggerRefresh();
    }
  };

  const handleCreateYear = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/v1/academic-years', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nameAm: newYearAm || newYearEn,
        name: newYearEn || newYearAm,
        startDate: newYearStart || undefined,
        endDate: newYearEnd || undefined,
        isCurrent: true,
      }),
    });
    const d = await res.json();
    if (d.success) {
      showToast('Academic year added!', 'success');
      setNewYearAm('');
      setNewYearEn('');
      triggerRefresh();
    }
  };

  const handleCreateTerm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTermYearId) return;
    const res = await apiFetch('/api/v1/academic-terms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        academicYearId: newTermYearId,
        nameAm: newTermAm || newTermEn,
        name: newTermEn || newTermAm,
        isCurrent: true,
      }),
    });
    const d = await res.json();
    if (d.success) {
      showToast('Academic term added!', 'success');
      setNewTermAm('');
      setNewTermEn('');
      triggerRefresh();
    }
  };

  const filteredCourses = courses.filter((c) => {
    if (courseCategoryFilter !== 'ALL' && c.category !== courseCategoryFilter) return false;
    if (yearFilter !== 'ALL' && c.academicYearId !== yearFilter) return false;
    if (courseSearch.trim()) {
      const q = courseSearch.toLowerCase();
      return `${c.title} ${c.titleAm} ${c.titleOm || ''} ${c.category}`.toLowerCase().includes(q);
    }
    return true;
  });

  const categories = Array.from(new Set(courses.map((c) => c.category)));

  return (
    <PortalShell
      portalTitle={t.courseAdminDashboard}
      navItems={navItems}
      activePage={activePage}
      onSelectPage={(p) => setPortalPage(p)}
      onOpenSearch={() => setSearchOpen(true)}
      mobileBottomIds={['courses', 'curriculum', 'assessments', 'enrollments']}
    >
      <div className="space-y-6">
        {/* Selected Course Context Strip */}
        <div className="p-4 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <select
              value={selectedCourse?.id || ''}
              onChange={(e) => setSelectedCourseId(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white max-w-xs"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {pickLang(lang, c.titleAm, c.title, c.titleOm)} ({c.isPublished ? t.active : t.draft})
                </option>
              ))}
            </select>
            {selectedCourse && (
              <button
                type="button"
                onClick={() => setPreviewCourse(selectedCourse)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#C9A646] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <GraduationCap className="w-3.5 h-3.5 text-[#C9A646]" />
                <span>{t.role_STUDENT} Preview</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => openCourseModal()}
            className="px-4 py-2 rounded-xl bg-[#C9A646] hover:bg-[#d8b658] text-[#0C1425] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{t.createCourse}</span>
          </button>
        </div>

        {/* 1. COURSE CATALOG */}
        {activePage === 'courses' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={courseSearch}
                  onChange={(e) => setCourseSearch(e.target.value)}
                  placeholder={t.search}
                  className="w-full bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <select
                value={courseCategoryFilter}
                onChange={(e) => setCourseCategoryFilter(e.target.value)}
                className="bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white"
              >
                <option value="ALL">{t.all}</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <select
                value={yearFilter}
                onChange={(e) => setYearFilter(e.target.value)}
                className="bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white"
              >
                <option value="ALL">{t.academicYearsTab}: {t.all}</option>
                {academicYears.map((y) => (
                  <option key={y.id} value={y.id}>
                    {pickLang(lang, y.nameAm, y.name, y.nameOm)}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredCourses.map((c) => (
                <div
                  key={c.id}
                  onClick={() => setSelectedCourseId(c.id)}
                  className={`p-5 rounded-2xl bg-white dark:bg-[#111C33] border transition cursor-pointer flex flex-col justify-between gap-4 ${
                    selectedCourse?.id === c.id
                      ? 'border-[#C9A646] ring-1 ring-[#C9A646]/30'
                      : 'border-slate-200 dark:border-slate-800 shadow-sm'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          c.isPublished
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        }`}
                      >
                        {c.isPublished ? t.active : t.draft}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500">
                        {c.level} · {c.durationWeeks}w
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {pickLang(lang, c.titleAm, c.title, c.titleOm)}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                      {pickLang(lang, c.descriptionAm, c.description, c.descriptionOm)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 dark:border-slate-800 pt-3">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleTogglePublish(c.id);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      {c.isPublished ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                      <span>{c.isPublished ? t.unpublishCourse : t.publishCourse}</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openCourseModal(c);
                      }}
                      className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 cursor-pointer"
                      aria-label={t.edit}
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDuplicateTarget(c);
                      }}
                      className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 cursor-pointer"
                      title={t.duplicateCourseBtn}
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleViewCourseReport(c);
                      }}
                      className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 cursor-pointer"
                      title="Course Report"
                    >
                      <BarChart3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCourseToDelete(c);
                      }}
                      className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-500 cursor-pointer ml-auto"
                      aria-label={t.delete}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 2. CURRICULUM (MODULES + LESSONS + REORDER) */}
        {activePage === 'curriculum' && selectedCourse && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Modules Column */}
            <div className="p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {t.modulesTab} ({modules.length})
                </h3>
                <button
                  type="button"
                  onClick={() => openModuleModal()}
                  className="px-3 py-1.5 rounded-xl bg-[#C9A646] text-[#0C1425] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t.addModule}</span>
                </button>
              </div>
              <div className="space-y-2.5">
                {modules.map((m, idx) => (
                  <div
                    key={m.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {idx + 1}. {pickLang(lang, m.titleAm, m.title, m.titleOm)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => reorderModule(idx, -1)}
                        className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                        aria-label="Move up"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === modules.length - 1}
                        onClick={() => reorderModule(idx, 1)}
                        className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                        aria-label="Move down"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openModuleModal(m)}
                        className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setModuleToDelete(m)}
                        className="p-1 rounded text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Lessons Column */}
            <div className="lg:col-span-2 p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {t.lessonsTab} ({lessons.length})
                </h3>
                <button
                  type="button"
                  onClick={() => openLessonModal()}
                  className="px-3.5 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t.addLesson}</span>
                </button>
              </div>
              <div className="space-y-2.5">
                {lessons.map((l, idx) => (
                  <div
                    key={l.id}
                    className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-[#C9A646]/15 text-[#9C761B] dark:text-[#C9A646] flex items-center justify-center shrink-0">
                        {l.contentType === 'VIDEO' ? (
                          <Video className="w-4 h-4" />
                        ) : (
                          <FileText className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {idx + 1}. {pickLang(lang, l.titleAm, l.title, l.titleOm)}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {pickLang(lang, l.moduleTitleAm, l.moduleTitle, l.moduleTitleOm)} ·{' '}
                          {l.durationMinutes} {t.minutes}
                          {l.resources && l.resources.length > 0 ? ` · ${l.resources.length} files` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => reorderLesson(idx, -1)}
                        className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === lessons.length - 1}
                        onClick={() => reorderLesson(idx, 1)}
                        className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openLessonModal(l)}
                        className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setLessonToDelete(l)}
                        className="p-1.5 rounded text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 3. ASSESSMENTS & QUESTION BANK */}
        {activePage === 'assessments' && selectedCourse && (
          <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {t.assessmentsTab} ({assessments.length})
              </h2>
              <button
                type="button"
                onClick={() => openAsmModal()}
                className="px-4 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{t.create}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {assessments.map((a) => (
                <div
                  key={a.id}
                  className="p-4 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="px-2 py-0.5 rounded bg-[#C9A646]/20 text-[#9C761B] dark:text-[#C9A646] text-[10px] font-bold">
                        {a.type}
                      </span>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white mt-1">
                        {pickLang(lang, a.titleAm, a.title, a.titleOm)}
                      </h4>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {a.timeLimitMinutes}m · Pass {a.passingScore}% · Max {a.maxAttempts || 1} attempt(s) ·{' '}
                        {a.questions.length} Qs
                      </div>
                    </div>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => openAsmModal(a)}
                        className="p-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setAsmToDelete(a)}
                        className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setQuestionTargetAsm(a)}
                    className="w-full py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:border-[#C9A646] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <HelpCircle className="w-3.5 h-3.5 text-[#C9A646]" />
                    <span>Manage Questions ({a.questions.length})</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 4. ENROLLMENTS & BULK ENROLL */}
        {activePage === 'enrollments' && selectedCourse && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Bulk Enroll Students
              </h3>
              <form onSubmit={handleBulkEnroll} className="space-y-3 text-xs">
                <div>
                  <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                    {t.assignedCohorts}
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. ክፍል ፲ (Grade 10)"
                    value={bulkCohort}
                    onChange={(e) => setBulkCohort(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                    Student Emails (comma or newline separated)
                  </label>
                  <textarea
                    rows={4}
                    placeholder="student1@stmichael.org, ..."
                    value={bulkEmails}
                    onChange={(e) => setBulkEmails(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 text-slate-900 dark:text-white"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-[#C9A646] text-[#0C1425] font-bold cursor-pointer"
                >
                  {t.enrollNow}
                </button>
              </form>
            </div>

            <div className="lg:col-span-2 p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Course Enrollments ({enrollments.length})
              </h3>
              <div className="space-y-2">
                {enrollments.map((enr) => {
                  const stu = students.find((s) => s.id === enr.studentId);
                  return (
                    <div
                      key={enr.id}
                      className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <div className="font-bold text-slate-900 dark:text-white">
                          {stu?.name || enr.studentId}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {enr.progressPercent}% · Enrolled {enr.enrolledAt.slice(0, 10)}
                        </div>
                      </div>
                      <select
                        value={enr.status}
                        onChange={(e) => handleUpdateEnrollmentStatus(enr.id, e.target.value as any)}
                        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
                      >
                        <option value="ENROLLED">ENROLLED</option>
                        <option value="COMPLETED">COMPLETED</option>
                        <option value="PENDING_JOIN">PENDING_JOIN</option>
                        <option value="WAITLISTED">WAITLISTED</option>
                      </select>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* 5. GRADING POLICY, TEACHERS & ACADEMIC YEARS/TERMS */}
        {activePage === 'settings' && selectedCourse && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Course Grading Policy & Teachers
              </h3>
              <form onSubmit={handleSaveGradingPolicy} className="space-y-3 text-xs">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div>
                    <label className="text-slate-500 block mb-1">Quiz %</label>
                    <input
                      type="number"
                      value={quizWeight}
                      onChange={(e) => setQuizWeight(Number(e.target.value))}
                      className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2"
                    />
                  </div>
                  <div>
                    <label className="text-slate-500 block mb-1">Exam %</label>
                    <input
                      type="number"
                      value={examWeight}
                      onChange={(e) => setExamWeight(Number(e.target.value))}
                      className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2"
                    />
                  </div>
                  <div>
                    <label className="text-slate-500 block mb-1">Attendance %</label>
                    <input
                      type="number"
                      value={attWeight}
                      onChange={(e) => setAttWeight(Number(e.target.value))}
                      className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2"
                    />
                  </div>
                  <div>
                    <label className="text-slate-500 block mb-1">Pass Mark %</label>
                    <input
                      type="number"
                      value={passMark}
                      onChange={(e) => setPassMark(Number(e.target.value))}
                      className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2"
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowCourseReview}
                    onChange={(e) => setAllowCourseReview(e.target.checked)}
                  />
                  <span>{t.answerReviewTitle}</span>
                </label>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] font-bold cursor-pointer"
                >
                  {t.save}
                </button>
              </form>

              <form onSubmit={handleAssignTeachers} className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-4 text-xs">
                <label className="font-semibold text-slate-600 dark:text-slate-300 block">
                  Assigned Teacher IDs (comma separated)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={teacherIdsInput}
                    onChange={(e) => setTeacherIdsInput(e.target.value)}
                    className="flex-1 bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-[#0C1425] dark:bg-slate-800 text-white font-bold cursor-pointer"
                  >
                    {t.save}
                  </button>
                </div>
              </form>
            </div>

            <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#C9A646]" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {t.academicYearsTab}
                </h3>
              </div>

              <div className="space-y-2 max-h-40 overflow-y-auto">
                {academicYears.map((y) => (
                  <div
                    key={y.id}
                    className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs"
                  >
                    <span className="font-bold text-slate-900 dark:text-white">
                      {pickLang(lang, y.nameAm, y.name, y.nameOm)}
                    </span>
                    <span className="text-[11px] font-mono text-slate-500">
                      {y.startDate} → {y.endDate} {y.isCurrent ? '· CURRENT' : ''}
                    </span>
                  </div>
                ))}
              </div>

              <form onSubmit={handleCreateYear} className="grid grid-cols-2 gap-2 text-xs">
                <input
                  type="text"
                  required
                  placeholder="Year Name (Amharic)"
                  value={newYearAm}
                  onChange={(e) => setNewYearAm(e.target.value)}
                  className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2"
                />
                <input
                  type="text"
                  placeholder="Year Name (English)"
                  value={newYearEn}
                  onChange={(e) => setNewYearEn(e.target.value)}
                  className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2"
                />
                <input
                  type="date"
                  value={newYearStart}
                  onChange={(e) => setNewYearStart(e.target.value)}
                  className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2"
                />
                <input
                  type="date"
                  value={newYearEnd}
                  onChange={(e) => setNewYearEnd(e.target.value)}
                  className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2"
                />
                <button
                  type="submit"
                  className="col-span-2 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] font-bold cursor-pointer"
                >
                  + Add Academic Year
                </button>
              </form>

              <form onSubmit={handleCreateTerm} className="grid grid-cols-3 gap-2 text-xs border-t border-slate-200 dark:border-slate-800 pt-3">
                <select
                  value={newTermYearId}
                  onChange={(e) => setNewTermYearId(e.target.value)}
                  className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2"
                >
                  {academicYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  placeholder="Term (Amharic)"
                  value={newTermAm}
                  onChange={(e) => setNewTermAm(e.target.value)}
                  className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2"
                />
                <button
                  type="submit"
                  className="py-2 rounded-xl bg-[#0C1425] dark:bg-slate-800 text-white font-bold cursor-pointer"
                >
                  + Term
                </button>
              </form>
            </div>
          </div>
        )}
      </div>

      {/* Create / Edit Course Modal */}
      {showCourseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-700 p-6 space-y-4 max-h-[88vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {editingCourse ? t.editCourse : t.createCourse}
              </h3>
              <button type="button" onClick={() => setShowCourseModal(false)} className="p-1.5 text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveCourse} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  placeholder="Title (Amharic)"
                  value={crsTitleAm}
                  onChange={(e) => setCrsTitleAm(e.target.value)}
                  className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5"
                />
                <input
                  type="text"
                  placeholder="Title (English)"
                  value={crsTitleEn}
                  onChange={(e) => setCrsTitleEn(e.target.value)}
                  className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5"
                />
                <input
                  type="text"
                  placeholder="Title (Oromoo)"
                  value={crsTitleOm}
                  onChange={(e) => setCrsTitleOm(e.target.value)}
                  className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5"
                />
              </div>
              <textarea
                rows={2}
                placeholder="Description (Amharic)"
                value={crsDescAm}
                onChange={(e) => setCrsDescAm(e.target.value)}
                className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5"
              />
              <textarea
                rows={2}
                placeholder="Description (English)"
                value={crsDescEn}
                onChange={(e) => setCrsDescEn(e.target.value)}
                className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5"
              />
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <input
                  type="text"
                  placeholder={t.category}
                  value={crsCategory}
                  onChange={(e) => setCrsCategory(e.target.value)}
                  className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5"
                />
                <select
                  value={crsLevel}
                  onChange={(e) => setCrsLevel(e.target.value as any)}
                  className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5"
                >
                  <option value="BEGINNER">{t.beginner}</option>
                  <option value="INTERMEDIATE">{t.intermediate}</option>
                  <option value="ADVANCED">{t.advanced}</option>
                </select>
                <input
                  type="number"
                  placeholder="Weeks"
                  value={crsDuration}
                  onChange={(e) => setCrsDuration(e.target.value)}
                  className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5"
                />
                <input
                  type="number"
                  placeholder="Capacity"
                  value={crsCapacity}
                  onChange={(e) => setCrsCapacity(e.target.value)}
                  className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={crsEnrollmentMode}
                  onChange={(e) => setCrsEnrollmentMode(e.target.value as any)}
                  className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5"
                >
                  <option value="OPEN">OPEN ENROLLMENT</option>
                  <option value="APPROVAL_REQUIRED">APPROVAL REQUIRED</option>
                </select>
                <select
                  value={crsYearId}
                  onChange={(e) => setCrsYearId(e.target.value)}
                  className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5"
                >
                  <option value="">Academic Year</option>
                  {academicYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.name}
                    </option>
                  ))}
                </select>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleCoverUpload(f);
                  }}
                  className="text-xs text-slate-500"
                />
              </div>
              {uploadingCover && <span className="text-amber-500">{t.loading}</span>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowCourseModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700">
                  {t.cancel}
                </button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] font-bold cursor-pointer">
                  {t.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Duplicate Course Modal */}
      {duplicateTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-700 p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{t.duplicateCourseBtn}</h3>
            <form onSubmit={handleDuplicateCourse} className="space-y-3 text-xs">
              <input
                type="text"
                placeholder="Suffix (e.g. 2026-27)"
                value={dupSuffix}
                onChange={(e) => setDupSuffix(e.target.value)}
                className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5"
              />
              <select
                value={dupYearId}
                onChange={(e) => setDupYearId(e.target.value)}
                className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5"
              >
                <option value="">Target Academic Year</option>
                {academicYears.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.name}
                  </option>
                ))}
              </select>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setDuplicateTarget(null)} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700">
                  {t.cancel}
                </button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] font-bold cursor-pointer">
                  {t.duplicateCourseBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Course Completion Report Modal */}
      {reportTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-700 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {pickLang(lang, reportTarget.course.titleAm, reportTarget.course.title, reportTarget.course.titleOm)} — Analytics
              </h3>
              <button type="button" onClick={() => setReportTarget(null)} className="p-1.5 text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              {[
                ['Enrolled', reportTarget.report.enrolledCount],
                ['Completed', reportTarget.report.completedCount],
                ['Waitlisted / Pending', reportTarget.report.waitlistedCount + reportTarget.report.pendingJoinCount],
                ['Avg Completion', `${reportTarget.report.avgCompletionPercent}%`],
                ['Avg Score', `${reportTarget.report.avgAssessmentScorePercent}%`],
                ['Attendance Rate', `${reportTarget.report.attendanceRatePercent}%`],
              ].map(([lbl, val], i) => (
                <div key={i} className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">{lbl}</div>
                  <div className="text-lg font-black text-slate-900 dark:text-white mt-0.5 tabular-nums">{val}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Preview as Student Modal */}
      {previewCourse && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#111C33] border border-[#C9A646]/50 p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <span className="px-2 py-0.5 rounded bg-[#C9A646] text-[#0C1425] text-[10px] font-bold">
                  STUDENT PREVIEW
                </span>
                <h3 className="text-base font-bold text-slate-900 dark:text-white mt-1">
                  {pickLang(lang, previewCourse.titleAm, previewCourse.title, previewCourse.titleOm)}
                </h3>
              </div>
              <button type="button" onClick={() => setPreviewCourse(null)} className="p-1.5 text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              {modules.map((mod) => (
                <div key={mod.id} className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="font-bold text-[#9C761B] dark:text-[#C9A646]">
                    {pickLang(lang, mod.titleAm, mod.title, mod.titleOm)}
                  </div>
                  {lessons
                    .filter((l) => l.moduleId === mod.id)
                    .map((les) => (
                      <div key={les.id} className="flex items-center justify-between pl-2 py-1 border-l-2 border-[#C9A646]/40">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {pickLang(lang, les.titleAm, les.title, les.titleOm)}
                        </span>
                        <span className="text-slate-400 font-mono">{les.contentType} · {les.durationMinutes}m</span>
                      </div>
                    ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Module Modal */}
      {showModuleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-700 p-6 space-y-4">
            <h3 className="text-base font-bold">{editingModule ? t.editModule : t.addModule}</h3>
            <form onSubmit={handleSaveModule} className="space-y-3 text-xs">
              <input type="text" required placeholder="Title (Amharic)" value={modTitleAm} onChange={(e) => setModTitleAm(e.target.value)} className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
              <input type="text" placeholder="Title (English)" value={modTitleEn} onChange={(e) => setModTitleEn(e.target.value)} className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
              <input type="text" placeholder="Title (Oromoo)" value={modTitleOm} onChange={(e) => setModTitleOm(e.target.value)} className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowModuleModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700">{t.cancel}</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] font-bold cursor-pointer">{t.save}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Lesson Modal */}
      {showLessonModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="w-full max-w-xl rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-700 p-6 space-y-4 max-h-[88vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">{editingLesson ? t.editLesson : t.addLesson}</h3>
              <button type="button" onClick={() => setShowLessonModal(false)} className="p-1.5 text-slate-500"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleSaveLesson} className="space-y-3 text-xs">
              <select value={lesModuleId} onChange={(e) => setLesModuleId(e.target.value)} className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5">
                {modules.map((m) => <option key={m.id} value={m.id}>{pickLang(lang, m.titleAm, m.title, m.titleOm)}</option>)}
              </select>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input type="text" required placeholder="Title (Amharic)" value={lesTitleAm} onChange={(e) => setLesTitleAm(e.target.value)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
                <input type="text" placeholder="Title (English)" value={lesTitleEn} onChange={(e) => setLesTitleEn(e.target.value)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
                <input type="text" placeholder="Title (Oromoo)" value={lesTitleOm} onChange={(e) => setLesTitleOm(e.target.value)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select value={lesType} onChange={(e) => setLesType(e.target.value as any)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5">
                  <option value="TEXT">TEXT</option>
                  <option value="VIDEO">VIDEO</option>
                  <option value="DOCUMENT">DOCUMENT</option>
                </select>
                <input type="number" placeholder="Minutes" value={lesDuration} onChange={(e) => setLesDuration(e.target.value)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
              </div>
              {lesType === 'VIDEO' && (
                <input type="url" placeholder={t.videoUrl} value={lesVideoUrl} onChange={(e) => setLesVideoUrl(e.target.value)} className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
              )}
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 space-y-2">
                <label className="font-semibold block">Primary Document / PDF</label>
                <input type="file" accept=".pdf,image/*,.mp4" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleLessonFileUpload(f, false); }} />
                {lesDocName && <div className="text-emerald-600">{lesDocName}</div>}
                <label className="font-semibold block pt-2">Attach Extra Resource File ({lesResources.length})</label>
                <input type="file" accept=".pdf,image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleLessonFileUpload(f, true); }} />
                {uploadingFile && <span className="text-amber-500">{t.loading}</span>}
              </div>
              <textarea rows={4} placeholder="Lesson Content..." value={lesBody} onChange={(e) => setLesBody(e.target.value)} className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowLessonModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700">{t.cancel}</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] font-bold cursor-pointer">{t.save}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Assessment Modal */}
      {showAsmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-700 p-6 space-y-4">
            <h3 className="text-base font-bold">{editingAsm ? t.edit : t.create} Assessment</h3>
            <form onSubmit={handleSaveAsm} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input type="text" required placeholder="Title (Amharic)" value={asmTitleAm} onChange={(e) => setAsmTitleAm(e.target.value)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
                <input type="text" placeholder="Title (English)" value={asmTitleEn} onChange={(e) => setAsmTitleEn(e.target.value)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
                <input type="text" placeholder="Title (Oromoo)" value={asmTitleOm} onChange={(e) => setAsmTitleOm(e.target.value)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
              </div>
              <div className="grid grid-cols-4 gap-2">
                <select value={asmType} onChange={(e) => setAsmType(e.target.value as any)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2">
                  <option value="QUIZ">QUIZ</option>
                  <option value="EXAM">EXAM</option>
                </select>
                <input type="number" placeholder="Mins" value={asmTimeLimit} onChange={(e) => setAsmTimeLimit(e.target.value)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2" />
                <input type="number" placeholder="Pass%" value={asmPassingScore} onChange={(e) => setAsmPassingScore(e.target.value)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2" />
                <input type="number" placeholder="Max Attempts" value={asmMaxAttempts} onChange={(e) => setAsmMaxAttempts(e.target.value)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input type="datetime-local" value={asmAvailableFrom} onChange={(e) => setAsmAvailableFrom(e.target.value)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2" />
                <input type="datetime-local" value={asmAvailableUntil} onChange={(e) => setAsmAvailableUntil(e.target.value)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2" />
              </div>
              <div className="flex items-center gap-4">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={asmShuffle} onChange={(e) => setAsmShuffle(e.target.checked)} />
                  <span>Shuffle Questions</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={asmAllowReview} onChange={(e) => setAsmAllowReview(e.target.checked)} />
                  <span>Allow Answer Review</span>
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowAsmModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700">{t.cancel}</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] font-bold cursor-pointer">{t.save}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Question Bank Modal */}
      {questionTargetAsm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-700 p-6 space-y-4 max-h-[88vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                {pickLang(lang, questionTargetAsm.titleAm, questionTargetAsm.title, questionTargetAsm.titleOm)} — Questions
              </h3>
              <button type="button" onClick={() => setQuestionTargetAsm(null)} className="p-1.5 text-slate-500"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {questionTargetAsm.questions.map((q, idx) => (
                <div key={q.id} className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-bold">{idx + 1}. {pickLang(lang, q.promptAm, q.prompt, q.promptOm)}</div>
                    <div className="text-[11px] text-slate-500">{q.type} · {q.points} pts</div>
                  </div>
                  <button type="button" onClick={() => handleDeleteQuestion(questionTargetAsm.id, q.id)} className="p-1 text-rose-500 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              ))}
            </div>
            <form onSubmit={handleAddQuestion} className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input type="text" required placeholder="Prompt (Amharic)" value={qPromptAm} onChange={(e) => setQPromptAm(e.target.value)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2" />
                <input type="text" placeholder="Prompt (English)" value={qPromptEn} onChange={(e) => setQPromptEn(e.target.value)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2" />
                <input type="text" placeholder="Prompt (Oromoo)" value={qPromptOm} onChange={(e) => setQPromptOm(e.target.value)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select value={qType} onChange={(e) => setQType(e.target.value as any)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2">
                  <option value="MULTIPLE_CHOICE">MULTIPLE_CHOICE</option>
                  <option value="TRUE_FALSE">TRUE_FALSE</option>
                  <option value="SHORT_ANSWER">SHORT_ANSWER</option>
                  <option value="ESSAY">ESSAY</option>
                </select>
                <input type="number" placeholder="Points" value={qPoints} onChange={(e) => setQPoints(e.target.value)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2" />
              </div>
              {(qType === 'MULTIPLE_CHOICE' || qType === 'TRUE_FALSE') && (
                <div className="space-y-1.5">
                  {qOptsAm.map((opt, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input type="radio" name="correctOpt" checked={qCorrectIdx === idx} onChange={() => setQCorrectIdx(idx)} />
                      <input type="text" value={opt} onChange={(e) => { const next = [...qOptsAm]; next[idx] = e.target.value; setQOptsAm(next); }} className="flex-1 bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-lg p-1.5" />
                      <input type="text" value={qOptsEn[idx] || ''} onChange={(e) => { const next = [...qOptsEn]; next[idx] = e.target.value; setQOptsEn(next); }} className="flex-1 bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-lg p-1.5" />
                    </div>
                  ))}
                </div>
              )}
              {(qType === 'SHORT_ANSWER' || qType === 'ESSAY') && (
                <textarea rows={2} placeholder="Grading Rubric / Model Answer..." value={qRubric} onChange={(e) => setQRubric(e.target.value)} className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2" />
              )}
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] font-bold cursor-pointer">+ Add Question</button>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modals */}
      {(courseToDelete || moduleToDelete || lessonToDelete || asmToDelete) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#111C33] border border-rose-500/40 p-6 space-y-4">
            <div className="flex items-center gap-2 text-rose-500">
              <AlertTriangle className="w-5 h-5" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">{t.delete}</h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {courseToDelete?.titleAm || moduleToDelete?.titleAm || lessonToDelete?.titleAm || asmToDelete?.titleAm}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setCourseToDelete(null);
                  setModuleToDelete(null);
                  setLessonToDelete(null);
                  setAsmToDelete(null);
                }}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (courseToDelete) await handleDeleteCourse();
                  else if (moduleToDelete) await handleDeleteModule();
                  else if (lessonToDelete) await handleDeleteLesson();
                  else if (asmToDelete) {
                    const res = await apiFetch(`/api/v1/assessments/${asmToDelete.id}`, { method: 'DELETE' });
                    if ((await res.json()).success) {
                      setAsmToDelete(null);
                      triggerRefresh();
                    }
                  }
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer"
              >
                {t.delete}
              </button>
            </div>
          </div>
        </div>
      )}

      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNavigateCourse={(cId) => {
          setSelectedCourseId(cId);
          setPortalPage('curriculum');
        }}
        onNavigateMezmur={() => setPortalPage('courses')}
        onNavigateCalendar={() => setPortalPage('settings')}
      />
    </PortalShell>
  );
};
