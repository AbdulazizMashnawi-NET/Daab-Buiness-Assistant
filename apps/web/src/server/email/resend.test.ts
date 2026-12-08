import assert from 'node:assert/strict';
import test from 'node:test';
import { RESEND_URL, resendFrom, resendSender } from './resend';
import { verificationEmail } from './verificationEmail';

const message = verificationEmail({ link: 'https://daab.example/?mode=verifyEmail&oobCode=abc', lang: 'ar', kind: 'verify', logoSrc: 'cid:daab-logo', art: true });

test('a bare address gets the brand name; a named one is kept', () => {
  assert.equal(resendFrom('no-reply@daab.example'), 'دأب <no-reply@daab.example>');
  assert.equal(resendFrom('Daab <no-reply@daab.example>'), 'Daab <no-reply@daab.example>');
});

test('the branded email goes to Resend with its logo and drawn text inline', async () => {
  const asked: { url: string; init: RequestInit }[] = [];
  const fetchFn = (async (url: string, init: RequestInit) => (asked.push({ url, init }), Response.json({ id: 'r1' }))) as unknown as typeof fetch;
  await resendSender('re_test', 'no-reply@daab.example', fetchFn)('owner@example.com', message);

  assert.equal(asked.length, 1);
  assert.equal(asked[0].url, RESEND_URL);
  assert.equal((asked[0].init.headers as Record<string, string>).Authorization, 'Bearer re_test');
  const body = JSON.parse(String(asked[0].init.body));
  assert.deepEqual(body.to, ['owner@example.com']);
  assert.equal(body.from, 'دأب <no-reply@daab.example>');
  assert.equal(body.subject, message.subject);
  assert.equal(body.html, message.html);
  const cids = body.attachments.map((a: { content_id: string }) => a.content_id);
  assert.deepEqual(cids, ['daab-logo', ...message.images.map((i) => i.cid)]);
  for (const a of body.attachments) assert.ok(a.content.length > 100, `${a.filename} has its bytes`);
  // Every cid the HTML calls is attached.
  for (const [, cid] of message.html.matchAll(/cid:([\w-]+)/g)) assert.ok(cids.includes(cid), cid);
});

test('a refusal is an error that says why, without the address', async () => {
  const fetchFn = (async () => Response.json({ name: 'validation_error', message: 'The daab.example domain is not verified.' }, { status: 403 })) as unknown as typeof fetch;
  await assert.rejects(resendSender('re_test', 'no-reply@daab.example', fetchFn)('owner@example.com', message), (err: Error) => {
    assert.match(err.message, /403.*not verified/);
    assert.doesNotMatch(err.message, /owner@example\.com/);
    return true;
  });
});
