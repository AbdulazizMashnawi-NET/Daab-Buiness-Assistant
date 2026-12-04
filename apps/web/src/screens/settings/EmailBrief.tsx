// The weekly, monthly or yearly email brief (Settings, not «حدود دؤوب»). The choice is kept, but
// nothing can be sent yet: there is no mail sender behind it. No Figma frame.
import { useLanguage } from '../../context/LanguageContext';
import { useOnboardingProfile, type OnboardingProfile } from '../../hooks/useOnboardingProfile';

const PERIODS = ['weekly', 'monthly', 'yearly'] as const;

export function EmailBrief({ ownerKey }: { ownerKey: string | null }) {
  const { t } = useLanguage();
  const B = t.settings.notifications.brief;
  const { profile, save } = useOnboardingProfile(ownerKey);

  return (
    <label className="flex min-w-0 items-center justify-between gap-[var(--space-3)] py-[14px]">
      <span className="flex min-w-0 flex-col">
        <span className="font-body text-[15px] font-medium text-ink">{B.title}</span>
        <span className="font-body text-[13px] text-ink-muted">{B.hint}</span>
        <span className="font-body text-[12px] font-medium text-ink-muted">{`${t.settings.notAvailable} · ${B.kept}`}</span>
      </span>
      <select
        value={profile.emailBrief ?? 'off'}
        onChange={(e) => save({ ...profile, emailBrief: PERIODS.find((p) => p === e.target.value) as OnboardingProfile['emailBrief'] })}
        className="daab-focus-ring min-h-[44px] shrink-0 rounded-field border border-line bg-surface-raised px-[var(--space-3)] font-body text-[15px] text-ink focus:border-brand focus:outline-none"
      >
        <option value="off">{B.off}</option>
        {PERIODS.map((p) => (
          <option key={p} value={p}>{B[p]}</option>
        ))}
      </select>
    </label>
  );
}
