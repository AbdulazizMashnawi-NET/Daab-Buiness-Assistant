import type { ReactNode } from 'react';

export interface MetricCardProps {
  label: ReactNode;
  value: ReactNode;
  note?: ReactNode;
  /** `dark` is the sidebar-coloured hero card (e.g. the Overdue total on Invoices). */
  tone?: 'default' | 'dark';
  /** Note colour: brand-text for a call to attention, muted for plain context. */
  noteTone?: 'brand' | 'muted';
  /** Optional content under the note, e.g. a progress bar. */
  children?: ReactNode;
  className?: string;
}

/** Metric card (Figma component "MetricCard"): small label, oversized Alexandria number, one-line note. */
export function MetricCard({
  label,
  value,
  note,
  tone = 'default',
  noteTone = 'brand',
  children,
  className = '',
}: MetricCardProps) {
  const dark = tone === 'dark';
  const noteColor = dark ? 'text-on-dark' : noteTone === 'brand' ? 'text-brand-text' : 'text-ink-muted';
  return (
    <div
      data-rise
      className={`@container flex min-h-[160px] min-w-0 flex-col gap-[var(--space-2)] rounded-card p-[var(--space-6)] ${
        dark ? 'bg-sidebar' : 'bg-surface-raised'
      } ${className}`}
    >
      <p className={`font-body text-[length:var(--text-size-label)] ${dark ? 'text-on-dark-muted' : 'text-ink-muted'}`}>{label}</p>
      <p
        // Figma size (34px) on roomy cards; scales down with the card so amounts never wrap.
        className={`whitespace-nowrap font-display text-[min(var(--text-size-metric),15cqi)] font-bold leading-tight tabular-nums ${
          dark ? 'text-brand' : 'text-ink'
        }`}
      >
        {value}
      </p>
      {note && <p className={`font-body text-[length:var(--text-size-caption)] ${noteColor}`}>{note}</p>}
      {children}
    </div>
  );
}
