// What to start with today, worked out from dates and dues. The system does the ordering, not the model.
import type { Contract, Invoice } from '../../types/business';
import type { Task } from '../../types/task';
import { daysBetween, invoiceRemaining, isOpenInvoice, isoDay } from './homeModel';

export type PlanStep =
  | { kind: 'task'; id: string; title: string; daysLate: number; priority: Task['priority']; dueTime: string | null }
  | { kind: 'invoice'; id: string; invoiceNumber: string; client: string; daysLate: number; amount: number; currency: string }
  | { kind: 'contract'; id: string; title: string; party: string; days: number };

export const PLAN_STEPS = 5;
const RANK = { high: 0, medium: 1, low: 2 } as const;

/**
 * Order: today's high-priority and late tasks, late or due invoices, the other tasks of today, then
 * contracts ending soon.
 */
export function planDay(records: { tasks: Task[]; contracts: Contract[]; invoices: Invoice[] }, now: Date, endingDays: number): PlanStep[] {
  const today = isoDay(now);
  const tasks = records.tasks
    .filter((t) => !t.completed && t.dueDate !== null && t.dueDate.slice(0, 10) <= today)
    .map((t) => ({ t, late: -(daysBetween(today, t.dueDate) ?? 0) }))
    .sort((a, b) => RANK[a.t.priority] - RANK[b.t.priority] || b.late - a.late || (a.t.dueTime ?? '24').localeCompare(b.t.dueTime ?? '24'));
  const step = ({ t, late }: (typeof tasks)[number]): PlanStep => ({ kind: 'task', id: t.id, title: t.title, daysLate: late, priority: t.priority, dueTime: t.dueTime ?? null });
  const urgent = tasks.filter(({ t, late }) => late > 0 || t.priority === 'high');
  const rest = tasks.filter((x) => !urgent.includes(x));

  const invoices: PlanStep[] = records.invoices
    .filter(isOpenInvoice)
    .map((inv) => ({ inv, late: -(daysBetween(today, inv.dueDate) ?? 0) }))
    .filter(({ late }) => late >= 0)
    .sort((a, b) => b.late - a.late)
    .map(({ inv, late }) => ({ kind: 'invoice', id: inv.id, invoiceNumber: inv.invoiceNumber, client: inv.client.name, daysLate: late, amount: invoiceRemaining(inv), currency: inv.currency }));

  const contracts: PlanStep[] = records.contracts
    .filter((c) => c.status === 'active' || c.status === 'under_review')
    .map((c) => ({ c, days: daysBetween(today, c.endDate ?? null) }))
    .filter((x): x is { c: Contract; days: number } => x.days !== null && x.days >= 0 && x.days <= endingDays)
    .sort((a, b) => a.days - b.days)
    .map(({ c, days }) => ({ kind: 'contract', id: c.id, title: c.title, party: c.secondParty.name, days }));

  return [...urgent.map(step), ...invoices, ...rest.map(step), ...contracts].slice(0, PLAN_STEPS);
}
