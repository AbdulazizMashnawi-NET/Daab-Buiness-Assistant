import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { MAIL_LIMITS, registerAuthEmails, serviceAccount } from './index';

test('the service account comes from a variable first, and a broken one is never quoted', () => {
  assert.equal(serviceAccount({}), undefined);
  assert.deepEqual(serviceAccount({ FIREBASE_SERVICE_ACCOUNT_JSON: ' {"project_id":"p"} ', FIREBASE_SERVICE_ACCOUNT_FILE: '/missing' }), { project_id: 'p' });
  assert.throws(() => serviceAccount({ FIREBASE_SERVICE_ACCOUNT_JSON: 'SECRET-KEY{' }), (err: Error) => !err.message.includes('SECRET'));
  // A key pasted into a host's variable with its line breaks escaped twice.
  const pasted = JSON.stringify({ project_id: 'p', private_key: 'BEGIN\\nabc\\nEND' });
  assert.equal(serviceAccount({ FIREBASE_SERVICE_ACCOUNT_JSON: pasted })?.private_key, 'BEGIN\nabc\nEND');
});

async function server(configured = true) {
  const app = express();
  app.use(express.json());
  const sent: { to: string; subject: string; text: string; html: string }[] = [];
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
            who: async (t: string) => (t === 'good' ? { email: 'me@x.co', verified: false } : null),
          },
          send: async (to: string, m: { subject: string; text: string; html: string }) => void sent.push({ to, ...m }),
        }
      : {}),
  });
  const listener = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => listener.once('listening', resolve));
  const base = `http://127.0.0.1:${(listener.address() as { port: number }).port}`;
  const post = (route: string, body: object, token?: string) =>
    fetch(`${base}/api/auth/${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  return { post, sent, close: () => listener.close() };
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
