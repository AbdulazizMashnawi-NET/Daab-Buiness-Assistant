import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import express from 'express';
import { AI_LIMITS, AI_PATHS, SCAN_LIMITS, DOCUMENT_UPLOAD_LIMITS, registerAiGuard } from './aiGuard';

async function serve(now: () => number) {
  const app = express();
  registerAiGuard(app, async (token) => (token.startsWith('good-') ? token.slice(5) : null), now);
  app.use((_req, res) => void res.json({ uid: res.locals.uid ?? null }));
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = (path: string, token?: string, method = 'POST') =>
    fetch(`${base}${path}`, { method, headers: token ? { Authorization: `Bearer ${token}` } : {} });
  return { call, close: () => server.close() };
}

test('every AI route refuses a caller without a valid account', async () => {
  const s = await serve(Date.now);
  for (const path of [...AI_PATHS, '/api/documents/process', '/API/Dauob/Chat/']) {
    assert.equal((await s.call(path)).status, 401, path);
    assert.equal((await s.call(path, 'forged')).status, 401, path);
  }
  assert.deepEqual(await (await s.call('/api/dauob/chat', 'good-a')).json(), { uid: 'a' });
  assert.equal((await s.call('/api/dauob/proactive-scan')).status, 200);
  s.close();
});

test('each account has its own ceiling, and polling is not counted', async () => {
  let time = 1_000_000_000;
  const s = await serve(() => time);
  for (let i = 0; i < AI_LIMITS.perMinute; i += 1) await s.call('/api/dauob/chat', 'good-a');
  assert.equal((await s.call('/api/parse-tasks', 'good-a')).status, 429);
  assert.equal((await s.call('/api/documents/jobs/1', 'good-a', 'GET')).status, 200);
  assert.equal((await s.call('/api/dauob/chat', 'good-b')).status, 200);
  time += 61_000;
  assert.equal((await s.call('/api/dauob/chat', 'good-a')).status, 200);
  for (let sent = AI_LIMITS.perMinute + 1; sent < AI_LIMITS.perDay; sent += 1) {
    time += 2_000;
    await s.call('/api/dauob/chat', 'good-a');
  }
  time += 61_000;
  assert.equal((await s.call('/api/dauob/chat', 'good-a')).status, 429);
  s.close();
});

test('the open scan has a ceiling per address', async () => {
  const s = await serve(() => 1_000_000_000);
  for (let i = 0; i < SCAN_LIMITS.perMinute; i += 1) assert.equal((await s.call('/api/dauob/proactive-scan')).status, 200);
  assert.equal((await s.call('/api/dauob/proactive-scan')).status, 429);
  s.close();
});

test('document uploads have their own lower ceiling', async () => {
  const s = await serve(() => 1_000_000_000);
  for (let i = 0; i < DOCUMENT_UPLOAD_LIMITS.perMinute; i += 1) assert.equal((await s.call('/api/documents/process', 'good-a')).status, 200);
  assert.equal((await s.call('/API/Documents/process', 'good-a')).status, 429);
  assert.equal((await s.call('/api/dauob/chat', 'good-a')).status, 200);
  s.close();
});
