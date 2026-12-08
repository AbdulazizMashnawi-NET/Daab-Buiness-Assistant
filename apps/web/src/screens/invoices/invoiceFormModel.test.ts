import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDemoContracts, buildDemoInvoices } from '../../fixtures/demo/businessDemo';
import { isoDay } from '../home/homeModel';
import {
  ACTIVITY,
  addDays,
  amendmentDiff,
  applyContractSuggestion,
  contractSuggestion,
  emptyInvoiceForm,
  formErrors,
  formTotals,
  invoiceFormFromInvoice,
  invoiceFromForm,
  invoiceTimeline,
  knownClients,
  needsReminder,
  netPrice,
  nextInvoiceNumber,
  termOf,
} from './invoiceFormModel';

const NOW = new Date(2026, 10, 26, 10, 0);
const TODAY = isoDay(NOW);
const invoices = buildDemoInvoices(NOW);
const contracts = buildDemoContracts(NOW);
const inv1042 = invoices.find((i) => i.id === 'demo-inv-1042')!;
const vendor = inv1042.vendor;

test('demo #1042 matches the Figma example: 3,652.17 + 547.83 VAT = 4,200', () => {
  const f = invoiceFormFromInvoice(inv1042);
  assert.deepEqual(formTotals(f), { subtotal: 3652.17, tax: 547.83, total: 4200, rate: 15 });
  assert.equal(inv1042.relatedContractId, 'demo-cnt-nokhba');
});

test('termOf maps the issue→due gap to a payment-terms chip', () => {
  assert.equal(termOf('2026-12-01', '2026-12-15'), 14);
  assert.equal(termOf('2026-12-01', '2026-12-31'), 30);
  assert.equal(termOf('2026-12-01', '2026-12-01'), 0);
  assert.equal(termOf('2026-12-01', '2026-12-20'), null);
});

test('nextInvoiceNumber keeps the latest style', () => {
  assert.equal(nextInvoiceNumber(invoices), '#1048');
  assert.equal(nextInvoiceNumber([{ ...inv1042, invoiceNumber: 'INV-2026-0007' }]), 'INV-2026-0008');
  assert.equal(nextInvoiceNumber([]), '#1001');
});

test('prices typed including VAT are stored without it', () => {
  const f = { ...emptyInvoiceForm(TODAY, vendor, '#1'), pricesIncludeVat: true };
  assert.equal(netPrice(f, 115), 100);
  assert.equal(netPrice({ ...f, vat: false }, 115), 115);
  const g = { ...f, client: { ...f.client, name: 'X' }, items: [{ id: 'a', description: 'Design', quantity: 2, unitPrice: 115 }] };
  assert.deepEqual(formTotals(g), { subtotal: 200, tax: 30, total: 230, rate: 15 });
  assert.equal(invoiceFromForm(g, 'pending').items[0].unitPrice, 100);
});

test('formErrors flags missing client, bad email or tax number, reversed dates and empty items', () => {
  const f = emptyInvoiceForm(TODAY, vendor, '#1');
  assert.deepEqual(Object.keys(formErrors(f)).sort(), ['client', 'items']);
  const g = { ...f, client: { name: 'X', taxId: '123', email: 'nope', address: '' }, dueDate: addDays(TODAY, -1), items: [{ id: 'a', description: 'A', quantity: 1, unitPrice: 10 }] };
  assert.deepEqual(Object.keys(formErrors(g)).sort(), ['dates', 'email', 'taxId']);
});

test('invoiceFromForm keeps payments and history and recomputes the balance', () => {
  const paid = { ...inv1042, amountPaid: 1000, paymentHistory: [{ id: 'p', amount: 1000, date: TODAY, method: 'bank_transfer' }] };
  const out = invoiceFromForm(invoiceFormFromInvoice(paid), 'pending', paid);
  assert.equal(out.total, 4200);
  assert.equal(out.remainingBalance, 3200);
  assert.equal(out.status, 'partially_paid');
  assert.equal(out.paymentHistory.length, 1);
  assert.equal(invoiceFromForm(invoiceFormFromInvoice(paid), 'draft', paid).status, 'draft');
});

test('amendmentDiff reports changed quantities and the previous total (Figma 13b)', () => {
  const f = invoiceFormFromInvoice(inv1042);
  assert.equal(amendmentDiff(inv1042, f).any, false);
  const edited = { ...f, items: f.items.map((i, n) => (n === 0 ? { ...i, quantity: 10 } : i)) };
  const diff = amendmentDiff(inv1042, edited);
  assert.equal(diff.any, true);
  assert.deepEqual(diff.changes.map((c) => [c.field, c.from, c.to]), [['quantity', 12, 10]]);
  assert.equal(diff.previousTotal, 4200);
  assert.equal(diff.totalChanged, true);
});

test('contractSuggestion finds a due contract payment with no invoice yet', () => {
  const s = contractSuggestion(contracts, invoices, TODAY);
  assert.ok(s);
  assert.equal(s.contractId, 'demo-cnt-nokhba');
  assert.equal(s.amount, 3600);
  const filled = applyContractSuggestion(emptyInvoiceForm(TODAY, vendor, '#1048'), s, TODAY);
  assert.equal(filled.client.name, 'مؤسسة النخبة');
  assert.equal(filled.client.taxId, '300987654300003');
  assert.equal(filled.relatedContractId, 'demo-cnt-nokhba');
  assert.equal(formTotals(filled).total, 4140);
  // Once invoiced, it is no longer suggested.
  const invoiced = { ...inv1042, id: 'x', relatedContractId: s.contractId, items: [{ id: 'i', description: s.description, quantity: 1, unitPrice: s.amount, amount: s.amount }] };
  assert.equal(contractSuggestion(contracts, [...invoices, invoiced], TODAY), null);
  assert.equal(contractSuggestion(contracts, invoices, TODAY, 'شركة رواد'), null);
});

test('knownClients merges invoice and contract details', () => {
  const nokhba = knownClients(invoices, contracts).find((c) => c.name === 'مؤسسة النخبة');
  assert.deepEqual(nokhba, { name: 'مؤسسة النخبة', taxId: '300987654300003', email: 'accounts@example.com', address: '' });
});

test('invoiceTimeline orders created, overdue, reminders and a pending reminder last', () => {
  assert.equal(needsReminder(inv1042, TODAY), true);
  const withReminder = { ...inv1042, activityHistory: [{ id: 'a', action: ACTIVITY.reminder, actor: 'dauob', timestamp: `${addDays(TODAY, -5)}T10:00:00Z` }] };
  const kinds = invoiceTimeline(withReminder, TODAY, true).map((e) => e.kind);
  assert.deepEqual(kinds, ['created', 'overdue', 'reminder', 'pending']);
  const paidInv = invoices.find((i) => i.id === 'demo-inv-1039')!;
  assert.deepEqual(invoiceTimeline(paidInv, TODAY, false).map((e) => e.kind), ['created', 'payment']);
  // A draft was never issued.
  assert.equal(invoiceTimeline({ ...paidInv, status: 'draft', paymentHistory: [] }, TODAY, false)[0].kind, 'drafted');
});
