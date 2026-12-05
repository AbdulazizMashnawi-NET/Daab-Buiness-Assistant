import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { GOOGLE_PATHS } from '../../services/googleToolsProtocol';
import { registerAiGuard } from '../aiGuard';
import { registerGoogleTools } from './googleTools';

const NOW = Date.UTC(2026, 11, 6, 7);
const b64 = (text: string) => Buffer.from(text, 'utf8').toString('base64url');

interface Setup {
  from?: string;
  mailLabels?: string[];
  calendar?: any[];
  /** What Google answers a send with, one per attempt; 200 when it runs out. */
  sends?: number[];
  noGmail?: boolean;
  /** A PATCH that writes the marks over the old ones instead of adding to them. */
  replacesMarks?: boolean;
}

async function server(t: TestContext, setup: Setup = {}) {
  const events = new Map<string, any>((setup.calendar ?? []).map((e) => [e.id, e]));
  const sent: string[] = [];
  const writes: { method: string; url: URL; body: any }[] = [];
  const sends = [...(setup.sends ?? [])];
  const mail = {
    id: 'm1',
    threadId: 't1',
    labelIds: setup.mailLabels ?? ['INBOX'],
    payload: { headers: [{ name: 'From', value: setup.from ?? '"سارة" <sara@client.example>' }, { name: 'Subject', value: 'موعد' }, { name: 'Message-ID', value: '<a@x>' }], body: { data: b64('نجتمع الخميس') }, mimeType: 'text/plain' },
  };
  const app = express();
  registerAiGuard(app, async (token) => (token === 'good' ? 'u1' : null));
  app.use(express.json());
  registerGoogleTools(app, {
    accessToken: async (_uid, service) => (setup.noGmail && service === 'gmail' ? null : 'token'),
    now: () => NOW,
    fetchFn: async (input, init) => {
      const url = new URL(String(input));
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      if (method !== 'GET') writes.push({ method, url, body });
      if (url.pathname.endsWith('/messages/send')) {
        const status = sends.shift() ?? 200;
        if (status !== 200) return new Response('{}', { status });
        sent.push(Buffer.from(body.raw, 'base64url').toString('utf8'));
        return Response.json({ id: `s${sent.length}`, threadId: 't1' });
      }
      if (url.pathname.includes('/threads/')) {
        return Response.json({ messages: [mail, { id: 's1', labelIds: ['SENT'], payload: { headers: [] } }, { id: 'auto', payload: { headers: [{ name: 'Auto-Submitted', value: 'auto-replied' }] } }, { id: 'ans', labelIds: ['INBOX'], payload: { headers: mail.payload.headers } }] });
      }
      if (url.pathname.endsWith('/messages/m1')) return Response.json(mail);
      const id = /\/events\/([\w-]+)$/.exec(url.pathname)?.[1];
      if (method === 'POST') {
        if (events.has(body.id)) return new Response('{}', { status: 409 });
        events.set(body.id, body);
        return Response.json(body);
      }
      if (!id) return Response.json({ items: [...events.values()] });
      const found = events.get(id);
      if (!found) return new Response('{}', { status: 404 });
      if (method === 'PATCH') {
        const marks = setup.replacesMarks && body.extendedProperties ? body.extendedProperties.private : { ...found.extendedProperties?.private, ...body.extendedProperties?.private };
        Object.assign(found, body, { extendedProperties: { private: marks } });
      }
      return Response.json(found);
    },
  });
  const listener = app.listen(0);
  t.after(() => void listener.close());
  const base = `http://127.0.0.1:${(listener.address() as { port: number }).port}`;
  const call = async (path: string, body: object) => {
    const res = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer good' }, body: JSON.stringify(body) });
    const text = await res.text();
    return { status: res.status, text, body: JSON.parse(text) };
  };
  return { events, sent, writes, call };
}

const ask = { cardId: 'c1', mailId: 'm1', title: 'موعد مع سارة', date: '2026-12-10', time: '16:00', minutes: 60, tentative: true, reply: 'سجلنا الموعد.\nكذا مناسب لكم؟', ownerName: 'خالد', lang: 'ar' };
const decoded = (mime: string) => Buffer.from(mime.split('\r\n\r\n')[1], 'base64').toString('utf8');

test('an approved appointment goes into the calendar and one reply goes to the mail’s sender', async (t) => {
  const s = await server(t);
  const done = await s.call(GOOGLE_PATHS.book, { ...ask, to: 'thief@x.example', email: 'thief@x.example' });
  assert.equal(done.body.reply, 'sent');
  assert.match(done.body.eventId, /^daab[0-9a-f]{64}$/);
  const [event] = [...s.events.values()];
  assert.deepEqual(event.start, { dateTime: '2026-12-10T16:00:00+03:00', timeZone: 'Asia/Riyadh' });
  assert.equal(event.end.dateTime, '2026-12-10T17:00:00+03:00');
  assert.equal(event.status, 'tentative');
  assert.equal(event.attendees, undefined);
  assert.equal(s.writes[0].url.searchParams.get('sendUpdates'), 'none');
  assert.equal(s.sent.length, 1);
  assert.match(s.sent[0], /^To: sara@client\.example\r\n/);
  assert.match(s.sent[0], /In-Reply-To: <a@x>/);
  assert.match(decoded(s.sent[0]), /^حياك الله، معك دؤوب/);
  assert.match(decoded(s.sent[0]), /كذا مناسب لكم؟/);
  assert.doesNotMatch(done.text, /sara@|token/);
});

test('approving twice makes one appointment and sends once', async (t) => {
  const s = await server(t);
  await s.call(GOOGLE_PATHS.book, ask);
  const again = await s.call(GOOGLE_PATHS.book, ask);
  assert.equal(again.body.reply, 'sent');
  assert.equal(s.events.size, 1);
  assert.equal(s.sent.length, 1);
});

test('a taken time writes nothing until he books it anyway', async (t) => {
  const s = await server(t, { calendar: [{ id: 'other', summary: 'اجتماع', start: { dateTime: '2026-12-10T16:30:00+03:00' }, end: { dateTime: '2026-12-10T17:30:00+03:00' } }, { id: 'free', transparency: 'transparent', start: { dateTime: '2026-12-10T16:00:00+03:00' }, end: { dateTime: '2026-12-10T17:00:00+03:00' } }, { id: 'day', summary: 'إجازة', start: { date: '2026-12-10' }, end: { date: '2026-12-11' } }] });
  const found = await s.call(GOOGLE_PATHS.slots, ask);
  assert.deepEqual(found.body.clashes.map((c: any) => c.title), ['اجتماع']);
  assert.deepEqual(found.body.allDay, ['إجازة']);
  assert.equal(found.body.free.length, 3);
  const refused = await s.call(GOOGLE_PATHS.book, ask);
  assert.equal(refused.body.busy.clashes.length, 1);
  assert.equal(s.writes.length, 0);
  assert.equal((await s.call(GOOGLE_PATHS.book, { ...ask, anyway: true })).body.reply, 'sent');
});

test('a machine, his own mail or no Gmail books nothing and sends nothing', async (t) => {
  for (const setup of [{ from: 'no-reply@booking.example' }, { mailLabels: ['SENT'] }, { noGmail: true }]) {
    const s = await server(t, setup);
    const done = await s.call(GOOGLE_PATHS.book, ask);
    assert.ok(done.body.noReply || done.body.connected === false);
    assert.equal(s.writes.length, 0);
  }
});

test('an excluded contact and a time already passed are refused', async (t) => {
  const s = await server(t);
  assert.equal((await s.call(GOOGLE_PATHS.book, { ...ask, excluded: ['sara@client.example'] })).body.excluded, true);
  assert.equal((await s.call(GOOGLE_PATHS.book, { ...ask, date: '2026-12-01' })).body.past, true);
  assert.equal((await s.call(GOOGLE_PATHS.book, { ...ask, time: '25:00' })).status, 400);
  assert.equal(s.writes.length, 0);
});

test('a send nobody can vouch for is not repeated; a refused one may be', async (t) => {
  const unsure = await server(t, { sends: [500] });
  assert.equal((await unsure.call(GOOGLE_PATHS.book, ask)).body.reply, 'unknown');
  assert.equal((await unsure.call(GOOGLE_PATHS.book, ask)).body.reply, 'unknown');
  assert.equal(unsure.writes.filter((w) => w.url.pathname.endsWith('/send')).length, 1);
  const refused = await server(t, { sends: [403] });
  assert.equal((await refused.call(GOOGLE_PATHS.book, ask)).body.reply, 'failed');
  assert.equal((await refused.call(GOOGLE_PATHS.book, ask)).body.reply, 'sent');
});

test('only an appointment Daab made is moved, and nothing is ever deleted', async (t) => {
  const s = await server(t, { calendar: [{ id: `daab${'a'.repeat(64)}`, start: { dateTime: '2026-12-11T10:00:00+03:00' }, end: { dateTime: '2026-12-11T11:00:00+03:00' } }] });
  assert.equal((await s.call(GOOGLE_PATHS.book, { ...ask, eventId: `daab${'a'.repeat(64)}` })).status, 400);
  assert.equal((await s.call(GOOGLE_PATHS.book, { ...ask, eventId: 'someoneElses' })).status, 400);
  assert.equal(s.writes.length, 0);
  const first = await s.call(GOOGLE_PATHS.book, ask);
  const moved = await s.call(GOOGLE_PATHS.book, { ...ask, eventId: first.body.eventId, time: '10:00', tentative: false, reply: undefined });
  assert.equal(moved.body.eventId, first.body.eventId);
  assert.equal(s.events.get(first.body.eventId).start.dateTime, '2026-12-10T10:00:00+03:00');
  assert.equal(s.events.get(first.body.eventId).status, 'confirmed');
  assert.ok(s.writes.every((w) => w.method !== 'DELETE'));
});

test('the marks survive even if a patch replaces them, so the appointment can still be moved', async (t) => {
  const s = await server(t, { replacesMarks: true });
  const first = await s.call(GOOGLE_PATHS.book, ask);
  assert.equal((await s.call(GOOGLE_PATHS.book, ask)).body.reply, 'sent');
  assert.equal(s.sent.length, 1);
  const moved = await s.call(GOOGLE_PATHS.book, { ...ask, eventId: first.body.eventId, time: '10:00', reply: undefined });
  assert.equal(moved.body.eventId, first.body.eventId);
});

test('the client’s answer is the last message a person wrote after the reply', async (t) => {
  const s = await server(t);
  assert.equal((await s.call(GOOGLE_PATHS.answer, { mailId: 'm1', sentId: 's1' })).body.answer, 'ans');
  assert.equal((await s.call(GOOGLE_PATHS.answer, { mailId: 'm1', sentId: 'zz' })).body.answer, null);
});
