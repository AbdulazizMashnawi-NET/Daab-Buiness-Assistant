// Public landing page — Figma «00 — صفحة التعريف» (AR) / «EN · 00 — Landing page», light and dark.
// Layout is authored right-to-left: DOM order follows the reading order, so English mirrors automatically.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PrivacyPolicyModal } from '../components/PrivacyPolicyModal';
import { TermsModal } from '../components/TermsModal';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useScrollReveal } from '../hooks/useScrollReveal';
import { BrandMark, Button, IconCheck, IconDauob, LanguageToggle, Switch, ThemeToggle } from '../ui';
import { FEEDBACK_FORM } from '../utils/typeforms';

export interface LandingPageProps {
  onSignIn: () => void;
  onStart: () => void;
}

/** Shared section heading: small brand kicker, Alexandria title, optional subtitle. */
function SectionHeading({ id, kicker, title, subtitle, center = false }: { id: string; kicker: string; title: string; subtitle?: string; center?: boolean }) {
  return (
    <div data-reveal className={`flex flex-col gap-[var(--space-3)] ${center ? 'items-center text-center' : ''}`}>
      <p className="font-body text-[15px] font-medium text-brand-text">{kicker}</p>
      <h2 id={id} className="font-display text-[32px] font-bold leading-tight text-ink lg:text-[44px]">
        {title}
      </h2>
      {subtitle && <p className="font-body text-[16px] leading-relaxed text-ink-muted lg:text-[18px]">{subtitle}</p>}
    </div>
  );
}

/** Scales a fixed-size illustration down to fit its container width (never up). */
function useFitScale(designWidth: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([entry]) => setScale(Math.min(1, entry.contentRect.width / designWidth)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [designWidth]);
  return { ref, scale };
}

function ProductShot() {
  const { t, lang } = useLanguage();
  const { resolvedTheme } = useTheme();
  const { ref, scale } = useFitScale(640);

  return (
    <div ref={ref} className="relative aspect-[640/520] w-full max-w-[640px] shrink-0">
      <div
        className="absolute top-0 start-0 h-[520px] w-[640px] overflow-hidden rtl:origin-top-right ltr:origin-top-left"
        style={{ transform: `scale(${scale})` }}
      >
        {/* Diagonal brand band behind the screenshot */}
        <div aria-hidden="true" className="absolute top-[120px] end-[-396px] flex size-[742px] items-center justify-center">
          <div className="h-[900px] w-[150px] bg-brand rtl:rotate-45 ltr:-rotate-45" />
        </div>
        <img
          src={`/landing/dashboard-${lang}-${resolvedTheme}.webp`}
          alt={t.landing.hero.dashboardAlt}
          width={640}
          height={520}
          className="absolute inset-0 size-full"
          loading="eager"
        />
        <p className="absolute top-[450px] start-[16px] flex items-center gap-[10px] rounded-[18px] bg-brand px-[var(--space-4)] py-[var(--space-3)] font-body text-[14px] font-medium text-on-brand">
          <IconDauob />
          {t.landing.hero.floatingSuggestion}
        </p>
      </div>
    </div>
  );
}

function FeatureCard({ tone, className = '', children }: { tone: 'raised' | 'brand' | 'dark'; className?: string; children: ReactNode }) {
  const bg = tone === 'brand' ? 'bg-brand' : tone === 'dark' ? 'bg-sidebar' : 'bg-surface-raised';
  return <div data-reveal className={`flex min-w-0 flex-col gap-[14px] rounded-[32px] p-[var(--space-8)] lg:p-[36px] transition-colors duration-[var(--dur-base)] motion-reduce:transition-none ${bg} ${className}`}>{children}</div>;
}

function FeatureText({ title, body, tone = 'raised' }: { title: string; body: string; tone?: 'raised' | 'brand' | 'dark' }) {
  const titleColor = tone === 'brand' ? 'text-on-brand' : tone === 'dark' ? 'text-on-dark' : 'text-ink';
  const bodyColor = tone === 'brand' ? 'text-on-brand' : tone === 'dark' ? 'text-on-dark-muted' : 'text-ink-muted';
  return (
    <>
      <h3 className={`font-display text-[22px] font-bold leading-snug lg:text-[26px] ${titleColor}`}>{title}</h3>
      <p className={`font-body text-[16px] leading-[1.7] ${bodyColor}`}>{body}</p>
    </>
  );
}

const TASK_BARS = [
  { h: 90, accent: false },
  { h: 72, accent: false },
  { h: 110, accent: true },
  { h: 64, accent: false },
  { h: 80, accent: false },
  { h: 50, accent: false },
];

export function LandingPage({ onSignIn, onStart }: LandingPageProps) {
  const { t, lang } = useLanguage();
  const L = t.landing;
  const revealRef = useScrollReveal<HTMLDivElement>(lang);
  const [termsOpen, setTermsOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  useDocumentTitle(L.pageTitle);

  const navLinks = [
    { href: '#features', label: L.nav.features },
    { href: '#how-it-works', label: L.nav.howItWorks },
    { href: '#control', label: L.nav.control },
  ];

  return (
    <div ref={revealRef} className="min-h-dvh bg-surface text-ink transition-colors duration-[var(--dur-base)] motion-reduce:transition-none">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-[64px] pb-[env(safe-area-inset-bottom)] lg:gap-[96px]">
        {/* Top: nav + hero */}
        <div className="flex flex-col gap-[var(--space-6)] px-[var(--space-4)] pt-[20px] min-[600px]:px-[var(--space-6)]">
          <header className="flex items-center justify-between gap-[var(--space-4)] lg:px-[56px]">
            <div className="flex items-center gap-[40px]">
              <a href="#top" className="daab-focus-ring rounded-field" aria-label={t.brandName}>
                <BrandMark width={64} decorative className="text-ink dark:text-logo-cream" />
              </a>
              <nav aria-label={L.nav.ariaLabel} className="hidden items-center gap-[40px] lg:flex">
                {navLinks.map((link) => (
                  <a
                    key={link.href}
                    href={link.href}
                    className="daab-focus-ring rounded-field font-body text-[15px] font-medium text-ink hover:text-brand-text"
                  >
                    {link.label}
                  </a>
                ))}
              </nav>
            </div>
            <div className="flex items-center gap-[var(--space-1)] min-[600px]:gap-[var(--space-2)]">
              <ThemeToggle className="max-[599px]:hidden" />
              <LanguageToggle className="max-[599px]:hidden" />
              <Button variant="primary" onClick={onStart}>
                {L.nav.startFree}
              </Button>
              <button
                type="button"
                onClick={onSignIn}
                className="daab-focus-ring inline-flex min-h-[var(--size-control)] items-center rounded-pill px-[var(--space-4)] font-body text-[15px] font-medium text-ink hover:bg-[color-mix(in_srgb,var(--ink)_6%,transparent)] min-[600px]:px-[var(--space-5)]"
              >
                {L.nav.signIn}
              </button>
            </div>
          </header>

          <section
            id="top"
            aria-labelledby="landing-hero-title"
            className="flex flex-col items-center gap-[48px] overflow-hidden rounded-[32px] bg-sidebar px-[var(--space-6)] py-[48px] lg:flex-row lg:rounded-[40px] lg:ps-[64px] lg:pe-[56px] lg:py-[72px]"
          >
            <div className="flex min-w-0 flex-1 flex-col gap-[var(--space-6)]">
              <p className="inline-flex items-center gap-[var(--space-2)] self-start rounded-pill bg-[color-mix(in_srgb,var(--on-dark)_10%,transparent)] px-[14px] py-[6px] font-body text-[14px] font-medium text-on-dark">
                <span aria-hidden="true" className="size-2 rounded-pill bg-brand" />
                {L.hero.kicker}
              </p>
              <h1 id="landing-hero-title" className="font-display text-[40px] font-bold leading-[1.25] rtl:leading-[1.5] min-[600px]:text-[52px] xl:text-[64px]">
                <span className="block text-on-dark">{L.hero.titleLine1}</span>
                <span className="block text-brand">{L.hero.titleLine2}</span>
              </h1>
              <p className="font-body text-[17px] leading-[1.7] text-on-dark-muted lg:text-[19px]">{L.hero.body}</p>
              <div className="flex flex-wrap gap-[var(--space-3)]">
                <Button variant="primary" onClick={onStart} className="min-h-[52px] px-[26px]">
                  {L.hero.primaryCta}
                </Button>
                <a
                  href="#how-it-works"
                  className="daab-focus-ring inline-flex min-h-[52px] items-center justify-center rounded-pill border border-on-dark-muted px-[26px] font-body text-[15px] font-medium text-on-dark hover:bg-[color-mix(in_srgb,var(--on-dark)_8%,transparent)]"
                >
                  {L.hero.secondaryCta}
                </a>
              </div>
              <p className="font-body text-[14px] text-on-dark-muted">{L.hero.reassurance}</p>
            </div>
            <ProductShot />
          </section>
        </div>

        {/* Features */}
        <section id="features" aria-labelledby="landing-features-title" className="flex scroll-mt-6 flex-col gap-[40px] px-[var(--space-4)] pt-[var(--space-6)] min-[600px]:px-[var(--space-8)] xl:px-[80px]">
          <SectionHeading id="landing-features-title" kicker={L.features.kicker} title={L.features.title} subtitle={L.features.subtitle} />

          <div className="flex flex-col gap-[20px] lg:flex-row">
            <FeatureCard tone="brand" className="lg:w-[520px] lg:shrink-0">
              <IconDauob size={36} className="text-on-brand" />
              <FeatureText tone="brand" title={L.features.dauob.title} body={L.features.dauob.body} />
              <div className="flex gap-[var(--space-2)]" aria-hidden="true">
                <span className="inline-flex h-[var(--size-control)] items-center rounded-pill bg-sidebar px-[var(--space-5)] font-body text-[15px] font-medium text-on-dark">
                  {L.features.dauob.approve}
                </span>
                <span className="inline-flex h-[var(--size-control)] items-center rounded-pill border border-on-brand px-[var(--space-5)] font-body text-[15px] font-medium text-on-brand">
                  {L.features.dauob.edit}
                </span>
              </div>
            </FeatureCard>

            <FeatureCard tone="raised" className="lg:flex-1">
              <div className="flex flex-col gap-[var(--space-2)] rounded-[18px] border border-brand bg-tint p-[18px]">
                <span className="self-start rounded-pill bg-brand px-[10px] py-[3px] font-body text-[12px] font-medium text-on-brand">
                  {L.features.contracts.tag}
                </span>
                <p className="font-body text-[15px] font-medium text-on-tint">{L.features.contracts.clause}</p>
              </div>
              <div className="h-[var(--space-2)]" aria-hidden="true" />
              <FeatureText title={L.features.contracts.title} body={L.features.contracts.body} />
            </FeatureCard>
          </div>

          <div className="grid grid-cols-1 gap-[20px] lg:grid-cols-3">
            <FeatureCard tone="raised">
              <div aria-hidden="true" className="flex flex-col gap-[var(--space-2)]">
                {[8, 5].map((filled, row) => (
                  <div key={row} className="flex gap-[var(--space-2)]">
                    {Array.from({ length: 8 }, (_, i) => (
                      <span key={i} className={`size-5 rounded-pill ${i < filled ? 'bg-brand' : 'bg-line'}`} />
                    ))}
                  </div>
                ))}
              </div>
              <FeatureText title={L.features.invoices.title} body={L.features.invoices.body} />
            </FeatureCard>

            <FeatureCard tone="dark">
              <div aria-hidden="true" className="flex h-[110px] items-end gap-[10px]">
                {TASK_BARS.map((bar, i) => (
                  <span
                    key={i}
                    style={{ height: bar.h }}
                    className={`w-[26px] rounded-[13px] ${bar.accent ? 'bg-brand' : 'bg-on-dark-muted opacity-35'}`}
                  />
                ))}
              </div>
              <FeatureText tone="dark" title={L.features.tasks.title} body={L.features.tasks.body} />
            </FeatureCard>

            <FeatureCard tone="raised">
              <p aria-hidden="true" className="whitespace-pre font-display text-[56px] font-bold leading-none text-brand" dir="auto">
                {L.features.arabic.glyphs}
              </p>
              <FeatureText title={L.features.arabic.title} body={L.features.arabic.body} />
            </FeatureCard>
          </div>
        </section>

        {/* How it works */}
        <section id="how-it-works" aria-labelledby="landing-how-title" className="flex scroll-mt-6 flex-col gap-[40px] px-[var(--space-4)] min-[600px]:px-[var(--space-8)] xl:px-[80px]">
          <SectionHeading id="landing-how-title" kicker={L.how.kicker} title={L.how.title} center />
          <ol className="grid grid-cols-1 gap-[20px] lg:grid-cols-3">
            {L.how.steps.map((step, i) => (
              <li key={step.title} data-reveal className="flex flex-col gap-[14px] rounded-[28px] bg-surface-raised p-[var(--space-8)] transition-colors duration-[var(--dur-base)] motion-reduce:transition-none">
                <span
                  aria-hidden="true"
                  className={`flex size-[52px] items-center justify-center rounded-[16px] font-display text-[22px] font-bold ${
                    i === 0 ? 'bg-brand text-on-brand' : 'bg-tint text-on-tint'
                  }`}
                >
                  {i + 1}
                </span>
                <h3 className="font-display text-[20px] font-semibold text-ink">{step.title}</h3>
                <p className="font-body text-[15px] leading-[1.7] text-ink-muted">{step.body}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* You're in control */}
        <section id="control" aria-labelledby="landing-control-title" className="scroll-mt-6 px-[var(--space-4)] min-[600px]:px-[var(--space-8)] xl:px-[80px]">
          <div className="flex flex-col gap-[40px] lg:flex-row lg:items-center lg:gap-[64px]">
            <div data-reveal className="flex min-w-0 flex-1 flex-col gap-[20px]">
              <p className="font-body text-[15px] font-medium text-brand-text">{L.control.kicker}</p>
              <h2 id="landing-control-title" className="font-display text-[30px] font-bold leading-tight text-ink lg:text-[40px]">
                {L.control.title}
              </h2>
              <ul className="flex flex-col gap-[20px]">
                {L.control.points.map((point) => (
                  <li key={point} className="flex items-center gap-[var(--space-3)] font-body text-[17px] text-ink">
                    <span aria-hidden="true" className="flex size-[26px] shrink-0 items-center justify-center rounded-pill bg-tint text-on-tint">
                      <IconCheck size={14} strokeWidth={1.75} />
                    </span>
                    {point}
                  </li>
                ))}
              </ul>
            </div>

            <div data-reveal aria-hidden="true" className="flex w-full flex-col rounded-[28px] bg-surface-raised px-[28px] py-[20px] transition-colors duration-[var(--dur-base)] motion-reduce:transition-none lg:w-[520px] lg:shrink-0">
              <p className="flex items-center gap-[10px] pt-[var(--space-2)] pb-[var(--space-3)] font-display text-[18px] font-semibold text-ink">
                <IconDauob className="text-brand-text" />
                {L.control.limitsTitle}
              </p>
              {L.control.limits.map((limit) => (
                <div key={limit.label} className="flex items-center gap-[var(--space-3)] border-t border-line py-[14px]">
                  <p className="flex-1 font-body text-[15px] font-medium text-ink">{limit.label}</p>
                  <Switch presentational checked={limit.on} />
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* CTA */}
        <section aria-labelledby="landing-cta-title" className="px-[var(--space-4)] min-[600px]:px-[var(--space-8)] xl:px-[80px]">
          <div data-reveal className="flex flex-col items-start gap-[var(--space-8)] rounded-[32px] bg-brand px-[var(--space-8)] py-[48px] lg:flex-row lg:items-center lg:justify-between lg:rounded-[40px] lg:px-[64px] lg:py-[56px]">
            <div className="flex flex-col gap-[10px] text-on-brand">
              <h2 id="landing-cta-title" className="font-display text-[32px] font-bold leading-tight lg:text-[44px]">
                {L.cta.title}
              </h2>
              <p className="font-body text-[18px]">{L.cta.body}</p>
            </div>
            <button
              type="button"
              onClick={onStart}
              className="daab-focus-ring inline-flex min-h-[56px] shrink-0 items-center rounded-pill bg-sidebar px-[32px] font-body text-[15px] font-medium text-on-dark hover:bg-[color-mix(in_srgb,var(--sidebar)_85%,var(--on-dark))]"
            >
              {L.cta.button}
            </button>
          </div>
        </section>

        {/* Footer */}
        <footer className="flex flex-col items-start gap-[var(--space-6)] border-t border-line px-[var(--space-4)] pt-[40px] pb-[48px] min-[600px]:px-[var(--space-8)] lg:flex-row lg:items-center lg:justify-between xl:px-[80px]">
          <div className="flex items-center gap-[14px]">
            <BrandMark width={48} decorative className="text-ink dark:text-logo-cream" />
            <p className="font-body text-[14px] font-medium text-ink-muted">{L.footer.tagline}</p>
          </div>
          <nav aria-label={L.nav.ariaLabel} className="flex flex-wrap gap-x-[28px]">
            <button type="button" onClick={() => setTermsOpen(true)} className="daab-focus-ring min-h-[var(--size-control)] rounded-field font-body text-[14px] font-medium text-ink hover:text-brand-text">
              {L.footer.terms}
            </button>
            <button type="button" onClick={() => setPrivacyOpen(true)} className="daab-focus-ring min-h-[var(--size-control)] rounded-field font-body text-[14px] font-medium text-ink hover:text-brand-text">
              {L.footer.privacy}
            </button>
            <a
              href={FEEDBACK_FORM}
              target="_blank"
              rel="noopener noreferrer"
              className="daab-focus-ring inline-flex min-h-[var(--size-control)] items-center rounded-field font-body text-[14px] font-medium text-ink hover:text-brand-text"
            >
              {L.footer.feedback}
            </a>
          </nav>
          <div className="flex flex-wrap items-center gap-[var(--space-3)]">
            <ThemeToggle className="min-[600px]:hidden" />
            <LanguageToggle className="min-[600px]:hidden" />
            <p className="font-body text-[14px] text-ink-muted">{L.footer.copyright(new Date().getFullYear())}</p>
          </div>
        </footer>
      </div>

      <TermsModal open={termsOpen} onClose={() => setTermsOpen(false)} />
      <PrivacyPolicyModal open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
    </div>
  );
}
