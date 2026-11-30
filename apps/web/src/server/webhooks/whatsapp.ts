// WhatsApp Cloud API: the webhook's signature check, the inbound messages and sending a reply.
import { createHmac, timingSafeEqual } from 'node:crypto';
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

/** The text, image and document messages in one delivery; statuses and other types are ignored. */
export function parseWhatsApp(body: unknown): WhatsAppMessage[] {
  const out: WhatsAppMessage[] = [];
  for (const entry of (body as any)?.entry ?? []) {
    for (const change of entry?.changes ?? []) {
      const value = change?.value;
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
