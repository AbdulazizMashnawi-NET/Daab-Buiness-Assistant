// Client conversations and the proactive scan on the server. Each channel is off until its keys are in
// the environment, and everything that shows a conversation is for the one owner account.
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import type { Express, Request, Response } from 'express';
import type { ContactChannel, UnavailableHours } from '../../services/dauobExternal';
import { channelOf, isExcluded, threadKey, type ClientContact, type ExternalProfile } from '../../services/dauobInbox';
import { proactiveScan } from '../../services/proactiveScan';
import { firebaseVerifier, ownerOnly, type VerifyToken } from './auth';
import { gmailClient } from './gmail';
import { createInbound, shutOut, type InboundDeps } from './inbound';
import { fileStore, type InboxStore } from './store';
import { checkTelegram, parseTelegram, sendTelegram, telegramAttachment, telegramKeys, validSecret } from './telegram';
import { checkWhatsApp, parseWhatsApp, sendWhatsApp, validSignature, whatsAppAttachment, whatsAppKeys } from './whatsapp';

const GMAIL_POLL_MS = 60_000;
const MAX_RECORDS = 2000;

export interface ExternalOptions {
  env: Record<string, string | undefined>;
  firebaseApiKey: string;
  understand: InboundDeps['understand'];
  store?: InboxStore;
  verify?: VerifyToken;
  /** Gmail conversations the follow-ups look after: the automatic reply leaves them alone. */
  followed?: (threadId: string) => Promise<boolean>;
  /** True while the owner's account answers its Gmail itself (server/mailAuto): this poller then reads nothing. */
  gmailElsewhere?: () => Promise<boolean>;
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

const CHANNELS: ContactChannel[] = ['calls', 'messages', 'both'];
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

function sanitizeHours(raw: any): UnavailableHours | undefined {
  const from = str(raw?.from, 5);
  const to = str(raw?.to, 5);
  const timeZone = str(raw?.timeZone, 60);
  if (!CLOCK.test(from) || !CLOCK.test(to) || from === to || !timeZone) return undefined;
  try {
    new Intl.DateTimeFormat('en', { timeZone });
  } catch {
    return undefined;
  }
  return { from, to, timeZone };
}

/** Only known settings are kept, within sane bounds. */
export function sanitizeProfile(raw: unknown): ExternalProfile | null {
  const r = (raw ?? {}) as Record<string, any>;
  const ownerName = str(r.ownerName, 80);
  if (!ownerName) return null;
  const contacts = (Array.isArray(r.contacts) ? r.contacts.slice(0, 500) : []).flatMap((c: any): ClientContact[] => {
    const name = str(c?.name, 120);
    const email = str(c?.email, 200);
    const phone = str(c?.phone, 30);
    return name && (email || phone) ? [{ name, ...(email ? { email } : {}), ...(phone ? { phone } : {}) }] : [];
  });
  const channel = CHANNELS.find((c) => c === r.channel);
  const unavailable = sanitizeHours(r.unavailable);
  const excluded = (Array.isArray(r.excluded) ? r.excluded.slice(0, 200) : []).map((v: unknown) => str(v, 200)).filter(Boolean);
  return {
    ownerName,
    autoReply: r.autoReply === true,
    contacts,
    ...(channel ? { channel } : {}),
    ...(unavailable ? { unavailable } : {}),
    ...(excluded.length ? { excluded } : {}),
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

  const { config: whatsapp, missing } = whatsAppKeys(env);
  const { config: telegram, missing: telegramMissing } = telegramKeys(env);
  // A host that rebuilds its disk on every deploy would forget who asked not to be messaged.
  if ((whatsapp || telegram) && env.NODE_ENV === 'production' && !env.DAUOB_DATA_FILE?.trim()) {
    console.warn('A client channel is on without DAUOB_DATA_FILE: point it at a persistent disk, or stopped conversations are lost on redeploy.');
  }
  const gmail =
    env.GMAIL_CLIENT_ID && env.GMAIL_CLIENT_SECRET && env.GMAIL_REFRESH_TOKEN
      ? gmailClient({ clientId: env.GMAIL_CLIENT_ID, clientSecret: env.GMAIL_CLIENT_SECRET, refreshToken: env.GMAIL_REFRESH_TOKEN })
      : null;

  const inbound = createInbound({
    store,
    understand: options.understand,
    send: async (channel, to, text, replyTo, extra) => {
      if (channel === 'whatsapp' && whatsapp) await sendWhatsApp(whatsapp, to, text);
      else if (channel === 'telegram' && telegram) await sendTelegram(telegram, to, text, extra);
      else if (channel === 'gmail' && gmail) await gmail.reply(to, text, replyTo);
      else throw new Error(`${channel} is not configured.`);
    },
  });

  app.get('/api/dauob/external/events', guard, (_req, res) => {
    const { events, threads } = store!.read();
    const where = (test: 'held' | 'optedOut') => Object.keys(threads).filter((key) => threads[key][test]);
    res.json({
      events,
      /** False once the records were erased or never sent: the app sends its settings again. */
      hasSettings: Boolean(store!.read().profile),
      held: where('held'),
      // A client who stopped on Telegram and shared their number is not to be reminded elsewhere either.
      optedOut: [...where('optedOut'), ...where('optedOut').flatMap((key) => (threads[key].phone ? [`phone:${threads[key].phone}`] : []))],
      channels: { whatsapp: Boolean(whatsapp), gmail: Boolean(gmail), telegram: Boolean(telegram) },
    });
  });

  // The owner's own check of the WhatsApp keys, for Settings. No key leaves the server.
  app.get('/api/dauob/external/whatsapp', guard, (_req, res) => {
    if (!whatsapp) {
      res.json({ state: 'missing', missing });
      return;
    }
    void checkWhatsApp(whatsapp).then((status) => res.json(status));
  });

  // The same check for the Telegram bot.
  app.get('/api/dauob/external/telegram', guard, (_req, res) => {
    if (!telegram) {
      res.json({ state: 'missing', missing: telegramMissing });
      return;
    }
    void checkTelegram(telegram).then((status) => res.json(status));
  });

  // Account deletion: the settings, conversations, summaries and handled ids all go.
  app.delete('/api/dauob/external', guard, (_req, res) => {
    inbound.forget().then(
      () => res.json({ ok: true }),
      (err) => {
        console.warn('Client conversations could not be erased:', err instanceof Error ? err.message : err);
        res.status(500).json({ error: 'The records could not be erased.' });
      },
    );
  });

  app.put('/api/dauob/external/thread', guard, (req, res) => {
    const { thread, held } = (req.body ?? {}) as Record<string, unknown>;
    if (typeof thread !== 'string' || !/^(whatsapp|gmail|telegram):.{1,200}$/.test(thread) || typeof held !== 'boolean') {
      res.status(400).json({ error: 'Invalid conversation.' });
      return;
    }
    inbound.hold(thread, held);
    res.json({ ok: true });
  });

  app.put('/api/dauob/external/profile', guard, (req, res) => {
    const profile = sanitizeProfile(req.body);
    if (!profile) {
      res.status(400).json({ error: 'Invalid settings.' });
      return;
    }
    const state = store!.read();
    const kept = (key: string) => {
      const channel = channelOf(key);
      return !isExcluded(profile.excluded, channel, key.slice(channel.length + 1));
    };
    // A recognised Telegram chat is remembered, so it stays ignored; only what was reported of it goes.
    const reported = (key: string) => kept(key) && !shutOut(profile.excluded, channelOf(key), key.slice(channelOf(key).length + 1), state.threads[key]);
    store!.write({ ...state, profile, events: state.events.filter((e) => reported(e.thread)), threads: Object.fromEntries(Object.entries(state.threads).filter(([key]) => kept(key))) });
    res.json({ ok: true });
  });

  app.get('/webhooks/whatsapp', (req, res) => {
    const given = typeof req.query['hub.verify_token'] === 'string' ? req.query['hub.verify_token'].trim() : '';
    if (whatsapp && req.query['hub.mode'] === 'subscribe' && given === whatsapp.verifyToken) {
      res.type('text/plain').send(String(req.query['hub.challenge'] ?? ''));
      return;
    }
    // Why, in the host's log, for whoever sets the webhook up: names and lengths only, never the values.
    console.warn(
      !whatsapp
        ? `WhatsApp webhook check refused: unset ${missing.join(', ')}.`
        : `WhatsApp webhook check refused: the verify token sent (${given.length} characters) is not WHATSAPP_VERIFY_TOKEN (${whatsapp.verifyToken.length} characters).`,
    );
    res.sendStatus(403);
  });

  app.post('/webhooks/whatsapp', (req, res) => {
    if (!whatsapp || !validSignature((req as Request & { rawBody?: Buffer }).rawBody, req.headers['x-hub-signature-256'], whatsapp.appSecret)) {
      res.sendStatus(401);
      return;
    }
    // Meta expects an answer at once and redelivers otherwise.
    res.sendStatus(200);
    void (async () => {
      for (const message of parseWhatsApp(req.body, whatsapp.phoneNumberId)) {
        const { profile, threads } = store!.read();
        const thread = threads[threadKey('whatsapp', message.from)];
        // Nothing is downloaded for a sender Dauob is not to read or a conversation it has left.
        const wanted = profile?.autoReply && !isExcluded(profile.excluded, 'whatsapp', message.from) && !thread?.held && !thread?.optedOut;
        const attachment = wanted ? await whatsAppAttachment(whatsapp, message).catch(() => undefined) : undefined;
        await inbound.handle({ ...message, attachment });
      }
    })().catch((err) => console.warn('Dauob could not handle a WhatsApp delivery:', err instanceof Error ? err.message : err));
  });

  // Without its keys the address does not exist.
  if (telegram) {
    app.post('/webhooks/telegram', (req, res) => {
      if (!validSecret(req.headers['x-telegram-bot-api-secret-token'], telegram.webhookSecret)) {
        res.sendStatus(401);
        return;
      }
      // Telegram redelivers until it is answered.
      res.sendStatus(200);
      void (async () => {
        for (const message of parseTelegram(req.body)) {
          if (message.sharedPhone) {
            await inbound.recognise({ id: message.id, from: message.from, phone: message.sharedPhone, lang: message.lang });
            continue;
          }
          if (message.start) {
            await inbound.greet(message);
            continue;
          }
          const { profile, threads } = store!.read();
          const thread = threads[threadKey('telegram', message.from)];
          const wanted = profile?.autoReply && !shutOut(profile.excluded, 'telegram', message.from, thread) && !thread?.held && !thread?.optedOut;
          const attachment = wanted ? await telegramAttachment(telegram, message).catch(() => undefined) : undefined;
          await inbound.handle({ ...message, attachment });
        }
      })().catch((err) => console.warn('Dauob could not handle a Telegram delivery:', err instanceof Error ? err.message : err));
    });
  }

  if (gmail) {
    let busy = false;
    const poll = async () => {
      const { profile, seen } = store!.read();
      // Replies off: the mailbox is not opened at all.
      if (busy || !profile?.autoReply) return;
      busy = true;
      if (await options.gmailElsewhere?.().catch(() => true)) return void (busy = false);
      try {
        const handled = new Set(seen);
        const addresses = profile.contacts.flatMap((c) => (c.email && !isExcluded(profile.excluded, 'gmail', c.email) ? [c.email] : []));
        for (const message of await gmail.unread(addresses, (id) => handled.has(`gmail:${id}`), options.followed)) await inbound.handle(message);
      } catch (err) {
        console.warn('Dauob could not read Gmail:', err instanceof Error ? err.message : err);
      } finally {
        busy = false;
      }
    };
    setInterval(() => void poll(), GMAIL_POLL_MS).unref();
  }
}
