// First-run onboarding — Figma «08a–08d — الترحيب» (business, email, Dauob limits, done).
import { Clock, Lock } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import type {
  BusinessType,
  DauobRule,
  DiscountLimit,
  EmailProvider,
  OnboardingProfile,
  TeamSize,
} from '../hooks/useOnboardingProfile';
import { BrandMark, Button, Chip, IconCheck, Switch, TextField } from '../ui';

const BUSINESS_TYPES: BusinessType[] = ['design', 'consulting', 'tech', 'ecommerce', 'services', 'other'];
const TEAM_SIZES: TeamSize[] = ['solo', 'small', 'medium', 'large'];
const PROVIDERS: { id: EmailProvider; glyph: string }[] = [
  { id: 'gmail', glyph: 'G' },
  { id: 'outlook', glyph: 'O' },
  { id: 'other', glyph: '@' },
];
const RULES: DauobRule[] = ['approveMessages', 'remindInvoices', 'contractRenewals', 'organizeInbox'];
const DISCOUNTS: DiscountLimit[] = [0, 5, 10, 15];
const TOTAL_STEPS = 3;

export interface OnboardingScreenProps {
  initialProfile: OnboardingProfile;
  /** First name for the closing «كل شي جاهز، …» line; omitted for guests without a name. */
  firstName?: string;
  onComplete: (profile: OnboardingProfile) => void;
}

function Progress({ step }: { step: number }) {
  const { t } = useLanguage();
  return (
    <div className="flex flex-col gap-[10px]">
      <p className="font-body text-[13px] font-medium text-brand-text">{t.onboarding.step(step, TOTAL_STEPS)}</p>
      <div className="flex gap-[var(--space-2)]" aria-hidden="true">
        {Array.from({ length: TOTAL_STEPS }, (_, i) => (
          <span key={i} className={`h-[6px] flex-1 rounded-pill ${i < step ? 'bg-brand' : 'bg-line'}`} />
        ))}
      </div>
    </div>
  );
}

function StepHeading({ id, title, body }: { id: string; title: string; body: string }) {
  return (
    <div className="flex flex-col gap-[var(--space-2)]">
      <h1 id={id} className="font-display text-[26px] font-bold leading-tight text-ink min-[600px]:text-[30px]">
        {title}
      </h1>
      <p className="font-body text-[15px] leading-[1.7] text-ink-muted">{body}</p>
    </div>
  );
}

/** Selectable tile used for business types and email providers (radio semantics). */
function OptionTile({ selected, onSelect, children, className = '' }: { selected: boolean; onSelect: () => void; children: ReactNode; className?: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={`daab-focus-ring flex min-w-0 rounded-[18px] text-start transition-colors motion-reduce:transition-none ${
        selected ? 'border-2 border-brand bg-tint text-on-tint' : 'border border-line bg-surface-raised text-ink hover:border-ink-muted'
      } ${className}`}
    >
      {children}
    </button>
  );
}

function CheckRow({ done = true, children }: { done?: boolean; children: ReactNode }) {
  return (
    <li className="flex items-center gap-[var(--space-3)] border-b border-line py-[14px] last:border-b-0">
      <span
        aria-hidden="true"
        className={`flex size-6 shrink-0 items-center justify-center rounded-pill ${done ? 'bg-success-bg text-success' : 'bg-tint text-on-tint'}`}
      >
        {done ? <IconCheck size={14} strokeWidth={1.75} /> : <Clock size={13} />}
      </span>
      <span className="font-body text-[14px] font-medium text-ink">{children}</span>
    </li>
  );
}

export function OnboardingScreen({ initialProfile, firstName, onComplete }: OnboardingScreenProps) {
  const { t } = useLanguage();
  const O = t.onboarding;
  useDocumentTitle(O.pageTitle);
  const headingId = useId();

  const [step, setStep] = useState(1);
  const [profile, setProfile] = useState<OnboardingProfile>(initialProfile);
  const update = (patch: Partial<OnboardingProfile>) => setProfile((p) => ({ ...p, ...patch }));
  const finish = () => onComplete({ ...profile, completed: true });

  const providerName = profile.emailProvider ? O.email.providers[profile.emailProvider].title : '';

  return (
    <div className="min-h-dvh bg-surface text-ink">
      <div className="mx-auto flex max-w-[1440px] flex-col items-center gap-[var(--space-8)] px-[var(--space-4)] pt-[max(var(--space-6),env(safe-area-inset-top))] pb-[max(56px,env(safe-area-inset-bottom))] min-[600px]:gap-[40px] min-[600px]:px-[48px] min-[600px]:pt-[32px]">
        <header className="flex w-full items-center justify-between">
          <BrandMark width={64} className="text-ink dark:text-logo-cream" />
          {step <= TOTAL_STEPS && (
            <button
              type="button"
              onClick={finish}
              className="daab-focus-ring min-h-[var(--size-control)] rounded-field px-[var(--space-2)] font-body text-[14px] font-medium text-ink-muted hover:text-ink"
            >
              {O.skip}
            </button>
          )}
        </header>

        <section
          aria-labelledby={headingId}
          className={`flex w-full max-w-[680px] flex-col gap-[var(--space-6)] rounded-[28px] bg-surface-raised px-[var(--space-6)] py-[var(--space-8)] min-[600px]:px-[40px] min-[600px]:py-[36px] ${
            step > TOTAL_STEPS ? 'items-center text-center' : ''
          }`}
        >
          {step === 1 && (
            <>
              <Progress step={1} />
              <StepHeading id={headingId} title={O.business.title} body={O.business.body} />
              <TextField
                label={O.business.nameLabel}
                placeholder={O.business.namePlaceholder}
                value={profile.businessName}
                onChange={(e) => update({ businessName: e.target.value })}
                autoComplete="organization"
              />
              <fieldset className="flex flex-col gap-[var(--space-3)]">
                <legend className="mb-[var(--space-3)] font-body text-[15px] font-medium text-ink">{O.business.typeQuestion}</legend>
                <div role="radiogroup" className="grid grid-cols-1 gap-[var(--space-3)] min-[480px]:grid-cols-2 min-[600px]:grid-cols-3">
                  {BUSINESS_TYPES.map((type) => {
                    const selected = profile.businessType === type;
                    return (
                      <OptionTile key={type} selected={selected} onSelect={() => update({ businessType: type })} className="flex-col gap-[var(--space-1)] p-[var(--space-4)]">
                        <span className="font-display text-[15px] font-semibold">{O.business.types[type].title}</span>
                        <span className={`font-body text-[12px] ${selected ? 'text-on-tint' : 'text-ink-muted'}`}>{O.business.types[type].hint}</span>
                      </OptionTile>
                    );
                  })}
                </div>
              </fieldset>
              <fieldset className="flex flex-col">
                <legend className="mb-[var(--space-3)] font-body text-[15px] font-medium text-ink">{O.business.teamQuestion}</legend>
                <div className="flex flex-wrap gap-[var(--space-2)]">
                  {TEAM_SIZES.map((size) => (
                    <Chip key={size} selected={profile.teamSize === size} onClick={() => update({ teamSize: size })}>
                      <span dir="auto">{O.business.teamSizes[size]}</span>
                    </Chip>
                  ))}
                </div>
              </fieldset>
              <div className="flex justify-end pt-[var(--space-2)]">
                <Button onClick={() => setStep(2)}>{O.next}</Button>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <Progress step={2} />
              <StepHeading id={headingId} title={O.email.title} body={O.email.body} />
              <div role="radiogroup" aria-labelledby={headingId} className="flex flex-col gap-[var(--space-3)]">
                {PROVIDERS.map(({ id, glyph }) => {
                  const selected = profile.emailProvider === id;
                  return (
                    <OptionTile key={id} selected={selected} onSelect={() => update({ emailProvider: id })} className="items-center gap-[14px] px-[18px] py-[var(--space-4)]">
                      <span aria-hidden="true" className="flex size-[var(--size-control)] shrink-0 items-center justify-center rounded-field border border-line bg-surface-raised font-display text-[18px] font-bold text-ink" dir="ltr">
                        {glyph}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="font-display text-[16px] font-semibold">{O.email.providers[id].title}</span>
                        <span className={`font-body text-[13px] ${selected ? 'text-on-tint' : 'text-ink-muted'}`}>{O.email.providers[id].hint}</span>
                      </span>
                      <span
                        aria-hidden="true"
                        className={`flex size-[22px] shrink-0 items-center justify-center rounded-pill border-2 ${selected ? 'border-brand' : 'border-ink-muted'}`}
                      >
                        {selected && <span className="size-[10px] rounded-pill bg-brand" />}
                      </span>
                    </OptionTile>
                  );
                })}
              </div>
              <div className="flex items-start gap-[var(--space-3)] rounded-[16px] bg-surface p-[var(--space-4)]">
                <Lock size={20} aria-hidden="true" className="mt-0.5 shrink-0 text-ink" />
                <div className="flex flex-col gap-[var(--space-1)]">
                  <p className="font-display text-[14px] font-semibold text-ink">{O.email.privacyTitle}</p>
                  <p className="font-body text-[13px] leading-[1.7] text-ink-muted">{O.email.privacyBody}</p>
                </div>
              </div>
              <div className="flex items-center justify-between pt-[var(--space-2)]">
                <Button variant="secondary" className="border-transparent" onClick={() => setStep(1)}>
                  {O.back}
                </Button>
                <Button onClick={() => setStep(3)}>{profile.emailProvider ? O.email.connect(providerName) : O.next}</Button>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <Progress step={3} />
              <StepHeading id={headingId} title={O.limits.title} body={O.limits.body} />
              <ul className="flex flex-col">
                {RULES.map((rule) => {
                  const labelId = `${headingId}-${rule}`;
                  return (
                    <li key={rule} className="flex items-center gap-[var(--space-4)] border-b border-line py-[14px]">
                      <div id={labelId} className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="font-body text-[15px] font-medium text-ink">{O.limits.rules[rule].title}</span>
                        <span className="font-body text-[13px] text-ink-muted">{O.limits.rules[rule].hint}</span>
                      </div>
                      <Switch
                        checked={profile.rules[rule]}
                        onChange={(next) => update({ rules: { ...profile.rules, [rule]: next } })}
                        aria-labelledby={labelId}
                      />
                    </li>
                  );
                })}
              </ul>
              <fieldset className="flex flex-col gap-[var(--space-3)]">
                <legend className="mb-[var(--space-3)] flex flex-col gap-0.5">
                  <span className="font-body text-[15px] font-medium text-ink">{O.limits.discountTitle}</span>
                  <span className="font-body text-[13px] text-ink-muted">{O.limits.discountHint}</span>
                </legend>
                <div className="flex flex-wrap gap-[var(--space-2)]">
                  {DISCOUNTS.map((value) => (
                    <Chip key={value} selected={profile.maxDiscount === value} onClick={() => update({ maxDiscount: value })}>
                      {value === 0 ? O.limits.noDiscount : <span dir="ltr">{value}%</span>}
                    </Chip>
                  ))}
                </div>
              </fieldset>
              <div className="flex items-center justify-between pt-[var(--space-2)]">
                <Button variant="secondary" className="border-transparent" onClick={() => setStep(2)}>
                  {O.back}
                </Button>
                <Button onClick={() => setStep(4)}>{O.limits.start}</Button>
              </div>
            </>
          )}

          {step > TOTAL_STEPS && (
            <>
              <span aria-hidden="true" className="flex size-[88px] items-center justify-center rounded-pill bg-brand text-on-brand">
                <IconCheck size={40} strokeWidth={1.75} />
              </span>
              <h1 id={headingId} className="font-display text-[26px] font-bold leading-tight text-ink min-[600px]:text-[30px]">
                {firstName ? O.done.title(firstName) : O.done.titleNoName}
              </h1>
              <p className="font-body text-[15px] leading-[1.7] text-ink-muted">{O.done.body}</p>
              <ul className="flex w-full flex-col text-start">
                {(profile.businessName || profile.businessType) && (
                  <CheckRow>
                    {profile.businessName && profile.businessType
                      ? O.done.business(profile.businessName, O.business.types[profile.businessType].title)
                      : profile.businessName || (profile.businessType ? O.business.types[profile.businessType].title : '')}
                  </CheckRow>
                )}
                <CheckRow done={false}>{profile.emailProvider ? O.done.emailPending(providerName) : O.done.emailSkipped}</CheckRow>
                <CheckRow>{O.done.limits(profile.rules.approveMessages, profile.maxDiscount)}</CheckRow>
              </ul>
              <Button fullWidth onClick={finish}>
                {O.done.goToDashboard}
              </Button>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
