import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { firstName, welcomeEmail } from './welcomeEmail';

test('Arabic is right to left and English left to right, each with the button to the app', () => {
  const ar = welcomeEmail({ appUrl: 'https://daab.example/', lang: 'ar' });
  const en = welcomeEmail({ appUrl: 'https://daab.example/', lang: 'en' });
  assert.match(ar.html, /dir="rtl"/);
  assert.doesNotMatch(ar.html, /dir="ltr"[^>]*><\/?table/);
  assert.match(en.html, /<html lang="en" dir="ltr">/);
  for (const mail of [ar, en]) {
    assert.ok(mail.html.includes('href="https://daab.example/"'));
    assert.ok(mail.html.includes('mailto:help@daab.example'));
    assert.ok(mail.text.includes('https://daab.example/'));
    assert.ok(mail.text.includes('help@daab.example'));
  }
  assert.ok(ar.html.includes('افتح دأب'));
  assert.ok(en.html.includes('Open Daab'));
});

test('the copy has no exclamation marks, emoji, Arabic-Indic digits or the phrase «Arabic-first»', () => {
  for (const lang of ['ar', 'en'] as const) {
    const { subject, text } = welcomeEmail({ name: 'Sara', appUrl: 'https://daab.example/', lang });
    const words = subject + text;
    assert.doesNotMatch(words, /[!！]/);
    assert.doesNotMatch(words, /\p{Extended_Pictographic}/u);
    assert.doesNotMatch(words, /[٠-٩]/);
    assert.doesNotMatch(words, /arabic[- ]first|العربية أولًا/i);
    assert.match(text, /1\. .*\n2\. .*\n3\. /);
  }
});

test('the greeting uses the first name only, escaped, with a fallback', () => {
  assert.equal(firstName('  عبدالعزيز   المشنوي '), 'عبدالعزيز');
  assert.equal(firstName(), '');
  const mail = welcomeEmail({ name: '<img src=x> y', appUrl: 'https://daab.example/', lang: 'en' });
  assert.ok(!mail.html.includes('<img src=x>'));
  assert.ok(welcomeEmail({ appUrl: 'https://daab.example/', lang: 'ar' }).text.includes('أهلًا بك،'));
});

test('only an https app address, or this machine', () => {
  assert.throws(() => welcomeEmail({ appUrl: 'javascript:alert(1)', lang: 'en' }));
  assert.throws(() => welcomeEmail({ appUrl: 'http://daab.example', lang: 'en' }));
  assert.doesNotThrow(() => welcomeEmail({ appUrl: 'http://localhost:3000', lang: 'en' }));
});

test('each theme has its pictures, the motion is optional and the scheme is set', () => {
  for (const lang of ['ar', 'en'] as const) {
    for (const theme of ['light', 'dark'] as const) {
      const mail = welcomeEmail({ appUrl: 'https://daab.example/', lang, theme, art: true });
      assert.ok(mail.html.includes(`content="${theme} only"`));
      assert.equal(mail.html.includes('#1C1C1C'), theme === 'dark');
      assert.ok(!mail.html.includes('${'));
      assert.equal(mail.images.length, 3);
      for (const { cid, file } of mail.images) {
        assert.ok(mail.html.includes(`src="cid:${cid}"`));
        assert.ok(existsSync(new URL(`./art/${file}`, import.meta.url)), file);
      }
      // The keyframes live only inside the reduced-motion guard.
      const guard = mail.html.indexOf('prefers-reduced-motion:no-preference');
      assert.ok(guard > 0 && mail.html.indexOf('@keyframes') > guard);
    }
  }
});
