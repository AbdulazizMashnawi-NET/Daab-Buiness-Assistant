// The one place for the two names: what Daab and Dauob call you, and the name clients see. Both save
// as you type, so there is no save button and the preview is always what will be sent.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useFirebase } from '../../context/FirebaseContext';
import { useLanguage } from '../../context/LanguageContext';
import type { OnboardingProfile } from '../../hooks/useOnboardingProfile';
import { identityLine } from '../../services/dauobExternal';
import { TextField } from '../../ui';
import { accountNameToSave, clientFacingName } from './settingsModel';

/** Pause after the last key before the account name goes to the server; leaving the field saves at once. */
const SAVE_DELAY_MS = 1200;

type Status = 'idle' | 'saving' | 'saved' | 'failed';

export interface NamesCardProps {
  profile: OnboardingProfile;
  saveProfile: (next: OnboardingProfile) => void;
  guest: boolean;
  className: string;
  renderHeader: (name: string) => ReactNode;
}

export function NamesCard({ profile, saveProfile, guest, className, renderHeader }: NamesCardProps) {
  const { t, lang } = useLanguage();
  const S = t.settings;
  const { user, updateDisplayName } = useFirebase();
  const saved = user?.displayName ?? '';

  const [name, setName] = useState(saved);
  const [status, setStatus] = useState<Status>('idle');
  const focused = useRef(false);
  const latest = useRef(name);
  latest.current = name;
  // What the server has or is being sent, so a pause followed by leaving the field sends once.
  const sent = useRef(saved);
  useEffect(() => {
    sent.current = saved;
    if (!focused.current) setName(saved);
  }, [saved]);

  const commit = useCallback(async () => {
    const next = accountNameToSave(latest.current, sent.current);
    if (guest || next === null) return;
    const before = sent.current;
    sent.current = next;
    setStatus('saving');
    const ok = await updateDisplayName(next);
    if (!ok) sent.current = before;
    setStatus(ok ? 'saved' : 'failed');
  }, [guest, updateDisplayName]);
  const commitRef = useRef(commit);
  commitRef.current = commit;

  useEffect(() => {
    const timer = window.setTimeout(() => void commitRef.current(), SAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [name]);
  // Leaving Settings before the pause ends must not lose the name.
  useEffect(() => () => void commitRef.current(), []);

  const empty = !guest && name.trim() === '';
  const liveName = guest ? '' : name.trim() || saved;
  const clientName = clientFacingName(profile.introName, profile.businessName, liveName);
  // While the field is being edited it holds what is typed, even when that is nothing yet.
  const [typing, setTyping] = useState<string | null>(null);
  const source = profile.introName?.trim() ? 'custom' : profile.businessName.trim() ? 'business' : 'account';

  return (
    <section data-section="account" aria-labelledby="settings-account-title" className={`${className} flex flex-col gap-[var(--space-4)]`}>
      <div className="flex flex-col gap-[var(--space-1)]">
        <h2 id="settings-account-title" className="font-display text-[18px] font-semibold leading-tight text-ink">{S.account.namesTitle}</h2>
        <p className="font-body text-[13px] leading-[1.6] text-ink-muted">{S.account.namesHint}</p>
      </div>
      {renderHeader(liveName)}
      {guest ? (
        <p className="font-body text-[14px] text-ink-muted">{S.account.guestHint}</p>
      ) : (
        <TextField
          label={S.account.nameLabel}
          hint={empty ? S.account.nameEmpty : S.account.nameHint}
          value={name}
          onChange={(e) => {
            setStatus('idle');
            setName(e.target.value);
          }}
          onFocus={() => {
            focused.current = true;
          }}
          onBlur={() => {
            focused.current = false;
            if (empty) setName(sent.current);
            else void commit();
          }}
          onKeyDown={(e) => e.key === 'Enter' && void commit()}
          autoComplete="name"
          maxLength={80}
        />
      )}
      <TextField
        label={S.account.messageLabel}
        hint={S.account.messageSource[source]}
        value={typing ?? clientName}
        placeholder={S.account.messagePlaceholder}
        onChange={(e) => {
          setTyping(e.target.value);
          saveProfile({ ...profile, introName: e.target.value.trim() ? e.target.value : undefined });
        }}
        onBlur={() => {
          setTyping(null);
          if (profile.introName) saveProfile({ ...profile, introName: profile.introName.trim() });
        }}
        maxLength={60}
      />
      <div className="flex flex-col gap-[var(--space-1)] rounded-field bg-surface p-[var(--space-4)]">
        <p className="font-body text-[12px] font-medium text-ink-muted">{S.account.previewLabel}</p>
        <p className="font-body text-[15px] leading-[1.7] text-ink" dir="auto">{clientName ? identityLine(clientName, lang) : S.account.messageEmpty}</p>
      </div>
      {!guest && <TextField label={S.account.emailLabel} value={user?.email ?? ''} readOnly ltrValue />}
      <p role="status" className={`font-body text-[13px] font-medium ${status === 'failed' ? 'text-danger' : status === 'saved' ? 'text-success' : 'text-ink-muted'}`}>
        {status === 'saving' ? S.saving : status === 'saved' ? S.saved : status === 'failed' ? S.saveFailed : ''}
      </p>
    </section>
  );
}
