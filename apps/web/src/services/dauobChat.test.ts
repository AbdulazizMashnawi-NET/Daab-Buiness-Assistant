import assert from 'node:assert/strict';
import test from 'node:test';
import { chatRound, validContents, type ChatModel, type ChatModelRequest } from '../../dauobAgent';
import { buildDemoContracts, buildDemoInvoices, buildDemoTasks } from '../fixtures/demo/businessDemo';
import { askDauob, splitSuggestions } from './dauobChat';
import { DAUOB_CHAT_LIMITS, DAUOB_TOOLS } from './dauobPolicy';
import { runDauobTool, safeText } from './dauobTools';

const NOW = new Date(2026, 10, 26, 10, 0);
const data = { tasks: buildDemoTasks(NOW), contracts: buildDemoContracts(NOW), invoices: buildDemoInvoices(NOW) };
const rules = { maxDiscount: 10, remindInvoices: true };

/** The browser loop talking to the real server round, with a fake model behind it. */
function via(model: ChatModel): typeof fetch {
  return (async (_url: unknown, init: RequestInit) => {
    const result = await chatRound(JSON.parse(init.body as string), model);
    return new Response(JSON.stringify(result.body), { status: result.status });
  }) as typeof fetch;
}

const call = (name: string, args: object = {}) => ({ role: 'model', parts: [{ functionCall: { id: 'c1', name, args }, thoughtSignature: 'sig' }] });
const say = (text: string) => ({ role: 'model', parts: [{ text }] });
const ask = (model: ChatModel, message = 'وش المتأخر؟') => askDauob(message, [], data, { lang: 'ar', rules, now: NOW, fetchFn: via(model) });

test('no tool ever returns contact details, tax numbers, notes or attachments', () => {
  const args = { number: '1042', status: 'all', filter: 'open' };
  const out = JSON.stringify(DAUOB_TOOLS.map((name) => runDauobTool(name, args, data, NOW).response));
  assert.doesNotMatch(out, /"(email|phone|taxId|address|notes|attachments|clientEmail|ownerId)"|@/);
  assert.equal(safeText('اتصل 0551234567 أو a@b.com'), 'اتصل … أو …');
});

test('list tools cap the rows but total every match', () => {
  const many = Array.from({ length: 50 }, (_, i) => ({ ...data.invoices[0], id: `i${i}`, total: 10 }));
  const { response } = runDauobTool('list_invoices', {}, { ...data, invoices: many }, NOW);
  assert.equal(response.count, 50);
  assert.equal((response.rows as unknown[]).length, DAUOB_CHAT_LIMITS.rows);
  assert.deepEqual(response.total, { [many[0].currency]: 500 });
});

test('the loop runs a tool, passes the model content back untouched and returns the reply', async () => {
  const seen: ChatModelRequest[] = [];
  const result = await ask(async (request) => {
    seen.push(structuredClone(request));
    return seen.length === 1 ? call('list_invoices', { status: 'overdue' }) : say('عندك **فاتورتين** متأخرتين.');
  });
  assert.equal(result?.reply, 'عندك فاتورتين متأخرتين.');
  const [, modelTurn, toolTurn] = seen[1].contents;
  assert.deepEqual(modelTurn, call('list_invoices', { status: 'overdue' }));
  assert.equal(toolTurn.parts[0].functionResponse.id, 'c1');
  assert.equal(toolTurn.parts[0].functionResponse.response.count, 2);
});

test('show_reminder hands the locally computed draft to the screen', async () => {
  let n = 0;
  const result = await ask(async () => (n++ === 0 ? call('show_reminder', { number: '1042' }) : say('جهزت لك المسودة.')));
  assert.equal(result?.reminder?.invoiceNumber, '#1042');
  assert.equal(result?.reminder?.amount, 4200);
});

test('a model that never stops calling tools is cut off', async () => {
  const allowed: boolean[] = [];
  const result = await ask(async ({ allowTools }) => {
    allowed.push(allowTools);
    return call('get_overview');
  });
  assert.equal(result, null);
  assert.equal(allowed.filter(Boolean).length, DAUOB_CHAT_LIMITS.toolSteps);
  assert.equal(allowed.at(-1), false);
});

test('an unknown function, a model error or a long message gives no answer, so the screen falls back', async () => {
  assert.equal(await ask(async () => call('delete_invoice')), null);
  assert.equal(await ask(async () => { throw new Error('503 busy'); }), null);
  assert.equal(await ask(async () => say('x'), 'a'.repeat(DAUOB_CHAT_LIMITS.message + 1)), null);
});

test('the server refuses foreign parts and oversized conversations', () => {
  assert.ok(validContents([{ role: 'user', parts: [{ text: 'hi' }] }]));
  assert.ok(!validContents([{ role: 'system', parts: [{ text: 'hi' }] }]));
  assert.ok(!validContents([{ role: 'user', parts: [{ inlineData: { data: 'x' } }] }]));
  assert.ok(!validContents([call('delete_invoice')]));
  assert.ok(!validContents([{ role: 'user', parts: [{ text: 'a'.repeat(DAUOB_CHAT_LIMITS.conversation) }] }]));
});

test('«due within» finds upcoming invoices even when the model also asks for overdue ones', () => {
  const rows = (args: Record<string, unknown>) => runDauobTool('list_invoices', args, data, NOW).response.count;
  assert.equal(rows({ dueWithinDays: 7, status: 'overdue' }), rows({ dueWithinDays: 7 }));
  assert.ok((rows({ dueWithinDays: 7 }) as number) > 0);
});

test('draft_contract hands the request to the screen and an empty one does nothing', async () => {
  let n = 0;
  const model = async () => (n++ % 2 === 0 ? call('draft_contract', { request: 'عقد صيانة لشركة رواد', ourRole: 'buyer' }) : say('أجهزها لك.'));
  assert.equal((await ask(model, 'محمد، 3000 ريال'))?.draftRequest, undefined);
  const result = await ask(model, 'هو ينفذ وأنا أدفع');
  assert.equal(result?.draftRequest, 'عقد صيانة لشركة رواد');
  assert.equal(result?.draftRole, 'buyer');
  assert.equal(runDauobTool('draft_contract', { request: 'عقد' }, data, NOW).draftRequest, undefined);
  assert.equal(runDauobTool('draft_contract', { request: '  ' }, data, NOW).draftRequest, undefined);
});

test('a reply that claims a card without calling the tool is sent back, then dropped', async () => {
  const claim = say('تم تعديل المسودة، راجع البطاقة المحدثة.');
  let n = 0;
  const fixed = await ask(async () => [claim, call('draft_contract', { request: 'عقد بمبلغ 4500', ourRole: 'provider' }), claim][n++], 'أنا اللي أنفذه');
  assert.equal(fixed?.draftRequest, 'عقد بمبلغ 4500');
  assert.equal(await ask(async () => claim), null);
});

test('a new draft for the open draft’s party becomes an edit of it', async () => {
  const model = () => {
    let n = 0;
    return async () => (n++ === 0 ? call('draft_contract', { request: 'عقد تصوير مع سعيد', ourRole: 'buyer' }) : say('تمام.'));
  };
  const open = (message: string) => askDauob(message, [{ role: 'user', text: 'أنا أدفع' }], data, { lang: 'ar', rules, now: NOW, openParty: 'سعيد', fetchFn: via(model()) });
  const edited = await open('احذف بند السرية');
  assert.equal(edited?.draftEdit, 'احذف بند السرية');
  assert.equal(edited?.draftRequest, undefined);
  assert.equal((await open('ابي عقد جديد مع سعيد'))?.draftRequest, 'عقد تصوير مع سعيد');
});

test('the suggestions line is split off the answer', () => {
  assert.deepEqual(splitSuggestions('عندك فاتورتين.\nSUGGEST: مين متأخر؟ | «ذكّر النخبة» | مين متأخر؟'), { reply: 'عندك فاتورتين.', suggestions: ['مين متأخر؟', 'ذكّر النخبة'] });
  assert.deepEqual(splitSuggestions('بس كذا.'), { reply: 'بس كذا.', suggestions: [] });
});
