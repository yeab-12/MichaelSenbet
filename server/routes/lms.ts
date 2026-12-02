import crypto from 'crypto';
import express from 'express';
import { repo } from '../db/repository.ts';
import {
  addAuditLog,
  createNotification,
  evaluateStudentAchievements,
  recordStudentActivity,
} from '../helpers.ts';
import { getRequestUser, requireAuth, requireCourseAdmin, requireTeacher } from '../middleware.ts';
import { isSafeUrl } from '../security.ts';
import { Assessment, AssessmentQuestion, Course, CourseModule, ExamAttempt, Lesson } from '../types.ts';

export function createLmsRouter(): express.Router {
  const router = express.Router();

  // ================= ACADEMIC YEARS & TERMS =================
  router.get('/academic-years', (req, res) => {
    res.json({
      success: true,
      years: repo.data.academicYears,
      terms: repo.data.academicTerms,
    });
  });

  router.post('/academic-years', requireCourseAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const { name, nameAm, nameOm, startDate, endDate, isCurrent } = req.body || {};
    if (!name && !nameAm) return res.status(400).json({ success: false, message: 'Academic year name required' });
    if (isCurrent) {
      repo.data.academicYears.forEach((y) => {
        y.isCurrent = false;
      });
    }
    const year = {
      id: `ay-${Date.now()}`,
      name: String(name || nameAm),
      nameAm: String(nameAm || name),
      nameOm: String(nameOm || name || nameAm),
      startDate: String(startDate || new Date().toISOString().slice(0, 10)),
      endDate: String(endDate || new Date(Date.now() + 300 * 86400000).toISOString().slice(0, 10)),
      isCurrent: Boolean(isCurrent),
    };
    repo.data.academicYears.unshift(year);
    addAuditLog(reqUser.id, reqUser.name, 'ACADEMIC_YEAR_CREATED', `Created academic year: ${year.name}`, year.id);
    repo.save();
    res.status(201).json({ success: true, year });
  });

  router.post('/academic-terms', requireCourseAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const { academicYearId, name, nameAm, nameOm, startDate, endDate, isCurrent } = req.body || {};
    if (!academicYearId || (!name && !nameAm)) {
      return res.status(400).json({ success: false, message: 'academicYearId and term name required' });
    }
    if (isCurrent) {
      repo.data.academicTerms.forEach((t) => {
        t.isCurrent = false;
      });
    }
    const term = {
      id: `term-${Date.now()}`,
      academicYearId: String(academicYearId),
      name: String(name || nameAm),
      nameAm: String(nameAm || name),
      nameOm: String(nameOm || name || nameAm),
      startDate: String(startDate || new Date().toISOString().slice(0, 10)),
      endDate: String(endDate || new Date(Date.now() + 120 * 86400000).toISOString().slice(0, 10)),
      isCurrent: Boolean(isCurrent),
    };
    repo.data.academicTerms.push(term);
    addAuditLog(reqUser.id, reqUser.name, 'ACADEMIC_TERM_CREATED', `Created term: ${term.name}`, term.id);
    repo.save();
    res.status(201).json({ success: true, term });
  });

  // ================= COURSES =================
  router.get('/courses', (req, res) => {
    const caller = getRequestUser(req);
    const canSeeUnpublished = ['COURSE_ADMIN', 'SYSTEM_ADMIN', 'TEACHER'].includes(caller.role);
    const result = canSeeUnpublished ? repo.data.courses : repo.data.courses.filter((c) => c.isPublished);
    res.json({ success: true, courses: result });
  });

  router.post('/courses', requireCourseAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const body = req.body || {};
    if (body.coverImage && !isSafeUrl(String(body.coverImage))) {
      return res.status(400).json({ success: false, message: 'Invalid coverImage URL' });
    }
    const courseId = `course-${Date.now()}`;
    const newCourse: Course = {
      id: courseId,
      title: body.title || 'New Spiritual Course',
      titleAm: body.titleAm || 'አዲስ መንፈሳዊ ትምህርት',
      titleOm: body.titleOm || body.title || 'Koorsee Haaraa',
      description: body.description || '',
      descriptionAm: body.descriptionAm || '',
      descriptionOm: body.descriptionOm || body.description || '',
      category: body.category || 'Theology / ዶግማ',
      level: body.level || 'BEGINNER',
      teacherId: body.teacherId || reqUser.id,
      teacherName: body.teacherName || reqUser.name,
      assignedTeacherIds: Array.isArray(body.assignedTeacherIds) ? body.assignedTeacherIds : [body.teacherId || reqUser.id],
      academicYearId: body.academicYearId || repo.data.academicYears.find((y) => y.isCurrent)?.id,
      termId: body.termId || repo.data.academicTerms.find((t) => t.isCurrent)?.id,
      coverImage: body.coverImage || '/src/assets/images/course_orthodox_theology_1794468953037.jpg',
      isPublished: false,
      enrollmentMode: body.enrollmentMode === 'APPROVAL_REQUIRED' ? 'APPROVAL_REQUIRED' : 'OPEN',
      capacity: body.capacity ? Number(body.capacity) : 100,
      modulesCount: 1,
      lessonsCount: 0,
      durationWeeks: Number(body.durationWeeks) || 8,
      gradingPolicy: {
        quizWeightPercent: 40,
        examWeightPercent: 50,
        attendanceWeightPercent: 10,
        passMarkPercent: 70,
        allowStudentAnswerReview: true,
      },
    };
    repo.data.courses.push(newCourse);
    repo.data.modules.push({
      id: `mod-${Date.now()}`,
      courseId,
      title: 'Module 1: Introduction',
      titleAm: 'ምዕራፍ ፩፡ መግቢያ',
      titleOm: 'Boqonnaa 1: Seensa',
      orderIndex: 1,
    });
    addAuditLog(reqUser.id, reqUser.name, 'COURSE_CREATED', `Created course: ${newCourse.titleAm}`, courseId);
    repo.save();
    res.status(201).json({ success: true, course: newCourse });
  });

  router.post('/courses/:id/duplicate', requireCourseAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const source = repo.data.courses.find((c) => c.id === req.params.id);
    if (!source) return res.status(404).json({ success: false, message: 'Course not found' });

    const { academicYearId, termId, titleSuffix } = req.body || {};
    const newCourseId = `course-${Date.now()}`;
    const clonedCourse: Course = {
      ...JSON.parse(JSON.stringify(source)),
      id: newCourseId,
      title: `${source.title}${titleSuffix ? ` (${titleSuffix})` : ' (Copy)'}`,
      titleAm: `${source.titleAm}${titleSuffix ? ` (${titleSuffix})` : ' (ቅጂ)'}`,
      academicYearId: academicYearId || source.academicYearId,
      termId: termId || source.termId,
      isPublished: false,
    };
    repo.data.courses.push(clonedCourse);

    const modIdMap = new Map<string, string>();
    const sourceMods = repo.data.modules.filter((m) => m.courseId === source.id);
    sourceMods.forEach((m, idx) => {
      const nextModId = `mod-${Date.now()}-${idx}`;
      modIdMap.set(m.id, nextModId);
      repo.data.modules.push({ ...m, id: nextModId, courseId: newCourseId });
    });

    const sourceLessons = repo.data.lessons.filter((l) => l.courseId === source.id);
    sourceLessons.forEach((l, idx) => {
      repo.data.lessons.push({
        ...l,
        id: `les-${Date.now()}-${idx}`,
        courseId: newCourseId,
        moduleId: modIdMap.get(l.moduleId) || l.moduleId,
      });
    });

    const sourceAsms = repo.data.assessments.filter((a) => a.courseId === source.id);
    sourceAsms.forEach((a, idx) => {
      repo.data.assessments.push({
        ...JSON.parse(JSON.stringify(a)),
        id: `${a.type === 'EXAM' ? 'exam' : 'quiz'}-${Date.now()}-${idx}`,
        courseId: newCourseId,
      });
    });

    addAuditLog(reqUser.id, reqUser.name, 'COURSE_DUPLICATED', `Duplicated course "${source.title}" -> ${newCourseId}`, newCourseId);
    repo.save();
    res.status(201).json({ success: true, course: clonedCourse });
  });

  router.patch('/courses/:id/publish', requireCourseAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const course = repo.data.courses.find((c) => c.id === req.params.id);
    if (!course) return res.status(404).json({ success: false, message: 'Course not found' });
    course.isPublished = !course.isPublished;
    addAuditLog(
      reqUser.id,
      reqUser.name,
      course.isPublished ? 'COURSE_PUBLISHED' : 'COURSE_UNPUBLISHED',
      `${course.isPublished ? 'Published' : 'Unpublished'} course: ${course.titleAm}`,
      course.id
    );
    repo.save();
    res.json({ success: true, course });
  });

  router.patch('/courses/:id/grading-policy', requireCourseAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const course = repo.data.courses.find((c) => c.id === req.params.id);
    if (!course) return res.status(404).json({ success: false, message: 'Course not found' });
    const body = req.body || {};
    course.gradingPolicy = {
      quizWeightPercent: Number(body.quizWeightPercent ?? course.gradingPolicy?.quizWeightPercent ?? 40),
      examWeightPercent: Number(body.examWeightPercent ?? course.gradingPolicy?.examWeightPercent ?? 50),
      attendanceWeightPercent: Number(body.attendanceWeightPercent ?? course.gradingPolicy?.attendanceWeightPercent ?? 10),
      passMarkPercent: Number(body.passMarkPercent ?? course.gradingPolicy?.passMarkPercent ?? 70),
      allowStudentAnswerReview:
        body.allowStudentAnswerReview !== undefined
          ? Boolean(body.allowStudentAnswerReview)
          : course.gradingPolicy?.allowStudentAnswerReview ?? true,
    };
    addAuditLog(reqUser.id, reqUser.name, 'GRADING_POLICY_UPDATED', `Updated grading policy for ${course.titleAm}`, course.id);
    repo.save();
    res.json({ success: true, course });
  });

  router.patch('/courses/:id/teachers', requireCourseAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const course = repo.data.courses.find((c) => c.id === req.params.id);
    if (!course) return res.status(404).json({ success: false, message: 'Course not found' });
    const { teacherIds } = req.body || {};
    if (!Array.isArray(teacherIds) || teacherIds.length === 0) {
      return res.status(400).json({ success: false, message: 'teacherIds array required' });
    }
    const primary = repo.data.users.find((u) => u.id === teacherIds[0]);
    course.assignedTeacherIds = teacherIds;
    if (primary) {
      course.teacherId = primary.id;
      course.teacherName = primary.name;
    }
    addAuditLog(reqUser.id, reqUser.name, 'COURSE_TEACHERS_ASSIGNED', `Assigned teachers to ${course.titleAm}`, course.id);
    repo.save();
    res.json({ success: true, course });
  });

  router.patch('/courses/:id', requireCourseAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const course = repo.data.courses.find((c) => c.id === req.params.id);
    if (!course) return res.status(404).json({ success: false, message: 'Course not found' });
    const body = req.body || {};
    if (body.coverImage !== undefined && body.coverImage !== '' && !isSafeUrl(String(body.coverImage))) {
      return res.status(400).json({ success: false, message: 'Invalid coverImage URL' });
    }
    const fields: (keyof Course)[] = [
      'title',
      'titleAm',
      'titleOm',
      'description',
      'descriptionAm',
      'descriptionOm',
      'category',
      'level',
      'coverImage',
      'academicYearId',
      'termId',
      'enrollmentMode',
    ];
    fields.forEach((f) => {
      if (body[f] !== undefined) (course as any)[f] = body[f];
    });
    if (body.durationWeeks !== undefined) course.durationWeeks = Number(body.durationWeeks);
    if (body.capacity !== undefined) course.capacity = Number(body.capacity);

    addAuditLog(reqUser.id, reqUser.name, 'COURSE_UPDATED', `Updated course: ${course.titleAm}`, course.id);
    repo.save();
    res.json({ success: true, course });
  });

  router.delete('/courses/:id', requireCourseAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const index = repo.data.courses.findIndex((c) => c.id === req.params.id);
    if (index === -1) return res.status(404).json({ success: false, message: 'Course not found' });
    const deleted = repo.data.courses.splice(index, 1)[0];
    repo.data.modules = repo.data.modules.filter((m) => m.courseId !== deleted.id);
    repo.data.lessons = repo.data.lessons.filter((l) => l.courseId !== deleted.id);
    addAuditLog(reqUser.id, reqUser.name, 'COURSE_DELETED', `Deleted course: ${deleted.titleAm}`, deleted.id);
    repo.save();
    res.json({ success: true, message: 'Course deleted successfully' });
  });

  router.get('/courses/:id/report', requireCourseAdmin, (req, res) => {
    const course = repo.data.courses.find((c) => c.id === req.params.id);
    if (!course) return res.status(404).json({ success: false, message: 'Course not found' });
    const enrollments = repo.data.enrollments.filter((e) => e.courseId === course.id);
    const attempts = repo.data.examAttempts.filter((a) => a.courseId === course.id);
    const attSessions = repo.data.attendanceSessions.filter((s) => s.courseId === course.id);

    const avgCompletion = enrollments.length
      ? Math.round(enrollments.reduce((acc, e) => acc + e.progressPercent, 0) / enrollments.length)
      : 0;
    const avgScore = attempts.length
      ? Math.round(
          attempts.reduce((acc, a) => acc + (a.maxScore > 0 ? (a.score / a.maxScore) * 100 : 0), 0) / attempts.length
        )
      : 0;

    let presentTotal = 0;
    let recordTotal = 0;
    attSessions.forEach((s) =>
      s.records.forEach((r) => {
        recordTotal++;
        if (r.status === 'PRESENT' || r.status === 'LATE') presentTotal++;
      })
    );
    const attendanceRate = recordTotal > 0 ? Math.round((presentTotal / recordTotal) * 100) : 100;

    res.json({
      success: true,
      report: {
        courseId: course.id,
        enrolledCount: enrollments.filter((e) => e.status === 'ENROLLED' || e.status === 'COMPLETED').length,
        completedCount: enrollments.filter((e) => e.status === 'COMPLETED').length,
        waitlistedCount: enrollments.filter((e) => e.status === 'WAITLISTED').length,
        pendingJoinCount: enrollments.filter((e) => e.status === 'PENDING_JOIN').length,
        avgCompletionPercent: avgCompletion,
        avgAssessmentScorePercent: avgScore,
        attendanceRatePercent: attendanceRate,
        assessmentsSubmitted: attempts.length,
      },
    });
  });

  // ================= MODULES & LESSONS (WITH REORDER) =================
  router.get('/courses/:id/modules', (req, res) => {
    const course = repo.data.courses.find((c) => c.id === req.params.id);
    if (!course) return res.status(404).json({ success: false, message: 'Course not found' });
    const caller = getRequestUser(req);
    const canSeeUnpublished = ['COURSE_ADMIN', 'SYSTEM_ADMIN', 'TEACHER'].includes(caller.role);
    if (!course.isPublished && !canSeeUnpublished) {
      return res.status(403).json({ success: false, message: 'This course is not published yet.' });
    }
    const courseModules = repo.data.modules
      .filter((m) => m.courseId === req.params.id)
      .sort((a, b) => a.orderIndex - b.orderIndex);
    res.json({ success: true, modules: courseModules });
  });

  router.post('/courses/:id/modules', requireCourseAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const { title, titleAm, titleOm, description } = req.body || {};
    const existingMods = repo.data.modules.filter((m) => m.courseId === req.params.id);
    const newMod: CourseModule = {
      id: `mod-${Date.now()}`,
      courseId: req.params.id,
      title: title || titleAm || `Module ${existingMods.length + 1}`,
      titleAm: titleAm || `ምዕራፍ ${existingMods.length + 1}`,
      titleOm: titleOm || title || `Boqonnaa ${existingMods.length + 1}`,
      description: description || '',
      orderIndex: existingMods.length + 1,
    };
    repo.data.modules.push(newMod);
    const course = repo.data.courses.find((c) => c.id === req.params.id);
    if (course) course.modulesCount = existingMods.length + 1;
    addAuditLog(reqUser.id, reqUser.name, 'MODULE_CREATED', `Added module "${newMod.titleAm}"`, newMod.id);
    repo.save();
    res.status(201).json({ success: true, module: newMod });
  });

  router.post('/courses/:id/modules/reorder', requireCourseAdmin, (req, res) => {
    const { orderedModuleIds } = req.body || {};
    if (!Array.isArray(orderedModuleIds)) return res.status(400).json({ success: false, message: 'orderedModuleIds required' });
    orderedModuleIds.forEach((modId: string, idx: number) => {
      const m = repo.data.modules.find((mod) => mod.id === modId && mod.courseId === req.params.id);
      if (m) m.orderIndex = idx + 1;
    });
    repo.save();
    res.json({
      success: true,
      modules: repo.data.modules.filter((m) => m.courseId === req.params.id).sort((a, b) => a.orderIndex - b.orderIndex),
    });
  });

  router.patch('/courses/:courseId/modules/:moduleId', requireCourseAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const mod = repo.data.modules.find((m) => m.courseId === req.params.courseId && m.id === req.params.moduleId);
    if (!mod) return res.status(404).json({ success: false, message: 'Module not found' });
    const { title, titleAm, titleOm, description } = req.body || {};
    if (title !== undefined) mod.title = title;
    if (titleAm !== undefined) mod.titleAm = titleAm;
    if (titleOm !== undefined) mod.titleOm = titleOm;
    if (description !== undefined) mod.description = description;
    repo.data.lessons.forEach((l) => {
      if (l.moduleId === mod.id) {
        l.moduleTitle = mod.title;
        l.moduleTitleAm = mod.titleAm;
        l.moduleTitleOm = mod.titleOm;
      }
    });
    addAuditLog(reqUser.id, reqUser.name, 'MODULE_UPDATED', `Updated module: ${mod.titleAm}`, mod.id);
    repo.save();
    res.json({ success: true, module: mod });
  });

  router.delete('/courses/:courseId/modules/:moduleId', requireCourseAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const idx = repo.data.modules.findIndex((m) => m.courseId === req.params.courseId && m.id === req.params.moduleId);
    if (idx === -1) return res.status(404).json({ success: false, message: 'Module not found' });
    const deleted = repo.data.modules.splice(idx, 1)[0];
    const course = repo.data.courses.find((c) => c.id === req.params.courseId);
    if (course) {
      course.modulesCount = repo.data.modules.filter((m) => m.courseId === req.params.courseId).length;
    }
    addAuditLog(reqUser.id, reqUser.name, 'MODULE_DELETED', `Deleted module: ${deleted.titleAm}`, deleted.id);
    repo.save();
    res.json({ success: true, message: 'Module deleted' });
  });

  router.get('/courses/:id/lessons', (req, res) => {
    const course = repo.data.courses.find((c) => c.id === req.params.id);
    if (!course) return res.status(404).json({ success: false, message: 'Course not found' });
    const caller = getRequestUser(req);
    const canSeeUnpublished = ['COURSE_ADMIN', 'SYSTEM_ADMIN', 'TEACHER'].includes(caller.role);
    if (!course.isPublished && !canSeeUnpublished) {
      return res.status(403).json({ success: false, message: 'This course is not published yet.' });
    }
    const courseLessons = repo.data.lessons
      .filter((l) => l.courseId === req.params.id)
      .sort((a, b) => a.orderIndex - b.orderIndex);
    res.json({ success: true, lessons: courseLessons });
  });

  router.get('/lessons/library', requireAuth, (req, res) => {
    const publishedIds = new Set(repo.data.courses.filter((c) => c.isPublished).map((c) => c.id));
    const caller = (req as any).user;
    const isStaff = ['COURSE_ADMIN', 'SYSTEM_ADMIN', 'TEACHER'].includes(caller.role);
    const items = repo.data.lessons.filter((l) => isStaff || publishedIds.has(l.courseId));
    res.json({ success: true, lessons: items });
  });

  router.post('/courses/:id/lessons', requireTeacher, (req, res) => {
    const reqUser = (req as any).user;
    const body = req.body || {};
    if (body.videoUrl && !isSafeUrl(String(body.videoUrl))) {
      return res.status(400).json({ success: false, message: 'Invalid videoUrl' });
    }
    if (body.documentUrl && !isSafeUrl(String(body.documentUrl))) {
      return res.status(400).json({ success: false, message: 'Invalid documentUrl' });
    }
    const targetMod = repo.data.modules.find((m) => m.id === body.moduleId) || repo.data.modules.find((m) => m.courseId === req.params.id);
    const newLesson: Lesson = {
      id: `les-${Date.now()}`,
      courseId: req.params.id,
      moduleId: targetMod?.id || body.moduleId || 'mod-1',
      moduleTitle: targetMod?.title || body.moduleTitle || 'Module 1',
      moduleTitleAm: targetMod?.titleAm || body.moduleTitleAm || 'ምዕራፍ ፩',
      moduleTitleOm: targetMod?.titleOm || 'Boqonnaa 1',
      title: body.title || body.titleAm || 'New Lesson',
      titleAm: body.titleAm || 'አዲስ ትምህርት',
      titleOm: body.titleOm || body.title || 'Barnoota Haaraa',
      contentType: body.contentType || 'TEXT',
      videoUrl: body.videoUrl,
      documentUrl: body.documentUrl,
      documentFileId: body.documentFileId,
      documentName: body.documentName,
      resources: Array.isArray(body.resources) ? body.resources : [],
      contentBody: body.contentBody,
      durationMinutes: Number(body.durationMinutes) || 30,
      orderIndex: repo.data.lessons.filter((l) => l.courseId === req.params.id).length + 1,
    };
    repo.data.lessons.push(newLesson);
    const course = repo.data.courses.find((c) => c.id === req.params.id);
    if (course) {
      course.lessonsCount = repo.data.lessons.filter((l) => l.courseId === course.id).length;
    }
    addAuditLog(reqUser.id, reqUser.name, 'LESSON_CREATED', `Added lesson "${newLesson.titleAm}"`, newLesson.id);
    repo.save();
    res.status(201).json({ success: true, lesson: newLesson });
  });

  router.post('/courses/:id/lessons/reorder', requireTeacher, (req, res) => {
    const { orderedLessonIds } = req.body || {};
    if (!Array.isArray(orderedLessonIds)) return res.status(400).json({ success: false, message: 'orderedLessonIds required' });
    orderedLessonIds.forEach((lesId: string, idx: number) => {
      const l = repo.data.lessons.find((les) => les.id === lesId && les.courseId === req.params.id);
      if (l) l.orderIndex = idx + 1;
    });
    repo.save();
    res.json({
      success: true,
      lessons: repo.data.lessons.filter((l) => l.courseId === req.params.id).sort((a, b) => a.orderIndex - b.orderIndex),
    });
  });

  router.patch('/courses/:courseId/lessons/:lessonId', requireTeacher, (req, res) => {
    const reqUser = (req as any).user;
    const lesson = repo.data.lessons.find((l) => l.courseId === req.params.courseId && l.id === req.params.lessonId);
    if (!lesson) return res.status(404).json({ success: false, message: 'Lesson not found' });
    const body = req.body || {};
    if (body.videoUrl !== undefined && body.videoUrl !== '' && !isSafeUrl(String(body.videoUrl))) {
      return res.status(400).json({ success: false, message: 'Invalid videoUrl' });
    }
    if (body.documentUrl !== undefined && body.documentUrl !== '' && !isSafeUrl(String(body.documentUrl))) {
      return res.status(400).json({ success: false, message: 'Invalid documentUrl' });
    }
    if (body.moduleId !== undefined) {
      lesson.moduleId = body.moduleId;
      const mod = repo.data.modules.find((m) => m.id === body.moduleId);
      if (mod) {
        lesson.moduleTitle = mod.title;
        lesson.moduleTitleAm = mod.titleAm;
        lesson.moduleTitleOm = mod.titleOm;
      }
    }
    ['title', 'titleAm', 'titleOm', 'contentType', 'videoUrl', 'documentUrl', 'documentFileId', 'documentName', 'contentBody'].forEach(
      (f) => {
        if (body[f] !== undefined) (lesson as any)[f] = body[f];
      }
    );
    if (Array.isArray(body.resources)) lesson.resources = body.resources;
    if (body.durationMinutes !== undefined) lesson.durationMinutes = Number(body.durationMinutes);
    addAuditLog(reqUser.id, reqUser.name, 'LESSON_UPDATED', `Updated lesson "${lesson.titleAm}"`, lesson.id);
    repo.save();
    res.json({ success: true, lesson });
  });

  router.delete('/courses/:courseId/lessons/:lessonId', requireTeacher, (req, res) => {
    const reqUser = (req as any).user;
    const index = repo.data.lessons.findIndex((l) => l.courseId === req.params.courseId && l.id === req.params.lessonId);
    if (index === -1) return res.status(404).json({ success: false, message: 'Lesson not found' });
    const deleted = repo.data.lessons.splice(index, 1)[0];
    const course = repo.data.courses.find((c) => c.id === req.params.courseId);
    if (course) {
      course.lessonsCount = repo.data.lessons.filter((l) => l.courseId === course.id).length;
    }
    addAuditLog(reqUser.id, reqUser.name, 'LESSON_DELETED', `Deleted lesson: ${deleted.titleAm}`, deleted.id);
    repo.save();
    res.json({ success: true, message: 'Lesson deleted successfully' });
  });

  // ================= ENROLLMENTS, RESUME POSITIONS & PRIVATE NOTES =================
  router.get('/enrollments/my', requireAuth, (req, res) => {
    const reqUser = (req as any).user;
    res.json({
      success: true,
      enrollments: repo.data.enrollments.filter((e) => e.studentId === reqUser.id),
    });
  });

  router.post('/enrollments', requireAuth, async (req, res) => {
    const reqUser = (req as any).user;
    const { courseId } = req.body || {};
    if (!courseId) return res.status(400).json({ success: false, message: 'courseId required' });
    try {
      const enrollment = await repo.enrollStudentTransactional(reqUser.id, courseId);
      addAuditLog(reqUser.id, reqUser.name, 'COURSE_ENROLLED', `Enrollment status=${enrollment.status} in ${courseId}`, courseId);
      repo.save();
      res.status(201).json({ success: true, enrollment });
    } catch (err) {
      return res.status(404).json({ success: false, message: err instanceof Error ? err.message : 'Enrollment failed' });
    }
  });

  router.get('/admin/enrollments', requireTeacher, (req, res) => {
    const courseId = req.query.courseId ? String(req.query.courseId) : undefined;
    const items = courseId ? repo.data.enrollments.filter((e) => e.courseId === courseId) : repo.data.enrollments;
    res.json({ success: true, enrollments: items });
  });

  router.post('/admin/enrollments/bulk', requireCourseAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const { courseId, cohort, studentIds, emails } = req.body || {};
    if (!courseId) return res.status(400).json({ success: false, message: 'courseId required' });

    const targets = repo.data.users.filter((u) => {
      if (u.role !== 'STUDENT' || u.status !== 'ACTIVE') return false;
      if (Array.isArray(studentIds) && studentIds.includes(u.id)) return true;
      if (cohort && u.cohort === cohort) return true;
      if (Array.isArray(emails) && emails.some((em: string) => em.toLowerCase().trim() === u.email.toLowerCase())) return true;
      return false;
    });

    let added = 0;
    targets.forEach((stu) => {
      if (!repo.data.enrollments.some((e) => e.studentId === stu.id && e.courseId === courseId)) {
        repo.data.enrollments.push({
          id: `enr-${Date.now()}-${crypto.randomInt(100, 999)}`,
          studentId: stu.id,
          courseId,
          status: 'ENROLLED',
          progressPercent: 0,
          completedLessonIds: [],
          lessonPositions: {},
          enrolledAt: new Date().toISOString(),
        });
        added++;
      }
    });
    addAuditLog(reqUser.id, reqUser.name, 'BULK_ENROLLMENT', `Enrolled ${added} students into ${courseId}`, courseId);
    repo.save();
    res.json({ success: true, added });
  });

  router.patch('/admin/enrollments/:id', requireCourseAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const enr = repo.data.enrollments.find((e) => e.id === req.params.id);
    if (!enr) return res.status(404).json({ success: false, message: 'Enrollment not found' });
    const { status } = req.body || {};
    if (['ENROLLED', 'COMPLETED', 'WAITLISTED', 'PENDING_JOIN'].includes(status)) {
      enr.status = status;
    }
    addAuditLog(reqUser.id, reqUser.name, 'ENROLLMENT_UPDATED', `Set enrollment ${enr.id} status=${enr.status}`, enr.id);
    repo.save();
    res.json({ success: true, enrollment: enr });
  });

  router.post('/enrollments/:courseId/complete-lesson', requireAuth, (req, res) => {
    const reqUser = (req as any).user;
    const { lessonId } = req.body || {};
    const course = repo.data.courses.find((c) => c.id === req.params.courseId);
    if (!course) return res.status(404).json({ success: false, message: 'Course not found' });

    const courseLessons = repo.data.lessons.filter((l) => l.courseId === req.params.courseId);
    if (lessonId && !courseLessons.some((l) => l.id === lessonId)) {
      return res.status(400).json({ success: false, message: 'Lesson does not belong to this course' });
    }

    let enr = repo.data.enrollments.find((e) => e.studentId === reqUser.id && e.courseId === req.params.courseId);
    if (!enr) {
      if (course.enrollmentMode === 'APPROVAL_REQUIRED') {
        return res.status(403).json({ success: false, message: 'Course enrollment approval is required first' });
      }
      enr = {
        id: `${reqUser.id}_${req.params.courseId}`,
        studentId: reqUser.id,
        courseId: req.params.courseId,
        status: 'ENROLLED',
        progressPercent: 0,
        completedLessonIds: [],
        lessonPositions: {},
        enrolledAt: new Date().toISOString(),
      };
      repo.data.enrollments.push(enr);
    } else if (enr.status !== 'ENROLLED' && enr.status !== 'COMPLETED') {
      return res.status(403).json({
        success: false,
        message: 'Enrollment must be active (ENROLLED) to record lesson completion',
      });
    }

    if (lessonId && !enr.completedLessonIds.includes(lessonId)) {
      enr.completedLessonIds.push(lessonId);
    }
    const total = courseLessons.length || 1;
    enr.progressPercent = Math.min(100, Math.round((enr.completedLessonIds.length / total) * 100));
    if (enr.progressPercent === 100) enr.status = 'COMPLETED';

    recordStudentActivity(reqUser.id);
    const newlyUnlocked = evaluateStudentAchievements(reqUser.id, reqUser.name);
    repo.save();
    res.json({ success: true, enrollment: enr, newlyUnlocked });
  });

  router.put('/enrollments/:courseId/lesson-position', requireAuth, (req, res) => {
    const reqUser = (req as any).user;
    const { lessonId, positionSeconds, scrollPercent } = req.body || {};
    if (!lessonId) return res.status(400).json({ success: false, message: 'lessonId required' });
    const lessonExists = repo.data.lessons.some((l) => l.id === lessonId && l.courseId === req.params.courseId);
    if (!lessonExists) {
      return res.status(400).json({ success: false, message: 'Lesson does not belong to this course' });
    }
    const enr = repo.data.enrollments.find((e) => e.studentId === reqUser.id && e.courseId === req.params.courseId);
    if (!enr) return res.status(404).json({ success: false, message: 'Enrollment not found' });
    enr.lessonPositions = enr.lessonPositions || {};
    enr.lessonPositions[lessonId] = {
      positionSeconds: Math.max(0, Number(positionSeconds) || 0),
      scrollPercent: Math.max(0, Math.min(100, Number(scrollPercent) || 0)),
      lastAccessedAt: new Date().toISOString(),
    };
    repo.save();
    res.json({ success: true, enrollment: enr });
  });

  // Private Student Notes per Lesson
  router.get('/lesson-notes/course/:courseId', requireAuth, (req, res) => {
    const reqUser = (req as any).user;
    const notes = repo.data.lessonNotes.filter(
      (n) => n.studentId === reqUser.id && n.courseId === req.params.courseId
    );
    res.json({ success: true, notes });
  });

  router.put('/lesson-notes/:lessonId', requireAuth, (req, res) => {
    const reqUser = (req as any).user;
    const { courseId, content } = req.body || {};
    let note = repo.data.lessonNotes.find((n) => n.studentId === reqUser.id && n.lessonId === req.params.lessonId);
    if (!note) {
      note = {
        id: `note-${Date.now()}`,
        studentId: reqUser.id,
        courseId: String(courseId || ''),
        lessonId: req.params.lessonId,
        content: String(content || '').slice(0, 5000),
        updatedAt: new Date().toISOString(),
      };
      repo.data.lessonNotes.push(note);
    } else {
      note.content = String(content || '').slice(0, 5000);
      note.updatedAt = new Date().toISOString();
    }
    repo.save();
    res.json({ success: true, note });
  });

  // ================= ASSESSMENTS, AUTOSAVE DRAFTS & RUBRIC GRADING =================
  router.get('/assessments/course/:courseId', (req, res) => {
    const caller = getRequestUser(req);
    const courseAssessments = repo.data.assessments.filter((a) => a.courseId === req.params.courseId);
    const isPrivileged = ['TEACHER', 'COURSE_ADMIN', 'SYSTEM_ADMIN'].includes(caller.role);
    if (isPrivileged) {
      return res.json({ success: true, assessments: courseAssessments });
    }
    const safeAssessments = courseAssessments.map((asm) => ({
      ...asm,
      questions: asm.questions.map((q) => {
        const { correctOptionIndex: _c, correctAnswerText: _a, ...safeQ } = q;
        return safeQ;
      }),
    }));
    res.json({ success: true, assessments: safeAssessments });
  });

  router.get('/assessments/:id', (req, res) => {
    const caller = getRequestUser(req);
    const assessment = repo.data.assessments.find((a) => a.id === req.params.id);
    if (!assessment) return res.status(404).json({ success: false, message: 'Assessment not found' });
    const isPrivileged = ['TEACHER', 'COURSE_ADMIN', 'SYSTEM_ADMIN'].includes(caller.role);
    if (isPrivileged) return res.json({ success: true, assessment });

    let qs = assessment.questions.map((q) => {
      const { correctOptionIndex: _c, correctAnswerText: _a, ...safeQ } = q;
      return safeQ;
    });
    if (assessment.shuffleQuestions) {
      // Deterministic shuffle per student+assessment so refresh doesn't scramble mid-attempt!
      qs = [...qs].sort((a, b) => {
        const ha = crypto.createHash('md5').update(`${caller.id}:${assessment.id}:${a.id}`).digest('hex');
        const hb = crypto.createHash('md5').update(`${caller.id}:${assessment.id}:${b.id}`).digest('hex');
        return ha.localeCompare(hb);
      });
    }
    res.json({ success: true, assessment: { ...assessment, questions: qs } });
  });

  router.post('/assessments', requireTeacher, (req, res) => {
    const reqUser = (req as any).user;
    const body = req.body || {};
    const newAssessment: Assessment = {
      id: `${body.type === 'EXAM' ? 'exam' : 'quiz'}-${Date.now()}`,
      courseId: body.courseId || 'course-1',
      title: body.title || body.titleAm || 'New Spiritual Assessment',
      titleAm: body.titleAm || 'አዲስ ምዘና / ፈተና',
      titleOm: body.titleOm || body.title || 'Qormaata Haaraa',
      type: body.type || 'QUIZ',
      timeLimitMinutes: Number(body.timeLimitMinutes) || 20,
      passingScore: Number(body.passingScore) || 70,
      shuffleQuestions: Boolean(body.shuffleQuestions),
      maxAttempts: Number(body.maxAttempts) || 1,
      availableFrom: body.availableFrom || undefined,
      availableUntil: body.availableUntil || undefined,
      allowStudentReview: body.allowStudentReview !== undefined ? Boolean(body.allowStudentReview) : true,
      questions: Array.isArray(body.questions) ? body.questions : [],
    };
    repo.data.assessments.push(newAssessment);
    addAuditLog(reqUser.id, reqUser.name, 'ASSESSMENT_CREATED', `Created ${newAssessment.type}: ${newAssessment.titleAm}`, newAssessment.id);
    repo.save();
    res.status(201).json({ success: true, assessment: newAssessment });
  });

  router.patch('/assessments/:id', requireTeacher, (req, res) => {
    const reqUser = (req as any).user;
    const asm = repo.data.assessments.find((a) => a.id === req.params.id);
    if (!asm) return res.status(404).json({ success: false, message: 'Assessment not found' });
    const body = req.body || {};
    ['title', 'titleAm', 'titleOm', 'type', 'availableFrom', 'availableUntil'].forEach((f) => {
      if (body[f] !== undefined) (asm as any)[f] = body[f];
    });
    if (body.timeLimitMinutes !== undefined) asm.timeLimitMinutes = Number(body.timeLimitMinutes);
    if (body.passingScore !== undefined) asm.passingScore = Number(body.passingScore);
    if (body.shuffleQuestions !== undefined) asm.shuffleQuestions = Boolean(body.shuffleQuestions);
    if (body.maxAttempts !== undefined) asm.maxAttempts = Math.max(1, Number(body.maxAttempts));
    if (body.allowStudentReview !== undefined) asm.allowStudentReview = Boolean(body.allowStudentReview);
    addAuditLog(reqUser.id, reqUser.name, 'ASSESSMENT_UPDATED', `Updated assessment: ${asm.titleAm}`, asm.id);
    repo.save();
    res.json({ success: true, assessment: asm });
  });

  router.post('/assessments/:id/questions', requireTeacher, (req, res) => {
    const reqUser = (req as any).user;
    const assessment = repo.data.assessments.find((a) => a.id === req.params.id);
    if (!assessment) return res.status(404).json({ success: false, message: 'Assessment not found' });
    const b = req.body || {};
    const newQuestion: AssessmentQuestion = {
      id: `q-${Date.now()}`,
      prompt: b.prompt || b.promptAm || 'New Question',
      promptAm: b.promptAm || 'አዲስ ጥያቄ',
      promptOm: b.promptOm || b.prompt || 'Gaaffii Haaraa',
      type: b.type || 'MULTIPLE_CHOICE',
      options: b.options || ['Option A', 'Option B', 'Option C'],
      optionsAm: b.optionsAm || b.options || ['ምርጫ ሀ', 'ምርጫ ለ', 'ምርጫ ሐ'],
      optionsOm: b.optionsOm || b.options,
      correctOptionIndex: b.correctOptionIndex !== undefined ? Number(b.correctOptionIndex) : 0,
      correctAnswerText: b.correctAnswerText,
      rubric: b.rubric,
      points: Number(b.points) || 10,
    };
    assessment.questions.push(newQuestion);
    addAuditLog(reqUser.id, reqUser.name, 'QUESTION_ADDED', `Added question to ${assessment.titleAm}`, assessment.id);
    repo.save();
    res.status(201).json({ success: true, question: newQuestion, assessment });
  });

  router.delete('/assessments/:id/questions/:qId', requireTeacher, (req, res) => {
    const reqUser = (req as any).user;
    const assessment = repo.data.assessments.find((a) => a.id === req.params.id);
    if (!assessment) return res.status(404).json({ success: false, message: 'Assessment not found' });
    const qIdx = assessment.questions.findIndex((q) => q.id === req.params.qId);
    if (qIdx === -1) return res.status(404).json({ success: false, message: 'Question not found' });
    assessment.questions.splice(qIdx, 1);
    addAuditLog(reqUser.id, reqUser.name, 'QUESTION_DELETED', `Removed question from ${assessment.titleAm}`, assessment.id);
    repo.save();
    res.json({ success: true, assessment });
  });

  router.delete('/assessments/:id', requireTeacher, (req, res) => {
    const reqUser = (req as any).user;
    const index = repo.data.assessments.findIndex((a) => a.id === req.params.id);
    if (index === -1) return res.status(404).json({ success: false, message: 'Assessment not found' });
    const deleted = repo.data.assessments.splice(index, 1)[0];
    addAuditLog(reqUser.id, reqUser.name, 'ASSESSMENT_DELETED', `Deleted assessment: ${deleted.titleAm}`, deleted.id);
    repo.save();
    res.json({ success: true, message: 'Assessment deleted successfully' });
  });

  // Assessment autosave & resume after page refresh
  router.get('/assessments/:id/draft', requireAuth, (req, res) => {
    const reqUser = (req as any).user;
    const draft = repo.data.examDrafts.find(
      (d) => d.studentId === reqUser.id && d.assessmentId === req.params.id
    );
    res.json({ success: true, draft: draft || null });
  });

  router.put('/assessments/:id/draft', requireAuth, (req, res) => {
    const reqUser = (req as any).user;
    const { answers } = req.body || {};
    let draft = repo.data.examDrafts.find(
      (d) => d.studentId === reqUser.id && d.assessmentId === req.params.id
    );
    if (!draft) {
      draft = {
        id: `draft-${reqUser.id}-${req.params.id}`,
        studentId: reqUser.id,
        assessmentId: req.params.id,
        answers: answers || {},
        startedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      repo.data.examDrafts.push(draft);
    } else {
      draft.answers = answers || {};
      draft.updatedAt = new Date().toISOString();
    }
    repo.save();
    res.json({ success: true, draft });
  });

  router.post('/assessments/:id/submit', requireAuth, async (req, res) => {
    const reqUser = (req as any).user;
    const assessment = repo.data.assessments.find((a) => a.id === req.params.id);
    if (!assessment) return res.status(404).json({ success: false, message: 'Assessment not found' });

    const nowMs = Date.now();
    if (assessment.availableFrom && new Date(assessment.availableFrom).getTime() > nowMs) {
      return res.status(403).json({ success: false, message: 'Assessment window has not opened yet.' });
    }
    if (assessment.availableUntil && new Date(assessment.availableUntil).getTime() < nowMs) {
      return res.status(403).json({ success: false, message: 'Assessment availability window has closed.' });
    }

    const { answers } = req.body || {};
    let score = 0;
    let maxScore = 0;
    let needsManualGrading = false;
    const questionScores: Record<string, number> = {};

    assessment.questions.forEach((q) => {
      maxScore += q.points;
      const studentAnswer = answers?.[q.id];
      if (q.type === 'MULTIPLE_CHOICE' || q.type === 'TRUE_FALSE') {
        const pts = Number(studentAnswer) === q.correctOptionIndex ? q.points : 0;
        questionScores[q.id] = pts;
        score += pts;
      } else if (q.type === 'SHORT_ANSWER') {
        needsManualGrading = true;
        const pts = studentAnswer && String(studentAnswer).trim().length > 5 ? Math.round(q.points * 0.7) : 0;
        questionScores[q.id] = pts;
        score += pts;
      } else if (q.type === 'ESSAY') {
        needsManualGrading = true;
        questionScores[q.id] = 0;
      }
    });

    const percent = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;
    const course = repo.data.courses.find((c) => c.id === assessment.courseId);
    const passMark = course?.gradingPolicy?.passMarkPercent ?? assessment.passingScore;
    const passed = percent >= passMark;

    const attempt: ExamAttempt = {
      id: `att-${Date.now()}-${crypto.randomInt(100, 999)}`,
      studentId: reqUser.id,
      studentName: `${reqUser.name} (${reqUser.baptismalName || 'Student'})`,
      assessmentId: assessment.id,
      assessmentTitle: assessment.title,
      assessmentTitleAm: assessment.titleAm,
      courseId: assessment.courseId,
      academicYearId: course?.academicYearId,
      score,
      maxScore,
      passed,
      needsManualGrading,
      gradesReleased: !needsManualGrading,
      submittedAt: new Date().toISOString(),
      answers: answers || {},
      questionScores,
      teacherFeedback: needsManualGrading
        ? 'በመምህር እርማት ላይ (Awaiting teacher rubric grading)'
        : passed
        ? 'እንኳን ደስ አለዎት! ምዘናውን አልፈዋል።'
        : 'እንደገና እንዲከልሱ ይመከራል።',
    };

    try {
      await repo.submitExamAttemptTransactional(attempt, assessment.maxAttempts || 1);
      // Clear autosaved draft upon submission
      repo.data.examDrafts = repo.data.examDrafts.filter(
        (d) => !(d.studentId === reqUser.id && d.assessmentId === assessment.id)
      );
      addAuditLog(reqUser.id, reqUser.name, 'ASSESSMENT_SUBMITTED', `Submitted ${assessment.titleAm} (${score}/${maxScore})`, attempt.id);
      recordStudentActivity(reqUser.id);
      evaluateStudentAchievements(reqUser.id, reqUser.name);
      repo.save();
      res.json({ success: true, attempt });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Submission error';
      if (msg === 'MAX_ATTEMPTS_REACHED') {
        return res.status(409).json({
          success: false,
          code: 'MAX_ATTEMPTS_REACHED',
          message: 'Maximum attempt limit reached for this assessment.',
        });
      }
      return res.status(500).json({ success: false, message: msg });
    }
  });

  // Grades & Teacher-Gated Answer Review + Academic Year Report Card
  router.get('/grades/my', requireAuth, (req, res) => {
    const reqUser = (req as any).user;
    const myGrades = repo.data.examAttempts
      .filter((a) => a.studentId === reqUser.id)
      .map((att) => {
        const asm = repo.data.assessments.find((x) => x.id === att.assessmentId);
        const course = repo.data.courses.find((c) => c.id === att.courseId);
        const allowReview =
          att.gradesReleased !== false &&
          (asm?.allowStudentReview ?? true) &&
          (course?.gradingPolicy?.allowStudentAnswerReview ?? true);
        if (!allowReview) {
          return { ...att, answers: {}, reviewRestricted: true };
        }
        return {
          ...att,
          reviewRestricted: false,
          reviewDetails: asm?.questions.map((q) => ({
            id: q.id,
            prompt: q.prompt,
            promptAm: q.promptAm,
            promptOm: q.promptOm,
            studentAnswer: att.answers?.[q.id],
            correctOptionIndex: q.correctOptionIndex,
            correctAnswerText: q.correctAnswerText,
            points: q.points,
            earnedPoints: att.questionScores?.[q.id],
          })),
        };
      });
    res.json({ success: true, grades: myGrades });
  });

  router.get('/grades/report-card', requireAuth, (req, res) => {
    const reqUser = (req as any).user;
    const yearId = req.query.academicYearId ? String(req.query.academicYearId) : undefined;
    const myGrades = repo.data.examAttempts.filter(
      (a) => a.studentId === reqUser.id && (!yearId || a.academicYearId === yearId)
    );
    const enrolledCourses = repo.data.enrollments
      .filter((e) => e.studentId === reqUser.id)
      .map((e) => {
        const c = repo.data.courses.find((crs) => crs.id === e.courseId);
        const cGrades = myGrades.filter((g) => g.courseId === e.courseId);
        const avg = cGrades.length
          ? Math.round(
              cGrades.reduce((acc, g) => acc + (g.maxScore > 0 ? (g.score / g.maxScore) * 100 : 0), 0) / cGrades.length
            )
          : null;
        return {
          courseId: e.courseId,
          courseTitle: c?.title || e.courseId,
          courseTitleAm: c?.titleAm || e.courseId,
          courseTitleOm: c?.titleOm,
          progressPercent: e.progressPercent,
          status: e.status,
          averagePercent: avg,
          assessmentsCount: cGrades.length,
        };
      });
    res.json({
      success: true,
      student: { name: reqUser.name, baptismalName: reqUser.baptismalName, cohort: reqUser.cohort, studentCode: reqUser.studentCode },
      academicYears: repo.data.academicYears,
      courses: enrolledCourses,
    });
  });

  router.get('/grades/all', requireTeacher, (req, res) => {
    res.json({ success: true, grades: repo.data.examAttempts });
  });

  router.patch('/grades/:attemptId', requireTeacher, (req, res) => {
    const reqUser = (req as any).user;
    const attempt = repo.data.examAttempts.find((a) => a.id === req.params.attemptId);
    if (!attempt) return res.status(404).json({ success: false, message: 'Submission not found' });

    const { score, teacherFeedback, questionScores, releaseNow } = req.body || {};
    if (questionScores && typeof questionScores === 'object') {
      attempt.questionScores = { ...(attempt.questionScores || {}), ...questionScores };
      const sum = Object.values(attempt.questionScores || {}).reduce((acc, v) => acc + Number(v || 0), 0);
      attempt.score = Math.max(0, Math.min(attempt.maxScore, sum));
    } else if (score !== undefined) {
      attempt.score = Math.max(0, Math.min(attempt.maxScore, Number(score)));
    }
    const asm = repo.data.assessments.find((a) => a.id === attempt.assessmentId);
    const passingScore = asm?.passingScore ?? 70;
    const pct = attempt.maxScore > 0 ? Math.round((attempt.score / attempt.maxScore) * 100) : 0;
    attempt.passed = pct >= passingScore;
    attempt.needsManualGrading = false;
    attempt.gradedBy = reqUser.name;
    attempt.gradedAt = new Date().toISOString();
    if (teacherFeedback !== undefined) attempt.teacherFeedback = String(teacherFeedback);
    if (releaseNow !== undefined) attempt.gradesReleased = Boolean(releaseNow);

    createNotification(attempt.studentId, {
      type: 'GRADE',
      titleAm: `ውጤት ተመዝግቧል፡ ${attempt.assessmentTitleAm || attempt.assessmentTitle}`,
      titleEn: `Grade Updated: ${attempt.assessmentTitle}`,
      titleOm: `Qabxiin Haaromeera: ${attempt.assessmentTitle}`,
      bodyAm: `${attempt.score}/${attempt.maxScore} (${pct}%)`,
      bodyEn: `Score: ${attempt.score}/${attempt.maxScore} (${pct}%)`,
      bodyOm: `Qabxii: ${attempt.score}/${attempt.maxScore} (${pct}%)`,
      linkTab: 'results',
    });

    addAuditLog(reqUser.id, reqUser.name, 'GRADE_UPDATED', `Graded submission ${attempt.id}: ${attempt.score}/${attempt.maxScore}`, attempt.id);
    repo.save();
    res.json({ success: true, attempt });
  });

  router.post('/grades/release', requireTeacher, (req, res) => {
    const reqUser = (req as any).user;
    const { attemptIds, assessmentId } = req.body || {};
    let released = 0;
    repo.data.examAttempts.forEach((a) => {
      if ((Array.isArray(attemptIds) && attemptIds.includes(a.id)) || (assessmentId && a.assessmentId === assessmentId)) {
        a.gradesReleased = true;
        released++;
      }
    });
    addAuditLog(reqUser.id, reqUser.name, 'GRADES_RELEASED', `Bulk released ${released} grade records`);
    repo.save();
    res.json({ success: true, released });
  });

  // ================= ATTENDANCE & EXCUSE REQUESTS =================
  router.get('/attendance/sessions', requireTeacher, (req, res) => {
    res.json({ success: true, sessions: repo.data.attendanceSessions });
  });

  router.post('/attendance/sessions', requireTeacher, (req, res) => {
    const reqUser = (req as any).user;
    const { courseId, sessionDate, cohort, records } = req.body || {};
    const course = repo.data.courses.find((c) => c.id === courseId);
    const newSession = {
      id: `att-session-${Date.now()}`,
      courseId,
      courseTitle: course ? course.titleAm : 'መንፈሳዊ ክፍል',
      teacherId: reqUser.id,
      sessionDate: sessionDate || new Date().toISOString().split('T')[0],
      cohort: cohort || 'ክፍል ፲ (Grade 10)',
      records: records || [],
    };
    repo.data.attendanceSessions.unshift(newSession);
    addAuditLog(reqUser.id, reqUser.name, 'ATTENDANCE_RECORDED', `Attendance recorded for ${newSession.cohort} on ${newSession.sessionDate}`, newSession.id);
    if (Array.isArray(newSession.records)) {
      newSession.records.forEach((r: any) => {
        if (r.studentId) evaluateStudentAchievements(r.studentId, r.studentName || r.studentId);
      });
    }
    repo.save();
    res.status(201).json({ success: true, session: newSession });
  });

  router.patch('/attendance/sessions/:id', requireTeacher, (req, res) => {
    const reqUser = (req as any).user;
    const session = repo.data.attendanceSessions.find((s) => s.id === req.params.id);
    if (!session) return res.status(404).json({ success: false, message: 'Attendance session not found' });
    const { records, cohort, sessionDate } = req.body || {};
    if (records !== undefined) session.records = records;
    if (cohort !== undefined) session.cohort = cohort;
    if (sessionDate !== undefined) session.sessionDate = sessionDate;
    addAuditLog(reqUser.id, reqUser.name, 'ATTENDANCE_UPDATED', `Updated attendance session ${session.id}`, session.id);
    if (Array.isArray(session.records)) {
      session.records.forEach((r) => {
        if (r.studentId) evaluateStudentAchievements(r.studentId, r.studentName || r.studentId);
      });
    }
    repo.save();
    res.json({ success: true, session });
  });

  router.delete('/attendance/sessions/:id', requireTeacher, (req, res) => {
    const reqUser = (req as any).user;
    const idx = repo.data.attendanceSessions.findIndex((s) => s.id === req.params.id);
    if (idx === -1) return res.status(404).json({ success: false, message: 'Attendance session not found' });
    const deleted = repo.data.attendanceSessions.splice(idx, 1)[0];
    addAuditLog(reqUser.id, reqUser.name, 'ATTENDANCE_DELETED', `Deleted attendance session for ${deleted.sessionDate}`, deleted.id);
    repo.save();
    res.json({ success: true, message: 'Attendance session deleted' });
  });

  router.get('/attendance/my', requireAuth, (req, res) => {
    const reqUser = (req as any).user;
    const myRecords: { date: string; courseId: string; courseTitle: string; status: string; note?: string }[] = [];
    repo.data.attendanceSessions.forEach((s) => {
      const found = s.records.find((r) => r.studentId === reqUser.id);
      if (found) {
        myRecords.push({
          date: s.sessionDate,
          courseId: s.courseId,
          courseTitle: s.courseTitle,
          status: found.status,
          note: found.note,
        });
      }
    });
    const myExcuses = repo.data.attendanceExcuses.filter((e) => e.studentId === reqUser.id);
    res.json({ success: true, records: myRecords, excuses: myExcuses });
  });

  router.get('/attendance/excuses', requireTeacher, (req, res) => {
    res.json({ success: true, excuses: repo.data.attendanceExcuses });
  });

  router.post('/attendance/excuses', requireAuth, (req, res) => {
    const reqUser = (req as any).user;
    const { courseId, sessionDate, reason } = req.body || {};
    if (!courseId || !sessionDate || !reason || String(reason).trim().length < 5) {
      return res.status(400).json({ success: false, message: 'courseId, sessionDate, and detailed reason are required' });
    }
    const course = repo.data.courses.find((c) => c.id === courseId);
    const exc = {
      id: `exc-${Date.now()}`,
      studentId: reqUser.id,
      studentName: reqUser.name,
      courseId: String(courseId),
      courseTitle: course?.titleAm || course?.title || String(courseId),
      sessionDate: String(sessionDate),
      reason: String(reason).trim().slice(0, 1000),
      status: 'PENDING' as const,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    repo.data.attendanceExcuses.unshift(exc);
    addAuditLog(reqUser.id, reqUser.name, 'EXCUSE_SUBMITTED', `Submitted attendance excuse for ${exc.sessionDate}`, exc.id);
    repo.save();
    res.status(201).json({ success: true, excuse: exc });
  });

  router.patch('/attendance/excuses/:id', requireTeacher, (req, res) => {
    const reqUser = (req as any).user;
    const exc = repo.data.attendanceExcuses.find((e) => e.id === req.params.id);
    if (!exc) return res.status(404).json({ success: false, message: 'Excuse request not found' });
    const { status, reviewNote } = req.body || {};
    if (!['APPROVED', 'REJECTED'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Status must be APPROVED or REJECTED' });
    }
    exc.status = status;
    exc.reviewedBy = reqUser.name;
    exc.reviewNote = reviewNote ? String(reviewNote) : '';
    exc.updatedAt = new Date().toISOString();

    if (status === 'APPROVED') {
      const session = repo.data.attendanceSessions.find(
        (s) => s.courseId === exc.courseId && s.sessionDate === exc.sessionDate
      );
      if (session) {
        const rec = session.records.find((r) => r.studentId === exc.studentId);
        if (rec) {
          rec.status = 'EXCUSED';
          rec.note = exc.reason;
        }
      }
    }

    createNotification(exc.studentId, {
      type: 'ATTENDANCE',
      titleAm: `የመቅረት ይቅርታ ጥያቄ፡ ${status}`,
      titleEn: `Absence Excuse ${status}`,
      titleOm: `Gaaffiin Sababa Hafuu: ${status}`,
      bodyAm: `${exc.sessionDate} — ${exc.reviewNote || exc.reason}`,
      bodyEn: `${exc.sessionDate} — ${exc.reviewNote || exc.reason}`,
      bodyOm: `${exc.sessionDate} — ${exc.reviewNote || exc.reason}`,
      linkTab: 'attendance',
    });

    addAuditLog(reqUser.id, reqUser.name, 'EXCUSE_REVIEWED', `${status} excuse ${exc.id} for ${exc.studentName}`, exc.id);
    repo.save();
    res.json({ success: true, excuse: exc });
  });

  return router;
}
