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

test('a display change to what is already shown is refused, and only the part that differs is applied', () => {
  const dark = { theme: 'dark', resolvedTheme: 'dark', language: 'ar' } as const;
  const followsDevice = { theme: 'system', resolvedTheme: 'dark', language: 'ar' } as const;
  const set = (args: Record<string, unknown>, display: Parameters<typeof planAction>[4]) => planAction('set_appearance', args, data, NOW, display);

  assert.ok(set({ theme: 'dark' }, dark).error);
  assert.ok(set({ language: 'ar' }, dark).error);
  assert.ok(set({ theme: 'dark', language: 'ar' }, dark).error);
  assert.ok(set({ theme: 'dark' }, followsDevice).error);
  assert.ok(set({ theme: 'system' }, followsDevice).error);
  assert.deepEqual(set({ theme: 'light' }, dark).action, { type: 'appearance', theme: 'light', language: undefined });
  assert.deepEqual(set({ theme: 'system' }, dark).action, { type: 'appearance', theme: 'system', language: undefined });
  assert.deepEqual(set({ theme: 'dark', language: 'en' }, dark).action, { type: 'appearance', theme: undefined, language: 'en' });
});

test('a name is changed only by a card, and says what clients will see', () => {
  const names = { account: 'سارة', business: '', guest: false };
  const plan = (args: Record<string, unknown>, extra = {}) => planAction('set_names', args, { ...data, names: { ...names, ...extra } }, NOW);
  assert.deepEqual(plan({ accountName: ' نورة ' }).action, { type: 'setNames', account: 'نورة', client: undefined, previousAccount: 'سارة', clientSeen: 'نورة' });
  assert.deepEqual(plan({ accountName: 'نورة' }, { intro: 'استوديو نور' }).action, { type: 'setNames', account: 'نورة', client: undefined, previousAccount: 'سارة', clientSeen: 'استوديو نور' });
  assert.deepEqual(plan({ clientName: 'استوديو نور' }).action, { type: 'setNames', account: undefined, client: 'استوديو نور', previousAccount: 'سارة', clientSeen: 'استوديو نور' });
  assert.ok(plan({ accountName: 'سارة' }).error);
  assert.ok(plan({}).error);
  assert.ok(plan({ accountName: 'نورة' }, { guest: true }).error);
});

test('a print card finds the one invoice or contract meant, and asks when several match', () => {
  const byNumber = plan('print_document', { record: 'الفاتورة 1042' }).action;
  assert.ok(byNumber?.type === 'print' && byNumber.kind === 'invoice' && byNumber.label === '#1042');
  const byClient = plan('print_document', { kind: 'invoice', record: 'فاتورة مكتب الأفق' }).action;
  assert.ok(byClient?.type === 'print' && byClient.label === '#1045');
  const byTitle = plan('print_document', { record: 'عقد تصميم الموقع' }).action;
  assert.ok(byTitle?.type === 'print' && byTitle.kind === 'contract' && byTitle.label === 'عقد تصميم موقع');
  const byParty = plan('print_document', { kind: 'contract', record: 'النخبة' }).action;
  assert.ok(byParty?.type === 'print' && byParty.id === 'demo-cnt-nokhba');
  const several = plan('print_document', { record: 'عقد تصميم' });
  assert.match(several.error ?? '', /Several match.*مدار.*رواد/);
  assert.ok(plan('print_document', { record: 'عقد الصيانة' }).error);
  assert.ok(plan('print_document', { record: '9999' }).error);
  assert.ok(plan('print_document', { record: 'اطبع' }).error);
});

test('a print card reads Arabic-Indic digits', () => {
  const found = plan('print_document', { record: 'فاتورة ١٠٤٢' }).action;
  assert.ok(found?.type === 'print' && found.label === '#1042');
});

test('«عقد» or «فاتورة» in his words picks the kind of document', () => {
  const contract = plan('print_document', { record: 'عقد النخبة' }).action;
  assert.ok(contract?.type === 'print' && contract.id === 'demo-cnt-nokhba');
  const invoice = plan('print_document', { record: 'فاتورة النخبة' }).action;
  assert.ok(invoice?.type === 'print' && invoice.label === '#1042');
});
