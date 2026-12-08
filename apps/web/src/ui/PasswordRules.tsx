// Live checklist under a new password: the Firebase password policy, one line per rule.
// A met rule changes icon, colour and the hidden "Done" label, so colour is never the only sign.
// Each line is keyed on its state, so the polite live region reads out a rule once it changes.
import { Check, Circle } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { PASSWORD_RULES, missingPasswordRules, type PasswordRule } from '../utils/passwordPolicy';

/** The missing rules in words, for an error that should say what is still needed. */
export function useMissingRulesText() {
  const R = useLanguage().t.auth.passwordRules;
  return (password: string) => {
    const missing = missingPasswordRules(password);
    return missing.length ? R.missingBody(missing.map((rule: PasswordRule) => R[rule])) : undefined;
  };
}

export function PasswordRules({ id, password }: { id: string; password: string }) {
  const { t } = useLanguage();
  const R = t.auth.passwordRules;
  const missing = missingPasswordRules(password);

  return (
    <div id={id} className="-mt-[var(--space-2)] flex flex-col gap-[var(--space-1)] font-body text-[length:var(--text-size-caption)]">
      <p className="text-ink-muted">{t.auth.passwordHint}</p>
      <ul aria-live="polite" className="flex flex-col gap-[var(--space-1)]">
        {PASSWORD_RULES.map((rule) => {
          const met = !missing.includes(rule);
          const Icon = met ? Check : Circle;
          return (
            // animate-none!: a remounted line must not replay the page's staggered rise (a hidden gap while typing).
            <li key={`${rule}-${met}`} className={`animate-none! flex items-start gap-[6px] ${met ? 'text-success' : 'text-ink-muted'}`}>
              <Icon size={16} strokeWidth={1.6} aria-hidden="true" className="mt-[2px] shrink-0" />
              <span>
                <span className="sr-only">{met ? R.met : R.missing}: </span>
                {R[rule]}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
