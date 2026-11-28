import assert from 'node:assert/strict';
import { test } from 'node:test';
import { qrPath, zatcaPayload } from './zatcaQr';

function decode(payload: string): [number, string][] {
  const bytes = Uint8Array.from(atob(payload), (c) => c.charCodeAt(0));
  const out: [number, string][] = [];
  for (let i = 0; i < bytes.length; i += 2 + bytes[i + 1]) {
    out.push([bytes[i], new TextDecoder().decode(bytes.subarray(i + 2, i + 2 + bytes[i + 1]))]);
  }
  return out;
}

const fields = {
  sellerName: 'استوديو عبدالعزيز للتصميم',
  vatNumber: '310123456700003',
  timestamp: '2026-11-01T00:00:00Z',
  total: 4200,
  vatAmount: 547.83,
};

test('ZATCA payload carries the five fields, with lengths counted in UTF-8 bytes', () => {
  assert.deepEqual(decode(zatcaPayload(fields)), [
    [1, fields.sellerName],
    [2, fields.vatNumber],
    [3, fields.timestamp],
    [4, '4200.00'],
    [5, '547.83'],
  ]);
});

test('an over-long seller name is cut to whole characters', () => {
  const [[, name]] = decode(zatcaPayload({ ...fields, sellerName: 'ش'.repeat(200) }));
  assert.equal(name, 'ش'.repeat(127));
});

test('the QR path stays inside its square grid', () => {
  const { size, d } = qrPath(zatcaPayload(fields));
  assert.ok(size >= 21 && (size - 21) % 4 === 0);
  assert.match(d, /^M0 0h7v1h-7z/);
});
