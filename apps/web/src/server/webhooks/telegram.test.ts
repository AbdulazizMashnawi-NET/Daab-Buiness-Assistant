import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { reachFor, hasOptedOut } from '../../screens/dauob/clientReach';
import { findContact } from '../../services/dauobInbox';
import { registerDauobExternal } from './index';
import { memoryStore } from './store';
import { createInbound, type SendExtra } from './inbound';
import { checkTelegram, parseTelegram, sendTelegram, telegramAttachment, telegramKeys, validSecret } from './telegram';

const SECRET = 'a-secret-of-enough-length';
const env = { DAUOB_OWNER_UID: 'owner', TELEGRAM_BOT_TOKEN: '123:abc', TELEGRAM_WEBHOOK_SECRET: SECRET };

async function server(vars: Record<string, string>) {
  const app = express();
  app.use(express.json());
  const store = memoryStore();
  registerDauobExternal(app, { env: vars, firebaseApiKey: 'x', store, understand: async () => ({ intent: 'other' }), verify: async () => 'owner' });
  const listener = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => listener.once('listening', resolve));
  const base = `http://127.0.0.1:${(listener.address() as { port: number }).port}`;
  const deliver = (body: unknown, secret?: string) =>
    fetch(`${base}/webhooks/telegram`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(secret ? { 'x-telegram-bot-api-secret-token': secret } : {}) }, body: JSON.stringify(body) });
  return { base, store, deliver, close: () => listener.close() };
}

const update = (chat: number, text: string, extra: Record<string, unknown> = {}) => ({
  update_id: chat,
  message: { message_id: 7, chat: { id: chat, type: 'private' }, from: { id: chat, is_bot: false, first_name: 'Sami' }, text, ...extra },
});

const until = async (done: () => boolean) => {
  for (let i = 0; i < 100 && !done(); i += 1) await new Promise((r) => setTimeout(r, 10));
};

test('without both keys, well formed, the Telegram address does not exist', async () => {
  assert.deepEqual(telegramKeys({}).missing, ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_WEBHOOK_SECRET']);
  assert.deepEqual(telegramKeys({ ...env, TELEGRAM_WEBHOOK_SECRET: 'short' }).missing, ['TELEGRAM_WEBHOOK_SECRET']);
  assert.deepEqual(telegramKeys({ ...env, TELEGRAM_BOT_TOKEN: '123:a/../b' }).missing, ['TELEGRAM_BOT_TOKEN']);
  assert.equal(telegramKeys({ ...env, TELEGRAM_BOT_TOKEN: ' 123:abc\n' }).config?.botToken, '123:abc');
  const s = await server({ DAUOB_OWNER_UID: 'owner' });
  assert.equal((await s.deliver(update(1, 'hi'), SECRET)).status, 404);
  s.close();
});

test('a delivery needs the secret, and with replies off it is only reported', async () => {
  const s = await server(env);
  s.store.write({ profile: { ownerName: 'Sara', autoReply: false, contacts: [] }, threads: {}, events: [], seen: [] });
  assert.equal((await s.deliver(update(1, 'hi'))).status, 401);
  assert.equal((await s.deliver(update(1, 'hi'), `${SECRET}x`)).status, 401);
  assert.equal(s.store.read().events.length, 0);
  assert.equal((await s.deliver(update(1, 'words that stay out'), SECRET)).status, 200);
  // Two chats may number a message the same.
  await s.deliver(update(2, 'hello'), SECRET);
  await until(() => s.store.read().events.length === 2);
  const state = s.store.read();
  assert.deepEqual(state.seen.sort(), ['telegram:1:7', 'telegram:2:7']);
  assert.ok(state.events.every((e) => e.channel === 'telegram' && !e.replied));
  assert.ok(!JSON.stringify(state).includes('words that stay out'));
  const held = await fetch(`${s.base}/api/dauob/external/thread`, { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer t' }, body: JSON.stringify({ thread: 'telegram:1', held: true }) });
  assert.equal(held.status, 200);
  s.close();
});

test('only a person in a private chat is read, under a name that is not a client’s', () => {
  assert.equal(parseTelegram(update(1, 'hi'))[0].name, 'Sami (Telegram)');
  assert.equal(parseTelegram(update(1, 'hi', { from: { id: 1, is_bot: false, first_name: 'Sami', username: 'sami' } }))[0].name, 'Sami (@sami)');
  assert.deepEqual(parseTelegram(update(1, 'hi', { chat: { id: -5, type: 'group' } })), []);
  assert.deepEqual(parseTelegram(update(1, 'hi', { from: { id: 1, is_bot: true } })), []);
  assert.deepEqual(parseTelegram({ edited_message: update(1, 'hi').message }), []);
  assert.deepEqual(parseTelegram(update(1, '/help')), []);
  assert.equal(parseTelegram(update(1, '/start'))[0].start, true);
  // Another person's contact card is not the sender's number.
  assert.deepEqual(parseTelegram(update(1, '', { text: undefined, contact: { user_id: 2, phone_number: '966512345678' } })), []);
  assert.equal(parseTelegram(update(1, '/stop'))[0].text, 'stop');
  const photo = parseTelegram(update(1, '', { text: undefined, caption: 'receipt', photo: [{ file_id: 's', file_size: 10 }, { file_id: 'm', file_size: 20 }, { file_id: 'huge', file_size: 9_000_000 }] }))[0];
  assert.deepEqual([photo.text, photo.fileId, photo.mimeType, photo.hasAttachment], ['receipt', 'm', 'image/jpeg', true]);
  assert.ok(validSecret(SECRET, SECRET));
  assert.ok(!validSecret([SECRET], SECRET));
});

test('a chat id is not a phone number: it matches no record and offers no link', () => {
  const contacts = [{ name: 'Client', phone: '0512345678' }];
  assert.equal(findContact(contacts, 'telegram', '512345678'), undefined);
  assert.equal(hasOptedOut(['telegram:512345678'], { phone: '0512345678', email: 'a@b.co' }), false);
  assert.deepEqual(reachFor({ channel: 'telegram', thread: 'telegram:512345678' }, undefined, 'both', false), {});
});

test('a reply is plain text, a file is fetched in two steps, and no error names the token', async () => {
  const { config } = telegramKeys(env);
  const asked: [string, unknown][] = [];
  const fake = (async (url: string, init?: RequestInit) => {
    asked.push([url, init?.body && JSON.parse(String(init.body))]);
    return url.includes('getFile') ? Response.json({ ok: true, result: { file_path: 'photos/a.jpg' } }) : new Response('bytes');
  }) as unknown as typeof fetch;
  await sendTelegram(config!, '9', 'text', {}, fake);
  assert.deepEqual(asked[0], ['https://api.telegram.org/bot123:abc/sendMessage', { chat_id: '9', text: 'text', link_preview_options: { is_disabled: true } }]);
  const file = await telegramAttachment(config!, { channel: 'telegram', id: '1', from: '9', text: '', lang: 'ar', fileId: 'f', mimeType: 'image/jpeg' }, fake);
  assert.deepEqual(file, { mimeType: 'image/jpeg', data: Buffer.from('bytes').toString('base64') });
  assert.equal(asked[2][0], 'https://api.telegram.org/file/bot123:abc/photos/a.jpg');
  await assert.rejects(sendTelegram(config!, '9', 'text', {}, (async () => new Response('', { status: 403 })) as unknown as typeof fetch), (err: Error) => !err.message.includes('123:abc'));
});

function bot(autoReply: boolean, excluded?: string[]) {
  const store = memoryStore();
  store.write({ profile: { ownerName: 'Sara', autoReply, contacts: [{ name: 'Client', phone: '0512345678' }], ...(excluded ? { excluded } : {}) }, threads: {}, events: [], seen: [] });
  const sent: [string, SendExtra | undefined][] = [];
  const inbound = createInbound({ store, understand: async () => ({ intent: 'other' }), send: async (_c, _to, text, _r, extra) => void sent.push([text, extra]) });
  const say = (id: string, text: string) => inbound.handle({ channel: 'telegram', id, from: '77', name: 'S (@sami)', username: 'sami', text });
  return { store, sent, inbound, say };
}

test('a client is asked once for their number, and sharing it names the chat after their record', async () => {
  const b = bot(true);
  await b.inbound.greet({ id: '77:1', from: '77', lang: 'ar' });
  assert.ok(b.sent[0][0].startsWith('حياك الله، معك دؤوب'));
  assert.equal(b.sent[0][1]?.numberButton, 'مشاركة رقمي');
  assert.equal(b.store.read().events.length, 0);
  const first = await b.say('77:2', 'السلام عليكم');
  assert.equal(first?.contact, 'S (@sami)');
  assert.equal(b.sent[1][1], undefined);
  await b.inbound.recognise({ id: '77:3', from: '77', phone: '966512345678', lang: 'ar' });
  assert.deepEqual(b.sent[2][1], { removeButton: true });
  assert.equal(b.store.read().events[0].contact, 'Client');
  assert.equal((await b.say('77:4', 'stop'))?.contact, 'Client');
  assert.equal(b.store.read().threads['telegram:77'].phone, '966512345678');
  assert.ok(hasOptedOut(['phone:966512345678'], { phone: '0512345678' }));
  assert.equal(reachFor({ channel: 'telegram', thread: 'telegram:77', username: 'sami' }, undefined, 'both', false).message, 'https://t.me/sami');
});

test('with replies off nothing is sent, a stranger’s number is not kept, an excluded one silences the chat', async () => {
  const off = bot(false);
  await off.inbound.greet({ id: '77:1', from: '77', lang: 'ar' });
  await off.say('77:2', 'hello');
  await off.inbound.recognise({ id: '77:3', from: '77', phone: '966599999999', lang: 'en' });
  assert.equal(off.sent.length, 0);
  assert.ok(!JSON.stringify(off.store.read()).includes('599999999'));
  const out = bot(true, ['0512345678']);
  await out.say('77:1', 'hello');
  await out.inbound.recognise({ id: '77:2', from: '77', phone: '966512345678', lang: 'en' });
  assert.equal(out.store.read().events.length, 0);
  assert.equal(await out.say('77:3', 'again'), null);
  assert.equal(out.sent.length, 1);
});

test('checking the bot only reads it, and says whether it delivers here', async () => {
  const { config } = telegramKeys(env);
  const telegram = (url: string, status = 200) =>
    (async (asked: string) => Response.json({ ok: true, result: asked.endsWith('getMe') ? { username: 'daab_bot' } : { url } }, { status })) as unknown as typeof fetch;
  assert.deepEqual(await checkTelegram(config!, telegram('https://x.sa/webhooks/telegram')), { state: 'ready', bot: '@daab_bot', delivering: true });
  assert.deepEqual(await checkTelegram(config!, telegram('')), { state: 'ready', bot: '@daab_bot', delivering: false });
  assert.deepEqual(await checkTelegram(config!, telegram('', 401)), { state: 'refused' });
  assert.deepEqual(await checkTelegram(config!, telegram('', 500)), { state: 'unreachable' });
});
