// Sign in / create account — Figma «07 — تسجيل الدخول» / «EN · 07 — Sign in».
// Email + password (Firebase Auth), Google, and guest mode. Form on the start side, brand panel on the end side.
import { ArrowLeft, Eye, EyeOff } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { PrivacyPolicyModal } from '../components/PrivacyPolicyModal';
import { TermsModal } from '../components/TermsModal';
import { useFirebase } from '../context/FirebaseContext';
import { useLanguage } from '../context/LanguageContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { emailProblem, nameProblem, passwordProblem, type FieldProblem } from '../services/accountFields';
import { BrandMark, Button, Checkbox, LanguageToggle, TextField } from '../ui';
import { Notice } from '../ui/Notice';

export type AuthMode = 'signIn' | 'signUp';

export interface SignInScreenProps {
  initialMode?: AuthMode;
  onBack: () => void;
}

export function BrandPanel() {
  const { t } = useLanguage();
  return (
    <div className="relative hidden min-h-dvh overflow-hidden bg-sidebar lg:block" aria-hidden="true">
      {/* Decorative diagonals, anchored to the bottom end corner and mirrored in LTR */}
      <div className="absolute bottom-[-619px] end-[-308px] flex size-[919px] items-center justify-center">
        <div className="h-[1100px] w-[200px] bg-brand rtl:rotate-45 ltr:-rotate-45" />
      </div>
      <div className="absolute bottom-[-158px] end-[-40px] flex size-[431px] items-center justify-center">
        <div className="h-[520px] w-[90px] bg-brand-deep rtl:-rotate-45 ltr:rotate-45" />
      </div>
      <div className="absolute bottom-[100px] end-[200px] flex size-[79px] items-center justify-center">
        <div className="size-[56px] bg-on-dark rtl:-rotate-45 ltr:rotate-45" />
      </div>

      <div className="relative flex flex-col items-start gap-[var(--space-3)] px-[48px] pt-[56px]">
        <BrandMark width={150} decorative className="mb-[var(--space-6)] text-logo-cream" />
        <p className="font-display text-[40px] font-bold leading-tight text-on-dark xl:text-[46px]">{t.auth.brandLine1}</p>
        <p className="font-display text-[40px] font-bold leading-tight text-brand xl:text-[46px]">{t.auth.brandLine2}</p>
        <p className="font-body text-[16px] text-on-dark-muted">{t.auth.brandBody}</p>
      </div>
    </div>
  );
}

export function SignInScreen({ initialMode = 'signIn', onBack }: SignInScreenProps) {
  const { t, lang } = useLanguage();
  const A = t.auth;
  const { signInWithEmail, signUpWithEmail, sendPasswordReset, signInWithGoogle, enterGuestMode, signingIn, authError, clearAuthError, sendSignInLink, pendingLink, completeLinkSignIn } =
    useFirebase();

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [resetSentTo, setResetSentTo] = useState<string | null>(null);
  const [linkSentTo, setLinkSentTo] = useState<string | null>(null);
  const [sendingLink, setSendingLink] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);

  const [problems, setProblems] = useState<{ name?: FieldProblem; email?: FieldProblem; password?: FieldProblem }>({});
  const formRef = useRef<HTMLFormElement>(null);

  const isSignUp = mode === 'signUp';
  const fieldError = (problem?: FieldProblem) => (problem ? A.fields[problem] : undefined);
  const clearProblem = (field: 'name' | 'email' | 'password') => setProblems((p) => (p[field] ? { ...p, [field]: undefined } : p));
  /** Marks what is wrong, moves to the first such field, and says whether all is well. */
  const check = (next: typeof problems) => {
    setProblems(next);
    if (!Object.values(next).some(Boolean)) return true;
    clearAuthError();
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLInputElement>('[aria-invalid="true"]')?.focus());
    return false;
  };
  useDocumentTitle(isSignUp ? A.pageTitleSignUp : A.pageTitleSignIn);

  const switchMode = (next: AuthMode) => {
    clearAuthError();
    setProblems({});
    setResetSentTo(null);
    setLinkSentTo(null);
    setMode(next);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setResetSentTo(null);
    const ok = check({
      name: isSignUp && !pendingLink ? nameProblem(name) : undefined,
      email: emailProblem(email),
      password: pendingLink ? undefined : passwordProblem(password, isSignUp),
    });
    if (!ok) return;
    if (pendingLink) {
      await completeLinkSignIn(email);
    } else if (isSignUp) {
      await signUpWithEmail(name, email, password);
    } else {
      await signInWithEmail(email, password, remember);
    }
  };

  const handleForgot = async () => {
    if (!check({ email: emailProblem(email) })) return;
    const result = await sendPasswordReset(email);
    if (result.ok) setResetSentTo(email.trim());
  };

  const handleLink = async () => {
    setLinkSentTo(null);
    if (!check({ email: emailProblem(email) })) return;
    setSendingLink(true);
    const result = await sendSignInLink(email, isSignUp ? name : undefined);
    setSendingLink(false);
    if (result.ok) setLinkSentTo(email.trim());
  };

  const linkClass =
    'daab-focus-ring inline-flex min-h-[var(--size-control)] items-center rounded-field font-body text-[14px] font-medium text-brand-text hover:underline';

  return (
    <div className="grid min-h-dvh grid-cols-1 bg-surface text-ink lg:grid-cols-2">
      <main className="flex flex-col px-[var(--space-4)] pt-[max(var(--space-4),env(safe-area-inset-top))] pb-[max(var(--space-6),env(safe-area-inset-bottom))] min-[600px]:px-[var(--space-8)]">
        <div className="flex items-center justify-between gap-[var(--space-3)]">
          <button type="button" onClick={onBack} className={`${linkClass} gap-[var(--space-2)] text-ink-muted`}>
            <ArrowLeft size={18} aria-hidden="true" className="rtl:-scale-x-100" />
            {A.backToSite}
          </button>
          <div className="flex items-center gap-[var(--space-2)]">
            <LanguageToggle />
            <BrandMark width={48} className="text-ink dark:text-logo-cream lg:hidden" />
          </div>
        </div>

        <div className="mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center gap-[20px] py-[var(--space-8)]">
          <div className="flex flex-col gap-[var(--space-2)]">
            <h1 className="font-display text-[28px] font-bold leading-tight min-[600px]:text-[32px]">{pendingLink ? A.link.finishTitle : isSignUp ? A.signUpTitle : A.signInTitle}</h1>
            <p className="font-body text-[15px] leading-[1.7] text-ink-muted">{pendingLink ? A.link.finishBody : isSignUp ? A.signUpSubtitle : A.signInSubtitle}</p>
          </div>

          {authError && <Notice tone="danger" {...A.errors[authError]} onDismiss={clearAuthError} dismissLabel={A.dismiss} />}
          {resetSentTo && <Notice tone="success" title={A.sent.resetTitle} email={resetSentTo} body={A.sent.resetHint} />}
          {linkSentTo && <Notice tone="success" title={A.sent.linkTitle} email={linkSentTo} body={A.sent.linkHint} />}

          <form ref={formRef} onSubmit={handleSubmit} className="flex flex-col gap-[20px]" noValidate>
            {isSignUp && !pendingLink && (
              <TextField label={A.nameLabel} autoComplete="name" value={name} onChange={(e) => (setName(e.target.value), clearProblem('name'))} error={fieldError(problems.name)} required />
            )}
            <TextField
              label={A.emailLabel}
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder={A.emailPlaceholder}
              ltrValue
              required
              value={email}
              onChange={(e) => (setEmail(e.target.value), clearProblem('email'))}
              error={fieldError(problems.email)}
            />
            {!pendingLink && (
            <TextField
              label={A.passwordLabel}
              type={showPassword ? 'text' : 'password'}
              autoComplete={isSignUp ? 'new-password' : 'current-password'}
              minLength={6}
              required
              ltrValue
              hint={isSignUp ? A.passwordHint : undefined}
              value={password}
              onChange={(e) => (setPassword(e.target.value), clearProblem('password'))}
              error={fieldError(problems.password)}
              trailing={
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? A.hidePassword : A.showPassword}
                  aria-pressed={showPassword}
                  className="daab-focus-ring -me-3 flex size-[var(--size-control)] shrink-0 items-center justify-center rounded-pill text-ink-muted hover:text-ink"
                >
                  {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                </button>
              }
            />
            )}

            {!isSignUp && !pendingLink && (
              <div className="flex items-center justify-between gap-[var(--space-3)]">
                <Checkbox label={A.rememberMe} checked={remember} onChange={(e) => setRemember(e.target.checked)} className="text-[14px]" />
                <button type="button" onClick={handleForgot} className={linkClass}>
                  {A.forgotPassword}
                </button>
              </div>
            )}

            <Button type="submit" fullWidth disabled={signingIn}>
              {signingIn ? A.working : pendingLink ? A.link.finish : isSignUp ? A.signUpButton : A.signInButton}
            </Button>
          </form>

          {!pendingLink && (
          <>
          <div className="flex items-center gap-[var(--space-3)]" aria-hidden="true">
            <span className="h-px flex-1 bg-line" />
            <span className="font-body text-[13px] text-ink-muted">{A.or}</span>
            <span className="h-px flex-1 bg-line" />
          </div>

          <Button variant="secondary" fullWidth onClick={() => void handleLink()} disabled={signingIn || sendingLink}>
            {sendingLink ? A.working : A.link.send}
          </Button>

          <Button variant="secondary" fullWidth onClick={signInWithGoogle} disabled={signingIn}>
            {A.google}
          </Button>

          <p className="flex flex-wrap items-center justify-center gap-x-[6px] font-body text-[14px] text-ink-muted">
            {isSignUp ? A.haveAccount : A.noAccount}
            <button type="button" onClick={() => switchMode(isSignUp ? 'signIn' : 'signUp')} className={linkClass}>
              {isSignUp ? A.signInInstead : A.createAccount}
            </button>
          </p>
          </>
          )}

          <div className="flex flex-col items-center gap-[var(--space-1)] border-t border-line pt-[var(--space-4)]">
            <button
              type="button"
              onClick={enterGuestMode}
              disabled={signingIn}
              className="daab-focus-ring min-h-[var(--size-control)] rounded-field px-[var(--space-3)] font-body text-[14px] font-medium text-ink underline-offset-4 hover:underline"
            >
              {A.tryGuest}
            </button>
            <p className="text-center font-body text-[12px] leading-relaxed text-ink-muted">{t.signIn.guestHelper}</p>
          </div>

          <p className="text-center font-body text-[12px] leading-relaxed text-ink-muted">
            {t.signIn.consentPrefix}{' '}
            <button type="button" onClick={() => setTermsOpen(true)} className="daab-focus-ring rounded py-2 font-medium text-brand-text underline underline-offset-4">
              {t.signIn.termsOfUse}
            </button>{' '}
            {lang === 'ar' ? t.signIn.consentAnd : `${t.signIn.consentAnd} `}
            <button type="button" onClick={() => setPrivacyOpen(true)} className="daab-focus-ring rounded py-2 font-medium text-brand-text underline underline-offset-4">
              {t.signIn.privacyPolicy}
            </button>
            .
          </p>
        </div>
      </main>

      <BrandPanel />

      <TermsModal open={termsOpen} onClose={() => setTermsOpen(false)} />
      <PrivacyPolicyModal open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
    </div>
  );
}
