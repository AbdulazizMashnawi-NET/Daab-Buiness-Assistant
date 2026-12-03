// Pure calculations for the Home dashboard (Figma «01 — الرئيسية»). Everything here is derived
// from the user's real tasks, contracts and invoices; nothing is invented. Kept free of React so
// it can be unit-tested with node:test (see homeModel.test.ts).
import type { Contract, Invoice } from '../../types/business';
import type { Task } from '../../types/task';
import { balanceOf, netTotal } from '../../utils/invoiceAdjustments';

const DAY_MS = 86_400_000;

/** Local calendar date as YYYY-MM-DD. */
export function isoDay(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Part of the day for the greeting («صباح الخير» / «مساء الخير»). */
export function periodOfDay(now: Date): 'morning' | 'afternoon' | 'evening' {
  const h = now.getHours();
  return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
}

/** Whole days from `today` to an ISO date (negative = in the past). */
export function daysBetween(todayIso: string, iso: string | null | undefined): number | null {
  if (!iso) return null;
  const [y1, m1, d1] = todayIso.split('-').map(Number);
  const [y2, m2, d2] = iso.slice(0, 10).split('-').map(Number);
  if (!y2 || !m2 || !d2) return null;
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / DAY_MS);
}

export const isOpenInvoice = (inv: Invoice) => inv.status === 'pending' || inv.status === 'partially_paid' || inv.status === 'overdue';

export function invoiceRemaining(inv: Invoice): number {
  if (typeof inv.remainingBalance === 'number') return Math.max(0, inv.remainingBalance);
  return balanceOf(inv);
}

/** Most common invoice currency; totals are only summed in this currency. */
export function primaryCurrency(invoices: Invoice[]): string {
  const counts = new Map<string, number>();
  for (const inv of invoices) counts.set(inv.currency, (counts.get(inv.currency) ?? 0) + 1);
  let best = 'SAR';
  let bestCount = 0;
  for (const [currency, count] of counts) {
    if (count > bestCount) {
      best = currency;
      bestCount = count;
    }
  }
  return best;
}

export interface MonthIncome {
  /** YYYY-MM */
  key: string;
  /** First day of the month, for formatting the label. */
  date: Date;
  amount: number;
}

export type AttentionDetail =
  | { kind: 'overdueBy'; days: number }
  | { kind: 'dueToday' }
  | { kind: 'dueIn'; days: number }
  | { kind: 'endsOn'; date: string }
  | { kind: 'paidAgo'; days: number };

export interface AttentionItem {
  type: 'invoice' | 'contract';
  id: string;
  status: 'overdue' | 'due' | 'paid';
  amount: number;
  currency: string;
  /** e.g. invoice number or contract title */
  title: string;
  /** client or counterparty name */
  party: string;
  detail: AttentionDetail;
}

export interface ReminderSuggestion {
  invoiceId: string;
  invoiceNumber: string;
  client: string;
  clientEmail?: string;
  daysOverdue: number;
  amount: number;
  currency: string;
  dueDate: string;
}

export interface HomeModel {
  currency: string;
  tasksToday: number;
  urgentToday: number;
  unpaidTotal: number;
  unpaidCount: number;
  overdueCount: number;
  monthIncome: number;
  /** Percent change vs last month; null when last month had no income. */
  incomeChangePct: number | null;
  contractsEndingSoon: number;
  nearestContractDays: number | null;
  income: MonthIncome[];
  monthInvoices: { paid: number; total: number; remainingCount: number; remainingAmount: number };
  attention: AttentionItem[];
  suggestions: ReminderSuggestion[];
}

const ENDING_SOON_DAYS = 30;
const DUE_SOON_DAYS = 7;
const RECENT_PAID_DAYS = 3;

function paymentEvents(inv: Invoice): { date: string; amount: number }[] {
  if (inv.paymentHistory?.length) return inv.paymentHistory.map((p) => ({ date: p.date, amount: p.amount }));
  // Paid without a recorded payment: count the full total on the day it was last updated.
  if (inv.status === 'paid') return [{ date: inv.updatedAt, amount: netTotal(inv) }];
  return [];
}

export function buildHomeModel(tasks: Task[], contracts: Contract[], invoices: Invoice[], now: Date): HomeModel {
  const today = isoDay(now);
  const currency = primaryCurrency(invoices);
  const inCurrency = invoices.filter((inv) => inv.currency === currency);

  // Tasks
  const dueToday = tasks.filter((t) => !t.completed && t.dueDate === today);

  // Unpaid / overdue invoices
  const open = inCurrency.filter(isOpenInvoice);
  const overdue = open
    .map((inv) => ({ inv, days: -(daysBetween(today, inv.dueDate) ?? 0) }))
    .filter(({ inv, days }) => inv.status === 'overdue' || days > 0)
    .sort((a, b) => b.days - a.days);

  // Income: last six calendar months including this one
  const income: MonthIncome[] = [];
  for (let i = 5; i >= 0; i--) {
    const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
    income.push({ key: isoDay(date).slice(0, 7), date, amount: 0 });
  }
  const byKey = new Map(income.map((m) => [m.key, m]));
  for (const inv of inCurrency) {
    for (const event of paymentEvents(inv)) {
      const bucket = byKey.get(event.date.slice(0, 7));
      if (bucket) bucket.amount += event.amount;
    }
  }
  const monthIncome = income[5].amount;
  const lastMonth = income[4].amount;
  const incomeChangePct = lastMonth > 0 ? Math.round(((monthIncome - lastMonth) / lastMonth) * 100) : null;

  // Contracts ending soon
  const ending = contracts
    .filter((c) => c.status === 'active' || c.status === 'under_review')
    .map((c) => ({ c, days: daysBetween(today, c.endDate ?? null) }))
    .filter((x): x is { c: Contract; days: number } => x.days !== null && x.days >= 0 && x.days <= ENDING_SOON_DAYS)
    .sort((a, b) => a.days - b.days);

  // This month's invoices (issued this month, excluding drafts and cancelled)
  const thisMonth = income[5].key;
  const monthly = inCurrency.filter((inv) => inv.issueDate.slice(0, 7) === thisMonth && inv.status !== 'draft' && inv.status !== 'cancelled');
  const monthlyOpen = monthly.filter(isOpenInvoice);

  // Needs attention: overdue → due soon → contracts ending → recently paid
  const attention: AttentionItem[] = [];
  for (const { inv, days } of overdue) {
    attention.push({
      type: 'invoice', id: inv.id, status: 'overdue', amount: invoiceRemaining(inv), currency,
      title: inv.invoiceNumber, party: inv.client.name, detail: { kind: 'overdueBy', days: Math.max(days, 1) },
    });
  }
  const dueSoon = open
    .map((inv) => ({ inv, days: daysBetween(today, inv.dueDate) }))
    .filter((x): x is { inv: Invoice; days: number } => x.days !== null && x.days >= 0 && x.days <= DUE_SOON_DAYS && x.inv.status !== 'overdue')
    .sort((a, b) => a.days - b.days);
  for (const { inv, days } of dueSoon) {
    attention.push({
      type: 'invoice', id: inv.id, status: 'due', amount: invoiceRemaining(inv), currency,
      title: inv.invoiceNumber, party: inv.client.name, detail: days === 0 ? { kind: 'dueToday' } : { kind: 'dueIn', days },
    });
  }
  for (const { c } of ending) {
    attention.push({
      type: 'contract', id: c.id, status: 'due', amount: c.financialTerms.totalValue, currency: c.financialTerms.currency,
      title: c.title, party: c.secondParty.name, detail: { kind: 'endsOn', date: c.endDate as string },
    });
  }
  const recentlyPaid = inCurrency
    .filter((inv) => inv.status === 'paid')
    .map((inv) => {
      const events = paymentEvents(inv);
      const last = events.length ? events[events.length - 1].date : inv.updatedAt;
      return { inv, days: -(daysBetween(today, last) ?? 99) };
    })
    .filter(({ days }) => days >= 0 && days <= RECENT_PAID_DAYS)
    .sort((a, b) => a.days - b.days);
  for (const { inv, days } of recentlyPaid) {
    attention.push({
      type: 'invoice', id: inv.id, status: 'paid', amount: netTotal(inv), currency,
      title: inv.invoiceNumber, party: inv.client.name, detail: { kind: 'paidAgo', days },
    });
  }

  return {
    currency,
    tasksToday: dueToday.length,
    urgentToday: dueToday.filter((t) => t.priority === 'high').length,
    unpaidTotal: open.reduce((sum, inv) => sum + invoiceRemaining(inv), 0),
    unpaidCount: open.length,
    overdueCount: overdue.length,
    monthIncome,
    incomeChangePct,
    contractsEndingSoon: ending.length,
    nearestContractDays: ending.length ? ending[0].days : null,
    income,
    monthInvoices: {
      paid: monthly.filter((inv) => inv.status === 'paid').length,
      total: monthly.length,
      remainingCount: monthlyOpen.length,
      remainingAmount: monthlyOpen.reduce((sum, inv) => sum + invoiceRemaining(inv), 0),
    },
    attention,
    suggestions: overdue.map(({ inv, days }) => ({
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      client: inv.client.name,
      clientEmail: inv.client.email,
      daysOverdue: Math.max(days, 1),
      amount: invoiceRemaining(inv),
      currency,
      dueDate: inv.dueDate,
    })),
  };
}
