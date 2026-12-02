import React, { useState, useEffect } from 'react';
import { Search, BookOpen, FileText, Music, Bell, Calendar, X, ArrowRight } from 'lucide-react';
import { apiFetch } from '../../utils/authFetch.ts';
import { useApp } from '../../context/AppContext.tsx';
import { pickLang } from '../../i18n/translations.ts';

interface SearchResults {
  courses: any[];
  lessons: any[];
  mezmurs: any[];
  announcements: any[];
  events: any[];
}

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
  onNavigateCourse?: (courseId: string, lessonId?: string) => void;
  onNavigateMezmur?: () => void;
  onNavigateCalendar?: () => void;
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  open,
  onClose,
  onNavigateCourse,
  onNavigateMezmur,
  onNavigateCalendar,
}) => {
  const { lang, t, playMezmur } = useApp();
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SearchResults>({
    courses: [],
    lessons: [],
    mezmurs: [],
    announcements: [],
    events: [],
  });

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setResults({ courses: [], lessons: [], mezmurs: [], announcements: [], events: [] });
      return;
    }
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await apiFetch(`/api/v1/search?q=${encodeURIComponent(trimmed)}`);
        const data = await res.json();
        if (data.success) {
          const r = data.results || data;
          setResults({
            courses: Array.isArray(r.courses) ? r.courses : [],
            lessons: Array.isArray(r.lessons) ? r.lessons : [],
            mezmurs: Array.isArray(r.mezmurs) ? r.mezmurs : [],
            announcements: Array.isArray(r.announcements) ? r.announcements : [],
            events: Array.isArray(r.events) ? r.events : [],
          });
        }
      } catch {
        // ignore
      } finally {
        setLoading(false);
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [query, open]);

  if (!open) return null;

  const totalCount =
    results.courses.length +
    results.lessons.length +
    results.mezmurs.length +
    results.announcements.length +
    results.events.length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[60] flex items-start justify-center pt-16 sm:pt-24 px-4 bg-black/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <Search className="w-5 h-5 text-[#C9A646] shrink-0" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.globalSearchPlaceholder}
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
            aria-label={t.close}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-4 space-y-4">
          {loading && <div className="text-xs text-slate-500 py-4 text-center">{t.loading}</div>}
          {!loading && query.trim() && totalCount === 0 && (
            <div className="text-xs text-slate-500 py-8 text-center">{t.empty}</div>
          )}

          {results.courses.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-2">
                {t.navCourses}
              </div>
              {results.courses.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    onNavigateCourse?.(c.id);
                    onClose();
                  }}
                  className="w-full p-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <BookOpen className="w-4 h-4 text-[#C9A646] shrink-0" />
                    <span className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {pickLang(lang, c.titleAm, c.title, c.titleOm)}
                    </span>
                  </span>
                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          )}

          {results.lessons.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-2">
                {t.lessonsTab}
              </div>
              {results.lessons.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => {
                    onNavigateCourse?.(l.courseId, l.id);
                    onClose();
                  }}
                  className="w-full p-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <FileText className="w-4 h-4 text-sky-500 shrink-0" />
                    <span className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {pickLang(lang, l.titleAm, l.title, l.titleOm)}
                    </span>
                  </span>
                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          )}

          {results.mezmurs.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-2">
                {t.navMezmurs}
              </div>
              {results.mezmurs.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    playMezmur(m);
                    onNavigateMezmur?.();
                    onClose();
                  }}
                  className="w-full p-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Music className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {pickLang(lang, m.titleAm, m.title, m.titleOm)}
                    </span>
                  </span>
                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          )}

          {results.events.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-2">
                {t.navEvents}
              </div>
              {results.events.map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => {
                    onNavigateCalendar?.();
                    onClose();
                  }}
                  className="w-full p-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Calendar className="w-4 h-4 text-amber-500 shrink-0" />
                    <span className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {pickLang(lang, ev.titleAm, ev.title, ev.titleOm)} ({ev.eventDate})
                    </span>
                  </span>
                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          )}

          {results.announcements.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-2">
                {t.navAnnouncements}
              </div>
              {results.announcements.map((a) => (
                <div
                  key={a.id}
                  className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 flex items-center gap-2.5"
                >
                  <Bell className="w-4 h-4 text-amber-500 shrink-0" />
                  <span className="text-sm text-slate-800 dark:text-slate-100 truncate">
                    {pickLang(lang, a.titleAm, a.title, a.titleOm)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
