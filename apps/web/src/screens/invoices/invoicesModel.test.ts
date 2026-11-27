import assert from 'node:assert/strict';
import test from 'node:test';
import type { Invoice, InvoiceStatus } from '../../types/business';
import { collected, daysOverdue, filterInvoices, invoiceBucket, reminderQueue, sortInvoices, summarizeInvoices } from './invoicesModel';

const TODAY = '2026-11-26';

function inv(id: string, total: number, due: string, status: InvoiceStatus = 'pending', extra: Partial<Invoice> = {}): Invoice {
  return {
    id,
    ownerId: 'guest',
    invoiceNumber: `#${id}`,
    status,
    client: { name: `Client ${id}`, role: 'client' },
    vendor: { name: 'Me', role: 'vendor' },
    issueDate: '2026-11-01',
    dueDate: due,
    items: [],
    subtotal: total,
    discount: 0,
    taxRate: 0,
    taxAmount: 0,
    total,
    currency: 'SAR',
    paymentHistory: [],
    attachments: [],
    createdAt: '2026-11-01T09:00:00Z',
    updatedAt: '2026-11-01T09:00:00Z',
    ...extra,
  };
}

// The Figma «05 — الفواتير» rows, with today = 26 Nov.
const FIGMA = [
  inv('1042', 4200, '2026-11-14'), // pending but past due → overdue 12 days
  inv('1045', 4600, '2026-11-17', 'overdue'),
  inv('1047', 3600, '2026-11-29'),
  inv('1039', 4600, '2026-11-24', 'paid', { paymentHistory: [{ id: 'p', amount: 4600, date: '2026-11-25', method: 'bank' }] }),
  inv('1036', 9000, '2026-11-17', 'paid'),
  inv('1033', 6000, '2026-11-15', 'paid'),
];

test('buckets: a pending invoice past its due date counts as overdue', () => {
  assert.equal(invoiceBucket(FIGMA[0], TODAY), 'overdue');
  assert.equal(daysOverdue(FIGMA[0], TODAY), 12);
  assert.equal(invoiceBucket(FIGMA[2], TODAY), 'due');
  assert.equal(invoiceBucket(FIGMA[3], TODAY), 'paid');
  assert.equal(invoiceBucket(inv('d', 100, '2026-01-01', 'draft'), TODAY), 'other');
  assert.equal(invoiceBucket(inv('c', 100, '2026-01-01', 'cancelled'), TODAY), 'other');
});

test('summary matches the Figma cards', () => {
  const s = summarizeInvoices(FIGMA, TODAY);
  assert.deepEqual(s.counts, { all: 6, overdue: 2, due: 1, paid: 3 });
  assert.deepEqual(s.overdue, { amount: 8800, count: 2, oldestDays: 12 });
  assert.deepEqual(s.due, { amount: 3600, count: 1, nextDue: '2026-11-29' });
  assert.deepEqual(s.paid, { amount: 19600, count: 3 });
  // 19,600 collected of 32,000 → 61%
  assert.equal(s.collectionRate, 61);
  assert.equal(summarizeInvoices([], TODAY).collectionRate, null);
});

test('partial payments count as collected and reduce what is owed', () => {
  const partial = inv('p', 1000, '2026-12-10', 'partially_paid', { amountPaid: 400, remainingBalance: 600 });
  assert.equal(collected(partial), 400);
  const s = summarizeInvoices([partial], TODAY);
  assert.equal(s.due.amount, 600);
  assert.equal(s.collectionRate, 40);
});

test('amounts are summed only in the main currency, counts include everything', () => {
  const s = summarizeInvoices([...FIGMA, inv('usd', 999, '2026-11-01', 'pending', { currency: 'USD' })], TODAY);
  assert.equal(s.currency, 'SAR');
  assert.equal(s.counts.overdue, 3);
  assert.equal(s.overdue.amount, 8800);
});

test('order: overdue oldest first, then due, then paid latest first, then drafts', () => {
  const draft = inv('d', 100, '2026-12-30', 'draft');
  assert.deepEqual(sortInvoices([draft, ...FIGMA].reverse(), TODAY).map((i) => i.id), ['1042', '1045', '1047', '1039', '1036', '1033', 'd']);
});

test('filter and search', () => {
  assert.deepEqual(filterInvoices(FIGMA, 'paid', TODAY).map((i) => i.id), ['1039', '1036', '1033']);
  assert.deepEqual(filterInvoices(FIGMA, 'all', TODAY, '1047').map((i) => i.id), ['1047']);
  assert.deepEqual(filterInvoices(FIGMA, 'all', TODAY, 'client 1036').map((i) => i.id), ['1036']);
  assert.deepEqual(reminderQueue(FIGMA, TODAY).map((i) => i.id), ['1042', '1045']);
});
