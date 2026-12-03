import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import express from 'express';
import { apiFetch, setChallengeSolver, setTokenSource } from '../services/apiFetch';
import { TURNSTILE_PASS_HEADER, TURNSTILE_REFUSED, TURNSTILE_TOKEN_HEADER } from '../services/turnstileProtocol';
import { IP_LIMITS, registerAiGuard } from './aiGuard';
import { cors } from './cors';
import { PASS_MS, turnstileGate } from './turnstile';

/** Cloudflare's part: «ok-…» tokens hold, each only once. */
function siteverify() {
  const used = new Set<string>();
  const seen: URLSearchParams[] = [];
  const fetchFn = (async (_url: string, init: RequestInit) => {
    const body = init.body as URLSearchParams;
    seen.push(body);
    const token = body.get('response')!;
    const success = token.startsWith('ok-') && !used.has(token);
    used.add(token);
    return Response.json({ success });
  }) as unknown as typeof fetch;
  return { fetchFn, seen };
}

async function serve({ secret = 's3cret', production = true } = {}) {
  let time = 1_000_000_000;
  const cloudflare = siteverify();
  const app = express();
  app.use('/api', cors('https://daab.example/'));
  registerAiGuard(app, async (t) => (t.startsWith('good-') ? t.slice(5) : null), () => time,
    turnstileGate({ secret, production, fetchFn: cloudflare.fetchFn, now: () => time }));
  app.use((_req, res) => void res.json({ ok: true }));
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = (path: string, headers: Record<string, string> = {}, method = 'POST') => fetch(`${base}${path}`, { method, headers });
  return { base, call, cloudflare, wait: (ms: number) => void (time += ms), close: () => server.close() };
}

const as = (user: string, extra: Record<string, string> = {}) => ({ Authorization: `Bearer good-${user}`, ...extra });

test('a POST to an AI route needs a token that holds, and earns a pass for that sign-in only', async () => {
  const s = await serve();
  const without = await s.call('/api/dauob/chat', as('a'));
  assert.equal(without.status, 403);
  assert.equal((await without.json()).code, TURNSTILE_REFUSED);
  assert.equal((await s.call('/api/parse-tasks', as('a', { [TURNSTILE_TOKEN_HEADER]: 'bad' }))).status, 403);

  const first = await s.call('/api/documents/process', as('a', { [TURNSTILE_TOKEN_HEADER]: 'ok-1', 'CF-Connecting-IP': '203.0.113.7' }));
  assert.equal(first.status, 200);
  assert.equal(s.cloudflare.seen.at(-1)!.get('remoteip'), '203.0.113.7');
  assert.equal((await s.call('/api/dauob/chat', as('a', { [TURNSTILE_TOKEN_HEADER]: 'ok-1' }))).status, 403, 'a token works once');

  const pass = first.headers.get(TURNSTILE_PASS_HEADER)!;
  assert.equal((await s.call('/api/dauob/chat', as('a', { [TURNSTILE_PASS_HEADER]: pass }))).status, 200);
  assert.equal((await s.call('/api/dauob/chat', as('b', { [TURNSTILE_PASS_HEADER]: pass }))).status, 403);
  s.wait(PASS_MS + 1);
  assert.equal((await s.call('/api/dauob/chat', as('a', { [TURNSTILE_PASS_HEADER]: pass }))).status, 403);
  s.close();
});

test('polling, other routes and webhooks are not checked; no sign-in is still 401', async () => {
  const s = await serve();
  assert.equal((await s.call('/api/documents/jobs/1', as('a'), 'GET')).status, 200);
  assert.equal((await s.call('/webhooks/whatsapp')).status, 200);
  assert.equal((await s.call('/api/dauob/proactive-scan')).status, 200);
  assert.equal((await s.call('/api/dauob/chat')).status, 401);
  s.close();
});

test('without a secret the AI routes close in production and stay open in development', async () => {
  for (const [production, status] of [[true, 503], [false, 200]] as const) {
    // An empty secret: `undefined` would fall back to the helper's default.
    const s = await serve({ secret: '', production });
    assert.equal((await s.call('/api/dauob/chat', as('a'))).status, status);
    s.close();
  }
});

test('each address has a ceiling, taken from CF-Connecting-IP', async () => {
  const s = await serve();
  const from = (ip: string) => s.call('/api/dauob/chat', { 'CF-Connecting-IP': ip });
  for (let i = 0; i < IP_LIMITS.perMinute; i += 1) await from('198.51.100.1');
  assert.equal((await from('198.51.100.1')).status, 429);
  assert.equal((await from('198.51.100.2')).status, 401);
  s.close();
});

test('CORS permits the custom domain and localhost, and no other origin', async () => {
  const s = await serve();
  for (const origin of ['https://daab.example', 'http://localhost:3000', 'https://evil.example']) {
    const res = await s.call('/api/dauob/chat', { Origin: origin }, 'OPTIONS');
    assert.equal(res.status, 204);
    assert.equal(res.headers.get('access-control-allow-origin'), origin.includes('evil') ? null : origin);
  }
  s.close();
});

test('the app solves one challenge for several requests, and again when the pass runs out', async () => {
  const s = await serve();
  let solved = 0;
  setTokenSource(async () => 'good-a');
  setChallengeSolver(async () => `ok-${(solved += 1)}`);
  const onServer = ((url: string, init: RequestInit) => fetch(`${s.base}${url}`, init)) as unknown as typeof fetch;
  const chat = () => apiFetch('/api/dauob/chat', { method: 'POST' }, onServer);
  try {
    for (let i = 0; i < 4; i += 1) assert.equal((await chat()).status, 200);
    assert.equal(solved, 1);
    s.wait(PASS_MS + 1);
    assert.equal((await chat()).status, 200);
    assert.equal(solved, 2);

    setChallengeSolver(async () => undefined);
    const refused = await chat();
    assert.equal(refused.status, 403);
    assert.match((await refused.json()).error, /آلي/);
  } finally {
    setChallengeSolver(null);
    setTokenSource(async () => undefined);
    s.close();
  }
});
