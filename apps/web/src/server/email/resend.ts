// Account emails over Resend's HTTPS API, for hosts that block SMTP (Railway below Pro). The same
// branded message as the Gmail sender: the logo and the text drawn as images go as inline attachments
// that the HTML calls by cid.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { SendMail } from './index';

export const RESEND_URL = 'https://api.resend.com/emails';

/** «دأب <no-reply@daab.example>» from a bare address; a value that already has a name is kept. */
export function resendFrom(from: string): string {
  return from.includes('<') ? from : `دأب <${from}>`;
}

export function resendSender(apiKey: string, from: string, fetchFn: typeof fetch = fetch, dir?: string): SendMail {
  const here = dir ?? path.dirname(fileURLToPath(import.meta.url));
  const inline = async (file: string, cid: string) => ({
    filename: path.basename(file),
    content: (await readFile(path.join(here, file))).toString('base64'),
    content_id: cid,
  });
  return async (to, { images, subject, html, text }) => {
    const attachments = await Promise.all([inline('logo-on-dark.png', 'daab-logo'), ...images.map(({ cid, file }) => inline(path.join('art', file), cid))]);
    const res = await fetchFn(RESEND_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: resendFrom(from), to: [to], subject, html, text, attachments }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      // Resend says why in `message`; the address and the link never go in the log.
      const why = await res.json().then((b: { message?: string; name?: string }) => b.message ?? b.name, () => '');
      throw new Error(`Resend refused the email (${res.status})${why ? `: ${why}` : ''}`);
    }
  };
}
