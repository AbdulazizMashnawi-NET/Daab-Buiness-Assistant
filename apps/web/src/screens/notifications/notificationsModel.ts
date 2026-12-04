// Pure logic for the Notifications page (Figma «14 — الإشعارات» / «M16»). Every notification is
// derived from the user's real tasks, invoices, contracts and Dauob's activity log; nothing is
// invented and nothing is sent anywhere. Read / dismissed / snoozed state and the alert toggles are
// kept on this device (see useNotificationState). Kept free of React so it can be tested with node:test.
import type { Contract, Invoice } from '../../types/business';
import type { Task } from '../../types/task';
import type { DauobActivity } from '../../hooks/useDauobActivity';
import { hasOptedOut, reminderState, type ReachRules, type ReminderState } from '../dauob/clientReach';
import { dailySummary } from '../dauob/dauobModel';
import { daysBetween, invoiceRemaining, isOpenInvoice, isoDay } from '../home/homeModel';
import { netTotal } from '../../utils/invoiceAdjustments';

/** Contracts show up this many days before they end (Figma: «قبل انتهاء العقد بأسبوع»). */
export const CONTRACT_NOTICE_DAYS = 7;
/** Task reminders show up this long before the due time. */
export const TASK_NOTICE_MINUTES = 60;
/** Payments and Dauob activity older than this are left out. */
export const RECENT_DAYS = 7;
/** This many overdue tasks are reported together as piling up. */
export const BACKLOG_TASKS = 5;

export type NotificationCategory = 'tasks' | 'contracts' | 'invoices';
export type NotificationGroup = 'today' | 'yesterday' | 'week' | 'earlier';

export type NotificationKind =
  | { kind: 'dailySummary'; tasks: number; invoices: number; drafts: number }
  | { kind: 'invoiceOverdue'; reminder: ReminderState; invoiceId: string; invoiceNumber: string; client: string; days: number; amount: number; currency: string }
  | { kind: 'contractEnding'; contractId: string; title: string; party: string; days: number; endDate: string }
  | { kind: 'noticeDeadline'; contractId: string; title: string; party: string; email?: string; days: number; deadline: string; endDate: string }
  | { kind: 'taskBacklog'; count: number }
  | { kind: 'taskOverdue'; taskId: string; title: string; days: number }
  | { kind: 'taskDue'; taskId: string; title: string; dueTime: string | null }
  | { kind: 'paymentReceived'; invoiceId: string; invoiceNumber: string; client: string; amount: number; currency: string; full: boolean }
  | { kind: 'dauobActivity'; activity: DauobActivity };

export type AppNotification = NotificationKind & {
  /** Stable across renders and days, so read / dismissed state sticks. */
  id: string;
  category: NotificationCategory;
  /** When it happened: ISO date (YYYY-MM-DD) or full ISO timestamp. */
  at: string;
  /** False when only the day is known; the row then shows no clock time. */
  hasTime: boolean;
  /** Needs the user's decision (Figma «بانتظار موافقتك»): shows the action buttons. */
  needsApproval: boolean;
};

export interface NotificationState {
  read: string[];
  dismissed: string[];
  /** id → the day (YYYY-MM-DD) it was put off with «لاحقًا»; approval comes back the next day. */
  snoozed: Record<string, string>;
  alerts: Record<NotificationCategory, boolean>;
}

export const DEFAULT_NOTIFICATION_STATE: NotificationState = {
  read: [],
  dismissed: [],
  snoozed: {},
  alerts: { tasks: true, invoices: true, contracts: true },
};

const MINUTE_MS = 60_000;

function timeOn(iso: string, hhmm: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  const [h, min] = hhmm.split(':').map(Number);
  return new Date(y, m - 1, d, h, min);
}

/** Local timestamp without a zone suffix, so `new Date(at)` reads it back as local time. */
function localStamp(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${isoDay(date)}T${hh}:${mm}:00`;
}

function lastPayment(inv: Invoice): string {
  const history = inv.paymentHistory ?? [];
  return history.length ? history[history.length - 1].date : inv.updatedAt;
}

/** Every notification the records produce right now, newest first (before user state is applied). */
export function buildNotifications(tasks: Task[], contracts: Contract[], invoices: Invoice[], activity: DauobActivity[], now: Date, contractDays = CONTRACT_NOTICE_DAYS, reach: ReachRules = {}): AppNotification[] {
  const today = isoDay(now);
  const out: AppNotification[] = [];

  // The fixed daily notification: one for each day, counted again every time the list is rebuilt.
  if (tasks.length || contracts.length || invoices.length) {
    out.push({ kind: 'dailySummary', id: `daily-summary:${today}`, category: 'tasks', at: today, hasTime: false, needsApproval: false, ...dailySummary({ tasks, contracts, invoices }, now) });
  }

  // Overdue invoices: Dauob has a reminder ready on the Dauob page, sent only with approval.
  for (const inv of invoices) {
    if (!isOpenInvoice(inv)) continue;
    const days = -(daysBetween(today, inv.dueDate) ?? 0);
    if (inv.status !== 'overdue' && days <= 0) continue;
    // Without a draft to approve, the row only informs.
    const reminder = reminderState(inv, reach);
    out.push({
      kind: 'invoiceOverdue', reminder, id: `invoice-overdue:${inv.id}`, category: 'invoices', at: today, hasTime: false, needsApproval: reminder === 'ready',
      invoiceId: inv.id, invoiceNumber: inv.invoiceNumber, client: inv.client.name, days: Math.max(days, 1), amount: invoiceRemaining(inv), currency: inv.currency,
    });
  }

  // Contracts ending soon (as early as the owner chose): he decides whether to renew.
  for (const c of contracts) {
    if (c.status !== 'active' && c.status !== 'under_review') continue;
    const days = daysBetween(today, c.endDate ?? null);
    if (days === null || days < 0 || days > contractDays) continue;
    out.push({
      kind: 'contractEnding', id: `contract-ending:${c.id}`, category: 'contracts', at: today, hasTime: false, needsApproval: true,
      contractId: c.id, title: c.title, party: c.secondParty.name, days, endDate: c.endDate as string,
    });
  }

  // Contracts whose notice period closes within a week: after it, they can no longer be left to end.
  for (const c of contracts) {
    if (c.status !== 'active' || !c.endDate || !c.nonRenewalNoticeDays) continue;
    const toEnd = daysBetween(today, c.endDate);
    if (toEnd === null) continue;
    const days = toEnd - c.nonRenewalNoticeDays;
    if (days < 0 || days > CONTRACT_NOTICE_DAYS) continue;
    const [y, m, d] = c.endDate.split('-').map(Number);
    out.push({
      kind: 'noticeDeadline', id: `contract-notice:${c.id}`, category: 'contracts', at: today, hasTime: false, needsApproval: !hasOptedOut(reach.optedOut ?? [], { email: c.secondParty.email, phone: c.secondParty.phone }),
      contractId: c.id, title: c.title, party: c.secondParty.name, email: c.secondParty.email, days, endDate: c.endDate,
      deadline: isoDay(new Date(y, m - 1, d - c.nonRenewalNoticeDays)),
    });
  }

  const overdueTasks = tasks.filter((t) => !t.completed && t.dueDate !== null && t.dueDate < today).length;
  if (overdueTasks >= BACKLOG_TASKS) {
    out.push({ kind: 'taskBacklog', id: 'task-backlog', category: 'tasks', at: today, hasTime: false, needsApproval: false, count: overdueTasks });
  }

  for (const task of tasks) {
    if (task.completed || !task.dueDate) continue;
    const days = daysBetween(today, task.dueDate);
    if (days === null) continue;
    if (days < 0) {
      // Became overdue the day after it was due.
      const [y, m, d] = task.dueDate.split('-').map(Number);
      out.push({
        kind: 'taskOverdue', id: `task-overdue:${task.id}`, category: 'tasks', at: isoDay(new Date(y, m - 1, d + 1)), hasTime: false, needsApproval: false,
        taskId: task.id, title: task.title, days: -days,
      });
    } else if (days === 0) {
      // Due today: shows from an hour before its time (or all day when it has none).
      if (task.dueTime) {
        const notice = new Date(timeOn(today, task.dueTime).getTime() - TASK_NOTICE_MINUTES * MINUTE_MS);
        if (now < notice) continue;
        out.push({
          kind: 'taskDue', id: `task-due:${task.id}:${today}`, category: 'tasks', at: localStamp(notice), hasTime: true, needsApproval: false,
          taskId: task.id, title: task.title, dueTime: task.dueTime,
        });
      } else {
        out.push({
          kind: 'taskDue', id: `task-due:${task.id}:${today}`, category: 'tasks', at: today, hasTime: false, needsApproval: false,
          taskId: task.id, title: task.title, dueTime: null,
        });
      }
    }
  }

  // Payments received in the last week.
  for (const inv of invoices) {
    if (inv.status !== 'paid' && inv.status !== 'partially_paid') continue;
    const history = inv.paymentHistory ?? [];
    if (inv.status === 'partially_paid' && history.length === 0) continue;
    const when = lastPayment(inv);
    const ago = -(daysBetween(today, when) ?? 99);
    if (ago < 0 || ago > RECENT_DAYS) continue;
    const amount = history.length ? history[history.length - 1].amount : netTotal(inv);
    out.push({
      kind: 'paymentReceived', id: `payment:${inv.id}:${when.slice(0, 10)}`, category: 'invoices', at: when, hasTime: when.length > 10, needsApproval: false,
      invoiceId: inv.id, invoiceNumber: inv.invoiceNumber, client: inv.client.name, amount, currency: inv.currency, full: inv.status === 'paid',
    });
  }

  // Dauob filing or drafting contracts (the rest of its log lives on the Dauob page).
  for (const entry of activity) {
    if (entry.kind !== 'contractRead' && entry.kind !== 'contractDrafted' && entry.kind !== 'note') continue;
    const ago = -(daysBetween(today, isoDay(new Date(entry.at))) ?? 99);
    if (ago < 0 || ago > RECENT_DAYS) continue;
    out.push({ kind: 'dauobActivity', id: `activity:${entry.id}`, category: 'contracts', at: entry.at, hasTime: true, needsApproval: false, activity: entry });
  }

  return out.sort((a, b) => sortKey(b) - sortKey(a));
}

/** Approval items first within a day, then by time. Date-only items sort as the start of their day. */
function sortKey(n: AppNotification): number {
  const date = n.at.length > 10 ? new Date(n.at) : timeOn(n.at, '00:00');
  return date.getTime() + (n.needsApproval ? 86_399_000 : 0);
}

export function groupOf(at: string, now: Date): NotificationGroup {
  const day = at.length > 10 ? isoDay(new Date(at)) : at;
  const ago = -(daysBetween(isoDay(now), day) ?? 0);
  if (ago <= 0) return 'today';
  if (ago === 1) return 'yesterday';
  if (ago < 7) return 'week';
  return 'earlier';
}

export interface ViewItem {
  notification: AppNotification;
  unread: boolean;
  /** Approval buttons are shown (needs approval and not put off today). */
  awaiting: boolean;
}

export type NotificationFilter = 'all' | 'approval' | NotificationCategory;

export interface NotificationsView {
  groups: { group: NotificationGroup; items: ViewItem[] }[];
  unreadCount: number;
  awaitingCount: number;
  /** Awaiting items in the order they appear, for Dauob's summary. */
  awaiting: AppNotification[];
  /** Notifications after dismissals and alert toggles, before the filter chips. */
  total: number;
}

/** Applies the user's state (dismissed, alert toggles, read, snoozed) and the page filters. */
export function buildView(
  all: AppNotification[],
  state: NotificationState,
  filter: NotificationFilter,
  unreadOnly: boolean,
  now: Date,
): NotificationsView {
  const today = isoDay(now);
  const read = new Set(state.read);
  const dismissed = new Set(state.dismissed);
  const visible: ViewItem[] = all
    // The daily summary is always on: no toggle or dismissal hides it.
    .filter((n) => n.kind === 'dailySummary' || (!dismissed.has(n.id) && state.alerts[n.category] !== false))
    .map((n) => ({
      notification: n,
      unread: !read.has(n.id),
      awaiting: n.needsApproval && state.snoozed[n.id] !== today,
    }));

  const shown = visible.filter(({ notification: n, unread, awaiting }) => {
    if (unreadOnly && !unread) return false;
    if (filter === 'all') return true;
    if (filter === 'approval') return awaiting;
    return n.kind !== 'dailySummary' && n.category === filter;
  });

  const order: NotificationGroup[] = ['today', 'yesterday', 'week', 'earlier'];
  const groups = order
    .map((group) => ({ group, items: shown.filter((item) => groupOf(item.notification.at, now) === group) }))
    .filter((g) => g.items.length > 0);

  const awaiting = visible.filter((item) => item.awaiting).map((item) => item.notification);
  return {
    groups,
    unreadCount: visible.filter((item) => item.unread).length,
    awaitingCount: awaiting.length,
    awaiting,
    total: visible.length,
  };
}

/** Drops state for notifications that no longer exist so device storage doesn't grow forever. */
export function pruneState(state: NotificationState, ids: Set<string>, today: string): NotificationState {
  const snoozed: Record<string, string> = {};
  for (const [id, day] of Object.entries(state.snoozed)) if (ids.has(id) && day === today) snoozed[id] = day;
  return {
    ...state,
    read: state.read.filter((id) => ids.has(id)),
    dismissed: state.dismissed.filter((id) => ids.has(id)),
    snoozed,
  };
}
