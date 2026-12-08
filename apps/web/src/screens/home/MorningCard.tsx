// Dauob's morning summary on Home. A neutral card: Home already has its orange and its black one. Gmail
// and the calendar are read when Home opens (kept a few minutes, so moving between screens does not read
// them again) and on refresh. What comes back stays on this screen; nothing reads it with a model. A mail
// becomes a task only when the owner presses its button.
import { Check, Plus, RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import type { Channel } from '../../services/dauobExternal';
import type { ExternalEvent } from '../../services/dauobInbox';
import { newMail, todayCalendar, type NewMail, type TodayCalendar } from '../../services/morningCalendar';
import type { Contract, Invoice } from '../../types/business';
import type { Task, TaskInput } from '../../types/task';
import { Badge, BandsLoader, IconDauob } from '../../ui';
import { formatMoney, formatTime, moneyDir } from '../../utils/format';
import { useGoogleLink } from '../settings/useGoogleLink';
import { periodOfDay, type AttentionItem } from './homeModel';
import { calendarAppointments, mailForTasks, mailTaskAdded, mailTaskInput, mergeAppointments, MORNING_ROWS, newMessages, overdueItems, taskAppointments, type MailForTask } from './morningModel';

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
  /** To put mail from known clients first and link its task. */
  contracts?: Contract[];
  invoices?: Invoice[];
  /** Adds one task; resolves to its id, or null when it was not saved. */
  onAddTask?: (input: TaskInput) => Promise<string | null>;
  onOpenInvoice: (id: string) => void;
  onOpenNotifications: () => void;
}

// Figma has no Home summary frame: built from its «ملخص اليوم» counters (233:3270), the «يحتاج انتباهك» rows
// (4:267) and Dauob's card measures (radius 24, padding 24, pill buttons). Neutral card: Home already has
// its orange one and its black one.
const textButton =
  'daab-focus-ring inline-flex min-h-[var(--size-control)] shrink-0 items-center gap-[var(--space-2)] rounded-pill px-[var(--space-3)] font-body text-[13px] font-medium text-brand-text hover:bg-surface disabled:opacity-60';
const note = 'py-[var(--space-1)] font-body text-[13px] leading-[1.7] text-ink-muted';

function Stat({ value, label }: { value: ReactNode; label: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-[6px] rounded-[16px] bg-surface px-[var(--space-4)] py-[14px]">
      <span className="font-display text-[26px] font-semibold leading-none text-ink">{value}</span>
      <span className="font-body text-[13px] text-ink-muted">{label}</span>
    </div>
  );
}

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-[var(--space-1)]">
      <div className="flex min-h-[var(--size-control)] items-center justify-between gap-[var(--space-3)]">
        <h3 className="font-display text-[15px] font-semibold text-ink">{title}</h3>
        {action}
      </div>
      {children}
    </div>
  );
}

function Row({ main, sub, end }: { main: ReactNode; sub?: ReactNode; end?: ReactNode }) {
  return (
    <span className="flex w-full min-w-0 items-center justify-between gap-[var(--space-3)] py-[10px]">
      <span className="flex min-w-0 flex-col gap-[2px]">
        <span className="break-words font-body text-[14px] font-medium text-ink" dir="auto">{main}</span>
        {sub && <span className="break-words font-body text-[12px] text-ink-muted" dir="auto">{sub}</span>}
      </span>
      {end}
    </span>
  );
}

const list = 'flex flex-col [&>li]:border-b [&>li]:border-line [&>li:last-child]:border-b-0';

/** What was read last, per account and kind, so coming back to Home within a few minutes reads nothing. */
const KEEP_MS = 5 * 60_000;
const lastRead = new Map<string, { at: number; found: unknown }>();

/** One thing read from Google: once when `auto` turns true, again on refresh. A failure is not kept. */
function useGoogleRead<T extends object>(key: string | null, auto: boolean, read: () => Promise<T>) {
  const kept = key ? lastRead.get(key) : undefined;
  const fresh = kept && Date.now() - kept.at < KEEP_MS ? (kept.found as T) : null;
  const [found, setFound] = useState<T | null>(fresh);
  const [busy, setBusy] = useState(false);
  const started = useRef(fresh !== null);
  const run = async () => {
    setBusy(true);
    const answer = await read();
    if (key && !('error' in answer)) lastRead.set(key, { at: Date.now(), found: answer });
    setFound(answer);
    setBusy(false);
  };
  useEffect(() => {
    if (!auto || started.current) return;
    started.current = true;
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per mount, when the connection is known
  }, [auto]);
  return { found, busy, run };
}

export function MorningCard({ ownerKey, now, tasks, attention, events = [], clearedEvents = [], channels = [], excluded, contracts = [], invoices = [], onAddTask, onOpenInvoice, onOpenNotifications }: MorningCardProps) {
  const { t, lang } = useLanguage();
  const M = t.dashboard.morning;
  const account = ownerKey && ownerKey !== 'guest' ? ownerKey : null;
  const google = useGoogleLink(account).status;
  const status = typeof google === 'object' ? google : null;
  const mail = useGoogleRead<NewMail>(account && `${account}:mail`, status?.gmail.connected === true, () => newMail(excluded));
  const calendar = useGoogleRead<TodayCalendar>(account && `${account}:calendar`, status?.calendar.connected === true, () => todayCalendar(new Date()));
  const [adding, setAdding] = useState<string | null>(null);
  const addTask = async (m: MailForTask) => {
    if (!onAddTask) return;
    setAdding(m.id);
    await onAddTask(mailTaskInput(m, new Date(), M.mail.taskTitle));
    setAdding(null);
  };

  const messages = newMessages(events, clearedEvents, now);
  const overdue = overdueItems(attention);
  const answered = calendar.found && 'events' in calendar.found ? calendar.found : null;
  const appointments = mergeAppointments(taskAppointments(tasks, now), calendarAppointments(answered?.events ?? []));
  const unread = mail.found && 'mails' in mail.found ? mail.found : null;
  const sorted = unread ? mailForTasks(unread.mails, contracts, invoices) : [];
  const more = (total: number) => total > MORNING_ROWS && <p className={note}>{M.more(total - MORNING_ROWS)}</p>;

  const googleButton = (label: string, request: { busy: boolean; run: () => void }) => (
    <button type="button" className={textButton} disabled={request.busy} onClick={() => void request.run()}>
      {request.busy ? <BandsLoader size={14} /> : <RefreshCw size={15} strokeWidth={1.8} aria-hidden="true" />}
      {label}
    </button>
  );
  // While the first read runs, the section shows Daab Bands instead of a button nobody needs to press.
  const reading = <span role="status" aria-label={M.reading} className="inline-flex py-[var(--space-2)]"><BandsLoader size={20} /></span>;

  const mailTaskButton = (m: MailForTask) =>
    mailTaskAdded(m, tasks, now, M.mail.taskTitle) ? (
      <span className="inline-flex shrink-0 items-center gap-[6px] font-body text-[12px] text-ink-muted">
        <Check size={14} strokeWidth={2} aria-hidden="true" />
        {M.mail.added}
      </span>
    ) : (
      onAddTask && (
        <button
          type="button"
          disabled={adding !== null}
          onClick={() => void addTask(m)}
          className="daab-focus-ring inline-flex min-h-[var(--size-control)] shrink-0 items-center gap-[6px] rounded-pill border border-ink px-[14px] font-body text-[13px] font-medium text-ink transition-opacity hover:opacity-80 disabled:opacity-50 motion-reduce:transition-none"
        >
          {adding === m.id ? <BandsLoader size={14} /> : <Plus size={15} strokeWidth={1.8} aria-hidden="true" />}
          {M.mail.addTask}
        </button>
      )
    );

  const gmailOn = status?.gmail.connected === true;
  const calendarOn = status?.calendar.connected === true;
  const showMessages = channels.length > 0 || messages.items.length > 0;
  const mailCount = gmailOn && unread ? unread.mails.length : null;
  const mailColumn = showMessages || gmailOn || status?.available === true;
  const mailStat = mailCount === null ? '–' : unread?.full ? `${mailCount}+` : mailCount;

  return (
    <section aria-labelledby="home-morning-title" className="flex min-w-0 flex-col gap-[var(--space-5)] rounded-card bg-surface-raised p-[var(--space-5)] min-[600px]:p-[var(--space-6)]">
      <div className="flex flex-col gap-[var(--space-2)]">
        <h2 id="home-morning-title" className="flex items-center gap-[10px] font-display text-[20px] font-semibold text-ink">
          <IconDauob />
          {M.title(periodOfDay(now) === 'morning')}
        </h2>
        <p aria-live="polite" className="font-body text-[15px] leading-[1.7] text-ink-muted">
          {M.lead({ mail: mailCount, overdue: overdue.length, appointments: appointments.length })}
        </p>
      </div>

      <div className="grid grid-cols-3 gap-[var(--space-2)] min-[600px]:gap-[var(--space-3)]">
        <Stat value={mailStat} label={M.mail.title} />
        <Stat value={overdue.length} label={M.overdue.title} />
        <Stat value={appointments.length} label={M.appointments.title} />
      </div>

      <div className={`grid gap-[var(--space-5)] min-[1200px]:gap-[var(--space-8)] ${mailColumn ? 'min-[1200px]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]' : ''}`}>
        {mailColumn && <div className="flex min-w-0 flex-col gap-[var(--space-5)]">
          {showMessages && (
            <Section title={M.messages.title} action={messages.items.length > 0 && <button type="button" className={textButton} onClick={onOpenNotifications}>{M.messages.open}</button>}>
              {messages.items.length === 0 ? (
                <p className={note}>{M.messages.none}</p>
              ) : (
                <>
                  {messages.waiting > 0 && <p className="font-body text-[13px] font-medium text-brand-text">{M.messages.waiting(messages.waiting)}</p>}
                  <ul className={list}>
                    {messages.items.slice(0, MORNING_ROWS).map((e) => (
                      <li key={e.id}>
                        <Row main={t.notifications.brief.heading[e.kind](e.contact)} sub={`${t.notifications.brief.channel[e.channel]} · ${formatTime(e.at, lang)}`} />
                      </li>
                    ))}
                  </ul>
                  {more(messages.items.length)}
                </>
              )}
            </Section>
          )}

          {(gmailOn || status?.available) && <Section title={M.mail.title} action={gmailOn && (unread || !mail.busy) && googleButton(M.mail.refresh, mail)}>
            {!gmailOn ? (
              <p className={note}>{M.mail.notConnected}</p>
            ) : unread ? (
              <div aria-live="polite">
                {unread.mails.length === 0 ? (
                  <p className={note}>{M.mail.none}</p>
                ) : (
                  <ul className={list}>
                    {sorted.slice(0, MORNING_ROWS).map((m) => (
                      <li key={m.id}>
                        <Row
                          main={
                            <span className="inline-flex flex-wrap items-center gap-[var(--space-2)]">
                              {m.from}
                              {m.link && <Badge status="due">{M.mail.client}</Badge>}
                            </span>
                          }
                          sub={m.subject || M.mail.noSubject}
                          end={mailTaskButton(m)}
                        />
                      </li>
                    ))}
                  </ul>
                )}
                {more(sorted.length)}
              </div>
            ) : mail.busy ? (
              reading
            ) : (
              mail.found && 'error' in mail.found && <p role="status" className={note}>{M.mail[mail.found.error]}</p>
            )}
          </Section>}
        </div>}

        {/* Side by side when there is no mail column, stacked beside it when there is. */}
        <div className={`grid min-w-0 gap-[var(--space-5)] ${mailColumn ? '' : 'min-[900px]:grid-cols-2 min-[900px]:gap-[var(--space-8)]'}`}>
          <Section title={M.overdue.title}>
            {overdue.length === 0 ? (
              <p className={note}>{M.overdue.none}</p>
            ) : (
              <ul className={list}>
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

          <Section title={M.appointments.title} action={calendarOn && (calendar.found || !calendar.busy) && googleButton(M.appointments.refresh, calendar)}>
            {calendarOn && calendar.busy && !calendar.found ? (
              reading
            ) : appointments.length === 0 ? (
              <p className={note}>{answered ? M.appointments.empty : M.appointments.none}</p>
            ) : (
              // Every one of today's: an appointment left out is one missed.
              <ul className={list}>
                {appointments.map((a) => (
                  <li key={a.key}>
                    <Row main={a.title || M.appointments.noTitle} sub={`${a.at ? formatTime(a.at, lang) : M.appointments.allDay} · ${M.appointments[a.source]}`} />
                  </li>
                ))}
              </ul>
            )}
            {answered?.more && <p className={note}>{M.appointments.hasMore}</p>}
            {calendar.found && 'error' in calendar.found && <p role="status" className={note}>{M.appointments[calendar.found.error]}</p>}
            {status?.available && !calendarOn && <p className={note}>{M.appointments.notConnected}</p>}
          </Section>
        </div>
      </div>

      {(gmailOn || calendarOn) && <p className="border-t border-line pt-[var(--space-4)] font-body text-[12px] text-ink-muted">{M.googleNote}</p>}
    </section>
  );
}
