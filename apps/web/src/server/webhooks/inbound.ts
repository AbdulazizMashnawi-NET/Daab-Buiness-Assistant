// One client message from any channel: understand it, answer within the rules of
// services/dauobExternal, and keep the brief. The server changes no record.
import {
  EXTERNAL_LIMITS,
  handleClientMessage,
  understandWithoutModel,
  type Channel,
  type Understanding,
} from '../../services/dauobExternal';
import { findContact, type ExternalEvent } from '../../services/dauobInbox';
import { MAX_EVENTS, MAX_SEEN, type InboxStore, type Thread } from './store';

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
}

export interface InboundDeps {
  store: InboxStore;
  /** The model's reading of a message; may throw. */
  understand: (text: string, attachment?: Attachment) => Promise<Understanding>;
  send: (channel: Channel, to: string, text: string, replyTo: string) => Promise<void>;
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
      threads: { ...state.threads, [thread]: next },
      events: [event, ...state.events].slice(0, MAX_EVENTS),
      seen: seen ? [seen, ...state.seen].slice(0, MAX_SEEN) : state.seen,
    });
  }

  async function trySend(channel: Channel, to: string, text: string, replyTo: string) {
    try {
      await deps.send(channel, to, text, replyTo);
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
        const known = findContact(profile.contacts, message.channel, message.from);
        // A mailbox holds more than clients: anything else is left alone, not even stored.
        if (message.channel === 'gmail' && !known) return null;

        const threadKey = `${message.channel}:${message.from.toLowerCase()}`;
        const today = now().toISOString().slice(0, 10);
        const before = state.threads[threadKey];
        const thread: Thread = { day: today, replies: before?.day === today ? before.replies : 0 };
        const text = message.text.slice(0, EXTERNAL_LIMITS.message);
        // With replies off the owner has not agreed to a model reading his clients: the words stay here.
        const understanding = profile.autoReply ? await read(deps, text, message.attachment) : understandWithoutModel(text);
        const outcome = handleClientMessage(text, understanding, { ownerName: profile.ownerName });

        const mayReply = profile.autoReply && thread.replies < EXTERNAL_LIMITS.repliesPerDay;
        const sent = mayReply && (await trySend(message.channel, message.from, outcome.reply, message.id));
        if (sent) thread.replies += 1;

        const event: ExternalEvent = {
          id: newId(),
          at: now().toISOString(),
          thread: threadKey,
          channel: message.channel,
          contact: known?.name ?? message.name?.slice(0, 120) ?? message.from,
          kind: outcome.brief,
          replied: sent,
          hasAttachment: message.hasAttachment || Boolean(message.attachment),
          ...(outcome.requested ? { requested: outcome.requested } : {}),
          ...(outcome.brief === 'payment_claim'
            ? { claim: { amount: understanding.amount, date: understanding.date, reference: understanding.reference, invoiceNumber: understanding.invoiceNumber } }
            : {}),
        };
        save(threadKey, thread, event, seen);
        return event;
      }),
  };
}
