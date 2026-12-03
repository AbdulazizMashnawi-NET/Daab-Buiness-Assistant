import { useCallback, useEffect, useState } from 'react';
import { EMPTY_MEMORY, parseMemory, type SuggestionMemory } from '../screens/home/suggestionsModel';

// What the owner dismissed or put off in «اقتراحات دؤوب», kept on this device per owner.

const CHANGED_EVENT = 'daab-suggestions-changed';
const storageKey = (ownerId: string) => `daab-suggestions:${ownerId}`;

function read(ownerId: string | null): SuggestionMemory {
  if (!ownerId) return EMPTY_MEMORY;
  try {
    return parseMemory(window.localStorage.getItem(storageKey(ownerId)));
  } catch {
    return EMPTY_MEMORY;
  }
}

export function clearSuggestionMemory(ownerId: string) {
  try {
    window.localStorage.removeItem(storageKey(ownerId));
    window.dispatchEvent(new Event(CHANGED_EVENT));
  } catch {
    // Storage unavailable: nothing was kept.
  }
}

export function useSuggestionMemory(ownerId: string | null) {
  const [memory, setMemory] = useState<SuggestionMemory>(() => read(ownerId));

  useEffect(() => {
    const refresh = () => setMemory(read(ownerId));
    refresh();
    window.addEventListener(CHANGED_EVENT, refresh);
    return () => window.removeEventListener(CHANGED_EVENT, refresh);
  }, [ownerId]);

  const save = useCallback(
    (next: SuggestionMemory) => {
      setMemory(next);
      if (!ownerId) return;
      try {
        window.localStorage.setItem(storageKey(ownerId), JSON.stringify(next));
        window.dispatchEvent(new Event(CHANGED_EVENT));
      } catch {
        // Storage unavailable: the choice holds for this visit only.
      }
    },
    [ownerId],
  );

  return { memory, save };
}
