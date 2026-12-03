// A signed-in owner's conversations travel between their devices as one Firestore document each
// (`chats/{uid}_{session}`). The newer change of a conversation wins; a deleted one stays as an empty
// marker so another device does not bring it back. Pure: the Firestore side is hooks/useChatSync.
import { MAX_SESSIONS, changedAt, isTransient, type ChatItem, type ChatSession, type ChatStore } from './chatStore';

/** Characters of the conversation kept in its document; Firestore stops a document at 1 MiB. */
export const CLOUD_ENTRIES_MAX = 400_000;

export interface CloudChat {
  id: string;
  title: string;
  updatedAt: string;
  changedAt: string;
  /** The messages as JSON: Firestore takes neither `undefined` nor a list inside a list. */
  entries: string;
  deleted: boolean;
}

/** What is known to be in the cloud, per conversation. */
export type CloudState = Map<string, { changedAt: string; deleted: boolean }>;

/** The document for a conversation, without work still running; null when there is nothing to keep. */
export function toCloud<E extends ChatItem>(session: ChatSession<E>): CloudChat | null {
  let kept = session.entries.filter((e) => !isTransient(e));
  let text = JSON.stringify(kept);
  // The oldest messages go first when a conversation outgrows its document.
  while (text.length > CLOUD_ENTRIES_MAX && kept.length) {
    kept = kept.slice(Math.ceil(kept.length / 10));
    text = JSON.stringify(kept);
  }
  if (!kept.length) return null;
  return { id: session.id, title: session.title, updatedAt: session.updatedAt, changedAt: changedAt(session), entries: text, deleted: false };
}

function fromCloud<E extends ChatItem>(chat: CloudChat): ChatSession<E> | null {
  try {
    const entries = JSON.parse(chat.entries) as E[];
    if (!Array.isArray(entries) || !entries.every((e) => typeof e?.id === 'string' && typeof e.role === 'string')) return null;
    return { id: chat.id, title: chat.title, updatedAt: chat.updatedAt, changedAt: chat.changedAt, entries };
  } catch {
    return null;
  }
}

/**
 * Whether this device should follow another one to `latest`: it was showing its newest conversation
 * and a newer one has arrived. An older conversation opened on purpose, a new empty one waiting for
 * words and a reply still on its way all stay open.
 */
function movedOn<E extends ChatItem>(store: ChatStore<E>, latest: ChatSession<E>): boolean {
  const open = store.sessions.find((s) => s.id === store.activeId);
  if (!open?.entries.length || open.entries.some(isTransient)) return false;
  return latest.updatedAt > open.updatedAt && store.sessions.every((s) => !s.entries.length || s.updatedAt <= open.updatedAt);
}

/** The store after what another device saved. Returns the same object when nothing changes. */
export function mergeCloud<E extends ChatItem>(store: ChatStore<E>, chats: CloudChat[]): ChatStore<E> {
  const sessions = new Map(store.sessions.map((s) => [s.id, s]));
  const removed = { ...store.removed };
  let touched = false;
  for (const chat of chats) {
    const local = sessions.get(chat.id);
    if (chat.deleted) {
      if (local) touched = sessions.delete(chat.id);
      if (removed[chat.id]) {
        delete removed[chat.id];
        touched = true;
      }
      continue;
    }
    // Deleted here and not yet told to the cloud; or a reply is on its way into this one.
    if (removed[chat.id] || local?.entries.some(isTransient)) continue;
    if (local && changedAt(local) >= chat.changedAt) continue;
    const next = fromCloud<E>(chat);
    if (!next) continue;
    sessions.set(chat.id, next);
    touched = true;
  }
  if (!touched) return store;

  const hadWords = store.sessions.some((s) => s.entries.length);
  const newest = [...sessions.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const active = sessions.get(store.activeId);
  // The open conversation is never the one cut by the limit.
  let list = newest.slice(0, MAX_SESSIONS);
  if (active && !list.includes(active)) list = [...list.slice(0, MAX_SESSIONS - 1), active];
  if (!list.length) {
    const empty = store.sessions.find((s) => !s.entries.length);
    list = [empty ?? { id: `s_${Date.now().toString(36)}_new`, title: '', updatedAt: new Date().toISOString(), entries: [] }];
  }
  // A device with nothing of its own yet opens on the latest conversation.
  const stay = list.some((s) => s.id === store.activeId) && (hadWords || Boolean(active?.entries.length));
  const latest = list.find((s) => s.entries.length);
  const activeId = stay && !(latest && movedOn(store, latest)) ? store.activeId : (latest ?? list[0]).id;
  return { activeId, sessions: list, removed };
}

/** The documents to write: conversations changed here since the cloud last had them, and deletions. */
export function cloudWrites<E extends ChatItem>(store: ChatStore<E>, cloud: CloudState): CloudChat[] {
  const writes: CloudChat[] = [];
  for (const session of store.sessions) {
    const known = cloud.get(session.id);
    if (known && (known.deleted || known.changedAt >= changedAt(session))) continue;
    const chat = toCloud(session);
    if (chat) writes.push(chat);
  }
  for (const [id, at] of Object.entries(store.removed ?? {})) {
    // Never uploaded means nothing to mark.
    if (cloud.get(id)?.deleted === false) writes.push({ id, title: '', updatedAt: at, changedAt: at, entries: '[]', deleted: true });
  }
  return writes;
}
