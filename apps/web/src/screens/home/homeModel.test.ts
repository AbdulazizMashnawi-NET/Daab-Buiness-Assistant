import assert from 'node:assert/strict';
import test from 'node:test';
import type { Contract, Invoice } from '../../types/business';
import type { Task } from '../../types/task';
import { buildHomeModel, daysBetween } from './homeModel';

const NOW = new Date(2026, 10, 26, 9, 0); // 26 Nov 2026, local time

function invoice(partial: Partial<Invoice> & Pick<Invoice, 'id' | 'status' | 'total' | 'issueDate' | 'dueDate'>): Invoice {
  return {
    ownerId: 'guest',
    invoiceNumber: `#${partial.id}`,
    client: { name: `Client ${partial.id}`, role: 'client' },
    vendor: { name: 'Me', role: 'vendor' },
    items: [],
    subtotal: partial.total,
    discount: 0,
    taxRate: 15,
    taxAmount: 0,
    currency: 'SAR',
    paymentHistory: [],
    attachments: [],
    createdAt: partial.issueDate,
    updatedAt: partial.issueDate,
    ...partial,
  };
}

function contract(id: string, endDate: string, status: Contract['status'] = 'active'): Contract {
  return {
    id, ownerId: 'guest', title: `Contract ${id}`, status,
    firstParty: { name: 'Me', role: 'vendor' }, secondParty: { name: `Party ${id}`, role: 'client' },
    financialTerms: { totalValue: 18000, currency: 'SAR' }, startDate: '2026-06-03', endDate,
    obligations: [], clauses: [], attachments: [], relatedInvoiceIds: [], createdAt: '2026-06-01', updatedAt: '2026-06-01',
  };
}

function task(id: string, dueDate: string | null, priority: Task['priority'] = 'medium', completed = false): Task {
  return { id, ownerId: 'guest', title: id, completed, priority, dueDate, category: 'work' } as Task;
}

test('daysBetween counts calendar days in both directions', () => {
  assert.equal(daysBetween('2026-11-26', '2026-11-26'), 0);
  assert.equal(daysBetween('2026-11-26', '2026-12-03'), 7);
  assert.equal(daysBetween('2026-11-26', '2026-11-14'), -12);
  assert.equal(daysBetween('2026-11-26', null), null);
});

test('today tasks and urgent count ignore completed and other days', () => {
  const m = buildHomeModel(
    [task('a', '2026-11-26', 'high'), task('b', '2026-11-26'), task('c', '2026-11-26', 'high', true), task('d', '2026-11-27')],
    [], [], NOW,
  );
  assert.equal(m.tasksToday, 2);
  assert.equal(m.urgentToday, 1);
});

test('unpaid totals, overdue ordering and reminder suggestions', () => {
  const m = buildHomeModel([], [], [
    invoice({ id: '1042', status: 'pending', total: 4200, issueDate: '2026-11-01', dueDate: '2026-11-14' }),
    invoice({ id: '1045', status: 'overdue', total: 4600, issueDate: '2026-11-03', dueDate: '2026-11-17' }),
    invoice({ id: '1047', status: 'pending', total: 3600, issueDate: '2026-11-15', dueDate: '2026-11-29' }),
    invoice({ id: '1039', status: 'paid', total: 4600, issueDate: '2026-11-10', dueDate: '2026-11-24',
      paymentHistory: [{ id: 'p', amount: 4600, date: '2026-11-25', method: 'transfer' }] }),
  ], NOW);
  assert.equal(m.unpaidTotal, 12400);
  assert.equal(m.unpaidCount, 3);
  assert.equal(m.overdueCount, 2);
  assert.deepEqual(m.suggestions.map((s) => [s.invoiceNumber, s.daysOverdue]), [['#1042', 12], ['#1045', 9]]);
  assert.deepEqual(m.attention.map((a) => [a.title, a.status, a.detail.kind]), [
    ['#1042', 'overdue', 'overdueBy'],
    ['#1045', 'overdue', 'overdueBy'],
    ['#1047', 'due', 'dueIn'],
    ['#1039', 'paid', 'paidAgo'],
  ]);
  assert.deepEqual(m.monthInvoices, { paid: 1, total: 4, remainingCount: 3, remainingAmount: 12400 });
});

test('income buckets the last six months and computes the change', () => {
  const m = buildHomeModel([], [], [
    invoice({ id: 'a', status: 'paid', total: 1000, issueDate: '2026-10-01', dueDate: '2026-10-10',
      paymentHistory: [{ id: 'p1', amount: 1000, date: '2026-10-05', method: 'cash' }] }),
    invoice({ id: 'b', status: 'paid', total: 1200, issueDate: '2026-11-01', dueDate: '2026-11-10',
      paymentHistory: [{ id: 'p2', amount: 1200, date: '2026-11-04', method: 'cash' }] }),
    invoice({ id: 'old', status: 'paid', total: 999, issueDate: '2026-01-01', dueDate: '2026-01-10',
      paymentHistory: [{ id: 'p3', amount: 999, date: '2026-01-04', method: 'cash' }] }),
  ], NOW);
  assert.deepEqual(m.income.map((i) => i.key), ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11']);
  assert.equal(m.monthIncome, 1200);
  assert.equal(m.incomeChangePct, 20);
});

test('contracts ending within 30 days, nearest first', () => {
  const m = buildHomeModel([], [contract('x', '2026-12-20'), contract('y', '2026-12-03'), contract('z', '2027-03-01'), contract('done', '2026-12-01', 'completed')], [], NOW);
  assert.equal(m.contractsEndingSoon, 2);
  assert.equal(m.nearestContractDays, 7);
});
