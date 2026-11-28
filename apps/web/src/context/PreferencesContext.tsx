import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { CalendarType, ClockFormat } from '../types/task';

export type AiConsentState = 'unset' | 'granted' | 'declined';

const CALENDAR_STORAGE_KEY = 'daab-calendar-type';
const CLOCK_FORMAT_STORAGE_KEY = 'daab-clock-format';
const SHOW_CLOCK_STORAGE_KEY = 'daab-show-clock';
const SHOW_SECONDS_STORAGE_KEY = 'daab-show-seconds';
// v2: the Dauob chat also sends records to Gemini, so an older «allow» is asked again.
const AI_CONSENT_STORAGE_KEY = 'daab-ai-consent-v2';
const OLD_AI_CONSENT_STORAGE_KEY = 'daab-ai-consent';

interface PreferencesContextValue {
  calendarType: CalendarType;
  setCalendarType: (next: CalendarType) => void;
  clockFormat: ClockFormat;
  setClockFormat: (next: ClockFormat) => void;
  showClock: boolean;
  setShowClock: (next: boolean) => void;
  showSeconds: boolean;
  setShowSeconds: (next: boolean) => void;
  aiConsent: AiConsentState;
  setAiConsent: (next: AiConsentState) => void;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

function getInitialCalendarType(): CalendarType {
  if (typeof window === 'undefined') return 'gregorian';
  try {
    const saved = window.localStorage.getItem(CALENDAR_STORAGE_KEY);
    if (saved === 'hijri' || saved === 'gregorian') {
      return saved;
    }
  } catch {
    // Ignore storage access failures
  }
  return 'gregorian';
}

function getInitialClockFormat(): ClockFormat {
  if (typeof window === 'undefined') return '12h';
  try {
    const saved = window.localStorage.getItem(CLOCK_FORMAT_STORAGE_KEY);
    if (saved === '12h' || saved === '24h') {
      return saved;
    }
  } catch {
    // Ignore storage access failures
  }
  return '12h';
}

function getInitialShowClock(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const saved = window.localStorage.getItem(SHOW_CLOCK_STORAGE_KEY);
    if (saved === 'false') {
      return false;
    }
  } catch {
    // Ignore storage access failures
  }
  return true;
}

function getInitialShowSeconds(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const saved = window.localStorage.getItem(SHOW_SECONDS_STORAGE_KEY);
    if (saved === 'true') {
      return true;
    }
  } catch {
    // Ignore storage access failures
  }
  return false;
}

function getInitialAiConsent(): AiConsentState {
  if (typeof window === 'undefined') return 'unset';
  try {
    const saved = window.localStorage.getItem(AI_CONSENT_STORAGE_KEY);
    if (saved === 'granted' || saved === 'declined') {
      return saved;
    }
    // A refusal stays a refusal.
    if (window.localStorage.getItem(OLD_AI_CONSENT_STORAGE_KEY) === 'declined') return 'declined';
  } catch {
    // Ignore storage access failures
  }
  return 'unset';
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [calendarType, setCalendarType] = useState<CalendarType>(getInitialCalendarType);
  const [clockFormat, setClockFormat] = useState<ClockFormat>(getInitialClockFormat);
  const [showClock, setShowClock] = useState<boolean>(getInitialShowClock);
  const [showSeconds, setShowSeconds] = useState<boolean>(getInitialShowSeconds);
  const [aiConsent, setAiConsent] = useState<AiConsentState>(getInitialAiConsent);

  useEffect(() => {
    try {
      window.localStorage.setItem(CALENDAR_STORAGE_KEY, calendarType);
    } catch {
      // Ignore storage access failures
    }
  }, [calendarType]);

  useEffect(() => {
    try {
      window.localStorage.setItem(CLOCK_FORMAT_STORAGE_KEY, clockFormat);
    } catch {
      // Ignore storage access failures
    }
  }, [clockFormat]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SHOW_CLOCK_STORAGE_KEY, showClock ? 'true' : 'false');
    } catch {
      // Ignore storage access failures
    }
  }, [showClock]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SHOW_SECONDS_STORAGE_KEY, showSeconds ? 'true' : 'false');
    } catch {
      // Ignore storage access failures
    }
  }, [showSeconds]);

  useEffect(() => {
    try {
      if (aiConsent === 'unset') {
        window.localStorage.removeItem(AI_CONSENT_STORAGE_KEY);
      } else {
        window.localStorage.setItem(AI_CONSENT_STORAGE_KEY, aiConsent);
      }
    } catch {
      // Ignore storage access failures
    }
  }, [aiConsent]);

  return (
    <PreferencesContext.Provider
      value={{
        calendarType,
        setCalendarType,
        clockFormat,
        setClockFormat,
        showClock,
        setShowClock,
        showSeconds,
        setShowSeconds,
        aiConsent,
        setAiConsent,
      }}
    >
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext);
  if (!ctx) {
    throw new Error('usePreferences must be used within a PreferencesProvider.');
  }
  return ctx;
}
