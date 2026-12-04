import assert from 'node:assert/strict';
import test from 'node:test';
import type { Contract, Invoice } from '../../types/business';
import type { Task } from '../../types/task';
import {
  DEFAULT_NOTIFICATION_STATE,
  buildNotifications,
  buildView,
  groupOf,
  pruneState,
  type NotificationState,
} from './notificationsModel';

// The record-driven rows; the fixed daily summary has its own test below.
const records = (...args: Parameters<typeof buildNotifications>) => buildNotifications(...args).filter((n) => n.kind !== 'dailySummary');

const NOW = new Date(2026, 10, 28, 10, 0); // 28 Nov 2026, 10:00 local

function invoice(partial: Partial<Invoice> & Pick<Invoice, 'id' | 'status' | 'total' | 'dueDate'>): Invoice {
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
    issueDate: '2026-11-01',
    createdAt: '2026-11-01',
    updatedAt: '2026-11-01',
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

function task(id: string, dueDate: string | null, dueTime: string | null = null, completed = false): Task {
  return { id, ownerId: 'guest', title: id, completed, priority: 'medium', dueDate, dueTime, category: 'work' } as Task;
}

test('overdue invoices and contracts ending within a week need approval', () => {
  const list = records(
    [],
    [contract('soon', '2026-12-03'), contract('later', '2026-12-20'), contract('ended', '2026-11-20'), contract('draft', '2026-12-01', 'draft')],
    [
      invoice({ id: '1042', status: 'pending', total: 4200, dueDate: '2026-11-16' }),
      invoice({ id: '1050', status: 'pending', total: 900, dueDate: '2026-12-10' }),
      invoice({ id: '1039', status: 'paid', total: 2800, dueDate: '2026-11-10' }),
    ],
    [],
    NOW,
  );
  const ids = list.map((n) => n.id);
  assert.deepEqual(ids.sort(), ['contract-ending:soon', 'invoice-overdue:1042'].sort());
  const overdue = list.find((n) => n.kind === 'invoiceOverdue');
  assert.ok(overdue && overdue.kind === 'invoiceOverdue');
  assert.equal(overdue.days, 12);
  assert.ok(list.every((n) => n.needsApproval));
  const ending = list.find((n) => n.kind === 'contractEnding');
  assert.ok(ending && ending.kind === 'contractEnding' && ending.days === 5);
});

test('task reminders: overdue the day after, due today from an hour before its time', () => {
  const list = records(
    [
      task('late', '2026-11-27'),
      task('allDay', '2026-11-28'),
      task('soon', '2026-11-28', '10:45'),
      task('afternoon', '2026-11-28', '15:00'),
      task('done', '2026-11-20', null, true),
    ],
    [], [], [], NOW,
  );
  const byId = new Map(list.map((n) => [n.id, n]));
  assert.equal(byId.get('task-overdue:late')?.at, '2026-11-28');
  assert.ok(byId.has('task-due:allDay:2026-11-28'));
  assert.equal(byId.get('task-due:soon:2026-11-28')?.at, '2026-11-28T09:45:00');
  assert.ok(!byId.has('task-due:afternoon:2026-11-28'), 'shows only from an hour before');
  assert.equal(list.length, 3);
});

test('recent payments and Dauob contract filing are informational', () => {
  const list = records(
    [], [],
    [
      invoice({ id: '1039', status: 'paid', total: 2800, dueDate: '2026-11-30', paymentHistory: [{ id: 'p', date: '2026-11-27', amount: 2800, method: 'bank_transfer' }] as Invoice['paymentHistory'] }),
      invoice({ id: '1001', status: 'paid', total: 500, dueDate: '2026-10-01', paymentHistory: [{ id: 'p', date: '2026-10-01', amount: 500, method: 'cash' }] as Invoice['paymentHistory'] }),
    ],
    [
      { id: 'a1', at: new Date(2026, 10, 27, 11, 20).toISOString(), kind: 'contractRead', subject: 'Al Nokhba' },
      { id: 'a2', at: new Date(2026, 10, 27, 12, 0).toISOString(), kind: 'reportPrepared', subject: '2026-10' },
    ],
    NOW,
  );
  assert.deepEqual(list.map((n) => n.id).sort(), ['activity:a1', 'payment:1039:2026-11-27'].sort());
  assert.ok(list.every((n) => !n.needsApproval));
});

test('groups by day', () => {
  assert.equal(groupOf('2026-11-28', NOW), 'today');
  assert.equal(groupOf('2026-11-27', NOW), 'yesterday');
  assert.equal(groupOf('2026-11-23', NOW), 'week');
  assert.equal(groupOf('2026-11-10', NOW), 'earlier');
  assert.equal(groupOf(new Date(2026, 10, 27, 23, 0).toISOString(), NOW), 'yesterday');
});

test('view applies read, dismissed, snoozed, alert toggles and filters', () => {
  const all = records(
    [task('late', '2026-11-27')],
    [contract('soon', '2026-12-03')],
    [invoice({ id: '1042', status: 'overdue', total: 4200, dueDate: '2026-11-16' })],
    [],
    NOW,
  );
  const state: NotificationState = {
    ...DEFAULT_NOTIFICATION_STATE,
    read: ['task-overdue:late'],
    snoozed: { 'contract-ending:soon': '2026-11-28' },
  };
  const view = buildView(all, state, 'all', false, NOW);
  assert.equal(view.total, 3);
  assert.equal(view.unreadCount, 2);
  assert.equal(view.awaitingCount, 1, 'the snoozed contract is not awaiting today');
  assert.deepEqual(view.groups.map((g) => g.group), ['today']);

  assert.equal(buildView(all, state, 'approval', false, NOW).groups[0].items.length, 1);
  assert.equal(buildView(all, state, 'tasks', false, NOW).groups[0].items[0].notification.id, 'task-overdue:late');
  assert.equal(buildView(all, state, 'all', true, NOW).groups[0].items.length, 2);

  // Snooze ends the next day.
  const tomorrow = new Date(2026, 10, 29, 9, 0);
  assert.equal(buildView(all, state, 'all', false, tomorrow).awaitingCount, 2);

  const muted = buildView(all, { ...state, dismissed: ['invoice-overdue:1042'], alerts: { tasks: false, invoices: true, contracts: true } }, 'all', false, NOW);
  assert.equal(muted.total, 1);
});

test('pruneState keeps only ids that still exist and today\'s snoozes', () => {
  const pruned = pruneState(
    { ...DEFAULT_NOTIFICATION_STATE, read: ['a', 'gone'], dismissed: ['gone'], snoozed: { a: '2026-11-28', b: '2026-11-27' } },
    new Set(['a', 'b']),
    '2026-11-28',
  );
  assert.deepEqual(pruned.read, ['a']);
  assert.deepEqual(pruned.dismissed, []);
  assert.deepEqual(pruned.snoozed, { a: '2026-11-28' });
});

test('the daily summary is always there, whatever the toggles and dismissals', () => {
  const now = new Date(2026, 10, 28, 9, 0);
  const task = { id: 't', ownerId: 'g', title: 't', completed: false, priority: 'low', category: 'work', dueDate: '2026-11-28' } as never;
  const all = buildNotifications([task], [], [], [], now);
  const state = { ...DEFAULT_NOTIFICATION_STATE, dismissed: ['daily-summary:2026-11-28'], alerts: { tasks: false, invoices: false, contracts: false } };
  const shown = buildView(all, state, 'all', false, now).groups.flatMap((g) => g.items.map((i) => i.notification));
  assert.deepEqual(shown.map((n) => (n.kind === 'dailySummary' ? [n.id, n.tasks] : n.kind)), [['daily-summary:2026-11-28', 1]]);
  assert.equal(buildView(all, state, 'tasks', false, now).groups.length, 0);
  assert.deepEqual(buildNotifications([], [], [], [], now), []);
});
