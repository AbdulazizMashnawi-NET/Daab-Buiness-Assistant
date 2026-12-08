// The privacy policy and the terms as their own pages, at /privacy and /terms, readable without signing
// in: the addresses given to Meta and Google. Same text as the dialogs; the landing page's header.
import { useEffect } from 'react';
import { PrivacyPolicyBody } from '../components/PrivacyPolicyModal';
import { TermsBody } from '../components/TermsModal';
import { useLanguage } from '../context/LanguageContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { BrandMark, LanguageToggle, ThemeToggle } from '../ui';
import { FEEDBACK_FORM } from '../utils/typeforms';

export type LegalDoc = 'privacy' | 'terms';

/** Which page a path asks for: /privacy and /terms, with or without a trailing slash. */
export function legalDocAt(pathname: string): LegalDoc | null {
  const path = pathname.toLowerCase().replace(/\/+$/, '');
  return path === '/privacy' ? 'privacy' : path === '/terms' ? 'terms' : null;
}

const link = 'daab-focus-ring inline-flex min-h-[var(--size-control)] items-center rounded-field font-body text-[14px] font-medium text-ink hover:text-brand-text';

export function LegalPage({ doc }: { doc: LegalDoc }) {
  const { t } = useLanguage();
  const title = doc === 'privacy' ? t.privacyModal.policyTitle : t.termsModal.title;
  const eyebrow = doc === 'privacy' ? t.privacyModal.eyebrow : t.termsModal.eyebrow;
  useDocumentTitle(title);
  // The text renders after the browser looked for #choices: go to the section once it is there.
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (id) document.getElementById(id)?.scrollIntoView();
  }, []);

  return (
    <div className="min-h-dvh bg-surface text-ink">
      <header className="mx-auto flex max-w-[1440px] items-center justify-between gap-[var(--space-4)] px-[var(--space-4)] pt-[20px] min-[600px]:px-[var(--space-6)] lg:px-[80px]">
        <a href="/" className="daab-focus-ring rounded-field" aria-label={t.brandName}>
          <BrandMark width={64} decorative className="text-ink dark:text-logo-cream" />
        </a>
        <div className="flex items-center gap-[var(--space-1)] min-[600px]:gap-[var(--space-2)]">
          <ThemeToggle />
          <LanguageToggle />
        </div>
      </header>

      <main className="mx-auto flex max-w-[960px] flex-col gap-[var(--space-4)] px-[var(--space-4)] py-[40px] min-[600px]:px-[var(--space-6)]">
        <p className="font-body text-[13px] font-medium text-brand-text">{eyebrow}</p>
        <h1 className="font-display text-[32px] font-bold leading-[1.3] text-ink min-[600px]:text-[40px]">{title}</h1>
        <div className="rounded-card bg-surface-raised p-[var(--space-6)] min-[600px]:p-[var(--space-8)]">
          {doc === 'privacy' ? <PrivacyPolicyBody /> : <TermsBody />}
        </div>
      </main>

      <footer className="mx-auto flex max-w-[960px] flex-wrap items-center justify-between gap-[var(--space-4)] border-t border-line px-[var(--space-4)] py-[var(--space-6)] min-[600px]:px-[var(--space-6)]">
        <nav aria-label={t.landing.nav.ariaLabel} className="flex flex-wrap gap-x-[28px]">
          <a href="/terms" className={link} aria-current={doc === 'terms' ? 'page' : undefined}>{t.landing.footer.terms}</a>
          <a href="/privacy" className={link} aria-current={doc === 'privacy' ? 'page' : undefined}>{t.landing.footer.privacy}</a>
          <a href={FEEDBACK_FORM} target="_blank" rel="noopener noreferrer" className={link}>{t.landing.footer.feedback}</a>
        </nav>
        <p className="font-body text-[14px] text-ink-muted">{t.landing.footer.copyright(new Date().getFullYear())}</p>
      </footer>
    </div>
  );
}
