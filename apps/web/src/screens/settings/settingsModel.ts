// Pure helpers for the Settings screen (Figma 10 / M12). No React, so they run under node:test.
import type { BusinessType, OnboardingProfile, TeamSize } from '../../hooks/useOnboardingProfile';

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

/** The fields of Settings that wait for «حفظ التغييرات»: the two names and the business details. */
export interface SettingsDraft {
  /** Name in Daab (the account's name). */
  displayName: string;
  /** Name Dauob introduces itself with to clients; '' falls back to the business, then the account. */
  introName: string;
  businessName: string;
  businessType: BusinessType | null;
  teamSize: TeamSize | null;
}

export function draftFrom(displayName: string | null | undefined, profile: Pick<OnboardingProfile, 'introName' | 'businessName' | 'businessType' | 'teamSize'>): SettingsDraft {
  return {
    displayName: displayName ?? '',
    introName: profile.introName ?? '',
    businessName: profile.businessName,
    businessType: profile.businessType,
    teamSize: profile.teamSize,
  };
}

/** The name clients see: the message name, else the business name, else the account's name. */
export function clientFacingName(introName: string | undefined, businessName: string, displayName: string | null | undefined): string {
  return introName?.trim() || businessName.trim() || displayName?.trim() || '';
}

/** Which cards differ from what is saved (surrounding spaces don't count). An empty account name can't be saved. */
export function draftChanges(draft: SettingsDraft, saved: SettingsDraft): { name: boolean; message: boolean; business: boolean } {
  return {
    name: draft.displayName.trim() !== saved.displayName.trim() && draft.displayName.trim() !== '',
    message: draft.introName.trim() !== saved.introName.trim(),
    business:
      draft.businessName.trim() !== saved.businessName.trim() ||
      draft.businessType !== saved.businessType ||
      draft.teamSize !== saved.teamSize,
  };
}
