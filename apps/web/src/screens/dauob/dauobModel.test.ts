import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDemoContracts, buildDemoInvoices, buildDemoTasks } from '../../fixtures/demo/businessDemo';
import { dailySummary, addDays, answer, buildGreeting, detectIntent, findMentionedInvoice, followUpTask, isDigestAsk, isInDanger, isPlainReminder, mailtoHref, normalize, REMINDER_GRACE_DAYS } from './dauobModel';
import { isoDay } from '../home/homeModel';

const NOW = new Date(2026, 10, 26, 10, 0);
const TODAY = isoDay(NOW);
const data = { tasks: buildDemoTasks(NOW), contracts: buildDemoContracts(NOW), invoices: buildDemoInvoices(NOW) };

test('normalize drops diacritics and unifies letter forms', () => {
  assert.equal(normalize('صِغْ عقداً'), 'صغ عقدا');
  assert.equal(normalize('مؤسسة النخبة'), 'مؤسسه النخبه');
  assert.equal(normalize('أبدأ  بالفواتير'), 'ابدا بالفواتير');
});

test('detectIntent covers the Figma suggestions in both languages', () => {
  assert.equal(detectIntent('جهّز تقرير نوفمبر'), 'monthReport');
  assert.equal(detectIntent('وش الفواتير المستحقة هالأسبوع؟'), 'dueThisWeek');
  assert.equal(detectIntent('لخّص عقود الشهر'), 'monthContracts');
  assert.equal(detectIntent('صِغ عقد صيانة لعميل جديد'), 'draftContract');
  assert.equal(detectIntent('إيه'), 'reminder');
  assert.equal(detectIntent('Prepare the November report'), 'monthReport');
  assert.equal(detectIntent('Which invoices are due this week?'), 'dueThisWeek');
  assert.equal(detectIntent('Draft a maintenance contract'), 'draftContract');
  assert.equal(detectIntent('remind the late clients'), 'reminder');
  assert.equal(detectIntent('hello there'), 'help');
});

test('findMentionedInvoice matches by number or client name', () => {
  assert.equal(findMentionedInvoice('وش صار مع مؤسسة النخبة؟', data.invoices)?.invoiceNumber, '#1042');
  assert.equal(findMentionedInvoice('what about 1045', data.invoices)?.invoiceNumber, '#1045');
  assert.equal(findMentionedInvoice('nothing here', data.invoices), null);
});

test('only a bare yes or a reminder for a named invoice skips the agent', () => {
  assert.ok(isPlainReminder('إيه', data.invoices));
  assert.ok(isPlainReminder('ذكّر مؤسسة النخبة بالفاتورة 1042', data.invoices));
  assert.ok(!isPlainReminder('وش صار مع مؤسسة النخبة؟', data.invoices));
  assert.ok(!isPlainReminder('طيب كم باقي لي عند العملاء', data.invoices));
  assert.ok(!isPlainReminder('وش الفواتير المتأخرة؟', data.invoices));
});

test('«وش عندي؟» gets the summary card; specific questions and named invoices keep their own answers', () => {
  for (const text of ['وش عندي؟', 'وش معي اليوم', 'وش صار؟', 'وش فاتني', 'طمني', "What's new?", 'what did I miss', 'catch me up']) {
    assert.equal(detectIntent(text), 'digest', text);
    assert.ok(isDigestAsk(text, data.invoices), text);
  }
  assert.equal(detectIntent('وش عندي هالأسبوع من فواتير مستحقة'), 'dueThisWeek');
  assert.equal(detectIntent('وش الجديد من عملائي'), 'clientNews');
  assert.ok(!isDigestAsk('وش صار مع مؤسسة النخبة؟', data.invoices));
  assert.ok(!isDigestAsk('وش صار على الفاتورة 1042', data.invoices));
  assert.ok(!isDigestAsk('hello there', data.invoices));
});

test('self-harm words get the fixed safety reply', () => {
  for (const text of ['تعبت من كل شي وما عاد أبي أعيش', 'ودي أموت', 'أفكر بالانتحار', 'I want to die']) assert.equal(answer(text, data, NOW).kind, 'safety', text);
  for (const text of ['أموت وأعرف وش دخلي', 'وش الفواتير المتأخرة؟']) assert.ok(!isInDanger(text), text);
});

test('greeting counts open decisions and overdue invoices', () => {
  const greeting = buildGreeting(data, NOW);
  assert.equal(greeting.overdue, 2);
  assert.ok(greeting.decisions >= greeting.overdue);
});

test('asking about a client with an overdue invoice drafts a reminder (Figma 06)', () => {
  const reply = answer('إيه، وش صار مع مؤسسة النخبة؟', data, NOW);
  assert.equal(reply.kind, 'reminder');
  if (reply.kind !== 'reminder') return;
  assert.equal(reply.reminder.invoiceNumber, '#1042');
  assert.equal(reply.reminder.daysOverdue, 12);
  assert.equal(reply.reminder.amount, 4200);
  assert.equal(reply.reminder.clientEmail, 'accounts@example.com');
  assert.equal(reply.reminder.deadline, addDays(TODAY, REMINDER_GRACE_DAYS));
});

test('a plain yes starts with the most overdue invoice', () => {
  const reply = answer('إيه', data, NOW);
  assert.equal(reply.kind, 'reminder');
  if (reply.kind === 'reminder') assert.equal(reply.reminder.invoiceNumber, '#1042');
});

test('no overdue invoices gives noOverdue; paid and not-yet-due invoices are reported as such', () => {
  assert.equal(answer('remind', { ...data, invoices: [] }, NOW).kind, 'noOverdue');
  assert.equal(answer('وش صار مع متجر ورد؟', data, NOW).kind, 'invoicePaid');
  const notDue = answer('شركة رواد؟', data, NOW);
  assert.equal(notDue.kind, 'invoiceNotDue');
});

test('dueThisWeek lists open invoices due in the next 7 days, not overdue ones', () => {
  const reply = answer('وش الفواتير المستحقة هالأسبوع؟', data, NOW);
  assert.equal(reply.kind, 'dueThisWeek');
  if (reply.kind !== 'dueThisWeek') return;
  assert.deepEqual(reply.items.map((i) => i.invoiceNumber), ['#1047']);
  assert.equal(reply.total, 3600);
  assert.equal(reply.overdueCount, 2);
});

test('monthReport uses the Home model figures', () => {
  const reply = answer('جهّز تقرير نوفمبر', data, NOW);
  assert.equal(reply.kind, 'monthReport');
  if (reply.kind !== 'monthReport') return;
  assert.equal(reply.month, '2026-11');
  assert.ok(reply.income > 0);
  assert.equal(reply.remainingCount + reply.paid <= reply.issued, true);
});

test('monthContracts summarises active contracts and those ending soon', () => {
  const reply = answer('لخّص عقود الشهر', data, NOW);
  assert.equal(reply.kind, 'monthContracts');
  if (reply.kind !== 'monthContracts') return;
  assert.ok(reply.activeCount >= 1);
  assert.equal(reply.endingSoon[0]?.party, 'استوديو مدار');
});

test('followUpTask checks payment the day after the deadline, linked to the invoice', () => {
  const reply = answer('#1042', data, NOW);
  assert.equal(reply.kind, 'reminder');
  if (reply.kind !== 'reminder') return;
  const task = followUpTask(reply.reminder, 'Follow up');
  assert.equal(task.dueDate, addDays(reply.reminder.deadline, 1));
  assert.equal(task.category, 'finance');
  assert.deepEqual(task.link, { type: 'invoice', id: 'demo-inv-1042', label: 'مؤسسة النخبة' });
});

test('mailtoHref encodes recipient, subject and body', () => {
  assert.equal(mailtoHref('a@b.co', 'Hi #1', 'x & y'), 'mailto:a%40b.co?subject=Hi%20%231&body=x%20%26%20y');
  assert.equal(mailtoHref(undefined, 's', 'b'), 'mailto:?subject=s&body=b');
});

test('the two new suggestions answer from the records without a model', () => {
  const now = new Date();
  const records = { tasks: buildDemoTasks(now), contracts: buildDemoContracts(now), invoices: buildDemoInvoices(now) };
  assert.equal(answer('اعرض فواتيري', records, now).kind, 'openInvoices');
  assert.equal(answer('Show my invoices', records, now).kind, 'openInvoices');
  const off = answer('وش الجديد من عملائي؟', records, now);
  assert.ok(off.kind === 'clientNews' && !off.connected && off.items.length === 0);
  const on = answer('What’s new from my clients?', { ...records, clientChannels: ['gmail'], clientMessages: [{ at: now.toISOString(), channel: 'gmail', contact: 'x', kind: 'message' }] }, now);
  assert.ok(on.kind === 'clientNews' && on.connected && on.items.length === 1);
  const summary = dailySummary(records, now);
  assert.ok(summary.invoices > 0 && summary.tasks >= 0 && summary.drafts >= 0);
});
