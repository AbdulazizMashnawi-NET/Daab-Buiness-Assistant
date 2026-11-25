import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  Calendar,
  CheckSquare,
  FileSpreadsheet,
  FileText,
  Home,
  Layers,
  LogOut,
  Moon,
  Settings,
  Sun,
  UserCheck,
  X,
} from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import type { CategoryFilter, TaskCategory, TaskViewFilter } from '../types/task';
import { BrandLogo } from './BrandLogo';
import { ConfirmDialog } from './ConfirmDialog';
import { LanguageSwitch } from './LanguageSwitch';

interface SidebarNavProps {
  activeView: TaskViewFilter;
  onSelectView: (view: TaskViewFilter) => void;
  categoryFilter: CategoryFilter;
  onSelectCategory: (category: CategoryFilter) => void;
  counts: {
    all: number;
    active: number;
    today: number;
    upcoming: number;
    completed: number;
    category: {
      work: number;
      finance: number;
      health: number;
      personal: number;
    };
    completedCategory?: {
      work: number;
      finance: number;
      health: number;
      personal: number;
    };
  };
  mobileOpen: boolean;
  settingsOpen: boolean;
  contractsCount?: number;
  invoicesCount?: number;
  onCloseMobile: () => void;
  onOpenSettings: () => void;
  onOpenPrivacyAccount: () => void;
}

type ViewItem = { id: TaskViewFilter; icon: typeof Home };

// Sidebar groups: Home (landing overview) → Tasks → Business (contracts & invoices).
const HOME_ITEM: ViewItem = { id: 'today', icon: Home };
const TASK_ITEMS: ViewItem[] = [
  { id: 'upcoming', icon: Calendar },
  { id: 'all', icon: Layers },
  { id: 'completed', icon: CheckSquare },
];
const BUSINESS_ITEMS: ViewItem[] = [
  { id: 'contracts', icon: FileText },
  { id: 'invoices', icon: FileSpreadsheet },
];

const CATEGORY_DOT_ITEMS: {
  id: TaskCategory;
  dotColorVar: string;
}[] = [
  { id: 'work', dotColorVar: 'var(--category-work)' },
  { id: 'personal', dotColorVar: 'var(--category-personal)' },
  { id: 'finance', dotColorVar: 'var(--category-finance)' },
  { id: 'health', dotColorVar: 'var(--category-health)' },
];

export function SidebarNav({
  activeView,
  onSelectView,
  categoryFilter,
  onSelectCategory,
  counts,
  mobileOpen,
  settingsOpen,
  contractsCount = 0,
  invoicesCount = 0,
  onCloseMobile,
  onOpenSettings,
  onOpenPrivacyAccount,
}: SidebarNavProps) {
  const { user, isGuest, signOutUser } = useFirebase();
  const { t } = useLanguage();
  const sidebarId = useId();
  const { resolvedTheme, toggleTheme } = useTheme();
  const drawerRef = useRef<HTMLElement | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [confirmGuestExit, setConfirmGuestExit] = useState(false);
  const [drawerMounted, setDrawerMounted] = useState(mobileOpen);
  const [drawerClosing, setDrawerClosing] = useState(false);
  const drawerCloseTimerRef = useRef<number | null>(null);

  // Refs to avoid stale-closure loops
  const drawerClosingRef = useRef(false);
  const drawerMountedRef = useRef(mobileOpen);

  const handleCloseDrawer = useCallback(() => {
    if (drawerClosingRef.current) return;
    drawerClosingRef.current = true;
    setDrawerClosing(true);
    drawerCloseTimerRef.current = window.setTimeout(() => {
      drawerClosingRef.current = false;
      drawerMountedRef.current = false;
      setDrawerMounted(false);
      setDrawerClosing(false);
      onCloseMobile();
    }, 200);
  }, [onCloseMobile]);

  useEffect(() => {
    if (mobileOpen) {
      if (drawerCloseTimerRef.current) window.clearTimeout(drawerCloseTimerRef.current);
      drawerClosingRef.current = false;
      drawerMountedRef.current = true;
      setDrawerMounted(true);
      setDrawerClosing(false);
    } else {
      if (!drawerMountedRef.current || drawerClosingRef.current) return;
      drawerClosingRef.current = true;
      setDrawerClosing(true);
      drawerCloseTimerRef.current = window.setTimeout(() => {
        drawerClosingRef.current = false;
        drawerMountedRef.current = false;
        setDrawerMounted(false);
        setDrawerClosing(false);
      }, 200);
    }
  }, [mobileOpen]);

  useEffect(() => {
    return () => {
      if (drawerCloseTimerRef.current) window.clearTimeout(drawerCloseTimerRef.current);
    };
  }, []);

  const guestActive = isGuest && !user;
  const displayName = guestActive
    ? t.header.guestName
    : user?.displayName || user?.email || t.header.accountFallback;
  const initialChar = displayName.trim().charAt(0).toUpperCase() || 'U';
  const themeSwitchLabel =
    resolvedTheme === 'dark' ? t.theme.switchToLight : t.theme.switchToDark;

  useEffect(() => {
    if (!mobileOpen) {
      return;
    }

    const focusTimer = window.setTimeout(() => {
      drawerRef.current?.focus({ preventScroll: true });
    }, 0);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseMobile();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileOpen, onCloseMobile]);

  const getViewCount = (id: TaskViewFilter): number => {
    if (id === 'today') return counts.today;
    if (id === 'upcoming') return counts.upcoming;
    if (id === 'completed') return counts.completed;
    if (id === 'contracts') return contractsCount;
    if (id === 'invoices') return invoicesCount;
    return counts.all;
  };

  const handleSignOutClick = () => {
    if (guestActive) {
      setConfirmGuestExit(true);
      return;
    }
    void signOutUser();
  };


  const renderViewItem = (item: ViewItem, handleClose: () => void) => {
    const Icon = item.icon;
    const isActive = !settingsOpen && activeView === item.id;
    const count = getViewCount(item.id);
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => {
          onSelectView(item.id);
          handleClose();
        }}
        className={`daab-focus-ring w-full flex items-center justify-between gap-3 px-3.5 py-2 text-sm rounded-xl transition-colors motion-reduce:transition-none min-h-[44px] whitespace-nowrap ${
          isActive
            ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] font-semibold'
            : 'text-[var(--text-muted)] hover:bg-[var(--bg-surface-alt)] hover:text-[var(--text-primary)] font-medium'
        }`}
      >
        <span className="flex items-center gap-3 min-w-0">
          <Icon
            className={`w-4 h-4 shrink-0 ${
              isActive ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
            }`}
            aria-hidden="true"
          />
          <span className="truncate">{t.views[item.id]}</span>
        </span>
        {count > 0 && (
          <span
            className={`font-mono text-xs tabular-nums ${
              isActive ? 'text-[var(--text-primary)] font-semibold' : 'text-[var(--text-muted)]'
            }`}
          >
            {count}
          </span>
        )}
      </button>
    );
  };

  const renderCategories = (handleClose: () => void, isMobileDrawer: boolean) => (
    <div className={isMobileDrawer ? 'mt-2' : 'mt-3'}>
      <div className={`flex items-center justify-between px-3.5 ${isMobileDrawer ? 'mb-1' : 'mb-1.5'}`}>
        <h3 className="text-[0.6875rem] font-medium text-[var(--text-muted)]">
          {t.sidebar.categoryHeading}
        </h3>
        {categoryFilter !== 'all' && (
          <button
            type="button"
            onClick={() => {
              onSelectCategory('all');
              handleClose();
            }}
            className="daab-focus-ring text-xs font-medium text-[var(--accent-text)] hover:underline min-h-[44px] px-1 inline-flex items-center"
          >
            {t.workspace.clearFilters}
          </button>
        )}
      </div>

      <div
        className={isMobileDrawer ? 'grid grid-cols-2 gap-2' : 'space-y-1'}
        role="group"
        aria-label={t.sidebar.categoryHeading}
      >
        {CATEGORY_DOT_ITEMS.map((item) => {
          const isActive = categoryFilter === item.id;
          const cCount =
            activeView === 'completed'
              ? (counts.completedCategory?.[item.id] ?? 0)
              : counts.category[item.id];
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectCategory(isActive ? 'all' : item.id);
                handleClose();
              }}
              aria-pressed={isActive}
              className={`daab-focus-ring w-full flex items-center justify-between gap-2 px-3 py-2 text-sm rounded-xl transition-colors motion-reduce:transition-none min-h-[44px] whitespace-nowrap ${
                isActive
                  ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] font-semibold'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-alt)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: item.dotColorVar }}
                  className="w-2 h-2 rounded-full shrink-0"
                />
                <span className="truncate">{t.categories[item.id]}</span>
              </span>
              <span
                className={`font-mono text-xs tabular-nums ${
                  cCount > 0 ? 'text-[var(--text-muted)]' : 'text-[var(--text-muted)]/50'
                }`}
              >
                {cCount}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );

  const renderNavContent = (isMobileDrawer: boolean) => {
    const navIdPrefix = `${sidebarId}-${isMobileDrawer ? 'drawer' : 'side'}`;
    // Categories only filter tasks, so they are hidden on the contracts/invoices pages.
    const showCategories = activeView !== 'contracts' && activeView !== 'invoices';
    const handleClose = () => {
      if (isMobileDrawer) {
        handleCloseDrawer();
      } else {
        onCloseMobile();
      }
    };

    return (
      <div
        className={`h-full flex flex-col justify-between bg-[var(--bg-sidebar)] border-e border-[var(--border-subtle)] w-64 px-3.5 transition-colors motion-reduce:transition-none ${
          isMobileDrawer
            ? 'py-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] overflow-hidden'
            : 'py-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] overflow-y-auto'
        }`}
      >
        <div className={isMobileDrawer ? 'min-h-0 overflow-y-auto' : ''}>
          <div className={`flex items-center justify-between px-2 ${isMobileDrawer ? 'pb-2.5' : 'pb-4'}`}>
            <div className="flex-1 flex items-center justify-start lg:justify-center">
              <BrandLogo size={isMobileDrawer ? 'sm' : 'lg'} />
            </div>
            {isMobileDrawer && (
              <button
                type="button"
                onClick={handleClose}
                aria-label={t.sidebar.closeNavAria}
                className="daab-focus-ring lg:hidden text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-xl min-w-[44px] min-h-[44px] flex items-center justify-center"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            )}
          </div>

          <nav aria-label={t.sidebar.mainNavAria} className="space-y-1">
            {renderViewItem(HOME_ITEM, handleClose)}
          </nav>

          <div className={isMobileDrawer ? 'mt-3' : 'mt-5'} role="group" aria-labelledby={`${navIdPrefix}-tasks`}>
            <h2 id={`${navIdPrefix}-tasks`} className="px-3.5 mb-1.5 text-xs font-medium text-[var(--text-muted)]">
              {t.sidebar.tasksHeading}
            </h2>
            <div className="space-y-1">{TASK_ITEMS.map((item) => renderViewItem(item, handleClose))}</div>
            {showCategories && renderCategories(handleClose, isMobileDrawer)}
          </div>

          <div className={isMobileDrawer ? 'mt-3' : 'mt-5'} role="group" aria-labelledby={`${navIdPrefix}-business`}>
            <h2 id={`${navIdPrefix}-business`} className="px-3.5 mb-1.5 text-xs font-medium text-[var(--text-muted)]">
              {t.sidebar.businessHeading}
            </h2>
            <div className="space-y-1">{BUSINESS_ITEMS.map((item) => renderViewItem(item, handleClose))}</div>
          </div>

        </div>

        <div
          className={`shrink-0 border-t border-[var(--border-subtle)] ${
            isMobileDrawer ? 'pt-2.5 mt-2 space-y-2' : 'pt-3 mt-4 space-y-2'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              handleClose();
              onOpenSettings();
            }}
            className={`daab-focus-ring w-full flex items-center gap-3 px-3.5 py-2.5 text-sm rounded-xl transition-colors motion-reduce:transition-none min-h-[44px] whitespace-nowrap ${
              settingsOpen
                ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] font-semibold'
                : 'text-[var(--text-muted)] hover:bg-[var(--bg-surface-alt)] hover:text-[var(--text-primary)] font-medium'
            }`}
          >
            <Settings
              className={`w-4 h-4 shrink-0 ${
                settingsOpen ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
              }`}
              aria-hidden="true"
            />
            <span className="truncate">{t.sidebar.settings}</span>
          </button>

          <div className="flex items-center justify-between gap-2 px-1">
            <LanguageSwitch />

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={themeSwitchLabel}
              title={themeSwitchLabel}
              className="daab-focus-ring min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors motion-reduce:transition-none"
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4 text-[var(--text-primary)]" aria-hidden="true" />
              )}
            </button>
          </div>

          <div className="space-y-2">
            <button
              type="button"
              onClick={() => {
                handleClose();
                onOpenPrivacyAccount();
              }}
              aria-label={t.header.accountSettingsAria}
              className="daab-focus-ring w-full flex items-center gap-2.5 px-2 py-1.5 rounded-xl hover:bg-[var(--bg-surface-alt)] transition-colors motion-reduce:transition-none min-h-[44px]"
            >
              {guestActive ? (
                <div
                  aria-hidden="true"
                  className="w-8 h-8 rounded-full bg-[var(--accent)]/15 border border-[var(--accent)]/35 flex items-center justify-center text-[var(--accent-text)] shrink-0"
                >
                  <UserCheck className="w-4 h-4" />
                </div>
              ) : user?.photoURL && !avatarFailed ? (
                <img
                  src={user.photoURL}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="w-8 h-8 rounded-full object-cover border border-[var(--border-strong)] shrink-0"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="w-8 h-8 rounded-full bg-[var(--bg-surface-hover)] flex items-center justify-center text-xs font-semibold text-[var(--text-primary)] shrink-0"
                >
                  {initialChar}
                </div>
              )}
              <span className="text-xs font-medium text-[var(--text-secondary)] truncate">
                {guestActive ? t.header.guestBadge : t.header.googleAccountLabel}
              </span>
            </button>

            <button
              type="button"
              onClick={handleSignOutClick}
              aria-label={guestActive ? t.header.exitGuest : t.header.signOut}
              title={guestActive ? t.header.exitGuest : t.header.signOut}
              className="daab-focus-ring w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)] transition-colors motion-reduce:transition-none min-h-[44px]"
            >
              <LogOut className="w-4 h-4 rtl:rotate-180 shrink-0" aria-hidden="true" />
              <span className="truncate">
                {guestActive ? t.header.exitGuest : t.header.signOut}
              </span>
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <>
      <aside className="hidden lg:block shrink-0">
        <div className="sticky top-0 h-dvh">{renderNavContent(false)}</div>
      </aside>

      {(drawerMounted || mobileOpen) && (
        <div
          className="fixed inset-0 z-40 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label={t.header.openMenuAria}
        >
          <div
            className={`fixed inset-0 bg-slate-950/60 ${
              drawerClosing ? 'daab-scrim-out' : 'daab-scrim-in'
            }`}
            onClick={handleCloseDrawer}
            aria-hidden="true"
          />
          <aside
            ref={drawerRef}
            tabIndex={-1}
            className={`relative z-50 h-full focus:outline-none ${
              drawerClosing ? 'daab-drawer-out' : 'daab-drawer-in'
            }`}
          >
            {renderNavContent(true)}
          </aside>
        </div>
      )}

      <ConfirmDialog
        open={confirmGuestExit}
        title={t.header.guestExitConfirmTitle}
        body={t.header.guestExitConfirmBody}
        confirmLabel={t.header.guestExitConfirmAction}
        cancelLabel={t.header.cancel}
        closeAriaLabel={t.privacyModal.closeAria}
        destructive
        onConfirm={() => {
          setConfirmGuestExit(false);
          onCloseMobile();
          void signOutUser();
        }}
        onCancel={() => setConfirmGuestExit(false)}
      />
    </>
  );
}
