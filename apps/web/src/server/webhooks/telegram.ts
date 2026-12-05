// Telegram Bot API: the keys, the webhook's secret check, the inbound messages and sending a reply.
// One bot for the owner. The bot token is part of every request address, so no address is ever logged.
import { timingSafeEqual } from 'node:crypto';
import type { ClientLang } from '../../services/dauobExternal';
import type { TelegramStatus } from '../../services/telegramStatus';
import type { Attachment, InboundMessage, SendExtra } from './inbound';
import { MAX_ATTACHMENT_BYTES, readableType } from './whatsapp';

const API = 'https://api.telegram.org';

export interface TelegramConfig {
  botToken: string;
  webhookSecret: string;
}

/** What BotFather hands out, and what setWebhook accepts as a secret (long enough not to be guessed). */
const SHAPES = {
  botToken: { name: 'TELEGRAM_BOT_TOKEN', shape: /^\d+:[A-Za-z0-9_-]+$/ },
  webhookSecret: { name: 'TELEGRAM_WEBHOOK_SECRET', shape: /^[A-Za-z0-9_-]{16,256}$/ },
} as const;

/** The channel's keys, or the names of those unset or misshapen. */
export function telegramKeys(env: Record<string, string | undefined>): { config: TelegramConfig | null; missing: string[] } {
  const entries = Object.entries(SHAPES).map(([field, { name, shape }]) => {
    const value = env[name]?.trim() ?? '';
    return { field, name, value: shape.test(value) ? value : '' };
  });
  const missing = entries.flatMap((e) => (e.value ? [] : [e.name]));
  return { config: missing.length ? null : (Object.fromEntries(entries.map((e) => [e.field, e.value])) as unknown as TelegramConfig), missing };
}

/** `X-Telegram-Bot-Api-Secret-Token` repeats the secret given to setWebhook. */
export function validSecret(header: unknown, secret: string): boolean {
  if (typeof header !== 'string') return false;
  const given = Buffer.from(header);
  const expected = Buffer.from(secret);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export interface TelegramMessage extends InboundMessage {
  fileId?: string;
  mimeType?: string;
  fileSize?: number;
  /** The client's app language, for what is said before they write anything. */
  lang: ClientLang;
  /** The client opened the bot. */
  start?: boolean;
  /** The client's own number, shared with the button. */
  sharedPhone?: string;
}

/**
 * The message one update holds, from a person in a private chat: text, photo, document, /start or their
 * own number. Groups, channels, other bots, edits, other people's contact cards and other commands are
 * ignored.
 */
export function parseTelegram(body: unknown): TelegramMessage[] {
  const m = (body as any)?.message;
  if (m?.chat?.type !== 'private' || m.from?.is_bot !== false || typeof m.chat.id !== 'number' || typeof m.message_id !== 'number') return [];
  // Sizes of one photo, smallest first: the largest that is not too big.
  const photo = Array.isArray(m.photo) ? [...m.photo].reverse().find((p: any) => (p?.file_size ?? 0) <= MAX_ATTACHMENT_BYTES) : undefined;
  const file = photo ?? m.document;
  const hasAttachment = Boolean(m.photo || m.document);
  let text = typeof m.text === 'string' ? m.text : typeof m.caption === 'string' ? m.caption : '';
  // Telegram fills user_id with the sender's own only for the number of the account that sent it.
  const sharedPhone = m.contact?.user_id === m.from.id && typeof m.contact?.phone_number === 'string' ? m.contact.phone_number : undefined;
  const start = /^\/start(@\w+)?(\s|$)/i.test(text);
  if (!text && !hasAttachment && !sharedPhone) return [];
  if (/^\/stop(@\w+)?\s*$/i.test(text)) text = 'stop';
  else if (start) text = '';
  else if (text.startsWith('/')) return [];
  // The sender picks the shown name, so it never stands alone: it must not pass for a client in the records.
  const shown = [m.from.first_name, m.from.last_name].filter((v) => typeof v === 'string' && v).join(' ');
  const username = typeof m.from.username === 'string' && m.from.username ? m.from.username : undefined;
  const handle = username ? `@${username}` : 'Telegram';
  return [
    {
      channel: 'telegram',
      // A message id is unique within its chat only.
      id: `${m.chat.id}:${m.message_id}`,
      from: String(m.chat.id),
      name: shown ? `${shown.slice(0, 80)} (${handle})` : handle,
      text,
      hasAttachment,
      username,
      lang: String(m.from.language_code ?? '').startsWith('en') ? 'en' : 'ar',
      ...(start ? { start } : {}),
      ...(sharedPhone ? { sharedPhone } : {}),
      fileId: typeof file?.file_id === 'string' ? file.file_id : undefined,
      // Telegram re-encodes every photo as JPEG and states no type for it.
      mimeType: photo ? 'image/jpeg' : m.document?.mime_type,
      fileSize: file?.file_size,
    },
  ];
}

export async function telegramAttachment(config: TelegramConfig, message: TelegramMessage, fetchFn: typeof fetch = fetch): Promise<Attachment | undefined> {
  if (!message.fileId || !readableType(message.mimeType ?? '') || (message.fileSize ?? 0) > MAX_ATTACHMENT_BYTES) return undefined;
  const info = await fetchFn(`${API}/bot${config.botToken}/getFile?file_id=${encodeURIComponent(message.fileId)}`, { signal: AbortSignal.timeout(15_000) });
  if (!info.ok) return undefined;
  const path = ((await info.json()) as { result?: { file_path?: string } }).result?.file_path;
  if (!path || path.includes('..')) return undefined;
  const file = await fetchFn(`${API}/file/bot${config.botToken}/${encodeURI(path)}`, { signal: AbortSignal.timeout(20_000) });
  if (!file.ok) return undefined;
  const bytes = Buffer.from(await file.arrayBuffer());
  return bytes.length <= MAX_ATTACHMENT_BYTES ? { mimeType: message.mimeType!, data: bytes.toString('base64') } : undefined;
}

/**
 * Asks Telegram about the bot and where it delivers, which sends nothing. The webhook secret shows
 * itself only when a delivery arrives.
 */
export async function checkTelegram(config: TelegramConfig, fetchFn: typeof fetch = fetch): Promise<TelegramStatus> {
  const ask = (method: string) => fetchFn(`${API}/bot${config.botToken}/${method}`, { signal: AbortSignal.timeout(10_000) });
  try {
    const me = await ask('getMe');
    // Too many requests and Telegram's own failures say nothing about the token.
    if (!me.ok) return { state: me.status >= 400 && me.status < 500 && me.status !== 429 ? 'refused' : 'unreachable' };
    const username = ((await me.json()) as { result?: { username?: unknown } }).result?.username;
    if (typeof username !== 'string' || !username) return { state: 'refused' };
    const hook = await ask('getWebhookInfo');
    if (!hook.ok) return { state: 'unreachable' };
    const url = ((await hook.json()) as { result?: { url?: unknown } }).result?.url;
    return { state: 'ready', bot: `@${username}`, delivering: typeof url === 'string' && url.endsWith('/webhooks/telegram') };
  } catch {
    return { state: 'unreachable' };
  }
}

/** A bot can write only to someone who wrote to it first. Plain text: no markup is read from names. */
export async function sendTelegram(config: TelegramConfig, chatId: string, text: string, extra: SendExtra = {}, fetchFn: typeof fetch = fetch): Promise<void> {
  const markup = extra.numberButton
    ? { keyboard: [[{ text: extra.numberButton, request_contact: true }]], one_time_keyboard: true, resize_keyboard: true }
    : extra.removeButton
      ? { remove_keyboard: true }
      : undefined;
  const res = await fetchFn(`${API}/bot${config.botToken}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, link_preview_options: { is_disabled: true }, ...(markup ? { reply_markup: markup } : {}) }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Telegram refused the message (${res.status}).`);
}
