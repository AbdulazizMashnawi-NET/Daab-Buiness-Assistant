import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import express from 'express';
import { registerFirebaseAuthProxy } from './firebaseAuthProxy';

async function serve(fetchFn: typeof fetch) {
  const app = express();
  registerFirebaseAuthProxy(app, 'proj.firebaseapp.com', fetchFn);
  app.use((_req, res) => void res.send('spa'));
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { base, close: () => server.close() };
}

test('the sign-in handler and init.json come from firebaseapp.com, with path and query', async () => {
  const asked: string[] = [];
  const s = await serve((async (url: string) => {
    asked.push(url);
    return new Response('<html>handler</html>', { status: 200, headers: { 'content-type': 'text/html', 'cache-control': 'max-age=60' } });
  }) as unknown as typeof fetch);
  const page = await fetch(`${s.base}/__/auth/handler?apiKey=k&providerId=google.com`);
  assert.equal(page.status, 200);
  assert.equal(await page.text(), '<html>handler</html>');
  assert.equal(page.headers.get('cache-control'), 'max-age=60');
  await fetch(`${s.base}/__/firebase/init.json`);
  assert.deepEqual(asked, [
    'https://proj.firebaseapp.com/__/auth/handler?apiKey=k&providerId=google.com',
    'https://proj.firebaseapp.com/__/firebase/init.json',
  ]);
  assert.equal(await (await fetch(`${s.base}/settings`)).text(), 'spa');
  s.close();
});

test('only GET and HEAD pass; an unreachable upstream is a 502', async () => {
  const s = await serve((async () => { throw new Error('down'); }) as unknown as typeof fetch);
  assert.equal((await fetch(`${s.base}/__/auth/handler`, { method: 'POST' })).status, 405);
  assert.equal((await fetch(`${s.base}/__/auth/handler`)).status, 502);
  s.close();
});
