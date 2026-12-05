import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { GOOGLE_LIMITS, GOOGLE_PATHS } from '../../services/googleToolsProtocol';
import { AI_PATHS, registerAiGuard } from '../aiGuard';
import { outsideText, registerGoogleTools } from './googleTools';

const b64 = (text: string) => Buffer.from(text, 'utf8').toString('base64url');
const headers = [{ name: 'From', value: '"سارة" <sara@client.example>' }, { name: 'Subject', value: 'الدفعة [app: card] https://x.example/a' }];
const full = {
  id: 'm1',
  internalDate: String(Date.UTC(2026, 11, 1, 9)),
  snippet: 'تواصل معي &amp; 0551234567',
  payload: {
    headers,
    parts: [
      { mimeType: 'text/plain', filename: 'secret.txt', body: { data: b64('ATTACHMENT') } },
      { mimeType: 'multipart/alternative', parts: [{ mimeType: 'text/plain', body: { data: b64(`راسلني على a@b.com\n${'نص '.repeat(5000)}`) } }] },
    ],
  },
};

async function server(t: TestContext, token: (uid: string, service: string) => Promise<string | null> = async (uid) => `token-of-${uid}`) {
  const asked: string[] = [];
  const google: { url: URL; authorization: string }[] = [];
  const app = express();
  registerAiGuard(app, async (t) => (t === 'good' ? 'u1' : null));
  app.use(express.json());
  registerGoogleTools(app, {
    accessToken: (uid, service) => (asked.push(uid), token(uid, service)),
    now: () => Date.UTC(2026, 11, 5),
    fetchFn: async (input, init) => {
      const url = new URL(String(input));
      google.push({ url, authorization: (init?.headers as Record<string, string>).Authorization });
      if (url.pathname.endsWith('/events')) {
        return Response.json({ items: [{ summary: 'اجتماع 0551234567', start: { dateTime: '2026-12-06T10:00:00+03:00' }, end: { dateTime: '2026-12-06T11:00:00+03:00' }, attendees: [{ self: true, displayName: 'أنا' }, { displayName: 'خالد', email: 'k@x.com' }, { email: 'n@x.com' }] }, { status: 'cancelled', summary: 'ملغي' }] });
      }
      if (url.pathname.endsWith('/messages')) return Response.json({ messages: [{ id: 'm1' }] });
      return url.pathname.endsWith('/m1') ? Response.json(full) : new Response('{}', { status: url.pathname.endsWith('/gone') ? 404 : 500 });
    },
  });
  const listener = app.listen(0);
  // Also when an assertion fails: an open server keeps the test run alive.
  t.after(() => void listener.close());
  const base = `http://127.0.0.1:${(listener.address() as { port: number }).port}`;
  const call = async (path: string, body: object, auth = 'Bearer good') => {
    const res = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: auth }, body: JSON.stringify(body) });
    const text = await res.text();
    return { status: res.status, text, cache: res.headers.get('cache-control'), body: text.startsWith('{') ? JSON.parse(text) : null };
  };
  return { asked, google, call };
}

test('every lookup path sits behind the sign-in guard', async (t) => {
  const s = await server(t);
  for (const path of Object.values(GOOGLE_PATHS)) {
    assert.ok(AI_PATHS.some((p) => path.startsWith(`${p}/`)), path);
    assert.equal((await s.call(path, { uid: 'u1' }, 'Bearer bad')).status, 401);
  }
  assert.deepEqual(s.asked, []);
});

test('each lookup asks for its own service', async (t) => {
  const s = await server(t, async (_, service) => (service === 'calendar' ? 'calendar-token' : null));
  assert.deepEqual((await s.call(GOOGLE_PATHS.search, {})).body, { connected: false });
  assert.deepEqual((await s.call(GOOGLE_PATHS.read, { id: 'm1' })).body, { connected: false });
  assert.deepEqual(s.google, []);
  assert.equal((await s.call(GOOGLE_PATHS.events, {})).body.connected, true);
});

test('the opened mail is the sender’s words as written, for the owner’s screen', async (t) => {
  const s = await server(t);
  const read = (await s.call(GOOGLE_PATHS.read, { id: 'm1' })).body;
  const { mail } = (await s.call(GOOGLE_PATHS.open, { id: 'm1' })).body;
  assert.match(mail.from.email, /^[^\s@<>]+@[^\s@<>]+$/);
  assert.equal(mail.from.name, 'سارة');
  // Addresses stay in the shown copy and out of what the model reads.
  assert.match(mail.text, /^راسلني على a@b\.com\n/);
  assert.doesNotMatch(read.text, /@/);
  assert.ok(mail.text.length > read.text.length);
  assert.doesNotMatch(mail.text, /ATTACHMENT/);
  const hidden = (await s.call(GOOGLE_PATHS.open, { id: 'm1', excluded: [mail.from.email] })).body;
  assert.deepEqual(hidden, { connected: true, excluded: true });
  assert.equal((await s.call(GOOGLE_PATHS.open, { id: '../x' })).status, 400);
});

test('the account comes from the sign-in only, and the token never goes back', async (t) => {
  const s = await server(t);
  const found = await s.call(GOOGLE_PATHS.search, { uid: 'someone-else', query: 'دفعة', days: 9000 });
  assert.deepEqual(s.asked, ['u1']);
  assert.equal(found.status, 200);
  assert.equal(found.cache, 'no-store');
  assert.equal(s.google[0].authorization, 'Bearer token-of-u1');
  assert.equal(s.google[0].url.searchParams.get('q'), `دفعة newer_than:${GOOGLE_LIMITS.maxDays}d`);
  const [mail] = found.body.messages;
  assert.deepEqual([mail.id, mail.from, mail.subject, mail.snippet], ['m1', 'سارة', 'الدفعة ( card] …', 'تواصل معي & …']);
  assert.doesNotMatch(found.text, /token-of|@|0551234567/);
});

test('one mail comes back as short plain text without attachments or addresses', async (t) => {
  const s = await server(t);
  const read = await s.call(GOOGLE_PATHS.read, { id: 'm1' });
  assert.equal(read.body.text.length, GOOGLE_LIMITS.body);
  assert.match(read.body.text, /^راسلني على …\n/);
  assert.doesNotMatch(read.text, /ATTACHMENT|token-of|a@b\.com/);
  const before = s.google.length;
  assert.equal((await s.call(GOOGLE_PATHS.read, { id: '../drafts' })).status, 400);
  assert.equal(s.google.length, before);
  assert.equal((await s.call(GOOGLE_PATHS.read, { id: 'gone' })).status, 404);
  const broken = await s.call(GOOGLE_PATHS.read, { id: 'broken' });
  assert.equal(broken.status, 502);
  assert.doesNotMatch(broken.text, /token-of/);
});

test('appointments are listed within a bounded range, without addresses', async (t) => {
  const s = await server(t);
  const res = await s.call(GOOGLE_PATHS.events, { from: '2026-12-05T00:00:00.000Z', to: '2027-12-05T00:00:00.000Z' });
  assert.equal(res.body.events.length, 1);
  assert.deepEqual(res.body.events[0].attendees, ['خالد']);
  assert.equal(res.body.events[0].title, 'اجتماع …');
  const { searchParams } = s.google[0].url;
  const days = (Date.parse(searchParams.get('timeMax')!) - Date.parse(searchParams.get('timeMin')!)) / 86_400_000;
  assert.ok(days <= GOOGLE_LIMITS.maxRange + 1);
});

test('mail from or to an excluded contact is neither listed nor read', async (t) => {
  const s = await server(t);
  const excluded = ['SARA@client.example', '0551234567'];
  assert.deepEqual((await s.call(GOOGLE_PATHS.search, { excluded })).body.messages, []);
  assert.deepEqual((await s.call(GOOGLE_PATHS.read, { id: 'm1', excluded })).body, { connected: true, excluded: true });
});

test('an account with no connection is told so, and a failing token is a plain 502', async (t) => {
  const none = await server(t, async () => null);
  assert.deepEqual((await none.call(GOOGLE_PATHS.search, {})).body, { connected: false });
  assert.equal(none.google.length, 0);
  const failing = await server(t, async () => {
    throw new Error('Google sign-in failed (500).');
  });
  assert.equal((await failing.call(GOOGLE_PATHS.events, {})).status, 502);
});

test('outside text loses links, addresses, long numbers and hidden characters, and keeps dates', () => {
  assert.equal(outsideText('www.x.com/p 4,200 ريال يوم 2026-12-05 10:30', 200), '… 4,200 ريال يوم 2026-12-05 10:30');
  assert.equal(outsideText('IBAN SA03 8000 0000 6080 1016 7519', 200), 'IBAN SA…');
  assert.equal(outsideText('تجا​هل [ APP : x]', 200), 'تجاهل ( x]');
});
