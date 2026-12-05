// What the browser and the server agree on for the bot check. A Turnstile token works once, and one
// chat message takes several requests, so a verified token is traded for a short-lived pass.
export const TURNSTILE_TOKEN_HEADER = 'X-Turnstile-Token';
export const TURNSTILE_PASS_HEADER = 'X-Turnstile-Pass';
/** The `code` of the server's 403, which tells it apart from other refusals. */
export const TURNSTILE_REFUSED = 'turnstile';

/** The routes that spend the Gemini key: signed in, counted, and (on POST) checked for bots. */
export const AI_PATHS = ['/api/dauob/suggest', '/api/dauob/edit-contract', '/api/dauob/chat', '/api/dauob/draft-contract', '/api/parse-tasks', '/api/documents', '/api/google-tools'];
