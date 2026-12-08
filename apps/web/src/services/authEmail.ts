// Asks our server to send Daab's own account email; where it is not set up, Firebase sends its plain one.
import { sendEmailVerification, sendPasswordResetEmail, sendSignInLinkToEmail, type Auth, type User } from 'firebase/auth';

/** The address a link was asked for, so the same browser can finish signing in without asking again. */
export const LINK_EMAIL_KEY = 'daab-email-link';

/** True when our server sent it; false when it cannot and Firebase should. */
async function viaDaab(route: string, body: { email?: string }, token?: string): Promise<boolean> {
  // The email takes the app's language and theme as they are now.
  const root = document.documentElement;
  const look = { lang: screenLang(), theme: root.classList.contains('dark') ? 'dark' : 'light' };
  const res = await fetch(`/api/auth/${route}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ ...body, ...look }),
  }).catch(() => null);
  if (res?.ok) return true;
  // Firebase must not be used to get round our limit.
  if (res?.status === 429) throw Object.assign(new Error('Too many requests.'), { code: 'auth/too-many-requests' });
  return false;
}

const screenLang = () => (document.documentElement.lang === 'en' ? 'en' : 'ar');

export async function sendConfirmationEmail(auth: Auth, user: User): Promise<void> {
  const lang = screenLang();
  if (await viaDaab('verification-email', {}, await user.getIdToken())) return;
  auth.languageCode = lang;
  await sendEmailVerification(user);
}

export async function sendResetEmail(auth: Auth, email: string): Promise<void> {
  const lang = screenLang();
  if (await viaDaab('password-reset', { email })) return;
  auth.languageCode = lang;
  await sendPasswordResetEmail(auth, email);
}

export async function sendSignInEmail(auth: Auth, email: string): Promise<void> {
  const lang = screenLang();
  if (!(await viaDaab('sign-in-link', { email }))) {
    auth.languageCode = lang;
    await sendSignInLinkToEmail(auth, email, { url: window.location.origin, handleCodeInApp: true });
  }
  try {
    window.localStorage.setItem(LINK_EMAIL_KEY, email);
  } catch {
    // Storage unavailable: the address is asked again when the link is opened.
  }
}

/** Daab's welcome email for a new account. The server sends it once per account; there is no Firebase
 *  fallback, so a failure is only skipped. Never awaited by sign-up. */
export async function sendWelcomeEmail(user: User): Promise<void> {
  try {
    const root = document.documentElement;
    await fetch('/api/auth/welcome', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` },
      body: JSON.stringify({ lang: screenLang(), theme: root.classList.contains('dark') ? 'dark' : 'light' }),
    });
  } catch {
    // The account works without it.
  }
}
