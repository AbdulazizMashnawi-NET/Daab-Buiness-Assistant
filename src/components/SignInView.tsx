import { useState } from 'react';
import { Check, Loader2, Moon, Sun, UserCheck } from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { BrandLogo } from './BrandLogo';
import { LanguageSwitch } from './LanguageSwitch';
import { PrivacyAndAccountModal } from './PrivacyAndAccountModal';
import { TermsModal } from './TermsModal';

export function SignInView() {
  const {
    signInWithGoogle,
    enterGuestMode,
    signingIn,
    authError,
    clearAuthError,
  } = useFirebase();
  const { lang, t } = useLanguage();
  const { resolvedTheme, toggleTheme } = useTheme();
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);

  const themeSwitchLabel =
    resolvedTheme === 'dark' ? t.theme.switchToLight : t.theme.switchToDark;

  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col justify-between px-4 sm:px-8 py-3 min-[600px]:py-6 pt-[max(0.75rem,env(safe-area-inset-top))] min-[600px]:pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] min-[600px]:pb-[max(1.5rem,env(safe-area-inset-bottom))] ps-[max(1rem,env(safe-area-inset-left))] pe-[max(1rem,env(safe-area-inset-right))] transition-colors motion-reduce:transition-none">
      <header className="w-full max-w-5xl mx-auto flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-[var(--text-muted)] whitespace-nowrap truncate min-w-0">
          {t.signIn.topTagline}
        </span>

        <div className="flex items-center gap-2 shrink-0">
          <LanguageSwitch />

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={themeSwitchLabel}
            title={themeSwitchLabel}
            className="daab-focus-ring min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] transition-colors motion-reduce:transition-none"
          >
            {resolvedTheme === 'dark' ? (
              <Sun className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
            ) : (
              <Moon className="w-4 h-4 text-[var(--text-primary)]" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      <main className="w-full max-w-5xl mx-auto my-auto py-2 min-[600px]:py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-[600px]:gap-10 lg:gap-14 items-center">
          <section className="lg:col-span-7 flex flex-col items-start">
            <BrandLogo size="xl" />

            <h1 className="mt-2.5 min-[600px]:mt-5 text-[1.25rem] min-[600px]:text-[3rem] font-bold tracking-tight text-[var(--text-primary)] leading-[1.25] min-[600px]:leading-[1.2] text-balance max-w-xl">
              {t.signIn.headline}
            </h1>

            <p className="hidden min-[600px]:block mt-5 text-[1rem] sm:text-[1.0625rem] text-[var(--text-muted)] leading-relaxed max-w-lg">
              {t.signIn.subtitle}
            </p>

            <ul className="hidden min-[600px]:block mt-8 space-y-3.5 text-[0.9375rem] text-[var(--text-secondary)]">
              {t.signIn.bullets.map((bullet, idx) => (
                <li key={idx} className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="w-5 h-5 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] flex items-center justify-center shrink-0"
                  >
                    <Check className="w-3 h-3 stroke-[3]" />
                  </span>
                  <span>{bullet}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="lg:col-span-5 flex flex-col items-center lg:items-end gap-4">
            <div className="w-full max-w-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-5 min-[600px]:p-9 transition-colors motion-reduce:transition-none">
              <h2 className="text-[1.125rem] min-[600px]:text-[1.25rem] font-bold text-[var(--text-primary)]">
                {t.signIn.cardTitle}
              </h2>
              <p className="mt-1 min-[600px]:mt-2 text-xs min-[600px]:text-sm text-[var(--text-muted)] leading-relaxed">
                {t.signIn.cardSubtitle}
              </p>

              {authError && (
                <div
                  role="alert"
                  className="mt-4 min-[600px]:mt-5 p-3 text-xs sm:text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900/60 rounded-xl flex items-center justify-between gap-3"
                >
                  <span>{authError}</span>
                  <button
                    type="button"
                    onClick={clearAuthError}
                    className="daab-focus-ring px-2.5 py-1.5 text-xs font-medium text-red-700 dark:text-red-300 underline shrink-0 min-h-[44px]"
                  >
                    {t.signIn.dismiss}
                  </button>
                </div>
              )}

              <div className="mt-4 min-[600px]:mt-7 space-y-2.5 min-[600px]:space-y-3">
                <button
                  type="button"
                  onClick={signInWithGoogle}
                  disabled={signingIn}
                  className="daab-focus-ring w-full inline-flex items-center justify-center gap-3 px-5 py-3 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:text-[#070D1B] dark:bg-white dark:hover:bg-slate-100 rounded-xl disabled:opacity-60 transition-colors motion-reduce:transition-none min-h-[48px] whitespace-nowrap"
                >
                  {signingIn ? (
                    <Loader2 className="w-4 h-4 animate-spin motion-reduce:animate-none shrink-0" aria-hidden="true" />
                  ) : (
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                      />
                    </svg>
                  )}
                  <span>{signingIn ? t.signIn.connectingGoogle : t.signIn.continueGoogle}</span>
                </button>

                <div className="pt-1 space-y-2">
                  <button
                    type="button"
                    onClick={enterGuestMode}
                    disabled={signingIn}
                    className="daab-focus-ring w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-medium text-[var(--text-primary)] bg-[var(--bg-surface-alt)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] rounded-xl disabled:opacity-60 transition-colors motion-reduce:transition-none min-h-[48px] whitespace-nowrap"
                  >
                    <UserCheck className="w-4 h-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
                    <span>{t.signIn.tryGuest}</span>
                  </button>
                  <p className="text-center text-xs text-[var(--text-muted)]">
                    {t.signIn.guestHelper}
                  </p>
                </div>
              </div>

              <p className="mt-4 min-[600px]:mt-6 text-center text-xs text-[var(--text-muted)] leading-relaxed [text-wrap:balance]">
                {t.signIn.consentPrefix}{' '}
                <button
                  type="button"
                  onClick={() => setTermsOpen(true)}
                  className="daab-focus-ring text-[var(--accent-text)] underline underline-offset-4 hover:opacity-80 font-medium inline py-2.5 px-0.5 rounded"
                >
                  {t.signIn.termsOfUse}
                </button>{' '}
                <span className="whitespace-nowrap">
                  {lang === 'ar' ? t.signIn.consentAnd : `${t.signIn.consentAnd} `}
                  <button
                    type="button"
                    onClick={() => setPrivacyOpen(true)}
                    className="daab-focus-ring text-[var(--accent-text)] underline underline-offset-4 hover:opacity-80 font-medium inline py-2.5 px-0.5 rounded"
                  >
                    {t.signIn.privacyPolicy}
                  </button>
                  .
                </span>
              </p>
            </div>

            <ul className="min-[600px]:hidden w-full max-w-md space-y-2.5 pt-1 text-[0.875rem] text-[var(--text-secondary)]">
              {t.signIn.bullets.map((bullet, idx) => (
                <li key={idx} className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="w-5 h-5 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] flex items-center justify-center shrink-0"
                  >
                    <Check className="w-3 h-3 stroke-[3]" />
                  </span>
                  <span>{bullet}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </main>

      <div className="h-2" aria-hidden="true" />

      <TermsModal open={termsOpen} onClose={() => setTermsOpen(false)} />

      <PrivacyAndAccountModal
        open={privacyOpen}
        mode="policy"
        onClose={() => setPrivacyOpen(false)}
      />
    </div>
  );
}
