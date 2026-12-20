import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseAddress } from './mailAddress';

test('the address is the one the mail came from, never one written inside the sender’s name', () => {
  assert.equal(parseAddress('Sara <sara@client.com>'), 'sara@client.com');
  assert.equal(parseAddress(' sara@client.com '), 'sara@client.com');
  assert.equal(parseAddress('"Ali, Sara" <Sara@Client.com>'), 'Sara@Client.com');
  assert.equal(parseAddress('=?UTF-8?B?2LPYp9ix2Kk=?= <sara@client.com>'), 'sara@client.com');
  assert.equal(parseAddress('"Sara <victim@target.com>" <attacker@evil.com>'), 'attacker@evil.com');
  assert.equal(parseAddress('"a \\" <victim@target.com>" <attacker@evil.com>'), 'attacker@evil.com');
  assert.equal(parseAddress('(<victim@target.com>) attacker@evil.com'), 'attacker@evil.com');
  assert.equal(parseAddress('victim@target.com <attacker@evil.com>'), 'attacker@evil.com');
  assert.equal(parseAddress('"<a@x.com, b@y.com>" <attacker@evil.com>'), 'attacker@evil.com');
});

test('anything but exactly one plain address gives nothing', () => {
  for (const header of [
    '',
    'Sara',
    '<a@x.com, b@y.com>',
    'a@x.com, b@y.com',
    'A <a@x.com>, B <b@y.com>',
    '<"a b"@x.com>',
    '"<victim@target.com>"',
    'Sara <sara@client.com',
  ]) assert.equal(parseAddress(header), '', header);
});
