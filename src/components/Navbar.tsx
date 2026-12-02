import React, { useState } from 'react';
import { useApp } from '../context/AppContext.tsx';
import { UserRole } from '../types.ts';
import { pickLang, TranslationKey } from '../i18n/translations.ts';
import { PWAInstallButton } from './OfflineBanner.tsx';
import { Cross, UserCheck, LogOut, Sparkles, Menu, X, Sun, Moon } from 'lucide-react';

export const Navbar: React.FC = () => {
  const {
    currentUser,
    lang,
    setLang,
    t,
    theme,
    toggleTheme,
    activeTab,
    setActiveTab,
    schoolSettings,
    switchRole,
    demoRoleSwitcherEnabled,
    logout,
  } = useApp();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const availableRoles: UserRole[] = [
    'STUDENT',
    'TEACHER',
    'COURSE_ADMIN',
    'MEZMUR_ADMIN',
    'SYSTEM_ADMIN',
    'PUBLIC',
  ];

  const navItems = [
    { key: 'home', label: t.navHome },
    { key: 'courses', label: t.navCourses },
    { key: 'mezmurs', label: t.navMezmurs },
    { key: 'events', label: t.navEvents },
    { key: 'announcements', label: t.navAnnouncements },
    { key: 'gallery', label: t.navGallery },
    { key: 'verify', label: t.navVerifyCert },
    { key: 'about', label: t.navAbout },
    { key: 'contact', label: t.navContact },
  ];

  const schoolBrand = schoolSettings
    ? pickLang(lang, schoolSettings.schoolNameAm, schoolSettings.schoolNameEn, schoolSettings.schoolNameOm)
    : t.shortBrand;

  return (
    <header className="sticky top-0 z-40 bg-white/95 dark:bg-[#0C1425]/95 backdrop-blur-md border-b border-slate-200 dark:border-[#C9A646]/20 text-slate-900 dark:text-slate-100">
      {/* Top Banner: Quick Evaluation Role Switcher (development/staging only) */}
      {demoRoleSwitcherEnabled && (
        <div className="bg-[#0C1425] border-b border-[#C9A646]/20 px-4 py-1.5 text-xs text-slate-300">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-amber-200/90 font-medium whitespace-nowrap">
              <Sparkles className="w-3.5 h-3.5 text-[#C9A646]" />
              <span className="hidden sm:inline">{t.switchRoleNotice}:</span>
              <span className="text-white font-semibold bg-[#C9A646]/20 px-2 py-0.5 rounded border border-[#C9A646]/30">
                {currentUser ? t[`role_${currentUser.role}` as TranslationKey] : t.role_PUBLIC}
              </span>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
              {availableRoles.map((role) => {
                const isActive = currentUser?.role === role;
                return (
                  <button
                    key={role}
                    type="button"
                    onClick={() => switchRole(role)}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#C9A646] text-[#0C1425] font-bold shadow-xs'
                        : 'bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-700/80'
                    }`}
                  >
                    {t[`role_${role}` as TranslationKey]}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Main Top Bar */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => setActiveTab('home')}
          className="flex items-center gap-2.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-md cursor-pointer min-w-0"
        >
          <div className="w-10 h-10 rounded-full bg-linear-to-tr from-[#8B1E1E] to-[#C9A646] p-0.5 shadow-md flex items-center justify-center shrink-0 overflow-hidden">
            <div className="w-full h-full rounded-full bg-[#0C1425] flex items-center justify-center overflow-hidden">
              {schoolSettings?.logoUrl ? (
                <img
                  src={schoolSettings.logoUrl}
                  alt={schoolBrand}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <Cross className="w-5 h-5 text-[#C9A646]" />
              )}
            </div>
          </div>
          <div className="min-w-0">
            <span className="text-sm sm:text-base font-bold tracking-tight text-slate-900 dark:text-white block truncate max-w-[180px] sm:max-w-[230px]">
              {schoolBrand}
            </span>
            <span className="text-[11px] text-[#9C761B] dark:text-amber-200/75 tracking-wide block truncate">
              {t.subBrand}
            </span>
          </div>
        </button>

        {/* Zone 2: Desktop Nav Links */}
        <nav aria-label="Main Navigation" className="hidden xl:flex items-center gap-4 text-xs font-semibold text-slate-600 dark:text-slate-300">
          {navItems.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setActiveTab(item.key)}
              className={`whitespace-nowrap px-1.5 py-1 transition-colors hover:text-[#B5892E] dark:hover:text-amber-300 cursor-pointer ${
                activeTab === item.key
                  ? 'text-[#B5892E] dark:text-[#C9A646] border-b-2 border-[#C9A646]'
                  : ''
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Zone 3: Language Switcher, Theme, PWA & Account Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div className="flex items-center bg-slate-100 dark:bg-[#15233E] border border-slate-200 dark:border-slate-700 rounded-lg p-0.5 text-xs">
            {(['am', 'om', 'en'] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setLang(code)}
                className={`px-2 py-1 rounded transition-colors font-semibold cursor-pointer ${
                  lang === code
                    ? 'bg-[#C9A646] text-[#0C1425]'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {code === 'am' ? 'አማ' : code === 'om' ? 'ORO' : 'EN'}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            aria-label={theme === 'light' ? t.themeDark : t.themeLight}
            title={theme === 'light' ? t.themeDark : t.themeLight}
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4 text-[#C9A646]" />}
          </button>

          <div className="hidden md:block">
            <PWAInstallButton label={t.installAppLabel} compact />
          </div>

          {currentUser && currentUser.role !== 'PUBLIC' ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('dashboard')}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#0C1425] bg-linear-to-r from-[#D4AF37] to-[#C9A646] rounded-lg hover:brightness-110 transition-all shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span className="truncate max-w-[90px] sm:max-w-[140px]">
                  {currentUser.baptismalName || currentUser.name}
                </span>
              </button>

              <button
                type="button"
                onClick={logout}
                className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-300 rounded-lg border border-slate-200 dark:border-slate-700/80 transition-colors cursor-pointer shrink-0"
                title={t.logout}
              >
                <LogOut className="w-3.5 h-3.5 text-rose-500" />
                <span className="hidden sm:inline">{t.logout}</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('login')}
                className="px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-[#B5892E] dark:hover:text-white transition-colors whitespace-nowrap cursor-pointer"
              >
                {t.login}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('register')}
                className="px-3 py-1.5 text-xs font-bold text-[#0C1425] bg-[#C9A646] hover:bg-[#D4AF37] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t.register}
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="xl:hidden p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile / Tablet Nav Drawer */}
      {mobileMenuOpen && (
        <div className="xl:hidden border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F182B] px-4 py-3 flex flex-wrap gap-2">
          {navItems.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                setActiveTab(item.key);
                setMobileMenuOpen(false);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                activeTab === item.key
                  ? 'bg-[#C9A646] text-[#0C1425]'
                  : 'text-slate-700 dark:text-slate-300 bg-white dark:bg-[#121E36] border border-slate-200 dark:border-slate-700'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </header>
  );
};
