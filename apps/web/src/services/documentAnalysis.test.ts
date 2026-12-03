import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { CloudProcessingResult } from '../types/business';
import { invoiceAmounts, toAnalysis } from './documentAnalysis';
import { DocumentError, extractDocument } from './documentProcessingService';

const read = (value: unknown, confidence = 0.9) => ({ value, confidence });
const FILE = { fileName: 'a.jpg', mimeType: 'image/jpeg', size: 1, dataUrl: '' };
const job = (extra: object) => ({ status: 'completed', classificationConfidence: 0.9, ...extra }) as unknown as CloudProcessingResult;

test('an invoice becomes review fields holding only what the document showed', () => {
  const result = toAnalysis(
    job({ kind: 'invoice', invoiceData: { invoiceNumber: read('F-9'), vendorName: read('الورشة'), clientName: read('سعيد', 0.5), total: read('1,150'), dueDate: read('null'), taxRate: read(15), lineItems: [{ description: read('تركيب'), quantity: read(2), unitPrice: read(500) }] } }),
    FILE,
  );
  const value = (key: string) => result.fields.find((f) => f.key === key)!;
  assert.equal(value('totalValue').value, 1150);
  assert.equal(value('secondParty').isLowConfidence, true);
  assert.equal(value('endDate').isMissing, true);
  assert.equal(value('endDate').value, '');
  assert.deepEqual(result.lineItems, [{ description: 'تركيب', quantity: 2, unitPrice: 500 }]);
});

test('an unknown or empty document is an error, never sample data', () => {
  assert.throws(() => toAnalysis(job({ kind: 'unknown' }), FILE), DocumentError);
  assert.throws(() => toAnalysis(job({ kind: 'contract', contractData: {} }), FILE), DocumentError);
});

test('VAT comes from the document and is not assumed', () => {
  assert.deepEqual(invoiceAmounts(1150, { taxRate: 15 }), { taxRate: 15, subtotal: 1000, taxAmount: 150 });
  assert.deepEqual(invoiceAmounts(1150, { taxAmount: 150 }), { taxRate: 15, subtotal: 1000, taxAmount: 150 });
  assert.deepEqual(invoiceAmounts(800), { taxRate: 0, subtotal: 800, taxAmount: 0 });
});

test('the job is polled until it ends, and a refusal or a lost job is an error', async () => {
  const replies = (...list: [number, object][]) => (async () => { const [status, body] = list.shift()!; return new Response(JSON.stringify(body), { status }); }) as unknown as typeof fetch;
  const run = (fetchFn: typeof fetch) => extractDocument({ data: 'aGk=', mimeType: 'image/jpeg' }, { fileName: 'a.jpg', pollIntervalMs: 1, fetchFn });
  const done = await run(replies([202, { jobId: 'j' }], [200, { status: 'processing' }], [200, { status: 'completed', kind: 'invoice' }]));
  assert.equal(done.kind, 'invoice');
  await assert.rejects(run(replies([401, {}])), { code: 'refused' });
  await assert.rejects(run(replies([202, { jobId: 'j' }], [404, {}])), { code: 'failed' });
});
