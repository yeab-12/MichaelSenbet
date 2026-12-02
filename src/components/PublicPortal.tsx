import React, { useEffect, useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Cross,
  FileText,
  HelpCircle,
  Image as ImageIcon,
  KeyRound,
  Mail,
  MapPin,
  Music,
  Phone,
  Play,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { auth, googleProvider } from '../firebase/config.ts';
import { Announcement, Course, Mezmur, SchoolEvent, SiteGalleryItem } from '../types.ts';
import { pickLang } from '../i18n/translations.ts';
import { apiFetch } from '../utils/authFetch.ts';
import { formatDualDateText } from '../utils/ethiopianCalendar.ts';
import { MezmurMemorizationCard, MezmurOverallProgressBar } from './MezmurMemorizationCard.tsx';
import { CertificateVerifyPage } from './CertificateVerifyPage.tsx';

function computeAgeFromIso(dob: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) return null;
  const birth = new Date(`${dob}T00:00:00Z`);
  if (Number.isNaN(birth.getTime())) return null;
  const now = new Date();
  let age = now.getUTCFullYear() - birth.getUTCFullYear();
  const mDiff = now.getUTCMonth() - birth.getUTCMonth();
  if (mDiff < 0 || (mDiff === 0 && now.getUTCDate() < birth.getUTCDate())) age--;
  return age;
}

export const PublicPortal: React.FC = () => {
  const {
    currentUser,
    lang,
    t,
    activeTab,
    setActiveTab,
    showToast,
    refreshTimestamp,
    setCurrentUser,
    triggerRefresh,
    schoolSettings,
    siteContent,
    dailyVerse,
    resetTokenParam,
    playMezmur,
    emailDeliveryConfigured,
  } = useApp();

  const [courses, setCourses] = useState<Course[]>([]);
  const [mezmurs, setMezmurs] = useState<Mezmur[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [events, setEvents] = useState<SchoolEvent[]>([]);

  // Filters
  const [selectedLevel, setSelectedLevel] = useState<string>('ALL');
  const [courseSearch, setCourseSearch] = useState<string>('');
  const [mezmurSearch, setMezmurSearch] = useState<string>('');
  const [previewCourse, setPreviewCourse] = useState<Course | null>(null);
  const [lightboxItem, setLightboxItem] = useState<SiteGalleryItem | null>(null);
  const [openFaqId, setOpenFaqId] = useState<string | null>(null);

  // Registration Form State
  const [regName, setRegName] = useState('');
  const [regBaptismalName, setRegBaptismalName] = useState('');
  const [regBaptismStatus, setRegBaptismStatus] = useState<'BAPTIZED' | 'CATECHUMEN' | 'UNKNOWN'>('BAPTIZED');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regDateOfBirth, setRegDateOfBirth] = useState('2010-05-14');
  const [regGuardianName, setRegGuardianName] = useState('');
  const [regGuardianPhone, setRegGuardianPhone] = useState('');
  const [regGuardianEmail, setRegGuardianEmail] = useState('');
  const [regGuardianConsent, setRegGuardianConsent] = useState(false);
  const [regSpiritualFather, setRegSpiritualFather] = useState('');
  const [regCohort, setRegCohort] = useState('ክፍል ፲ (Grade 10)');
  const [regSuccessMessage, setRegSuccessMessage] = useState<string | null>(null);
  const [regErrorMessage, setRegErrorMessage] = useState<string | null>(null);
  const [isRegisterSubmitting, setIsRegisterSubmitting] = useState(false);

  // Login Form State
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isLoginSubmitting, setIsLoginSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  // Forgot & Reset Password State (cookie-safe, no localStorage tokens)
  const [forgotEmail, setForgotEmail] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get('email') || '';
    } catch {
      return '';
    }
  });
  const [forgotInfoBanner, setForgotInfoBanner] = useState<string | null>(null);
  const [forgotUnavailable, setForgotUnavailable] = useState(false);
  const [resetEmail, setResetEmail] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get('email') || '';
    } catch {
      return '';
    }
  });
  const [resetTokenInput, setResetTokenInput] = useState(resetTokenParam || '');
  const [newResetPassword, setNewResetPassword] = useState('');
  const [resetSuccessMsg, setResetSuccessMsg] = useState<string | null>(null);

  // Contact Form State
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactSubject, setContactSubject] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactSent, setContactSent] = useState(false);

  useEffect(() => {
    if (resetTokenParam) setResetTokenInput(resetTokenParam);
  }, [resetTokenParam]);

  // Dynamic SEO page title
  useEffect(() => {
    const brand = schoolSettings
      ? pickLang(lang, schoolSettings.schoolNameAm, schoolSettings.schoolNameEn, schoolSettings.schoolNameOm)
      : t.shortBrand;
    const labelMap: Record<string, string> = {
      home: t.navHome,
      courses: t.navCourses,
      mezmurs: t.navMezmurs,
      events: t.navEvents,
      announcements: t.navAnnouncements,
      gallery: t.navGallery,
      about: t.navAbout,
      contact: t.navContact,
      faq: t.navFaq,
      privacy: t.navPrivacy,
      terms: t.navTerms,
      verify: t.verifyCertificateTitle,
      login: t.login,
      register: t.studentRegister,
      'forgot-password': t.forgotPassword,
      'reset-password': t.resetPassword,
    };
    const sub = labelMap[activeTab] || t.navHome;
    document.title = `${sub} · ${brand}`;
  }, [activeTab, lang, schoolSettings, t]);

  useEffect(() => {
    apiFetch('/api/v1/courses')
      .then((res) => res.json())
      .then((data) => {
        if (data.success) setCourses(data.courses || []);
      })
      .catch(() => {});

    apiFetch('/api/v1/mezmurs')
      .then((res) => res.json())
      .then((data) => {
        if (data.success) setMezmurs(data.mezmurs || []);
      })
      .catch(() => {});

    apiFetch('/api/v1/announcements')
      .then((res) => res.json())
      .then((data) => {
        if (data.success) setAnnouncements(data.announcements || []);
      })
      .catch(() => {});

    apiFetch('/api/v1/events')
      .then((res) => res.json())
      .then((data) => {
        if (data.success) setEvents(data.events || []);
      })
      .catch(() => {});
  }, [refreshTimestamp]);

  const computedAge = computeAgeFromIso(regDateOfBirth);
  const isMinorApplicant = computedAge === null ? true : computedAge < 18;

  const parseApiJsonSafe = async (res: Response): Promise<{ data: any | null; isJson: boolean }> => {
    const rawText = await res.text().catch(() => '');
    if (!rawText) return { data: null, isJson: false };
    try {
      return { data: JSON.parse(rawText), isJson: true };
    } catch {
      return { data: null, isJson: false };
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isRegisterSubmitting) return;
    setRegErrorMessage(null);
    setRegSuccessMessage(null);

    if (!regName.trim() || !regEmail.trim()) {
      const msg = pickLang(lang, 'እባክዎ ሙሉ ስም እና ኢሜይል ያስገቡ', 'Please fill required fields', 'Maaloo maqaa fi imeelii guutaa');
      setRegErrorMessage(msg);
      showToast(msg, 'error');
      return;
    }
    if (regPassword.length < 8 || !/[A-Za-z]/.test(regPassword) || !/[0-9]/.test(regPassword)) {
      const msg = pickLang(
        lang,
        'የይለፍ ቃል ቢያንስ 8 ሆሄያት (ፊደላትና ቁጥሮችን ያካተተ) መሆን አለበት',
        'Password must be at least 8 characters with letters and numbers',
        'Jechi iccitii yoo xiqqaate qubee fi lakkoofsa 8 qabaachuu qaba'
      );
      setRegErrorMessage(msg);
      showToast(msg, 'error');
      return;
    }
    if (regPassword !== regConfirmPassword) {
      const msg = pickLang(lang, 'የይለፍ ቃሎቹ አይመሳሰሉም', 'Passwords do not match', 'Jechi iccitii wal hin simu');
      setRegErrorMessage(msg);
      showToast(msg, 'error');
      return;
    }
    if (isMinorApplicant && (!regGuardianName.trim() || (!regGuardianPhone.trim() && !regGuardianEmail.trim()) || !regGuardianConsent)) {
      setRegErrorMessage(t.guardianConsentHeading);
      showToast(t.guardianConsentHeading, 'error');
      return;
    }

    setIsRegisterSubmitting(true);
    try {
      const res = await apiFetch('/api/v1/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: regName,
          baptismalName: regBaptismalName,
          baptismStatus: regBaptismStatus,
          email: regEmail,
          password: regPassword,
          phone: regPhone,
          dateOfBirth: regDateOfBirth,
          guardianName: regGuardianName || undefined,
          guardianPhone: regGuardianPhone || undefined,
          guardianEmail: regGuardianEmail || undefined,
          guardianConsent: regGuardianConsent,
          spiritualFather: regSpiritualFather || undefined,
          cohort: regCohort,
        }),
      });
      const { data } = await parseApiJsonSafe(res);
      if (res.ok && data?.success) {
        setRegSuccessMessage(data.message);
        showToast(pickLang(lang, 'የተማሪ ምዝገባ ተልኳል!', 'Registration submitted for approval', 'Galmeen ergameera!'), 'success');
        setRegName('');
        setRegBaptismalName('');
        setRegEmail('');
        setRegPassword('');
        setRegConfirmPassword('');
        setRegPhone('');
        setRegGuardianName('');
        setRegGuardianPhone('');
        setRegGuardianEmail('');
        setRegGuardianConsent(false);
        setRegSpiritualFather('');
      } else {
        const errMsg =
          data?.message ||
          pickLang(
            lang,
            'ምዝገባውን መላክ አልተቻለም። እባክዎ ትንሽ ቆይተው እንደገና ይሞክሩ።',
            'Unable to complete registration right now. Please try again shortly.',
            'Galmee erguun hin dandaʼamne. Maaloo yeroo muraasa booda irra deebiʼaa yaalaa.'
          );
        setRegErrorMessage(errMsg);
        showToast(errMsg, 'error');
      }
    } catch {
      const netMsg = pickLang(
        lang,
        'ከአገልጋዩ ጋር መገናኘት አልተቻለም። እባክዎ የኢንተርኔት ግንኙነትዎን ያረጋግጡ።',
        'Could not reach the registration server. Please check your connection and try again.',
        'Sarvarii waliin wal qunnamuun hin dandaʼamne. Maaloo irra deebiʼaa yaalaa.'
      );
      setRegErrorMessage(netMsg);
      showToast(netMsg, 'error');
    } finally {
      setIsRegisterSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoginSubmitting) return;
    setLoginError(null);
    setIsLoginSubmitting(true);
    try {
      const res = await apiFetch('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: loginEmail.trim(), password: loginPassword }),
      });
      const { data, isJson } = await parseApiJsonSafe(res);
      if (res.ok && data?.success && data?.user) {
        setCurrentUser(data.user);
        triggerRefresh();
        showToast(`${pickLang(lang, 'እንኳን ደህና መጡ', 'Welcome back', 'Baga nagaan dhuftan')} ${data.user.name}!`, 'success');
        setActiveTab('dashboard');
      } else if (data?.message) {
        setLoginError(data.message);
      } else if (!isJson) {
        setLoginError(
          pickLang(
            lang,
            `መግባት አልተቻለም (HTTP ${res.status})። እባክዎ ትንሽ ቆይተው እንደገና ይሞክሩ።`,
            `Sign in failed (HTTP ${res.status}). Please try again shortly.`,
            `Seenuun hin dandaʼamne (HTTP ${res.status}). Maaloo irra deebiʼaa yaalaa.`
          )
        );
      } else {
        setLoginError(
          pickLang(lang, 'መግባት አልተቻለም። እባክዎ እንደገና ይሞክሩ።', 'Sign in failed. Please try again.', 'Seenuun hin dandaʼamne.')
        );
      }
    } catch {
      setLoginError(
        pickLang(
          lang,
          'ከአገልጋዩ ጋር መገናኘት አልተቻለም።',
          'Could not reach the authentication server. Please try again.',
          'Sarvarii waliin wal qunnamuun hin dandaʼamne.'
        )
      );
    } finally {
      setIsLoginSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (!auth) {
      setLoginError(
        pickLang(
          lang,
          'የGoogle መግቢያ ገና አልተዋቀረም (Firebase Web API Key አልተጨመረም)።',
          'Google Sign-In is awaiting Firebase Web API Key configuration.',
          'Seensiin Google API Key Firebase eeggachaa jira.'
        )
      );
      return;
    }
    setIsGoogleLoading(true);
    setLoginError(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      if (result.user && result.user.email) {
        const idToken = await result.user.getIdToken();
        const res = await apiFetch('/api/v1/auth/google', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idToken,
            name: result.user.displayName || result.user.email.split('@')[0],
          }),
        });
        const { data } = await parseApiJsonSafe(res);
        if (res.ok && data?.success && data?.user) {
          setCurrentUser(data.user);
          triggerRefresh();
          showToast(data.user.name, 'success');
          setActiveTab('dashboard');
        } else {
          setLoginError(data?.message || `Sign in pending or unavailable (HTTP ${res.status})`);
          showToast(data?.message || 'Pending admin approval', 'info');
        }
      }
    } catch (err: any) {
      setLoginError(err.message || 'Google sign-in failed');
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const handleForgotPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/v1/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: forgotEmail }),
    });
    const data = await res.json();
    const unavailable = data.emailDeliveryAvailable === false || data.emailSent === false;
    setForgotUnavailable(unavailable);
    setForgotInfoBanner(
      data.message ||
        (unavailable
          ? t.emailDeliveryUnavailableDesc
          : 'If an account matches this email, single-use reset instructions valid for 30 minutes have been sent.')
    );
    setResetEmail(forgotEmail);
    showToast(
      unavailable
        ? t.forgotPasswordUnavailableToast
        : pickLang(lang, 'የይለፍ ቃል መቀየሪያ መመሪያ ተልኳል', 'Reset instructions dispatched', 'Qajeelfamni ergameera'),
      unavailable ? 'error' : 'info'
    );
  };

  const handleConfirmResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/v1/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: resetEmail,
        token: resetTokenInput,
        newPassword: newResetPassword,
      }),
    });
    const data = await res.json();
    if (data.success) {
      setResetSuccessMsg(data.message);
      showToast(data.message, 'success');
    } else {
      showToast(data.message || 'Invalid or expired token', 'error');
    }
  };

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/v1/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: contactName,
        email: contactEmail,
        phone: contactPhone,
        subject: contactSubject,
        message: contactMessage,
      }),
    });
    const data = await res.json();
    if (data.success) {
      setContactSent(true);
      showToast(data.message || 'Message received', 'success');
      setContactName('');
      setContactEmail('');
      setContactPhone('');
      setContactSubject('');
      setContactMessage('');
    } else {
      showToast(data.message || 'Failed to send message', 'error');
    }
  };

  const filteredCourses = courses.filter((c) => {
    if (selectedLevel !== 'ALL' && c.level !== selectedLevel) return false;
    if (!courseSearch.trim()) return true;
    const q = courseSearch.toLowerCase();
    return `${c.title} ${c.titleAm} ${c.titleOm || ''} ${c.description}`.toLowerCase().includes(q);
  });

  const filteredMezmurs = mezmurs.filter((m) => {
    const q = mezmurSearch.toLowerCase();
    if (!q) return true;
    return `${m.title} ${m.titleAm} ${m.titleOm || ''} ${m.artistChoir} ${m.category}`.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-10 pb-20">
      {/* Maintenance Banner if active */}
      {schoolSettings?.maintenanceMode && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-100 flex items-center gap-3 text-xs sm:text-sm">
          <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>
            {schoolSettings.maintenanceMessage ||
              pickLang(
                lang,
                'መድረኩ ለጊዜው በጥገና ሁኔታ ላይ ነው።',
                'Platform maintenance mode is currently active.',
                'Sirni yeroof suphaa irra jira.'
              )}
          </span>
        </div>
      )}

      {/* HOME TAB */}
      {activeTab === 'home' && (
        <div className="space-y-12">
          {/* Hero Card */}
          <section className="rounded-3xl bg-[#0C1425] text-white p-8 sm:p-12 border border-[#C9A646]/30 shadow-2xl relative overflow-hidden">
            <div className="relative z-10 max-w-3xl space-y-5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#C9A646]/15 border border-[#C9A646]/40 text-xs font-bold text-[#E6C973]">
                <Cross className="w-3.5 h-3.5" />
                <span>{t.parishName}</span>
              </div>
              <h1 className="text-3xl sm:text-5xl font-black tracking-tight leading-tight">
                {t.heroTitlePrefix}{' '}
                <span className="text-[#C9A646]">{t.heroTitleHighlight}</span>{' '}
                {t.heroTitleSuffix}
              </h1>
              <p className="text-sm sm:text-base text-slate-300 leading-relaxed">{t.heroDesc}</p>
              <blockquote className="p-4 rounded-2xl bg-[#131F38] border-l-4 border-[#C9A646] text-xs sm:text-sm text-amber-100 italic">
                {t.heroVerse}
              </blockquote>
              <div className="flex flex-wrap gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveTab(currentUser && currentUser.role !== 'PUBLIC' ? 'dashboard' : 'register')}
                  className="px-6 py-3 rounded-xl bg-[#C9A646] hover:bg-[#D4AF37] text-[#0C1425] text-sm font-bold transition cursor-pointer flex items-center gap-2"
                >
                  <span>
                    {currentUser && currentUser.role !== 'PUBLIC' ? t.studentDashboard : t.enrollNow}
                  </span>
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('courses')}
                  className="px-6 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-sm font-semibold transition cursor-pointer"
                >
                  {t.navCourses}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('mezmurs')}
                  className="px-6 py-3 rounded-xl border border-slate-700 hover:border-[#C9A646] text-slate-200 text-sm font-semibold transition cursor-pointer"
                >
                  {t.navMezmurs}
                </button>
              </div>
            </div>
          </section>

          {/* Daily Spiritual Verse Card */}
          {dailyVerse && (
            <section className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-[#C9A646]/35 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="text-xs font-bold uppercase tracking-wider text-[#9C761B] dark:text-[#C9A646] flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" />
                  <span>{t.dailyVerseHeading}</span>
                </div>
                <p className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-relaxed">
                  «{pickLang(lang, dailyVerse.textAm, dailyVerse.textEn, dailyVerse.textOm)}»
                </p>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  — {pickLang(lang, dailyVerse.referenceAm, dailyVerse.reference, dailyVerse.referenceOm)}
                </p>
              </div>
              <div className="text-xs font-mono text-slate-500 dark:text-slate-400 shrink-0">
                {formatDualDateText(dailyVerse.activeDate, lang)}
              </div>
            </section>
          )}

          {/* Featured Courses */}
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">{t.coursesHeading}</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">{t.coursesSubheading}</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('courses')}
                className="text-xs font-bold text-[#9C761B] dark:text-[#C9A646] hover:underline cursor-pointer"
              >
                {t.all} →
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {courses.slice(0, 3).map((course) => (
                <div
                  key={course.id}
                  className="rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs flex flex-col"
                >
                  <img
                    src={course.coverImage}
                    alt={course.title}
                    className="w-full h-40 object-cover"
                    referrerPolicy="no-referrer"
                  />
                  <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
                        {course.category}
                      </span>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white mt-2">
                        {pickLang(lang, course.titleAm, course.title, course.titleOm)}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 line-clamp-2">
                        {pickLang(lang, course.descriptionAm, course.description, course.descriptionOm)}
                      </p>
                    </div>
                    <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                      <span className="text-slate-500">{course.teacherName}</span>
                      <button
                        type="button"
                        onClick={() => setPreviewCourse(course)}
                        className="font-bold text-[#9C761B] dark:text-[#C9A646] hover:underline cursor-pointer"
                      >
                        {t.viewDetails}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Featured Mezmurs & Events Split */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Music className="w-5 h-5 text-[#C9A646]" />
                  <span>{t.mezmursHeading}</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('mezmurs')}
                  className="text-xs font-bold text-[#9C761B] dark:text-[#C9A646] cursor-pointer"
                >
                  {t.all} →
                </button>
              </div>
              <div className="space-y-3">
                {mezmurs.slice(0, 4).map((m) => (
                  <div
                    key={m.id}
                    className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {pickLang(lang, m.titleAm, m.title, m.titleOm)}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {m.artistChoirAm || m.artistChoir} · {m.duration}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => playMezmur(m)}
                      className="p-2.5 rounded-xl bg-[#C9A646] text-[#0C1425] hover:bg-[#D4AF37] cursor-pointer shrink-0"
                      aria-label={t.play}
                    >
                      <Play className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </section>

            <section className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Calendar className="w-5 h-5 text-[#C9A646]" />
                  <span>{t.upcomingSection}</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('events')}
                  className="text-xs font-bold text-[#9C761B] dark:text-[#C9A646] cursor-pointer"
                >
                  {t.all} →
                </button>
              </div>
              <div className="space-y-3">
                {events.slice(0, 4).map((ev) => (
                  <div
                    key={ev.id}
                    className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-white">
                        {pickLang(lang, ev.titleAm, ev.title, ev.titleOm)}
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-bold">
                        {ev.category}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {formatDualDateText(ev.eventDate, lang)} · {ev.startTime} · {ev.location}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* COURSES CATALOG */}
      {activeTab === 'courses' && (
        <section className="space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{t.coursesHeading}</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.coursesSubheading}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  value={courseSearch}
                  onChange={(e) => setCourseSearch(e.target.value)}
                  placeholder={t.search}
                  className="pl-9 pr-3 py-2 rounded-xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-700 text-xs"
                />
              </div>
              <select
                value={selectedLevel}
                onChange={(e) => setSelectedLevel(e.target.value)}
                className="px-3 py-2 rounded-xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-700 text-xs"
              >
                <option value="ALL">{t.all}</option>
                <option value="BEGINNER">{t.beginner}</option>
                <option value="INTERMEDIATE">{t.intermediate}</option>
                <option value="ADVANCED">{t.advanced}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {filteredCourses.map((course) => (
              <div
                key={course.id}
                className="rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs flex flex-col"
              >
                <img
                  src={course.coverImage}
                  alt={course.title}
                  className="w-full h-44 object-cover"
                  referrerPolicy="no-referrer"
                />
                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-bold">
                        {course.category}
                      </span>
                      <span className="text-slate-500">
                        {course.lessonsCount} {t.lessonsTab}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      {pickLang(lang, course.titleAm, course.title, course.titleOm)}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-3">
                      {pickLang(lang, course.descriptionAm, course.description, course.descriptionOm)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviewCourse(course)}
                    className="w-full py-2.5 rounded-xl bg-[#C9A646] hover:bg-[#D4AF37] text-[#0C1425] text-xs font-bold cursor-pointer"
                  >
                    {t.viewDetails}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* MEZMUR LIBRARY */}
      {activeTab === 'mezmurs' && (
        <section className="space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{t.mezmursHeading}</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.mezmursSubheading}</p>
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                value={mezmurSearch}
                onChange={(e) => setMezmurSearch(e.target.value)}
                placeholder={t.search}
                className="pl-9 pr-3 py-2 rounded-xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-700 text-xs"
              />
            </div>
          </div>

          <MezmurOverallProgressBar mezmurs={mezmurs} />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredMezmurs.map((m) => (
              <MezmurMemorizationCard key={m.id} mezmur={m} />
            ))}
          </div>
        </section>
      )}

      {/* EVENTS */}
      {activeTab === 'events' && (
        <section className="space-y-6">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{t.navEvents}</h1>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {events.map((ev) => (
              <div
                key={ev.id}
                className="p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 space-y-2 shadow-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-xs font-bold">
                    {ev.category}
                  </span>
                  <span className="text-xs font-mono text-slate-500">{formatDualDateText(ev.eventDate, lang)}</span>
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {pickLang(lang, ev.titleAm, ev.title, ev.titleOm)}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {pickLang(lang, ev.descriptionAm, ev.description, ev.descriptionOm)}
                </p>
                <div className="text-xs text-slate-500 flex items-center gap-3 pt-1">
                  <span className="flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" /> {ev.startTime}
                    {ev.endTime ? ` - ${ev.endTime}` : ''}
                  </span>
                  <span className="flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5" /> {ev.location}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ANNOUNCEMENTS */}
      {activeTab === 'announcements' && (
        <section className="space-y-6">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{t.announcementsHeading}</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.announcementsSubheading}</p>
          </div>
          <div className="space-y-4">
            {announcements.map((a) => (
              <div
                key={a.id}
                className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 space-y-2 shadow-xs"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-bold">
                      {a.category}
                    </span>
                    {a.isPinned && (
                      <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-bold">
                        PINNED
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-slate-500">{formatDualDateText(a.date, lang)}</span>
                </div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  {pickLang(lang, a.titleAm, a.title, a.titleOm)}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {pickLang(lang, a.bodyAm, a.body, a.bodyOm)}
                </p>
                <div className="text-xs text-slate-500">
                  {t.authorLabel}: {a.author}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* GALLERY */}
      {activeTab === 'gallery' && (
        <section className="space-y-6">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ImageIcon className="w-6 h-6 text-[#C9A646]" />
            <span>{t.navGallery}</span>
          </h1>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {(siteContent?.gallery || []).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setLightboxItem(item)}
                className="rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 overflow-hidden text-left hover:border-[#C9A646] transition cursor-pointer shadow-xs"
              >
                <img
                  src={item.imageUrl}
                  alt={item.titleEn}
                  className="w-full h-52 object-cover"
                  referrerPolicy="no-referrer"
                />
                <div className="p-4">
                  <span className="text-[10px] font-bold uppercase text-[#9C761B] dark:text-[#C9A646]">
                    {item.category}
                  </span>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                    {pickLang(lang, item.titleAm, item.titleEn, item.titleOm)}
                  </h3>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* ABOUT */}
      {activeTab === 'about' && (
        <section className="max-w-4xl mx-auto space-y-6">
          <div className="p-8 rounded-3xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{t.aboutHeading}</h1>
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
              {siteContent
                ? pickLang(lang, siteContent.aboutAm, siteContent.aboutEn, siteContent.aboutOm)
                : t.heroDesc}
            </p>
            {schoolSettings && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-200 dark:border-slate-800 text-xs">
                <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <Mail className="w-4 h-4 text-[#C9A646]" />
                  <span>{schoolSettings.contactEmail}</span>
                </div>
                <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <Phone className="w-4 h-4 text-[#C9A646]" />
                  <span>{schoolSettings.contactPhone}</span>
                </div>
                <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <MapPin className="w-4 h-4 text-[#C9A646]" />
                  <span>
                    {pickLang(lang, schoolSettings.addressAm, schoolSettings.addressEn, schoolSettings.addressOm)}
                  </span>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* CONTACT */}
      {activeTab === 'contact' && (
        <section className="max-w-2xl mx-auto">
          <form
            onSubmit={handleContactSubmit}
            className="p-6 sm:p-8 rounded-3xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm"
          >
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{t.navContact}</h1>
            {contactSent && (
              <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-700 text-xs text-emerald-700 dark:text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {pickLang(
                    lang,
                    'መልእክትዎ በተሳካ ሁኔታ ደርሷል፤ አስተዳዳሪዎች በቅርቡ ይመልሱልዎታል።',
                    'Your message has been delivered to Sunday School administration.',
                    'Ergaan keessan ergameera.'
                  )}
                </span>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <input
                required
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder={t.secularName}
                className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
              />
              <input
                required
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder={t.email}
                className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <input
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder={t.phone}
                className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
              />
              <input
                required
                value={contactSubject}
                onChange={(e) => setContactSubject(e.target.value)}
                placeholder="Subject"
                className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
              />
            </div>
            <textarea
              required
              rows={4}
              value={contactMessage}
              onChange={(e) => setContactMessage(e.target.value)}
              placeholder="Write your inquiry..."
              className="w-full p-3.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 text-xs"
            />
            <button
              type="submit"
              className="px-6 py-2.5 rounded-xl bg-[#C9A646] hover:bg-[#D4AF37] text-[#0C1425] text-xs font-bold flex items-center gap-2 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>{t.submit}</span>
            </button>
          </form>
        </section>
      )}

      {/* FAQ */}
      {activeTab === 'faq' && (
        <section className="max-w-3xl mx-auto space-y-4">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <HelpCircle className="w-6 h-6 text-[#C9A646]" />
            <span>{t.navFaq}</span>
          </h1>
          {(siteContent?.faqs || []).map((fq) => {
            const open = openFaqId === fq.id;
            return (
              <div
                key={fq.id}
                className="rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setOpenFaqId(open ? null : fq.id)}
                  className="w-full p-4 flex items-center justify-between text-left text-sm font-bold text-slate-900 dark:text-white cursor-pointer"
                >
                  <span>{pickLang(lang, fq.questionAm, fq.questionEn, fq.questionOm)}</span>
                  <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
                </button>
                {open && (
                  <div className="px-4 pb-4 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed border-t border-slate-100 dark:border-slate-800 pt-3">
                    {pickLang(lang, fq.answerAm, fq.answerEn, fq.answerOm)}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}

      {/* PRIVACY & TERMS */}
      {(activeTab === 'privacy' || activeTab === 'terms') && (
        <section className="max-w-3xl mx-auto p-8 rounded-3xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <FileText className="w-6 h-6 text-[#C9A646]" />
            <span>{activeTab === 'privacy' ? t.navPrivacy : t.navTerms}</span>
          </h1>
          <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
            {siteContent
              ? activeTab === 'privacy'
                ? pickLang(lang, siteContent.privacyAm, siteContent.privacyEn, siteContent.privacyOm)
                : pickLang(lang, siteContent.termsAm, siteContent.termsEn, siteContent.termsOm)
              : ''}
          </p>
        </section>
      )}

      {/* VERIFY CERTIFICATE */}
      {activeTab === 'verify' && <CertificateVerifyPage />}

      {/* LOGIN */}
      {activeTab === 'login' && (
        <section className="max-w-md mx-auto">
          <form
            onSubmit={handleLoginSubmit}
            className="p-6 sm:p-8 rounded-3xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 space-y-4 shadow-xl"
          >
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{t.login}</h1>
            {loginError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-700 text-xs text-rose-700 dark:text-rose-200">
                {loginError}
              </div>
            )}
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold block mb-1">{t.email}</label>
                <input
                  required
                  type="email"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">{t.password}</label>
                <input
                  required
                  type="password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={isLoginSubmitting}
              className="w-full py-2.5 rounded-xl bg-[#C9A646] hover:bg-[#D4AF37] disabled:opacity-60 text-[#0C1425] text-sm font-bold cursor-pointer"
            >
              {isLoginSubmitting ? t.connecting : t.login}
            </button>
            <button
              type="button"
              disabled={isGoogleLoading}
              onClick={handleGoogleLogin}
              className="w-full py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              {isGoogleLoading ? t.connecting : t.signInGoogle}
            </button>
            <div className="flex items-center justify-between text-xs pt-2">
              <button
                type="button"
                onClick={() => setActiveTab('forgot-password')}
                className="text-[#9C761B] dark:text-[#C9A646] hover:underline cursor-pointer"
              >
                {t.forgotPassword}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('register')}
                className="text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
              >
                {t.studentRegister}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* REGISTER (With Minor Safeguarding <18 Guardian Consent Gate) */}
      {activeTab === 'register' && (
        <section className="max-w-2xl mx-auto">
          {schoolSettings && !schoolSettings.registrationOpen ? (
            <div className="p-8 rounded-3xl bg-white dark:bg-[#111C33] border border-amber-300 dark:border-amber-700 text-center space-y-3">
              <AlertTriangle className="w-10 h-10 text-amber-500 mx-auto" />
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">{t.studentRegister}</h1>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {pickLang(
                  lang,
                  'የተማሪ ምዝገባ በአስተዳዳሪ ለጊዜው ተዘግቷል።',
                  'Student registration is currently closed by administration.',
                  'Galmeen barattootaa yeroof cufameera.'
                )}
              </p>
            </div>
          ) : (
            <form
              onSubmit={handleRegisterSubmit}
              className="p-6 sm:p-8 rounded-3xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 space-y-4 shadow-xl"
            >
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{t.studentRegister}</h1>
              {regSuccessMessage && (
                <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-700 text-xs text-emerald-700 dark:text-emerald-200">
                  {regSuccessMessage}
                </div>
              )}
              {regErrorMessage && (
                <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-700 text-xs text-rose-700 dark:text-rose-200">
                  {regErrorMessage}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="font-semibold block mb-1">{t.secularName} *</label>
                  <input required value={regName} onChange={(e) => setRegName(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700" />
                </div>
                <div>
                  <label className="font-semibold block mb-1">{t.baptismalName}</label>
                  <input value={regBaptismalName} onChange={(e) => setRegBaptismalName(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700" />
                </div>
                <div>
                  <label className="font-semibold block mb-1">{t.email} *</label>
                  <input required type="email" value={regEmail} onChange={(e) => setRegEmail(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700" />
                </div>
                <div>
                  <label className="font-semibold block mb-1">{t.dateOfBirthLabel} *</label>
                  <input required type="date" value={regDateOfBirth} onChange={(e) => setRegDateOfBirth(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700" />
                </div>
                <div>
                  <label className="font-semibold block mb-1">{t.phone}</label>
                  <input value={regPhone} onChange={(e) => setRegPhone(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700" />
                </div>
                <div>
                  <label className="font-semibold block mb-1">{t.spiritualFather}</label>
                  <input value={regSpiritualFather} onChange={(e) => setRegSpiritualFather(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700" />
                </div>
                <div>
                  <label className="font-semibold block mb-1">{t.password} *</label>
                  <input required type="password" value={regPassword} onChange={(e) => setRegPassword(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700" />
                </div>
                <div>
                  <label className="font-semibold block mb-1">{t.confirmPassword} *</label>
                  <input required type="password" value={regConfirmPassword} onChange={(e) => setRegConfirmPassword(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700" />
                </div>
              </div>

              {isMinorApplicant && (
                <div className="p-4 rounded-2xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 space-y-3 text-xs">
                  <div className="font-bold text-sky-900 dark:text-sky-200 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4" />
                    <span>{t.guardianConsentHeading}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input
                      required
                      value={regGuardianName}
                      onChange={(e) => setRegGuardianName(e.target.value)}
                      placeholder={`${t.guardianNameLabel} *`}
                      className="px-3 py-2 rounded-xl bg-white dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
                    />
                    <input
                      value={regGuardianPhone}
                      onChange={(e) => setRegGuardianPhone(e.target.value)}
                      placeholder={t.guardianPhoneLabel}
                      className="px-3 py-2 rounded-xl bg-white dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
                    />
                    <input
                      type="email"
                      value={regGuardianEmail}
                      onChange={(e) => setRegGuardianEmail(e.target.value)}
                      placeholder={t.guardianEmailLabel}
                      className="px-3 py-2 rounded-xl bg-white dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
                    />
                  </div>
                  <label className="flex items-center gap-2 font-semibold text-sky-900 dark:text-sky-100 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={regGuardianConsent}
                      onChange={(e) => setRegGuardianConsent(e.target.checked)}
                      className="accent-[#C9A646] w-4 h-4"
                    />
                    <span>{t.guardianConsentCheck} *</span>
                  </label>
                </div>
              )}

              <button
                type="submit"
                disabled={isRegisterSubmitting}
                className="w-full py-3 rounded-xl bg-[#C9A646] hover:bg-[#D4AF37] disabled:opacity-60 text-[#0C1425] text-sm font-bold cursor-pointer"
              >
                {isRegisterSubmitting
                  ? pickLang(lang, 'በመላክ ላይ...', 'Submitting...', 'Ergamaa jira...')
                  : t.submit}
              </button>
            </form>
          )}
        </section>
      )}

      {/* FORGOT PASSWORD */}
      {activeTab === 'forgot-password' && (
        <section className="max-w-md mx-auto">
          <form
            onSubmit={handleForgotPasswordSubmit}
            className="p-6 sm:p-8 rounded-3xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 space-y-4 shadow-xl text-xs"
          >
            <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-[#C9A646]" />
              <span>{t.forgotPassword}</span>
            </h1>
            {!emailDeliveryConfigured && (
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 leading-relaxed space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{t.emailDeliveryUnavailableTitle}</span>
                </div>
                <p>{t.emailDeliveryUnavailableDesc}</p>
              </div>
            )}
            {forgotInfoBanner && (
              <div
                className={`p-3.5 rounded-xl border leading-relaxed ${
                  forgotUnavailable
                    ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200'
                    : 'bg-sky-50 dark:bg-sky-950/60 border-sky-200 dark:border-sky-800 text-sky-900 dark:text-sky-200'
                }`}
              >
                {forgotInfoBanner}
              </div>
            )}
            <input
              required
              type="email"
              value={forgotEmail}
              onChange={(e) => setForgotEmail(e.target.value)}
              placeholder={t.email}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#C9A646] text-[#0C1425] font-bold cursor-pointer"
            >
              {t.submit}
            </button>
            <div className="flex justify-between pt-2">
              <button
                type="button"
                onClick={() => setActiveTab('login')}
                className="text-slate-500 hover:underline cursor-pointer"
              >
                ← {t.login}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('reset-password')}
                className="text-[#9C761B] dark:text-[#C9A646] font-bold hover:underline cursor-pointer"
              >
                {t.resetPassword} →
              </button>
            </div>
          </form>
        </section>
      )}

      {/* RESET PASSWORD */}
      {activeTab === 'reset-password' && (
        <section className="max-w-md mx-auto">
          <form
            onSubmit={handleConfirmResetPassword}
            className="p-6 sm:p-8 rounded-3xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 space-y-4 shadow-xl text-xs"
          >
            <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-[#C9A646]" />
              <span>{t.resetPassword}</span>
            </h1>
            {resetSuccessMsg && (
              <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-700 text-emerald-700 dark:text-emerald-200">
                {resetSuccessMsg}
              </div>
            )}
            <input
              required
              type="email"
              value={resetEmail}
              onChange={(e) => setResetEmail(e.target.value)}
              placeholder={t.email}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
            />
            <input
              required
              value={resetTokenInput}
              onChange={(e) => setResetTokenInput(e.target.value)}
              placeholder="Reset token (single-use)"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 font-mono"
            />
            <input
              required
              type="password"
              value={newResetPassword}
              onChange={(e) => setNewResetPassword(e.target.value)}
              placeholder="New password (min 6 characters)"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#C9A646] text-[#0C1425] font-bold cursor-pointer"
            >
              {t.resetPassword}
            </button>
          </form>
        </section>
      )}

      {/* COURSE PREVIEW MODAL */}
      {previewCourse && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 overflow-hidden shadow-2xl">
            <img
              src={previewCourse.coverImage}
              alt={previewCourse.title}
              className="w-full h-48 object-cover"
              referrerPolicy="no-referrer"
            />
            <div className="p-6 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  {pickLang(lang, previewCourse.titleAm, previewCourse.title, previewCourse.titleOm)}
                </h3>
                <button type="button" onClick={() => setPreviewCourse(null)}>
                  <X className="w-5 h-5 text-slate-400" />
                </button>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {pickLang(lang, previewCourse.descriptionAm, previewCourse.description, previewCourse.descriptionOm)}
              </p>
              <div className="flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100 dark:border-slate-800">
                <span>
                  {t.teacherLabel}: {previewCourse.teacherName}
                </span>
                <span>
                  {previewCourse.durationWeeks} {t.weeks} · {previewCourse.lessonsCount} {t.lessonsTab}
                </span>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPreviewCourse(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                >
                  {t.close}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewCourse(null);
                    setActiveTab(currentUser && currentUser.role !== 'PUBLIC' ? 'dashboard' : 'register');
                  }}
                  className="px-4 py-2 rounded-xl bg-[#C9A646] text-[#0C1425] text-xs font-bold cursor-pointer"
                >
                  {t.enrollNow}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* GALLERY LIGHTBOX */}
      {lightboxItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setLightboxItem(null)}
        >
          <div className="max-w-3xl w-full rounded-2xl overflow-hidden bg-white dark:bg-[#111C33]" onClick={(e) => e.stopPropagation()}>
            <img src={lightboxItem.imageUrl} alt={lightboxItem.titleEn} className="w-full max-h-[75vh] object-contain bg-black" />
            <div className="p-4 flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900 dark:text-white">
                {pickLang(lang, lightboxItem.titleAm, lightboxItem.titleEn, lightboxItem.titleOm)}
              </span>
              <button type="button" onClick={() => setLightboxItem(null)} className="px-3 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 text-xs font-bold">
                {t.close}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
