import assert from 'node:assert/strict';
import { test } from 'node:test';
import { plainText } from './gmail';

const mail = (mimeType: string, text: string) => ({ mimeType, body: { data: Buffer.from(text).toString('base64url') } });

test('the quoted history is left out, in either language', () => {
  assert.equal(plainText(mail('text/plain', 'تمام\nفي الأحد كتب سالم:\nقديم')), 'تمام');
  assert.equal(plainText(mail('text/plain', 'ok\nOn Sun Sara wrote:\nold')), 'ok');
  assert.equal(plainText(mail('text/html', '<p>ok</p><blockquote>old</blockquote>')), 'ok');
});

test('a mail made to be slow is read at once', () => {
  const started = Date.now();
  plainText(mail('text/html', '<'.repeat(1_000_000)));
  plainText(mail('text/html', '<b'.repeat(500_000)));
  plainText(mail('text/plain', 'في ' + 'كتب'.repeat(300_000)));
  assert.ok(Date.now() - started < 3000);
});
