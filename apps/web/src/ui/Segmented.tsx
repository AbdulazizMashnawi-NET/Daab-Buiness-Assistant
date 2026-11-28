import type { ReactNode } from 'react';

export interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: { value: T; label: string; lang?: string; icon?: ReactNode }[];
  onChange: (next: T) => void;
  /** Stretch across the container, options sharing the width equally. */
  fullWidth?: boolean;
}

/** Figma «Segmented»: chips on a surface pill; the selected one is filled with ink. */
export function Segmented<T extends string>({ label, value, options, onChange, fullWidth = false }: SegmentedProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={`${fullWidth ? 'flex w-full' : 'inline-flex shrink-0'} gap-[var(--space-1)] rounded-pill bg-surface p-[var(--space-1)]`}
    >
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={selected}
            lang={o.lang}
            onClick={() => onChange(o.value)}
            className={`daab-focus-ring relative inline-flex h-[var(--size-chip)] items-center justify-center gap-[var(--space-2)] rounded-pill px-[var(--space-4)] font-body text-[14px] font-medium whitespace-nowrap transition-colors motion-reduce:transition-none before:absolute before:inset-x-0 before:-inset-y-1 before:content-[''] ${
              fullWidth ? 'flex-1' : ''
            } ${selected ? 'bg-ink text-surface-raised' : 'text-ink hover:bg-surface-raised'}`}
          >
            {o.icon}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
