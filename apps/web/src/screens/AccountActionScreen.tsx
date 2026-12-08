// Where the buttons in Daab's account emails land: choose a new password, or finish confirming the
// address. Replaces Firebase's hosted action page; same layout as the sign-in screen.
import { applyActionCode, confirmPasswordReset, verifyPasswordResetCode } from 'firebase/auth';
import { Eye, EyeOff } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useFirebase } from '../context/FirebaseContext';
import { useLanguage } from '../context/LanguageContext';
import { auth } from '../firebase';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import type { AccountAction } from '../services/accountAction';
import { passwordProblem, type FieldProblem } from '../services/accountFields';
import { BandsLoader } from '../ui/BandsLoader';
import { Notice } from '../ui/Notice';
import { PasswordRules, useMissingRulesText } from '../ui/PasswordRules';
import { BrandMark, Button, LanguageToggle, TextField } from '../ui';
import { BrandPanel } from './SignInScreen';

type Step = 'checking' | 'form' | 'saved' | 'verified' | 'expired' | 'offline';
type Problem = 'weak-password' | 'network' | 'unknown';

const codeOf = (error: unknown) => String((error as { code?: string })?.code ?? '');
const linkIsDead = (error: unknown) => /invalid-action-code|expired-action-code|user-disabled|user-not-found/.test(codeOf(error));

export function AccountActionScreen({ action, onDone }: { action: AccountAction; onDone: () => void }) {
  const { t } = useLanguage();
  const A = t.auth;
  const T = A.action;
  const { signInWithEmail, refreshVerification } = useFirebase();
  const [step, setStep] = useState<Step>('checking');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [fieldProblem, setFieldProblem] = useState<FieldProblem | undefined>();
  const checked = useRef(false);
  const rulesId = useId();
  const missingRulesText = useMissingRulesText();
  const reset = action.mode === 'resetPassword';

  const check = async () => {
    setStep('checking');
    try {
      if (reset) {
        setEmail(await verifyPasswordResetCode(auth, action.code));
        setStep('form');
      } else {
        await applyActionCode(auth, action.code);
        await refreshVerification();
        setStep('verified');
      }
    } catch (error) {
      setStep(linkIsDead(error) ? 'expired' : 'offline');
    }
  };

  // Once: a confirmation code cannot be applied twice.
  useEffect(() => {
    if (checked.current) return;
    checked.current = true;
    void check();
  }, []);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const wrong = passwordProblem(password, true);
    setFieldProblem(wrong);
    if (wrong) return void event.currentTarget.querySelector<HTMLInputElement>('input[autocomplete="new-password"]')?.focus();
    setSaving(true);
    setProblem(null);
    try {
      await confirmPasswordReset(auth, action.code, password);
      const signedIn = await signInWithEmail(email, password, true);
      if (signedIn.ok) onDone();
      else setStep('saved');
    } catch (error) {
      if (linkIsDead(error)) setStep('expired');
      else setProblem(/auth\/(weak-password|password-does-not-meet-requirements)/.test(codeOf(error)) ? 'weak-password' : codeOf(error) === 'auth/network-request-failed' ? 'network' : 'unknown');
    } finally {
      setSaving(false);
    }
  };

  const [title, body] = {
    checking: [T.checking, ''],
    form: [T.resetTitle, T.resetBody(email)],
    saved: [T.savedTitle, T.savedBody],
    verified: [T.verifiedTitle, T.verifiedBody],
    expired: [T.expiredTitle, reset ? T.expiredReset : T.expiredVerify],
    offline: [T.offlineTitle, T.offlineBody],
  }[step];
  useDocumentTitle(title);

  return (
    <div className="grid min-h-dvh grid-cols-1 bg-surface text-ink lg:grid-cols-2">
      <main className="flex flex-col px-[var(--space-4)] pt-[max(var(--space-4),env(safe-area-inset-top))] pb-[max(var(--space-6),env(safe-area-inset-bottom))] min-[600px]:px-[var(--space-8)]">
        <div className="flex items-center justify-end gap-[var(--space-2)]">
          <LanguageToggle />
          <BrandMark width={48} className="text-ink dark:text-logo-cream lg:hidden" />
        </div>

        <div className="mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center gap-[20px] py-[var(--space-8)]">
          <div className="flex flex-col gap-[var(--space-2)]" role="status">
            {step === 'checking' && <BandsLoader size={24} />}
            <h1 className="font-display text-[28px] font-bold leading-tight min-[600px]:text-[32px]">{title}</h1>
            {body && <p className="break-words font-body text-[15px] leading-[1.7] text-ink-muted">{body}</p>}
          </div>

          {problem && (
            <Notice tone="danger" {...A.errors[problem]} body={(problem === 'weak-password' && missingRulesText(password)) || A.errors[problem].body} />
          )}

          {step === 'form' && (
            <form onSubmit={save} className="flex flex-col gap-[20px]" noValidate>
              {/* Lets password managers file the new password under the right account */}
              <input type="email" autoComplete="username" value={email} readOnly hidden />
              <TextField
                label={T.newPassword}
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                ltrValue
                aria-describedby={rulesId}
                value={password}
                onChange={(e) => (setPassword(e.target.value), setFieldProblem(undefined))}
                error={fieldProblem ? A.fields[fieldProblem] : undefined}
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
              <PasswordRules id={rulesId} password={password} />
              <Button type="submit" fullWidth disabled={saving}>
                {saving ? A.working : T.save}
              </Button>
            </form>
          )}

          {step === 'offline' && (
            <Button fullWidth onClick={() => void check()}>
              {T.retry}
            </Button>
          )}
          {(step === 'saved' || step === 'verified' || step === 'expired') && (
            <Button fullWidth onClick={onDone}>
              {T.continue}
            </Button>
          )}
        </div>
      </main>

      <BrandPanel />
    </div>
  );
}
