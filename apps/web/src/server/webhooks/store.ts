// What the server remembers between messages, in one JSON file on its own disk: the owner's settings,
// each conversation's reply count and the brief. It holds no copy of the owner's records and none of
// the words of a conversation.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { BriefKind } from '../../services/dauobExternal';
import type { ExternalEvent, ExternalProfile } from '../../services/dauobInbox';

export interface Thread {
  /** Automatic replies sent on `day`. */
  day: string;
  replies: number;
  /** The owner took the conversation over. */
  held?: boolean;
  /** The client asked not to be messaged. */
  optedOut?: boolean;
  /** Dauob asked which way to reach this client and waits for the answer. */
  asked?: boolean;
  /** The number a Telegram client shared, kept only when it is a client's or an excluded one. */
  phone?: string;
  /** The Telegram client was already asked for it. */
  offered?: boolean;
}

export interface InboxState {
  profile: ExternalProfile | null;
  threads: Record<string, Thread>;
  /** Newest first. */
  events: ExternalEvent[];
  /** Message ids already handled: providers deliver the same message again. */
  seen: string[];
}

export interface InboxStore {
  read(): InboxState;
  write(next: InboxState): void;
}

export const emptyState = (): InboxState => ({ profile: null, threads: {}, events: [], seen: [] });

export const MAX_EVENTS = 200;
export const MAX_SEEN = 1000;

export function memoryStore(initial: InboxState = emptyState()): InboxStore {
  let state = initial;
  return { read: () => state, write: (next) => void (state = next) };
}

const KINDS: BriefKind[] = ['payment_claim', 'discount_request', 'deferral_request', 'opt_out', 'message'];

/** The two stops outlive every other thread field. */
export const stops = (t?: Thread) => ({ ...(t?.held ? { held: true } : {}), ...(t?.optedOut ? { optedOut: true } : {}) });
/** Everything about a thread that lasts beyond the day. */
export const recognised = (t?: Thread) => ({ ...(t?.phone ? { phone: t.phone } : {}), ...(t?.offered ? { offered: true } : {}) });
export const lasting = (t?: Thread) => ({ ...stops(t), ...recognised(t), ...(t?.asked ? { asked: true } : {}) });

/** A state written by an earlier version, without the conversation words and negotiations it held. */
export function withoutWords(state: InboxState): InboxState {
  const events = state.events.map((raw) => {
    const { said, reply, replied, negotiation, decided, kind, profile, ...kept } = raw as ExternalEvent & Record<string, any>;
    const asked = negotiation?.kind === 'discount' || negotiation?.kind === 'deferral' ? (`${negotiation.kind}_request` as BriefKind) : 'message';
    return {
      ...kept,
      kind: KINDS.includes(kind) ? kind : asked,
      replied: replied === true || typeof reply === 'string',
      ...(negotiation?.requested ? { requested: negotiation.requested } : {}),
    } as ExternalEvent;
  });
  const threads = Object.fromEntries(Object.entries(state.threads).map(([key, t]) => [key, { day: t.day, replies: t.replies, ...lasting(t) }]));
  const p = state.profile;
  const profile = p && {
    ownerName: p.ownerName,
    autoReply: p.autoReply,
    contacts: p.contacts,
    ...(p.channel ? { channel: p.channel } : {}),
    ...(p.unavailable ? { unavailable: p.unavailable } : {}),
    ...(p.excluded ? { excluded: p.excluded } : {}),
  };
  return { ...state, profile, threads, events };
}

export function fileStore(file: string): InboxStore {
  let initial = emptyState();
  try {
    initial = { ...initial, ...JSON.parse(readFileSync(file, 'utf8')) };
  } catch (err) {
    // A missing file is a first run; a broken one must not be silently overwritten.
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
  }
  const memory = memoryStore(withoutWords(initial));
  const write = (next: InboxState) => {
    memory.write(next);
    writeFileSync(`${file}.tmp`, JSON.stringify(next), { mode: 0o600 });
    renameSync(`${file}.tmp`, file);
  };
  // What an earlier version kept leaves the disk at once, not at the next message.
  if (JSON.stringify(memory.read()) !== JSON.stringify(initial)) write(memory.read());
  return { read: memory.read, write };
}
