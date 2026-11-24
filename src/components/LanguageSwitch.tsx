import { useLanguage } from '../context/LanguageContext';

export function LanguageSwitch() {
  const { lang, setLang, t } = useLanguage();

  return (
    <div
      role="group"
      aria-label={t.language.toggleAria}
      className="relative inline-grid grid-cols-2 gap-2 p-1 rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)]"
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute top-1 bottom-1 start-1 w-[calc((100%-1rem)/2)] rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] transition-transform duration-[180ms] ease-[var(--ease-out)] motion-reduce:transition-none ${
          lang === 'en'
            ? 'translate-x-[calc(100%+0.5rem)] rtl:translate-x-[calc(-100%-0.5rem)]'
            : 'translate-x-0'
        }`}
      />
      <button
        type="button"
        onClick={() => setLang('ar')}
        aria-pressed={lang === 'ar'}
        aria-label={t.language.switchToArabic}
        className={`daab-focus-ring relative z-10 px-3 py-1.5 text-xs font-semibold rounded-lg min-h-[44px] min-w-[44px] whitespace-nowrap transition-colors duration-[var(--dur-fast)] motion-reduce:transition-none ${
          lang === 'ar'
            ? 'text-[var(--text-primary)]'
            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
        }`}
      >
        {t.language.arCode}
      </button>
      <button
        type="button"
        onClick={() => setLang('en')}
        aria-pressed={lang === 'en'}
        aria-label={t.language.switchToEnglish}
        className={`daab-focus-ring relative z-10 px-3 py-1.5 text-xs font-semibold rounded-lg min-h-[44px] min-w-[44px] whitespace-nowrap transition-colors duration-[var(--dur-fast)] motion-reduce:transition-none ${
          lang === 'en'
            ? 'text-[var(--text-primary)]'
            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
        }`}
      >
        {t.language.enCode}
      </button>
    </div>
  );
}
