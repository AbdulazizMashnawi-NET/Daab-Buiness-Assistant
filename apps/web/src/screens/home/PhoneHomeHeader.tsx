// Phone Home header (Figma «09 — الرئيسية (جوال)» and «M17»): the greeting and name at the start,
// then quick add, notifications and the account avatar.
import { useMemo, type ReactNode } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { IconBell, IconButton } from '../../ui';
import { periodOfDay } from './homeModel';

export interface PhoneHomeHeaderProps {
  firstName?: string;
  initial: string;
  hasUnread: boolean;
  onOpenNotifications: () => void;
  onOpenAccount: () => void;
  /** The quick-add button, shown before the bell. */
  quickAdd: ReactNode;
}

export function PhoneHomeHeader({ firstName, initial, hasUnread, onOpenNotifications, onOpenAccount, quickAdd }: PhoneHomeHeaderProps) {
  const { t } = useLanguage();
  const period = useMemo(() => periodOfDay(new Date()), []);
  const greeting = t.dashboard.greeting(period);

  return (
    <header className="flex items-center justify-between gap-[var(--space-3)] min-[600px]:hidden">
      <div className="min-w-0">
        {firstName && <p className="font-body text-[14px] text-ink-muted">{greeting}</p>}
        <h1 className="break-words font-display text-[24px] font-bold leading-[1.5] text-ink">{firstName ?? greeting}</h1>
      </div>
      <div className="flex shrink-0 items-center gap-[10px]">
        {quickAdd}
        <IconButton label={t.ui.topBar.notifications} onClick={onOpenNotifications} className="relative">
          <IconBell />
          {hasUnread && <span aria-hidden="true" className="absolute top-2.5 end-2.5 size-2 rounded-pill bg-brand ring-2 ring-surface-raised" />}
        </IconButton>
        <button
          type="button"
          onClick={onOpenAccount}
          aria-label={t.ui.nav.settings}
          className="daab-focus-ring flex size-[var(--size-control)] shrink-0 items-center justify-center rounded-pill bg-brand font-display text-base font-bold text-on-brand"
        >
          <span aria-hidden="true">{initial}</span>
        </button>
      </div>
    </header>
  );
}
