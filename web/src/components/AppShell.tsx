import {
  Backpack,
  BookOpen,
  Calculator,
  ChevronRight,
  Compass,
  Fish,
  LayoutDashboard,
  Menu,
  Settings,
  User,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { usePreferences } from '../i18n/I18nContext';
import { type AppView } from '../types/domain';

interface AppShellProps {
  activeView: AppView;
  isOffline: boolean;
  userEmail?: string;
  onNavigate: (view: AppView) => void;
  onSignOut: () => void;
  children: ReactNode;
}

/**
 * Detects whether a virtual keyboard (IME) is open on touch devices so the fixed
 * bottom navigation bar does not obstruct active inputs or waste vertical space.
 */
function useVirtualKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const isCoarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    if (!isCoarse) return;

    const vv = window.visualViewport;
    const handleResize = () => {
      const heightRatio = vv.height / window.innerHeight;
      setOpen(heightRatio < 0.78);
    };
    vv.addEventListener('resize', handleResize);
    return () => vv.removeEventListener('resize', handleResize);
  }, []);

  return open;
}

export function AppShell({
  activeView,
  isOffline,
  userEmail,
  onNavigate,
  children,
}: AppShellProps) {
  const { t } = usePreferences();
  const keyboardOpen = useVirtualKeyboardOpen();
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  useEffect(() => {
    if (!moreMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [moreMenuOpen]);

  const primaryTabs: Array<{
    id: AppView;
    label: string;
    shortLabel: string;
    icon: typeof LayoutDashboard;
  }> = [
    {
      id: 'dashboard',
      label: t('navDashboard'),
      shortLabel: t('navDashboardShort'),
      icon: LayoutDashboard,
    },
    { id: 'logbook', label: t('navLogbook'), shortLabel: t('navLogbook'), icon: BookOpen },
    { id: 'sites', label: t('navSites'), shortLabel: t('navSites'), icon: Compass },
    { id: 'species', label: t('navSpecies'), shortLabel: t('navSpecies'), icon: Fish },
  ];

  const secondaryTabs: Array<{ id: AppView; label: string; icon: typeof Backpack }> = [
    { id: 'gear-certs', label: t('navGearCerts'), icon: Backpack },
    { id: 'calculators', label: t('navCalculators'), icon: Calculator },
  ];

  const accountTabs: Array<{ id: AppView; label: string; icon: typeof User }> = [
    { id: 'profile', label: t('navProfile'), icon: User },
    { id: 'settings', label: t('navSettings'), icon: Settings },
  ];

  const mobileUtilityTabs = [...secondaryTabs, ...accountTabs];
  const isMoreActive = mobileUtilityTabs.some((item) => item.id === activeView);

  const isPrimaryActive = (id: AppView) =>
    activeView === id ||
    (id === 'logbook' && (activeView === 'dive-detail' || activeView === 'new-dive-choice'));

  const hideBottomBar = keyboardOpen || activeView === 'new-dive-choice';

  return (
    <div className="min-h-dvh flex flex-col sm:flex-row bg-[#f4f7fa] text-slate-900">
      {/* Medium Navigation Rail (640px-1023px: unfolded foldables & portrait tablets) */}
      <aside
        aria-label="Main Rail"
        className="hidden sm:flex lg:hidden sm:w-20 sm:flex-col sm:fixed sm:inset-y-0 bg-[#0b192c] text-slate-100 border-r border-slate-800 pl-[var(--safe-left)] pt-[var(--safe-top)] pb-[var(--safe-bottom)]"
      >
        <div className="flex items-center justify-center h-14 border-b border-slate-800/80">
          <img src="/icon.svg" alt={t('appTitle')} className="w-7 h-7 rounded-lg" />
        </div>

        <nav className="flex-1 px-2 py-3 space-y-4 overflow-y-auto" aria-label="Main">
          <div className="space-y-1">
            {primaryTabs.map((item) => {
              const Icon = item.icon;
              const active = isPrimaryActive(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onNavigate(item.id)}
                  className={`w-full flex flex-col items-center justify-center gap-1 px-1 py-2 rounded-lg text-[10px] font-medium transition-colors cursor-pointer touch-target ${
                    active
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800/70 hover:text-white active:bg-slate-800'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate max-w-full">{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="pt-3 border-t border-slate-800/80 space-y-1">
            {secondaryTabs.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  aria-label={item.label}
                  title={item.label}
                  onClick={() => onNavigate(item.id)}
                  className={`w-full flex flex-col items-center justify-center gap-1 px-1 py-2 rounded-lg text-[10px] font-medium transition-colors cursor-pointer touch-target ${
                    active
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800/70 hover:text-white active:bg-slate-800'
                  }`}
                >
                  <Icon className="w-5 h-5 shrink-0" />
                </button>
              );
            })}
          </div>

          <div className="pt-3 border-t border-slate-800/80 space-y-1">
            {accountTabs.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  aria-label={item.label}
                  title={item.label}
                  onClick={() => onNavigate(item.id)}
                  className={`w-full flex flex-col items-center justify-center gap-1 px-1 py-2 rounded-lg text-[10px] font-medium transition-colors cursor-pointer touch-target ${
                    active
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800/70 hover:text-white active:bg-slate-800'
                  }`}
                >
                  <Icon className="w-5 h-5 shrink-0" />
                </button>
              );
            })}
          </div>
        </nav>
      </aside>

      {/* Desktop Expanded Navigation Sidebar (>= 1024px) */}
      <aside className="hidden lg:flex lg:w-60 lg:flex-col lg:fixed lg:inset-y-0 bg-[#0b192c] text-slate-100 border-r border-slate-800">
        <div className="flex items-center gap-2.5 px-5 h-16 border-b border-slate-800/80">
          <img src="/icon.svg" alt="" className="w-8 h-8 rounded-lg" />
          <span className="font-bold tracking-tight text-base text-white">{t('appTitle')}</span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-6 overflow-y-auto" aria-label="Main">
          <div className="space-y-1">
            {primaryTabs.map((item) => {
              const Icon = item.icon;
              const active = isPrimaryActive(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onNavigate(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-sky-600 text-white shadow-xs'
                      : 'text-slate-200 hover:bg-slate-800/80 hover:text-white'
                  }`}
                >
                  <Icon className="w-5 h-5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="pt-4 border-t border-slate-800/80 space-y-1">
            {secondaryTabs.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onNavigate(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-sky-600 text-white shadow-xs'
                      : 'text-slate-200 hover:bg-slate-800/80 hover:text-white'
                  }`}
                >
                  <Icon className="w-5 h-5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="pt-4 border-t border-slate-800/80 space-y-1">
            {accountTabs.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onNavigate(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-sky-600 text-white shadow-xs'
                      : 'text-slate-200 hover:bg-slate-800/80 hover:text-white'
                  }`}
                >
                  <Icon className="w-5 h-5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        {userEmail && (
          <div className="px-4 py-3 border-t border-slate-800/80">
            <p className="text-xs text-slate-400 truncate">{userEmail}</p>
          </div>
        )}
      </aside>

      {/* Main Content Workspace */}
      <div className="flex-1 sm:pl-20 lg:pl-60 flex flex-col min-h-dvh">
        <header className="sticky top-0 z-20 min-h-14 pt-[var(--safe-top)] bg-white/95 backdrop-blur border-b border-slate-200 pl-[max(0.75rem,var(--safe-left))] pr-[max(0.75rem,var(--safe-right))] sm:px-6 lg:px-8 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:hidden min-w-0">
            <img src="/icon.svg" alt="" className="w-6 h-6 rounded-md shrink-0" />
            <span className="font-semibold text-sm text-slate-900 truncate">{t('appTitle')}</span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 ml-auto shrink-0">
            <span
              role="status"
              aria-live="polite"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${
                isOffline
                  ? 'bg-amber-50 text-amber-800 border border-amber-200'
                  : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              }`}
            >
              {isOffline ? <WifiOff className="w-3.5 h-3.5 shrink-0" /> : <Wifi className="w-3.5 h-3.5 shrink-0" />}
              <span className="sm:hidden">{isOffline ? t('offlineShort') : t('onlineShort')}</span>
              <span className="hidden sm:inline">{isOffline ? t('offlineMode') : t('onlineSynced')}</span>
            </span>
          </div>
        </header>

        <main
          className={`workspace-container flex-1 w-full max-w-6xl mx-auto p-3.5 sm:p-6 lg:p-8 pl-[max(0.875rem,var(--safe-left))] pr-[max(0.875rem,var(--safe-right))] ${
            hideBottomBar
              ? 'pb-[max(1.5rem,var(--safe-bottom))] sm:pb-8'
              : 'pb-[calc(4.75rem+var(--safe-bottom))] sm:pb-8'
          }`}
        >
          {children}
        </main>
      </div>

      {/* Mobile "More" Bottom Sheet Drawer (< 640px) — clear full-label navigation for secondary & account pages */}
      {moreMenuOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('navMore')}
          onClick={() => setMoreMenuOpen(false)}
          className="sm:hidden fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-xs flex items-end"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full rounded-t-2xl bg-white border-t border-slate-200 shadow-2xl p-4 pb-[max(1.25rem,var(--safe-bottom))] space-y-3"
          >
            <div className="flex items-center justify-between px-1 pb-2 border-b border-slate-100">
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900">{t('navMore')}</p>
                {userEmail && <p className="text-xs text-slate-500 truncate">{userEmail}</p>}
              </div>
              <button
                type="button"
                aria-label={t('cancel')}
                onClick={() => setMoreMenuOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-1.5">
              {mobileUtilityTabs.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => {
                      setMoreMenuOpen(false);
                      onNavigate(item.id);
                    }}
                    className={`w-full flex items-center justify-between gap-3 rounded-xl px-3.5 py-3 text-sm font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-sky-50 text-sky-900 border border-sky-200'
                        : 'text-slate-800 hover:bg-slate-50 active:bg-slate-100 border border-transparent'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-8 h-8 rounded-lg inline-flex items-center justify-center shrink-0 ${
                          active ? 'bg-sky-600 text-white' : 'bg-sky-50 text-sky-700'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </span>
                      <span className="truncate">{item.label}</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Primary Navigation (< 640px) — single 5-column row, short non-truncating labels */}
      {!hideBottomBar && (
        <nav
          aria-label="Mobile Primary"
          className="sm:hidden fixed bottom-0 inset-x-0 z-20 bg-[#0b192c] text-slate-300 border-t border-slate-800 pb-[var(--safe-bottom)] pl-[var(--safe-left)] pr-[var(--safe-right)] grid grid-cols-5 select-none"
        >
          {primaryTabs.map((item) => {
            const Icon = item.icon;
            const active = isPrimaryActive(item.id);
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  setMoreMenuOpen(false);
                  onNavigate(item.id);
                }}
                className={`flex flex-col items-center justify-center gap-1 min-h-14 py-1.5 px-0.5 text-[11px] font-medium leading-none transition-colors cursor-pointer active:bg-slate-800/70 ${
                  active ? 'text-sky-400' : 'text-slate-300'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span className="whitespace-nowrap">{item.shortLabel}</span>
              </button>
            );
          })}
          <button
            type="button"
            aria-expanded={moreMenuOpen}
            aria-current={isMoreActive ? 'page' : undefined}
            onClick={() => setMoreMenuOpen((prev) => !prev)}
            className={`flex flex-col items-center justify-center gap-1 min-h-14 py-1.5 px-0.5 text-[11px] font-medium leading-none transition-colors cursor-pointer active:bg-slate-800/70 ${
              isMoreActive || moreMenuOpen ? 'text-sky-400' : 'text-slate-300'
            }`}
          >
            <Menu className="w-5 h-5 shrink-0" />
            <span className="whitespace-nowrap">{t('navMore')}</span>
          </button>
        </nav>
      )}
    </div>
  );
}
