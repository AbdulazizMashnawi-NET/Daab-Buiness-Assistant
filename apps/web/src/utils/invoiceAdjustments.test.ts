import assert from 'node:assert/strict';
import test from 'node:test';
import { buildHomeModel, invoiceRemaining } from '../screens/home/homeModel';
import type { Invoice } from '../types/business';
import { adjustmentProblem, balanceOf, lockedChange, netTotal, nextNoteNumber, overpaidOf, withAdjustment } from './invoiceAdjustments';

const TODAY = '2026-12-04';
const invoice = (patch: Partial<Invoice> = {}): Invoice => ({
  id: 'i1',
  ownerId: 'guest',
  invoiceNumber: '#1001',
  status: 'pending',
  client: { name: 'شركة', role: 'client' },
  vendor: { name: 'دأب', role: 'vendor' },
  issueDate: '2026-12-01',
  dueDate: '2026-12-20',
  items: [{ id: 'a', description: 'خدمة', quantity: 1, unitPrice: 1000, amount: 1000, taxRate: 15 }],
  subtotal: 1000,
  discount: 0,
  taxRate: 15,
  taxAmount: 150,
  total: 1150,
  amountPaid: 0,
  remainingBalance: 1150,
  currency: 'SAR',
  paymentHistory: [],
  attachments: [],
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  ...patch,
});

test('a credit note lowers what is owed and leaves the invoice total alone', () => {
  const next = withAdjustment(invoice(), [], { kind: 'credit', amount: 230, reason: 'خصم' }, TODAY);
  assert.equal(next.total, 1150);
  assert.equal(netTotal(next), 920);
  assert.equal(invoiceRemaining(next), 920);
  assert.deepEqual([next.adjustments![0].number, next.adjustments![0].net, next.adjustments![0].vat], ['CN-1001', 200, 30]);
});

test('a debit note raises what is owed and can reopen a paid invoice', () => {
  const paid = invoice({ status: 'paid', amountPaid: 1150, remainingBalance: 0 });
  const next = withAdjustment(paid, [paid], { kind: 'debit', amount: 115, reason: 'إضافة' }, TODAY);
  assert.deepEqual([next.status, balanceOf(next)], ['partially_paid', 115]);
});

test('crediting everything cancels an unpaid invoice and shows what is owed back on a paid one', () => {
  assert.equal(withAdjustment(invoice(), [], { kind: 'credit', amount: 1150, reason: 'إلغاء' }, TODAY).status, 'cancelled');
  const next = withAdjustment(invoice({ status: 'paid', amountPaid: 1150 }), [], { kind: 'credit', amount: 150, reason: 'إرجاع' }, TODAY);
  assert.deepEqual([next.status, overpaidOf(next), next.remainingBalance], ['paid', 150, 0]);
});

test('a note is refused on a draft, beyond the invoice, or without a reason', () => {
  assert.equal(adjustmentProblem(invoice({ status: 'draft' }), 'credit', 10, 'x'), 'closed');
  assert.equal(adjustmentProblem(invoice(), 'credit', 2000, 'x'), 'overCredit');
  assert.equal(adjustmentProblem(invoice(), 'debit', 0, 'x'), 'amount');
  assert.equal(adjustmentProblem(invoice(), 'debit', 10, '  '), 'reason');
});

test('each kind of note has its own series', () => {
  const first = withAdjustment(invoice(), [], { kind: 'credit', amount: 10, reason: 'x' }, TODAY);
  assert.equal(nextNoteNumber([first], 'credit'), 'CN-1002');
  assert.equal(nextNoteNumber([first], 'debit'), 'DN-1001');
});

test('an approved invoice refuses edits and removed notes, and accepts payments and new notes', () => {
  const stored = withAdjustment(invoice(), [], { kind: 'credit', amount: 10, reason: 'x' }, TODAY);
  assert.equal(lockedChange(stored, { ...stored, total: 900 }), 'total');
  assert.equal(lockedChange(stored, { ...stored, dueDate: '2027-01-01' }), 'dueDate');
  assert.equal(lockedChange(stored, { ...stored, status: 'draft' }), 'status');
  assert.equal(lockedChange(stored, { ...stored, adjustments: [] }), 'adjustments');
  const reordered = stored.adjustments!.map((a) => Object.fromEntries(Object.entries(a).reverse()) as unknown as typeof a);
  assert.equal(lockedChange(stored, { ...stored, adjustments: reordered }), null);
  assert.equal(lockedChange(stored, { ...stored, amountPaid: 100, status: 'partially_paid' }), null);
  assert.equal(lockedChange(stored, withAdjustment(stored, [stored], { kind: 'debit', amount: 5, reason: 'y' }, TODAY)), null);
  assert.equal(lockedChange(invoice({ status: 'draft' }), invoice({ total: 1 })), null);
});

test('income and open amounts follow the notes', () => {
  const credited = withAdjustment(invoice({ status: 'paid', amountPaid: 0, remainingBalance: undefined }), [], { kind: 'credit', amount: 150, reason: 'x' }, TODAY);
  const model = buildHomeModel([], [], [{ ...credited, status: 'paid', updatedAt: `${TODAY}T00:00:00.000Z` }], new Date(2026, 11, 4));
  assert.equal(model.monthIncome, 1000);
});
