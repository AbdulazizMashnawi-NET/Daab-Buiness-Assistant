import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { Button, IconButton } from './Button';
import { IconBell, IconDauob, IconSearch } from './icons';

export interface TopBarProps {
  searchValue: string;
  onSearchChange: (value: string) => void;
  /** Hidden when the Dauob agent isn't available. */
  onAskDauob?: () => void;
  /** Content of the notifications popover opened by the bell. */
  notifications?: ReactNode;
  /** Shows a dot on the bell when there are unread notifications. */
  hasUnread?: boolean;
  /** When set, the bell opens the Notifications page instead of the popover. */
  onOpenNotifications?: () => void;
  /** The Notifications page is showing: the bell is drawn filled (Figma 14). */
  notificationsActive?: boolean;
  /** Extra actions shown before the bell on large screens (e.g. quick add). */
  actions?: ReactNode;
  className?: string;
}

/**
 * Top bar (Figma component "TopBar"): search pill at the start, notifications and «اسأل دؤوب» at the end.
 * The search keeps its 360px width on wide screens and shrinks to fit on narrow ones.
 */
export function TopBar({
  searchValue,
  onSearchChange,
  onAskDauob,
  notifications,
  hasUnread = false,
  onOpenNotifications,
  notificationsActive = false,
  actions,
  className = '',
}: TopBarProps) {
  const { t } = useLanguage();
  const searchId = useId();
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const onClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  return (
    <div className={`flex items-center justify-between gap-[var(--space-3)] ${className}`}>
      <div
        role="search"
        className="flex h-[var(--size-control)] w-full max-w-[360px] max-[599px]:max-w-none min-w-0 items-center gap-[var(--space-2)] rounded-pill bg-surface-raised px-[var(--space-4)] focus-within:shadow-[inset_0_0_0_2px_var(--brand)]"
      >
        <IconSearch size={20} className="text-ink" />
        <label htmlFor={searchId} className="sr-only">
          {t.ui.topBar.searchLabel}
        </label>
        <input
          id={searchId}
          type="search"
          value={searchValue}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={t.ui.topBar.searchPlaceholder}
          className="h-full min-w-0 flex-1 bg-transparent font-body text-[length:var(--text-size-label)] text-ink outline-none placeholder:text-ink-muted"
        />
      </div>

      {/* Phones: bell and Dauob live in the Home header and the tab bar instead. */}
      <div className="flex shrink-0 items-center gap-[var(--space-3)] max-[599px]:hidden">
        {actions && <div className="hidden items-center gap-[var(--space-2)] lg:flex">{actions}</div>}
        <div ref={wrapRef} className="relative">
          <IconButton
            label={t.ui.topBar.notifications}
            onClick={() => (onOpenNotifications ? onOpenNotifications() : setOpen((v) => !v))}
            aria-expanded={!onOpenNotifications && notifications ? open : undefined}
            aria-controls={!onOpenNotifications && notifications ? panelId : undefined}
            aria-current={notificationsActive ? 'page' : undefined}
            className={`relative ${notificationsActive ? 'bg-ink! text-surface-raised!' : ''}`}
          >
            <IconBell />
            {hasUnread && (
              <span
                aria-hidden="true"
                className={`absolute top-2.5 end-2.5 size-2 rounded-pill bg-brand ring-2 ${notificationsActive ? 'ring-ink' : 'ring-surface-raised'}`}
              />
            )}
          </IconButton>
          {open && notifications && !onOpenNotifications && (
            <div
              id={panelId}
              role="region"
              aria-label={t.ui.topBar.notifications}
              className="absolute top-full end-0 z-30 mt-[var(--space-2)] w-[min(360px,calc(100vw-32px))] rounded-[20px] bg-surface-raised p-[var(--space-4)] shadow-xl ring-1 ring-line"
            >
              {notifications}
            </div>
          )}
        </div>
        {onAskDauob && (
          /* Below 600px the label collapses to the Dauob icon so the search placeholder fits. */
          <Button
            variant="dark"
            onClick={onAskDauob}
            icon={<IconDauob className="min-[600px]:hidden" />}
            className="max-[599px]:w-[var(--size-control)] max-[599px]:px-0"
          >
            <span className="max-[599px]:sr-only">{t.ui.topBar.askDauob}</span>
          </Button>
        )}
      </div>
    </div>
  );
}
