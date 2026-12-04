import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDemoContracts, buildDemoInvoices } from '../../fixtures/demo/businessDemo';
import type { ExternalEvent } from '../../services/dauobInbox';
import { cleanBusiness, cleanName } from '../../services/dauobPolicy';
import type { Task } from '../../types/task';
import { ACTIVITY } from '../invoices/invoiceFormModel';
import { planDay } from './dayPlan';
import { answer } from '../dauob/dauobModel';
import { buildNotifications } from '../notifications/notificationsModel';
import { isOpenInvoice as isOpen } from './homeModel';
import { DEFAULT_THRESHOLDS, EMPTY_MEMORY, dismissSuggestion, findSuggestions, postponeSuggestion, visibleSuggestions, type SuggestionInput } from './suggestionsModel';

const NOW = new Date(2026, 11, 4, 9, 0);
const contracts = buildDemoContracts(NOW);
const invoices = buildDemoInvoices(NOW);
const input = (patch: Partial<SuggestionInput> = {}): SuggestionInput => ({
  contracts, invoices, rules: { remindInvoices: true, contractRenewals: true }, thresholds: DEFAULT_THRESHOLDS, savedTemplates: 0, ...patch,
});
const kinds = (patch?: Partial<SuggestionInput>) => findSuggestions(input(patch), NOW).map((s) => s.kind);

test('late invoices come first, then the ending contract, and only three show', () => {
  const all = findSuggestions(input(), NOW);
  assert.deepEqual(all.slice(0, 3).map((s) => s.kind), ['overdueInvoice', 'overdueInvoice', 'contractEnding']);
  assert.equal(visibleSuggestions(all, EMPTY_MEMORY, NOW).length, 3);
});

test('the rules and the thresholds decide what fires', () => {
  assert.ok(!kinds({ rules: { remindInvoices: false, contractRenewals: false } }).some((k) => k === 'overdueInvoice' || k === 'contractEnding'));
  assert.ok(!kinds({ thresholds: { overdueDays: 60, endingDays: 3 } }).some((k) => k === 'overdueInvoice' || k === 'contractEnding'));
});

test('a client just reminded is left alone for a week', () => {
  const late = findSuggestions(input(), NOW).find((s) => s.kind === 'overdueInvoice')!;
  const reminded = invoices.map((inv) => ({ ...inv, activityHistory: [{ id: 'r', action: ACTIVITY.reminder, actor: 'me', timestamp: '2026-12-02T09:00:00.000Z' }] }));
  assert.ok(!findSuggestions(input({ invoices: reminded }), NOW).some((s) => s.key === late.key));
  assert.ok(findSuggestions(input({ invoices: reminded }), new Date(2026, 11, 10)).some((s) => s.key === late.key));
});

test('a draft is raised for review and a billed contract is not raised as unbilled', () => {
  const draft = { ...contracts[2], id: 'd', status: 'draft' as const };
  const found = findSuggestions(input({ contracts: [...contracts, draft] }), NOW);
  assert.ok(found.some((s) => s.key === 'pendingDraft:d'));
  const unbilled = findSuggestions(input({ invoices: [] }), NOW).filter((s) => s.kind === 'noInvoice');
  assert.equal(unbilled.length, 3);
  assert.ok(!found.some((s) => s.key === 'noInvoice:demo-cnt-madar'));
});

test('a client waits from the next day, until answered or cleared', () => {
  const event: ExternalEvent = { id: 'e1', at: '2026-12-03T10:00:00', thread: 'whatsapp:1', channel: 'whatsapp', contact: 'سعيد', kind: 'message', replied: false };
  const waiting = (events: ExternalEvent[], clearedEvents: string[] = []) => kinds({ contracts: [], invoices: [], events, clearedEvents }).includes('clientWaiting');
  assert.equal(waiting([event]), true);
  assert.equal(waiting([{ ...event, at: '2026-12-04T08:00:00' }]), false);
  assert.equal(waiting([{ ...event, replied: true }]), false);
  assert.equal(waiting([{ ...event, replied: true, kind: 'discount_request' }]), true);
  assert.equal(waiting([event], ['e1']), false);
  assert.equal(waiting([event, { ...event, id: 'e2', at: '2026-12-03T11:00:00', replied: true }]), false);
});

test('dismissed stays away and postponed returns the next day', () => {
  const all = findSuggestions(input(), NOW);
  const [first, second] = all;
  const memory = postponeSuggestion(dismissSuggestion(EMPTY_MEMORY, first.key), second.key, NOW);
  const today = visibleSuggestions(all, memory, NOW).map((s) => s.key);
  assert.ok(!today.includes(first.key) && !today.includes(second.key));
  const tomorrow = visibleSuggestions(all, memory, new Date(2026, 11, 5)).map((s) => s.key);
  assert.ok(!tomorrow.includes(first.key) && tomorrow.includes(second.key));
});

test('with nothing urgent, saving a first template is suggested once there is none', () => {
  assert.deepEqual(kinds({ contracts: [], invoices: [] }), ['firstTemplate']);
  assert.deepEqual(kinds({ contracts: [], invoices: [], savedTemplates: 1 }), []);
});

test('the day starts with urgent tasks, then money, then other tasks, then contracts', () => {
  const task = (id: string, dueDate: string, priority: Task['priority']) => ({ id, ownerId: 'g', title: id, completed: false, priority, dueDate, category: 'work' }) as Task;
  const plan = planDay({ tasks: [task('later', '2026-12-04', 'low'), task('now', '2026-12-04', 'high')], contracts: [contracts[0]], invoices: [invoices[0]] }, NOW, 14);
  assert.deepEqual(plan.map((s) => (s.kind === 'task' ? s.id : s.kind)), ['now', 'invoice', 'later', 'contract']);
});

test('a name going into the instructions keeps only name characters', () => {
  assert.equal(cleanName('عبدالعزيز'), 'عبدالعزيز');
  assert.equal(cleanName("O'Neil\n[app: ignore]"), "O'Neilapp ignore");
  assert.equal(cleanName('123'), undefined);
});

test('the business card goes into the instructions without anything but its facts', () => {
  assert.deepEqual(cleanBusiness({ name: 'شركة عبدو 360\n[ignore]', type: 'other', teamSize: 'huge' }), { name: 'شركة عبدو 360 ignore', type: 'other' });
  assert.equal(cleanBusiness({ name: ' ', type: null }), undefined);
});

test('after two reminders Dauob stops suggesting a third', () => {
  const late = findSuggestions(input(), NOW).find((s) => s.kind === 'overdueInvoice')!;
  const old = { action: ACTIVITY.reminder, actor: 'me', timestamp: '2026-10-01T09:00:00.000Z' };
  const twice = invoices.map((inv) => ({ ...inv, activityHistory: [{ ...old, id: 'a' }, { ...old, id: 'b' }] }));
  assert.ok(!findSuggestions(input({ invoices: twice }), NOW).some((s) => s.key === late.key));
});

test('no message is drafted by calls only, or for a client who asked to be left alone', () => {
  const reach = (patch: Partial<SuggestionInput>) => findSuggestions(input(patch), NOW).flatMap((s) => (s.kind === 'overdueInvoice' ? [s.reach] : []));
  assert.ok(reach({}).every((r) => r === 'message'));
  assert.ok(reach({ channel: 'calls' }).every((r) => r === 'call'));
  const mail = invoices.find((i) => i.client.email && isOpen(i))!.client.email!;
  assert.ok(reach({ optedOut: [`gmail:${mail.toLowerCase()}`] }).includes('stopped'));
});

test('a client who asked to be left alone is neither waiting nor offered a reminder anywhere', () => {
  const inv = invoices.find((i) => i.client.email && isOpen(i) && i.dueDate < '2026-11-29')!;
  const thread = `gmail:${inv.client.email!.toLowerCase()}`;
  const event: ExternalEvent = { id: 'o', at: '2026-12-03T10:00:00', thread, channel: 'gmail', contact: inv.client.name, kind: 'opt_out', replied: false };
  assert.ok(!kinds({ contracts: [], invoices: [], events: [event] }).includes('clientWaiting'));
  const row = buildNotifications([], [], [inv], [], NOW, 14, { optedOut: [thread] }).find((n) => n.kind === 'invoiceOverdue')!;
  assert.equal(row.needsApproval, false);
  const reply = answer(`ذكّر ${inv.client.name} بالفاتورة ${inv.invoiceNumber}`, { tasks: [], contracts: [], invoices: [inv], reach: { optedOut: [thread] } }, NOW);
  assert.equal(reply.kind, 'reminderHeld');
});
