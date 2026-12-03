// How early Dauob raises a late invoice or an ending contract (Settings → notifications). No Figma
// frame yet: two selects in the same rows as the rest of the card.
import { useLanguage } from '../../context/LanguageContext';
import { thresholdsOf, useOnboardingProfile } from '../../hooks/useOnboardingProfile';
import { ENDING_CHOICES, OVERDUE_CHOICES } from '../home/suggestionsModel';

export function AlertThresholds({ ownerKey }: { ownerKey: string | null }) {
  const { t } = useLanguage();
  const T = t.dashboard.suggestions.thresholds;
  const { profile, save } = useOnboardingProfile(ownerKey);
  const current = thresholdsOf(profile);

  const row = (key: 'overdueDays' | 'endingDays', title: string, hint: string, choices: readonly number[]) => (
    <label className="flex min-w-0 items-center justify-between gap-[var(--space-3)] border-t border-line py-[14px]">
      <span className="flex min-w-0 flex-col">
        <span className="font-body text-[15px] font-medium text-ink">{title}</span>
        <span className="font-body text-[13px] text-ink-muted">{hint}</span>
      </span>
      <select
        value={current[key]}
        onChange={(e) => save({ ...profile, thresholds: { ...current, [key]: Number(e.target.value) } })}
        className="daab-focus-ring min-h-[44px] shrink-0 rounded-field border border-line bg-surface-raised px-[var(--space-3)] font-body text-[15px] text-ink focus:border-brand focus:outline-none"
      >
        {choices.map((n) => (
          <option key={n} value={n}>{T.days(n)}</option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="mt-[var(--space-3)] flex flex-col">
      {row('overdueDays', T.overdueTitle, T.overdueHint, OVERDUE_CHOICES)}
      {row('endingDays', T.endingTitle, T.endingHint, ENDING_CHOICES)}
    </div>
  );
}
