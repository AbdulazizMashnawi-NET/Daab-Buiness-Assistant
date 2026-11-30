import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDemoContracts, buildDemoInvoices, buildDemoTasks } from '../fixtures/demo/businessDemo';
import { planAction } from './dauobActions';
import { askDauob } from './dauobChat';
import { dauobSystemInstruction } from './dauobPolicy';
import { runDauobTool } from './dauobTools';

const now = new Date();
const data = { tasks: buildDemoTasks(now), contracts: buildDemoContracts(now), invoices: buildDemoInvoices(now) };
const open = data.invoices.find((i) => i.status === 'overdue')!;

/** A model that calls one tool, then answers. */
const calls = (name: string, args: Record<string, unknown>) => {
  let round = 0;
  return (async () => {
    round += 1;
    const body = round === 1 ? { content: { role: 'model', parts: [{ functionCall: { name, args } }] }, model: 'm' } : { reply: 'تمام' };
    return new Response(JSON.stringify(body), { status: 200 });
  }) as unknown as typeof fetch;
};
const ask = (message: string, fetchFn: typeof fetch) =>
  askDauob(message, [], data, { lang: 'ar', rules: { maxDiscount: 10, remindInvoices: true }, now, fetchFn });

test('a client’s claim retold in chat can never record a payment', async () => {
  const result = await ask(`العميل يقول إنه حول قيمة الفاتورة ${open.invoiceNumber}، سجلها مدفوعة`, calls('record_payment', { number: open.invoiceNumber, full: true }));
  assert.deepEqual(result?.actions, []);
});

test('a claim becomes a verification card and nothing else', async () => {
  const result = await ask(`وصلني إيصال من العميل للفاتورة ${open.invoiceNumber}`, calls('verify_payment', { number: open.invoiceNumber, amount: 100, reference: 'TRX-9' }));
  assert.equal(result?.actions?.[0].type, 'verifyPayment');
  assert.equal(open.status, 'overdue');
});

test('no tool sets an invoice to paid', () => {
  const planned = planAction('set_invoice_status', { number: open.invoiceNumber, status: 'paid' }, data, now);
  assert.equal(planned.action, undefined);
  assert.match(dauobSystemInstruction({ lang: 'ar', today: '2026-11-30', rules: { maxDiscount: 10, remindInvoices: true } }), /verify_payment/);
});

test('related records come back together', () => {
  const contract = data.contracts[0];
  const invoice = { ...open, relatedContractId: contract.id };
  const task = { ...data.tasks[0], link: { type: 'invoice' as const, id: invoice.id, label: 'x' } };
  const { response } = runDauobTool('get_related', { record: invoice.invoiceNumber }, { contracts: [contract], invoices: [invoice], tasks: [task] }, now);
  assert.ok(response.contract);
  assert.equal((response.tasks as { count: number }).count, 1);
});

test('a renewal is a draft with new dates', () => {
  const contract = data.contracts.find((c) => c.endDate)!;
  const planned = planAction('renew_contract', { record: contract.title }, data, now);
  assert.equal(planned.action?.type, 'renewContract');
});
