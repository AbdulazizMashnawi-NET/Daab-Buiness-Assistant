import { useCallback, useEffect, useState } from 'react';
import { GUEST_TASKS_CLEARED_EVENT } from './useTasks';
import {
  DEFAULT_NOTIFICATION_STATE,
  type NotificationCategory,
  type NotificationState,
} from '../screens/notifications/notificationsModel';

// Read / dismissed / «لاحقًا» state and the alert toggles of the Notifications page (Figma 14 / M16).
// Like the onboarding answers and Dauob's log there is no backend model for it yet, so it is kept on
// this device per owner ('guest' or a Firebase uid). Moving it to Firestore means adding a collection
// to firebase/firestore.rules, firebase-blueprint.json and the TS types.

const storageKey = (ownerId: string) => `daab-notifications:${ownerId}`;

function read(ownerId: string | null): NotificationState {
  if (!ownerId) return DEFAULT_NOTIFICATION_STATE;
  try {
    const raw = window.localStorage.getItem(storageKey(ownerId));
    if (!raw) return DEFAULT_NOTIFICATION_STATE;
    const parsed = JSON.parse(raw) as Partial<NotificationState>;
    return {
      read: Array.isArray(parsed.read) ? parsed.read : [],
      dismissed: Array.isArray(parsed.dismissed) ? parsed.dismissed : [],
      snoozed: parsed.snoozed && typeof parsed.snoozed === 'object' ? parsed.snoozed : {},
      alerts: { ...DEFAULT_NOTIFICATION_STATE.alerts, ...(parsed.alerts ?? {}) },
    };
  } catch {
    return DEFAULT_NOTIFICATION_STATE;
  }
}

function write(ownerId: string, state: NotificationState) {
  try {
    window.localStorage.setItem(storageKey(ownerId), JSON.stringify(state));
  } catch {
    // Storage unavailable (private mode): keep the state for this session only.
  }
}

const addId = (ids: string[], id: string) => (ids.includes(id) ? ids : [...ids, id]);

export function useNotificationState(ownerId: string | null) {
  const [store, setStore] = useState(() => ({ owner: ownerId, value: read(ownerId) }));
  // Switching account reloads during render, so no effect ever sees one owner's state under another.
  let current = store;
  if (store.owner !== ownerId) {
    current = { owner: ownerId, value: read(ownerId) };
    setStore(current);
  }

  // "Clear local guest data" resets the guest's notification state too.
  useEffect(() => {
    if (ownerId !== 'guest') return;
    const handleCleared = () => {
      write('guest', DEFAULT_NOTIFICATION_STATE);
      setStore({ owner: 'guest', value: DEFAULT_NOTIFICATION_STATE });
    };
    window.addEventListener(GUEST_TASKS_CLEARED_EVENT, handleCleared);
    return () => window.removeEventListener(GUEST_TASKS_CLEARED_EVENT, handleCleared);
  }, [ownerId]);

  const update = useCallback((fn: (prev: NotificationState) => NotificationState) => {
    setStore((prev) => {
      const value = fn(prev.value);
      if (value === prev.value) return prev;
      if (prev.owner) write(prev.owner, value);
      return { owner: prev.owner, value };
    });
  }, []);

  const markRead = useCallback(
    (ids: string[]) =>
      update((prev) => {
        const missing = ids.filter((id) => !prev.read.includes(id));
        return missing.length ? { ...prev, read: [...prev.read, ...missing] } : prev;
      }),
    [update],
  );
  const dismiss = useCallback(
    (id: string) => update((prev) => ({ ...prev, dismissed: addId(prev.dismissed, id), read: addId(prev.read, id) })),
    [update],
  );
  const snooze = useCallback(
    (id: string, today: string) => update((prev) => ({ ...prev, snoozed: { ...prev.snoozed, [id]: today }, read: addId(prev.read, id) })),
    [update],
  );
  const setAlert = useCallback(
    (category: NotificationCategory, on: boolean) => update((prev) => ({ ...prev, alerts: { ...prev.alerts, [category]: on } })),
    [update],
  );
  const replace = useCallback((next: NotificationState) => update(() => next), [update]);

  return { state: current.value, markRead, dismiss, snooze, setAlert, replace };
}
