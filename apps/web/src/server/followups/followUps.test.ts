import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addWorkingDays, asksForPerson, MAX_CLIENT_REPLIES, onMessages, type FollowUp } from '../../services/followUpModel';
import { asksAboutDauob } from '../../services/dauobExternal';
import { CLAIM_MS, followUpRunner, parseNew } from './index';
import { memoryFollowUps } from './store';

const DAY = 86_400_000;
const START = Date.parse('2026-12-06T09:00:00Z');
const input = { to: 'sara@client.example', clientName: 'سارة', ownerName: 'عبدالعزيز', subject: 'عرض', body: 'مرحبا، هذا عرضنا.', chases: ['تذكير أول', 'تذكير ثاني', 'تذكير أخير'] };

interface Fake {
  messages: { id: string; labelIds: string[]; text: string; headers?: [string, string][] }[];
  sent: { body: string; mime: string }[];
  fail?: boolean;
  /** Google's answer to every request, when not a success. */
  status?: number;
}

function setup(token: string | null = 't') {
  const fake: Fake = { messages: [], sent: [] };
  let clock = START;
  const fetchFn = (async (url: unknown, init?: RequestInit) => {
    if (fake.status) return new Response('{}', { status: fake.status });
    if (String(url).endsWith('/messages/send')) {
      if (fake.fail) throw new Error('network');
      const mime = Buffer.from(JSON.parse(init!.body as string).raw, 'base64url').toString('utf8');
      const body = Buffer.from(mime.split('\r\n\r\n')[1], 'base64').toString('utf8');
      fake.sent.push({ body, mime });
      const id = `s${fake.sent.length}`;
      fake.messages.push({ id, labelIds: ['SENT'], text: body });
      return Response.json({ id, threadId: 'th1' });
    }
    const one = /\/messages\/(\w+)\?/.exec(String(url));
    if (one) return Response.json({ id: one[1], threadId: 'th1', payload: { headers: [{ name: 'Subject', value: 'طلب عرض' }] } });
    return Response.json({
      messages: fake.messages.map((m) => ({ id: m.id, threadId: 'th1', labelIds: m.labelIds, payload: { mimeType: 'text/plain', headers: (m.headers ?? []).map(([name, value]) => ({ name, value })), body: { data: Buffer.from(m.text).toString('base64url') } } })),
    });
  }) as typeof fetch;
  const store = memoryFollowUps();
  const runner = followUpRunner({ store, accessToken: async () => token, fetchFn, now: () => clock });
  const client = (text: string, headers?: [string, string][]) => fake.messages.push({ id: `c${fake.messages.length}`, labelIds: ['INBOX'], text, headers });
  const pass = (days: number) => (clock += days * DAY);
  return { fake, store, runner, client, pass, at: () => clock };
}

async function started(s: ReturnType<typeof setup>) {
  const made = await s.runner.start('u1', input);
  assert.ok(typeof made !== 'string');
  return made.id;
}
const state = async (s: ReturnType<typeof setup>, id: string) => (await s.store.get(id))!.value;

test('silence brings the three approved follow-ups on days 3, 6 and 9, then the end', async () => {
  const s = setup();
  const id = await started(s);
  assert.match(s.fake.sent[0].body, /^حياك الله، معك دؤوب/);
  assert.doesNotMatch(s.fake.sent[0].mime, /Auto-Submitted|Subject: =\?UTF-8\?B\?UmU6/);
  const counts: number[] = [];
  for (let day = 1; day <= 13; day += 1) {
    s.pass(1);
    await s.runner.sweep();
    await s.runner.sweep();
    counts.push(s.fake.sent.length);
  }
  assert.deepEqual(counts, [1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 4, 4]);
  assert.ok(s.fake.sent.at(-1)!.body.endsWith('تذكير أخير'));
  assert.deepEqual([(await state(s, id)).status, (await state(s, id)).reason], ['done', 'noReply']);
});

test('a server that was off sends one follow-up, not the ones it missed', async () => {
  const s = setup();
  await started(s);
  s.pass(20);
  await s.runner.sweep();
  await s.runner.sweep();
  assert.equal(s.fake.sent.length, 2);
});

test('the first reply gets one receipt and the conversation comes back to the owner', async () => {
  const s = setup();
  const id = await started(s);
  s.client('شكراً، وصل');
  await s.runner.sweep();
  assert.match(s.fake.sent[1].body, /وصلتنا رسالتك/);
  assert.match(s.fake.sent[1].mime, /Auto-Submitted: auto-generated/);
  s.client('وكمان سؤال');
  s.pass(20);
  await s.runner.sweep();
  const f = await state(s, id);
  assert.deepEqual([s.fake.sent.length, f.status, f.clientReplies, f.replyId], [2, 'yourTurn', 2, 'c3']);
  assert.doesNotMatch(JSON.stringify(f), /وكمان سؤال/);
});

test('his reply through Daab goes in the same conversation and starts the follow-ups again', async () => {
  const s = setup();
  const id = await started(s);
  s.client('تمام');
  await s.runner.sweep();
  const made = await s.runner.reply('u1', id, 'هذا ردي');
  assert.ok(typeof made !== 'string' && made.status === 'waiting');
  s.pass(3);
  await s.runner.sweep();
  assert.ok(s.fake.sent.at(-1)!.body.endsWith('تذكير أول'));
  assert.equal(await s.runner.reply('someone-else', id, 'x'), 'missing');
});

test('asking for a person is answered once with five working days', async () => {
  const s = setup();
  const id = await started(s);
  s.client('أبغى أكلم موظف لو سمحت');
  await s.runner.sweep();
  assert.match(s.fake.sent[1].body, /تمام، بيرد عليك خلال 5 أيام عمل\./);
  s.client('ابي احد يكلمني');
  await s.runner.sweep();
  assert.equal(s.fake.sent.length, 2);
  // Sunday 6 December: the 7th to the 10th, then past Friday and Saturday to the 13th.
  assert.equal((await state(s, id)).personBy, '2026-12-13');
  assert.equal(addWorkingDays(new Date('2026-12-10T22:00:00Z'), 1), '2026-12-13');
});

test('asking for a person is told apart from asking what Dauob is, and from other wishes', () => {
  for (const yes of ['ابغى اكلم شخص', 'ممكن أتواصل مع المسؤول', 'خل احد يكلمني', 'Can I speak to a real person?', 'I need a human']) assert.ok(asksForPerson(yes), yes);
  for (const no of ['هل أنت إنسان؟', 'ابغى برنامج لإدارة الموظفين', 'Are you a real person?', 'شكراً', 'ابغى اشتري منك الخدمة']) assert.ok(!asksForPerson(no), no);
  assert.ok(asksAboutDauob('هل أنت إنسان؟'));
});

test('a client who asks to stop, an owner writing by hand and an automatic note send nothing', async () => {
  for (const [text, labels, reason] of [['أوقفوا الرسائل', ['INBOX'], 'clientStop'], ['رديت عليه بنفسي', ['SENT'], 'ownerByHand']] as const) {
    const s = setup();
    const id = await started(s);
    s.fake.messages.push({ id: 'x', labelIds: [...labels], text });
    s.pass(5);
    await s.runner.sweep();
    assert.deepEqual([s.fake.sent.length, (await state(s, id)).reason], [1, reason]);
  }
  const s = setup();
  const id = await started(s);
  s.client('خارج المكتب', [['Auto-Submitted', 'auto-replied']]);
  await s.runner.sweep();
  assert.deepEqual([s.fake.sent.length, (await state(s, id)).status], [1, 'waiting']);
});

test('the tenth reply ends the following', () => {
  const f = { status: 'waiting', handled: [], clientReplies: MAX_CLIENT_REPLIES - 1, acked: true, ownerName: 'ع', lang: 'ar' } as unknown as FollowUp;
  const { next, send } = onMessages(f, [{ id: 'a', fromOwner: false, automated: false, text: 'طيب' }], new Date(START));
  assert.deepEqual([next.status, next.reason, send], ['done', 'maxReplies', undefined]);
});

test('a send that never reported back is not tried again', async () => {
  const s = setup();
  const id = await started(s);
  s.pass(3);
  s.fake.fail = true;
  await s.runner.sweep();
  s.fake.fail = false;
  await s.runner.sweep();
  assert.equal(s.fake.sent.length, 1);
  s.pass((CLAIM_MS + 1000) / DAY);
  await s.runner.sweep();
  assert.deepEqual([s.fake.sent.length, (await state(s, id)).reason], [1, 'unknownSend']);
});

test('a refusal sent nothing and is said so; a deleted conversation is not read again', async () => {
  const refused = setup();
  refused.fake.status = 403;
  assert.equal(await refused.runner.start('u1', input), 'refused');
  assert.deepEqual((await refused.store.ofAccount('u1')).map((x) => [x.value.status, x.value.reason, x.value.pending]), [['failed', 'refused', undefined]]);
  const s = setup();
  const id = await started(s);
  s.fake.status = 404;
  await s.runner.sweep();
  assert.equal((await state(s, id)).reason, 'gone');
  assert.deepEqual(await s.store.active(), []);
});

test('stopping, a lost connection and bad input', async () => {
  const s = setup();
  const id = await started(s);
  assert.equal(await s.runner.stop('someone-else', id), undefined);
  await s.runner.stop('u1', id);
  s.pass(10);
  await s.runner.sweep();
  assert.equal(s.fake.sent.length, 1);
  assert.equal(await setup(null).runner.start('u1', input), 'notConnected');
  assert.ok(parseNew(input));
  for (const bad of [{ to: 'a@b.com\r\nBcc: c@d.com x' }, { chases: ['واحد'] }, { body: '' }, { ownerName: ' ' }]) assert.equal(parseNew({ ...input, ...bad }), null);
});

test('an answer to a client’s mail goes in its conversation, and what was already there is not a reply', async () => {
  const s = setup();
  s.client('أبغى عرض سعر');
  const made = await s.runner.start('u1', { ...input, replyTo: 'c0' });
  assert.ok(typeof made !== 'string');
  await s.runner.sweep();
  const f = await state(s, made.id);
  assert.deepEqual([s.fake.sent.length, f.status, f.clientReplies, f.threadId], [1, 'waiting', 0, 'th1']);
  assert.match(s.fake.sent[0].mime, /Subject: =\?UTF-8\?B\?/);
  assert.equal(await s.runner.start('u1', { ...input, replyTo: 'c0' }), 'already');
  assert.equal(parseNew({ ...input, replyTo: '../x' }), null);
});

test('the owner answers only when the client wrote, and an unanswered reply is let go after a month', async () => {
  const s = setup();
  const id = await started(s);
  assert.equal(await s.runner.reply('u1', id, 'x'), 'busy');
  s.client('تمام');
  await s.runner.sweep();
  s.pass(31);
  await s.runner.sweep();
  assert.deepEqual([(await state(s, id)).status, (await state(s, id)).reason, s.fake.sent.length], ['done', 'expired', 2]);
});
