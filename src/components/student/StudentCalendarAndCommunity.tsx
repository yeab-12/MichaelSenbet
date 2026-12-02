import React, { useState, useEffect } from 'react';
import {
  AttendanceExcuseRequest,
  Course,
  NotificationItem,
  RehearsalSchedule,
  SchoolEvent,
} from '../../types.ts';
import { useApp } from '../../context/AppContext.tsx';
import { pickLang } from '../../i18n/translations.ts';
import { apiFetch, fileToBase64 } from '../../utils/authFetch.ts';
import { formatDualDate, getGregorianMonthGrid, getEthiopianMonthName } from '../../utils/ethiopianCalendar.ts';
import {
  Bell,
  Calendar,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Download,
  Lock,
  LogOut,
  Monitor,
  ShieldAlert,
  Trash2,
  Upload,
  User as UserIcon,
} from 'lucide-react';

export const StudentAttendanceView: React.FC<{
  records: { date: string; courseTitle: string; status: string; note?: string }[];
  courses: Course[];
  onRefresh: () => void;
}> = ({ records, courses, onRefresh }) => {
  const { lang, t, showToast } = useApp();
  const [excuses, setExcuses] = useState<AttendanceExcuseRequest[]>([]);
  const [courseId, setCourseId] = useState(courses[0]?.id || '');
  const [sessionDate, setSessionDate] = useState(new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (!courseId && courses[0]?.id) setCourseId(courses[0].id);
  }, [courses]);

  const loadExcuses = () => {
    apiFetch('/api/v1/attendance/my')
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.excuses)) {
          setExcuses(data.excuses);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadExcuses();
  }, []);

  const attended = records.filter((r) => r.status === 'PRESENT' || r.status === 'LATE').length;
  const rate = records.length > 0 ? Math.round((attended / records.length) * 100) : 100;

  const submitExcuse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseId || !reason.trim()) return;
    const res = await apiFetch('/api/v1/attendance/excuses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ courseId, sessionDate, reason: reason.trim() }),
    });
    const data = await res.json();
    if (data.success) {
      setReason('');
      showToast('Excuse request submitted', 'success');
      loadExcuses();
      onRefresh();
    } else {
      showToast(data.message || 'Failed to submit excuse', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {t.attendanceHistory}
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
            {rate}% Attendance Rate
          </div>
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          {attended} Present / Late out of {records.length} recorded sessions
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">{t.attendanceHistory}</h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {records.map((r, i) => {
              const dual = formatDualDate(r.date, lang);
              return (
                <div key={i} className="py-3 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white">{r.courseTitle}</div>
                    <div className="text-slate-500 dark:text-slate-400">
                      {dual.ethiopian} ({dual.gregorian})
                    </div>
                  </div>
                  <span
                    className={`font-bold ${
                      r.status === 'PRESENT'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : r.status === 'ABSENT'
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {r.status}
                  </span>
                </div>
              );
            })}
            {records.length === 0 && <p className="text-xs text-slate-500 py-4">{t.empty}</p>}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-5">
          <form
            onSubmit={submitExcuse}
            className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-3"
          >
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {t.excuseRequestTitle}
            </h3>
            <select
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 text-xs"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {pickLang(lang, c.titleAm, c.title, c.titleOm)}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={sessionDate}
              onChange={(e) => setSessionDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 text-xs"
            />
            <textarea
              required
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain absence / excuse reason..."
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 text-xs"
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#C9A646] text-[#0C1425] text-xs font-bold cursor-pointer"
            >
              {t.submitExcuseBtn}
            </button>
          </form>

          {excuses.length > 0 && (
            <div className="p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-2.5">
              <h4 className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Excuse Requests History
              </h4>
              {excuses.map((ex) => (
                <div
                  key={ex.id}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 text-xs space-y-1"
                >
                  <div className="flex justify-between font-semibold">
                    <span>{ex.sessionDate}</span>
                    <span className="text-[#9C761B] dark:text-[#C9A646]">{ex.status}</span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300">{ex.reason}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const StudentNotificationsView: React.FC = () => {
  const { lang, t, notifications, refreshNotifications } = useApp();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const markRead = async (id: string) => {
    await apiFetch(`/api/v1/notifications/${id}/read`, { method: 'POST' });
    refreshNotifications();
  };

  const markAllRead = async () => {
    await apiFetch('/api/v1/notifications/mark-all-read', { method: 'POST' });
    refreshNotifications();
  };

  const list = filter === 'unread' ? notifications.filter((n) => !n.read) : notifications;

  return (
    <div className="space-y-5">
      <div className="p-5 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {(['all', 'unread'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                filter === f
                  ? 'bg-[#0C1425] dark:bg-[#C9A646] text-white dark:text-[#0C1425]'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {f === 'all' ? t.all : 'Unread'}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={markAllRead}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:border-[#C9A646] cursor-pointer"
        >
          <CheckCheck className="w-4 h-4 text-[#C9A646]" />
          <span>{t.markAllRead}</span>
        </button>
      </div>

      <div className="rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm divide-y divide-slate-100 dark:divide-slate-800">
        {list.map((n: NotificationItem) => (
          <div
            key={n.id}
            className={`p-5 flex items-start justify-between gap-4 ${
              !n.read ? 'bg-amber-50/40 dark:bg-[#16233F]/50' : ''
            }`}
          >
            <div className="flex items-start gap-3">
              <Bell className={`w-4 h-4 mt-0.5 shrink-0 ${!n.read ? 'text-[#C9A646]' : 'text-slate-400'}`} />
              <div className="space-y-1">
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  {pickLang(lang, n.titleAm, n.titleEn, n.titleOm)}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {pickLang(lang, n.bodyAm, n.bodyEn, n.bodyOm)}
                </p>
                <div className="text-[11px] text-slate-400">
                  {n.type} · {new Date(n.createdAt).toLocaleString()}
                </div>
              </div>
            </div>
            {!n.read && (
              <button
                type="button"
                onClick={() => markRead(n.id)}
                className="text-xs font-semibold text-[#9C761B] dark:text-[#C9A646] hover:underline shrink-0 cursor-pointer"
              >
                Mark read
              </button>
            )}
          </div>
        ))}
        {list.length === 0 && (
          <div className="p-10 text-center text-sm text-slate-500">{t.noNotifications}</div>
        )}
      </div>
    </div>
  );
};

export const StudentProfileView: React.FC = () => {
  const { currentUser, setCurrentUser, t, showToast } = useApp();
  const [name, setName] = useState(currentUser?.name || '');
  const [baptismalName, setBaptismalName] = useState(currentUser?.baptismalName || '');
  const [phone, setPhone] = useState(currentUser?.phone || '');
  const [uploading, setUploading] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/v1/auth/profile/me', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, baptismalName, phone }),
    });
    const data = await res.json();
    if (data.success && data.user) {
      setCurrentUser(data.user);
      showToast(t.save, 'success');
    } else {
      showToast(data.message || 'Update failed', 'error');
    }
  };

  const handlePhotoUpload = async (file: File) => {
    if (file.size > 5 * 1024 * 1024) {
      showToast('Profile photo must be <= 5MB', 'error');
      return;
    }
    setUploading(true);
    try {
      const dataBase64 = await fileToBase64(file);
      const upRes = await apiFetch('/api/v1/files/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type || 'image/jpeg',
          dataBase64,
          visibility: 'PUBLIC',
        }),
      });
      const upData = await upRes.json();
      if (upData.success && upData.file?.url) {
        const pRes = await apiFetch('/api/v1/auth/profile/me', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ profilePhotoUrl: upData.file.url }),
        });
        const pData = await pRes.json();
        if (pData.success && pData.user) {
          setCurrentUser(pData.user);
          showToast('Profile photo updated', 'success');
        }
      } else {
        showToast(upData.message || 'Upload rejected', 'error');
      }
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <form
        onSubmit={handleSave}
        className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-5"
      >
        <div className="flex flex-wrap items-center gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
          <div className="w-16 h-16 rounded-2xl bg-[#0C1425] border border-[#C9A646]/40 flex items-center justify-center overflow-hidden text-[#C9A646]">
            {currentUser?.profilePhotoUrl ? (
              <img
                src={currentUser.profilePhotoUrl}
                alt={currentUser.name}
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <UserIcon className="w-7 h-7" />
            )}
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {currentUser?.name}
            </h3>
            <p className="text-xs text-slate-500">
              {currentUser?.studentCode || 'Student'} · {currentUser?.cohort || 'Cohort'} ·{' '}
              {currentUser?.email}
            </p>
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9C761B] dark:text-[#C9A646] cursor-pointer hover:underline">
              <Upload className="w-3.5 h-3.5" />
              <span>{uploading ? t.loading : 'Upload Photo (PNG/JPG <= 5MB)'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handlePhotoUpload(f);
                }}
              />
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="space-y-1">
            <label className="font-semibold text-slate-600 dark:text-slate-300">
              {t.secularName}
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
            />
          </div>
          <div className="space-y-1">
            <label className="font-semibold text-slate-600 dark:text-slate-300">
              {t.baptismalName}
            </label>
            <input
              value={baptismalName}
              onChange={(e) => setBaptismalName(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
            />
          </div>
          <div className="space-y-1">
            <label className="font-semibold text-slate-600 dark:text-slate-300">{t.phone}</label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
            />
          </div>
        </div>

        {currentUser?.isMinor && (
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 space-y-1 text-xs">
            <div className="font-bold text-slate-700 dark:text-slate-200">
              {t.guardianConsentHeading} (Read-only)
            </div>
            <div className="text-slate-600 dark:text-slate-300">
              {currentUser.guardianName} · {currentUser.guardianPhone}
            </div>
          </div>
        )}

        <button
          type="submit"
          className="px-5 py-2.5 rounded-xl bg-[#C9A646] text-[#0C1425] text-xs font-bold cursor-pointer"
        >
          {t.save}
        </button>
      </form>
    </div>
  );
};

export const StudentSettingsView: React.FC = () => {
  const {
    lang,
    setLang,
    theme,
    setTheme,
    fontScale,
    setFontScale,
    dataSaver,
    setDataSaver,
    t,
    showToast,
    logout,
  } = useApp();

  const [sessions, setSessions] = useState<any[]>([]);
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [delReason, setDelReason] = useState('');

  const loadSessions = () => {
    apiFetch('/api/v1/auth/sessions')
      .then((r) => r.json())
      .then((d) => {
        if (d.success && Array.isArray(d.sessions)) setSessions(d.sessions);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadSessions();
  }, []);

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/v1/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword: curPw, newPassword: newPw }),
    });
    const data = await res.json();
    if (data.success) {
      setCurPw('');
      setNewPw('');
      showToast('Password updated', 'success');
    } else {
      showToast(data.message || 'Password update failed', 'error');
    }
  };

  const handleLogoutEverywhere = async () => {
    await apiFetch('/api/v1/auth/logout-all', { method: 'POST' });
    showToast(t.signOutEverywhere, 'info');
    logout();
  };

  const handleExportMyData = async () => {
    const res = await apiFetch('/api/v1/privacy/export-my-data');
    if (!res.ok) {
      showToast('Failed to export personal data', 'error');
      return;
    }
    const data = await res.json();
    const payload = data?.data || data;
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `my-sunday-school-data-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Personal data exported', 'success');
  };

  const handleRequestDeletion = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/v1/privacy/deletion-request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'DELETION', reason: delReason || 'Student request' }),
    });
    const data = await res.json();
    if (data.success) {
      setDelReason('');
      showToast('Deletion request submitted for admin review', 'info');
    }
  };

  const handleClearAi = async () => {
    await apiFetch('/api/v1/ai/history', { method: 'DELETE' });
    showToast(t.aiClearChat, 'info');
  };

  return (
    <div className="max-w-3xl space-y-6">
      {/* Preferences */}
      <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">{t.settingsNav}</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="space-y-1.5">
            <label className="font-semibold text-slate-600 dark:text-slate-300">
              {t.languageLabel}
            </label>
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value as any)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
            >
              <option value="am">አማርኛ (Amharic)</option>
              <option value="om">Afaan Oromoo</option>
              <option value="en">English</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="font-semibold text-slate-600 dark:text-slate-300">Theme</label>
            <select
              value={theme}
              onChange={(e) => setTheme(e.target.value as any)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
            >
              <option value="light">{t.themeLight}</option>
              <option value="dark">{t.themeDark}</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="font-semibold text-slate-600 dark:text-slate-300">
              {t.fontSizeLabel}
            </label>
            <select
              value={fontScale}
              onChange={(e) => setFontScale(e.target.value as any)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
            >
              <option value="normal">Standard (16px)</option>
              <option value="large">Large Accessibility (18px)</option>
            </select>
          </div>
          <label className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 cursor-pointer">
            <span className="font-semibold">{t.dataSaverLabel}</span>
            <input
              type="checkbox"
              checked={dataSaver}
              onChange={(e) => setDataSaver(e.target.checked)}
              className="accent-[#C9A646]"
            />
          </label>
        </div>
      </div>

      {/* Password & Active Sessions */}
      <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
        <form onSubmit={handlePasswordChange} className="space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#C9A646]" />
            <span>{t.changePasswordTitle}</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <input
              required
              type="password"
              value={curPw}
              onChange={(e) => setCurPw(e.target.value)}
              placeholder="Current password"
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
            />
            <input
              required
              minLength={8}
              type="password"
              value={newPw}
              onChange={(e) => setNewPw(e.target.value)}
              placeholder="New password (min 8 chars)"
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-[#0C1425] dark:bg-[#C9A646] text-white dark:text-[#0C1425] text-xs font-bold cursor-pointer"
          >
            {t.save}
          </button>
        </form>

        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Monitor className="w-4 h-4 text-[#C9A646]" />
              <span>{t.activeSessionsTitle} ({sessions.length})</span>
            </h4>
            <button
              type="button"
              onClick={handleLogoutEverywhere}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{t.signOutEverywhere}</span>
            </button>
          </div>
          <div className="space-y-2">
            {sessions.map((s, idx) => (
              <div
                key={s.sessionId || `${s.createdAt}-${idx}`}
                className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 text-[11px] flex items-center justify-between gap-2"
              >
                <span className="truncate max-w-md">{s.userAgent}</span>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-slate-500">
                    {s.isCurrent ? 'Current session' : new Date(s.lastActiveAt).toLocaleDateString()}
                  </span>
                  {!s.isCurrent && s.sessionId && (
                    <button
                      type="button"
                      onClick={async () => {
                        const r = await apiFetch(`/api/v1/auth/sessions/${encodeURIComponent(s.sessionId)}`, {
                          method: 'DELETE',
                        });
                        if (r.ok) {
                          loadSessions();
                          showToast('Session revoked', 'info');
                        }
                      }}
                      className="px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 font-semibold hover:bg-rose-200 dark:hover:bg-rose-900 cursor-pointer"
                    >
                      Revoke
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Privacy & Data Rights */}
      <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-[#C9A646]" />
          <span>Data & Privacy (90-day Retention)</span>
        </h3>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handleExportMyData}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:border-[#C9A646] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#C9A646]" />
            <span>{t.exportMyData}</span>
          </button>
          <button
            type="button"
            onClick={handleClearAi}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:border-rose-400 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5 text-rose-500" />
            <span>{t.aiClearChat}</span>
          </button>
        </div>

        <form onSubmit={handleRequestDeletion} className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row gap-2">
          <input
            value={delReason}
            onChange={(e) => setDelReason(e.target.value)}
            placeholder="Reason for deletion request..."
            className="flex-1 px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-700 text-xs"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer"
          >
            {t.requestAccountDeletion}
          </button>
        </form>
      </div>
    </div>
  );
};

export const StudentCalendarView: React.FC<{
  events: SchoolEvent[];
  rehearsals: RehearsalSchedule[];
}> = ({ events, rehearsals }) => {
  const { lang, t } = useApp();
  const now = new Date();
  const [year, setYear] = useState(now.getUTCFullYear());
  const [month0, setMonth0] = useState(now.getUTCMonth());

  const cells = getGregorianMonthGrid(year, month0);
  const currentMonthLabel = new Date(Date.UTC(year, month0, 1)).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const midEth = formatDualDate(new Date(Date.UTC(year, month0, 15)), lang);

  const prevMonth = () => {
    if (month0 === 0) {
      setYear((y) => y - 1);
      setMonth0(11);
    } else setMonth0((m) => m - 1);
  };
  const nextMonth = () => {
    if (month0 === 11) {
      setYear((y) => y + 1);
      setMonth0(0);
    } else setMonth0((m) => m + 1);
  };

  return (
    <div className="space-y-6">
      <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#C9A646]" />
              <span>{currentMonthLabel}</span>
            </h3>
            <p className="text-xs text-[#9C761B] dark:text-[#C9A646]">{midEth.ethiopian}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={prevMonth}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={nextMonth}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-bold text-slate-500">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
            <div key={d} className="py-1">{d}</div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1.5">
          {cells.map((cell) => {
            const dayEvents = events.filter((e) => e.eventDate === cell.isoDate);
            return (
              <div
                key={cell.isoDate}
                className={`min-h-[68px] p-1.5 rounded-xl border text-left ${
                  cell.inCurrentMonth
                    ? 'bg-slate-50 dark:bg-[#0D1628] border-slate-200 dark:border-slate-800'
                    : 'bg-transparent border-slate-100 dark:border-slate-900 opacity-45'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] tabular-nums">
                  <span className="font-bold text-slate-800 dark:text-slate-100">{cell.gregDay}</span>
                  <span className="text-[#9C761B] dark:text-[#C9A646]">
                    {getEthiopianMonthName(cell.eth.month, lang).slice(0, 3)} {cell.eth.day}
                  </span>
                </div>
                {dayEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="mt-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 truncate"
                    title={pickLang(lang, ev.titleAm, ev.title, ev.titleOm)}
                  >
                    {pickLang(lang, ev.titleAm, ev.title, ev.titleOm)}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>

      {/* Upcoming Agenda */}
      <div className="p-6 rounded-2xl bg-white dark:bg-[#111C33] border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">{t.navEvents} & {t.rehearsalScheduleTitle}</h3>
        <div className="space-y-2.5">
          {events.map((ev) => {
            const dual = formatDualDate(ev.eventDate, lang);
            return (
              <div
                key={ev.id}
                className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">
                    {pickLang(lang, ev.titleAm, ev.title, ev.titleOm)}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400">
                    {dual.ethiopian} · {dual.gregorian} · {ev.startTime} · {ev.location}
                  </div>
                </div>
                <span className="font-semibold text-[#9C761B] dark:text-[#C9A646]">{ev.category}</span>
              </div>
            );
          })}
          {rehearsals.map((r) => (
            <div
              key={r.id}
              className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0D1628] border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs"
            >
              <div>
                <div className="font-bold text-slate-900 dark:text-white">
                  {pickLang(lang, r.titleAm, r.title, r.titleOm)}
                </div>
                <div className="text-slate-500 dark:text-slate-400">
                  Every {r.dayOfWeek} · {r.startTime}–{r.endTime} · {r.location}
                </div>
              </div>
              <span className="font-semibold text-sky-600 dark:text-sky-400">{r.choirGroup}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
