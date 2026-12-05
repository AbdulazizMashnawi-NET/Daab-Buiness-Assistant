// What the owner is told about the WhatsApp number set up on the server (server/webhooks/whatsapp).

export type WhatsAppStatus =
  | { state: 'ready'; number: string }
  /** Names of the environment variables still unset, never their values. */
  | { state: 'missing'; missing: string[] }
  | { state: 'refused' }
  | { state: 'unreachable' };
