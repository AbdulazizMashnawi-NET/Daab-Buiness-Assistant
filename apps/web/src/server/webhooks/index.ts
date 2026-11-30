// Client conversations and the proactive scan on the server. Each channel is off until its keys are in
// the environment, and everything that shows a conversation is for the one owner account.
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import type { Express, Request, Response } from 'express';
import type { ClientContact, ExternalProfile } from '../../services/dauobInbox';
import { proactiveScan } from '../../services/proactiveScan';
import { firebaseVerifier, ownerOnly, type VerifyToken } from './auth';
import { gmailClient } from './gmail';
import { createInbound, type InboundDeps } from './inbound';
import { fileStore, type InboxStore } from './store';
import { parseWhatsApp, sendWhatsApp, validSignature, whatsAppAttachment, type WhatsAppConfig } from './whatsapp';

const GMAIL_POLL_MS = 60_000;
const MAX_RECORDS = 2000;

export interface ExternalOptions {
  env: Record<string, string | undefined>;
  firebaseApiKey: string;
  understand: InboundDeps['understand'];
  store?: InboxStore;
  verify?: VerifyToken;
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Only known settings are kept, within sane bounds. */
export function sanitizeProfile(raw: unknown): ExternalProfile | null {
  const r = (raw ?? {}) as Record<string, any>;
  const ownerName = str(r.ownerName, 80);
  if (!ownerName) return null;
  const bounded = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : 0);
  const contacts = (Array.isArray(r.contacts) ? r.contacts.slice(0, 500) : []).flatMap((c: any): ClientContact[] => {
    const name = str(c?.name, 120);
    const email = str(c?.email, 200);
    const phone = str(c?.phone, 30);
    return name && (email || phone) ? [{ name, ...(email ? { email } : {}), ...(phone ? { phone } : {}) }] : [];
  });
  return {
    ownerName,
    autoReply: r.autoReply === true,
    limits: { maxDiscount: bounded(r.limits?.maxDiscount, 15), maxDeferralDays: bounded(r.limits?.maxDeferralDays, 30) },
    contacts,
  };
}

export function registerDauobExternal(app: Express, options: ExternalOptions) {
  const { env } = options;

  // Looks only at what is posted and keeps nothing, so it needs no account.
  app.post('/api/dauob/proactive-scan', (req, res) => {
    const { tasks, contracts, invoices, lang, todayIso } = (req.body ?? {}) as Record<string, any>;
    if (![tasks, contracts, invoices].every((list) => Array.isArray(list) && list.length <= MAX_RECORDS)) {
      res.status(400).json({ error: 'Send tasks, contracts and invoices.' });
      return;
    }
    const now = typeof todayIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(todayIso) ? new Date(`${todayIso}T12:00:00`) : new Date();
    try {
      res.json({ alerts: proactiveScan({ tasks, contracts, invoices }, now, lang === 'en' ? 'en' : 'ar') });
    } catch {
      res.status(400).json({ error: 'Invalid records.' });
    }
  });

  const ownerUid = env.DAUOB_OWNER_UID?.trim();
  const guard = ownerOnly(ownerUid, options.verify ?? firebaseVerifier(options.firebaseApiKey));
  if (!ownerUid && !options.store) {
    app.use(['/api/dauob/external', '/webhooks'], (_req, res) => void res.status(503).json({ error: 'Client conversations are not configured.' }));
    return;
  }

  let store = options.store;
  if (!store) {
    // Outside the project folder, which the dev server can serve.
    const file = env.DAUOB_DATA_FILE?.trim() || path.join(homedir(), '.daab', 'dauob-inbox.json');
    mkdirSync(path.dirname(file), { recursive: true });
    store = fileStore(file);
  }

  const whatsapp: WhatsAppConfig | null =
    env.WHATSAPP_VERIFY_TOKEN && env.WHATSAPP_APP_SECRET && env.WHATSAPP_ACCESS_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID
      ? { verifyToken: env.WHATSAPP_VERIFY_TOKEN, appSecret: env.WHATSAPP_APP_SECRET, accessToken: env.WHATSAPP_ACCESS_TOKEN, phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID }
      : null;
  const gmail =
    env.GMAIL_CLIENT_ID && env.GMAIL_CLIENT_SECRET && env.GMAIL_REFRESH_TOKEN
      ? gmailClient({ clientId: env.GMAIL_CLIENT_ID, clientSecret: env.GMAIL_CLIENT_SECRET, refreshToken: env.GMAIL_REFRESH_TOKEN })
      : null;

  const inbound = createInbound({
    store,
    understand: options.understand,
    send: async (channel, to, text, replyTo) => {
      if (channel === 'whatsapp' && whatsapp) await sendWhatsApp(whatsapp, to, text);
      else if (channel === 'gmail' && gmail) await gmail.reply(to, text, replyTo);
      else throw new Error(`${channel} is not configured.`);
    },
  });

  app.get('/api/dauob/external/events', guard, (_req, res) => {
    res.json({ events: store!.read().events, channels: { whatsapp: Boolean(whatsapp), gmail: Boolean(gmail) } });
  });

  app.put('/api/dauob/external/profile', guard, (req, res) => {
    const profile = sanitizeProfile(req.body);
    if (!profile) {
      res.status(400).json({ error: 'Invalid settings.' });
      return;
    }
    store!.write({ ...store!.read(), profile });
    res.json({ ok: true });
  });

  app.post('/api/dauob/external/events/:id/negotiation', guard, async (req: Request, res: Response) => {
    const approve = req.body?.approve;
    if (typeof approve !== 'boolean') {
      res.status(400).json({ error: 'Say whether to approve.' });
      return;
    }
    const result = await inbound.decide(req.params.id, approve).catch(() => ({ ok: false }));
    res.status(result.ok ? 200 : 409).json(result);
  });

  app.get('/webhooks/whatsapp', (req, res) => {
    if (whatsapp && req.query['hub.mode'] === 'subscribe' && req.query['hub.verify_token'] === whatsapp.verifyToken) {
      res.type('text/plain').send(String(req.query['hub.challenge'] ?? ''));
    } else res.sendStatus(403);
  });

  app.post('/webhooks/whatsapp', (req, res) => {
    if (!whatsapp || !validSignature((req as Request & { rawBody?: Buffer }).rawBody, req.headers['x-hub-signature-256'], whatsapp.appSecret)) {
      res.sendStatus(401);
      return;
    }
    // Meta expects an answer at once and redelivers otherwise.
    res.sendStatus(200);
    void (async () => {
      for (const message of parseWhatsApp(req.body)) {
        const attachment = store!.read().profile?.autoReply ? await whatsAppAttachment(whatsapp, message).catch(() => undefined) : undefined;
        await inbound.handle({ ...message, attachment });
      }
    })().catch((err) => console.warn('Dauob could not handle a WhatsApp delivery:', err instanceof Error ? err.message : err));
  });

  if (gmail) {
    let busy = false;
    const poll = async () => {
      const { profile, seen } = store!.read();
      // Replies off: the mailbox is not opened at all.
      if (busy || !profile?.autoReply) return;
      busy = true;
      try {
        const handled = new Set(seen);
        const addresses = profile.contacts.flatMap((c) => (c.email ? [c.email] : []));
        for (const message of await gmail.unread(addresses, (id) => handled.has(`gmail:${id}`))) await inbound.handle(message);
      } catch (err) {
        console.warn('Dauob could not read Gmail:', err instanceof Error ? err.message : err);
      } finally {
        busy = false;
      }
    };
    setInterval(() => void poll(), GMAIL_POLL_MS).unref();
  }
}
