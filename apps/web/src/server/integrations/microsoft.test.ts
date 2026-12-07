import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { encryptionKey, makeState as googleState, unseal } from './google';
import { CALLBACK_PATH, STATE_MS, emailOf, makeState, plainScope, readState, registerMicrosoft, type MicrosoftLink, type MicrosoftService } from './microsoft';

const HEX = 'cd'.repeat(32);
const KEY = encryptionKey(HEX)!;
const idToken = (claims: object) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`;

test('the state is refused when altered, late, from another browser, or made for Google', () => {
  const state = makeState('u1', 'mail', 'n1', KEY, 1000);
  assert.deepEqual(readState(state, 'n1', KEY, 2000), { uid: 'u1', service: 'mail' });
  assert.equal(readState(state, 'n2', KEY, 2000), null);
  assert.equal(readState(state, 'n1', KEY, 1001 + STATE_MS), null);
  assert.equal(readState(googleState('u1', 'gmail', 'n1', KEY, 1000), 'n1', KEY, 2000), null);
});

test('the address falls back to the sign-in name, and Graph scopes compare without prefix or case', () => {
  assert.equal(emailOf(idToken({ email: 'a@outlook.com', preferred_username: 'b@outlook.com' })), 'a@outlook.com');
  assert.equal(emailOf(idToken({ preferred_username: 'b@contoso.com' })), 'b@contoso.com');
  assert.equal(emailOf(idToken({ preferred_username: 'not-an-address' })), undefined);
  assert.equal(plainScope('https://graph.microsoft.com/Mail.Read'), 'mail.read');
  assert.equal(plainScope('Calendars.ReadWrite'), 'calendars.readwrite');
});

/** A Microsoft that issues refresh-1, refresh-2… and grants what was asked unless told otherwise. */
async function server() {
  const links = new Map<MicrosoftService, MicrosoftLink>();
  const ms = { granted: null as string | null, dead: new Set<string>() };
  let issued = 0;
  const app = express();
  const verify = async (t: string) => (t === 'good' ? 'u1' : null);
  const registered = registerMicrosoft(app, {
    env: { MICROSOFT_CLIENT_ID: 'id', MICROSOFT_CLIENT_SECRET: 'secret', MICROSOFT_REDIRECT_URI: 'https://daab.example/api/auth/microsoft/callback', ENCRYPTION_KEY: HEX },
    databaseId: 'db',
    verify,
    store: { get: async (_, s) => links.get(s), set: async (_, s, l) => void links.set(s, l), remove: async (_, s) => void links.delete(s) },
    fetchFn: async (url, init) => {
      assert.match(String(url), /^https:\/\/login\.microsoftonline\.com\/common\/oauth2\/v2\.0\/token$/);
      const body = new URLSearchParams(String(init?.body));
      if (body.get('grant_type') === 'refresh_token') {
        const token = body.get('refresh_token')!;
        if (ms.dead.has(token)) return Response.json({ error: 'invalid_grant' }, { status: 400 });
        return Response.json({ access_token: `access-for-${token}`, refresh_token: `refresh-${++issued}` });
      }
      // Microsoft writes the Graph scopes with their prefix, and leaves offline_access out.
      const scope = ms.granted ?? body.get('scope')!.split(' ').filter((s) => s !== 'offline_access').join(' ');
      return Response.json({ refresh_token: `refresh-${++issued}`, id_token: idToken({ preferred_username: 'me@outlook.com' }), scope });
    },
  });
  const listener = app.listen(0);
  const base = `http://127.0.0.1:${(listener.address() as { port: number }).port}`;
  const call = (path: string, init: RequestInit = {}) => fetch(base + path, { redirect: 'manual', ...init });
  const signedIn = { headers: { Authorization: 'Bearer good' } };
  const connect = async (service: MicrosoftService) => {
    const res = await call(`/api/auth/microsoft/url?service=${service}`, signedIn);
    const url = new URL(((await res.json()) as { url: string }).url);
    const cookie = res.headers.get('set-cookie')!.split(';')[0];
    const back = await call(`${CALLBACK_PATH}?code=c&state=${url.searchParams.get('state')}`, { headers: { Cookie: cookie } });
    return { url, location: back.headers.get('location') };
  };
  const status = async () => (await (await call('/api/integrations/microsoft/status', signedIn)).json()) as Record<string, unknown>;
  return { links, ms, registered, call, signedIn, connect, status, close: () => listener.close() };
}

test('each service connects on its own, asks for a refresh token, and keeps the token sealed', async () => {
  const s = await server();
  for (const [path, method] of [['/api/auth/microsoft/url?service=mail', 'GET'], ['/api/integrations/microsoft/status', 'GET'], ['/api/integrations/microsoft', 'DELETE']]) {
    assert.equal((await s.call(path, { method })).status, 401, path);
  }
  assert.equal((await s.call('/api/auth/microsoft/url?service=drive', s.signedIn)).status, 400);

  const { url, location } = await s.connect('calendar');
  assert.ok(url.searchParams.get('scope')!.split(' ').includes('offline_access'));
  assert.ok(url.searchParams.get('scope')!.includes('https://graph.microsoft.com/Calendars.ReadWrite'));
  assert.equal(location, 'https://daab.example/?integration=outlookCalendar_connected');
  const link = s.links.get('calendar')!;
  assert.ok(!link.refreshToken.includes('refresh-1'));
  assert.equal(unseal(link.refreshToken, KEY, 'u1'), 'refresh-1');
  assert.deepEqual(await s.status(), { available: true, mail: { connected: false, email: null }, calendar: { connected: true, email: 'me@outlook.com' } });
  s.close();
});

test('a withheld permission keeps nothing', async () => {
  const s = await server();
  s.ms.granted = 'https://graph.microsoft.com/Mail.Read';
  assert.equal((await s.connect('mail')).location, 'https://daab.example/?integration=outlookMail_scopes');
  assert.equal(s.links.size, 0);
  s.close();
});

test('every refresh keeps the new token, and a withdrawn one is forgotten', async () => {
  const s = await server();
  await s.connect('mail');
  assert.equal(await s.registered.accessToken('u1', 'mail'), 'access-for-refresh-1');
  assert.equal(unseal(s.links.get('mail')!.refreshToken, KEY, 'u1'), 'refresh-2');
  assert.equal(await s.registered.accessToken('u1', 'mail'), 'access-for-refresh-2');
  s.ms.dead.add('refresh-3');
  assert.equal(await s.registered.accessToken('u1', 'mail'), null);
  assert.equal(s.links.has('mail'), false);
  assert.equal(await s.registered.accessToken('u1', 'calendar'), null);
  s.close();
});

test('disconnecting removes one service, or both', async () => {
  const s = await server();
  await s.connect('mail');
  await s.connect('calendar');
  assert.equal((await s.call('/api/integrations/microsoft/mail', { method: 'DELETE', ...s.signedIn })).status, 200);
  assert.deepEqual([...s.links.keys()], ['calendar']);
  assert.equal((await s.call('/api/integrations/microsoft/drive', { method: 'DELETE', ...s.signedIn })).status, 404);
  assert.equal((await s.call('/api/integrations/microsoft', { method: 'DELETE', ...s.signedIn })).status, 200);
  assert.equal(s.links.size, 0);
  s.close();
});
