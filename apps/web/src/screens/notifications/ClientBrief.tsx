// Dauob's brief of client conversations: where each message came from, what it is about and the
// owner's next step. The words themselves are not kept. Confirming a payment happens only from here.
import { useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import type { ContactChannel } from '../../services/dauobExternal';
import { NEEDS_OWNER, type ClientContact, type ExternalEvent } from '../../services/dauobInbox';
import { Button } from '../../ui';
import { IconChat, IconMail } from '../../ui/icons';
import { formatDayMonth, formatMoney, formatTime } from '../../utils/format';
import { reachFor } from '../dauob/clientReach';

export interface ClientBriefProps {
  events: ExternalEvent[];
  dismissed: string[];
  onDismiss: (id: string) => void;
  onVerifyPayment: (event: ExternalEvent) => boolean;
  held: string[];
  optedOut: string[];
  channel: ContactChannel;
  contacts: ClientContact[];
  onHold: (thread: string, held: boolean) => Promise<boolean>;
  /** Adds the owner's own reminder; Dauob sends nothing. */
  onSchedule: (title: string, dueDate: string, dueTime: string) => Promise<boolean>;
}

export function ClientBrief({ events, dismissed, onDismiss, onVerifyPayment, held, optedOut, channel, contacts, onHold, onSchedule }: ClientBriefProps) {
  const { t, lang } = useLanguage();
  const B = t.notifications.brief;
  const [failed, setFailed] = useState<string | null>(null);
  const [holdFailed, setHoldFailed] = useState<string | null>(null);
  const [scheduling, setScheduling] = useState<string | null>(null);
  const [when, setWhen] = useState('');
  const [scheduled, setScheduled] = useState<string | null>(null);
  const shown = events.filter((e) => !dismissed.includes(e.id)).slice(0, 20);
  if (!shown.length) return null;

  const heading = (e: ExternalEvent) => {
    if (e.kind === 'payment_claim') {
      const amount = e.claim?.amount;
      return B.heading.payment_claim(e.contact, amount ? formatMoney(amount, 'SAR', lang, t.dashboard.currency) : undefined);
    }
    if (e.kind === 'discount_request') return B.heading.discount_request(e.contact, e.requested);
    if (e.kind === 'deferral_request') return B.heading.deferral_request(e.contact, e.requested);
    return B.heading.message(e.contact);
  };

  const link = 'daab-focus-ring inline-flex min-h-[var(--size-control)] items-center rounded-pill border border-line px-[var(--space-4)] font-body text-[14px] font-medium text-ink hover:bg-surface';

  const schedule = async (e: ExternalEvent) => {
    const [date, time] = when.split('T');
    if (!date || !time || !(await onSchedule(B.task(e.contact), date, time.slice(0, 5)))) return;
    setScheduled(e.id);
    setScheduling(null);
    setWhen('');
  };

  return (
    <section aria-labelledby="client-brief" className="flex flex-col rounded-card bg-surface-raised p-[var(--space-4)] min-[600px]:p-[var(--space-6)]">
      <h2 id="client-brief" className="font-display text-[16px] font-semibold text-ink">{B.title}</h2>
      <ul>
        {shown.map((e) => {
          const Source = e.channel === 'gmail' ? IconMail : IconChat;
          const stopped = optedOut.includes(e.thread);
          const taken = held.includes(e.thread);
          const reach = reachFor(e, contacts.find((c) => c.name === e.contact), channel, stopped);
          return (
            <li key={e.id} className="flex items-start gap-[var(--space-3)] border-b border-line py-[var(--space-4)] last:border-b-0 min-[600px]:gap-[var(--space-4)]">
              <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-pill bg-tint text-on-tint">
                <Source size={20} />
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <p className="font-body text-[15px] font-medium text-ink" dir="auto">{heading(e)}</p>
                <p className="font-body text-[12px] text-ink-muted">{`${B.channel[e.channel]} · ${formatDayMonth(e.at.slice(0, 10), lang)} ${formatTime(e.at, lang)}`}</p>
                <p className="font-body text-[13px] text-ink-muted">{e.replied ? B.replied : B.noReply}</p>
                <p className="font-body text-[13px] font-medium text-ink" dir="auto">{B.next(B.step[e.kind])}</p>
                {e.prefers && <p className="font-body text-[13px] font-medium text-ink">{B.prefers[e.prefers]}</p>}
                {(stopped || taken) && <p className="font-body text-[13px] font-medium text-ink">{stopped ? B.optedOut : B.held}</p>}
                {holdFailed === e.id && <p role="alert" className="font-body text-[13px] text-danger">{B.holdFailed}</p>}
                {failed === e.id && <p role="alert" className="font-body text-[13px] text-danger">{B.failed}</p>}
                <div className="flex flex-wrap gap-[var(--space-2)] pt-1">
                  {e.kind === 'payment_claim' && <Button onClick={() => setFailed(onVerifyPayment(e) ? null : e.id)}>{B.verify}</Button>}
                  {!stopped && (
                    <Button variant="secondary" onClick={() => void onHold(e.thread, !taken).then((ok) => setHoldFailed(ok ? null : e.id))}>{taken ? B.giveBack : B.take}</Button>
                  )}
                  {reach.call && <a href={reach.call} className={link}>{B.call}</a>}
                  {reach.message && <a href={reach.message} target={reach.message.startsWith('http') ? '_blank' : undefined} rel="noreferrer" className={link}>{B.message}</a>}
                  {(reach.call || reach.message) && (
                    <Button variant="secondary" aria-expanded={scheduling === e.id} onClick={() => { setScheduling(scheduling === e.id ? null : e.id); setWhen(''); }}>{B.schedule}</Button>
                  )}
                  <Button variant="secondary" onClick={() => onDismiss(e.id)}>{NEEDS_OWNER.has(e.kind) ? B.handled : t.notifications.actions.dismiss}</Button>
                </div>
                {scheduling === e.id && (
                  <form className="flex flex-wrap items-end gap-[var(--space-2)] pt-[var(--space-2)]" onSubmit={(ev) => { ev.preventDefault(); void schedule(e); }}>
                    <label className="flex min-w-0 flex-col gap-1 font-body text-[12px] text-ink-muted">
                      {B.scheduleAt}
                      <input type="datetime-local" dir="ltr" required value={when} onChange={(ev) => setWhen(ev.target.value)} className="daab-focus-ring min-h-[44px] rounded-field border border-line bg-surface-raised px-[var(--space-3)] font-body text-[15px] text-ink focus:border-brand focus:outline-none" />
                    </label>
                    <Button type="submit">{B.save}</Button>
                    <p className="w-full font-body text-[12px] text-ink-muted">{B.dauobLater}</p>
                  </form>
                )}
                {scheduled === e.id && <p role="status" className="font-body text-[13px] text-ink-muted">{B.scheduled}</p>}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
