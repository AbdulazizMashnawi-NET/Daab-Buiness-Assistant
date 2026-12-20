// Only the account named in DAUOB_OWNER_UID reaches client conversations. The Firebase ID token is
// checked against the project through the Identity Toolkit, so no service account is needed.
import type { NextFunction, Request, Response } from 'express';

const CACHE_MS = 5 * 60_000;

export type VerifyToken = (idToken: string) => Promise<string | null>;

/** The key is restricted to Daab's websites in Google Cloud, which judges a call by its Referer: the server
 *  has none of its own, so it presents the app's address. */
export const defaultReferer = () => `${process.env.APP_URL?.trim().replace(/\/+$/, '') || 'http://localhost:3000'}/`;

export function firebaseVerifier(apiKey: string, fetchFn: typeof fetch = fetch, referer: string = defaultReferer()): VerifyToken {
  const cache = new Map<string, { uid: string; until: number }>();
  return async (idToken) => {
    const hit = cache.get(idToken);
    if (hit && hit.until > Date.now()) return hit.uid;
    const res = await fetchFn(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Referer: referer },
      body: JSON.stringify({ idToken }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    const user = ((await res.json()) as { users?: { localId?: string; emailVerified?: boolean }[] }).users?.[0];
    // As in firestore.rules: an account whose address nobody has proven is not let in.
    const uid = user?.emailVerified === true ? user.localId : undefined;
    if (!uid) return null;
    if (cache.size > 50) cache.clear();
    cache.set(idToken, { uid, until: Date.now() + CACHE_MS });
    return uid;
  };
}

export const ownerOnly =
  (ownerUid: string | undefined, verify: VerifyToken) => async (req: Request, res: Response, next: NextFunction) => {
    if (!ownerUid) {
      res.status(503).json({ error: 'Client conversations are not configured.' });
      return;
    }
    const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
    const uid = token ? await verify(token).catch(() => null) : null;
    if (uid !== ownerUid) {
      res.status(token && uid ? 403 : 401).json({ error: 'Not allowed.' });
      return;
    }
    next();
  };
