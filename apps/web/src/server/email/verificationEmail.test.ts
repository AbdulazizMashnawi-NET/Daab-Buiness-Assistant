import { greetingName } from './verificationEmail';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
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

test('every heading, button and tagline has its picture, with the words as alt text', () => {
  for (const lang of ['ar', 'en'] as const) {
    for (const [kind, theme] of (['verify', 'signIn', 'reset'] as const).flatMap((k) => [[k, 'light'], [k, 'dark']] as const)) {
      const mail = verificationEmail({ link: 'https://daab.example/x', lang, kind, theme, art: true });
      assert.equal(mail.html.includes('#1C1C1C'), theme === 'dark');
      assert.ok(!mail.html.includes('${'));
      assert.equal(mail.images.length, 3);
      for (const { cid, file } of mail.images) {
        assert.ok(mail.html.includes(`src="cid:${cid}"`));
        assert.ok(existsSync(new URL(`./art/${file}`, import.meta.url)), file);
      }
    }
  }
});

test('a name that reads like a link is not put in the email', () => {
  for (const name of ['سارة', 'Abdulaziz Al-Harbi', 'M. J. Smith']) assert.equal(greetingName(name), name);
  for (const name of ['claim at evil.com', 'https://x', 'www.x', 'a@b.co', 'زوروا موقع.شبكة']) assert.equal(greetingName(name), '', name);
});
