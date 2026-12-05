import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { registerAiGuard } from '../aiGuard';
import { turnstileGate } from '../turnstile';
import { CALLBACK_PATH, REQUIRED_SCOPES, STATE_MS, encryptionKey, makeState, readState, registerGoogle, seal, unseal, type GoogleLink } from './google';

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
  const state = makeState('u1', 'n1', KEY, 1000);
  assert.equal(readState(state, 'n1', KEY, 2000), 'u1');
  assert.equal(readState(state, 'n2', KEY, 2000), null);
  assert.equal(readState(state, '', KEY, 2000), null);
  assert.equal(readState(state, 'n1', KEY, 1001 + STATE_MS), null);
  assert.equal(readState(`x${state}`, 'n1', KEY, 2000), null);
});

async function server(granted = REQUIRED_SCOPES) {
  const links = new Map<string, GoogleLink>();
  const revoked: string[] = [];
  const app = express();
  const verify = async (t: string) => (t === 'good' ? 'u1' : null);
  // As in server.ts: the guard and the bot check stand in front of the AI routes only.
  registerAiGuard(app, verify, Date.now, turnstileGate({ secret: 's', production: true }));
  const google = registerGoogle(app, {
    env: { GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret', GOOGLE_REDIRECT_URI: 'https://daab.example/api/auth/google/callback', ENCRYPTION_KEY: HEX },
    databaseId: 'db',
    verify,
    store: { get: async (u) => links.get(u), set: async (u, l) => void links.set(u, l), remove: async (u) => void links.delete(u) },
    fetchFn: async (url, init) => {
      const body = new URLSearchParams(String(init?.body));
      if (String(url).endsWith('/revoke')) return revoked.push(body.get('token')!), new Response('{}');
      if (body.get('grant_type') === 'refresh_token') return Response.json({ access_token: `access-for-${body.get('refresh_token')}` });
      const id = `h.${Buffer.from(JSON.stringify({ email: 'me@gmail.com' })).toString('base64url')}.s`;
      return Response.json({ refresh_token: 'refresh-1', id_token: id, scope: ['openid', ...granted].join(' ') });
    },
  });
  const listener = app.listen(0);
  const base = `http://127.0.0.1:${(listener.address() as { port: number }).port}`;
  const call = (path: string, init: RequestInit = {}) => fetch(base + path, { redirect: 'manual', ...init });
  const signedIn = { headers: { Authorization: 'Bearer good' } };
  const start = async () => {
    const res = await call('/api/auth/google/url', signedIn);
    const url = new URL(((await res.json()) as { url: string }).url);
    const cookie = res.headers.get('set-cookie')!;
    return { url, cookie, state: url.searchParams.get('state')! };
  };
  const back = (state: string, cookie: string) => call(`${CALLBACK_PATH}?code=c&state=${state}`, { headers: { Cookie: cookie.split(';')[0] } });
  return { links, revoked, google, call, signedIn, start, back, close: () => listener.close() };
}

test('connect, read the status and disconnect', async () => {
  const s = await server();
  for (const [path, method] of [['/api/auth/google/url', 'GET'], ['/api/integrations/status', 'GET'], ['/api/integrations/google', 'DELETE']]) {
    assert.equal((await s.call(path, { method })).status, 401, path);
    assert.equal((await s.call(path, { method, headers: { Authorization: 'Bearer bad' } })).status, 401, path);
  }

  const { url, cookie, state } = await s.start();
  assert.equal(url.searchParams.get('access_type'), 'offline');
  assert.match(cookie, /HttpOnly; SameSite=Lax; Secure/);

  const done = await s.back(state, cookie);
  assert.equal(done.headers.get('location'), 'https://daab.example/?integration=google_connected');
  const link = s.links.get('u1')!;
  assert.equal(link.connected, true);
  assert.ok(!link.refreshToken.includes('refresh-1'));

  const status = await (await s.call('/api/integrations/status', s.signedIn)).text();
  assert.deepEqual(JSON.parse(status), { google: { available: true, connected: true, email: 'me@gmail.com' } });
  assert.equal(await s.google.accessToken('u1'), 'access-for-refresh-1');
  assert.equal(await s.google.accessToken('u2'), null);

  assert.equal((await s.call('/api/integrations/google', { method: 'DELETE', ...s.signedIn })).status, 200);
  assert.deepEqual(s.revoked, ['refresh-1']);
  assert.equal(s.links.size, 0);
  s.close();
});

test('a callback from another browser, or with permissions unticked, keeps nothing', async () => {
  const s = await server(REQUIRED_SCOPES.slice(1));
  const { state, cookie } = await s.start();
  assert.equal((await s.back(state, 'daab_google_oauth=other')).headers.get('location'), 'https://daab.example/?integration=google_error');
  assert.equal((await s.back(state, cookie)).headers.get('location'), 'https://daab.example/?integration=google_scopes');
  assert.deepEqual(s.revoked, ['refresh-1']);
  assert.equal(s.links.size, 0);
  s.close();
});
