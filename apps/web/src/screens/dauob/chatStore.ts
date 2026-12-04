// Dauob's conversations (Figma «06b — دؤوب · محادثات»), kept on this device per owner (guest or uid).
// A signed-in owner's also travel between devices (chatSync.ts).
// Pure apart from readStore / writeStore, so it can be tested with node:test.

export const MAX_SESSIONS = 30;
export const MAX_ENTRIES = 100;
const TITLE_MAX = 40;

export interface ChatItem {
  id: string;
  role: string;
  text?: string;
  event?: string;
}

export interface ChatSession<E extends ChatItem> {
  id: string;
  /** The first thing the owner wrote; empty for a new conversation. */
  title: string;
  updatedAt: string;
  /** The last change of any kind, edits in place too; `updatedAt` only moves the list. */
  changedAt?: string;
  entries: E[];
}

export interface ChatStore<E extends ChatItem> {
  activeId: string;
  sessions: ChatSession<E>[];
  /** Conversations deleted here and when, until the cloud knows. */
  removed?: Record<string, string>;
}

export const chatStoreKey = (owner: string) => `daab-dauob-chats:${owner}`;
/** Sent on this device after its conversations were saved. */
export const CHAT_SAVED_EVENT = 'daab-dauob-chat-saved';

export const changedAt = (session: ChatSession<ChatItem>) => session.changedAt ?? session.updatedAt;
/** Work that is still running and ends with this page. */
export const isTransient = (entry: ChatItem) => entry.event === 'drafting' || entry.event === 'thinking';

const newSession = <E extends ChatItem>(now: Date): ChatSession<E> => ({
  id: `s_${now.getTime().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
  title: '',
  updatedAt: now.toISOString(),
  entries: [],
});

const startStore = <E extends ChatItem>(now: Date): ChatStore<E> => {
  const first = newSession<E>(now);
  return { activeId: first.id, sessions: [first] };
};

export const activeSession = <E extends ChatItem>(store: ChatStore<E>): ChatSession<E> =>
  store.sessions.find((s) => s.id === store.activeId) ?? store.sessions[0];

/** Opens an empty conversation, reusing one that is already empty. */
export function openNewSession<E extends ChatItem>(store: ChatStore<E>, now = new Date()): ChatStore<E> {
  const empty = store.sessions.find((s) => !s.entries.length);
  if (empty) return { ...store, activeId: empty.id };
  const next = newSession<E>(now);
  return { ...store, activeId: next.id, sessions: [next, ...store.sessions].slice(0, MAX_SESSIONS) };
}

export function removeSession<E extends ChatItem>(store: ChatStore<E>, id: string, now = new Date()): ChatStore<E> {
  const sessions = store.sessions.filter((s) => s.id !== id);
  const removed = { ...store.removed, [id]: now.toISOString() };
  if (!sessions.length) return { ...startStore<E>(now), removed };
  return { sessions, removed, activeId: store.activeId === id ? sessions[0].id : store.activeId };
}

/** Changes one conversation's messages; a removed conversation is left alone (a late reply is dropped). */
export function updateEntries<E extends ChatItem>(store: ChatStore<E>, id: string, change: (entries: E[]) => E[], now = new Date()): ChatStore<E> {
  return {
    ...store,
    sessions: store.sessions.map((s) => {
      if (s.id !== id) return s;
      const entries = change(s.entries).slice(-MAX_ENTRIES);
      const moved = entries.length !== s.entries.length || entries.some((e, i) => e.id !== s.entries[i]?.id);
      const edited = moved || entries.some((e, i) => e !== s.entries[i]);
      if (!edited) return s;
      const title = s.title || (entries.find((e) => e.role === 'user')?.text ?? '').slice(0, TITLE_MAX);
      return { ...s, entries, title, updatedAt: moved ? now.toISOString() : s.updatedAt, changedAt: now.toISOString() };
    }),
  };
}

export type SessionGroup = 'today' | 'yesterday' | 'earlier';

/** Newest first, under «today», «yesterday» and «earlier». */
export function groupSessions<E extends ChatItem>(sessions: ChatSession<E>[], now = new Date()): [SessionGroup, ChatSession<E>[]][] {
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const today = day(now);
  const yesterday = day(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const groups: Record<SessionGroup, ChatSession<E>[]> = { today: [], yesterday: [], earlier: [] };
  for (const s of [...sessions].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))) {
    const at = day(new Date(s.updatedAt));
    groups[at >= today ? 'today' : at >= yesterday ? 'yesterday' : 'earlier'].push(s);
  }
  return (['today', 'yesterday', 'earlier'] as const).flatMap((g) => (groups[g].length ? [[g, groups[g]]] : []));
}

/** The store as saved, running work included; a new one when there is none. */
export function savedStore<E extends ChatItem>(owner: string | null, now = new Date()): ChatStore<E> {
  if (!owner) return startStore<E>(now);
  try {
    const parsed = JSON.parse(window.localStorage.getItem(chatStoreKey(owner)) ?? 'null') as ChatStore<E> | null;
    if (!parsed || !Array.isArray(parsed.sessions) || !parsed.sessions.length) return startStore<E>(now);
    return { sessions: parsed.sessions, activeId: parsed.activeId, removed: parsed.removed };
  } catch {
    return startStore<E>(now);
  }
}

export function readStore<E extends ChatItem>(owner: string | null, now = new Date()): ChatStore<E> {
  const store = savedStore<E>(owner, now);
  // Work still running when the page closed will never finish: drop it.
  return { ...store, sessions: store.sessions.map((s) => ({ ...s, entries: s.entries.filter((e) => !isTransient(e)) })) };
}

/** A store read or merged from elsewhere, still holding the work this page has running. */
export function keepRunning<E extends ChatItem>(next: ChatStore<E>, current: ChatStore<E>): ChatStore<E> {
  let kept = false;
  const sessions = next.sessions.map((s) => {
    const running = current.sessions.find((c) => c.id === s.id)?.entries.filter((e) => isTransient(e) && !s.entries.some((x) => x.id === e.id)) ?? [];
    if (!running.length) return s;
    kept = true;
    return { ...s, entries: [...s.entries, ...running] };
  });
  // The same object when there is nothing to keep: an unchanged merge must not be saved again.
  return kept ? { ...next, sessions } : next;
}

export function writeStore<E extends ChatItem>(owner: string | null, store: ChatStore<E>): void {
  if (!owner) return;
  try {
    window.localStorage.setItem(chatStoreKey(owner), JSON.stringify(store));
    window.dispatchEvent(new Event(CHAT_SAVED_EVENT));
  } catch {
    // Storage unavailable or full: the conversations last until the page closes.
  }
}

export function clearStore(owner: string): void {
  try {
    window.localStorage.removeItem(chatStoreKey(owner));
  } catch {
    // Storage unavailable: nothing was kept.
  }
}
