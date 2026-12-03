import { useCallback, useEffect, useState } from 'react';
import { EMPTY_LIBRARY, libraryStorageKey, parseLibrary, type ContractLibrary } from '../utils/contractLibrary';

// Saved clauses and templates are kept on this device per owner (guest or Firebase uid). Moving them to
// Firestore means adding a collection to firebase/firestore.rules, firebase-blueprint.json and the types.

const CHANGED_EVENT = 'daab-contract-library-changed';

function read(ownerId: string | null): ContractLibrary {
  if (!ownerId) return EMPTY_LIBRARY;
  try {
    return parseLibrary(window.localStorage.getItem(libraryStorageKey(ownerId)));
  } catch {
    return EMPTY_LIBRARY;
  }
}

export function clearContractLibrary(ownerId: string) {
  try {
    window.localStorage.removeItem(libraryStorageKey(ownerId));
    window.dispatchEvent(new Event(CHANGED_EVENT));
  } catch {
    // Storage unavailable: nothing was kept.
  }
}

export function useContractLibrary(ownerId: string | null) {
  const [library, setLibrary] = useState<ContractLibrary>(() => read(ownerId));

  useEffect(() => {
    const refresh = () => setLibrary(read(ownerId));
    refresh();
    window.addEventListener(CHANGED_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(CHANGED_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [ownerId]);

  /** False when this browser refused to keep it. */
  const save = useCallback(
    (next: ContractLibrary): boolean => {
      if (!ownerId) return false;
      try {
        window.localStorage.setItem(libraryStorageKey(ownerId), JSON.stringify(next));
      } catch {
        return false;
      }
      setLibrary(next);
      window.dispatchEvent(new Event(CHANGED_EVENT));
      return true;
    },
    [ownerId],
  );

  return { library, save };
}
