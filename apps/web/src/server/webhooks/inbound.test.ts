import { test } from 'node:test';
import assert from 'node:assert/strict';
import { asksToStop, handleClientMessage, identityLine, isUnavailable } from '../../services/dauobExternal';
import { sanitizeProfile } from './index';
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

test('«استلم المحادثة» stops Dauob in that conversation and survives the next message', async () => {
  const { sent, hear, inbound, store } = setup();
  inbound.hold('whatsapp:966551234567', true);
  assert.equal((await hear('السلام عليكم'))?.replied, false);
  assert.equal((await hear('أين أنتم؟'))?.replied, false);
  assert.equal(sent.length, 0);
  assert.equal(withoutWords(store.read()).threads['whatsapp:966551234567'].held, true);
  inbound.hold('whatsapp:966551234567', false);
  assert.equal((await hear('السلام عليكم'))?.replied, true);
});

test('a client who asks to be left alone is told nothing more, and the owner is told', async () => {
  const { sent, hear, store } = setup();
  assert.equal((await hear('لو سمحتم لا تراسلوني'))?.kind, 'opt_out');
  assert.equal((await hear('السلام عليكم'))?.replied, false);
  assert.equal(sent.length, 0);
  assert.equal(store.read().threads['whatsapp:966551234567'].optedOut, true);
  assert.equal(asksToStop('لا تراسلني قبل العصر'), false);
  assert.equal(asksToStop('ما ترسلون لي الفاتورة؟'), false);
  assert.equal(asksToStop("Don't email me the old file, send the new one"), false);
  assert.equal(asksToStop('Please stop messaging me'), true);
});

test('an excluded sender is neither answered nor stored', async () => {
  const { sent, hear, store } = setup({ excluded: ['055 123 4567'] } as never);
  assert.equal(await hear('السلام عليكم'), null);
  assert.equal(sent.length, 0);
  assert.equal(store.read().events.length, 0);
});

test('outside the owner’s hours the client is told when service is back', async () => {
  const hours = { from: '17:00', to: '08:00', timeZone: 'Asia/Riyadh' };
  assert.equal(isUnavailable(hours, new Date('2026-12-04T20:00:00Z')), true);
  assert.equal(isUnavailable(hours, new Date('2026-12-04T09:00:00Z')), false);
  const reply = handleClientMessage('السلام عليكم', { intent: 'other' }, { ownerName: 'عبدالعزيز', awayUntil: '08:00', askChannel: true }).reply;
  assert.match(reply, /الساعة 08:00/);
  assert.match(reply, /باتصال هاتفي أم برسالة/);
  assert.equal(sanitizeProfile({ ownerName: 'a', unavailable: { from: '17:00', to: '08:00', timeZone: 'Nowhere/x' } })?.unavailable, undefined);
});

test('asked which way to reach them, the client’s choice is kept and their words are not', async () => {
  const { hear, sent, store } = setup({ channel: 'both' } as never);
  await hear('السلام عليكم');
  assert.match(sent[0], /باتصال هاتفي أم برسالة/);
  const answer = await hear('اتصال لو سمحت يا طويل العمر');
  assert.equal(answer?.prefers, 'calls');
  assert.doesNotMatch(sent[1], /باتصال هاتفي/);
  assert.ok(!JSON.stringify(store.read()).includes('طويل العمر'));
});
