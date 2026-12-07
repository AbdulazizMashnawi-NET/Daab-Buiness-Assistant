import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ExternalEvent } from '../../services/dauobInbox';
import { newMail, todayCalendar } from '../../services/morningCalendar';
import type { Contract, Invoice } from '../../types/business';
import type { Task } from '../../types/task';
import type { AttentionItem } from './homeModel';
import { calendarAppointments, mailForTasks, mailTaskAdded, mailTaskInput, mergeAppointments, newMessages, overdueItems, taskAppointments } from './morningModel';

const now = new Date(2026, 11, 6, 8, 0);
const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString();
const event = (id: string, hours: number, kind: ExternalEvent['kind'] = 'message') =>
  ({ id, at: ago(hours), thread: `whatsapp:${id}`, channel: 'whatsapp', contact: id, kind, replied: false }) as ExternalEvent;

test('new messages: the last day, plus older ones still waiting for the owner', () => {
  const found = newMessages([event('recent', 2), event('old', 30), event('claim', 72, 'payment_claim'), event('done', 1)], ['done'], now);
  assert.deepEqual(found.items.map((e) => e.id), ['claim', 'recent']);
  assert.equal(found.waiting, 1);
});

test('overdue items are the overdue invoices only', () => {
  const item = (type: AttentionItem['type'], status: AttentionItem['status']) => ({ type, status }) as AttentionItem;
  assert.equal(overdueItems([item('invoice', 'overdue'), item('invoice', 'due'), item('contract', 'due')]).length, 1);
});

test('appointments: today’s tasks with an hour and calendar entries, whole day first', () => {
  const task = (id: string, dueDate: string, dueTime: string | null, completed = false) => ({ id, title: id, dueDate, dueTime, completed }) as Task;
  const tasks = taskAppointments([task('noon', '2026-12-06', '12:00'), task('anytime', '2026-12-06', null), task('tomorrow', '2026-12-07', '09:00'), task('done', '2026-12-06', '10:00', true)], now);
  const calendar = calendarAppointments([
    { title: 'meeting', start: new Date(2026, 11, 6, 9, 30).toISOString(), allDay: false },
    { title: 'holiday', start: '2026-12-06', allDay: true },
  ]);
  assert.deepEqual(mergeAppointments(tasks, calendar).map((a) => a.title), ['holiday', 'meeting', 'noon']);
});

test('the calendar is asked for today only, and a missing connection is said', async () => {
  let asked: { url: string; body: { from: string; to: string } } | undefined;
  const answer = (body: object, status = 200) =>
    (async (url: unknown, init?: RequestInit) => {
      asked = { url: String(url), body: JSON.parse(String(init?.body)) };
      return new Response(JSON.stringify(body), { status });
    }) as typeof fetch;

  assert.deepEqual(await todayCalendar(now, answer({ connected: true, events: [], more: false })), { events: [], more: false });
  assert.match(asked!.url, /calendar\/events$/);
  assert.equal(asked!.body.from, new Date(2026, 11, 6).toISOString());
  assert.equal(asked!.body.to, new Date(2026, 11, 7).toISOString());
  assert.deepEqual(await todayCalendar(now, answer({ connected: false })), { error: 'notConnected' });
  assert.deepEqual(await todayCalendar(now, answer({}, 502)), { error: 'failed' });
});

test('new mail asks for the past day’s unread, leaves excluded contacts out and keeps no preview', async () => {
  let body: unknown;
  const fetchFn = (async (_url: unknown, init?: RequestInit) => {
    body = JSON.parse(String(init?.body));
    return new Response(JSON.stringify({ connected: true, messages: [{ id: '1', from: 'a', subject: 's', snippet: 'p' }] }));
  }) as typeof fetch;
  assert.deepEqual(await newMail(['x@y.com'], fetchFn), { mails: [{ id: '1', from: 'a', subject: 's' }], full: false });
  assert.deepEqual(body, { query: 'is:unread category:primary', days: 1, excluded: ['x@y.com'] });
});

const party = (name: string) => ({ name, role: 'client' as const });
const contract = { id: 'c1', title: 'تطوير موقع', firstParty: party('مكتبي'), secondParty: party('شركة الأفق') } as unknown as Contract;
const invoice = { id: 'i1', invoiceNumber: 'INV-7', client: party('Noura Ali'), vendor: party('مكتبي') } as unknown as Invoice;

test('mail from a client in the records comes first, linked to the contract or invoice', () => {
  const mails = [
    { id: 'm1', from: 'Newsletter', subject: 'Weekly' },
    { id: 'm2', from: '  noura   ALI ', subject: 'Payment' },
    { id: 'm3', from: 'شركة الأفق', subject: 'تعديل' },
    { id: 'm4', from: 'مكتبي', subject: 'own' },
  ];
  const sorted = mailForTasks(mails, [contract], [invoice]);
  assert.deepEqual(sorted.map((m) => m.id), ['m2', 'm3', 'm1', 'm4']);
  assert.deepEqual(sorted[0].link, { type: 'invoice', id: 'i1', label: 'Noura Ali' });
  assert.deepEqual(sorted[1].link, { type: 'contract', id: 'c1', label: 'شركة الأفق' });
  assert.equal(sorted[2].link, null);
  // The owner's own side of a contract is not a client.
  assert.equal(sorted[3].link, null);
});

test('a mail becomes a task due today, and is known as added once that task exists', () => {
  const [mail] = mailForTasks([{ id: 'm2', from: 'Noura Ali', subject: 'Payment' }], [], [invoice]);
  const title = (from: string, subject: string) => `رد على ${from}: ${subject}`;
  const input = mailTaskInput(mail, now, title);
  assert.deepEqual(input, { title: 'رد على Noura Ali: Payment', priority: 'medium', dueDate: '2026-12-06', dueTime: null, category: 'work', link: { type: 'invoice', id: 'i1', label: 'Noura Ali' } });
  assert.equal(mailTaskAdded(mail, [{ title: input.title, completed: false } as Task], now, title), true);
  assert.equal(mailTaskAdded(mail, [], now, title), false);
});
