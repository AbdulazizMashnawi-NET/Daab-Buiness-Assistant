import assert from 'node:assert/strict';
import test from 'node:test';
import { formatMoney, formatMoneyExact, plainMoneyText } from './format';

const labels = { USD: 'USD' };
// Isolate, riyal symbol, no-break space (so the pair never wraps apart), number.
const sar = `${String.fromCharCode(0x2066, 0x20c1, 0xa0)}4,200${String.fromCharCode(0x2069)}`;

test('SAR amounts use the riyal symbol, left of the number, in both languages', () => {
  assert.equal(formatMoney(4200, 'SAR', 'ar', labels), sar);
  assert.equal(formatMoney(4200, 'SAR', 'en', labels), sar);
  assert.equal(formatMoney(4200, 'USD', 'ar', labels), '4,200 USD');
  assert.equal(formatMoney(4200, 'USD', 'en', labels), 'USD 4,200');
});

test('plainMoneyText keeps the punctuation that follows an amount', () => {
  assert.equal(plainMoneyText(`بقيمة ${sar}.`), 'بقيمة 4,200 ر.س.');
  // Callers may strip the isolates first.
  assert.equal(plainMoneyText('بقيمة ⃁ 4,200.'), 'بقيمة 4,200 ر.س.');
  assert.equal(plainMoneyText('Total ⃁ 4,200, due today.'), 'Total SAR 4,200, due today.');
  assert.equal(plainMoneyText(formatMoneyExact(4200, 'SAR', 'en', labels)), 'SAR 4,200.00');
});
