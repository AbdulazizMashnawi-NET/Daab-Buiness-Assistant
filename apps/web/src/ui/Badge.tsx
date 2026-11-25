import type { ReactNode } from 'react';
import { useLanguage } from '../context/LanguageContext';

export type BadgeStatus = 'overdue' | 'due' | 'paid';

const STATUS_CLASSES: Record<BadgeStatus, string> = {
  overdue: 'bg-danger-bg text-danger',
  due: 'bg-tint text-on-tint',
  paid: 'bg-success-bg text-success',
};

export interface BadgeProps {
  status: BadgeStatus;
  /** Overrides the default status label, e.g. «متأخرة 12 يوم». */
  children?: ReactNode;
  className?: string;
}

/** Status pill (Figma component "Badge": Overdue / Due / Paid). Colour is always paired with a text label. */
export function Badge({ status, children, className = '' }: BadgeProps) {
  const { t } = useLanguage();
  return (
    <span
      className={`inline-flex items-center rounded-pill px-[var(--space-3)] py-[var(--space-1)] font-body text-[length:var(--text-size-caption)] font-medium leading-normal whitespace-nowrap ${STATUS_CLASSES[status]} ${className}`}
    >
      {children ?? t.ui.status[status]}
    </span>
  );
}
