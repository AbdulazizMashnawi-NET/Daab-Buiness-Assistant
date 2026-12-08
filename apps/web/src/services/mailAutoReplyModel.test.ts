import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ThreadMessage } from './followUpModel';
import { decide, handBackReason, MAIL_AUTO_LIMIT, MAIL_AUTO_PER_DAY, maySend, newThread, replyBody, roomToday, type MailAccount, type MailThread } from './mailAutoReplyModel';

const NOW = new Date('2026-12-08T09:00:00Z');
const CLIENT = 'sara@client.example';
const msg = (id: string, text: string, extra: Partial<ThreadMessage> = {}): ThreadMessage => ({ id, fromOwner: false, automated: false, text, from: CLIENT, ...extra });
const thread = (extra: Partial<MailThread> = {}): MailThread => ({
  threadId: 't1', client: CLIENT, clientName: 'سارة', status: 'active', replies: 0, handled: [], startedAt: NOW.toISOString(), lastAt: NOW.toISOString(), ...extra,
});
const account = (extra: Partial<MailAccount> = {}): MailAccount => ({ uid: 'u1', on: true, ownerName: 'عبدالعزيز', contacts: [], updatedAt: '', ...extra });

test('a plain client message is answered by the model, counted once', () => {
  const d = decide(thread(), [msg('m1', 'السلام عليكم، متى نقدر نبدأ؟')], 'عبدالعزيز', NOW, 10);
  assert.ok(d.compose);
  assert.equal(d.compose.lang, 'ar');
  assert.equal(d.compose.last, false);
  assert.equal(d.next.replies, 1);
  assert.equal(d.next.status, 'active');
  assert.deepEqual(d.next.handled, ['m1']);
});

test('the tenth reply is the last: the conversation goes back to the owner and no eleventh is decided', () => {
  const d = decide(thread({ replies: MAIL_AUTO_LIMIT - 1 }), [msg('m9', 'تمام، شكرًا')], 'عبدالعزيز', NOW, 10);
  assert.ok(d.compose?.last);
  assert.equal(d.next.replies, MAIL_AUTO_LIMIT);
  assert.deepEqual([d.next.status, d.next.reason], ['handedBack', 'limit']);
  // Once handed back, a new message decides nothing.
  const after = decide(d.next, [msg('m9', 'تمام'), msg('m10', 'وبعد؟')], 'عبدالعزيز', NOW, 10);
  assert.equal(after.send, undefined);
  assert.equal(after.compose, undefined);
  assert.equal(after.next, d.next);
  // A stored count at the limit never sends either.
  const stuck = decide(thread({ replies: MAIL_AUTO_LIMIT }), [msg('m1', 'مرحبا')], 'عبدالعزيز', NOW, 10);
  assert.deepEqual([stuck.next.status, stuck.next.reason, stuck.send, stuck.compose], ['handedBack', 'limit', undefined, undefined]);
});

test('the last reply carries the identity line and says who carries on', () => {
  const body = replyBody('العفو، بخدمتكم.', 'عبدالعزيز', 'ar', true);
  assert.match(body, /^حياك الله، معك دؤوب، المساعد الشخصي لـ عبدالعزيز\./);
  assert.match(body, /ويكمل معك عبدالعزيز بنفسه/);
  assert.doesNotMatch(replyBody('You are welcome.', 'Aziz', 'en', false), /carry on/);
});

test('price, discounts, negotiation, signing, paying and deleting go back at once, with a fixed sentence and no model', () => {
  const cases: [string, string][] = [
    ['كم سعر التصميم؟', 'money'],
    ['ممكن خصم على الفاتورة؟', 'money'],
    ['نبي نتفاوض على المبلغ', 'negotiation'],
    ['Can you give me a better deal? best price please', 'negotiation'],
    ['متى نوقع العقد؟', 'terms'],
    ['حولت لكم المبلغ أمس', 'payment'],
    ['How do I pay the invoice?', 'money'],
    ['ابغى تحذف ملفاتي', 'delete'],
    ['Please delete my data', 'delete'],
    ['أبي أكلم شخص', 'person'],
    ['هل أنت روبوت؟', 'self'],
  ];
  for (const [text, reason] of cases) {
    const d = decide(thread(), [msg('m1', text)], 'عبدالعزيز', NOW, 10);
    assert.equal(d.compose, undefined, text);
    assert.deepEqual([d.next.status, d.next.reason], ['handedBack', reason], text);
    assert.ok(d.send && /^(حياك الله، معك دؤوب|Hello, I am Dauob)/.test(d.send), text);
    assert.doesNotMatch(d.send!, /\d/, text);
    assert.equal(d.next.replies, 1, text);
  }
});

test('another sender in the conversation hands back without a word', () => {
  const d = decide(thread(), [msg('m1', 'مرحبا', { from: 'other@x.example' })], 'عبدالعزيز', NOW, 10);
  assert.deepEqual([d.next.status, d.next.reason, d.send, d.next.replies], ['handedBack', 'sender', undefined, 0]);
  assert.equal(handBackReason(msg('m2', 'شوف المرفق', { attachment: true }), CLIENT), 'attachment');
});

test('the owner writing from Gmail takes the conversation; a client asking to stop ends it; mail from machines is not answered', () => {
  const owner = decide(thread(), [msg('m1', 'أهلا سارة', { fromOwner: true, from: 'me@x.example' })], 'عبدالعزيز', NOW, 10);
  assert.deepEqual([owner.next.status, owner.next.reason, owner.send, owner.compose], ['handedBack', 'owner', undefined, undefined]);
  const stop = decide(thread(), [msg('m1', 'لا تراسلني')], 'عبدالعزيز', NOW, 10);
  assert.deepEqual([stop.next.status, stop.send, stop.compose], ['stopped', undefined, undefined]);
  const bot = decide(thread(), [msg('m1', 'Out of office', { automated: true })], 'عبدالعزيز', NOW, 10);
  assert.deepEqual([bot.next.status, bot.send, bot.compose, bot.next.handled], ['active', undefined, undefined, ['m1']]);
});

test('the account allowance spent: handed back, nothing sent', () => {
  const d = decide(thread(), [msg('m1', 'مرحبا')], 'عبدالعزيز', NOW, 0);
  assert.deepEqual([d.next.status, d.next.reason, d.send, d.compose], ['handedBack', 'cap', undefined, undefined]);
  assert.equal(roomToday({ day: '2026-12-08', today: MAIL_AUTO_PER_DAY }, NOW), 0);
  assert.equal(roomToday({ day: '2026-12-07', today: MAIL_AUTO_PER_DAY }, NOW), MAIL_AUTO_PER_DAY);
});

test('a model that declines leaves a fixed receipt and hands back', () => {
  const d = decide(thread(), [msg('m1', 'وصلكم الملف؟')], 'عبدالعزيز', NOW, 10);
  const refused = d.compose!.refused;
  assert.deepEqual([refused.next.status, refused.next.reason, refused.next.replies], ['handedBack', 'refused', 1]);
  assert.match(refused.send!, /^حياك الله، معك دؤوب/);
});

test('the sending guard: switch on, conversation active, under the limit, nothing pending, room today', () => {
  assert.equal(maySend(account(), thread(), NOW), true);
  assert.equal(maySend(account({ on: false }), thread(), NOW), false);
  assert.equal(maySend(account({ ownerName: ' ' }), thread(), NOW), false);
  assert.equal(maySend(undefined, thread(), NOW), false);
  assert.equal(maySend(account(), undefined, NOW), false);
  assert.equal(maySend(account(), thread({ status: 'handedBack' }), NOW), false);
  assert.equal(maySend(account(), thread({ pending: { at: NOW.toISOString() } }), NOW), false);
  assert.equal(maySend(account(), thread({ replies: MAIL_AUTO_LIMIT }), NOW), false);
  assert.equal(maySend(account({ day: '2026-12-08', today: MAIL_AUTO_PER_DAY }), thread(), NOW), false);
});

test('a new conversation treats only the new mail as new', () => {
  const t = newThread('t1', { email: CLIENT, name: 'سارة' }, [msg('old', 'قديم'), msg('new', 'جديد')], new Set(['new']), NOW);
  assert.deepEqual([t.handled, t.replies, t.status], [['old'], 0, 'active']);
});
