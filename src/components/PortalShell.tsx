import React, { useState } from 'react';
import {
  Bell,
  ChevronRight,
  Cross,
  ExternalLink,
  LogOut,
  Menu,
  Moon,
  Search,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { pickLang, TranslationKey } from '../i18n/translations.ts';
import { PWAInstallButton } from './OfflineBanner.tsx';
import { UserRole } from '../types.ts';

export interface PortalNavItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  badge?: number | string;
  section?: string;
}

interface PortalShellProps {
  portalTitle: string;
  navItems: PortalNavItem[];
  activePage: string;
  onSelectPage: (pageId: string) => void;
  onOpenSearch?: () => void;
  onOpenNotifications?: () => void;
  mobileBottomIds?: string[];
  children: React.ReactNode;
}

export const PortalShell: React.FC<PortalShellProps> = ({
  portalTitle,
  navItems,
  activePage,
  onSelectPage,
  onOpenSearch,
  onOpenNotifications,
  mobileBottomIds,
  children,
}) => {
  const {
    currentUser,
    lang,
    setLang,
    t,
    theme,
    toggleTheme,
    setActiveTab,
    schoolSettings,
    unreadNotificationsCount,
    switchRole,
    logout,
    currentMezmur,
  } = useApp();

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  const activeNav = navItems.find((n) => n.id === activePage) || navItems[0];
  const schoolName = schoolSettings
    ? pickLang(lang, schoolSettings.schoolNameAm, schoolSettings.schoolNameEn, schoolSettings.schoolNameOm)
    : t.shortBrand;

  const bottomItems = mobileBottomIds
    ? navItems.filter((n) => mobileBottomIds.includes(n.id)).slice(0, 4)
    : navItems.slice(0, 4);

  const rolesList: UserRole[] = [
    'STUDENT',
    'TEACHER',
    'COURSE_ADMIN',
    'MEZMUR_ADMIN',
    'SYSTEM_ADMIN',
  ];

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-[#0C1425] text-slate-200 select-none">
      {/* Crest & School Header */}
      <div className="px-5 py-5 border-b border-slate-800/80 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onSelectPage(navItems[0]?.id || 'dashboard')}
          className="flex items-center gap-3 text-left min-w-0 cursor-pointer"
        >
          <div className="w-10 h-10 rounded-xl bg-[#16233F] border border-[#C9A646]/40 flex items-center justify-center shrink-0 overflow-hidden">
            {schoolSettings?.logoUrl ? (
              <img
                src={schoolSettings.logoUrl}
                alt={schoolName}
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <Cross className="w-5 h-5 text-[#C9A646]" />
            )}
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-bold tracking-[0.14em] uppercase text-[#C9A646] truncate">
              {t.portalSidebarKicker}
            </div>
            <div className="text-xs font-bold text-white truncate">{schoolName}</div>
          </div>
        </button>
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          aria-label={t.close}
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation Links */}
      <nav aria-label="Portal Navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {navItems.map((item) => {
          const isActive = item.id === activePage;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectPage(item.id);
                setMobileDrawerOpen(false);
              }}
              className={`w-full min-h-[42px] px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-2.5 text-sm transition-colors cursor-pointer ${
                isActive
                  ? 'bg-[#C9A646] text-[#0C1425] font-bold shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-[#15223D] font-medium'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <span className="shrink-0">{item.icon}</span>
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge !== undefined && Number(item.badge) > 0 && (
                <span
                  className={`px-2 py-0.5 rounded-md text-[11px] font-mono tabular-nums font-bold shrink-0 ${
                    isActive
                      ? 'bg-[#0C1425]/15 text-[#0C1425]'
                      : 'bg-[#C9A646]/20 text-[#E6C973]'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Evaluation Quick Switcher & User Card */}
      <div className="p-3 border-t border-slate-800/80 space-y-2.5">
        <div className="relative">
          <button
            type="button"
            onClick={() => setUserMenuOpen((v) => !v)}
            className="w-full p-2.5 rounded-xl bg-[#131F38] hover:bg-[#192949] border border-slate-800 flex items-center gap-3 text-left transition cursor-pointer"
          >
            <div className="w-9 h-9 rounded-full bg-[#C9A646]/20 border border-[#C9A646]/40 flex items-center justify-center text-xs font-bold text-[#E6C973] shrink-0 overflow-hidden">
              {currentUser?.profilePhotoUrl ? (
                <img
                  src={currentUser.profilePhotoUrl}
                  alt={currentUser.name}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                (currentUser?.name || 'U').slice(0, 2).toUpperCase()
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-white truncate">
                {currentUser?.baptismalName || currentUser?.name}
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                {currentUser ? t[`role_${currentUser.role}` as TranslationKey] : t.role_PUBLIC}
              </div>
            </div>
          </button>

          {userMenuOpen && (
            <div className="absolute bottom-full left-0 right-0 mb-2 rounded-xl bg-[#16233F] border border-slate-700 shadow-xl p-2 space-y-1 z-30">
              {navItems.some((n) => n.id === 'settings') && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectPage('settings');
                    setUserMenuOpen(false);
                    setMobileDrawerOpen(false);
                  }}
                  className="w-full px-3 py-2 rounded-lg text-xs text-slate-200 hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5 text-[#C9A646]" />
                  <span>{t.settingsNav}</span>
                </button>
              )}
              <div className="px-2 py-1 text-[10px] font-semibold text-slate-400 border-t border-slate-800 mt-1 pt-1.5">
                {t.switchRoleNotice}
              </div>
              <div className="grid grid-cols-1 gap-1 px-1">
                {rolesList.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => {
                      setUserMenuOpen(false);
                      switchRole(r);
                    }}
                    className={`px-2 py-1 rounded text-[11px] text-left cursor-pointer ${
                      currentUser?.role === r
                        ? 'bg-[#C9A646] text-[#0C1425] font-bold'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {t[`role_${r}` as TranslationKey]}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  logout();
                }}
                className="w-full px-3 py-2 rounded-lg text-xs text-rose-300 hover:bg-rose-950/60 flex items-center gap-2 border-t border-slate-800 mt-1 pt-2 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{t.logout}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F5F7FB] dark:bg-[#0C1425] text-slate-900 dark:text-slate-100">
      {/* Desktop Navy Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen z-30">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <aside className="relative w-72 max-w-[82vw] h-full z-10 shadow-2xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Sticky Top Bar */}
        <header className="sticky top-0 z-20 h-16 bg-white/95 dark:bg-[#0F182B]/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 min-w-[40px] min-h-[40px] flex items-center justify-center"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                <span>{portalTitle}</span>
                <ChevronRight className="w-3 h-3 shrink-0" />
                <span className="text-slate-700 dark:text-slate-200 truncate">{activeNav?.label}</span>
              </div>
              <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
                {activeNav?.label || portalTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {onOpenSearch && (
              <button
                type="button"
                onClick={onOpenSearch}
                className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 hover:border-[#C9A646] transition cursor-pointer min-h-[40px]"
                aria-label={t.search}
              >
                <Search className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                <span className="hidden xl:inline max-w-[160px] truncate">{t.globalSearchPlaceholder}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveTab('home')}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition whitespace-nowrap cursor-pointer min-h-[40px]"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[#C9A646]" />
              <span>{t.publicSiteLink}</span>
            </button>

            <div className="flex items-center bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 rounded-xl p-0.5 text-xs">
              {(['am', 'om', 'en'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  className={`px-2 py-1.5 rounded-lg font-semibold transition cursor-pointer ${
                    lang === code
                      ? 'bg-[#C9A646] text-[#0C1425]'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {code === 'am' ? 'አማ' : code === 'om' ? 'ORO' : 'EN'}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer min-w-[40px] min-h-[40px] flex items-center justify-center"
              aria-label={theme === 'light' ? t.themeDark : t.themeLight}
              title={theme === 'light' ? t.themeDark : t.themeLight}
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4 text-[#C9A646]" />}
            </button>

            {onOpenNotifications && (
              <button
                type="button"
                onClick={onOpenNotifications}
                className="relative p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer min-w-[40px] min-h-[40px] flex items-center justify-center"
                aria-label={t.notificationsTitle}
                title={t.notificationsTitle}
              >
                <Bell className="w-4 h-4" />
                {unreadNotificationsCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
                  </span>
                )}
              </button>
            )}

            <div className="hidden md:block">
              <PWAInstallButton label={t.installAppLabel} compact />
            </div>
          </div>
        </header>

        {/* Main Content Viewport */}
        <main
          className={`flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 ${
            currentMezmur ? 'pb-32' : 'pb-24 lg:pb-10'
          }`}
        >
          {children}
        </main>
      </div>

      {/* Mobile Compact Bottom Navigation Bar (hidden when audio player covers bottom or keeps compact profile) */}
      {!currentMezmur && bottomItems.length > 0 && (
        <nav
          aria-label="Mobile Navigation"
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-white/95 dark:bg-[#0F182B]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 px-2 flex items-center justify-around"
        >
          {bottomItems.map((item) => {
            const isActive = item.id === activePage;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectPage(item.id)}
                className={`flex flex-col items-center justify-center px-2 py-1 rounded-lg min-w-[60px] text-[10px] font-semibold transition ${
                  isActive
                    ? 'text-[#B5892E] dark:text-[#C9A646]'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {item.icon}
                <span className="truncate max-w-[68px] mt-0.5">{item.label}</span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
};
