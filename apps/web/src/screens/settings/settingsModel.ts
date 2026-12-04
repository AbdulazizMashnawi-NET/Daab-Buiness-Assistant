// Pure helpers for the Settings screen (Figma 10 / M12). No React, so they run under node:test.
import type { OnboardingProfile } from '../../hooks/useOnboardingProfile';

/** Sections in the order of the section nav: who you are, your business, Dauob, then the app. No billing yet. */
export const SETTINGS_SECTIONS = ['account', 'business', 'dauob', 'preferences', 'notifications', 'integrations', 'security'] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

/** First letter of the name for the avatar («عبدالعزيز مشنوي» → «ع»), or '' when there is none. */
export function initialOf(name: string | null | undefined): string {
  const clean = (name ?? '').trim();
  if (!clean) return '';
  return Array.from(clean)[0].toLocaleUpperCase();
}

/**
 * How many of Dauob's limits are active, counting the rows of the Limits card: approval and
 * "never quotes a price" and "never signs or pays" are always on; invoice reminders can be switched off.
 */
export function activeLimitCount(profile: Pick<OnboardingProfile, 'rules'>): number {
  return 3 + (profile.rules.remindInvoices ? 1 : 0);
}

/** The name clients see: the message name, else the business name, else the account's name. */
export function clientFacingName(introName: string | undefined, businessName: string, displayName: string | null | undefined): string {
  return introName?.trim() || businessName.trim() || displayName?.trim() || '';
}

/** The account name to send to the server, or null when there is nothing to save (an empty name never is). */
export function accountNameToSave(typed: string, saved: string): string | null {
  const next = typed.trim();
  return next && next !== saved.trim() ? next : null;
}
