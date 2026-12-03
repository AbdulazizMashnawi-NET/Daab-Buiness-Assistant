import { test } from 'node:test';
import assert from 'node:assert/strict';
import { identityLine } from '../../services/dauobExternal';
import { createInbound } from './inbound';
import { emptyState, memoryStore, withoutWords } from './store';

const profile = {
  ownerName: 'عبدالعزيز',
  autoReply: true,
  contacts: [{ name: 'مؤسسة النخبة', phone: '0551234567', email: 'pay@nokhba.sa' }],
};

function setup(overrides: Partial<typeof profile> = {}) {
  const store = memoryStore({ ...emptyState(), profile: { ...profile, ...overrides } });
  const sent: string[] = [];
  const inbound = createInbound({
    store,
    understand: async () => {
      throw new Error('no model');
    },
    send: async (_channel, _to, text) => void sent.push(text),
  });
  let n = 0;
  const hear = (text: string, channel: 'whatsapp' | 'gmail' = 'whatsapp', from = '966551234567') =>
    inbound.handle({ channel, id: `m${(n += 1)}`, from, text });
  return { store, sent, inbound, hear };
}

test('a client is answered in Dauob’s name and the owner gets the brief', async () => {
  const { sent, hear } = setup();
  const event = await hear('حولنا المبلغ، مرفق الإيصال');
  assert.equal(event?.kind, 'payment_claim');
  assert.equal(event?.contact, 'مؤسسة النخبة');
  assert.ok(sent[0].startsWith(identityLine('عبدالعزيز', 'ar')));
});

test('a request about money is passed on with nothing offered, and no words are kept', async () => {
  const { sent, hear, store } = setup();
  const event = (await hear('نبي خصم 8% على الفاتورة يا طويل العمر'))!;
  assert.equal(event.kind, 'discount_request');
  assert.equal(event.requested, 8);
  assert.equal(event.replied, true);
  assert.doesNotMatch(sent[0], /\d|%/);
  const kept = JSON.stringify(store.read());
  assert.ok(!kept.includes('طويل العمر'));
  assert.ok(!kept.includes(sent[0].split('\n')[1]));
});

test('what an earlier version stored loses the words and the negotiation', () => {
  const old = {
    ...emptyState(),
    profile: { ...profile, limits: { maxDiscount: 10 } },
    threads: { 'whatsapp:1': { day: '2026-12-01', replies: 2, lastMessageId: 'm', negotiation: { kind: 'discount', requested: 8, offer: 5, status: 'active' } } },
    events: [
      { id: 'e', at: '2026-12-01T10:00:00Z', thread: 'whatsapp:1', channel: 'whatsapp', contact: 'مؤسسة النخبة', kind: 'negotiation_request', said: 'كلام العميل', reply: 'رد دؤوب', negotiation: { kind: 'discount', requested: 8, offer: 0, status: 'awaiting_approval' } },
    ],
  };
  const clean = withoutWords(old as never);
  assert.doesNotMatch(JSON.stringify(clean), /كلام العميل|رد دؤوب|negotiation|maxDiscount/);
  assert.equal(clean.events[0].kind, 'discount_request');
  assert.equal(clean.events[0].replied, true);
  assert.equal(clean.events[0].requested, 8);
  assert.equal(clean.threads['whatsapp:1'].replies, 2);
});

test('with replies off nothing is sent; strangers’ mail is not kept; replies are capped', async () => {
  const off = setup({ autoReply: false });
  assert.equal((await off.hear('السلام عليكم'))?.replied, false);
  assert.equal(off.sent.length, 0);

  const on = setup();
  assert.equal(await on.hear('newsletter', 'gmail', 'news@shop.com'), null);
  assert.equal(on.store.read().events.length, 0);
  for (let i = 0; i < 8; i += 1) await on.hear('السلام عليكم');
  assert.equal(on.sent.length, 6);
});

test('the same delivery is handled once', async () => {
  const { inbound, sent } = setup();
  const message = { channel: 'whatsapp' as const, id: 'same', from: '966551234567', text: 'مرحبا' };
  await inbound.handle(message);
  assert.equal(await inbound.handle(message), null);
  assert.equal(sent.length, 1);
});

test('with replies off no client message reaches the model', async () => {
  let reads = 0;
  const inbound = createInbound({
    store: memoryStore({ ...emptyState(), profile: { ...profile, autoReply: false } }),
    understand: async () => {
      reads += 1;
      return { intent: 'other' };
    },
    send: async () => {
      throw new Error('nothing may be sent');
    },
  });
  const event = await inbound.handle({ channel: 'whatsapp', id: 'off', from: '966551234567', text: 'حولنا المبلغ' });
  assert.equal(event?.kind, 'payment_claim');
  assert.equal(reads, 0);
});
