import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDemoContracts, buildDemoInvoices, buildDemoTasks } from '../fixtures/demo/businessDemo';
import { ACTION_TOOLS, invoiceFromAction, invoiceWithPayment, planAction } from './dauobActions';

const NOW = new Date(2026, 10, 26, 10, 0);
const data = { tasks: buildDemoTasks(NOW), contracts: buildDemoContracts(NOW), invoices: buildDemoInvoices(NOW) };
const plan = (name: Parameters<typeof planAction>[0], args: Record<string, unknown>) => planAction(name, args, data, NOW);

test('nothing Dauob can propose deletes, sends, signs or pays', () => {
  assert.doesNotMatch(ACTION_TOOLS.join(' '), /delete|remove|send|sign|pay_|transfer/);
});

test('a proposal with something missing asks instead of guessing', () => {
  assert.ok(plan('create_task', {}).error);
  assert.ok(plan('create_task', { title: 'متابعة' }).error);
  assert.ok(plan('create_invoice', { client: 'رواد', items: [{ description: 'تصميم', unitPrice: 100 }] }).error);
  assert.ok(plan('record_payment', { number: '1042' }).error);
  const linked = plan('create_task', { title: 'متابعة', noDueDate: true, record: '1042' }).action;
  assert.equal(linked?.type === 'createTask' && linked.input.link?.type, 'invoice');
  assert.ok(plan('create_invoice', { client: 'رواد', items: [{ description: 'تصميم' }] }).error);
  assert.ok(plan('record_payment', { number: '9999' }).error);
  assert.ok(plan('record_payment', { number: '1042', amount: 999999 }).error);
  assert.ok(plan('update_task', { title: 'ما فيه مهمة كذا', completed: true }).error);
});

test('an approved invoice is totalled and keeps the saved client details', () => {
  const { action } = plan('create_invoice', { client: 'مؤسسة النخبة', items: [{ description: 'تصميم', quantity: 2, unitPrice: 1000 }], dueDate: '2026-12-10', vat: true });
  assert.ok(action?.type === 'createInvoice');
  assert.equal(action.total, 2300);
  const invoice = invoiceFromAction(action, data, { name: 'استوديو نور' }, '2026-11-26');
  assert.equal(invoice.total, 2300);
  assert.equal(invoice.status, 'pending');
  assert.equal(invoice.vendor.name, 'استوديو نور');
  assert.equal(invoice.client.email, 'accounts@example.com');
  assert.ok(!data.invoices.some((i) => i.invoiceNumber === invoice.invoiceNumber));
});

test('recording a payment closes the invoice only when nothing remains', () => {
  const { action } = plan('record_payment', { number: '1042', full: true });
  assert.ok(action?.type === 'recordPayment');
  assert.equal(action.remainingAfter, 0);
  const inv = data.invoices.find((i) => i.id === action.invoiceId)!;
  assert.equal(invoiceWithPayment(inv, action.amount, '2026-11-26').status, 'paid');
  assert.equal(invoiceWithPayment(inv, 100, '2026-11-26').status, 'partially_paid');
});
