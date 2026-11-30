import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verificationEmail } from './verificationEmail';

const link = 'https://example.firebaseapp.com/__/auth/action?mode=verifyEmail&oobCode=abc';

test('the message carries the link in both forms and escapes the name', () => {
  const mail = verificationEmail({ name: '<img src=x>', link, lang: 'ar' });
  assert.match(mail.html, /dir="rtl"/);
  assert.ok(mail.html.includes('href="https://example.firebaseapp.com/__/auth/action?mode=verifyEmail&#38;oobCode=abc"'));
  assert.ok(mail.text.includes(link));
  assert.ok(!mail.html.includes('<img src=x>'));
  assert.doesNotMatch(mail.subject + mail.text, /!/);
});

test('only an https link is sent', () => {
  assert.throws(() => verificationEmail({ link: 'javascript:alert(1)', lang: 'en' }));
});

test('the reset message has its own words, and plain http is accepted only for this machine', () => {
  const mail = verificationEmail({ link: 'http://localhost:3000/?mode=resetPassword&oobCode=a', lang: 'ar', kind: 'reset' });
  assert.equal(mail.subject, 'أعد تعيين كلمة المرور في دأب');
  assert.ok(!mail.text.includes('!'));
  assert.throws(() => verificationEmail({ link: 'http://daab.example/x', lang: 'ar', kind: 'reset' }));
});
