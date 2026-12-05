// What the owner is told about the Telegram bot set up on the server (server/webhooks/telegram).

export type TelegramStatus =
  /** `delivering`: Telegram sends this bot's messages to a Daab webhook. */
  | { state: 'ready'; bot: string; delivering: boolean }
  /** Names of the environment variables unset or misshapen, never their values. */
  | { state: 'missing'; missing: string[] }
  | { state: 'refused' }
  | { state: 'unreachable' };
