import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext.tsx';
import {
  Mezmur,
  MezmurCategory,
  MezmurSubmission,
  Playlist,
  RehearsalSchedule,
} from '../types.ts';
import { pickLang } from '../i18n/translations.ts';
import { apiFetch, fileToBase64 } from '../utils/authFetch.ts';
import { PortalNavItem, PortalShell } from './PortalShell.tsx';
import { GlobalSearchModal } from './student/GlobalSearchModal.tsx';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Edit2,
  Eye,
  EyeOff,
  FileText,
  FolderPlus,
  ListMusic,
  Music,
  Pause,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';

interface MezmurAdminStat {
  mezmurId: string;
  title: string;
  titleAm: string;
  plays: number;
  learnersCount: number;
  fullyMemorizedCount: number;
}

export const MezmurAdminPortal: React.FC = () => {
  const {
    lang,
    t,
    showToast,
    playMezmur,
    currentMezmur,
    isPlaying,
    refreshTimestamp,
    triggerRefresh,
    portalPage,
    setPortalPage,
  } = useApp();

  const [mezmurs, setMezmurs] = useState<Mezmur[]>([]);
  const [stats, setStats] = useState<MezmurAdminStat[]>([]);
  const [categories, setCategories] = useState<MezmurCategory[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [rehearsals, setRehearsals] = useState<RehearsalSchedule[]>([]);
  const [submissions, setSubmissions] = useState<MezmurSubmission[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');

  // Create / Edit Mezmur modal
  const [showMezmurModal, setShowMezmurModal] = useState(false);
  const [editingMezmur, setEditingMezmur] = useState<Mezmur | null>(null);
  const [mezTitleAm, setMezTitleAm] = useState('');
  const [mezTitleEn, setMezTitleEn] = useState('');
  const [mezTitleOm, setMezTitleOm] = useState('');
  const [mezChoirAm, setMezChoirAm] = useState('የአሌና ገና ቅዱስ ሚካኤል መዘምራን');
  const [mezChoirEn, setMezChoirEn] = useState('St. Michael Sunday School Choir');
  const [mezCategory, setMezCategory] = useState('');
  const [mezLanguage, setMezLanguage] = useState<Mezmur['language']>('AMHARIC');
  const [mezDuration, setMezDuration] = useState('04:20');
  const [mezLyricsGeEz, setMezLyricsGeEz] = useState('');
  const [mezLyricsAm, setMezLyricsAm] = useState('');
  const [mezLyricsOm, setMezLyricsOm] = useState('');
  const [mezLyricsEn, setMezLyricsEn] = useState('');
  const [mezCopyright, setMezCopyright] = useState('');
  const [mezRehearsalNote, setMezRehearsalNote] = useState('');
  const [mezAudioUrl, setMezAudioUrl] = useState('');
  const [mezAudioFileId, setMezAudioFileId] = useState('');
  const [mezAudioFileName, setMezAudioFileName] = useState('');
  const [mezCoverUrl, setMezCoverUrl] = useState('');
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const [mezmurToDelete, setMezmurToDelete] = useState<Mezmur | null>(null);

  // Category modal
  const [showCatModal, setShowCatModal] = useState(false);
  const [editingCat, setEditingCat] = useState<MezmurCategory | null>(null);
  const [catNameAm, setCatNameAm] = useState('');
  const [catNameEn, setCatNameEn] = useState('');
  const [catNameOm, setCatNameOm] = useState('');
  const [catDesc, setCatDesc] = useState('');

  // Playlist modal
  const [showPlModal, setShowPlModal] = useState(false);
  const [editingPl, setEditingPl] = useState<Playlist | null>(null);
  const [plNameAm, setPlNameAm] = useState('');
  const [plNameEn, setPlNameEn] = useState('');
  const [plNameOm, setPlNameOm] = useState('');
  const [plPublic, setPlPublic] = useState(true);
  const [plMezmurIds, setPlMezmurIds] = useState<string[]>([]);

  // Rehearsal modal
  const [showRehModal, setShowRehModal] = useState(false);
  const [editingReh, setEditingReh] = useState<RehearsalSchedule | null>(null);
  const [rehTitleAm, setRehTitleAm] = useState('');
  const [rehTitleEn, setRehTitleEn] = useState('');
  const [rehTitleOm, setRehTitleOm] = useState('');
  const [rehDay, setRehDay] = useState('Saturday');
  const [rehStart, setRehStart] = useState('14:00');
  const [rehEnd, setRehEnd] = useState('16:00');
  const [rehLocation, setRehLocation] = useState('Main Sanctuary Choir Hall');
  const [rehGroup, setRehGroup] = useState('Senior & Youth Choir');
  const [rehNotes, setRehNotes] = useState('');

  // Submission review notes
  const [subNotes, setSubNotes] = useState<Record<string, string>>({});

  const validPages = new Set(['catalog', 'categories', 'playlists', 'rehearsals', 'submissions']);
  const activePage = validPages.has(portalPage) ? portalPage : 'catalog';

  useEffect(() => {
    apiFetch('/api/v1/mezmurs')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setMezmurs(d.mezmurs || []);
      })
      .catch(() => {});

    apiFetch('/api/v1/mezmurs/admin/stats')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setStats(d.stats || []);
      })
      .catch(() => {});

    apiFetch('/api/v1/mezmur-categories')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) {
          setCategories(d.categories || []);
          if (!mezCategory && d.categories?.length > 0) setMezCategory(d.categories[0].nameAm);
        }
      })
      .catch(() => {});

    apiFetch('/api/v1/playlists')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setPlaylists(d.playlists || []);
      })
      .catch(() => {});

    apiFetch('/api/v1/rehearsals')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setRehearsals(d.rehearsals || []);
      })
      .catch(() => {});

    apiFetch('/api/v1/mezmur-submissions')
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setSubmissions(d.submissions || []);
      })
      .catch(() => {});
  }, [refreshTimestamp]);

  const pendingSubmissionsCount = submissions.filter((s) => s.status === 'PENDING').length;

  const navItems: PortalNavItem[] = [
    { id: 'catalog', label: t.mezmurLibrary, icon: <Music className="w-4 h-4" />, badge: mezmurs.length },
    { id: 'categories', label: t.categoriesTab, icon: <FolderPlus className="w-4 h-4" /> },
    { id: 'playlists', label: t.playlistsTab, icon: <ListMusic className="w-4 h-4" /> },
    { id: 'rehearsals', label: t.rehearsalScheduleTitle, icon: <Calendar className="w-4 h-4" /> },
    {
      id: 'submissions',
      label: t.submitLyricsTitle,
      icon: <FileText className="w-4 h-4" />,
      badge: pendingSubmissionsCount,
    },
  ];

  // Mezmur CRUD
  const openMezmurModal = (m?: Mezmur) => {
    if (m) {
      setEditingMezmur(m);
      setMezTitleAm(m.titleAm);
      setMezTitleEn(m.title);
      setMezTitleOm(m.titleOm || '');
      setMezChoirAm(m.artistChoirAm);
      setMezChoirEn(m.artistChoir);
      setMezCategory(m.category);
      setMezLanguage(m.language);
      setMezDuration(m.duration);
      setMezLyricsGeEz(m.lyricsGeEz);
      setMezLyricsAm(m.lyricsAm || '');
      setMezLyricsOm(m.lyricsOm || '');
      setMezLyricsEn(m.lyricsEn || '');
      setMezCopyright(m.copyrightSource || '');
      setMezRehearsalNote(m.rehearsalNote || '');
      setMezAudioUrl(m.audioUrl);
      setMezAudioFileId(m.audioFileId || '');
      setMezAudioFileName(m.audioFileName || '');
      setMezCoverUrl(m.coverImage);
    } else {
      setEditingMezmur(null);
      setMezTitleAm('');
      setMezTitleEn('');
      setMezTitleOm('');
      setMezChoirAm('የአሌና ገና ቅዱስ ሚካኤል መዘምራን');
      setMezChoirEn('St. Michael Sunday School Choir');
      setMezCategory(categories[0]?.nameAm || 'የበዓላት መዝሙራት (Feast Hymns)');
      setMezLanguage('AMHARIC');
      setMezDuration('04:20');
      setMezLyricsGeEz('');
      setMezLyricsAm('');
      setMezLyricsOm('');
      setMezLyricsEn('');
      setMezCopyright('Debre Mihret St. Michael Choir Archive');
      setMezRehearsalNote('');
      setMezAudioUrl('');
      setMezAudioFileId('');
      setMezAudioFileName('');
      setMezCoverUrl('');
    }
    setShowMezmurModal(true);
  };

  const handleUploadMedia = async (file: File, kind: 'audio' | 'cover') => {
    setUploadingAudio(true);
    try {
      const dataBase64 = await fileToBase64(file);
      const res = await apiFetch('/api/v1/files/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type || (kind === 'audio' ? 'audio/mpeg' : 'image/jpeg'),
          dataBase64,
          visibility: 'PUBLIC',
        }),
      });
      const d = await res.json();
      if (d.success && d.file) {
        if (kind === 'audio') {
          setMezAudioUrl(d.file.url);
          setMezAudioFileId(d.file.id);
          setMezAudioFileName(d.file.originalName);
        } else {
          setMezCoverUrl(d.file.url);
        }
        showToast('Media uploaded!', 'success');
      } else {
        showToast(d.message || 'Upload failed', 'error');
      }
    } finally {
      setUploadingAudio(false);
    }
  };

  const handleSaveMezmur = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      titleAm: mezTitleAm || mezTitleEn,
      title: mezTitleEn || mezTitleAm,
      titleOm: mezTitleOm || mezTitleEn,
      artistChoirAm: mezChoirAm,
      artistChoir: mezChoirEn,
      category: mezCategory,
      language: mezLanguage,
      duration: mezDuration,
      lyricsGeEz: mezLyricsGeEz || mezLyricsAm,
      lyricsAm: mezLyricsAm || mezLyricsGeEz,
      lyricsOm: mezLyricsOm,
      lyricsEn: mezLyricsEn,
      copyrightSource: mezCopyright,
      rehearsalNote: mezRehearsalNote,
      audioUrl: mezAudioUrl || undefined,
      audioFileId: mezAudioFileId || undefined,
      audioFileName: mezAudioFileName || undefined,
      coverImage: mezCoverUrl || undefined,
    };
    const res = editingMezmur
      ? await apiFetch(`/api/v1/mezmurs/${editingMezmur.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
      : await apiFetch('/api/v1/mezmurs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
    const d = await res.json();
    if (d.success) {
      showToast(editingMezmur ? 'Mezmur updated!' : 'Mezmur added!', 'success');
      setShowMezmurModal(false);
      triggerRefresh();
    } else {
      showToast(d.message || 'Failed to save mezmur', 'error');
    }
  };

  const handleTogglePublish = async (id: string) => {
    const res = await apiFetch(`/api/v1/mezmurs/${id}/publish`, { method: 'PATCH' });
    const d = await res.json();
    if (d.success) {
      showToast(d.mezmur.isPublished ? 'Published!' : 'Set to Draft.', 'info');
      triggerRefresh();
    }
  };

  const confirmDeleteMezmur = async () => {
    if (!mezmurToDelete) return;
    const res = await apiFetch(`/api/v1/mezmurs/${mezmurToDelete.id}`, { method: 'DELETE' });
    if ((await res.json()).success) {
      showToast('Mezmur deleted.', 'info');
      setMezmurToDelete(null);
      triggerRefresh();
    }
  };

  // Category CRUD
  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      nameAm: catNameAm || catNameEn,
      name: catNameEn || catNameAm,
      nameOm: catNameOm || catNameEn,
      description: catDesc,
    };
    const res = editingCat
      ? await apiFetch(`/api/v1/mezmur-categories/${editingCat.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
      : await apiFetch('/api/v1/mezmur-categories', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
    if ((await res.json()).success) {
      showToast('Category saved!', 'success');
      setShowCatModal(false);
      triggerRefresh();
    }
  };

  // Playlist CRUD
  const handleSavePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      nameAm: plNameAm || plNameEn,
      name: plNameEn || plNameAm,
      nameOm: plNameOm || plNameEn,
      isPublic: plPublic,
      mezmurIds: plMezmurIds,
    };
    const res = editingPl
      ? await apiFetch(`/api/v1/playlists/${editingPl.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
      : await apiFetch('/api/v1/playlists', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
    if ((await res.json()).success) {
      showToast('Playlist saved!', 'success');
      setShowPlModal(false);
      triggerRefresh();
    }
  };

  // Rehearsal CRUD
  const openRehModal = (r?: RehearsalSchedule) => {
    if (r) {
      setEditingReh(r);
      setRehTitleAm(r.titleAm);
      setRehTitleEn(r.title);
      setRehTitleOm(r.titleOm);
      setRehDay(r.dayOfWeek);
      setRehStart(r.startTime);
      setRehEnd(r.endTime);
      setRehLocation(r.location);
      setRehGroup(r.choirGroup);
      setRehNotes(r.notes || '');
    } else {
      setEditingReh(null);
      setRehTitleAm('');
      setRehTitleEn('');
      setRehTitleOm('');
      setRehDay('Saturday');
      setRehStart('14:00');
      setRehEnd('16:00');
      setRehLocation('Main Sanctuary Choir Hall');
      setRehGroup('All Choir Members');
      setRehNotes('');
    }
    setShowRehModal(true);
  };

  const handleSaveRehearsal = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      titleAm: rehTitleAm || rehTitleEn,
      title: rehTitleEn || rehTitleAm,
      titleOm: rehTitleOm || rehTitleEn,
      dayOfWeek: rehDay,
      startTime: rehStart,
      endTime: rehEnd,
      location: rehLocation,
      choirGroup: rehGroup,
      notes: rehNotes,
    };
    const res = editingReh
      ? await apiFetch(`/api/v1/rehearsals/${editingReh.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
      : await apiFetch('/api/v1/rehearsals', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
    if ((await res.json()).success) {
      showToast('Rehearsal schedule saved!', 'success');
      setShowRehModal(false);
      triggerRefresh();
    }
  };

  // Submissions queue actions
  const handlePromoteSubmission = async (id: string) => {
    const res = await apiFetch(`/api/v1/mezmur-submissions/${id}/promote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reviewNote: subNotes[id] || '' }),
    });
    const d = await res.json();
    if (d.success) {
      showToast('Promoted to official Mezmur library!', 'success');
      triggerRefresh();
    }
  };

  const handleRejectSubmission = async (id: string) => {
    const res = await apiFetch(`/api/v1/mezmur-submissions/${id}/reject`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reviewNote: subNotes[id] || 'Needs review' }),
    });
    if ((await res.json()).success) {
      showToast('Submission declined.', 'info');
      triggerRefresh();
    }
  };

  const filteredMezmurs = mezmurs.filter((m) => {
    if (catFilter !== 'ALL' && m.category !== catFilter) return false;
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      return `${m.title} ${m.titleAm} ${m.titleOm || ''} ${m.artistChoir} ${m.lyricsGeEz}`
        .toLowerCase()
        .includes(q);
    }
    return true;
  });

  return (
    <PortalShell
      portalTitle={t.mezmurAdminDashboard}
      navItems={navItems}
      activePage={activePage}
      onSelectPage={(p) => setPortalPage(p)}
      onOpenSearch={() => setSearchOpen(true)}
      mobileBottomIds={['catalog', 'rehearsals', 'submissions', 'playlists']}
    >
      <div className="space-y-6">
        {/* 1. MEZMUR CATALOG */}
        {activePage === 'catalog' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 flex-1">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder={t.search}
                    className="w-full bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <select
                  value={catFilter}
                  onChange={(e) => setCatFilter(e.target.value)}
                  className="bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs"
                >
                  <option value="ALL">{t.all}</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.nameAm}>
                      {pickLang(lang, c.nameAm, c.name, c.nameOm)}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => openMezmurModal()}
                className="px-4 py-2 rounded-xl bg-[#C9A646] hover:bg-[#d8b658] text-[#0C1425] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{t.addMezmur}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredMezmurs.map((m) => {
                const st = stats.find((s) => s.mezmurId === m.id);
                const playingThis = currentMezmur?.id === m.id && isPlaying;
                return (
                  <div
                    key={m.id}
                    className="p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            m.isPublished
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                          }`}
                        >
                          {m.isPublished ? t.active : t.draft}
                        </span>
                        <span className="text-[11px] font-mono text-slate-500">
                          {m.language} · {m.duration}
                        </span>
                      </div>

                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => playMezmur(m)}
                          className="w-10 h-10 rounded-full bg-[#C9A646] text-[#0C1425] flex items-center justify-center shrink-0 cursor-pointer"
                          aria-label={t.play}
                        >
                          {playingThis ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                        </button>
                        <div className="min-w-0">
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                            {pickLang(lang, m.titleAm, m.title, m.titleOm)}
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {m.artistChoirAm || m.artistChoir}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 pt-2 text-center text-[11px]">
                        <div className="p-2 rounded-lg bg-slate-50 dark:bg-[#0D1628]">
                          <div className="text-slate-400">Plays</div>
                          <div className="font-mono font-bold">{st?.plays ?? m.plays}</div>
                        </div>
                        <div className="p-2 rounded-lg bg-slate-50 dark:bg-[#0D1628]">
                          <div className="text-slate-400">Learners</div>
                          <div className="font-mono font-bold">{st?.learnersCount ?? 0}</div>
                        </div>
                        <div className="p-2 rounded-lg bg-slate-50 dark:bg-[#0D1628]">
                          <div className="text-slate-400">Memorized</div>
                          <div className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                            {st?.fullyMemorizedCount ?? 0}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 border-t border-slate-100 dark:border-slate-800 pt-3">
                      <button
                        type="button"
                        onClick={() => handleTogglePublish(m.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        {m.isPublished ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                        <span>{m.isPublished ? t.unpublishCourse : t.publishCourse}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openMezmurModal(m)}
                        className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setMezmurToDelete(m)}
                        className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-500 ml-auto cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 2. CATEGORIES */}
        {activePage === 'categories' && (
          <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">{t.categoriesTab}</h2>
              <button
                type="button"
                onClick={() => {
                  setEditingCat(null);
                  setCatNameAm('');
                  setCatNameEn('');
                  setCatNameOm('');
                  setCatDesc('');
                  setShowCatModal(true);
                }}
                className="px-4 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] text-xs font-bold cursor-pointer"
              >
                + {t.create}
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {categories.map((c) => (
                <div
                  key={c.id}
                  className="p-4 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 flex items-center justify-between"
                >
                  <div>
                    <div className="text-sm font-bold">{pickLang(lang, c.nameAm, c.name, c.nameOm)}</div>
                    <div className="text-xs text-slate-500">{c.description}</div>
                  </div>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCat(c);
                        setCatNameAm(c.nameAm);
                        setCatNameEn(c.name);
                        setCatNameOm(c.nameOm || '');
                        setCatDesc(c.description || '');
                        setShowCatModal(true);
                      }}
                      className="p-1.5 rounded-lg bg-white dark:bg-slate-800 cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/v1/mezmur-categories/${c.id}`, { method: 'DELETE' });
                        triggerRefresh();
                      }}
                      className="p-1.5 rounded-lg text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 3. PLAYLISTS */}
        {activePage === 'playlists' && (
          <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">{t.playlistsTab}</h2>
              <button
                type="button"
                onClick={() => {
                  setEditingPl(null);
                  setPlNameAm('');
                  setPlNameEn('');
                  setPlNameOm('');
                  setPlPublic(true);
                  setPlMezmurIds([]);
                  setShowPlModal(true);
                }}
                className="px-4 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] text-xs font-bold cursor-pointer"
              >
                + {t.create}
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {playlists.map((pl) => (
                <div
                  key={pl.id}
                  className="p-4 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 flex items-center justify-between"
                >
                  <div>
                    <div className="text-sm font-bold">{pickLang(lang, pl.nameAm, pl.name, pl.nameOm)}</div>
                    <div className="text-xs text-slate-500">
                      {pl.mezmurIds.length} tracks · {pl.isPublic ? 'Public' : 'Private'}
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPl(pl);
                        setPlNameAm(pl.nameAm);
                        setPlNameEn(pl.name);
                        setPlNameOm(pl.nameOm || '');
                        setPlPublic(pl.isPublic);
                        setPlMezmurIds(pl.mezmurIds);
                        setShowPlModal(true);
                      }}
                      className="p-1.5 rounded-lg bg-white dark:bg-slate-800 cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/v1/playlists/${pl.id}`, { method: 'DELETE' });
                        triggerRefresh();
                      }}
                      className="p-1.5 rounded-lg text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 4. REHEARSAL SCHEDULES */}
        {activePage === 'rehearsals' && (
          <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">{t.rehearsalScheduleTitle}</h2>
              <button
                type="button"
                onClick={() => openRehModal()}
                className="px-4 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] text-xs font-bold cursor-pointer"
              >
                + {t.create}
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {rehearsals.map((r) => (
                <div
                  key={r.id}
                  className="p-4 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 space-y-2"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="text-sm font-bold">{pickLang(lang, r.titleAm, r.title, r.titleOm)}</div>
                      <div className="text-xs text-[#9C761B] dark:text-[#C9A646] font-semibold">
                        {r.dayOfWeek} · {r.startTime} - {r.endTime}
                      </div>
                      <div className="text-xs text-slate-500">{r.location} · {r.choirGroup}</div>
                    </div>
                    <div className="flex gap-1">
                      <button type="button" onClick={() => openRehModal(r)} className="p-1.5 rounded-lg bg-white dark:bg-slate-800 cursor-pointer">
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/v1/rehearsals/${r.id}`, { method: 'DELETE' });
                          triggerRefresh();
                        }}
                        className="p-1.5 rounded-lg text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 5. STUDENT LYRICS SUBMISSIONS QUEUE */}
        {activePage === 'submissions' && (
          <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <h2 className="text-base font-bold">
              {t.submitLyricsTitle} ({submissions.length})
            </h2>
            {submissions.length === 0 ? (
              <p className="text-xs text-slate-500">{t.empty}</p>
            ) : (
              <div className="space-y-3">
                {submissions.map((sub) => (
                  <div
                    key={sub.id}
                    className="p-4 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 space-y-3 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold">{pickLang(lang, sub.titleAm, sub.title, sub.titleOm)}</div>
                        <div className="text-slate-500">
                          {sub.studentName} · {sub.category} · {sub.language}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded font-bold ${
                          sub.status === 'PROMOTED'
                            ? 'bg-emerald-100 text-emerald-700'
                            : sub.status === 'REJECTED'
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {sub.status}
                      </span>
                    </div>
                    <pre className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 whitespace-pre-wrap font-sans max-h-32 overflow-y-auto">
                      {sub.lyrics}
                    </pre>
                    {sub.status === 'PENDING' && (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          placeholder={t.teacherNotes}
                          value={subNotes[sub.id] || ''}
                          onChange={(e) => setSubNotes((p) => ({ ...p, [sub.id]: e.target.value }))}
                          className="flex-1 min-w-[180px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5"
                        />
                        <button
                          type="button"
                          onClick={() => handlePromoteSubmission(sub.id)}
                          className="px-3.5 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>{t.promoteToLibrary}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRejectSubmission(sub.id)}
                          className="px-3.5 py-2 rounded-xl bg-rose-600 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>{t.reject}</span>
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Mezmur Modal */}
      {showMezmurModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-700 p-6 space-y-4 max-h-[88vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">{editingMezmur ? t.editMezmur : t.addMezmur}</h3>
              <button type="button" onClick={() => setShowMezmurModal(false)}><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleSaveMezmur} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input type="text" required placeholder="Title (Amharic)" value={mezTitleAm} onChange={(e) => setMezTitleAm(e.target.value)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
                <input type="text" placeholder="Title (English)" value={mezTitleEn} onChange={(e) => setMezTitleEn(e.target.value)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
                <input type="text" placeholder="Title (Oromoo)" value={mezTitleOm} onChange={(e) => setMezTitleOm(e.target.value)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <select value={mezCategory} onChange={(e) => setMezCategory(e.target.value)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5">
                  {categories.map((c) => <option key={c.id} value={c.nameAm}>{c.nameAm}</option>)}
                </select>
                <select value={mezLanguage} onChange={(e) => setMezLanguage(e.target.value as any)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5">
                  <option value="AMHARIC">AMHARIC</option>
                  <option value="GEEZ">GEEZ</option>
                  <option value="OROMO">OROMO</option>
                  <option value="TIGRINYA">TIGRINYA</option>
                </select>
                <input type="text" placeholder="Choir Name" value={mezChoirAm} onChange={(e) => setMezChoirAm(e.target.value)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
                <input type="text" placeholder="Duration (04:20)" value={mezDuration} onChange={(e) => setMezDuration(e.target.value)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="font-semibold block mb-1">Audio File (MP3/M4A)</label>
                  <input type="file" accept="audio/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleUploadMedia(f, 'audio'); }} />
                  {mezAudioFileName && <div className="text-emerald-600">{mezAudioFileName}</div>}
                </div>
                <div>
                  <label className="font-semibold block mb-1">Cover Art</label>
                  <input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleUploadMedia(f, 'cover'); }} />
                </div>
              </div>
              {uploadingAudio && <div className="text-amber-500">{t.loading}</div>}
              <input type="url" placeholder={t.audioFileUrl} value={mezAudioUrl} onChange={(e) => setMezAudioUrl(e.target.value)} className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
              <textarea rows={3} placeholder="Ge'ez / Primary Lyrics (separate verses with blank line)..." value={mezLyricsGeEz} onChange={(e) => setMezLyricsGeEz(e.target.value)} className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
              <textarea rows={2} placeholder="Amharic Lyrics (am)..." value={mezLyricsAm} onChange={(e) => setMezLyricsAm(e.target.value)} className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
              <textarea rows={2} placeholder="Afaan Oromoo Lyrics (om)..." value={mezLyricsOm} onChange={(e) => setMezLyricsOm(e.target.value)} className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
              <textarea rows={2} placeholder="English Lyrics (en)..." value={mezLyricsEn} onChange={(e) => setMezLyricsEn(e.target.value)} className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input type="text" placeholder="Copyright / Choir Source" value={mezCopyright} onChange={(e) => setMezCopyright(e.target.value)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
                <input type="text" placeholder="Rehearsal Note" value={mezRehearsalNote} onChange={(e) => setMezRehearsalNote(e.target.value)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowMezmurModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700">{t.cancel}</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] font-bold cursor-pointer">{t.save}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Category Modal */}
      {showCatModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-700 p-6 space-y-4">
            <h3 className="text-base font-bold">{t.categoriesTab}</h3>
            <form onSubmit={handleSaveCategory} className="space-y-3 text-xs">
              <input type="text" required placeholder="Name (Amharic)" value={catNameAm} onChange={(e) => setCatNameAm(e.target.value)} className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
              <input type="text" placeholder="Name (English)" value={catNameEn} onChange={(e) => setCatNameEn(e.target.value)} className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
              <input type="text" placeholder="Name (Oromoo)" value={catNameOm} onChange={(e) => setCatNameOm(e.target.value)} className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
              <input type="text" placeholder="Description" value={catDesc} onChange={(e) => setCatDesc(e.target.value)} className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowCatModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700">{t.cancel}</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] font-bold cursor-pointer">{t.save}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Playlist Modal */}
      {showPlModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-700 p-6 space-y-4">
            <h3 className="text-base font-bold">{t.playlistsTab}</h3>
            <form onSubmit={handleSavePlaylist} className="space-y-3 text-xs">
              <input type="text" required placeholder="Playlist Name (Amharic)" value={plNameAm} onChange={(e) => setPlNameAm(e.target.value)} className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
              <input type="text" placeholder="Playlist Name (English)" value={plNameEn} onChange={(e) => setPlNameEn(e.target.value)} className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={plPublic} onChange={(e) => setPlPublic(e.target.checked)} />
                <span>Public to all students</span>
              </label>
              <div className="max-h-40 overflow-y-auto space-y-1 p-2 rounded-xl bg-slate-50 dark:bg-[#0D1628]">
                {mezmurs.map((m) => (
                  <label key={m.id} className="flex items-center gap-2 cursor-pointer py-1">
                    <input
                      type="checkbox"
                      checked={plMezmurIds.includes(m.id)}
                      onChange={(e) =>
                        setPlMezmurIds((p) => (e.target.checked ? [...p, m.id] : p.filter((x) => x !== m.id)))
                      }
                    />
                    <span>{pickLang(lang, m.titleAm, m.title, m.titleOm)}</span>
                  </label>
                ))}
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowPlModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700">{t.cancel}</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] font-bold cursor-pointer">{t.save}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Rehearsal Modal */}
      {showRehModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-700 p-6 space-y-4">
            <h3 className="text-base font-bold">{t.rehearsalScheduleTitle}</h3>
            <form onSubmit={handleSaveRehearsal} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input type="text" required placeholder="Title (Amharic)" value={rehTitleAm} onChange={(e) => setRehTitleAm(e.target.value)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
                <input type="text" placeholder="Title (English)" value={rehTitleEn} onChange={(e) => setRehTitleEn(e.target.value)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
                <input type="text" placeholder="Title (Oromoo)" value={rehTitleOm} onChange={(e) => setRehTitleOm(e.target.value)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input type="text" placeholder="Day" value={rehDay} onChange={(e) => setRehDay(e.target.value)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
                <input type="time" value={rehStart} onChange={(e) => setRehStart(e.target.value)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
                <input type="time" value={rehEnd} onChange={(e) => setRehEnd(e.target.value)} className="bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
              </div>
              <input type="text" placeholder="Location" value={rehLocation} onChange={(e) => setRehLocation(e.target.value)} className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
              <input type="text" placeholder="Choir Group" value={rehGroup} onChange={(e) => setRehGroup(e.target.value)} className="w-full bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowRehModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700">{t.cancel}</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] font-bold cursor-pointer">{t.save}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Mezmur Confirmation */}
      {mezmurToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#111C33] border border-rose-500/40 p-6 space-y-4">
            <div className="flex items-center gap-2 text-rose-500">
              <AlertTriangle className="w-5 h-5" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">{t.delete}</h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">{mezmurToDelete.titleAm}</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setMezmurToDelete(null)} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs">{t.cancel}</button>
              <button type="button" onClick={confirmDeleteMezmur} className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer">{t.delete}</button>
            </div>
          </div>
        </div>
      )}

      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNavigateCourse={() => setPortalPage('catalog')}
        onNavigateMezmur={() => setPortalPage('catalog')}
        onNavigateCalendar={() => setPortalPage('rehearsals')}
      />
    </PortalShell>
  );
};
