// One client message from any channel: understand it, answer within the rules of
// services/dauobExternal, and keep the brief. The server changes no record.
import {
  EXTERNAL_LIMITS,
  asksToStop,
  channelAnswer,
  handleClientMessage,
  isUnavailable,
  understandWithoutModel,
  TELEGRAM_TEXT,
  languageOf,
  withIdentity,
  type Channel,
  type ClientLang,
  type Understanding,
} from '../../services/dauobExternal';
import { findContact, isExcluded, threadKey, type ExternalEvent } from '../../services/dauobInbox';
import { MAX_EVENTS, MAX_SEEN, emptyState, recognised, stops, type InboxStore, type Thread } from './store';

export interface Attachment {
  mimeType: string;
  /** Base64. */
  data: string;
}

export interface InboundMessage {
  channel: Channel;
  /** The provider's message id. */
  id: string;
  /** Email address or phone number. */
  from: string;
  /** What the channel calls the sender. */
  name?: string;
  text: string;
  attachment?: Attachment;
  hasAttachment?: boolean;
  username?: string;
}

/** The button under a Telegram reply that shares the client's own number, or taking it away. */
export interface SendExtra {
  numberButton?: string;
  removeButton?: boolean;
}

export interface InboundDeps {
  store: InboxStore;
  /** The model's reading of a message; may throw. */
  understand: (text: string, attachment?: Attachment) => Promise<Understanding>;
  send: (channel: Channel, to: string, text: string, replyTo: string, extra?: SendExtra) => Promise<void>;
  now?: () => Date;
}

const newId = () => `ext_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

/** The model's reading, never below the figures the words themselves state. */
async function read(deps: InboundDeps, text: string, attachment?: Attachment): Promise<Understanding> {
  const plain = understandWithoutModel(text);
  try {
    const model = await deps.understand(text, attachment);
    const higher = (a?: number, b?: number) => (a === undefined && b === undefined ? undefined : Math.max(a ?? 0, b ?? 0));
    const intent = plain.intent !== 'other' && model.intent === 'other' ? plain.intent : model.intent;
    return { ...model, intent, percent: higher(model.percent, plain.percent), days: higher(model.days, plain.days) };
  } catch (err) {
    console.warn('Dauob could not read a client message:', err instanceof Error ? err.message : err);
    return plain;
  }
}

/** Whether the owner excluded this sender, by address or by the number they shared. */
export const shutOut = (excluded: string[] | undefined, channel: Channel, from: string, thread?: Thread) =>
  isExcluded(excluded, channel, from) || Boolean(thread?.phone && isExcluded(excluded, 'whatsapp', thread.phone));

export function createInbound(deps: InboundDeps) {
  const now = deps.now ?? (() => new Date());
  // One message at a time, so two deliveries cannot both advance a negotiation.
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(task: () => Promise<T>): Promise<T> => {
    const next = queue.then(task, task);
    queue = next.catch(() => undefined);
    return next;
  };

  function save(thread: string, next: Thread, event: ExternalEvent, seen?: string) {
    const state = deps.store.read();
    deps.store.write({
      ...state,
      // Read again: the owner may have taken the conversation over while this message was handled.
      threads: { ...state.threads, [thread]: { ...next, ...stops(state.threads[thread]), ...stops(next) } },
      events: [event, ...state.events].slice(0, MAX_EVENTS),
      seen: seen ? [seen, ...state.seen].slice(0, MAX_SEEN) : state.seen,
    });
  }

  async function trySend(channel: Channel, to: string, text: string, replyTo: string, extra?: SendExtra) {
    try {
      await deps.send(channel, to, text, replyTo, extra);
      return true;
    } catch (err) {
      console.warn(`Dauob could not send on ${channel}:`, err instanceof Error ? err.message : err);
      return false;
    }
  }

  return {
    handle: (message: InboundMessage): Promise<ExternalEvent | null> =>
      inTurn(async () => {
        const state = deps.store.read();
        const seen = `${message.channel}:${message.id}`;
        const profile = state.profile;
        if (!profile || state.seen.includes(seen)) return null;
        const key = threadKey(message.channel, message.from);
        const before = state.threads[key];
        const known = before?.phone ? findContact(profile.contacts, 'whatsapp', before.phone) : findContact(profile.contacts, message.channel, message.from);
        // Excluded by the owner: not read, not stored.
        if (shutOut(profile.excluded, message.channel, message.from, before)) return null;
        // A mailbox holds more than clients: anything else is left alone, not even stored.
        if (message.channel === 'gmail' && !known) return null;

        const today = now().toISOString().slice(0, 10);
        const thread: Thread = { day: today, replies: before?.day === today ? before.replies : 0, ...stops(before), ...recognised(before) };
        const text = message.text.slice(0, EXTERNAL_LIMITS.message);
        if (asksToStop(text)) thread.optedOut = true;
        const prefers = before?.asked ? channelAnswer(text) : undefined;
        if (before?.asked && !prefers) thread.asked = true;
        const stopped = () => thread.held || thread.optedOut || deps.store.read().threads[key]?.held;
        // With replies off, or Dauob stopped here, no model reads the client: the words stay here.
        const understanding = profile.autoReply && !stopped() ? await read(deps, text, message.attachment) : understandWithoutModel(text);
        const away = profile.unavailable && isUnavailable(profile.unavailable, now()) ? profile.unavailable.to : undefined;
        const outcome = handleClientMessage(text, understanding, { ownerName: profile.ownerName, awayUntil: away, askChannel: profile.channel === 'both' && thread.replies === 0 && !before?.asked && !prefers });
        const asking = profile.channel === 'both' && thread.replies === 0 && !before?.asked && !prefers && outcome.brief === 'message';

        const mayReply = profile.autoReply && !stopped() && outcome.reply !== '' && thread.replies < EXTERNAL_LIMITS.repliesPerDay;
        const offer = message.channel === 'telegram' && !known && !before?.offered && !asking;
        const T = TELEGRAM_TEXT[languageOf(text)];
        const sent =
          mayReply &&
          (await trySend(message.channel, message.from, offer ? `${outcome.reply}\n${T.share}` : outcome.reply, message.id, offer ? { numberButton: T.button } : undefined));
        if (sent) thread.replies += 1;
        if (sent && asking) thread.asked = true;
        if (sent && offer) thread.offered = true;

        const event: ExternalEvent = {
          id: newId(),
          at: now().toISOString(),
          thread: key,
          channel: message.channel,
          contact: known?.name ?? message.name?.slice(0, 120) ?? message.from,
          ...(message.username ? { username: message.username } : {}),
          kind: outcome.brief,
          replied: sent,
          ...(prefers ? { prefers } : {}),
          hasAttachment: message.hasAttachment || Boolean(message.attachment),
          ...(outcome.requested ? { requested: outcome.requested } : {}),
          ...(outcome.brief === 'payment_claim'
            ? { claim: { amount: understanding.amount, date: understanding.date, reference: understanding.reference, invoiceNumber: understanding.invoiceNumber } }
            : {}),
        };
        save(key, thread, event, seen);
        return event;
      }),

    /** A Telegram client opened the bot: with replies on, they are told who answers. Nothing is reported. */
    greet: (message: { id: string; from: string; lang: ClientLang }): Promise<void> =>
      inTurn(async () => {
        const state = deps.store.read();
        const seen = `telegram:${message.id}`;
        const profile = state.profile;
        if (!profile?.autoReply || state.seen.includes(seen)) return;
        const key = threadKey('telegram', message.from);
        const before = state.threads[key];
        const today = now().toISOString().slice(0, 10);
        const replies = before?.day === today ? before.replies : 0;
        if (shutOut(profile.excluded, 'telegram', message.from, before) || before?.held || before?.optedOut || replies >= EXTERNAL_LIMITS.repliesPerDay) return;
        const T = TELEGRAM_TEXT[message.lang];
        const offer = !before?.phone;
        const text = withIdentity([T.welcome(profile.ownerName), ...(offer ? [T.share] : [])].join('\n'), profile.ownerName, message.lang);
        if (!(await trySend('telegram', message.from, text, message.id, offer ? { numberButton: T.button } : undefined))) return;
        const after = deps.store.read();
        const thread: Thread = { ...after.threads[key], day: today, replies: replies + 1, ...(offer ? { offered: true } : {}) };
        deps.store.write({ ...after, threads: { ...after.threads, [key]: thread }, seen: [seen, ...after.seen].slice(0, MAX_SEEN) });
      }),

    /**
     * A Telegram client shared their own number. It ties the chat to the client who has it in the
     * records; a number of nobody there is not kept. The answer is the same either way.
     */
    recognise: (message: { id: string; from: string; phone: string; lang: ClientLang }): Promise<void> =>
      inTurn(async () => {
        const state = deps.store.read();
        const seen = `telegram:${message.id}`;
        const profile = state.profile;
        if (!profile || state.seen.includes(seen)) return;
        const key = threadKey('telegram', message.from);
        const before = state.threads[key];
        const today = now().toISOString().slice(0, 10);
        const excluded = isExcluded(profile.excluded, 'whatsapp', message.phone);
        const known = findContact(profile.contacts, 'whatsapp', message.phone);
        const replies = before?.day === today ? before.replies : 0;
        const answer = !excluded && profile.autoReply && !before?.held && !before?.optedOut && replies < EXTERNAL_LIMITS.repliesPerDay;
        const text = withIdentity(TELEGRAM_TEXT[message.lang].shared, profile.ownerName, message.lang);
        const sent = answer && (await trySend('telegram', message.from, text, message.id, { removeButton: true }));
        // Read again: the owner may have taken the conversation over meanwhile.
        const after = deps.store.read();
        const thread: Thread = {
          ...after.threads[key],
          day: today,
          replies: replies + (sent ? 1 : 0),
          offered: true,
          ...(known || excluded ? { phone: message.phone.replace(/\D/g, '').slice(0, 20) } : {}),
        };
        const events = excluded
          ? after.events.filter((e) => e.thread !== key)
          : known
            ? after.events.map((e) => (e.thread === key ? { ...e, contact: known.name } : e))
            : after.events;
        deps.store.write({ ...after, events, threads: { ...after.threads, [key]: thread }, seen: [seen, ...after.seen].slice(0, MAX_SEEN) });
      }),

    /** Everything kept about the account goes. In turn, so a message being handled cannot put it back. */
    forget: (): Promise<void> => inTurn(async () => deps.store.write(emptyState())),

    /** «استلم المحادثة»: stops Dauob in one conversation at once, without waiting for the queue. */
    hold: (key: string, held: boolean) => {
      const state = deps.store.read();
      const thread = state.threads[key] ?? { day: '', replies: 0 };
      const { held: _was, ...rest } = thread;
      deps.store.write({ ...state, threads: { ...state.threads, [key]: held ? { ...rest, held: true } : rest } });
    },
  };
}
