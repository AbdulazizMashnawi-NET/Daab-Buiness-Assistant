// Dauob's brief of client conversations: what the client wrote, what Dauob answered and the owner's
// next step. Starting a negotiation and confirming a payment happen only from these buttons.
import { useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { NEEDS_OWNER, type ExternalEvent } from '../../services/dauobInbox';
import { Button } from '../../ui';
import { formatDayMonth, formatTime } from '../../utils/format';

export interface ClientBriefProps {
  events: ExternalEvent[];
  dismissed: string[];
  onDismiss: (id: string) => void;
  onDecide: (id: string, approve: boolean) => Promise<boolean>;
  onVerifyPayment: (event: ExternalEvent) => boolean;
}

export function ClientBrief({ events, dismissed, onDismiss, onDecide, onVerifyPayment }: ClientBriefProps) {
  const { t, lang } = useLanguage();
  const B = t.notifications.brief;
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const shown = events.filter((e) => !dismissed.includes(e.id)).slice(0, 20);
  if (!shown.length) return null;

  const decide = async (id: string, approve: boolean) => {
    setBusy(id);
    const ok = await onDecide(id, approve);
    setBusy(null);
    setFailed(ok ? null : id);
  };

  return (
    <section aria-labelledby="client-brief" className="flex flex-col rounded-card bg-surface-raised p-[var(--space-4)] min-[600px]:p-[var(--space-6)]">
      <h2 id="client-brief" className="font-display text-[16px] font-semibold text-ink">{B.title}</h2>
      <ul>
        {shown.map((e) => {
          const asking = e.kind === 'negotiation_request' && !e.decided;
          const offer = e.negotiation ? (e.negotiation.kind === 'discount' ? B.discount : B.deferral)(e.negotiation.offer || e.negotiation.requested) : '';
          return (
            <li key={e.id} className="flex flex-col gap-1 border-b border-line py-[var(--space-4)] last:border-b-0">
              <p className="font-body text-[15px] font-medium text-ink" dir="auto">{B.heading[e.kind](e.contact, offer)}</p>
              <p className="font-body text-[12px] text-ink-muted">{`${B.channel[e.channel]} · ${formatDayMonth(e.at.slice(0, 10), lang)} ${formatTime(e.at, lang)}`}</p>
              {e.said && <p className="break-words font-body text-[13px] text-ink-muted" dir="auto">{B.said(e.said)}</p>}
              <p className="whitespace-pre-wrap break-words font-body text-[13px] text-ink-muted" dir="auto">{e.reply ? B.replied(e.reply) : B.noReply}</p>
              <p className="font-body text-[13px] font-medium text-ink" dir="auto">{B.next(e.decided ? B.decided[e.decided] : B.step[e.kind])}</p>
              {failed === e.id && <p role="alert" className="font-body text-[13px] text-danger">{B.failed}</p>}
              <div className="flex flex-wrap gap-[var(--space-2)] pt-1">
                {asking && (
                  <>
                    <Button disabled={busy === e.id} onClick={() => void decide(e.id, true)}>{B.start}</Button>
                    <Button variant="secondary" disabled={busy === e.id} onClick={() => void decide(e.id, false)}>{B.refuse}</Button>
                  </>
                )}
                {e.kind === 'payment_claim' && <Button onClick={() => setFailed(onVerifyPayment(e) ? null : e.id)}>{B.verify}</Button>}
                {!asking && (
                  <Button variant="secondary" onClick={() => onDismiss(e.id)}>{NEEDS_OWNER.has(e.kind) ? B.handled : t.notifications.actions.dismiss}</Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
