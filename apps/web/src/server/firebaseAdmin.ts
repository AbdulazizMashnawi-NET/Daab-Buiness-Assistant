// Firebase Admin, shared by the account emails and the Google connection. The key is a secret.
import { readFileSync } from 'node:fs';
import { cert, getApps, initializeApp, type App, type ServiceAccount } from 'firebase-admin/app';

export type ServiceAccountKey = ServiceAccount & { project_id: string; private_key?: string };

/** The service account: its JSON in a variable (hosts with nowhere to put a file), else a file. */
export function serviceAccount(env: Record<string, string | undefined>): ServiceAccountKey | undefined {
  const inline = env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  const file = env.FIREBASE_SERVICE_ACCOUNT_FILE?.trim();
  if (!inline && !file) return undefined;
  const text = inline || readFileSync(file!, 'utf8');
  let key: ServiceAccountKey;
  try {
    key = JSON.parse(text);
  } catch {
    // The parser's own message quotes the text, and this text is a private key.
    throw new Error('The Firebase service account is not valid JSON.');
  }
  // Pasted into a host's variable, the key's line breaks can arrive escaped twice.
  if (typeof key?.private_key === 'string') key.private_key = key.private_key.replace(/\\n/g, '\n');
  return key;
}

export function adminApp(key: ServiceAccountKey): App {
  return getApps()[0] ?? initializeApp({ credential: cert(key) });
}
