// Figma «Limits» card: the Dauob rules chosen in onboarding (08c), editable here. Shown on the Dauob
// page (06) and in Settings (10); both edit the same device-local onboarding profile.
import type { ReactNode } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { useOnboardingProfile } from '../../hooks/useOnboardingProfile';
import { Switch } from '../../ui';

/** Figma «Limits»: the rules chosen in onboarding (08c), editable here. */
export function LimitsCard({ ownerKey }: { ownerKey: string | null }) {
  const { t } = useLanguage();
  const L = t.dauob.limits;
  const { profile, save } = useOnboardingProfile(ownerKey);

  const row = (id: string, title: string, hint: string, control: ReactNode, last = false) => (
    <div className={`flex items-center gap-[var(--space-3)] py-[10px] ${last ? '' : 'border-b border-line'}`}>
      <div className="min-w-0 flex-1">
        <p id={`${id}-title`} className="font-body text-[14px] font-medium leading-[1.5] text-ink">{title}</p>
        <p id={`${id}-hint`} className="font-body text-[12px] text-ink-muted">{hint}</p>
      </div>
      {control}
    </div>
  );

  return (
    <section aria-labelledby="dauob-limits" className="flex flex-col gap-[var(--space-1)] rounded-card bg-surface-raised p-[var(--space-6)]">
      <h2 id="dauob-limits" className="pb-[10px] font-display text-[16px] font-semibold text-ink">{L.title}</h2>
      {row('lim-approve', L.approve.title, L.approve.hint, <Switch checked presentational />)}
      {row('lim-price', L.noPrice.title, L.noPrice.hint, <Switch checked presentational />)}
      {row(
        'lim-auto',
        L.autoReply.title,
        L.autoReply.hint,
        <Switch checked={profile.autoReply} onChange={(next) => save({ ...profile, autoReply: next })} aria-labelledby="lim-auto-title" aria-describedby="lim-auto-hint" />,
      )}
      {row(
        'lim-remind',
        L.reminders.title,
        L.reminders.hint,
        <Switch
          checked={profile.rules.remindInvoices}
          onChange={(next) => save({ ...profile, rules: { ...profile.rules, remindInvoices: next } })}
          aria-labelledby="lim-remind-title"
          aria-describedby="lim-remind-hint"
        />,
      )}
      {row('lim-never', L.never.title, L.never.hint, <Switch checked={false} presentational />, true)}
    </section>
  );
}
