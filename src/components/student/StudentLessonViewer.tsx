import React, { useState, useEffect, useRef } from 'react';
import { Course, CourseModule, Enrollment, Lesson, StudentLessonNote } from '../../types.ts';
import { useApp } from '../../context/AppContext.tsx';
import { pickLang } from '../../i18n/translations.ts';
import { apiFetch } from '../../utils/authFetch.ts';
import {
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Save,
  Search,
  Sparkles,
  Video,
} from 'lucide-react';

interface StudentLessonViewerProps {
  course: Course;
  modules: CourseModule[];
  lessons: Lesson[];
  activeLesson: Lesson | undefined;
  enrollment: Enrollment | undefined;
  onSelectLesson: (lessonId: string) => void;
  onMarkComplete: () => Promise<void>;
  onAskAi: (courseId: string, lessonId: string) => void;
}

export const StudentLessonViewer: React.FC<StudentLessonViewerProps> = ({
  course,
  modules,
  lessons,
  activeLesson,
  enrollment,
  onSelectLesson,
  onMarkComplete,
  onAskAi,
}) => {
  const { lang, t, showToast, dataSaver } = useApp();
  const [notesMap, setNotesMap] = useState<Record<string, string>>({});
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const sortedLessons = [...lessons].sort((a, b) => a.orderIndex - b.orderIndex);
  const currentIdx = sortedLessons.findIndex((l) => l.id === activeLesson?.id);
  const prevLesson = currentIdx > 0 ? sortedLessons[currentIdx - 1] : null;
  const nextLesson =
    currentIdx >= 0 && currentIdx < sortedLessons.length - 1 ? sortedLessons[currentIdx + 1] : null;

  useEffect(() => {
    apiFetch(`/api/v1/lesson-notes/course/${course.id}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.notes)) {
          const map: Record<string, string> = {};
          data.notes.forEach((n: StudentLessonNote) => {
            map[n.lessonId] = n.content;
          });
          setNotesMap(map);
        }
      })
      .catch(() => {});
  }, [course.id]);

  useEffect(() => {
    if (!activeLesson) return;
    setNoteDraft(notesMap[activeLesson.id] || '');
  }, [activeLesson?.id, notesMap]);

  // Restore saved video resume position when opening lesson
  useEffect(() => {
    if (!activeLesson || !enrollment?.lessonPositions || !videoRef.current) return;
    const saved = enrollment.lessonPositions[activeLesson.id];
    if (saved && saved.positionSeconds > 2) {
      videoRef.current.currentTime = saved.positionSeconds;
    }
  }, [activeLesson?.id]);

  const savePosition = (seconds: number, scrollPercent = 0) => {
    if (!activeLesson) return;
    apiFetch(`/api/v1/enrollments/${course.id}/lesson-position`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lessonId: activeLesson.id,
        positionSeconds: Math.floor(seconds),
        scrollPercent,
      }),
    }).catch(() => {});
  };

  const handleSaveNote = async () => {
    if (!activeLesson) return;
    setSavingNote(true);
    try {
      const res = await apiFetch(`/api/v1/lesson-notes/${activeLesson.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ courseId: course.id, content: noteDraft }),
      });
      const data = await res.json();
      if (data.success) {
        setNotesMap((prev) => ({ ...prev, [activeLesson.id]: noteDraft }));
        showToast(t.save, 'success');
      }
    } catch {
      showToast('Failed to save note', 'error');
    } finally {
      setSavingNote(false);
    }
  };

  const isCompleted = Boolean(
    activeLesson && enrollment?.completedLessonIds.includes(activeLesson.id)
  );
  const savedPos = activeLesson && enrollment?.lessonPositions?.[activeLesson.id];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left: Module/Lesson Tree */}
      <aside className="lg:col-span-4 p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-4 h-fit">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            {pickLang(lang, course.titleAm, course.title, course.titleOm)}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            {t.learningProgress}: {enrollment?.progressPercent || 0}%
          </p>
        </div>

        <div className="space-y-3">
          {modules.length > 0
            ? modules
                .slice()
                .sort((a, b) => a.orderIndex - b.orderIndex)
                .map((mod) => {
                  const modLessons = sortedLessons.filter((l) => l.moduleId === mod.id);
                  return (
                    <div key={mod.id} className="space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#9C761B] dark:text-[#C9A646] px-1">
                        {pickLang(lang, mod.titleAm, mod.title, mod.titleOm)}
                      </div>
                      {modLessons.map((lesson) => {
                        const done = enrollment?.completedLessonIds.includes(lesson.id);
                        const active = lesson.id === activeLesson?.id;
                        return (
                          <button
                            key={lesson.id}
                            type="button"
                            onClick={() => onSelectLesson(lesson.id)}
                            className={`w-full p-2.5 rounded-xl border text-left flex items-center justify-between gap-2 text-xs transition cursor-pointer ${
                              active
                                ? 'bg-[#0C1425] text-white border-[#C9A646]'
                                : 'bg-slate-50 dark:bg-[#0D1628] text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-800 hover:border-[#C9A646]'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              {lesson.contentType === 'VIDEO' ? (
                                <Video className="w-3.5 h-3.5 text-[#C9A646] shrink-0" />
                              ) : (
                                <FileText className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                              )}
                              <span className="truncate font-medium">
                                {pickLang(lang, lesson.titleAm, lesson.title, lesson.titleOm)}
                              </span>
                            </span>
                            {done && <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  );
                })
            : sortedLessons.map((lesson) => {
                const done = enrollment?.completedLessonIds.includes(lesson.id);
                const active = lesson.id === activeLesson?.id;
                return (
                  <button
                    key={lesson.id}
                    type="button"
                    onClick={() => onSelectLesson(lesson.id)}
                    className={`w-full p-2.5 rounded-xl border text-left flex items-center justify-between gap-2 text-xs transition cursor-pointer ${
                      active
                        ? 'bg-[#0C1425] text-white border-[#C9A646]'
                        : 'bg-slate-50 dark:bg-[#0D1628] text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <span className="truncate font-medium">
                      {pickLang(lang, lesson.titleAm, lesson.title, lesson.titleOm)}
                    </span>
                    {done && <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />}
                  </button>
                );
              })}
        </div>
      </aside>

      {/* Right: Lesson Reader / Video / PDF + Notes */}
      <div className="lg:col-span-8 space-y-5">
        {!activeLesson ? (
          <div className="p-8 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500">
            {t.empty}
          </div>
        ) : (
          <>
            <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                <div>
                  <div className="text-[11px] font-semibold text-[#9C761B] dark:text-[#C9A646]">
                    {pickLang(
                      lang,
                      activeLesson.moduleTitleAm,
                      activeLesson.moduleTitle,
                      activeLesson.moduleTitleOm
                    )}{' '}
                    · {activeLesson.durationMinutes} {t.minutes}
                    {savedPos && savedPos.positionSeconds > 0
                      ? ` · Resumed at ${Math.floor(savedPos.positionSeconds / 60)}m ${
                          savedPos.positionSeconds % 60
                        }s`
                      : ''}
                  </div>
                  <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white mt-0.5">
                    {pickLang(lang, activeLesson.titleAm, activeLesson.title, activeLesson.titleOm)}
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onAskAi(course.id, activeLesson.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#16233F] text-slate-800 dark:text-amber-200 border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:border-[#C9A646] cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#C9A646]" />
                    <span>{t.aiAskAboutLesson}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onMarkComplete}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                      isCompleted
                        ? 'bg-emerald-600 text-white'
                        : 'bg-[#C9A646] text-[#0C1425] hover:bg-[#d8b658]'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{isCompleted ? t.lessonCompleted : t.markCompleted}</span>
                  </button>
                </div>
              </div>

              {/* Video Player */}
              {activeLesson.videoUrl && !dataSaver && (
                <div className="rounded-xl overflow-hidden bg-black aspect-video border border-slate-800">
                  {activeLesson.videoUrl.includes('youtube.com') ||
                  activeLesson.videoUrl.includes('youtu.be') ||
                  activeLesson.videoUrl.includes('embed') ? (
                    <iframe
                      src={activeLesson.videoUrl}
                      title={activeLesson.title}
                      className="w-full h-full"
                      allowFullScreen
                    />
                  ) : (
                    <video
                      ref={videoRef}
                      controls
                      src={activeLesson.videoUrl}
                      className="w-full h-full"
                      onPause={(e) => savePosition(e.currentTarget.currentTime)}
                      onEnded={(e) => savePosition(e.currentTarget.duration || 0, 100)}
                    />
                  )}
                </div>
              )}

              {activeLesson.videoUrl && dataSaver && (
                <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-500/30 text-xs text-amber-900 dark:text-amber-200">
                  {t.dataSaverLabel}: Video streaming paused to save mobile data.{' '}
                  <a
                    href={activeLesson.videoUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="underline font-bold"
                  >
                    Open video directly
                  </a>
                </div>
              )}

              {/* Embedded PDF Viewer + Download */}
              {(activeLesson.documentUrl || activeLesson.documentFileId) && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800">
                    <div className="flex items-center gap-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
                      <FileText className="w-4 h-4 text-[#C9A646]" />
                      <span>{activeLesson.documentName || t.documentUrl}</span>
                    </div>
                    <a
                      href={
                        activeLesson.documentUrl || `/api/v1/files/${activeLesson.documentFileId}`
                      }
                      download={activeLesson.documentName || 'lesson-resource.pdf'}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0C1425] dark:bg-[#C9A646] text-white dark:text-[#0C1425] text-xs font-bold"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{t.download}</span>
                    </a>
                  </div>
                  {(activeLesson.documentUrl?.toLowerCase().includes('.pdf') ||
                    activeLesson.documentName?.toLowerCase().endsWith('.pdf')) && (
                    <iframe
                      src={
                        activeLesson.documentUrl || `/api/v1/files/${activeLesson.documentFileId}`
                      }
                      title={activeLesson.documentName || 'PDF Reader'}
                      className="w-full h-[420px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white"
                    />
                  )}
                </div>
              )}

              {/* Extra Resource Downloads */}
              {activeLesson.resources && activeLesson.resources.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    {t.lessonsResourcesNav}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {activeLesson.resources.map((rf) => (
                      <a
                        key={rf.id}
                        href={rf.url}
                        download={rf.name}
                        className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 hover:border-[#C9A646] flex items-center justify-between gap-2 text-xs font-medium text-slate-800 dark:text-slate-200"
                      >
                        <span className="truncate">{rf.name}</span>
                        <Download className="w-3.5 h-3.5 text-[#C9A646] shrink-0" />
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* Lesson Text Body */}
              {activeLesson.contentBody && (
                <article className="prose prose-sm dark:prose-invert max-w-none p-5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                  {activeLesson.contentBody}
                </article>
              )}

              {/* Previous / Next Buttons */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={!prevLesson}
                  onClick={() => prevLesson && onSelectLesson(prevLesson.id)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>{t.previousLesson}</span>
                </button>
                <button
                  type="button"
                  disabled={!nextLesson}
                  onClick={() => nextLesson && onSelectLesson(nextLesson.id)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0C1425] dark:bg-[#C9A646] text-white dark:text-[#0C1425] text-xs font-bold disabled:opacity-40 cursor-pointer"
                >
                  <span>{t.nextLesson}</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Private Per-Lesson Notes */}
            <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-[#C9A646]" />
                  <span>{t.privateNotesTitle}</span>
                </h3>
                <button
                  type="button"
                  disabled={savingNote}
                  onClick={handleSaveNote}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] text-xs font-bold hover:bg-[#d8b658] cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{t.saveNote}</span>
                </button>
              </div>
              <textarea
                rows={4}
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="Write private spiritual reflection or study notes for this lesson..."
                className="w-full rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 p-3 text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#C9A646]"
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
};

interface StudentResourcesViewProps {
  courses: Course[];
  lessons: Lesson[];
  enrollments: Enrollment[];
  onOpenLesson: (courseId: string, lessonId: string) => void;
}

export const StudentResourcesView: React.FC<StudentResourcesViewProps> = ({
  courses,
  lessons,
  enrollments,
  onOpenLesson,
}) => {
  const { lang, t } = useApp();
  const [courseFilter, setCourseFilter] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [completedFilter, setCompletedFilter] = useState<'ALL' | 'DONE' | 'TODO'>('ALL');
  const [search, setSearch] = useState('');

  const completedSet = new Set(enrollments.flatMap((e) => e.completedLessonIds));
  const filtered = lessons.filter((l) => {
    if (courseFilter !== 'ALL' && l.courseId !== courseFilter) return false;
    if (typeFilter !== 'ALL' && l.contentType !== typeFilter) return false;
    const isDone = completedSet.has(l.id);
    if (completedFilter === 'DONE' && !isDone) return false;
    if (completedFilter === 'TODO' && isDone) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      const matchTitle =
        l.title.toLowerCase().includes(q) ||
        l.titleAm.toLowerCase().includes(q) ||
        (l.titleOm || '').toLowerCase().includes(q) ||
        (l.documentName || '').toLowerCase().includes(q);
      if (!matchTitle) return false;
    }
    return true;
  });

  return (
    <div className="space-y-5">
      <div className="p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.search}
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
          />
        </div>
        <select
          value={courseFilter}
          onChange={(e) => setCourseFilter(e.target.value)}
          className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
        >
          <option value="ALL">{t.all} {t.navCourses}</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {pickLang(lang, c.titleAm, c.title, c.titleOm)}
            </option>
          ))}
        </select>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
        >
          <option value="ALL">{t.all} Types</option>
          <option value="VIDEO">Video</option>
          <option value="DOCUMENT">Document / PDF</option>
          <option value="TEXT">Text Study</option>
        </select>
        <select
          value={completedFilter}
          onChange={(e) => setCompletedFilter(e.target.value as any)}
          className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
        >
          <option value="ALL">{t.all}</option>
          <option value="DONE">{t.lessonCompleted}</option>
          <option value="TODO">Pending</option>
        </select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((lesson) => {
          const course = courses.find((c) => c.id === lesson.courseId);
          const done = completedSet.has(lesson.id);
          return (
            <div
              key={lesson.id}
              className="p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between gap-4"
            >
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {course ? pickLang(lang, course.titleAm, course.title, course.titleOm) : ''} ·{' '}
                  {lesson.contentType} · {lesson.durationMinutes} {t.minutes}
                </div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  {pickLang(lang, lesson.titleAm, lesson.title, lesson.titleOm)}
                </h4>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <span
                  className={`text-xs font-semibold ${
                    done ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'
                  }`}
                >
                  {done ? t.lessonCompleted : 'Not completed'}
                </span>
                <div className="flex items-center gap-2">
                  {(lesson.documentUrl || lesson.documentFileId) && (
                    <a
                      href={lesson.documentUrl || `/api/v1/files/${lesson.documentFileId}`}
                      download={lesson.documentName || 'resource.pdf'}
                      className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[#C9A646]"
                      title={t.download}
                    >
                      <Download className="w-3.5 h-3.5" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenLesson(lesson.courseId, lesson.id)}
                    className="px-3 py-1.5 rounded-lg bg-[#0C1425] dark:bg-[#C9A646] text-white dark:text-[#0C1425] text-xs font-bold cursor-pointer"
                  >
                    {t.viewDetails}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
        {filtered.length === 0 && (
          <div className="col-span-full p-10 text-center text-sm text-slate-500 bg-white dark:bg-[#111C33] rounded-2xl border border-slate-200 dark:border-slate-800">
            {t.empty}
          </div>
        )}
      </div>
    </div>
  );
};
