import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type ButtonVariant = 'primary' | 'dark' | 'secondary';

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  // Figma: one Primary per screen — orange fill, black text.
  primary: 'bg-brand text-on-brand hover:bg-[color-mix(in_srgb,var(--brand)_88%,var(--ink))]',
  dark: 'bg-ink text-surface-raised hover:bg-[color-mix(in_srgb,var(--ink)_85%,var(--surface-raised))]',
  secondary:
    'bg-surface-raised text-ink border border-line hover:bg-[color-mix(in_srgb,var(--ink)_5%,var(--surface-raised))]',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  /** Optional icon placed before the label (at the start side in both directions). */
  icon?: ReactNode;
  fullWidth?: boolean;
}

/** Pill button, 44px tall (Figma component "Button"). */
export function Button({
  variant = 'primary',
  icon,
  fullWidth = false,
  type = 'button',
  className = '',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`daab-focus-ring inline-flex min-h-[var(--size-control)] items-center justify-center gap-[var(--space-2)] rounded-pill px-[var(--space-5)] font-body text-[length:var(--text-size-body)] font-medium leading-tight whitespace-nowrap transition-colors motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-50 ${VARIANT_CLASSES[variant]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Accessible name — required because the button shows only an icon. */
  label: string;
  children: ReactNode;
}

/** Round 44px icon button on a raised surface (e.g. the TopBar notifications bell). */
export function IconButton({ label, type = 'button', className = '', children, ...rest }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={`daab-focus-ring inline-flex size-[var(--size-control)] shrink-0 items-center justify-center rounded-pill bg-surface-raised text-ink transition-colors hover:bg-[color-mix(in_srgb,var(--ink)_5%,var(--surface-raised))] motion-reduce:transition-none ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
