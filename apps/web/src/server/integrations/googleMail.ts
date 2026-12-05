// What the Google routes know about one Gmail message.
import { isExcluded } from '../../services/dauobInbox';
import { GOOGLE_LIMITS } from '../../services/googleToolsProtocol';

export interface MailPart {
  mimeType?: string;
  filename?: string;
  headers?: { name: string; value: string }[];
  body?: { data?: string };
  parts?: MailPart[];
}

export interface Mail {
  id: string;
  threadId?: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: MailPart;
}

export const header = (mail: Mail, name: string) => mail.payload?.headers?.find((h) => h.name.toLowerCase() === name)?.value ?? '';

/** Characters that reorder text on screen, so that it reads as something it does not say. */
export const REORDERING = /[\u202A-\u202E\u2066-\u2069]/g;

export const oneLine = (text: string, max: number) => text.replace(REORDERING, '').replace(/\s+/g, ' ').trim().slice(0, max);

/** The sender's address as the owner is shown it, or empty. */
export const addressIn = (from: string) => oneLine((/<([^<>\s]+@[^<>\s]+)>/.exec(from) ?? /([^\s<>"]+@[^\s<>"]+)/.exec(from))?.[1] ?? '', 200);

/** The addresses the owner told Dauob never to read, as the app sends them. */
export const excludedFrom = (value: unknown): string[] =>
  Array.isArray(value) ? value.slice(0, GOOGLE_LIMITS.excluded).filter((v): v is string => typeof v === 'string' && v.length <= 200) : [];

/** A mail from or to one of them. */
export const isHidden = (mail: Mail, excluded: string[]) =>
  ['from', 'to', 'cc'].some((name) => (header(mail, name).match(/[^\s<>(),;:"]{1,64}@[\w.-]{1,255}/g) ?? []).some((address) => isExcluded(excluded, 'gmail', address)));
