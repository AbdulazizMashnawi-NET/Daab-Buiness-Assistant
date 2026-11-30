// Figma «Limits» card: the Dauob rules chosen in onboarding (08c), editable here. Shown on the Dauob
// page (06) and in Settings (10); both edit the same device-local onboarding profile.
import { useState, type ReactNode } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { useOnboardingProfile, type DiscountLimit } from '../../hooks/useOnboardingProfile';
import { Chip, Switch } from '../../ui';

const DISCOUNTS: DiscountLimit[] = [5, 10, 15];
const DEFERRALS = [7, 14, 30];

/** Figma «Limits»: the rules chosen in onboarding (08c), editable here. */
export function LimitsCard({ ownerKey }: { ownerKey: string | null }) {
  const { t } = useLanguage();
  const L = t.dauob.limits;
  const { profile, save } = useOnboardingProfile(ownerKey);
  const [editing, setEditing] = useState(false);
  const discountOn = profile.maxDiscount > 0;
  const deferralOn = profile.maxDeferralDays > 0;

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
      <div className="flex items-center justify-between gap-[var(--space-3)] pb-[10px]">
        <h2 id="dauob-limits" className="font-display text-[16px] font-semibold text-ink">{L.title}</h2>
        <button
          type="button"
          onClick={() => setEditing((v) => !v)}
          aria-expanded={editing}
          className="daab-focus-ring -my-[var(--space-3)] min-h-[var(--size-control)] rounded-field px-[var(--space-1)] font-body text-[13px] font-medium text-brand-text"
        >
          {editing ? L.done : L.edit}
        </button>
      </div>
      {row('lim-approve', L.approve.title, L.approve.hint, <Switch checked presentational />)}
      {row(
        'lim-discount',
        discountOn ? L.discount.title(profile.maxDiscount) : L.discount.off,
        L.discount.hint,
        <Switch
          checked={discountOn}
          onChange={(next) => save({ ...profile, maxDiscount: next ? 10 : 0 })}
          aria-labelledby="lim-discount-title"
          aria-describedby="lim-discount-hint"
        />,
      )}
      {editing && discountOn && (
        <div role="group" aria-label={L.discount.label} className="flex flex-wrap gap-[var(--space-2)] border-b border-line py-[10px]">
          {DISCOUNTS.map((pct) => (
            <Chip key={pct} selected={profile.maxDiscount === pct} onClick={() => save({ ...profile, maxDiscount: pct })}>
              <span dir="ltr">{pct}%</span>
            </Chip>
          ))}
        </div>
      )}
      {row(
        'lim-defer',
        deferralOn ? L.deferral.title(profile.maxDeferralDays) : L.deferral.off,
        L.deferral.hint,
        <Switch
          checked={deferralOn}
          onChange={(next) => save({ ...profile, maxDeferralDays: next ? 7 : 0 })}
          aria-labelledby="lim-defer-title"
          aria-describedby="lim-defer-hint"
        />,
      )}
      {editing && deferralOn && (
        <div role="group" aria-label={L.deferral.label} className="flex flex-wrap gap-[var(--space-2)] border-b border-line py-[10px]">
          {DEFERRALS.map((days) => (
            <Chip key={days} selected={profile.maxDeferralDays === days} onClick={() => save({ ...profile, maxDeferralDays: days })}>
              {L.deferral.days(days)}
            </Chip>
          ))}
        </div>
      )}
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
