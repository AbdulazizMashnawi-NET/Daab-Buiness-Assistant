import assert from 'node:assert/strict';
import { test } from 'node:test';
import { asksToStop } from './dauobExternal';

test('a request to stop is found however it is spaced', () => {
  for (const text of ['stop', '  Stop . ', 'ok\n\n\n  unsubscribe  \n\nbye', 'لا  تراسلني', 'ما   أبغى   تراسلني']) assert.ok(asksToStop(text), text);
  for (const text of ['stop by tomorrow', 'لا تراسلني   قبل العصر']) assert.ok(!asksToStop(text), text);
});

test('a mail full of blank space is read at once', () => {
  const started = Date.now();
  for (const gap of ['\n', ' ', ' \n']) asksToStop(`ما أبغى${gap.repeat(100_000)}x\nstop${gap.repeat(100_000)}x`);
  assert.ok(Date.now() - started < 2000);
});
