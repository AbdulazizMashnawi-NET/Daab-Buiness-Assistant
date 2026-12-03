// An approved invoice is never rewritten: it is corrected by a credit note (less is owed) or a debit
// note (more is owed). The invoice keeps its own total; what is owed is worked out from the notes.
// Pure, and tested in invoiceAdjustments.test.ts. Shared with the Android app.
import type { Invoice, InvoiceAdjustment, InvoiceStatus } from '../types/business';
import { round2 } from './invoiceCalculations';

export type AdjustmentKind = InvoiceAdjustment['kind'];

type Money = Pick<Invoice, 'total' | 'amountPaid' | 'adjustments'>;

const noteTotal = (inv: Pick<Invoice, 'adjustments'>, kind: AdjustmentKind) => round2((inv.adjustments ?? []).filter((a) => a.kind === kind).reduce((sum, a) => sum + a.amount, 0));

/** What the invoice is worth after its notes. */
export const netTotal = (inv: Pick<Invoice, 'total' | 'adjustments'>) => round2(Math.max(0, inv.total + noteTotal(inv, 'debit') - noteTotal(inv, 'credit')));
export const balanceOf = (inv: Money, paid = inv.amountPaid ?? 0) => round2(Math.max(0, netTotal(inv) - paid));
/** Received beyond what is owed after a credit note: the owner owes it back to the client. */
export const overpaidOf = (inv: Money) => round2(Math.max(0, (inv.amountPaid ?? 0) - netTotal(inv)));

export const canAdjust = (inv: Pick<Invoice, 'status'>) => inv.status !== 'draft' && inv.status !== 'cancelled';

export type AdjustmentProblem = 'closed' | 'amount' | 'overCredit' | 'reason';

export function adjustmentProblem(inv: Invoice, kind: AdjustmentKind, amount: number, reason: string): AdjustmentProblem | null {
  if (!canAdjust(inv)) return 'closed';
  if (!Number.isFinite(amount) || round2(amount) <= 0 || amount > 100_000_000) return 'amount';
  if (kind === 'credit' && round2(amount) > netTotal(inv)) return 'overCredit';
  return reason.trim() ? null : 'reason';
}

const PREFIX: Record<AdjustmentKind, string> = { credit: 'CN-', debit: 'DN-' };

/** One series for each kind across all invoices: CN-1001, CN-1002… */
export function nextNoteNumber(invoices: Pick<Invoice, 'adjustments'>[], kind: AdjustmentKind): string {
  let best = 1000;
  for (const inv of invoices) {
    for (const note of inv.adjustments ?? []) {
      if (note.kind === kind) best = Math.max(best, Number(note.number.replace(/\D/g, '')) || 0);
    }
  }
  return `${PREFIX[kind]}${best + 1}`;
}

function statusAfter(inv: Invoice, todayIso: string): InvoiceStatus {
  const paid = inv.amountPaid ?? 0;
  if (netTotal(inv) === 0 && paid === 0) return 'cancelled';
  if (balanceOf(inv) === 0) return 'paid';
  if (paid > 0) return 'partially_paid';
  return inv.dueDate < todayIso ? 'overdue' : 'pending';
}

/** The invoice with a new note added. `amount` includes VAT, split at the invoice's own rate. */
export function withAdjustment(inv: Invoice, invoices: Invoice[], input: { kind: AdjustmentKind; amount: number; reason: string }, todayIso: string): Invoice {
  const problem = adjustmentProblem(inv, input.kind, input.amount, input.reason);
  if (problem) throw new Error(`Adjustment refused: ${problem}`);
  const amount = round2(input.amount);
  const net = round2(amount / (1 + inv.taxRate / 100));
  const note: InvoiceAdjustment = {
    id: `adj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    kind: input.kind,
    number: nextNoteNumber(invoices, input.kind),
    date: todayIso,
    originalNumber: inv.invoiceNumber,
    net,
    vat: round2(amount - net),
    amount,
    reason: input.reason.trim().slice(0, 300),
  };
  const next = { ...inv, adjustments: [...(inv.adjustments ?? []), note] };
  return { ...next, status: statusAfter(next, todayIso), remainingBalance: balanceOf(next) };
}

const lockedParts = (inv: Omit<Invoice, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'>) => ({
  number: inv.invoiceNumber,
  issueDate: inv.issueDate,
  dueDate: inv.dueDate,
  items: inv.items.map((i) => [i.description, i.quantity, i.unitPrice, i.amount, i.taxRate ?? null]),
  subtotal: inv.subtotal,
  discount: inv.discount,
  taxRate: inv.taxRate,
  taxAmount: inv.taxAmount,
  total: inv.total,
  currency: inv.currency,
  client: [inv.client.name, inv.client.taxId ?? ''],
  vendor: [inv.vendor.name, inv.vendor.taxId ?? ''],
});

// Field by field: Firestore does not keep the order in which a map's keys were written.
const noteKey = (a: InvoiceAdjustment) => JSON.stringify([a.id, a.kind, a.number, a.date, a.originalNumber, a.net, a.vat, a.amount, a.reason]);

/**
 * Why a save may not replace an approved invoice, or null when it may. Drafts are free to change;
 * after approval only payments, reminders, attachments, contact details and new notes are accepted.
 */
export function lockedChange(stored: Invoice, next: Omit<Invoice, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'>): string | null {
  if (stored.status === 'draft') return null;
  if (next.status === 'draft') return 'status';
  const before = lockedParts(stored);
  const after = lockedParts(next);
  const changed = (Object.keys(before) as (keyof typeof before)[]).find((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]));
  if (changed) return changed;
  const kept = new Set((next.adjustments ?? []).map(noteKey));
  return (stored.adjustments ?? []).every((a) => kept.has(noteKey(a))) ? null : 'adjustments';
}
