// What Dauob's Gmail and Calendar lookups ask and may return, shared by the server and the browser.

/** Each is connected and disconnected on its own, possibly with a different Google account. */
export const GOOGLE_SERVICES = ['gmail', 'calendar'] as const;
export type GoogleService = (typeof GOOGLE_SERVICES)[number];
export const isGoogleService = (value: unknown): value is GoogleService => GOOGLE_SERVICES.includes(value as GoogleService);

/** One mail as its sender wrote it. */
export interface ShownMail {
  from: { name: string; email: string };
  /** ISO time, or empty. */
  date: string;
  subject: string;
  text: string;
  /** The text was longer than what is shown. */
  cut: boolean;
}

export const GOOGLE_BASE_PATH = '/api/google-tools';

export const GOOGLE_PATHS = {
  search: `${GOOGLE_BASE_PATH}/gmail/search`,
  read: `${GOOGLE_BASE_PATH}/gmail/read`,
  /** One mail as written, for the owner's screen only: never part of what the model reads. */
  open: `${GOOGLE_BASE_PATH}/gmail/open`,
  events: `${GOOGLE_BASE_PATH}/calendar/events`,
  /** What clashes with a time and which times are free, for the owner's screen only. */
  slots: `${GOOGLE_BASE_PATH}/calendar/check`,
  /** The only writes: an appointment the owner approved, and the one reply that goes with it. */
  book: `${GOOGLE_BASE_PATH}/meetings/book`,
  /** The client's answer to that reply, if one came. */
  answer: `${GOOGLE_BASE_PATH}/meetings/answer`,
} as const;

/** A time already taken, as the owner's calendar names it. */
export interface Clash {
  title: string;
  start: string;
  end: string;
}

export interface SlotsFound {
  clashes: Clash[];
  /** Whole-day entries on that day: said, but not counted as taken. */
  allDay: string[];
  free: { date: string; time: string }[];
}

export interface BookRequest {
  /** Names the card, so that approving twice makes one appointment. */
  cardId: string;
  /** The mail it came from; the reply goes to its sender and to nobody else. */
  mailId?: string;
  /** An appointment Daab made, to be moved or confirmed. */
  eventId?: string;
  title: string;
  date: string;
  time: string;
  minutes: number;
  tentative: boolean;
  /** Booked although something else is at that time. */
  anyway?: boolean;
  /** The words approved for the client; none sends nothing. */
  reply?: string;
  ownerName?: string;
  lang?: 'ar' | 'en';
  excluded?: string[];
}

/** `unknown`: it may have gone; it is never sent again by itself. */
export type ReplyState = 'none' | 'sent' | 'failed' | 'unknown';

export const GOOGLE_LIMITS = {
  /** Mails one search returns. */
  mails: 8,
  query: 200,
  /** Excluded contacts sent along, as many as the app keeps. */
  excluded: 200,
  days: 30,
  maxDays: 365,
  name: 80,
  subject: 150,
  snippet: 200,
  /** Characters of one mail's text. */
  body: 4000,
  /** Characters of a mail shown to the owner. */
  shown: 30_000,
  events: 20,
  attendees: 5,
  /** Days of calendar returned when no end is asked, and the most. */
  range: 7,
  maxRange: 31,
  /** Characters of mail and calendar one chat message may send to the model. */
  perMessage: 14_000,
} as const;
