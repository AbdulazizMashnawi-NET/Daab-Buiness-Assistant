import { CircleAlert } from 'lucide-react';
import { useId, type InputHTMLAttributes, type ReactNode } from 'react';

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  /** Icon shown inside the field at the start side. */
  icon?: ReactNode;
  /** Control shown inside the field at the end side, e.g. a show-password button. */
  trailing?: ReactNode;
  /** Render left-to-right content (emails, numbers, URLs) inside an RTL page. */
  ltrValue?: boolean;
}

/**
 * Labelled input (Figma component "Input"): 48px field, 12px radius, 1px line border;
 * on focus the border becomes 2px brand (drawn with an inset shadow so the text doesn't shift).
 */
export function TextField({ label, hint, error, icon, trailing, ltrValue = false, id, className = '', 'aria-describedby': describedBy, ...rest }: TextFieldProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;

  return (
    <div className={`flex flex-col gap-[var(--space-2)] ${className}`}>
      <label htmlFor={inputId} className="font-body text-[length:var(--text-size-label)] font-medium text-ink">
        {label}
      </label>
      <div
        className={`flex h-[var(--size-field)] items-center gap-[var(--space-2)] rounded-field border bg-surface-raised px-[var(--space-4)] transition-shadow motion-reduce:transition-none ${
          // A field with an error stays red while it has focus, only heavier.
          error
            ? 'border-danger shadow-[inset_0_0_0_1px_var(--danger)] focus-within:shadow-[inset_0_0_0_2px_var(--danger)]'
            : 'border-line focus-within:border-brand focus-within:shadow-[inset_0_0_0_1px_var(--brand)]'
        }`}
      >
        {icon && <span className="text-ink-muted">{icon}</span>}
        <input
          id={inputId}
          dir={ltrValue ? 'ltr' : undefined}
          aria-describedby={[hintId, errorId, describedBy].filter(Boolean).join(' ') || undefined}
          aria-invalid={error ? true : undefined}
          className={`h-full min-w-0 flex-1 bg-transparent font-body text-[length:var(--text-size-body)] text-ink outline-none placeholder:text-ink-muted ${
            ltrValue ? 'rtl:text-right' : ''
          }`}
          {...rest}
        />
        {trailing}
      </div>
      {hint && !error && (
        <p id={hintId} className="font-body text-[length:var(--text-size-caption)] text-ink-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="flex items-start gap-[6px] font-body text-[length:var(--text-size-caption)] text-danger">
          <CircleAlert size={16} strokeWidth={1.6} aria-hidden="true" className="mt-[2px] shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
