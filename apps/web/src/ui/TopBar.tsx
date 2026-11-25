import { useId } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { Button, IconButton } from './Button';
import { IconBell, IconDauob, IconSearch } from './icons';

export interface TopBarProps {
  searchValue: string;
  onSearchChange: (value: string) => void;
  onAskDauob: () => void;
  onNotifications: () => void;
  /** Shows a dot on the bell when there are unread notifications. */
  hasUnread?: boolean;
  className?: string;
}

/**
 * Top bar (Figma component "TopBar"): search pill at the start, notifications and «اسأل دؤوب» at the end.
 * The search keeps its 360px width on wide screens and shrinks to fit on narrow ones.
 */
export function TopBar({ searchValue, onSearchChange, onAskDauob, onNotifications, hasUnread = false, className = '' }: TopBarProps) {
  const { t } = useLanguage();
  const searchId = useId();

  return (
    <div className={`flex items-center justify-between gap-[var(--space-3)] ${className}`}>
      <div
        role="search"
        className="flex h-[var(--size-control)] w-full max-w-[360px] min-w-0 items-center gap-[var(--space-2)] rounded-pill bg-surface-raised px-[var(--space-4)] focus-within:shadow-[inset_0_0_0_2px_var(--brand)]"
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

      <div className="flex shrink-0 items-center gap-[var(--space-3)]">
        <IconButton label={t.ui.topBar.notifications} onClick={onNotifications} className="relative">
          <IconBell />
          {hasUnread && (
            <span aria-hidden="true" className="absolute top-2.5 end-2.5 size-2 rounded-pill bg-brand ring-2 ring-surface-raised" />
          )}
        </IconButton>
        {/* Below 600px the label collapses to the Dauob icon so the search placeholder fits. */}
        <Button
          variant="dark"
          onClick={onAskDauob}
          icon={<IconDauob className="min-[600px]:hidden" />}
          className="max-[599px]:w-[var(--size-control)] max-[599px]:px-0"
        >
          <span className="max-[599px]:sr-only">{t.ui.topBar.askDauob}</span>
        </Button>
      </div>
    </div>
  );
}
