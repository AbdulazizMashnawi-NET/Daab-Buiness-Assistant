// Dauob's morning summary on Home. A neutral card: Home already has its orange and its black one. Gmail
// and the calendar are read only when their button is pressed, and what comes back stays on this screen.
import { useState, type ReactNode } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import type { Channel } from '../../services/dauobExternal';
import type { ExternalEvent } from '../../services/dauobInbox';
import { newMail, todayCalendar, type NewMail, type TodayCalendar } from '../../services/morningCalendar';
import type { Task } from '../../types/task';
import { BandsLoader, IconDauob } from '../../ui';
import { formatMoney, formatTime, moneyDir } from '../../utils/format';
import { useGoogleLink } from '../settings/useGoogleLink';
import { periodOfDay, type AttentionItem } from './homeModel';
import { calendarAppointments, mergeAppointments, MORNING_ROWS, newMessages, overdueItems, taskAppointments } from './morningModel';

export interface MorningCardProps {
  /** 'guest' or the Firebase uid: a guest has no Google connection. */
  ownerKey: string | null;
  now: Date;
  tasks: Task[];
  /** Home's «needs your attention» list. */
  attention: AttentionItem[];
  events?: ExternalEvent[];
  clearedEvents?: string[];
  channels?: Channel[];
  /** Contacts whose mail is never read. */
  excluded?: string[];
  onOpenInvoice: (id: string) => void;
  onOpenNotifications: () => void;
}

const action =
  'daab-focus-ring inline-flex min-h-[var(--size-control)] items-center gap-[var(--space-2)] self-start rounded-pill border border-line px-[var(--space-4)] font-body text-[14px] font-medium text-ink hover:bg-surface disabled:opacity-60';
const note = 'font-body text-[13px] text-ink-muted';

function Section({ title, count, children }: { title: string; count?: string | number; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-[var(--space-2)] border-t border-line pt-[var(--space-4)]">
      <h3 className="flex items-baseline justify-between gap-[var(--space-3)] font-body text-[13px] font-medium text-ink-muted">
        {title}
        {count !== undefined && <span className="font-display text-[20px] font-semibold text-ink">{count}</span>}
      </h3>
      {children}
    </div>
  );
}

function Row({ main, sub, end }: { main: ReactNode; sub?: ReactNode; end?: ReactNode }) {
  return (
    <span className="flex w-full min-w-0 items-center justify-between gap-[var(--space-3)] py-[var(--space-1)]">
      <span className="flex min-w-0 flex-col">
        <span className="break-words font-body text-[14px] font-medium text-ink" dir="auto">{main}</span>
        {sub && <span className="break-words font-body text-[12px] text-ink-muted" dir="auto">{sub}</span>}
      </span>
      {end}
    </span>
  );
}

/** One thing read from Google on request. */
function useOnRequest<T>(read: () => Promise<T>) {
  const [found, setFound] = useState<T | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    setFound(await read());
    setBusy(false);
  };
  return { found, busy, run };
}

export function MorningCard({ ownerKey, now, tasks, attention, events = [], clearedEvents = [], channels = [], excluded, onOpenInvoice, onOpenNotifications }: MorningCardProps) {
  const { t, lang } = useLanguage();
  const M = t.dashboard.morning;
  const google = useGoogleLink(ownerKey && ownerKey !== 'guest' ? ownerKey : null).status;
  const status = typeof google === 'object' ? google : null;
  const mail = useOnRequest<NewMail>(() => newMail(excluded));
  const calendar = useOnRequest<TodayCalendar>(() => todayCalendar(new Date()));

  const messages = newMessages(events, clearedEvents, now);
  const overdue = overdueItems(attention);
  const answered = calendar.found && 'events' in calendar.found ? calendar.found : null;
  const appointments = mergeAppointments(taskAppointments(tasks, now), calendarAppointments(answered?.events ?? []));
  const unread = mail.found && 'mails' in mail.found ? mail.found : null;
  const more = (total: number) => total > MORNING_ROWS && <p className={note}>{M.more(total - MORNING_ROWS)}</p>;

  const googleButton = (label: string, request: { busy: boolean; run: () => void }) => (
    <button type="button" className={action} disabled={request.busy} onClick={() => void request.run()}>
      {request.busy && <BandsLoader size={16} />}
      {label}
    </button>
  );

  return (
    <section aria-labelledby="home-morning-title" className="flex min-w-0 flex-col gap-[var(--space-4)] rounded-card bg-surface-raised p-[var(--space-6)]">
      <h2 id="home-morning-title" className="flex items-center gap-[10px] font-display text-[18px] font-semibold text-ink">
        <IconDauob />
        {M.title(periodOfDay(now) === 'morning')}
      </h2>

      <div className="grid gap-[var(--space-4)] min-[1200px]:grid-cols-3 min-[1200px]:gap-[var(--space-6)]">
        <Section title={M.messages.title} count={channels.length || messages.items.length ? messages.items.length : undefined}>
          {messages.items.length === 0 ? (
            <p className={note}>{channels.length ? M.messages.none : M.messages.noChannel}</p>
          ) : (
            <>
              {messages.waiting > 0 && <p className="font-body text-[13px] text-brand-text">{M.messages.waiting(messages.waiting)}</p>}
              <ul>
                {messages.items.slice(0, MORNING_ROWS).map((e) => (
                  <li key={e.id}>
                    <Row main={t.notifications.brief.heading[e.kind](e.contact)} sub={`${t.notifications.brief.channel[e.channel]} · ${formatTime(e.at, lang)}`} />
                  </li>
                ))}
              </ul>
              {more(messages.items.length)}
              <button type="button" className={action} onClick={onOpenNotifications}>{M.messages.open}</button>
            </>
          )}
          {status?.gmail.connected &&
            (unread ? (
              <div aria-live="polite" className="flex flex-col gap-[var(--space-1)]">
                <h4 className="font-body text-[13px] font-medium text-ink">
                  {M.mail.title}: {unread.full ? M.mail.atLeast(unread.mails.length) : unread.mails.length}
                </h4>
                {unread.mails.length === 0 && <p className={note}>{M.mail.none}</p>}
                <ul>
                  {unread.mails.slice(0, MORNING_ROWS).map((m) => (
                    <li key={m.id}>
                      <Row main={m.from} sub={m.subject || M.mail.noSubject} />
                    </li>
                  ))}
                </ul>
                {more(unread.mails.length)}
              </div>
            ) : (
              <>
                {mail.found && 'error' in mail.found && <p role="status" className={note}>{M.mail[mail.found.error]}</p>}
                {googleButton(M.mail.show, mail)}
              </>
            ))}
          {status?.available && !status.gmail.connected && <p className={note}>{M.mail.notConnected}</p>}
        </Section>

        <Section title={M.overdue.title} count={overdue.length}>
          {overdue.length === 0 ? (
            <p className={note}>{M.overdue.none}</p>
          ) : (
            <ul>
              {overdue.slice(0, MORNING_ROWS).map((item) => (
                <li key={item.id}>
                  <button type="button" onClick={() => onOpenInvoice(item.id)} className="daab-focus-ring flex min-h-[var(--size-control)] w-full rounded-field text-start hover:bg-surface">
                    <Row
                      main={`${t.dashboard.search.invoice} ${item.title} · ${item.party}`}
                      sub={item.detail.kind === 'overdueBy' ? t.dashboard.attention.overdueBy(item.detail.days) : undefined}
                      end={<span className="shrink-0 font-display text-[14px] font-semibold text-ink" dir={moneyDir(lang)}>{formatMoney(item.amount, item.currency, lang, t.dashboard.currency)}</span>}
                    />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {more(overdue.length)}
        </Section>

        <Section title={M.appointments.title} count={appointments.length}>
          {appointments.length === 0 ? (
            <p className={note}>{answered ? M.appointments.empty : M.appointments.none}</p>
          ) : (
            // Every one of today's: an appointment left out is one missed.
            <ul>
              {appointments.map((a) => (
                <li key={a.key}>
                  <Row main={a.title || M.appointments.noTitle} sub={`${a.at ? formatTime(a.at, lang) : M.appointments.allDay} · ${M.appointments[a.source]}`} />
                </li>
              ))}
            </ul>
          )}
          {answered?.more && <p className={note}>{M.appointments.hasMore}</p>}
          {status?.calendar.connected && !answered && (
            <>
              {calendar.found && 'error' in calendar.found && <p role="status" className={note}>{M.appointments[calendar.found.error]}</p>}
              {googleButton(M.appointments.show, calendar)}
            </>
          )}
          {status?.available && !status.calendar.connected && <p className={note}>{M.appointments.notConnected}</p>}
        </Section>
      </div>

      {(status?.gmail.connected || status?.calendar.connected) && <p className="font-body text-[12px] text-ink-muted">{M.googleNote}</p>}
    </section>
  );
}
