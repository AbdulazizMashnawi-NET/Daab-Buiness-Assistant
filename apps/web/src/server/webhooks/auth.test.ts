import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultReferer, firebaseVerifier } from './auth';

test('the token check presents the app’s address, since the Firebase key is restricted to Daab’s websites', async () => {
  const seen: { url: string; referer?: string }[] = [];
  const fake = (async (url: string, init: RequestInit) => {
    seen.push({ url, referer: (init.headers as Record<string, string>).Referer });
    return new Response(JSON.stringify({ users: [{ localId: 'u1', emailVerified: true }] }), { status: 200 });
  }) as unknown as typeof fetch;
  assert.equal(await firebaseVerifier('KEY', fake)('tok'), 'u1');
  assert.equal(seen[0].referer, defaultReferer());
  assert.match(seen[0].url, /accounts:lookup\?key=KEY$/);
});

test('a refused or unknown token gives no account', async () => {
  const refuse = (async () => new Response('{}', { status: 403 })) as unknown as typeof fetch;
  assert.equal(await firebaseVerifier('KEY', refuse)('tok'), null);
});

test('an account with an unproven address is not let in', async () => {
  const unverified = (async () => new Response(JSON.stringify({ users: [{ localId: 'u1', emailVerified: false }] }), { status: 200 })) as unknown as typeof fetch;
  assert.equal(await firebaseVerifier('KEY', unverified)('tok'), null);
});
