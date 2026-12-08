import { test } from 'node:test';
import assert from 'node:assert/strict';
import { meetsPasswordPolicy, missingPasswordRules } from './passwordPolicy';

test('a password that meets every rule has nothing missing', () => {
  assert.deepEqual(missingPasswordRules('Daab2026!'), []);
  assert.equal(meetsPasswordPolicy('Aa1~aaaa'), true);
  assert.equal(meetsPasswordPolicy('Aa1`aaaa'), true);
});

test('an empty password misses every rule, in display order', () => {
  assert.deepEqual(missingPasswordRules(''), ['length', 'upper', 'lower', 'number', 'symbol']);
});

test('length must be 8 to 20 characters', () => {
  assert.deepEqual(missingPasswordRules('Aa1!aaa'), ['length']);
  assert.deepEqual(missingPasswordRules('Aa1!aaaa'), []);
  assert.deepEqual(missingPasswordRules('Aa1!' + 'a'.repeat(16)), []);
  assert.deepEqual(missingPasswordRules('Aa1!' + 'a'.repeat(17)), ['length']);
});

test('each kind of character is checked on its own', () => {
  assert.deepEqual(missingPasswordRules('aa1!aaaa'), ['upper']);
  assert.deepEqual(missingPasswordRules('AA1!AAAA'), ['lower']);
  assert.deepEqual(missingPasswordRules('Aab!aaaa'), ['number']);
  assert.deepEqual(missingPasswordRules('Aa1aaaaa'), ['symbol']);
});

test('Arabic letters and digits count as no case and no number', () => {
  assert.deepEqual(missingPasswordRules('كلمةسرية١٢٣!'), ['upper', 'lower', 'number']);
});

test('only the symbols Firebase accepts count as special', () => {
  for (const char of ['-', '+', '=', ' ', '؟']) assert.deepEqual(missingPasswordRules(`Aa1aaaa${char}`), ['symbol'], char);
});
