// The rest of «حدود دؤوب»: how Dauob reaches clients and what it may read. No Figma frame yet; built
// from the same rows as the Limits card. The server applies these to email and WhatsApp replies.
import { X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useFirebase } from '../../context/FirebaseContext';
import { useLanguage } from '../../context/LanguageContext';
import type { OnboardingProfile } from '../../hooks/useOnboardingProfile';
import { identityLine, REPLY_TEXT, type ContactChannel } from '../../services/dauobExternal';
import { Button, Switch, TextField } from '../../ui';
import { Segmented } from '../../ui/Segmented';
import { isAddress } from './clientReach';

const DEFAULT_AWAY = { from: '22:00', to: '08:00' };
const CHANNELS: ContactChannel[] = ['calls', 'messages', 'both'];

export function ClientLimits({ profile, save, nameSlot }: { profile: OnboardingProfile; save: (next: OnboardingProfile) => void; nameSlot?: ReactNode }) {
  const { t, lang } = useLanguage();
  const C = t.dauob.limits.clients;
  const { user } = useFirebase();
  const [entry, setEntry] = useState('');
  const [invalid, setInvalid] = useState(false);
  const name = profile.introName?.trim() || profile.businessName.trim() || user?.displayName?.trim() || '';
  const channel = profile.contactChannel ?? 'messages';
  const away = profile.unavailable;
  const excluded = profile.excluded ?? [];
  const text = REPLY_TEXT[lang];

  const addExcluded = () => {
    const value = entry.trim();
    if (!isAddress(value)) {
      setInvalid(true);
      return;
    }
    if (!excluded.includes(value)) save({ ...profile, excluded: [...excluded, value].slice(-200) });
    setEntry('');
  };

  const block = (children: ReactNode) => <div className="flex flex-col gap-[var(--space-2)] border-b border-line py-[14px]">{children}</div>;
  const heading = (title: string, hint?: string, id?: string) => (
    <div className="min-w-0">
      <p id={id} className="font-body text-[14px] font-medium leading-[1.5] text-ink">{title}</p>
      {hint && <p className="font-body text-[12px] text-ink-muted">{hint}</p>}
    </div>
  );
  const time = (key: 'from' | 'to', label: string) => (
    <label className="flex min-w-0 flex-1 flex-col gap-1 font-body text-[12px] text-ink-muted">
      {label}
      <input
        type="time"
        dir="ltr"
        value={away![key]}
        onChange={(e) => e.target.value && save({ ...profile, unavailable: { ...away!, [key]: e.target.value } })}
        className="daab-focus-ring min-h-[44px] w-full rounded-field border border-line bg-surface-raised px-[var(--space-3)] font-body text-[15px] text-ink focus:border-brand focus:outline-none"
      />
    </label>
  );

  const replies: [keyof typeof C.replyNames, string][] = [
    ['ack', text.ack(name || '…')],
    ['payment', text.payment(name || '…')],
    ['request', text.request(name || '…')],
    ['self', text.self(name || '…')],
    ['away', text.away(away?.to ?? DEFAULT_AWAY.to)],
    ['channel', text.channel(name || '…')],
  ];

  return (
    <div className="flex flex-col">
      <div className="pt-[var(--space-4)]">
        <h3 className="font-display text-[15px] font-semibold text-ink">{C.heading}</h3>
        <p className="font-body text-[12px] text-ink-muted">{C.server}</p>
      </div>

      {block(
        nameSlot ?? (
          <TextField
            label={C.name}
            placeholder={profile.businessName || user?.displayName || C.namePlaceholder}
            value={profile.introName ?? ''}
            maxLength={60}
            onChange={(e) => save({ ...profile, introName: e.target.value || undefined })}
            hint={name ? C.nameHint(identityLine(name, lang)) : C.nameNeeded}
          />
        ),
      )}

      {block(
        <>
          {heading(C.channel, C.channelHint[channel])}
          <Segmented label={C.channel} fullWidth value={channel} options={CHANNELS.map((value) => ({ value, label: C.channels[value] }))} onChange={(value) => save({ ...profile, contactChannel: value })} />
        </>,
      )}

      {block(
        <>
          <div className="flex items-center gap-[var(--space-3)]">
            <div className="min-w-0 flex-1">{heading(C.away, C.awayHint, 'lim-away-title')}</div>
            <Switch checked={Boolean(away)} onChange={(on) => save({ ...profile, unavailable: on ? DEFAULT_AWAY : undefined })} aria-labelledby="lim-away-title" />
          </div>
          {away && <div className="flex gap-[var(--space-3)]">{time('from', C.from)}{time('to', C.to)}</div>}
        </>,
      )}

      {block(
        <>
          {heading(C.excluded, C.excludedHint)}
          <form
            className="flex items-end gap-[var(--space-2)]"
            onSubmit={(e) => {
              e.preventDefault();
              addExcluded();
            }}
          >
            <TextField
              className="min-w-0 flex-1"
              label={<span className="sr-only">{C.excludedPlaceholder}</span>}
              placeholder={C.excludedPlaceholder}
              ltrValue
              value={entry}
              onChange={(e) => {
                setEntry(e.target.value);
                setInvalid(false);
              }}
              error={invalid ? C.invalid : undefined}
            />
            <Button type="submit" variant="secondary" className={invalid ? 'mb-[28px]' : ''}>{C.add}</Button>
          </form>
          {excluded.length > 0 && (
            <ul className="flex flex-col">
              {excluded.map((value) => (
                <li key={value} className="flex items-center justify-between gap-[var(--space-2)]">
                  <span dir="ltr" className="min-w-0 truncate font-body text-[13px] text-ink">{value}</span>
                  <button
                    type="button"
                    aria-label={C.remove(value)}
                    onClick={() => save({ ...profile, excluded: excluded.filter((v) => v !== value) })}
                    className="daab-focus-ring inline-flex size-[var(--size-control)] shrink-0 items-center justify-center rounded-pill text-ink-muted hover:text-ink"
                  >
                    <X size={18} strokeWidth={1.6} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>,
      )}

      {block(
        <details>
          <summary className="daab-focus-ring min-h-[var(--size-control)] cursor-pointer rounded-field py-[var(--space-2)] font-body text-[14px] font-medium text-ink">{C.replies}</summary>
          <p className="font-body text-[12px] text-ink-muted">{C.repliesHint}</p>
          <dl className="flex flex-col gap-[var(--space-3)] pt-[var(--space-3)]">
            {replies.map(([key, body]) => (
              <div key={key}>
                <dt className="font-body text-[12px] font-medium text-ink-muted">{C.replyNames[key]}</dt>
                <dd className="rounded-field bg-surface p-[var(--space-3)] font-body text-[13px] leading-[1.7] text-ink">{body}</dd>
              </div>
            ))}
          </dl>
        </details>,
      )}

      {block(heading(C.followUp.title, C.followUp.hint))}
      <div className="py-[14px]">{heading(C.optOut.title, C.optOut.hint)}</div>
    </div>
  );
}
