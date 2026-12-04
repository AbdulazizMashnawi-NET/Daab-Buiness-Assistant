// Figma «Limits» card: the Dauob rules chosen in onboarding (08c), editable here. Shown on the Dauob
// page (06) and in Settings (10); both edit the same device-local onboarding profile.
import type { ReactNode } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { useOnboardingProfile } from '../../hooks/useOnboardingProfile';
import { Switch } from '../../ui';
import { Segmented } from '../../ui/Segmented';
import { ClientLimits } from './ClientLimits';

/**
 * Figma «Limits»: the rules chosen in onboarding (08c), editable here. `nameSlot` splits it into two cards
 * (Settings) and stands in for the message name, which is edited under Account there.
 */
export function LimitsCard({ ownerKey, nameSlot }: { ownerKey: string | null; nameSlot?: ReactNode }) {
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

  const split = nameSlot !== undefined;
  const card = 'flex flex-col gap-[var(--space-1)] rounded-card bg-surface-raised p-[var(--space-5)] min-[600px]:p-[var(--space-6)]';
  const rules = (
    <>
      <h2 id="dauob-limits" className="pb-[10px] font-display text-[16px] font-semibold text-ink">{L.title}</h2>
      {row('lim-approve', L.approve.title, L.approve.hint, <Switch checked presentational />)}
      {row('lim-price', L.noPrice.title, L.noPrice.hint, <Switch checked presentational />)}
      <div className="flex flex-col gap-[var(--space-2)] border-b border-line py-[10px]">
        <div>
          <p className="font-body text-[14px] font-medium leading-[1.5] text-ink">{L.autoReply.title}</p>
          <p className="font-body text-[12px] text-ink-muted">{profile.autoReply ? L.autoReply.hint : L.reply.askHint}</p>
        </div>
        <Segmented
          label={L.autoReply.title}
          fullWidth
          value={profile.autoReply ? 'auto' : 'ask'}
          options={[
            { value: 'ask', label: L.reply.ask },
            { value: 'auto', label: L.reply.auto },
          ]}
          onChange={(next) => save({ ...profile, autoReply: next === 'auto' })}
        />
      </div>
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
      {row('lim-never', L.never.title, L.never.hint, <Switch checked presentational />)}
    </>
  );
  const clients = <ClientLimits profile={profile} save={save} nameSlot={nameSlot} />;

  if (split) {
    return (
      <div className="flex flex-col gap-[var(--space-4)]">
        <section aria-labelledby="dauob-limits" className={card}>{rules}</section>
        <section className={card}>{clients}</section>
      </div>
    );
  }
  return (
    <section aria-labelledby="dauob-limits" className={card}>
      {rules}
      {clients}
    </section>
  );
}
