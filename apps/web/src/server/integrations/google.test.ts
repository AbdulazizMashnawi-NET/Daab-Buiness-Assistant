import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { registerAiGuard } from '../aiGuard';
import { turnstileGate } from '../turnstile';
import type { GoogleService } from '../../services/googleToolsProtocol';
import { CALLBACK_PATH, SERVICE_SCOPES, STATE_MS, encryptionKey, makeState, readState, registerGoogle, seal, unseal, type GoogleLink, type Slot } from './google';

const HEX = 'ab'.repeat(32);
const KEY = encryptionKey(HEX)!;

test('the key is 32 bytes, and a sealed token opens only for its own account', () => {
  assert.equal(encryptionKey(Buffer.alloc(32, 1).toString('base64'))?.length, 32);
  assert.equal(encryptionKey('short'), undefined);
  const sealed = seal('refresh-1', KEY, 'u1');
  assert.ok(!sealed.includes('refresh-1'));
  assert.equal(unseal(sealed, KEY, 'u1'), 'refresh-1');
  assert.throws(() => unseal(sealed, KEY, 'u2'));
});

test('the state is refused when altered, late or from another browser', () => {
  const state = makeState('u1', 'gmail', 'n1', KEY, 1000);
  assert.deepEqual(readState(state, 'n1', KEY, 2000), { uid: 'u1', service: 'gmail' });
  assert.equal(readState(state, 'n2', KEY, 2000), null);
  assert.equal(readState(state, '', KEY, 2000), null);
  assert.equal(readState(state, 'n1', KEY, 1001 + STATE_MS), null);
  assert.equal(readState(`x${state}`, 'n1', KEY, 2000), null);
  // The service asked for is signed with the rest.
  const [body, signature] = state.split('.');
  const other = Buffer.from(Buffer.from(body, 'base64url').toString().replace('gmail', 'calendar')).toString('base64url');
  assert.equal(readState(`${other}.${signature}`, 'n1', KEY, 2000), null);
});

/** A Google that issues refresh-1, refresh-2… and grants what was asked unless told otherwise. */
async function server() {
  const links = new Map<Slot, GoogleLink>();
  const revoked: string[] = [];
  const google = { email: 'me@gmail.com', granted: null as string[] | null, dead: new Set<string>() };
  let asked: string[] = [];
  let issued = 0;
  const app = express();
  const verify = async (t: string) => (t === 'good' ? 'u1' : null);
  // As in server.ts: the guard and the bot check stand in front of the AI routes only.
  registerAiGuard(app, verify, Date.now, turnstileGate({ secret: 's', production: true }));
  const registered = registerGoogle(app, {
    env: { GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret', GOOGLE_REDIRECT_URI: 'https://daab.example/api/auth/google/callback', ENCRYPTION_KEY: HEX },
    databaseId: 'db',
    verify,
    store: { get: async (_, slot) => links.get(slot), set: async (_, slot, l) => void links.set(slot, l), remove: async (_, slot) => void links.delete(slot) },
    fetchFn: async (url, init) => {
      const body = new URLSearchParams(String(init?.body));
      if (String(url).endsWith('/revoke')) return revoked.push(body.get('token')!), new Response('{}');
      if (body.get('grant_type') === 'refresh_token') {
        const token = body.get('refresh_token')!;
        return google.dead.has(token) ? Response.json({ error: 'invalid_grant' }, { status: 400 }) : Response.json({ access_token: `access-for-${token}` });
      }
      const id = `h.${Buffer.from(JSON.stringify({ email: google.email })).toString('base64url')}.s`;
      return Response.json({ refresh_token: `refresh-${++issued}`, id_token: id, scope: (google.granted ?? asked).join(' ') });
    },
  });
  const listener = app.listen(0);
  const base = `http://127.0.0.1:${(listener.address() as { port: number }).port}`;
  const call = (path: string, init: RequestInit = {}) => fetch(base + path, { redirect: 'manual', ...init });
  const signedIn = { headers: { Authorization: 'Bearer good' } };
  const start = async (service: GoogleService) => {
    const res = await call(`/api/auth/google/url?service=${service}`, signedIn);
    const url = new URL(((await res.json()) as { url: string }).url);
    const cookie = res.headers.get('set-cookie')!;
    asked = url.searchParams.get('scope')!.split(' ');
    return { url, cookie, state: url.searchParams.get('state')! };
  };
  const back = (state: string, cookie: string) => call(`${CALLBACK_PATH}?code=c&state=${state}`, { headers: { Cookie: cookie.split(';')[0] } });
  const connect = async (service: GoogleService) => {
    const { state, cookie } = await start(service);
    return (await back(state, cookie)).headers.get('location');
  };
  const status = async () => ((await (await call('/api/integrations/status', signedIn)).json()) as { google: unknown }).google;
  const drop = (path = '') => call(`/api/integrations/google${path}`, { method: 'DELETE', ...signedIn });
  /** The earlier single connection, as it is still stored. */
  const earlier = () => void links.set('google', { connected: true, email: 'me@gmail.com', refreshToken: seal('old', KEY, 'u1'), scopes: Object.values(SERVICE_SCOPES).flat(), updatedAt: '' });
  return { links, revoked, google, registered, call, signedIn, start, back, connect, status, drop, earlier, close: () => listener.close() };
}

const off = { connected: false, email: null, joint: false };
const on = (joint = false) => ({ connected: true, email: 'me@gmail.com', joint });

test('each service is connected on its own, with only its own permissions', async () => {
  const s = await server();
  for (const [path, method] of [['/api/auth/google/url?service=gmail', 'GET'], ['/api/integrations/status', 'GET'], ['/api/integrations/google', 'DELETE'], ['/api/integrations/google/gmail', 'DELETE']]) {
    assert.equal((await s.call(path, { method })).status, 401, path);
    assert.equal((await s.call(path, { method, headers: { Authorization: 'Bearer bad' } })).status, 401, path);
  }
  assert.equal((await s.call('/api/auth/google/url', s.signedIn)).status, 400);
  assert.equal((await s.drop('/drive')).status, 404);

  const { url, cookie, state } = await s.start('calendar');
  assert.equal(url.searchParams.get('access_type'), 'offline');
  assert.equal(url.searchParams.get('include_granted_scopes'), null);
  assert.deepEqual(url.searchParams.get('scope')!.split(' '), ['openid', 'email', ...SERVICE_SCOPES.calendar]);
  assert.match(cookie, /HttpOnly; SameSite=Lax; Secure/);
  assert.equal((await s.back(state, cookie)).headers.get('location'), 'https://daab.example/?integration=calendar_connected');
  assert.ok(!s.links.get('calendar')!.refreshToken.includes('refresh-1'));

  assert.deepEqual(await s.status(), { available: true, gmail: off, calendar: on() });
  assert.equal(await s.registered.accessToken('u1', 'calendar'), 'access-for-refresh-1');
  assert.equal(await s.registered.accessToken('u1', 'gmail'), null);
  s.close();
});

test('disconnecting one keeps the other, and Google is told once its account is used by neither', async () => {
  const s = await server();
  await s.connect('gmail');
  await s.connect('calendar');
  assert.equal((await s.drop('/gmail')).status, 200);
  // Revoking would have ended the calendar too: same Google account.
  assert.deepEqual(s.revoked, []);
  assert.deepEqual(await s.status(), { available: true, gmail: off, calendar: on() });
  await s.drop('/calendar');
  assert.deepEqual(s.revoked, ['refresh-2']);

  // Different accounts: each is revoked as it goes.
  s.google.email = 'other@gmail.com';
  await s.connect('gmail');
  s.google.email = 'me@gmail.com';
  await s.connect('calendar');
  await s.drop('/gmail');
  assert.deepEqual(s.revoked, ['refresh-2', 'refresh-3']);

  // Everything at once, as deleting the account does.
  await s.connect('gmail');
  await s.drop();
  assert.equal(s.links.size, 0);
  assert.deepEqual(s.revoked.slice(2).sort(), ['refresh-4', 'refresh-5']);
  s.close();
});

test('the earlier shared connection serves both and ends for both', async () => {
  const s = await server();
  s.earlier();
  assert.deepEqual(await s.status(), { available: true, gmail: on(true), calendar: on(true) });
  assert.equal(await s.registered.accessToken('u1', 'gmail'), 'access-for-old');
  await s.drop('/gmail');
  assert.deepEqual(s.revoked, ['old']);
  assert.deepEqual(await s.status(), { available: true, gmail: off, calendar: off });
  s.close();
});

test('a connection Google withdrew is removed alone', async () => {
  const s = await server();
  await s.connect('gmail');
  await s.connect('calendar');
  s.google.dead.add('refresh-1');
  assert.equal(await s.registered.accessToken('u1', 'gmail'), null);
  assert.deepEqual([...s.links.keys()], ['calendar']);
  s.close();
});

test('a callback from another browser, or with permissions unticked, keeps nothing', async () => {
  const s = await server();
  const { state, cookie } = await s.start('gmail');
  assert.equal((await s.back(state, 'daab_google_oauth=other')).headers.get('location'), 'https://daab.example/?integration=google_error');
  s.google.granted = ['openid', 'email', SERVICE_SCOPES.gmail[0]];
  assert.equal((await s.back(state, cookie)).headers.get('location'), 'https://daab.example/?integration=gmail_scopes');
  assert.deepEqual(s.revoked, ['refresh-1']);
  assert.equal(s.links.size, 0);

  // The same account already serves the calendar: a refused Gmail attempt must not end it.
  s.google.granted = null;
  await s.connect('calendar');
  s.google.granted = ['openid', 'email'];
  assert.equal(await s.connect('gmail'), 'https://daab.example/?integration=gmail_scopes');
  assert.deepEqual(s.revoked, ['refresh-1']);
  s.close();
});
