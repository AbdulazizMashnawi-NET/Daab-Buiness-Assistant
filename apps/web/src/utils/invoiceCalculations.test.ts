import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateInvoiceTotals, round2 } from './invoiceCalculations.ts';

test('round2 rounds floating point values cleanly to 2 decimals', () => {
  assert.equal(round2(10.005), 10.01);
  assert.equal(round2(19.994), 19.99);
  assert.equal(round2(0), 0);
});

test('calculateInvoiceTotals computes multiple line items with per-line discount and VAT', () => {
  const res = calculateInvoiceTotals(
    [
      { id: '1', description: 'Consulting', quantity: 2, unitPrice: 1000, discount: 100, taxRate: 15 },
      { id: '2', description: 'License', quantity: 1, unitPrice: 500, discount: 0, taxRate: 15 },
    ],
    0,
    15,
    500
  );

  assert.equal(res.subtotal, 2500);
  assert.equal(res.discountTotal, 100);
  // (1900 * 0.15) + (500 * 0.15) = 285 + 75 = 360
  assert.equal(res.taxTotal, 360);
  assert.equal(res.total, 2760);
  assert.equal(res.remainingBalance, 2260);
  assert.equal(res.isPaidValid, true);
});

test('calculateInvoiceTotals prevents negative totals and validates paid <= total', () => {
  const res = calculateInvoiceTotals(
    [{ id: '1', description: 'Item', quantity: 1, unitPrice: 100, discount: 500, taxRate: 15 }],
    200,
    15,
    500
  );

  assert.equal(res.total, 0);
  assert.equal(res.remainingBalance, 0);
  assert.equal(res.isPaidValid, false);
  assert.ok(res.validationError);
});
