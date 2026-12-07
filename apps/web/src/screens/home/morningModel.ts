// Dauob's morning summary on Home: client messages, overdue invoices and today's appointments. Worked out
// from the account's own records; the calendar is added only when the owner asks for it.
import { NEEDS_OWNER, type ExternalEvent } from '../../services/dauobInbox';
import type { UnreadMail } from '../../services/morningCalendar';
import type { Contract, Invoice } from '../../types/business';
import type { Task, TaskInput, TaskLink } from '../../types/task';
import { isoDay, type AttentionItem } from './homeModel';

export const MORNING_ROWS = 3;
const NEW_MS = 24 * 60 * 60 * 1000;

export interface Appointment {
  key: string;
  title: string;
  /** Null for a calendar entry that lasts the day. */
  at: Date | null;
  source: 'task' | 'calendar';
}

/** One calendar entry as Daab's server returns it. */
export interface CalendarRow {
  title: string;
  /** ISO date-time, or YYYY-MM-DD when it lasts the day. */
  start: string;
  allDay: boolean;
}

/**
 * Messages not yet handled that arrived in the last day, and older ones still waiting for the owner.
 * Those waiting come first, then the newest.
 */
export function newMessages(events: ExternalEvent[], cleared: string[], now: Date): { items: ExternalEvent[]; waiting: number } {
  const waits = (e: ExternalEvent) => NEEDS_OWNER.has(e.kind);
  const items = events
    .filter((e) => !cleared.includes(e.id) && (waits(e) || now.getTime() - Date.parse(e.at) < NEW_MS))
    .sort((a, b) => Number(waits(b)) - Number(waits(a)) || b.at.localeCompare(a.at));
  return { items, waiting: items.filter(waits).length };
}

/** The overdue invoices among what Home already lists as needing attention. */
export const overdueItems = (attention: AttentionItem[]) => attention.filter((item) => item.type === 'invoice' && item.status === 'overdue');

/** Tasks of today that have an hour. */
export function taskAppointments(tasks: Task[], now: Date): Appointment[] {
  const today = isoDay(now);
  return tasks
    .filter((t) => !t.completed && t.dueDate?.slice(0, 10) === today && t.dueTime)
    .map((t) => ({ key: `t-${t.id}`, title: t.title, at: new Date(`${today}T${t.dueTime}`), source: 'task' as const }));
}

export function calendarAppointments(rows: CalendarRow[]): Appointment[] {
  return rows.map((row, i) => {
    const at = row.allDay ? null : new Date(row.start);
    return { key: `c-${i}-${row.start}`, title: row.title, at: at && !Number.isNaN(at.getTime()) ? at : null, source: 'calendar' as const };
  });
}

/** Whole-day entries first, then by the hour. */
/** A mail with the contract or invoice whose client sent it, when the sender's name is in the records. */
export interface MailForTask extends UnreadMail {
  link: TaskLink | null;
}

const sameName = (name: string) => name.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();

/** Unread mail with clients from the records first (an invoice's client, a contract's second party). By
 * name only: the server shows the sender's name, not the address. No model reads the mail. */
export function mailForTasks(mails: UnreadMail[], contracts: Contract[], invoices: Invoice[]): MailForTask[] {
  const clients = new Map<string, TaskLink>();
  for (const i of invoices) if (i.client?.name) clients.set(sameName(i.client.name), { type: 'invoice', id: i.id, label: i.client.name });
  // A contract wins over an invoice for the same client: it is the wider relationship.
  for (const c of contracts) if (c.secondParty?.name) clients.set(sameName(c.secondParty.name), { type: 'contract', id: c.id, label: c.secondParty.name });
  const linked = mails.map((m) => ({ ...m, link: clients.get(sameName(m.from)) ?? null }));
  return [...linked.filter((m) => m.link), ...linked.filter((m) => !m.link)];
}

type MailTitle = (from: string, subject: string) => string;

/** The task one tap adds for a mail: reply to it today. */
export function mailTaskInput(mail: MailForTask, now: Date, title: MailTitle): TaskInput {
  return { title: title(mail.from, mail.subject).slice(0, 200), priority: 'medium', dueDate: isoDay(now), dueTime: null, category: 'work', link: mail.link };
}

/** Whether that task is already on his list, so a second tap adds nothing. */
export const mailTaskAdded = (mail: MailForTask, tasks: Task[], now: Date, title: MailTitle) => {
  const wanted = mailTaskInput(mail, now, title).title;
  return tasks.some((t) => t.title === wanted);
};

export const mergeAppointments =(...lists: Appointment[][]) => lists.flat().sort((a, b) => (a.at?.getTime() ?? 0) - (b.at?.getTime() ?? 0));
