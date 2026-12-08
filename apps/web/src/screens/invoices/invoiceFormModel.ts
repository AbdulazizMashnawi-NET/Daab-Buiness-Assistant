// Pure logic for the invoice screens: details (Figma 12 / M14) and the new / edit form (13a, 13b /
// M15a, M15b). Free of React so it can be tested with node:test (see invoiceFormModel.test.ts).
import type { ActivityHistoryItem, Contract, DocumentParty, Invoice, InvoiceLineItem, InvoiceStatus } from '../../types/business';
import { balanceOf, netTotal } from '../../utils/invoiceAdjustments';
import { calculateInvoiceTotals, round2 } from '../../utils/invoiceCalculations';
import { daysBetween, invoiceRemaining, isOpenInvoice } from '../home/homeModel';

export const VAT_RATE = 15;
/** Payment terms offered as chips, in days from the issue date (0 = on receipt). */
export const PAYMENT_TERMS = [30, 14, 7, 0] as const;
export type PaymentTerm = (typeof PAYMENT_TERMS)[number];

/** activityHistory actions written by these screens (saveInvoice adds its own generic entries too). */
export const ACTIVITY = { reminder: 'reminder_sent', amended: 'amended' } as const;

export interface ItemRow {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
}

export interface ClientForm {
  name: string;
  taxId: string;
  email: string;
  address: string;
  /** Only on a client who came with one, such as a mail’s sender. */
  phone?: string;
}

export interface InvoiceFormState {
  id?: string;
  status?: InvoiceStatus;
  invoiceNumber: string;
  vendor: DocumentParty;
  client: ClientForm;
  issueDate: string;
  dueDate: string;
  relatedContractId: string;
  items: ItemRow[];
  /** Apply 15% VAT. */
  vat: boolean;
  /** Unit prices were typed including VAT; they are stored without it. */
  pricesIncludeVat: boolean;
  notes: string;
  currency: string;
}

let uid = 0;
export const newRowId = () => `item_${Date.now().toString(36)}_${(uid += 1)}`;

export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const date = new Date(y, m - 1, d + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** The chip that matches the gap between issue and due date, or null for a custom due date. */
export function termOf(issueDate: string, dueDate: string): PaymentTerm | null {
  const days = daysBetween(issueDate, dueDate);
  return (PAYMENT_TERMS as readonly number[]).includes(days ?? -1) ? (days as PaymentTerm) : null;
}

/** Next number in the same style as the latest one: «#1049» → «#1050», «INV-2026-0007» → «INV-2026-0008». */
export function nextInvoiceNumber(invoices: Invoice[]): string {
  let best: { prefix: string; n: number; width: number } | null = null;
  for (const inv of invoices) {
    const m = inv.invoiceNumber.trim().match(/^(.*?)(\d+)$/);
    if (!m) continue;
    const n = Number(m[2]);
    if (!best || n > best.n) best = { prefix: m[1], n, width: m[2].length };
  }
  if (!best) return '#1001';
  return `${best.prefix}${String(best.n + 1).padStart(best.width, '0')}`;
}

export function emptyInvoiceForm(todayIso: string, vendor: DocumentParty, invoiceNumber: string): InvoiceFormState {
  return {
    invoiceNumber,
    vendor,
    client: { name: '', taxId: '', email: '', address: '' },
    issueDate: todayIso,
    dueDate: addDays(todayIso, 14),
    relatedContractId: '',
    items: [{ id: newRowId(), description: '', quantity: 1, unitPrice: 0 }],
    vat: true,
    pricesIncludeVat: false,
    notes: '',
    currency: 'SAR',
  };
}

export function invoiceFormFromInvoice(inv: Invoice): InvoiceFormState {
  return {
    id: inv.id,
    status: inv.status,
    invoiceNumber: inv.invoiceNumber,
    vendor: inv.vendor,
    client: { name: inv.client.name, taxId: inv.client.taxId ?? '', email: inv.client.email ?? '', address: inv.client.address ?? '', ...(inv.client.phone ? { phone: inv.client.phone } : {}) },
    issueDate: inv.issueDate,
    dueDate: inv.dueDate,
    relatedContractId: inv.relatedContractId ?? '',
    items: inv.items.map((i) => ({ id: i.id, description: i.description, quantity: i.quantity, unitPrice: i.unitPrice })),
    vat: inv.taxRate > 0,
    pricesIncludeVat: false,
    notes: inv.notes ?? '',
    currency: inv.currency || 'SAR',
  };
}

/** Unit price without VAT, whichever way it was typed. */
export function netPrice(f: Pick<InvoiceFormState, 'vat' | 'pricesIncludeVat'>, price: number): number {
  const p = Number.isFinite(price) ? Math.max(0, price) : 0;
  return f.vat && f.pricesIncludeVat ? round2(p / (1 + VAT_RATE / 100)) : p;
}

export function formTotals(f: InvoiceFormState) {
  const rate = f.vat ? VAT_RATE : 0;
  const r = calculateInvoiceTotals(
    f.items.map((i) => ({ id: i.id, description: i.description, quantity: Number(i.quantity) || 0, unitPrice: netPrice(f, Number(i.unitPrice)), taxRate: rate })),
    0,
    rate,
  );
  return { subtotal: r.subtotal, tax: r.taxTotal, total: r.total, rate };
}

/** Line total before VAT, as shown in the «المجموع» column. */
export const lineTotal = (f: InvoiceFormState, row: ItemRow) => round2((Number(row.quantity) || 0) * netPrice(f, Number(row.unitPrice)));

export type FormField = 'client' | 'email' | 'taxId' | 'dates' | 'items' | 'number';

export function formErrors(f: InvoiceFormState): Partial<Record<FormField, true>> {
  const e: Partial<Record<FormField, true>> = {};
  if (!f.invoiceNumber.trim()) e.number = true;
  if (!f.client.name.trim()) e.client = true;
  if (f.client.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.client.email.trim())) e.email = true;
  if (f.client.taxId.trim() && !/^\d{15}$/.test(f.client.taxId.trim())) e.taxId = true;
  if (!f.issueDate || !f.dueDate || f.dueDate < f.issueDate) e.dates = true;
  const filled = f.items.filter((i) => i.description.trim());
  if (!filled.length || filled.some((i) => !(Number(i.quantity) > 0) || !(Number(i.unitPrice) >= 0))) e.items = true;
  return e;
}

/** Fields for onSaveInvoice. Payments, attachments and history of an existing invoice are kept. */
export function invoiceFromForm(f: InvoiceFormState, status: InvoiceStatus, original?: Invoice, extraActivity: ActivityHistoryItem[] = []) {
  const rate = f.vat ? VAT_RATE : 0;
  const items: InvoiceLineItem[] = f.items
    .filter((i) => i.description.trim())
    .map((i) => {
      const unitPrice = netPrice(f, Number(i.unitPrice));
      return { id: i.id, description: i.description.trim(), quantity: Number(i.quantity) || 0, unitPrice, amount: round2((Number(i.quantity) || 0) * unitPrice), taxRate: rate };
    });
  const totals = calculateInvoiceTotals(items, 0, rate);
  const owed = { total: totals.total, adjustments: original?.adjustments };
  const paid = original ? Math.min(original.amountPaid ?? 0, netTotal(owed)) : 0;
  const remaining = balanceOf(owed, paid);
  const resolved: InvoiceStatus = status === 'draft' ? 'draft' : paid > 0 && remaining === 0 ? 'paid' : paid > 0 ? 'partially_paid' : status;
  const client: DocumentParty = {
    name: f.client.name.trim(),
    role: 'client',
    ...(f.client.taxId.trim() ? { taxId: f.client.taxId.trim() } : {}),
    ...(f.client.email.trim() ? { email: f.client.email.trim() } : {}),
    ...(f.client.address.trim() ? { address: f.client.address.trim() } : {}),
    ...(f.client.phone?.trim() ? { phone: f.client.phone.trim() } : {}),
  };
  return {
    ...(f.id ? { id: f.id } : {}),
    invoiceNumber: f.invoiceNumber.trim(),
    status: resolved,
    vendor: f.vendor,
    client,
    issueDate: f.issueDate,
    dueDate: f.dueDate,
    items,
    subtotal: totals.subtotal,
    discount: 0,
    taxRate: rate,
    taxAmount: totals.taxTotal,
    total: totals.total,
    amountPaid: paid,
    remainingBalance: remaining,
    currency: f.currency || 'SAR',
    paymentHistory: original?.paymentHistory ?? [],
    ...(original?.adjustments ? { adjustments: original.adjustments } : {}),
    relatedContractId: f.relatedContractId || null,
    attachments: original?.attachments ?? [],
    ...(original?.isImported ? { isImported: true } : {}),
    ...(original?.sourceDocumentIds ? { sourceDocumentIds: original.sourceDocumentIds } : {}),
    activityHistory: [...extraActivity, ...(original?.activityHistory ?? [])],
    notes: f.notes.trim() || undefined,
  };
}

/** An invoice counts as sent once it leaves draft; editing it then issues an amended copy (13b). */
export const wasSent = (inv: Invoice) => inv.status !== 'draft';

export interface ItemChange {
  id: string;
  description: string;
  field: 'quantity' | 'unitPrice' | 'description';
  from: string | number;
  to: string | number;
}

/** What changed between the saved invoice and the form, for the 13b highlights and the client note. */
export function amendmentDiff(original: Invoice, f: InvoiceFormState) {
  const byId = new Map(original.items.map((i) => [i.id, i]));
  const changes: ItemChange[] = [];
  const added: ItemRow[] = [];
  for (const row of f.items) {
    if (!row.description.trim()) continue;
    const before = byId.get(row.id);
    if (!before) {
      added.push(row);
      continue;
    }
    if (Number(row.quantity) !== before.quantity) changes.push({ id: row.id, description: row.description, field: 'quantity', from: before.quantity, to: Number(row.quantity) });
    const price = netPrice(f, Number(row.unitPrice));
    if (round2(price) !== round2(before.unitPrice)) changes.push({ id: row.id, description: row.description, field: 'unitPrice', from: before.unitPrice, to: price });
    if (row.description.trim() !== before.description) changes.push({ id: row.id, description: row.description, field: 'description', from: before.description, to: row.description.trim() });
  }
  const kept = new Set(f.items.map((i) => i.id));
  const removed = original.items.filter((i) => !kept.has(i.id));
  const total = formTotals(f).total;
  const clientChanged =
    f.client.name.trim() !== original.client.name || f.client.email.trim() !== (original.client.email ?? '') || f.client.taxId.trim() !== (original.client.taxId ?? '');
  const datesChanged = f.issueDate !== original.issueDate || f.dueDate !== original.dueDate;
  return {
    changes,
    added,
    removed,
    previousTotal: original.total,
    total,
    totalChanged: round2(total) !== round2(original.total),
    any: changes.length > 0 || added.length > 0 || removed.length > 0 || clientChanged || datesChanged || f.notes.trim() !== (original.notes ?? '') || f.vat !== original.taxRate > 0,
  };
}

const PAY_ID = /^pay_(\d{1,3}(?:\.\d+)?)_/;

export interface ContractSuggestion {
  contractId: string;
  contractTitle: string;
  client: DocumentParty;
  description: string;
  dueDate: string;
  amount: number;
}

/**
 * A contract payment that is due soon (or recently due) and has no invoice yet: «عبّئ من العقد».
 * Payments are contract obligations whose id carries the percent (see contractFormModel).
 */
export function contractSuggestion(contracts: Contract[], invoices: Invoice[], todayIso: string, clientName = ''): ContractSuggestion | null {
  const wanted = clientName.trim();
  const candidates: ContractSuggestion[] = [];
  for (const c of contracts) {
    if (c.status !== 'active') continue;
    if (wanted && c.secondParty.name !== wanted) continue;
    for (const ob of c.obligations) {
      const m = ob.id.match(PAY_ID);
      if (!m || !ob.dueDate || ob.completed) continue;
      const days = daysBetween(todayIso, ob.dueDate);
      if (days === null || days < -30 || days > 31) continue;
      const invoiced = invoices.some((inv) => inv.relatedContractId === c.id && inv.items.some((i) => i.description === ob.description));
      if (invoiced) continue;
      candidates.push({
        contractId: c.id,
        contractTitle: c.title,
        client: c.secondParty,
        description: ob.description,
        dueDate: ob.dueDate,
        amount: round2((c.financialTerms.totalValue * Number(m[1])) / 100),
      });
    }
  }
  return candidates.sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0] ?? null;
}

export function applyContractSuggestion(f: InvoiceFormState, s: ContractSuggestion, todayIso: string): InvoiceFormState {
  return {
    ...f,
    client: { name: s.client.name, taxId: s.client.taxId ?? '', email: s.client.email ?? '', address: s.client.address ?? '' },
    relatedContractId: s.contractId,
    dueDate: s.dueDate >= f.issueDate ? s.dueDate : addDays(todayIso, 14),
    items: [{ id: newRowId(), description: s.description, quantity: 1, unitPrice: s.amount }],
    pricesIncludeVat: false,
  };
}

/** A new invoice for a contract: its payment now due, or else its whole value. */
export function invoiceFormForContract(base: InvoiceFormState, contract: Contract, invoices: Invoice[], todayIso: string): InvoiceFormState {
  const due = contractSuggestion([contract], invoices, todayIso);
  return applyContractSuggestion(
    { ...base, currency: contract.financialTerms.currency || base.currency },
    due ?? { contractId: contract.id, contractTitle: contract.title, client: contract.secondParty, description: contract.title, dueDate: '', amount: contract.financialTerms.totalValue },
    todayIso,
  );
}

/** An invoice proposed from a mail the owner pointed at (Dauob). */
export interface MailInvoicePrefill {
  client: { name: string; email: string; phone?: string };
  description: string;
  /** Only an amount the mail itself named; the owner sets the price otherwise. */
  amount?: number;
}

export function invoiceFormForMail(base: InvoiceFormState, mail: MailInvoicePrefill): InvoiceFormState {
  const { name, email, phone } = mail.client;
  return {
    ...base,
    client: { name, email, taxId: '', address: '', ...(phone ? { phone } : {}) },
    items: [{ ...base.items[0], description: mail.description, unitPrice: mail.amount ?? 0 }],
  };
}

/** Clients you have invoiced or contracted before, newest details first, for the client picker. */
export function knownClients(invoices: Invoice[], contracts: Contract[]): ClientForm[] {
  const seen = new Map<string, { client: ClientForm; at: string }>();
  const add = (p: DocumentParty, at: string) => {
    const name = p.name.trim();
    if (!name) return;
    const prev = seen.get(name);
    // Keep the newest record's details, but fill gaps (e.g. a tax number only on the contract).
    const fresh: ClientForm = { name, taxId: p.taxId ?? '', email: p.email ?? '', address: p.address ?? '' };
    if (!prev) return void seen.set(name, { client: fresh, at });
    const [newer, older] = at >= prev.at ? [fresh, prev.client] : [prev.client, fresh];
    seen.set(name, {
      client: { name, taxId: newer.taxId || older.taxId, email: newer.email || older.email, address: newer.address || older.address },
      at: at >= prev.at ? at : prev.at,
    });
  };
  for (const inv of invoices) add(inv.client, inv.updatedAt ?? '');
  for (const c of contracts) add(c.secondParty, c.updatedAt ?? '');
  return [...seen.values()].map((v) => v.client).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
}

// ---------- Details (Figma 12 / M14) ----------

export type TimelineKind = 'created' | 'drafted' | 'payment' | 'overdue' | 'reminder' | 'amended' | 'pending';

export interface TimelineEvent {
  kind: TimelineKind;
  /** YYYY-MM-DD, or null for «now». */
  date: string | null;
  amount?: number;
}

export const reminderCount = (inv: Invoice) => (inv.activityHistory ?? []).filter((a) => a.action === ACTIVITY.reminder).length;

/** Overdue and still open: Dauob offers a reminder. */
export const needsReminder = (inv: Invoice, todayIso: string) =>
  isOpenInvoice(inv) && (inv.status === 'overdue' || (daysBetween(todayIso, inv.dueDate) ?? 0) < 0);

/** «سجل الفاتورة»: created, payments, due date passed, reminders, amendments, and a pending reminder now. */
export function invoiceTimeline(inv: Invoice, todayIso: string, reminderPending: boolean): TimelineEvent[] {
  // A draft has not been issued yet: its first line must not say «أُصدرت».
  const events: TimelineEvent[] = [{ kind: inv.status === 'draft' ? 'drafted' : 'created', date: inv.issueDate }];
  for (const p of inv.paymentHistory) events.push({ kind: 'payment', date: p.date.slice(0, 10), amount: p.amount });
  if (needsReminder(inv, todayIso)) events.push({ kind: 'overdue', date: inv.dueDate });
  for (const a of inv.activityHistory ?? []) {
    if (a.action === ACTIVITY.reminder) events.push({ kind: 'reminder', date: a.timestamp.slice(0, 10) });
    if (a.action === ACTIVITY.amended) events.push({ kind: 'amended', date: a.timestamp.slice(0, 10) });
  }
  const sorted = events.sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));
  if (reminderPending) sorted.push({ kind: 'pending', date: null });
  return sorted;
}

/** «المتبقي» for the facts list. */
export const remainingOf = invoiceRemaining;
