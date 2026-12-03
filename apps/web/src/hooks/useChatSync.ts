// Carries a signed-in owner's Dauob conversations between their devices. It lives in the workspace
// shell, so changes made away from the Dauob page travel too. Where Firestore refuses (rules not
// deployed, address not confirmed) or there is no network, the conversations stay on this device.
import { useEffect } from 'react';
import { collection, doc, onSnapshot, query, setDoc, where } from 'firebase/firestore';
import { db } from '../firebase';
import { CHAT_SAVED_EVENT, readStore, savedStore, writeStore, type ChatItem } from '../screens/dauob/chatStore';
import { cloudWrites, mergeCloud, type CloudChat, type CloudState } from '../screens/dauob/chatSync';

/** Sent with the conversations another device saved, for an open Dauob page. */
export const CHAT_CLOUD_EVENT = 'daab-dauob-chat-cloud';
/** Long enough to join the saves of one change into one write. */
const UPLOAD_AFTER_MS = 300;
const RETRY_FIRST_MS = 5_000;
const RETRY_LAST_MS = 5 * 60_000;

export function useChatSync(uid: string | undefined) {
  useEffect(() => {
    if (!uid) return;
    const cloud: CloudState = new Map();
    // Nothing is uploaded before the server has said what it holds.
    let ready = false;
    let timer: number | undefined;
    // Drops work a closed page left running, so it does not hold back newer copies.
    writeStore(uid, readStore<ChatItem>(uid));

    const upload = () => {
      if (!ready) return;
      for (const chat of cloudWrites(savedStore<ChatItem>(uid), cloud)) {
        const before = cloud.get(chat.id);
        cloud.set(chat.id, { changedAt: chat.changedAt, deleted: chat.deleted });
        const { id, ...data } = chat;
        void setDoc(doc(db, 'chats', `${uid}_${id}`), { ownerId: uid, ...data }).catch((err) => {
          // Tried again with the next change.
          if (before) cloud.set(id, before);
          else cloud.delete(id);
          console.warn('Dauob conversation stayed on this device:', err instanceof Error ? err.message : err);
        });
      }
    };
    const later = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(upload, UPLOAD_AFTER_MS);
    };

    // A listener that failed hears nothing more, so it is opened again: after a growing wait, and as
    // soon as the network or the page comes back.
    let stop: (() => void) | null = null;
    let retry: number | undefined;
    let wait = RETRY_FIRST_MS;
    const listen = () => {
      window.clearTimeout(retry);
      if (stop) return;
      stop = onSnapshot(
        query(collection(db, 'chats'), where('ownerId', '==', uid)),
        { includeMetadataChanges: true },
        (snapshot) => {
          const arrived: CloudChat[] = [];
          for (const found of snapshot.docs) {
            if (found.metadata.hasPendingWrites) continue;
            const { ownerId: _owner, ...data } = found.data() as Omit<CloudChat, 'id'> & { ownerId: string };
            const chat: CloudChat = { ...data, id: found.id.slice(uid.length + 1) };
            const known = cloud.get(chat.id);
            if (known && known.changedAt === chat.changedAt && known.deleted === chat.deleted) continue;
            // Never forgotten when a document disappears (the account being deleted), so nothing is re-uploaded.
            cloud.set(chat.id, { changedAt: chat.changedAt, deleted: chat.deleted });
            arrived.push(chat);
          }
          if (arrived.length) {
            const store = savedStore<ChatItem>(uid);
            const merged = mergeCloud(store, arrived);
            if (merged !== store) writeStore(uid, merged);
            window.dispatchEvent(new CustomEvent(CHAT_CLOUD_EVENT, { detail: arrived }));
          }
          if (!snapshot.metadata.fromCache) {
            ready = true;
            wait = RETRY_FIRST_MS;
          }
          if (ready) later();
        },
        (err) => {
          console.warn('Dauob conversations are not synced:', err.message);
          stop = null;
          ready = false;
          retry = window.setTimeout(listen, wait);
          wait = Math.min(wait * 2, RETRY_LAST_MS);
        },
      );
    };
    const back = () => {
      if (document.visibilityState === 'visible') listen();
    };
    listen();
    window.addEventListener(CHAT_SAVED_EVENT, later);
    window.addEventListener('online', listen);
    document.addEventListener('visibilitychange', back);
    return () => {
      stop?.();
      window.removeEventListener(CHAT_SAVED_EVENT, later);
      window.removeEventListener('online', listen);
      document.removeEventListener('visibilitychange', back);
      window.clearTimeout(timer);
      window.clearTimeout(retry);
    };
  }, [uid]);
}
