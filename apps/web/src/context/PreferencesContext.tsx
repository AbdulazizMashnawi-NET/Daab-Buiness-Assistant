import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { CalendarType, ClockFormat } from '../types/task';

export type AiConsentState = 'unset' | 'granted' | 'declined';

const CALENDAR_STORAGE_KEY = 'daab-calendar-type';
const CLOCK_FORMAT_STORAGE_KEY = 'daab-clock-format';
// v3: the free Gemini tier lets Google use and read what is sent, so an older «allow» is asked again.
const AI_CONSENT_STORAGE_KEY = 'daab-ai-consent-v3';
const OLD_AI_CONSENT_STORAGE_KEYS = ['daab-ai-consent-v2', 'daab-ai-consent'];

interface PreferencesContextValue {
  calendarType: CalendarType;
  setCalendarType: (next: CalendarType) => void;
  clockFormat: ClockFormat;
  setClockFormat: (next: ClockFormat) => void;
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

function getInitialAiConsent(): AiConsentState {
  if (typeof window === 'undefined') return 'unset';
  try {
    const saved = window.localStorage.getItem(AI_CONSENT_STORAGE_KEY);
    if (saved === 'granted' || saved === 'declined') {
      return saved;
    }
    // A refusal stays a refusal.
    if (OLD_AI_CONSENT_STORAGE_KEYS.some((key) => window.localStorage.getItem(key) === 'declined')) return 'declined';
  } catch {
    // Ignore storage access failures
  }
  return 'unset';
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [calendarType, setCalendarType] = useState<CalendarType>(getInitialCalendarType);
  const [clockFormat, setClockFormat] = useState<ClockFormat>(getInitialClockFormat);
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
