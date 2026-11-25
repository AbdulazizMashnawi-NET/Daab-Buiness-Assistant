import { useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { IconCheck } from './icons';

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> {
  /** Visible label. When omitted, pass aria-label so the checkbox still has a name. */
  label?: ReactNode;
}

/**
 * Checkbox (Figma component "Checkbox"): 22px box, 7px radius; brand fill with a check when checked.
 * A native input sits on top of the box so keyboard, forms and screen readers work as usual;
 * the label row gives a 44px hit area.
 */
export function Checkbox({ label, id, className = '', ...rest }: CheckboxProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <label
      htmlFor={inputId}
      className={`inline-flex min-h-[var(--size-control)] cursor-pointer items-center gap-[var(--space-3)] font-body text-[length:var(--text-size-body)] text-ink ${className}`}
    >
      <span className="relative inline-flex size-[22px] shrink-0">
        <input
          id={inputId}
          type="checkbox"
          className="peer absolute inset-0 m-0 size-full cursor-pointer appearance-none rounded-[7px] border-[1.5px] border-ink-muted bg-surface-raised outline-none transition-colors checked:border-brand checked:bg-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] motion-reduce:transition-none"
          {...rest}
        />
        <IconCheck
          size={14}
          strokeWidth={1.75}
          className="pointer-events-none absolute inset-0 m-auto text-on-brand opacity-0 peer-checked:opacity-100"
        />
      </span>
      {label}
    </label>
  );
}
