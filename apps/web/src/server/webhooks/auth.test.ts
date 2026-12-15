import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_REFERER, firebaseVerifier } from './auth';

test('the token check presents the app’s address, since the Firebase key is restricted to Daab’s websites', async () => {
  const seen: { url: string; referer?: string }[] = [];
  const fake = (async (url: string, init: RequestInit) => {
    seen.push({ url, referer: (init.headers as Record<string, string>).Referer });
    return new Response(JSON.stringify({ users: [{ localId: 'u1' }] }), { status: 200 });
  }) as unknown as typeof fetch;
  assert.equal(await firebaseVerifier('KEY', fake)('tok'), 'u1');
  assert.equal(seen[0].referer, DEFAULT_REFERER);
  assert.match(seen[0].url, /accounts:lookup\?key=KEY$/);
});

test('a refused or unknown token gives no account', async () => {
  const refuse = (async () => new Response('{}', { status: 403 })) as unknown as typeof fetch;
  assert.equal(await firebaseVerifier('KEY', refuse)('tok'), null);
});
