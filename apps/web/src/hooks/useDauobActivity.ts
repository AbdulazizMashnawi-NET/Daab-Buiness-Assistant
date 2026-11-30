import { useCallback, useEffect, useState } from 'react';
import { buildDemoDauobActivity } from '../fixtures/demo/businessDemo';
import { GUEST_TASKS_CLEARED_EVENT } from './useTasks';

// Dauob's activity log (Figma 06, «سجل نشاط دؤوب»). Like the onboarding answers there is no backend
// model for it yet, so it is kept on this device per owner ('guest' or a Firebase uid). Moving it to
// Firestore means adding a collection to firebase/firestore.rules, firebase-blueprint.json and the TS types.

export type DauobActivityKind = 'reminderApproved' | 'reportPrepared' | 'contractsSummarized' | 'contractDrafted' | 'contractRead' | 'renewalAlert' | 'note';

export interface DauobActivity {
  id: string;
  /** ISO timestamp */
  at: string;
  kind: DauobActivityKind;
  /** Client, contract title or YYYY-MM, depending on the kind. */
  subject?: string;
}

const MAX_ENTRIES = 50;
const storageKey = (ownerId: string) => `daab-dauob-activity:${ownerId}`;

function read(ownerId: string): DauobActivity[] {
  try {
    const raw = window.localStorage.getItem(storageKey(ownerId));
    // A guest who has never used Dauob sees the demo log that goes with the demo records.
    if (raw === null) return ownerId === 'guest' ? buildDemoDauobActivity(new Date()) : [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function write(ownerId: string, entries: DauobActivity[]) {
  try {
    window.localStorage.setItem(storageKey(ownerId), JSON.stringify(entries));
  } catch {
    // Storage unavailable (private mode): keep the log for this session only.
  }
}

const CHANGED_EVENT = 'daab-dauob-activity-changed';

/** Adds one entry to the stored log and returns its id. */
export function logDauobActivity(ownerId: string | null, kind: DauobActivityKind, subject?: string): string {
  const id = `act_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  if (!ownerId) return id;
  write(ownerId, [{ id, at: new Date().toISOString(), kind, subject }, ...read(ownerId)].slice(0, MAX_ENTRIES));
  window.dispatchEvent(new Event(CHANGED_EVENT));
  return id;
}

export function removeDauobActivity(ownerId: string | null, id: string) {
  if (!ownerId) return;
  write(ownerId, read(ownerId).filter((e) => e.id !== id));
  window.dispatchEvent(new Event(CHANGED_EVENT));
}

/** Newest-first activity log for one owner. */
export function useDauobActivity(ownerId: string | null) {
  const [entries, setEntries] = useState<DauobActivity[]>(() => (ownerId ? read(ownerId) : []));

  useEffect(() => {
    const refresh = () => setEntries(ownerId ? read(ownerId) : []);
    refresh();
    window.addEventListener(CHANGED_EVENT, refresh);
    return () => window.removeEventListener(CHANGED_EVENT, refresh);
  }, [ownerId]);

  // "Clear local guest data" empties the guest log too (writes [] so the demo log doesn't return).
  useEffect(() => {
    if (ownerId !== 'guest') return;
    const handleCleared = () => {
      write('guest', []);
      setEntries([]);
    };
    window.addEventListener(GUEST_TASKS_CLEARED_EVENT, handleCleared);
    return () => window.removeEventListener(GUEST_TASKS_CLEARED_EVENT, handleCleared);
  }, [ownerId]);

  const log = useCallback((kind: DauobActivityKind, subject?: string) => logDauobActivity(ownerId, kind, subject), [ownerId]);

  return { entries, log };
}
