// App navigation: the Figma AppSidebar on desktop (lg+), the same sidebar in a drawer on smaller
// screens, and the account menu (privacy & account, sign out / leave guest mode) on the user block.
import { LogOut, ShieldCheck, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useFirebase } from '../context/FirebaseContext';
import { useLanguage } from '../context/LanguageContext';
import { AppSidebar, type AppSection } from '../ui';

export interface AppNavigationProps {
  /** Null when a page outside the nav is showing (e.g. Notifications). */
  active: AppSection | null;
  onNavigate: (section: AppSection) => void;
  hiddenSections?: AppSection[];
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onOpenPrivacyAccount: () => void;
}

function AccountMenu({ onClose, onOpenPrivacyAccount, onSignOut, signOutLabel }: { onClose: () => void; onOpenPrivacyAccount: () => void; onSignOut: () => void; signOutLabel: string }) {
  const { t } = useLanguage();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [onClose]);

  const item =
    'daab-focus-ring flex min-h-[var(--size-control)] w-full items-center gap-[var(--space-3)] rounded-field px-[var(--space-3)] text-start font-body text-[14px] font-medium text-ink hover:bg-[color-mix(in_srgb,var(--ink)_6%,transparent)]';
  return (
    <div
      ref={ref}
      role="menu"
      aria-label={t.shell.accountMenu}
      className="absolute bottom-[88px] start-[var(--space-6)] end-[var(--space-6)] z-20 flex flex-col gap-[var(--space-1)] rounded-field bg-surface-raised p-[var(--space-2)] shadow-xl"
    >
      <button type="button" role="menuitem" className={item} onClick={() => { onClose(); onOpenPrivacyAccount(); }}>
        <ShieldCheck size={18} aria-hidden="true" className="text-ink-muted" />
        {t.shell.privacyAccount}
      </button>
      <button type="button" role="menuitem" className={`${item} text-danger`} onClick={() => { onClose(); onSignOut(); }}>
        <LogOut size={18} aria-hidden="true" className="rtl:-scale-x-100" />
        {signOutLabel}
      </button>
    </div>
  );
}

export function AppNavigation({ active, onNavigate, hiddenSections, mobileOpen, onCloseMobile, onOpenPrivacyAccount }: AppNavigationProps) {
  const { t } = useLanguage();
  const { user, isGuest, signOutUser } = useFirebase();
  const guest = isGuest && !user;
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmGuestExit, setConfirmGuestExit] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);
  // The drawer stays mounted for its exit (70% of the entrance) after the parent closes it.
  const [drawerMounted, setDrawerMounted] = useState(mobileOpen);
  const drawerClosing = drawerMounted && !mobileOpen;

  useEffect(() => {
    if (mobileOpen) {
      setDrawerMounted(true);
      return;
    }
    const timer = window.setTimeout(() => setDrawerMounted(false), 250);
    return () => window.clearTimeout(timer);
  }, [mobileOpen]);

  const sidebarUser = {
    name: guest ? t.header.guestName : user?.displayName || user?.email || t.header.accountFallback,
    role: guest ? undefined : t.shell.ownerRole,
    photoUrl: user?.photoURL ?? null,
  };

  const handleSignOut = () => {
    if (guest) setConfirmGuestExit(true);
    else void signOutUser();
  };

  const navigate = (section: AppSection) => {
    onNavigate(section);
    onCloseMobile();
  };

  // Drawer: Escape closes, focus moves into it while open.
  useEffect(() => {
    if (!mobileOpen) return;
    drawerRef.current?.querySelector<HTMLElement>('button')?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCloseMobile();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [mobileOpen, onCloseMobile]);

  const sidebar = (
    <div className="relative h-full">
      <AppSidebar
        active={active}
        onNavigate={navigate}
        hiddenSections={hiddenSections}
        user={sidebarUser}
        onUserClick={() => setMenuOpen((v) => !v)}
        userMenuOpen={menuOpen}
      />
      {menuOpen && (
        <AccountMenu
          onClose={() => setMenuOpen(false)}
          onOpenPrivacyAccount={onOpenPrivacyAccount}
          onSignOut={handleSignOut}
          signOutLabel={guest ? t.header.exitGuest : t.header.signOut}
        />
      )}
    </div>
  );

  return (
    <>
      <div className="sticky top-0 hidden h-dvh shrink-0 lg:block">{sidebar}</div>

      {(mobileOpen || drawerMounted) && (
        <div className={`fixed inset-0 z-40 lg:hidden ${drawerClosing ? 'pointer-events-none' : ''}`}>
          <button type="button" aria-label={t.shell.closeMenu} onClick={onCloseMobile} className={`absolute inset-0 bg-[color-mix(in_srgb,var(--sidebar)_55%,transparent)] ${drawerClosing ? 'daab-scrim-out' : 'daab-scrim-in'}`} />
          <div ref={drawerRef} role="dialog" aria-modal="true" aria-label={t.ui.nav.ariaLabel} className={`absolute inset-y-0 start-0 h-full max-w-[85vw] ${drawerClosing ? 'daab-drawer-out' : 'daab-drawer-in'}`}>
            {sidebar}
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label={t.shell.closeMenu}
              className="daab-focus-ring absolute top-[var(--space-6)] end-[var(--space-4)] flex size-[var(--size-control)] items-center justify-center rounded-pill text-on-dark-muted hover:text-on-dark"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmGuestExit}
        title={t.header.guestExitConfirmTitle}
        body={t.header.guestExitConfirmBody}
        confirmLabel={t.header.guestExitConfirmAction}
        cancelLabel={t.header.cancel}
        closeAriaLabel={t.privacyModal.closeAria}
        destructive={false}
        icon={<LogOut size={26} className="rtl:-scale-x-100" />}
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
