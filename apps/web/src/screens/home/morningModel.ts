// Dauob's morning summary on Home: client messages, overdue invoices and today's appointments. Worked out
// from the account's own records; the calendar is added only when the owner asks for it.
import { NEEDS_OWNER, type ExternalEvent } from '../../services/dauobInbox';
import type { Task } from '../../types/task';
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
export const mergeAppointments = (...lists: Appointment[][]) => lists.flat().sort((a, b) => (a.at?.getTime() ?? 0) - (b.at?.getTime() ?? 0));
