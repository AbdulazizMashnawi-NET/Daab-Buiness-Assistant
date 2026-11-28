import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { IconMoon, IconSun } from './icons';

const HALF = 'relative z-10 grid place-items-center transition-colors motion-reduce:transition-none';

/**
 * Sun / moon switch from the brand guide: a pill whose orange knob slides to the active side.
 * Deliberately left-to-right in both languages, so the sun always sits on the left.
 */
export function ThemeToggle({ className = '' }: { className?: string }) {
  const { t } = useLanguage();
  const { resolvedTheme, toggleTheme } = useTheme();
  const dark = resolvedTheme === 'dark';

  return (
    <button
      type="button"
      role="switch"
      dir="ltr"
      aria-checked={dark}
      aria-label={t.ui.darkModeAria}
      onClick={toggleTheme}
      className={`daab-focus-ring relative inline-grid h-[44px] w-[88px] shrink-0 grid-cols-2 items-center rounded-pill border border-line bg-surface-raised ${className}`}
    >
      <span
        aria-hidden="true"
        className={`absolute left-[2px] top-[3px] h-[36px] w-[40px] rounded-pill bg-brand transition-transform duration-[var(--dur-base)] ease-[var(--ease-out)] motion-reduce:transition-none ${
          dark ? 'translate-x-[42px]' : ''
        }`}
      />
      <span className={`${HALF} ${dark ? 'text-ink-muted' : 'text-on-brand'}`}>
        <IconSun size={18} />
      </span>
      <span className={`${HALF} ${dark ? 'text-on-brand' : 'text-ink-muted'}`}>
        <IconMoon size={18} />
      </span>
    </button>
  );
}
