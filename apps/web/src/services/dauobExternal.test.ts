import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  claimsPayment,
  handleClientMessage,
  identityLine,
  isSafeReply,
  startNegotiation,
  understandWithoutModel,
  withIdentity,
  type Negotiation,
  type Understanding,
} from './dauobExternal';

const limits = { maxDiscount: 10, maxDeferralDays: 14 };
const hear = (text: string, understanding: Understanding, negotiation: Negotiation | null = null) =>
  handleClientMessage(text, understanding, { ownerName: 'عبدالعزيز', limits, negotiation });
const opening = identityLine('عبدالعزيز', 'ar');

test('every reply opens with Dauob and the owner’s real name', () => {
  const replies = [
    hear('كم الباقي علينا؟', { intent: 'question', reply: 'أنا دؤوب المدير المالي.\nأبشر، بوصل سؤالك.' }),
    hear('حولنا المبلغ اليوم', { intent: 'other' }),
    hear('نبي خصم 5%', { intent: 'discount', percent: 5 }),
    hear('نبي خصم 50%', { intent: 'discount', percent: 50 }),
  ];
  for (const r of replies) assert.ok(r.reply.startsWith(`${opening}.\n`), r.reply);
  assert.ok(!replies[0].reply.includes('المدير المالي'));
  assert.throws(() => withIdentity('أهلاً', '  ', 'ar'));
});

test('a payment claim only asks the owner to verify, whatever the model called it', () => {
  for (const text of ['سددنا الفاتورة 1042', 'تم التحويل، مرفق الإيصال', 'حولت لكم أمس', 'We have paid invoice 1042']) {
    assert.ok(claimsPayment(text), text);
    const r = hear(text, { intent: 'accept' });
    assert.equal(r.brief, 'payment_claim');
    assert.doesNotMatch(r.reply, /مدفوعة|marked as paid/);
  }
  assert.ok(!claimsPayment('متى موعد الدفعة القادمة؟'));
});

test('nothing is offered before the owner lets the negotiation start', () => {
  const asked = hear('نبي خصم 8%', { intent: 'discount', percent: 8 });
  assert.equal(asked.negotiation?.status, 'awaiting_approval');
  assert.doesNotMatch(asked.reply, /\d/);
  // Still waiting: a second push gets no offer either.
  const again = hear('ها وش قلتوا على خصم 8%؟', { intent: 'discount', percent: 8 }, asked.negotiation);
  assert.doesNotMatch(again.reply, /\d/);
});

test('an approved negotiation opens below the limit and returns to the owner on agreement', () => {
  const asked = hear('نبي خصم 10%', { intent: 'discount', percent: 10 });
  const started = startNegotiation(asked.negotiation!, limits, 'عبدالعزيز', 'ar')!;
  assert.equal(started.negotiation?.offer, 5);
  assert.match(started.reply, /خصم 5%/);
  const pushed = hear('قليل', { intent: 'reject' }, started.negotiation);
  assert.equal(pushed.negotiation?.offer, 10);
  const agreed = hear('تمام موافقين', { intent: 'accept' }, pushed.negotiation);
  assert.equal(agreed.brief, 'negotiation_agreed');
  assert.equal(agreed.negotiation?.status, 'agreed');
});

test('Dauob stops as soon as the request passes the limit', () => {
  assert.equal(hear('نبي خصم 30%', { intent: 'discount', percent: 30 }).brief, 'negotiation_over_limit');
  const active: Negotiation = { kind: 'discount', requested: 8, offer: 5, status: 'active' };
  const over = hear('ما يكفي، عطنا 25%', { intent: 'discount', percent: 25 }, active);
  assert.equal(over.negotiation?.status, 'over_limit');
  assert.doesNotMatch(over.reply, /\d/);
  const refused = hear('لا', { intent: 'reject' }, { ...active, offer: 10, requested: 10 });
  assert.equal(refused.brief, 'negotiation_declined');
  assert.equal(startNegotiation({ kind: 'deferral', requested: 30, offer: 0, status: 'awaiting_approval' }, limits, 'x', 'ar'), null);
});

test('a model reply may not state a figure or commit to anything', () => {
  assert.ok(isSafeReply('أبشر، بوصل سؤالك ونرجع لك.'));
  for (const bad of ['عطيناك خصم', 'الباقي ٥٠٠ ريال', 'موافقين', 'Your invoice is marked paid', 'see http://x.co']) assert.ok(!isSafeReply(bad), bad);
});

test('limits hold without a model', () => {
  assert.deepEqual(understandWithoutModel('نبي خصم ٢٠٪'), { intent: 'discount', percent: 20 });
  assert.deepEqual(understandWithoutModel('ممكن تأجيل 30 يوم'), { intent: 'deferral', days: 30 });
});
