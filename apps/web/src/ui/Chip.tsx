import type { ButtonHTMLAttributes } from 'react';

export interface ChipProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-pressed'> {
  selected?: boolean;
}

/**
 * Filter chip (Figma component "Chip"): 36px visual height, ink fill when selected.
 * The hit area is extended to 44px with an invisible ::before so the row keeps its 36px rhythm.
 */
export function Chip({ selected = false, type = 'button', className = '', children, ...rest }: ChipProps) {
  return (
    <button
      type={type}
      aria-pressed={selected}
      className={`daab-focus-ring relative inline-flex h-[var(--size-chip)] items-center justify-center rounded-pill px-[var(--space-4)] font-body text-[length:var(--text-size-label)] font-medium whitespace-nowrap transition-colors motion-reduce:transition-none before:absolute before:inset-x-0 before:-inset-y-1 before:content-[''] ${
        selected
          ? 'bg-ink text-surface-raised'
          : 'border border-line bg-surface-raised text-ink hover:bg-[color-mix(in_srgb,var(--ink)_5%,var(--surface-raised))]'
      } ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
