import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { MAIL_LIMITS, registerAuthEmails, serviceAccount, WELCOME_WINDOW } from './index';

test('the service account comes from a variable first, and a broken one is never quoted', () => {
  assert.equal(serviceAccount({}), undefined);
  assert.deepEqual(serviceAccount({ FIREBASE_SERVICE_ACCOUNT_JSON: ' {"project_id":"p"} ', FIREBASE_SERVICE_ACCOUNT_FILE: '/missing' }), { project_id: 'p' });
  assert.throws(() => serviceAccount({ FIREBASE_SERVICE_ACCOUNT_JSON: 'SECRET-KEY{' }), (err: Error) => !err.message.includes('SECRET'));
  // A key pasted into a host's variable with its line breaks escaped twice.
  const pasted = JSON.stringify({ project_id: 'p', private_key: 'BEGIN\\nabc\\nEND' });
  assert.equal(serviceAccount({ FIREBASE_SERVICE_ACCOUNT_JSON: pasted })?.private_key, 'BEGIN\nabc\nEND');
});

async function server(configured = true, created = Date.now(), profileFails = false) {
  const app = express();
  app.use(express.json());
  const sent: { to: string; subject: string; text: string; html: string }[] = [];
  const welcomed = new Set<string>();
  let failNext = false;
  registerAuthEmails(app, {
    env: { APP_URL: 'https://daab.example' },
    ...(configured
      ? {
          links: {
            reset: async (e: string) => {
              if (e === 'nobody@b.co') throw Object.assign(new Error('There is no user record'), { code: 'auth/user-not-found' });
              return 'https://x.firebaseapp.com/__/auth/action?mode=resetPassword&oobCode=r1';
            },
            signIn: async () => 'https://x.firebaseapp.com/__/auth/action?apiKey=k&mode=signIn&oobCode=s1',
            verify: async () => 'https://x.firebaseapp.com/__/auth/action?mode=verifyEmail&oobCode=v1',
            who: async (t: string) => (t === 'good' ? { uid: 'u1', email: 'me@x.co', verified: false } : t === 'two' ? { uid: 'u2', email: 'two@x.co', verified: true } : null),
            profile: async (uid: string) => profileFails ? Promise.reject(new Error('Auth is down')) : ({ name: uid === 'u1' ? 'عبدالعزيز المشنوي' : undefined, createdAt: created }),
          },
          send: async (to: string, m: { subject: string; text: string; html: string }) => {
            if (failNext) throw ((failNext = false), new Error('Resend is down'));
            sent.push({ to, ...m });
          },
          welcomes: {
            // Await first, as Firestore does, so two calls at once really overlap.
            claim: async (uid: string) => (await Promise.resolve(), welcomed.has(uid) ? false : (welcomed.add(uid), true)),
            release: async (uid: string) => void welcomed.delete(uid),
          },
        }
      : {}),
  });
  const listener = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => listener.once('listening', resolve));
  const base = `http://127.0.0.1:${(listener.address() as { port: number }).port}`;
  const post = (route: string, body: object, token?: string) =>
    fetch(`${base}/api/auth/${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  return { post, sent, welcomed, failOnce: () => void (failNext = true), close: () => listener.close() };
}

test('a sign-in link goes to the address asked, brings back to the configured app and is limited', async () => {
  const s = await server();
  for (let i = 0; i < MAIL_LIMITS.perAddress; i += 1) assert.equal((await s.post('sign-in-link', { email: 'a@b.co', continueUrl: 'https://evil.example' })).status, 200);
  assert.equal((await s.post('sign-in-link', { email: 'a@b.co' })).status, 429);
  assert.equal((await s.post('sign-in-link', { email: 'a@b.co, c@d.co' })).status, 400);
  assert.ok(s.sent.every((m) => m.text.includes('https://daab.example/?mode=signIn&oobCode=s1&apiKey=k&lang=ar')));
  assert.equal(s.sent[0].subject, 'رابط الدخول إلى دأب');
  s.close();
});

test('the confirmation goes only to the signed-in account’s own address', async () => {
  const s = await server();
  assert.equal((await s.post('verification-email', { email: 'other@x.co' })).status, 401);
  assert.equal((await s.post('verification-email', { email: 'other@x.co', lang: 'en' }, 'good')).status, 200);
  assert.deepEqual(s.sent.map((m) => [m.to, m.subject]), [['me@x.co', 'Confirm your email for Daab']]);
  s.close();
});

test('without keys the app is told to use Firebase’s email', async () => {
  const s = await server(false);
  assert.equal((await s.post('sign-in-link', { email: 'a@b.co' })).status, 503);
  s.close();
});

test('a password reset opens in the app, says nothing about unknown addresses and is limited', async () => {
  const s = await server();
  assert.equal((await s.post('password-reset', { email: 'nobody@b.co' })).status, 200);
  assert.equal(s.sent.length, 0);
  for (let i = 0; i < MAIL_LIMITS.perAddress; i += 1) assert.equal((await s.post('password-reset', { email: 'a@b.co' })).status, 200);
  assert.equal((await s.post('password-reset', { email: 'a@b.co' })).status, 429);
  assert.ok(s.sent[0].text.includes('https://daab.example/?mode=resetPassword&oobCode=r1&lang=ar'));
  s.close();
});

test('the email takes the theme the app had, and light for anything else', async () => {
  const s = await server();
  await s.post('password-reset', { email: 'a@b.co', theme: 'dark', lang: 'en' });
  await s.post('password-reset', { email: 'c@d.co', theme: '"><x' });
  assert.ok(s.sent[0].html.includes('content="dark only"'));
  assert.ok(s.sent[1].html.includes('content="light only"'));
  s.close();
});

test('the welcome needs a signed-in account and goes to its own address, once', async () => {
  const s = await server();
  assert.equal((await s.post('welcome', { email: 'other@x.co' })).status, 401);
  assert.equal((await s.post('welcome', {}, 'forged')).status, 401);
  // Two calls at once (a double click, React's double effect) still send one email.
  const answers = await Promise.all([s.post('welcome', {}, 'good'), s.post('welcome', {}, 'good')]);
  assert.deepEqual(answers.map((r) => r.status), [200, 200]);
  assert.equal((await s.post('welcome', {}, 'good')).status, 200);
  assert.deepEqual(s.sent.map((m) => m.to), ['me@x.co']);
  assert.ok(s.welcomed.has('u1'));
  s.close();
});

test('the welcome speaks the app’s language, greets by first name and links to the app', async () => {
  const s = await server();
  await s.post('welcome', { lang: 'xx' }, 'good');
  await s.post('welcome', { lang: 'en', theme: 'dark' }, 'two');
  const [ar, en] = s.sent;
  assert.equal(ar.subject, 'أهلًا بك في دأب');
  assert.match(ar.html, /<html lang="ar" dir="rtl">/);
  assert.ok(ar.text.startsWith('أهلًا بك في دأب\n\nأهلًا عبدالعزيز،'));
  assert.ok(!ar.text.includes('المشنوي'));
  assert.equal(en.subject, 'Welcome to Daab');
  assert.match(en.html, /<html lang="en" dir="ltr">/);
  assert.ok(en.html.includes('content="dark only"'));
  assert.ok(en.text.includes('Hello,'));
  for (const m of s.sent) assert.ok(m.html.includes('href="https://daab.example"'));
  s.close();
});

test('a failed send can be tried again, and an old account is never welcomed late', async () => {
  const s = await server();
  s.failOnce();
  assert.equal((await s.post('welcome', {}, 'good')).status, 502);
  assert.ok(!s.welcomed.has('u1'));
  assert.equal((await s.post('welcome', {}, 'good')).status, 200);
  assert.equal(s.sent.length, 1);
  s.close();

  const old = await server(true, Date.now() - WELCOME_WINDOW - 60_000);
  assert.equal((await old.post('welcome', {}, 'good')).status, 200);
  assert.equal(old.sent.length, 0);
  assert.ok(!old.welcomed.has('u1'));
  old.close();
});

test('when the account’s age cannot be read, nothing is sent', async () => {
  const s = await server(true, Date.now(), true);
  assert.equal((await s.post('welcome', {}, 'good')).status, 200);
  assert.equal(s.sent.length, 0);
  assert.ok(!s.welcomed.has('u1'));
  s.close();
});

test('without keys the welcome is not sent', async () => {
  const s = await server(false);
  assert.equal((await s.post('welcome', {}, 'good')).status, 503);
  s.close();
});
