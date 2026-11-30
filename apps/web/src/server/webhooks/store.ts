// What the server remembers between messages, in one JSON file on its own disk: the owner's settings,
// each conversation's negotiation and the brief. It holds no copy of the owner's records.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { Negotiation } from '../../services/dauobExternal';
import type { ExternalEvent, ExternalProfile } from '../../services/dauobInbox';

export interface Thread {
  negotiation: Negotiation | null;
  /** Automatic replies sent on `day`. */
  day: string;
  replies: number;
  /** The client's latest message, to answer in its thread. */
  lastMessageId?: string;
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

export function fileStore(file: string): InboxStore {
  let initial = emptyState();
  try {
    initial = { ...initial, ...JSON.parse(readFileSync(file, 'utf8')) };
  } catch (err) {
    // A missing file is a first run; a broken one must not be silently overwritten.
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
  }
  const memory = memoryStore(initial);
  return {
    read: memory.read,
    write(next) {
      memory.write(next);
      writeFileSync(`${file}.tmp`, JSON.stringify(next), { mode: 0o600 });
      renameSync(`${file}.tmp`, file);
    },
  };
}
