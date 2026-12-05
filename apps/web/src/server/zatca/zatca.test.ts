import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import { zatcaCandidate, ZATCA_PATHS } from '../../services/zatcaProtocol';
import type { Invoice } from '../../types/business';
import { registerZatca, zatcaSettings } from './index';

const VAT = '310123456700003';
const invoice = (changes: Partial<Invoice> = {}, buyerVat?: string) =>
  ({ status: 'pending', taxRate: 15, vendor: { name: 'seller', role: 'vendor', taxId: VAT }, client: { name: 'buyer', role: 'client', taxId: buyerVat }, ...changes }) as Invoice;

test('a business buyer’s invoice is cleared, the others reported, and a lacking record says what', () => {
  assert.deepEqual(zatcaCandidate(invoice({}, '300987654300003')), { flow: 'clearance' });
  assert.deepEqual(zatcaCandidate(invoice()), { flow: 'reporting' });
  assert.deepEqual(zatcaCandidate(invoice({ status: 'draft', taxRate: 0, vendor: { name: ' ', role: 'vendor', taxId: '123' } }, '5')), {
    gaps: ['draft', 'noVat', 'sellerName', 'sellerVatNumber', 'buyerVatNumber'],
  });
});

test('production is not accepted, and the address must be https', () => {
  assert.deepEqual(zatcaSettings({ ZATCA_ENVIRONMENT: 'production', ZATCA_API_BASE_URL: 'http://x' }).missing, ['ZATCA_ENVIRONMENT', 'ZATCA_API_BASE_URL']);
  assert.deepEqual(zatcaSettings({ ZATCA_ENVIRONMENT: 'simulation', ZATCA_API_BASE_URL: 'https://x' }).missing, []);
});

test('even fully set, nothing is sent and only the owner may ask', async () => {
  const app = express();
  registerZatca(app, { env: { DAUOB_OWNER_UID: 'owner', ZATCA_ENVIRONMENT: 'sandbox', ZATCA_API_BASE_URL: 'https://x' }, firebaseApiKey: '', verify: async (token) => token });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const as = (uid?: string, method = 'GET') => ({ method, headers: uid ? { Authorization: `Bearer ${uid}` } : undefined });
  try {
    assert.equal((await fetch(base + ZATCA_PATHS.status, as())).status, 401);
    assert.deepEqual(await (await fetch(base + ZATCA_PATHS.status, as('owner'))).json(), { available: false, environment: 'sandbox', missing: [] });
    assert.equal((await fetch(base + ZATCA_PATHS.submissions, as('owner', 'POST'))).status, 503);
  } finally {
    server.close();
  }
});
