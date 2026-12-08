// Under the Gmail row in Settings → Integrations: the account's switch for «Dauob answers client
// mail», off until the owner turns it on, with the reply limit stated beside it.
import { Info } from 'lucide-react';
import { useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import type { MailAutoHook } from '../../hooks/useMailAutoReply';
import { MAIL_AUTO_LIMIT } from '../../services/mailAutoReplyModel';
import { Switch } from '../../ui';

export function MailAutoReplyControl({ mailAuto, gmailConnected }: { mailAuto: MailAutoHook; gmailConnected: boolean }) {
  const { t } = useLanguage();
  const M = t.mailAuto;
  const [error, setError] = useState('');
  const { state, busy } = mailAuto;
  if (state === 'loading' || state === 'failed') return null;
  const usable = state.available && gmailConnected;
  const note = !state.available ? M.unavailable : !gmailConnected ? M.needsGmail : '';

  const toggle = async (next: boolean) => {
    setError('');
    const refused = await mailAuto.setOn(next);
    if (refused) setError(refused === 'notConnected' ? M.notConnected : refused === 'unavailable' ? M.unavailable : M.failed);
  };

  return (
    <div className="basis-full ps-[58px]">
      <div className="flex flex-col gap-[var(--space-2)] rounded-field bg-surface p-[var(--space-4)]">
        <div className="flex items-center justify-between gap-[var(--space-3)]">
          <p id="mail-auto-title" className="font-display text-[14px] font-semibold text-ink">{M.title}</p>
          <Switch
            checked={state.on}
            disabled={busy || (!usable && !state.on)}
            onChange={(next) => void toggle(next)}
            aria-labelledby="mail-auto-title"
            aria-describedby="mail-auto-hint"
            title={M.switchLabel}
          />
        </div>
        <p id="mail-auto-hint" className="font-body text-[13px] leading-[1.7] text-ink-muted">
          {M.hint(MAIL_AUTO_LIMIT)}
        </p>
        <p className="flex items-start gap-[var(--space-2)] font-body text-[13px] font-medium leading-[1.7] text-ink">
          <Info size={16} strokeWidth={1.8} aria-hidden="true" className="mt-[4px] shrink-0" />
          {M.workOnly}
        </p>
        {note &&<p className="font-body text-[13px] text-ink-muted">{note}</p>}
        {error && (
          <p role="alert" className="font-body text-[13px] text-danger">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
