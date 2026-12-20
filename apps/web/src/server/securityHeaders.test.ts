import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import express from 'express';
import { securityHeaders } from './securityHeaders';

async function headers(production: boolean) {
  const app = express();
  app.use(securityHeaders(production));
  app.get('/', (_req, res) => void res.send('ok'));
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
  server.close();
  return res.headers;
}

test('answers refuse sniffing and framing by other sites', async () => {
  const h = await headers(true);
  assert.equal(h.get('x-content-type-options'), 'nosniff');
  assert.equal(h.get('x-frame-options'), 'SAMEORIGIN');
  assert.match(h.get('content-security-policy')!, /frame-ancestors 'self'/);
  assert.equal(h.get('strict-transport-security'), 'max-age=31536000');
});

test('HTTPS is only demanded in production', async () => {
  assert.equal((await headers(false)).get('strict-transport-security'), null);
});
