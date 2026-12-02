import React, { useState } from 'react';
import {
  Mezmur,
  MezmurCategory,
  MezmurSubmission,
  Playlist,
  RehearsalSchedule,
} from '../../types.ts';
import { useApp } from '../../context/AppContext.tsx';
import { pickLang } from '../../i18n/translations.ts';
import { apiFetch } from '../../utils/authFetch.ts';
import { MezmurMemorizationCard, MezmurOverallProgressBar } from '../MezmurMemorizationCard.tsx';
import { computeMezmurProgress } from '../../utils/mezmurVerses.ts';
import {
  BookOpen,
  Calendar,
  Check,
  Download,
  Eye,
  EyeOff,
  Heart,
  Music,
  Play,
  Plus,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';

interface StudentMezmurViewProps {
  mode: 'library' | 'saved';
  mezmurs: Mezmur[];
  categories: MezmurCategory[];
  playlists: Playlist[];
  rehearsals: RehearsalSchedule[];
  submissions: MezmurSubmission[];
  onRefresh: () => void;
}

export const StudentMezmurView: React.FC<StudentMezmurViewProps> = ({
  mode,
  mezmurs,
  categories,
  playlists,
  rehearsals,
  submissions,
  onRefresh,
}) => {
  const {
    lang,
    t,
    showToast,
    playMezmur,
    favoriteMezmurIds,
    toggleFavoriteMezmur,
    mezmurMemorizations,
    offlineSavedMezmurs,
    saveMezmurOffline,
    removeMezmurOffline,
  } = useApp();

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');
  const [langFilter, setLangFilter] = useState('ALL');
  const [memFilter, setMemFilter] = useState<'all' | 'memorized' | 'favorites'>('all');
  const [lyricsLangTab, setLyricsLangTab] = useState<'geez' | 'am' | 'om' | 'en'>('am');
  const [practiceMezmurId, setPracticeMezmurId] = useState<string | null>(null);
  const [practiceMezmur, setPracticeMezmur] = useState<Mezmur | null>(null);
  const [hideLines, setHideLines] = useState(true);

  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [subTitleAm, setSubTitleAm] = useState('');
  const [subTitleEn, setSubTitleEn] = useState('');
  const [subLang, setSubLang] = useState<'AMHARIC' | 'GEEZ' | 'OROMO' | 'TIGRINYA'>('AMHARIC');
  const [subLyrics, setSubLyrics] = useState('');
  const [subSource, setSubSource] = useState('');

  // Merge offline saved mezmurs in case device is offline
  const sourceList =
    mode === 'saved'
      ? Object.values(
          [...mezmurs.filter((m) => favoriteMezmurIds.includes(m.id)), ...Object.values(offlineSavedMezmurs)].reduce(
            (acc: Record<string, Mezmur>, item) => {
              acc[item.id] = item;
              return acc;
            },
            {}
          )
        )
      : mezmurs;

  const filtered = sourceList.filter((m) => {
    if (catFilter !== 'ALL' && m.category !== catFilter) return false;
    if (langFilter !== 'ALL' && m.language !== langFilter) return false;
    if (mode === 'library') {
      if (memFilter === 'favorites' && !favoriteMezmurIds.includes(m.id)) return false;
      if (memFilter === 'memorized') {
        const rec = mezmurMemorizations[m.id];
        const prog = computeMezmurProgress(
          m.lyricsGeEz,
          rec?.memorizedVerseIndices || [],
          rec?.songMemorized || false
        );
        if (!prog.isFullyMemorized) return false;
      }
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        m.title.toLowerCase().includes(q) ||
        m.titleAm.toLowerCase().includes(q) ||
        (m.titleOm || '').toLowerCase().includes(q) ||
        m.lyricsGeEz.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlaylistName.trim()) return;
    const res = await apiFetch('/api/v1/playlists', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: newPlaylistName.trim(),
        nameAm: newPlaylistName.trim(),
        isPublic: false,
      }),
    });
    const data = await res.json();
    if (data.success) {
      setNewPlaylistName('');
      showToast(t.create, 'success');
      onRefresh();
    }
  };

  const handleAddToPlaylist = async (playlistId: string, mezmurId: string) => {
    const pl = playlists.find((p) => p.id === playlistId);
    if (!pl) return;
    const nextIds = pl.mezmurIds.includes(mezmurId)
      ? pl.mezmurIds
      : [...pl.mezmurIds, mezmurId];
    const res = await apiFetch(`/api/v1/playlists/${playlistId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mezmurIds: nextIds }),
    });
    if (res.ok) {
      showToast('Playlist updated', 'success');
      onRefresh();
    }
  };

  const handleSubmitLyrics = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subTitleAm.trim() || !subLyrics.trim()) return;
    const res = await apiFetch('/api/v1/mezmur-submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        titleAm: subTitleAm.trim(),
        title: subTitleEn.trim() || subTitleAm.trim(),
        language: subLang,
        category: categories[0]?.nameAm || 'General',
        lyrics: subLyrics,
        sourceNote: subSource,
      }),
    });
    const data = await res.json();
    if (data.success) {
      showToast('Submitted for Mezmur Admin review', 'success');
      setSubmitModalOpen(false);
      setSubTitleAm('');
      setSubTitleEn('');
      setSubLyrics('');
      setSubSource('');
      onRefresh();
    } else {
      showToast(data.message || 'Submission failed', 'error');
    }
  };

  const getLyricsByLang = (m: Mezmur): string => {
    if (lyricsLangTab === 'om' && m.lyricsOm) return m.lyricsOm;
    if (lyricsLangTab === 'en' && m.lyricsEn) return m.lyricsEn;
    if (lyricsLangTab === 'am' && m.lyricsAm) return m.lyricsAm;
    return m.lyricsGeEz || m.lyricsAm || m.lyricsOm || m.lyricsEn || '';
  };

  return (
    <div className="space-y-6">
      <MezmurOverallProgressBar mezmurs={mezmurs} />

      {/* Search, Filter & Submit Lyrics Bar */}
      <div className="p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 flex-1">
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
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
            >
              <option value="ALL">{t.all} {t.category}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.nameAm}>
                  {pickLang(lang, c.nameAm, c.name, c.nameOm)}
                </option>
              ))}
            </select>
            <select
              value={langFilter}
              onChange={(e) => setLangFilter(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
            >
              <option value="ALL">{t.all} {t.languageLabel}</option>
              <option value="AMHARIC">አማርኛ (Amharic)</option>
              <option value="GEEZ">ግዕዝ (Ge'ez)</option>
              <option value="OROMO">Afaan Oromoo</option>
              <option value="TIGRINYA">ትግርኛ (Tigrinya)</option>
            </select>
          </div>

          <button
            type="button"
            onClick={() => setSubmitModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] text-xs font-bold hover:bg-[#d8b658] cursor-pointer shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{t.submitLyricsTitle}</span>
          </button>
        </div>

        {mode === 'library' && (
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: t.allMezmurs },
                { id: 'favorites', label: t.favoritesFilter },
                { id: 'memorized', label: t.memorizedFilter },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setMemFilter(f.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  memFilter === f.id
                    ? 'bg-[#0C1425] dark:bg-[#C9A646] text-white dark:text-[#0C1425]'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Rehearsal Schedule + Playlists Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#C9A646]" />
            <span>{t.rehearsalScheduleTitle}</span>
          </h3>
          <div className="space-y-2">
            {rehearsals.map((r) => (
              <div
                key={r.id}
                className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs"
              >
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">
                    {pickLang(lang, r.titleAm, r.title, r.titleOm)}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400">
                    {r.dayOfWeek} · {r.startTime}–{r.endTime} · {r.location}
                  </div>
                </div>
                <span className="text-[11px] font-semibold text-[#9C761B] dark:text-[#C9A646]">
                  {r.choirGroup}
                </span>
              </div>
            ))}
            {rehearsals.length === 0 && (
              <p className="text-xs text-slate-500">{t.empty}</p>
            )}
          </div>
        </div>

        <div className="lg:col-span-6 p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Music className="w-4 h-4 text-[#C9A646]" />
            <span>{t.playlistsTab}</span>
          </h3>
          <form onSubmit={handleCreatePlaylist} className="flex gap-2">
            <input
              type="text"
              value={newPlaylistName}
              onChange={(e) => setNewPlaylistName(e.target.value)}
              placeholder="New playlist name..."
              className="flex-1 px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-[#0C1425] dark:bg-[#C9A646] text-white dark:text-[#0C1425] text-xs font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.create}</span>
            </button>
          </form>
          <div className="space-y-2 max-h-40 overflow-y-auto">
            {playlists.map((pl) => (
              <div
                key={pl.id}
                className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs"
              >
                <span className="font-semibold text-slate-900 dark:text-white">
                  {pickLang(lang, pl.nameAm, pl.name, pl.nameOm)}
                </span>
                <span className="text-slate-500 font-mono tabular-nums">
                  {pl.mezmurIds.length} tracks
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Mezmur Cards Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {filtered.map((m) => {
          const isSavedOffline = Boolean(offlineSavedMezmurs[m.id]);
          const isFav = favoriteMezmurIds.includes(m.id);
          return (
            <div key={m.id} className="space-y-2">
              <MezmurMemorizationCard mezmur={m} />
              <div className="px-4 py-2.5 rounded-xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => playMezmur(m)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#C9A646] text-[#0C1425] font-bold cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>{t.play}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPracticeMezmur(m);
                      setPracticeMezmurId(m.id);
                      setHideLines(true);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold hover:border-[#C9A646] cursor-pointer"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-[#C9A646]" />
                    <span>Practice Lyrics</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleFavoriteMezmur(m.id)}
                    className={`p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer ${
                      isFav ? 'text-rose-500' : 'text-slate-400'
                    }`}
                    title={t.addToFavorites}
                  >
                    <Heart className={`w-4 h-4 ${isFav ? 'fill-rose-500' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      isSavedOffline ? removeMezmurOffline(m.id) : saveMezmurOffline(m)
                    }
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                      isSavedOffline
                        ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-400 text-emerald-700 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {isSavedOffline ? (
                      <>
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{t.offlineSavedBadge}</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5" />
                        <span>{t.offlineDownloadBtn}</span>
                      </>
                    )}
                  </button>
                </div>

                {playlists.length > 0 && (
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) handleAddToPlaylist(e.target.value, m.id);
                      e.target.value = '';
                    }}
                    className="px-2 py-1 rounded-lg bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 text-[11px] text-slate-700 dark:text-slate-200"
                  >
                    <option value="">+ Playlist</option>
                    {playlists.map((pl) => (
                      <option key={pl.id} value={pl.id}>
                        {pickLang(lang, pl.nameAm, pl.name, pl.nameOm)}
                      </option>
                    ))}
                  </select>
                )}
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

      {/* Student Lyrics Submissions Status */}
      {submissions.length > 0 && (
        <div className="p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            My Submitted Lyrics
          </h3>
          <div className="space-y-2">
            {submissions.map((s) => (
              <div
                key={s.id}
                className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs"
              >
                <span className="font-semibold text-slate-900 dark:text-white">
                  {pickLang(lang, s.titleAm, s.title, s.titleOm)}
                </span>
                <span className="font-semibold text-[#9C761B] dark:text-[#C9A646]">{s.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Practice Mode & Multilingual Lyrics Modal */}
      {practiceMezmur && practiceMezmurId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-w-2xl w-full max-h-[88vh] flex flex-col rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {pickLang(lang, practiceMezmur.titleAm, practiceMezmur.title, practiceMezmur.titleOm)}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {practiceMezmur.copyrightSource || practiceMezmur.artistChoirAm}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPracticeMezmur(null);
                  setPracticeMezmurId(null);
                }}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0D1628] text-xs">
                {(['am', 'om', 'en', 'geez'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setLyricsLangTab(tab)}
                    className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                      lyricsLangTab === tab
                        ? 'bg-[#C9A646] text-[#0C1425]'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {tab === 'geez' ? "Ge'ez" : tab.toUpperCase()}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setHideLines((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0C1425] dark:bg-[#C9A646] text-white dark:text-[#0C1425] text-xs font-bold cursor-pointer"
              >
                {hideLines ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                <span>{hideLines ? t.practiceModeShowLines : t.practiceModeHideLines}</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 p-4 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800">
              {getLyricsByLang(practiceMezmur)
                .split('\n')
                .map((line, i) => {
                  const shouldMask = hideLines && i % 2 === 1 && line.trim().length > 0;
                  return (
                    <div
                      key={i}
                      className={`text-sm leading-relaxed transition ${
                        shouldMask
                          ? 'blur-xs hover:blur-none select-none bg-slate-200/70 dark:bg-slate-800/70 px-2 rounded cursor-pointer'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                      title={shouldMask ? 'Hover or toggle Practice Mode to reveal line' : undefined}
                    >
                      {line || '\u00A0'}
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* Submit Own Lyrics Modal */}
      {submitModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleSubmitLyrics}
            className="max-w-lg w-full rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {t.submitLyricsTitle}
              </h3>
              <button
                type="button"
                onClick={() => setSubmitModalOpen(false)}
                className="p-1 text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <input
                required
                value={subTitleAm}
                onChange={(e) => setSubTitleAm(e.target.value)}
                placeholder="Title (Amharic)"
                className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
              />
              <input
                value={subTitleEn}
                onChange={(e) => setSubTitleEn(e.target.value)}
                placeholder="Title (English / Oromo)"
                className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <select
                value={subLang}
                onChange={(e) => setSubLang(e.target.value as any)}
                className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
              >
                <option value="AMHARIC">Amharic</option>
                <option value="GEEZ">Ge'ez</option>
                <option value="OROMO">Afaan Oromoo</option>
                <option value="TIGRINYA">Tigrinya</option>
              </select>
              <input
                value={subSource}
                onChange={(e) => setSubSource(e.target.value)}
                placeholder="Attribution / Source"
                className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
              />
            </div>
            <textarea
              required
              rows={6}
              value={subLyrics}
              onChange={(e) => setSubLyrics(e.target.value)}
              placeholder="Paste Mezmur lyrics separated into verses..."
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSubmitModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] text-xs font-bold flex items-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{t.submit}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
