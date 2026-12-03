// Invoices list maths for Figma «05 — الفواتير» / «M09». Pure and tested.
import type { Invoice } from '../../types/business';
import { netTotal } from '../../utils/invoiceAdjustments';
import { daysBetween, invoiceRemaining, isOpenInvoice, primaryCurrency } from '../home/homeModel';

/** How the list groups an invoice: the three Figma statuses, plus drafts / cancelled ones. */
export type InvoiceBucket = 'overdue' | 'due' | 'paid' | 'other';
export type InvoiceFilter = 'all' | 'overdue' | 'due' | 'paid';

/** Days past the due date (0 when not overdue). */
export function daysOverdue(inv: Invoice, todayIso: string): number {
  const d = daysBetween(todayIso, inv.dueDate);
  return d === null ? 0 : Math.max(0, -d);
}

export function invoiceBucket(inv: Invoice, todayIso: string): InvoiceBucket {
  if (inv.status === 'paid') return 'paid';
  if (!isOpenInvoice(inv)) return 'other';
  return inv.status === 'overdue' || daysOverdue(inv, todayIso) > 0 ? 'overdue' : 'due';
}

/** Money already received on an invoice (full total once paid). */
export function collected(inv: Invoice): number {
  if (inv.status === 'paid') return netTotal(inv);
  if (inv.status === 'cancelled' || inv.status === 'draft') return 0;
  const fromHistory = inv.paymentHistory.reduce((s, p) => s + p.amount, 0);
  return Math.min(netTotal(inv), inv.amountPaid ?? fromHistory);
}

/** Date of the last payment, falling back to the last update for invoices marked paid by hand. */
export function paidOn(inv: Invoice): string {
  const dates = inv.paymentHistory.map((p) => p.date.slice(0, 10)).sort();
  return dates.length ? dates[dates.length - 1] : inv.updatedAt.slice(0, 10);
}

export interface InvoiceSummary {
  count: number;
  /** Amounts are summed only in this (most common) currency. */
  currency: string;
  counts: Record<InvoiceFilter, number>;
  paid: { amount: number; count: number };
  due: { amount: number; count: number; nextDue: string | null };
  overdue: { amount: number; count: number; oldestDays: number };
  /** Collected ÷ (collected + still owed), 0–100; null when there is nothing to collect. */
  collectionRate: number | null;
}

export function summarizeInvoices(invoices: Invoice[], todayIso: string): InvoiceSummary {
  const currency = primaryCurrency(invoices);
  const s: InvoiceSummary = {
    count: invoices.length,
    currency,
    counts: { all: invoices.length, overdue: 0, due: 0, paid: 0 },
    paid: { amount: 0, count: 0 },
    due: { amount: 0, count: 0, nextDue: null },
    overdue: { amount: 0, count: 0, oldestDays: 0 },
    collectionRate: null,
  };
  let received = 0;
  let owed = 0;
  for (const inv of invoices) {
    const bucket = invoiceBucket(inv, todayIso);
    if (bucket === 'other') continue;
    s.counts[bucket] += 1;
    if (inv.currency !== currency) continue;
    received += collected(inv);
    if (bucket === 'paid') {
      s.paid.amount += netTotal(inv);
      continue;
    }
    const remaining = invoiceRemaining(inv);
    owed += remaining;
    if (bucket === 'due') {
      s.due.amount += remaining;
      if (!s.due.nextDue || inv.dueDate < s.due.nextDue) s.due.nextDue = inv.dueDate;
    } else {
      s.overdue.amount += remaining;
      s.overdue.oldestDays = Math.max(s.overdue.oldestDays, daysOverdue(inv, todayIso));
    }
  }
  s.paid.count = s.counts.paid;
  s.due.count = s.counts.due;
  s.overdue.count = s.counts.overdue;
  s.collectionRate = received + owed > 0 ? Math.round((received / (received + owed)) * 100) : null;
  return s;
}

const ORDER: Record<InvoiceBucket, number> = { overdue: 0, due: 1, paid: 2, other: 3 };

/**
 * Figma order: overdue (oldest first) → due (soonest first) → paid (latest due date first) → drafts / cancelled.
 */
export function sortInvoices(invoices: Invoice[], todayIso: string): Invoice[] {
  return [...invoices].sort((a, b) => {
    const ba = invoiceBucket(a, todayIso);
    const bb = invoiceBucket(b, todayIso);
    if (ba !== bb) return ORDER[ba] - ORDER[bb];
    if (ba === 'overdue' || ba === 'due') return a.dueDate.localeCompare(b.dueDate);
    return b.dueDate.localeCompare(a.dueDate);
  });
}

export function filterInvoices(invoices: Invoice[], filter: InvoiceFilter, todayIso: string, query = ''): Invoice[] {
  const q = query.trim().toLowerCase();
  return sortInvoices(
    invoices.filter((inv) => {
      if (filter !== 'all' && invoiceBucket(inv, todayIso) !== filter) return false;
      if (!q) return true;
      return inv.invoiceNumber.toLowerCase().includes(q) || inv.client.name.toLowerCase().includes(q);
    }),
    todayIso,
  );
}

/** Overdue invoices Dauob can draft reminders for, oldest first. */
export const reminderQueue = (invoices: Invoice[], todayIso: string) => filterInvoices(invoices, 'overdue', todayIso);
