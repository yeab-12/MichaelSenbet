import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { onAuthStateChanged, signOut as firebaseSignOut } from 'firebase/auth';
import { auth } from '../firebase/config.ts';
import {
  User,
  Mezmur,
  UserRole,
  MezmurMemorizationRecord,
  NotificationItem,
  SchoolSettings,
  SiteContent,
  DailyVerse,
} from '../types.ts';
import { translations, Language, getTranslation, TranslationKey } from '../i18n/translations.ts';
import { apiFetch } from '../utils/authFetch.ts';

interface Toast {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

export type ThemeMode = 'light' | 'dark';
export type FontScaleMode = 'normal' | 'large';

interface AppContextType {
  currentUser: User | null;
  setCurrentUser: (user: User | null) => void;
  lang: Language;
  setLang: (lang: Language) => void;
  t: typeof translations['am'];
  theme: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
  toggleTheme: () => void;
  fontScale: FontScaleMode;
  setFontScale: (scale: FontScaleMode) => void;
  dataSaver: boolean;
  setDataSaver: (val: boolean) => void;

  activeTab: string;
  setActiveTab: (tab: string) => void;
  portalPage: string;
  setPortalPage: (page: string) => void;
  resetTokenParam: string | null;
  setResetTokenParam: (tok: string | null) => void;
  selectedCourseId: string | null;
  setSelectedCourseId: (id: string | null) => void;
  selectedLessonId: string | null;
  setSelectedLessonId: (id: string | null) => void;
  selectedQuizId: string | null;
  setSelectedQuizId: (id: string | null) => void;

  // Global site bundle & notifications
  schoolSettings: SchoolSettings | null;
  siteContent: SiteContent | null;
  dailyVerse: DailyVerse | null;
  notifications: NotificationItem[];
  unreadNotificationsCount: number;
  refreshNotifications: () => Promise<void>;

  // Audio Player
  currentMezmur: Mezmur | null;
  isPlaying: boolean;
  audioProgress: number;
  audioCurrentTime: string;
  audioDuration: string;
  volume: number;
  lyricsModalOpen: boolean;
  setLyricsModalOpen: (open: boolean) => void;
  playMezmur: (mezmur: Mezmur) => void;
  togglePlay: () => void;
  seekAudio: (percent: number) => void;
  changeVolume: (vol: number) => void;

  // Favorites, Memorization & Offline Cache
  favoriteMezmurIds: string[];
  toggleFavoriteMezmur: (id: string) => void;
  mezmurMemorizations: Record<string, MezmurMemorizationRecord>;
  toggleVerseMemorized: (mezmurId: string, verseIndex: number) => Promise<void>;
  toggleSongMemorized: (mezmurId: string, songMemorized: boolean) => Promise<void>;
  offlineSavedMezmurs: Record<string, Mezmur>;
  saveMezmurOffline: (mezmur: Mezmur) => Promise<void>;
  removeMezmurOffline: (mezmurId: string) => Promise<void>;

  // Auth & Role Switching
  switchRole: (role: UserRole) => Promise<void>;
  demoRoleSwitcherEnabled: boolean;
  emailDeliveryConfigured: boolean;
  logout: () => Promise<void>;
  firebaseReady: boolean;

  // Toasts
  toasts: Toast[];
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
  removeToast: (id: string) => void;

  // Refresh trigger
  refreshTimestamp: number;
  triggerRefresh: () => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const GUEST_USER: User = {
  id: 'guest',
  name: 'Public Visitor (እንግዳ)',
  email: 'guest@stmichael.org',
  role: 'PUBLIC',
  status: 'ACTIVE',
  createdAt: new Date().toISOString(),
};

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Language>(() => {
    try {
      const saved = window.localStorage.getItem('stmichael_lang');
      if (saved === 'am' || saved === 'en' || saved === 'om') return saved;
    } catch {
      // ignore
    }
    return 'am';
  });

  const [theme, setThemeState] = useState<ThemeMode>(() => {
    try {
      const saved = window.localStorage.getItem('stmichael_theme');
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // ignore
    }
    return 'light';
  });

  const [fontScale, setFontScaleState] = useState<FontScaleMode>(() => {
    try {
      const saved = window.localStorage.getItem('stmichael_font_scale');
      if (saved === 'normal' || saved === 'large') return saved;
    } catch {
      // ignore
    }
    return 'normal';
  });

  const [dataSaver, setDataSaverState] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('stmichael_data_saver') === 'true';
    } catch {
      return false;
    }
  });

  const [currentUser, setCurrentUser] = useState<User | null>(GUEST_USER);
  const [activeTab, setActiveTab] = useState<string>('home');
  const [portalPage, setPortalPage] = useState<string>('dashboard');
  const [resetTokenParam, setResetTokenParam] = useState<string | null>(null);
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);
  const [selectedQuizId, setSelectedQuizId] = useState<string | null>(null);

  const [schoolSettings, setSchoolSettings] = useState<SchoolSettings | null>(null);
  const [siteContent, setSiteContent] = useState<SiteContent | null>(null);
  const [dailyVerse, setDailyVerse] = useState<DailyVerse | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const [favoriteMezmurIds, setFavoriteMezmurIds] = useState<string[]>(['mez-1']);
  const [mezmurMemorizations, setMezmurMemorizations] = useState<Record<string, MezmurMemorizationRecord>>({});
  const [offlineSavedMezmurs, setOfflineSavedMezmurs] = useState<Record<string, Mezmur>>(() => {
    try {
      const raw = window.localStorage.getItem('stmichael_offline_mezmurs');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [refreshTimestamp, setRefreshTimestamp] = useState<number>(Date.now());
  const [firebaseReady, setFirebaseReady] = useState<boolean>(false);
  const [demoRoleSwitcherEnabled, setDemoRoleSwitcherEnabled] = useState<boolean>(true);
  const [emailDeliveryConfigured, setEmailDeliveryConfigured] = useState<boolean>(true);

  // Audio state
  const [currentMezmur, setCurrentMezmur] = useState<Mezmur | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [audioProgress, setAudioProgress] = useState<number>(0);
  const [audioCurrentTime, setAudioCurrentTime] = useState<string>('00:00');
  const [audioDuration, setAudioDuration] = useState<string>('04:12');
  const [volume, setVolume] = useState<number>(0.85);
  const [lyricsModalOpen, setLyricsModalOpen] = useState<boolean>(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);

  const setLang = (next: Language) => {
    setLangState(next);
    try {
      window.localStorage.setItem('stmichael_lang', next);
      document.documentElement.lang = next;
    } catch {
      // ignore
    }
  };

  const setTheme = (next: ThemeMode) => {
    setThemeState(next);
    try {
      window.localStorage.setItem('stmichael_theme', next);
    } catch {
      // ignore
    }
  };

  const toggleTheme = () => setTheme(theme === 'light' ? 'dark' : 'light');

  const setFontScale = (next: FontScaleMode) => {
    setFontScaleState(next);
    try {
      window.localStorage.setItem('stmichael_font_scale', next);
    } catch {
      // ignore
    }
  };

  const setDataSaver = (next: boolean) => {
    setDataSaverState(next);
    try {
      window.localStorage.setItem('stmichael_data_saver', String(next));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.style.fontSize = fontScale === 'large' ? '18px' : '16px';
  }, [fontScale]);

  // Monitor Firebase Auth readiness
  useEffect(() => {
    if (!auth) {
      setFirebaseReady(true);
      return;
    }
    const unsub = onAuthStateChanged(auth, () => {
      setFirebaseReady(true);
    });
    return () => unsub();
  }, []);

  // Load public bundle (school settings, CMS site content, daily verse)
  useEffect(() => {
    apiFetch('/api/v1/site/public-bundle')
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          if (data.schoolSettings) setSchoolSettings(data.schoolSettings);
          if (data.siteContent) setSiteContent(data.siteContent);
          if (data.dailyVerse) setDailyVerse(data.dailyVerse);
          if (typeof data.emailDeliveryConfigured === 'boolean') {
            setEmailDeliveryConfigured(data.emailDeliveryConfigured);
          }
        }
      })
      .catch(() => {});
  }, [refreshTimestamp]);

  const refreshNotifications = async () => {
    if (!currentUser || currentUser.role === 'PUBLIC') {
      setNotifications([]);
      return;
    }
    try {
      const res = await apiFetch('/api/v1/notifications/my');
      const data = await res.json();
      if (data.success && Array.isArray(data.notifications)) {
        setNotifications(data.notifications);
      }
    } catch {
      // ignore
    }
  };

  // Load saved favorites, notifications & memorization progress when currentUser changes
  useEffect(() => {
    try {
      const key = `stmichael_favs_${currentUser?.id || 'guest'}`;
      const raw = window.localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setFavoriteMezmurIds(parsed);
      }
    } catch {
      // ignore
    }

    if (!currentUser || currentUser.role === 'PUBLIC') {
      setMezmurMemorizations({});
      setNotifications([]);
      return;
    }

    apiFetch('/api/v1/mezmurs/memorization/my')
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.records)) {
          const map: Record<string, MezmurMemorizationRecord> = {};
          data.records.forEach((rec: MezmurMemorizationRecord) => {
            map[rec.mezmurId] = rec;
          });
          setMezmurMemorizations(map);
        }
      })
      .catch(() => {});

    refreshNotifications();
  }, [currentUser?.id, currentUser?.role, refreshTimestamp]);

  // Initialize Audio
  useEffect(() => {
    const audio = new Audio();
    audio.volume = volume;
    audioRef.current = audio;

    const handleTimeUpdate = () => {
      if (audio.duration && !isNaN(audio.duration)) {
        const percent = (audio.currentTime / audio.duration) * 100;
        setAudioProgress(percent);
        const mins = Math.floor(audio.currentTime / 60);
        const secs = Math.floor(audio.currentTime % 60);
        setAudioCurrentTime(`${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`);
      }
    };

    const handleLoadedMetadata = () => {
      if (audio.duration && !isNaN(audio.duration)) {
        const mins = Math.floor(audio.duration / 60);
        const secs = Math.floor(audio.duration % 60);
        setAudioDuration(`${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`);
      }
    };

    const handleEnded = () => {
      setIsPlaying(false);
      setAudioProgress(0);
      setAudioCurrentTime('00:00');
    };

    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('ended', handleEnded);

    return () => {
      audio.pause();
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('ended', handleEnded);
    };
  }, []);

  // Fetch initial httpOnly cookie session
  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    const loadSession = async (attempt = 0): Promise<void> => {
      try {
        const res = await apiFetch('/api/v1/auth/me', { signal: controller.signal });
        const data = await res.json();
        if (cancelled) return;
        if (data.success && data.user) {
          setCurrentUser(data.user);
        }
        if (typeof data.demoRoleSwitcherEnabled === 'boolean') {
          setDemoRoleSwitcherEnabled(data.demoRoleSwitcherEnabled);
        }
        if (typeof data.emailDeliveryConfigured === 'boolean') {
          setEmailDeliveryConfigured(data.emailDeliveryConfigured);
        }
      } catch (err: any) {
        if (cancelled || err?.name === 'AbortError') return;
        if (attempt < 1) {
          await new Promise((r) => setTimeout(r, 400));
          if (!cancelled) return loadSession(attempt + 1);
          return;
        }
        console.warn('Initial session check deferred:', err instanceof Error ? err.message : err);
      }
    };

    void loadSession();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [refreshTimestamp]);

  const triggerRefresh = () => setRefreshTimestamp(Date.now());

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
    const id = `toast-${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      removeToast(id);
    }, 4500);
  };

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const playMezmur = (mezmur: Mezmur) => {
    setCurrentMezmur(mezmur);
    apiFetch(`/api/v1/mezmurs/${mezmur.id}/play`, { method: 'POST' }).catch(() => {});
    if (audioRef.current) {
      audioRef.current.src = mezmur.audioUrl;
      audioRef.current
        .play()
        .then(() => {
          setIsPlaying(true);
        })
        .catch(() => {
          setIsPlaying(true);
        });
    }
  };

  const togglePlay = () => {
    if (!currentMezmur) return;
    if (isPlaying) {
      audioRef.current?.pause();
      setIsPlaying(false);
    } else {
      audioRef.current
        ?.play()
        .then(() => {
          setIsPlaying(true);
        })
        .catch(() => {});
    }
  };

  const seekAudio = (percent: number) => {
    if (audioRef.current && audioRef.current.duration) {
      audioRef.current.currentTime = (percent / 100) * audioRef.current.duration;
      setAudioProgress(percent);
    }
  };

  const changeVolume = (vol: number) => {
    setVolume(vol);
    if (audioRef.current) {
      audioRef.current.volume = vol;
    }
  };

  const toggleFavoriteMezmur = (id: string) => {
    setFavoriteMezmurIds((prev) => {
      const exists = prev.includes(id);
      const next = exists ? prev.filter((item) => item !== id) : [...prev, id];
      try {
        window.localStorage.setItem(`stmichael_favs_${currentUser?.id || 'guest'}`, JSON.stringify(next));
      } catch {
        // ignore
      }
      showToast(
        exists ? 'ከተወዳጆች ተወግዷል (Removed from favorites)' : 'ወደ ተወዳጆች ተጨምሯል (Added to favorites)',
        'info'
      );
      return next;
    });
  };

  const saveMezmurOffline = async (mezmur: Mezmur) => {
    try {
      if ('caches' in window && mezmur.audioUrl && !dataSaver) {
        const cache = await caches.open('stmichael-mezmurs-v1');
        await cache.add(mezmur.audioUrl).catch(() => {});
      }
    } catch {
      // Cache API optional
    }
    setOfflineSavedMezmurs((prev) => {
      const next = { ...prev, [mezmur.id]: mezmur };
      try {
        window.localStorage.setItem('stmichael_offline_mezmurs', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
    showToast(getTranslation(lang).offlineSavedBadge, 'success');
  };

  const removeMezmurOffline = async (mezmurId: string) => {
    setOfflineSavedMezmurs((prev) => {
      const next = { ...prev };
      const target = next[mezmurId];
      delete next[mezmurId];
      try {
        window.localStorage.setItem('stmichael_offline_mezmurs', JSON.stringify(next));
        if ('caches' in window && target?.audioUrl) {
          caches.open('stmichael-mezmurs-v1').then((c) => c.delete(target.audioUrl)).catch(() => {});
        }
      } catch {
        // ignore
      }
      return next;
    });
    showToast(getTranslation(lang).remove, 'info');
  };

  const toggleVerseMemorized = async (mezmurId: string, verseIndex: number) => {
    const currentT = getTranslation(lang);
    if (!currentUser || currentUser.role === 'PUBLIC') {
      showToast(currentT.signInToMemorize, 'info');
      return;
    }
    try {
      const res = await apiFetch(`/api/v1/mezmurs/${mezmurId}/memorization`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toggleVerseIndex: verseIndex }),
      });
      const data = await res.json();
      if (data.success && data.record) {
        setMezmurMemorizations((prev) => ({
          ...prev,
          [mezmurId]: data.record,
        }));
      }
    } catch {
      showToast('Failed to update verse memorization', 'error');
    }
  };

  const toggleSongMemorized = async (mezmurId: string, songMemorized: boolean) => {
    const currentT = getTranslation(lang);
    if (!currentUser || currentUser.role === 'PUBLIC') {
      showToast(currentT.signInToMemorize, 'info');
      return;
    }
    try {
      const res = await apiFetch(`/api/v1/mezmurs/${mezmurId}/memorization`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ songMemorized }),
      });
      const data = await res.json();
      if (data.success && data.record) {
        setMezmurMemorizations((prev) => ({
          ...prev,
          [mezmurId]: data.record,
        }));
        if (songMemorized) {
          showToast(currentT.songMemorized, 'success');
        }
      }
    } catch {
      showToast('Failed to update song memorization', 'error');
    }
  };

  const switchRole = async (role: UserRole) => {
    try {
      const res = await apiFetch('/api/v1/auth/switch-role', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role }),
      });
      const data = await res.json();
      if (data.success && data.user) {
        setCurrentUser(data.user);
        setPortalPage('dashboard');
        triggerRefresh();
        const currentT = getTranslation(lang);
        const roleLabel = currentT[`role_${role}` as TranslationKey] || role;
        showToast(`${roleLabel}`, 'success');
        if (role === 'PUBLIC') {
          setActiveTab('home');
        } else {
          setActiveTab('dashboard');
        }
      }
    } catch (err) {
      console.error('Role switch failed', err);
      showToast('Failed to switch role', 'error');
    }
  };

  const logout = async () => {
    try {
      await apiFetch('/api/v1/auth/logout', { method: 'POST' });
      if (auth?.currentUser) {
        await firebaseSignOut(auth).catch(() => {});
      }
    } finally {
      setCurrentUser(GUEST_USER);
      setActiveTab('home');
      setPortalPage('dashboard');
      triggerRefresh();
      const currentT = getTranslation(lang);
      showToast(currentT.logout, 'info');
    }
  };

  const t = getTranslation(lang);
  const unreadNotificationsCount = notifications.filter((n) => !n.read).length;

  return (
    <AppContext.Provider
      value={{
        currentUser,
        setCurrentUser,
        lang,
        setLang,
        t,
        theme,
        setTheme,
        toggleTheme,
        fontScale,
        setFontScale,
        dataSaver,
        setDataSaver,
        activeTab,
        setActiveTab,
        portalPage,
        setPortalPage,
        resetTokenParam,
        setResetTokenParam,
        selectedCourseId,
        setSelectedCourseId,
        selectedLessonId,
        setSelectedLessonId,
        selectedQuizId,
        setSelectedQuizId,
        schoolSettings,
        siteContent,
        dailyVerse,
        notifications,
        unreadNotificationsCount,
        refreshNotifications,
        currentMezmur,
        isPlaying,
        audioProgress,
        audioCurrentTime,
        audioDuration,
        volume,
        lyricsModalOpen,
        setLyricsModalOpen,
        playMezmur,
        togglePlay,
        seekAudio,
        changeVolume,
        favoriteMezmurIds,
        toggleFavoriteMezmur,
        mezmurMemorizations,
        toggleVerseMemorized,
        toggleSongMemorized,
        offlineSavedMezmurs,
        saveMezmurOffline,
        removeMezmurOffline,
        switchRole,
        demoRoleSwitcherEnabled,
        emailDeliveryConfigured,
        logout,
        firebaseReady,
        toasts,
        showToast,
        removeToast,
        refreshTimestamp,
        triggerRefresh,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used within an AppProvider');
  return context;
};
