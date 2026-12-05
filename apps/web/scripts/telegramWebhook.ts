// Tells Telegram where to deliver the bot's messages, using the keys in apps/web/.env (or the
// environment), so the token is never typed into an address or a chat.
//   npm run telegram:webhook -- https://<your-host>
import 'dotenv/config';
import { telegramKeys } from '../src/server/webhooks/telegram';

const host = process.argv[2]?.replace(/\/+$/, '');
const { config, missing } = telegramKeys(process.env);

if (!config) {
  console.error(`Unset or misshapen: ${missing.join(', ')}`);
  process.exit(1);
}
if (!host?.startsWith('https://')) {
  console.error('Give the public address of the server: npm run telegram:webhook -- https://<your-host>');
  process.exit(1);
}

try {
  const res = await fetch(`https://api.telegram.org/bot${config.botToken}/setWebhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: `${host}/webhooks/telegram`, secret_token: config.webhookSecret, allowed_updates: ['message'], drop_pending_updates: true }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await res.json()) as { ok?: boolean; description?: string };
  console.log(body.ok ? `Telegram now delivers to ${host}/webhooks/telegram` : `Telegram refused: ${body.description ?? res.status}`);
  process.exitCode = body.ok ? 0 : 1;
} catch (err) {
  // The message only: the request address holds the token.
  console.error('Telegram could not be reached:', err instanceof Error ? err.message : 'unknown error');
  process.exitCode = 1;
}
