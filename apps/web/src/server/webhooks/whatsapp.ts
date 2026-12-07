// WhatsApp Cloud API: the keys, the webhook's signature check, the inbound messages and sending a reply.
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { WhatsAppStatus } from '../../services/whatsappStatus';
import type { Attachment, InboundMessage } from './inbound';

const GRAPH = 'https://graph.facebook.com/v27.0';
export const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024;
export const readableType = (mime: string) => /^(image\/(jpeg|png|webp)|application\/pdf)$/.test(mime);

export interface WhatsAppConfig {
  verifyToken: string;
  appSecret: string;
  accessToken: string;
  phoneNumberId: string;
}

const KEYS = {
  verifyToken: 'WHATSAPP_VERIFY_TOKEN',
  appSecret: 'WHATSAPP_APP_SECRET',
  accessToken: 'WHATSAPP_ACCESS_TOKEN',
  phoneNumberId: 'WHATSAPP_PHONE_NUMBER_ID',
} as const;

/** The channel's keys, or the names of those still unset. A pasted space or line break is not part of a key. */
export function whatsAppKeys(env: Record<string, string | undefined>): { config: WhatsAppConfig | null; missing: string[] } {
  // Quotes typed around a value in a host's variable editor are not part of it.
  const entries = Object.entries(KEYS).map(([field, name]) => [field, (env[name]?.trim() ?? '').replace(/^(["'])(.*)\1$/s, '$2').trim()] as const);
  const missing = entries.flatMap(([field, value]) => (value ? [] : [KEYS[field as keyof typeof KEYS]]));
  return { config: missing.length ? null : (Object.fromEntries(entries) as unknown as WhatsAppConfig), missing };
}

/**
 * Asks Meta about the business number, which sends nothing. It proves the access token and the number
 * id only: the app secret and the verify token show themselves when a delivery arrives.
 */
export async function checkWhatsApp(config: WhatsAppConfig, fetchFn: typeof fetch = fetch): Promise<WhatsAppStatus> {
  try {
    const res = await fetchFn(`${GRAPH}/${encodeURIComponent(config.phoneNumberId)}?fields=display_phone_number`, {
      headers: { Authorization: `Bearer ${config.accessToken}` },
      signal: AbortSignal.timeout(10_000),
    });
    // Too many requests and Meta's own failures say nothing about the keys.
    if (!res.ok) return { state: res.status >= 400 && res.status < 500 && res.status !== 429 ? 'refused' : 'unreachable' };
    const number = ((await res.json()) as { display_phone_number?: unknown }).display_phone_number;
    return typeof number === 'string' && number ? { state: 'ready', number } : { state: 'refused' };
  } catch {
    return { state: 'unreachable' };
  }
}

/** `X-Hub-Signature-256` is the HMAC of the exact bytes received, keyed with the app secret. */
export function validSignature(rawBody: Buffer | undefined, header: unknown, appSecret: string): boolean {
  if (!rawBody || typeof header !== 'string' || !header.startsWith('sha256=')) return false;
  const expected = createHmac('sha256', appSecret).update(rawBody).digest();
  const given = Buffer.from(header.slice(7), 'hex');
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export interface WhatsAppMessage extends InboundMessage {
  mediaId?: string;
  mimeType?: string;
}

/**
 * The text, image and document messages one delivery holds for this business number; statuses, other
 * types and messages to another number of the same Meta app are ignored.
 */
export function parseWhatsApp(body: unknown, phoneNumberId: string): WhatsAppMessage[] {
  const out: WhatsAppMessage[] = [];
  for (const entry of (body as any)?.entry ?? []) {
    for (const change of entry?.changes ?? []) {
      const value = change?.value;
      if (value?.metadata?.phone_number_id !== phoneNumberId) continue;
      for (const m of value?.messages ?? []) {
        if (typeof m?.id !== 'string' || typeof m.from !== 'string' || !['text', 'image', 'document'].includes(m.type)) continue;
        const media = m.type === 'text' ? undefined : m[m.type];
        const text = m.type === 'text' ? m.text?.body : media?.caption;
        if (m.type === 'text' && typeof text !== 'string') continue;
        out.push({
          channel: 'whatsapp',
          id: m.id,
          from: m.from,
          name: value.contacts?.find((c: any) => c?.wa_id === m.from)?.profile?.name,
          text: typeof text === 'string' ? text : '',
          hasAttachment: Boolean(media),
          mediaId: media?.id,
          mimeType: media?.mime_type,
        });
      }
    }
  }
  return out;
}

export async function whatsAppAttachment(config: WhatsAppConfig, message: WhatsAppMessage): Promise<Attachment | undefined> {
  if (!message.mediaId || !readableType(message.mimeType ?? '')) return undefined;
  const headers = { Authorization: `Bearer ${config.accessToken}` };
  const info = await fetch(`${GRAPH}/${encodeURIComponent(message.mediaId)}`, { headers, signal: AbortSignal.timeout(15_000) });
  if (!info.ok) return undefined;
  const { url, file_size: size } = (await info.json()) as { url?: string; file_size?: number };
  if (!url || (size ?? 0) > MAX_ATTACHMENT_BYTES) return undefined;
  const file = await fetch(url, { headers, signal: AbortSignal.timeout(20_000) });
  if (!file.ok) return undefined;
  const bytes = Buffer.from(await file.arrayBuffer());
  return bytes.length <= MAX_ATTACHMENT_BYTES ? { mimeType: message.mimeType!, data: bytes.toString('base64') } : undefined;
}

/** A free-form reply is accepted only within 24 hours of the client's last message. */
export async function sendWhatsApp(config: WhatsAppConfig, to: string, text: string): Promise<void> {
  const res = await fetch(`${GRAPH}/${encodeURIComponent(config.phoneNumberId)}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'text', text: { preview_url: false, body: text } }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`WhatsApp refused the message (${res.status}).`);
}
