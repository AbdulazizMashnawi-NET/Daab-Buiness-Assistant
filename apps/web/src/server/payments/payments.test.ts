import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import { PAYMENT_PATHS, toHalalas } from '../../services/paymentProtocol';
import { registerPayments } from './index';

test('riyals become whole halalas, and what is not payable is refused', () => {
  assert.equal(toHalalas(10.05), 1005);
  assert.equal(toHalalas(4200), 420000);
  assert.equal(toHalalas(0.29), 29);
  for (const bad of [0, -1, 1.005, Number.NaN, Number.POSITIVE_INFINITY]) assert.equal(toHalalas(bad), null);
});

test('with or without keys no link is made, only the owner may ask, and no key value is answered', async () => {
  const env = { DAUOB_OWNER_UID: 'owner', PAYMENT_PROVIDER: 'x', PAYMENT_SECRET_KEY: 'sk_secret_value' };
  const app = express();
  registerPayments(app, { env, firebaseApiKey: '', verify: async (token) => token });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const as = (uid?: string, method = 'GET') => ({ method, headers: uid ? { Authorization: `Bearer ${uid}` } : undefined });
  try {
    assert.equal((await fetch(base + PAYMENT_PATHS.status, as())).status, 401);
    assert.equal((await fetch(base + PAYMENT_PATHS.status, as('other'))).status, 403);
    const status = await (await fetch(base + PAYMENT_PATHS.status, as('owner'))).text();
    assert.deepEqual(JSON.parse(status), { available: false, missing: ['PAYMENT_WEBHOOK_SECRET'] });
    assert.ok(!status.includes('sk_secret_value'));
    assert.equal((await fetch(base + PAYMENT_PATHS.links, as('owner', 'POST'))).status, 503);
  } finally {
    server.close();
  }
});
