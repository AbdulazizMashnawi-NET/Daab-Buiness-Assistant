// What of someone else’s writing may reach the model: used by the server for mail and calendar, and by
// the browser for what a mail’s draft sends on.

/** Text someone outside wrote, as it may reach the model. */
export function outsideText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return (
    value
      .slice(0, max * 3)
      // Invisible characters hide words from the person while the model reads them.
      .replace(/[​-‏‪-‮⁠-⁩﻿\u{E0000}-\u{E007F}]/gu, '')
      // «[app:» is how the app marks its own notes in the chat.
      .replace(/\[\s*app\s*:/gi, '(')
      .replace(/(?:https?:\/\/|www\.)\S+/gi, '…')
      .replace(/[^\s@<>()]{1,64}@[^\s@<>()]{1,255}\.[^\s@<>()]{1,63}/g, '…')
      // Phone, account and card numbers; a date followed by an hour is not one.
      .replace(/\+?[\d٠-٩](?:[ .()-]{0,2}[\d٠-٩]){8,}/g, (run) => (/^\d{4}-\d{2}-\d{2}(?!\d)/.test(run) ? run : '…'))
      .replace(/[^\S\n]+/g, ' ')
      .replace(/ ?\n[\s]*/g, '\n')
      .trim()
      .slice(0, max)
  );
}
