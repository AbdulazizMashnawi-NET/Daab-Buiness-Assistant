import { useId, type ButtonHTMLAttributes, type ReactNode } from 'react';

export interface SwitchProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange' | 'role' | 'aria-checked'> {
  checked: boolean;
  onChange?: (next: boolean) => void;
  /** Visible label placed after the switch; the whole row is clickable. */
  label?: ReactNode;
  /** Render a static (non-interactive) switch, e.g. inside a marketing illustration. */
  presentational?: boolean;
}

/**
 * On/off switch (Figma "Toggle on" / "Toggle off", 44×26): brand track when on, line track when off,
 * knob slides to the end side. Logical properties keep it mirrored correctly in RTL.
 */
export function Switch({ checked, onChange, label, presentational = false, className = '', disabled, ...rest }: SwitchProps) {
  const labelId = useId();
  const track = (
    <span
      aria-hidden={presentational || undefined}
      className={`relative inline-flex h-[26px] w-[44px] shrink-0 items-center rounded-pill transition-colors motion-reduce:transition-none ${
        checked ? 'bg-brand' : 'bg-line'
      }`}
    >
      <span
        className={`absolute top-[3px] size-5 rounded-pill bg-on-dark shadow-sm transition-[inset-inline-start] motion-reduce:transition-none ${
          checked ? 'start-[21px]' : 'start-[3px]'
        }`}
      />
    </span>
  );

  if (presentational) {
    return (
      <span className={`inline-flex items-center gap-[var(--space-3)] ${className}`}>
        {track}
        {label}
      </span>
    );
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={label ? labelId : undefined}
      disabled={disabled}
      onClick={() => onChange?.(!checked)}
      className={`daab-focus-ring inline-flex min-h-[var(--size-control)] items-center gap-[var(--space-3)] rounded-field text-start disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
      {...rest}
    >
      {track}
      {label && (
        <span id={labelId} className="flex-1 font-body text-[length:var(--text-size-body)] font-medium text-ink">
          {label}
        </span>
      )}
    </button>
  );
}
