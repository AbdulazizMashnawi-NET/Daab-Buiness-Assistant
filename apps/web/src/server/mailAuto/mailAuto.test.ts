import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ComposeInput } from '../../services/followUpModel';
import { MAIL_AUTO_LIMIT } from '../../services/mailAutoReplyModel';
import { isRoleAddress, mailAutoRunner, parseSettings } from './index';
import { memoryMailAuto } from './store';

const CLIENT = 'sara@client.example';
const OWNER = 'me@owner.example';

interface Mail {
  id: string;
  threadId: string;
  labelIds: string[];
  from: string;
  text: string;
  history: number;
  headers?: [string, string][];
}

type Compose = (input: ComposeInput) => Promise<{ reply: string; handBack?: boolean } | null>;

/** A Gmail that keeps a history counter, like the real one. */
function setup(compose: Compose | undefined = async () => ({ reply: 'أهلًا بكم، وصلتنا رسالتكم وبنرد عليكم بالتفاصيل.', handBack: false }), followed?: (threadId: string) => Promise<boolean>) {
  const mails: Mail[] = [];
  const sent: { to: string; body: string; mime: string; threadId?: string }[] = [];
  let history = 100;
  let sendFails = false;
  const fetchFn = (async (url: unknown, init?: RequestInit) => {
    const u = String(url);
    if (u.endsWith('/profile')) return Response.json({ historyId: String(history) });
    if (u.includes('/history?')) {
      const start = Number(new URL(u).searchParams.get('startHistoryId'));
      const added = mails.filter((m) => m.history > start).map((m) => ({ messagesAdded: [{ message: { id: m.id, threadId: m.threadId, labelIds: m.labelIds } }] }));
      return Response.json({ history: added, historyId: String(history) });
    }
    if (u.endsWith('/messages/send')) {
      if (sendFails) throw new Error('network');
      const raw = JSON.parse(init!.body as string);
      const mime = Buffer.from(raw.raw, 'base64url').toString('utf8');
      const body = Buffer.from(mime.split('\r\n\r\n')[1], 'base64').toString('utf8');
      const to = /^To: (.+)$/m.exec(mime)![1];
      sent.push({ to, body, mime, threadId: raw.threadId });
      history += 1;
      const id = `s${sent.length}`;
      mails.push({ id, threadId: raw.threadId, labelIds: ['SENT'], from: OWNER, text: body, history, headers: [['Auto-Submitted', 'auto-generated']] });
      return Response.json({ id, threadId: raw.threadId });
    }
    const thread = /\/threads\/(\w+)\?/.exec(u);
    if (thread) {
      return Response.json({
        messages: mails
          .filter((m) => m.threadId === thread[1])
          .map((m) => ({
            id: m.id,
            threadId: m.threadId,
            labelIds: m.labelIds,
            payload: {
              mimeType: 'text/plain',
              headers: [{ name: 'From', value: m.from }, { name: 'Subject', value: 'استفسار' }, ...(m.headers ?? []).map(([name, value]) => ({ name, value }))],
              body: { data: Buffer.from(m.text).toString('base64url') },
            },
          })),
      });
    }
    return new Response('{}', { status: 404 });
  }) as typeof fetch;
  const store = memoryMailAuto();
  const runner = mailAutoRunner({ store, accessToken: async () => 'token', fetchFn, compose, followed, now: () => Date.parse('2026-12-08T09:00:00Z') });
  const arrive = (text: string, extra: Partial<Mail> = {}) => {
    history += 1;
    mails.push({ id: `c${mails.length}`, threadId: 't1', labelIds: ['INBOX', 'UNREAD'], from: `سارة <${CLIENT}>`, text, history, ...extra });
  };
  const switchOn = async () => {
    const made = await runner.settings('u1', { on: true, ownerName: 'عبدالعزيز', contacts: [{ email: CLIENT, name: 'سارة' }] });
    assert.ok(typeof made !== 'string');
    // The first check only marks where the mailbox is.
    await runner.check('u1');
  };
  const thread = async () => (await store.thread('u1', 't1'))?.value;
  return { mails, sent, store, runner, arrive, switchOn, thread, failSends: (v: boolean) => (sendFails = v) };
}

test('a client mail that arrives is answered in its conversation, from the owner, with the identity line', async () => {
  const s = setup();
  await s.switchOn();
  s.arrive('السلام عليكم، متى تقدرون تبدأون؟');
  await s.runner.check('u1');
  assert.equal(s.sent.length, 1);
  assert.equal(s.sent[0].to, CLIENT);
  assert.equal(s.sent[0].threadId, 't1');
  assert.match(s.sent[0].body, /^حياك الله، معك دؤوب، المساعد الشخصي لـ عبدالعزيز\./);
  assert.match(s.sent[0].mime, /Auto-Submitted: auto-generated/);
  const t = (await s.thread())!;
  assert.deepEqual([t.replies, t.status], [1, 'active']);
  // Only ids, counts and status are kept: none of the client's words.
  assert.doesNotMatch(JSON.stringify(t), /متى|تبدأون/);
  // Checked again with nothing new: nothing more goes.
  await s.runner.check('u1');
  assert.equal(s.sent.length, 1);
});

test('ten replies at most per conversation, then it is handed back and the eleventh message gets nothing', async () => {
  const s = setup();
  await s.switchOn();
  for (let i = 0; i < MAIL_AUTO_LIMIT + 2; i += 1) {
    s.arrive(`رسالة رقم ${'ا'.repeat(i + 1)}`);
    await s.runner.check('u1');
  }
  assert.equal(s.sent.length, MAIL_AUTO_LIMIT);
  assert.match(s.sent.at(-1)!.body, /ويكمل معك عبدالعزيز بنفسه/);
  const t = (await s.thread())!;
  assert.deepEqual([t.replies, t.status, t.reason], [MAIL_AUTO_LIMIT, 'handedBack', 'limit']);
  const shown = await s.runner.threads('u1');
  assert.deepEqual(shown.map((v) => [v.clientName, v.status, v.reason, v.replies]), [['سارة', 'handedBack', 'limit', MAIL_AUTO_LIMIT]]);
});

test('a price question goes back to the owner at once: one fixed sentence, the model never asked', async () => {
  let asked = 0;
  const s = setup(async () => ((asked += 1), { reply: 'x', handBack: false }));
  await s.switchOn();
  s.arrive('كم السعر لو طلبنا شعار؟');
  await s.runner.check('u1');
  assert.equal(asked, 0);
  assert.equal(s.sent.length, 1);
  assert.match(s.sent[0].body, /القرار فيه عند عبدالعزيز/);
  assert.deepEqual([(await s.thread())!.status, (await s.thread())!.reason], ['handedBack', 'money']);
  s.arrive('طيب؟');
  await s.runner.check('u1');
  assert.equal(s.sent.length, 1);
});

test('a model reply that promises or prices is not sent: a fixed receipt goes and the owner takes over', async () => {
  const s = setup(async () => ({ reply: 'أكيد، نوافق ونرسل لكم العرض بكرة.', handBack: false }));
  await s.switchOn();
  s.arrive('وصلكم الملف؟');
  await s.runner.check('u1');
  assert.equal(s.sent.length, 1);
  assert.doesNotMatch(s.sent[0].body, /نوافق/);
  assert.deepEqual([(await s.thread())!.status, (await s.thread())!.reason], ['handedBack', 'refused']);
});

test('mail from a machine, a mailing list, a promotions tab, or from before the switch is left alone and not stored', async () => {
  const s = setup();
  s.arrive('رسالة قديمة قبل التشغيل');
  await s.switchOn();
  await s.runner.check('u1');
  s.arrive('Out of office', { threadId: 't3', headers: [['Auto-Submitted', 'auto-replied']] });
  s.arrive('Weekly offers', { from: 'shop@shop.example', threadId: 't4', headers: [['List-Unsubscribe', '<mailto:u@shop.example>']] });
  s.arrive('Sale ends today', { from: 'deals@shop.example', threadId: 't5', labelIds: ['INBOX', 'CATEGORY_PROMOTIONS'] });
  await s.runner.check('u1');
  assert.equal(s.sent.length, 0);
  assert.deepEqual(await s.store.threads('u1'), []);
});

test('someone not in the records is answered too, under their address', async () => {
  const s = setup();
  await s.switchOn();
  s.arrive('السلام عليكم، أبغى أعرف عن خدماتكم', { from: 'new@person.example', threadId: 't2' });
  await s.runner.check('u1');
  assert.equal(s.sent.length, 1);
  const [thread] = await s.store.threads('u1');
  assert.equal(thread.value.client, 'new@person.example');
  assert.equal(thread.value.clientName, 'new@person.example');
});

test('a shared inbox that is not in the records (sales@, info@) is left to the owner, not stored', async () => {
  const s = setup();
  await s.switchOn();
  s.arrive('عرض خاص لك', { from: 'sales@vendor.example', threadId: 't3' });
  await s.runner.check('u1');
  assert.equal(s.sent.length, 0);
  assert.equal((await s.store.threads('u1')).length, 0);
  assert.ok(isRoleAddress('Info@x.co') && isRoleAddress('no.reply@x.co') === false && isRoleAddress('support-ksa@x.co') && !isRoleAddress('sara@x.co'));
});

test('switched off, nothing is read or sent', async () => {
  const s = setup();
  await s.switchOn();
  await s.runner.settings('u1', { on: false });
  s.arrive('مرحبا');
  await s.runner.sweep();
  assert.equal(s.sent.length, 0);
});

test('the owner answering from Gmail takes the conversation over', async () => {
  const s = setup();
  await s.switchOn();
  s.arrive('مرحبا');
  await s.runner.check('u1');
  s.arrive('أهلا سارة، أنا معك', { from: OWNER, labelIds: ['SENT'] });
  s.arrive('تمام');
  await s.runner.check('u1');
  assert.equal(s.sent.length, 1);
  assert.deepEqual([(await s.thread())!.status, (await s.thread())!.reason], ['handedBack', 'owner']);
});

test('a conversation «Reply and follow up» looks after is not touched', async () => {
  const followed = setup(undefined, async (id) => id === 't1');
  await followed.switchOn();
  followed.arrive('مرحبا');
  await followed.runner.check('u1');
  assert.equal(followed.sent.length, 0);
});

test('a client answering mail the owner sent is answered too, and his writing after that takes it back', async () => {
  const s = setup();
  await s.switchOn();
  s.arrive('مرفق لكم عرضنا', { from: OWNER, labelIds: ['SENT'] });
  await s.runner.check('u1');
  assert.deepEqual(await s.store.threads('u1'), []);
  // The client's answer and his earlier mail come in one check: only the client's is new.
  s.arrive('شكرًا، وصلني العرض وبراجعه');
  await s.runner.check('u1');
  assert.equal(s.sent.length, 1);
  assert.deepEqual([(await s.thread())!.status, (await s.thread())!.replies], ['active', 1]);
  s.arrive('تمام، أنا معك', { from: OWNER, labelIds: ['SENT'] });
  await s.runner.check('u1');
  assert.deepEqual([(await s.thread())!.status, (await s.thread())!.reason], ['handedBack', 'owner']);
  assert.equal(s.sent.length, 1);
});

test('his mail and the client answer in the same few seconds: the client is answered', async () => {
  const s = setup();
  await s.switchOn();
  s.arrive('أهلا سارة', { from: OWNER, labelIds: ['SENT'] });
  s.arrive('أهلين، متى نبدأ؟');
  await s.runner.check('u1');
  assert.equal(s.sent.length, 1);
});

test('a send whose result is unknown is never tried again', async () => {
  const s = setup();
  await s.switchOn();
  s.arrive('مرحبا');
  s.failSends(true);
  await s.runner.check('u1');
  s.failSends(false);
  const t = (await s.thread())!;
  assert.ok(t.pending);
  await s.runner.check('u1');
  assert.equal(s.sent.length, 0);
});

test('switching on needs the owner name and a connected Gmail; settings keep only valid addresses', async () => {
  const store = memoryMailAuto();
  const off = mailAutoRunner({ store, accessToken: async () => null, compose: async () => null });
  assert.equal(await off.settings('u1', { on: true, ownerName: 'عبدالعزيز' }), 'notConnected');
  const noModel = mailAutoRunner({ store, accessToken: async () => 't' });
  assert.equal(await noModel.settings('u1', { on: true, ownerName: 'عبدالعزيز' }), 'unavailable');
  assert.deepEqual(parseSettings({ on: true, contacts: [{ email: 'A@B.co', name: 'A' }, { email: 'nope' }, { email: 'a@b.co' }] }), { on: true, contacts: [{ email: 'a@b.co', name: 'A' }] });
  assert.equal(parseSettings({}), null);
  assert.equal(parseSettings({ ownerName: '  ' }), null);
});

test('Dauob carries the conversation in its own mode, told the business it speaks for', async () => {
  const seen: ComposeInput[] = [];
  const s = setup(async (input) => (seen.push(input), { reply: 'حياكم، وش نوع التصميم اللي تحتاجونه؟', handBack: false }));
  await s.switchOn();
  await s.runner.settings('u1', { business: { name: 'استوديو دأب', type: 'design' } });
  s.arrive('السلام عليكم، أبي تصميم');
  await s.runner.check('u1');
  assert.equal(seen[0].kind, 'converse');
  assert.deepEqual(seen[0].business, { name: 'استوديو دأب', type: 'design' });
  assert.match(s.sent[0].body, /وش نوع التصميم/);
});

test('his intent is worded by Dauob, sent only when he sends it, and Dauob carries on after', async () => {
  const seen: ComposeInput[] = [];
  const s = setup(async (input) => (seen.push(input), input.kind === 'owner' ? { reply: 'سعر الشعار ٥٠٠ ريال، والتسليم خلال أسبوع من بدء العمل.', handBack: false } : { reply: 'أهلًا، وش تفضلون في الألوان؟', handBack: false }));
  await s.switchOn();
  s.arrive('كم سعر الشعار؟');
  await s.runner.check('u1');
  assert.deepEqual([(await s.thread())!.status, s.sent.length], ['handedBack', 1]);
  const draft = await s.runner.draft('u1', 't1', 'قل له ٥٠٠ والتسليم أسبوع');
  assert.equal(typeof draft, 'string');
  assert.equal(seen.at(-1)!.kind, 'owner');
  assert.equal(seen.at(-1)!.details, 'قل له ٥٠٠ والتسليم أسبوع');
  // Wording sends nothing.
  assert.equal(s.sent.length, 1);
  const done = await s.runner.answer('u1', 't1', draft as string);
  assert.ok(typeof done !== 'string');
  assert.equal(s.sent.length, 2);
  assert.match(s.sent[1].body, /^حياك الله، معك دؤوب، المساعد الشخصي لـ عبدالعزيز\.\nسعر الشعار/);
  assert.doesNotMatch(s.sent[1].mime, /Auto-Submitted/);
  assert.equal((await s.thread())!.status, 'active');
  // His own message is not mistaken for him taking over: the client's next mail is answered.
  s.arrive('تمام، والألوان؟');
  await s.runner.check('u1');
  assert.equal(s.sent.length, 3);
  assert.equal((await s.thread())!.status, 'active');
});

test('a worded answer in the wrong language or with a link is not offered', async () => {
  const s = setup(async (input) => (input.kind === 'owner' ? { reply: 'Price is 500, see https://x.example', handBack: false } : { reply: 'أهلًا بكم', handBack: false }));
  await s.switchOn();
  s.arrive('كم السعر؟');
  await s.runner.check('u1');
  assert.equal(await s.runner.draft('u1', 't1', 'السعر ٥٠٠'), 'refused');
});
