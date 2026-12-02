import React, { useEffect } from 'react';
import { AppProvider, useApp } from './context/AppContext.tsx';
import { Navbar } from './components/Navbar.tsx';
import { AudioPlayerBar } from './components/AudioPlayerBar.tsx';
import { PublicPortal } from './components/PublicPortal.tsx';
import { StudentPortal } from './components/StudentPortal.tsx';
import { TeacherPortal } from './components/TeacherPortal.tsx';
import { CourseAdminPortal } from './components/CourseAdminPortal.tsx';
import { MezmurAdminPortal } from './components/MezmurAdminPortal.tsx';
import { SystemAdminPortal } from './components/SystemAdminPortal.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { OfflineBanner } from './components/OfflineBanner.tsx';
import { X, CheckCircle, AlertCircle, Info, ShieldCheck } from 'lucide-react';

const AppContent: React.FC = () => {
  const { currentUser, activeTab, setActiveTab, setResetTokenParam, toasts, removeToast, t } = useApp();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('verify')) {
      setActiveTab('verify');
    } else if (params.get('resetToken')) {
      setResetTokenParam(params.get('resetToken'));
      setActiveTab('reset-password');
    } else if (params.get('tab')) {
      setActiveTab(params.get('tab')!);
    }
  }, []);

  const inAuthenticatedPortal =
    activeTab === 'dashboard' && currentUser && currentUser.role !== 'PUBLIC';

  const renderActivePortal = () => {
    if (inAuthenticatedPortal && currentUser) {
      switch (currentUser.role) {
        case 'STUDENT':
          return <StudentPortal />;
        case 'TEACHER':
          return <TeacherPortal />;
        case 'COURSE_ADMIN':
          return <CourseAdminPortal />;
        case 'MEZMUR_ADMIN':
          return <MezmurAdminPortal />;
        case 'SYSTEM_ADMIN':
          return <SystemAdminPortal />;
        default:
          return <PublicPortal />;
      }
    }
    return <PublicPortal />;
  };

  return (
    <div className="min-h-screen bg-[#F5F7FB] dark:bg-[#0C1425] text-slate-900 dark:text-slate-100 flex flex-col font-sans">
      <OfflineBanner />

      {inAuthenticatedPortal ? (
        renderActivePortal()
      ) : (
        <>
          <Navbar />
          <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 pt-6">
            {renderActivePortal()}
          </main>
          <footer className="mt-auto border-t border-slate-200 dark:border-[#C9A646]/20 bg-white dark:bg-[#0A101D] text-slate-600 dark:text-slate-400 text-xs py-8 pb-28 text-center space-y-2.5 px-4">
            <p className="font-semibold text-slate-900 dark:text-slate-200">{t.footerTitle}</p>
            <p className="text-[11px] text-slate-500">{t.footerSubtitle}</p>
            <div className="pt-1 flex flex-wrap items-center justify-center gap-4">
              <button
                type="button"
                onClick={() => setActiveTab('verify')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9C761B] dark:text-amber-300 hover:underline cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{t.verifyCertificateTitle}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('faq')}
                className="text-xs font-medium hover:text-[#C9A646] cursor-pointer"
              >
                {t.navFaq}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('privacy')}
                className="text-xs font-medium hover:text-[#C9A646] cursor-pointer"
              >
                {t.navPrivacy}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('terms')}
                className="text-xs font-medium hover:text-[#C9A646] cursor-pointer"
              >
                {t.navTerms}
              </button>
            </div>
          </footer>
        </>
      )}

      <AudioPlayerBar />

      <div className="fixed top-20 right-4 z-[80] flex flex-col gap-2 max-w-sm pointer-events-none">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto p-4 rounded-2xl shadow-xl border text-xs flex items-start gap-3 backdrop-blur-md transition-all ${
              toast.type === 'error'
                ? 'bg-rose-950/95 border-rose-500/50 text-rose-100'
                : toast.type === 'info'
                ? 'bg-slate-900/95 border-slate-700 text-slate-100'
                : 'bg-[#0C1425]/95 border-[#C9A646]/60 text-amber-100'
            }`}
          >
            {toast.type === 'error' && <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />}
            {toast.type === 'info' && <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />}
            {toast.type === 'success' && <CheckCircle className="w-4 h-4 text-[#C9A646] shrink-0 mt-0.5" />}
            <span className="flex-1 leading-relaxed font-medium">{toast.message}</span>
            <button
              onClick={() => removeToast(toast.id)}
              className="text-slate-400 hover:text-white shrink-0 ml-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <AppContent />
      </AppProvider>
    </ErrorBoundary>
  );
}
