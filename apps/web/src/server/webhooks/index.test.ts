import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import express from 'express';
import { isAutomated, plainText, replyMime } from './gmail';
import { registerDauobExternal } from './index';
import { memoryStore } from './store';
import { parseWhatsApp, validSignature } from './whatsapp';

async function server(env: Record<string, string>) {
  const app = express();
  app.use(express.json({ verify: (req, _res, buf) => void ((req as { rawBody?: Buffer }).rawBody = buf) }));
  const store = memoryStore();
  registerDauobExternal(app, {
    env,
    firebaseApiKey: 'x',
    store: env.DAUOB_OWNER_UID ? store : undefined,
    understand: async () => ({ intent: 'other' }),
    verify: async (token) => (token === 'owner-token' ? 'owner' : 'someone-else'),
  });
  const listener = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => listener.once('listening', resolve));
  const base = `http://127.0.0.1:${(listener.address() as { port: number }).port}`;
  return { base, store, close: () => listener.close() };
}

const env = {
  DAUOB_OWNER_UID: 'owner',
  WHATSAPP_VERIFY_TOKEN: 'verify',
  WHATSAPP_APP_SECRET: 'secret',
  WHATSAPP_ACCESS_TOKEN: 'access',
  WHATSAPP_PHONE_NUMBER_ID: '1',
};

test('conversations are for the owner alone, and unsigned deliveries are refused', async () => {
  const s = await server(env);
  const get = (token?: string) => fetch(`${s.base}/api/dauob/external/events`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  assert.equal((await get()).status, 401);
  assert.equal((await get('stranger')).status, 403);
  assert.equal((await get('owner-token')).status, 200);
  const forged = await fetch(`${s.base}/webhooks/whatsapp`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-hub-signature-256': 'sha256=00' }, body: '{}' });
  assert.equal(forged.status, 401);
  const challenge = await fetch(`${s.base}/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=verify&hub.challenge=42`);
  assert.equal(await challenge.text(), '42');
  s.close();
});

test('only the owner erases the records, and nothing of them stays', async () => {
  const s = await server(env);
  s.store.write({ profile: { ownerName: 'Sara', autoReply: true, contacts: [] }, threads: { 'gmail:a@b.co': { day: '2026-12-05', replies: 1 } }, events: [], seen: ['gmail:1'] });
  const erase = (token: string) => fetch(`${s.base}/api/dauob/external`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
  assert.equal((await erase('stranger')).status, 403);
  assert.ok(s.store.read().profile);
  assert.equal((await erase('owner-token')).status, 200);
  assert.deepEqual(s.store.read(), { profile: null, threads: {}, events: [], seen: [] });
  s.close();
});

test('without an owner account everything external stays off, and the scan still runs', async () => {
  const s = await server({});
  assert.equal((await fetch(`${s.base}/api/dauob/external/events`)).status, 503);
  const scan = await fetch(`${s.base}/api/dauob/proactive-scan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tasks: [], contracts: [], invoices: [] }),
  });
  assert.deepEqual(await scan.json(), { alerts: [] });
  s.close();
});

test('the signature covers the exact bytes, and a delivery yields its messages', () => {
  const raw = Buffer.from('{"a":1}');
  const signature = `sha256=${createHmac('sha256', 'secret').update(raw).digest('hex')}`;
  assert.ok(validSignature(raw, signature, 'secret'));
  assert.ok(!validSignature(Buffer.from('{"a": 1}'), signature, 'secret'));
  const [message] = parseWhatsApp({
    entry: [{ changes: [{ value: { contacts: [{ wa_id: '9665', profile: { name: 'Ali' } }], messages: [{ id: 'w1', from: '9665', type: 'image', image: { id: 'm', mime_type: 'image/png', caption: 'حولت' } }] } }] }],
  });
  assert.deepEqual([message.name, message.text, message.hasAttachment], ['Ali', 'حولت', true]);
});

test('machine mail is not answered, quoted history is dropped and headers cannot be injected', () => {
  assert.ok(isAutomated({ headers: [{ name: 'Auto-Submitted', value: 'auto-generated' }] }));
  assert.ok(isAutomated({ headers: [{ name: 'From', value: 'No-Reply <no-reply@x.com>' }] }));
  const data = Buffer.from('ممكن خصم؟\n> موافقين على 50%').toString('base64url');
  assert.equal(plainText({ mimeType: 'text/plain', body: { data } }), 'ممكن خصم؟');
  assert.doesNotMatch(replyMime('a@b.co\r\nBcc: x@y.co', 's', '', 'hi'), /^Bcc:/m);
});
