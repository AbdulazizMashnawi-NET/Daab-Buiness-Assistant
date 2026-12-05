// Telegram Bot API: the keys, the webhook's secret check, the inbound messages and sending a reply.
// One bot for the owner. The bot token is part of every request address, so no address is ever logged.
import { timingSafeEqual } from 'node:crypto';
import type { Attachment, InboundMessage } from './inbound';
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
}

/**
 * The text, photo and document message one update holds, from a person in a private chat. Groups,
 * channels, other bots, edits and commands other than /stop are ignored.
 */
export function parseTelegram(body: unknown): TelegramMessage[] {
  const m = (body as any)?.message;
  if (m?.chat?.type !== 'private' || m.from?.is_bot !== false || typeof m.chat.id !== 'number' || typeof m.message_id !== 'number') return [];
  // Sizes of one photo, smallest first: the largest that is not too big.
  const photo = Array.isArray(m.photo) ? [...m.photo].reverse().find((p: any) => (p?.file_size ?? 0) <= MAX_ATTACHMENT_BYTES) : undefined;
  const file = photo ?? m.document;
  const hasAttachment = Boolean(m.photo || m.document);
  let text = typeof m.text === 'string' ? m.text : typeof m.caption === 'string' ? m.caption : '';
  if (!text && !hasAttachment) return [];
  if (/^\/stop(@\w+)?\s*$/i.test(text)) text = 'stop';
  else if (text.startsWith('/')) return [];
  // The sender picks the shown name, so it never stands alone: it must not pass for a client in the records.
  const shown = [m.from.first_name, m.from.last_name].filter((v) => typeof v === 'string' && v).join(' ');
  const handle = typeof m.from.username === 'string' && m.from.username ? `@${m.from.username}` : 'Telegram';
  return [
    {
      channel: 'telegram',
      // A message id is unique within its chat only.
      id: `${m.chat.id}:${m.message_id}`,
      from: String(m.chat.id),
      name: shown ? `${shown.slice(0, 80)} (${handle})` : handle,
      text,
      hasAttachment,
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

/** A bot can write only to someone who wrote to it first. Plain text: no markup is read from names. */
export async function sendTelegram(config: TelegramConfig, chatId: string, text: string, fetchFn: typeof fetch = fetch): Promise<void> {
  const res = await fetchFn(`${API}/bot${config.botToken}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, link_preview_options: { is_disabled: true } }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Telegram refused the message (${res.status}).`);
}
