import { useLanguage } from '../context/LanguageContext';

/** Text button that switches between Arabic and English; its label is the other language, in that language. */
export function LanguageToggle({ className = '' }: { className?: string }) {
  const { t, lang, toggleLang } = useLanguage();
  return (
    <button
      type="button"
      onClick={toggleLang}
      aria-label={t.ui.switchLanguageAria}
      lang={lang === 'ar' ? 'en' : 'ar'}
      className={`daab-focus-ring inline-flex min-h-[var(--size-control)] items-center rounded-pill px-[var(--space-3)] font-body text-[14px] font-medium text-ink hover:bg-[color-mix(in_srgb,var(--ink)_6%,transparent)] ${className}`}
    >
      {t.ui.otherLanguage}
    </button>
  );
}
