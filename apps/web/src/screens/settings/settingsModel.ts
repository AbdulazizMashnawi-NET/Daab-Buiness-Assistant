// Pure helpers for the Settings screen (Figma 10 / M12). No React, so they run under node:test.
import type { BusinessType, OnboardingProfile, TeamSize } from '../../hooks/useOnboardingProfile';

/** Sections in the order of the Figma section nav. Subscription & billing is left out: there is no billing yet. */
export const SETTINGS_SECTIONS = ['account', 'business', 'preferences', 'dauob', 'notifications', 'integrations', 'security'] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

/** First letter of the name for the avatar («عبدالعزيز مشنوي» → «ع»), or '' when there is none. */
export function initialOf(name: string | null | undefined): string {
  const clean = (name ?? '').trim();
  if (!clean) return '';
  return Array.from(clean)[0].toLocaleUpperCase();
}

/**
 * How many of Dauob's limits are active, counting the rows of the Limits card: approval and
 * "never signs or pays" are always on; the discount cap and invoice reminders can be switched off.
 */
export function activeLimitCount(profile: Pick<OnboardingProfile, 'maxDiscount' | 'rules'>): number {
  return 2 + (profile.maxDiscount > 0 ? 1 : 0) + (profile.rules.remindInvoices ? 1 : 0);
}

/** The editable fields of the Account and Business cards, saved together by «حفظ التغييرات». */
export interface SettingsDraft {
  displayName: string;
  businessName: string;
  businessType: BusinessType | null;
  teamSize: TeamSize | null;
}

export function draftFrom(displayName: string | null | undefined, profile: Pick<OnboardingProfile, 'businessName' | 'businessType' | 'teamSize'>): SettingsDraft {
  return {
    displayName: displayName ?? '',
    businessName: profile.businessName,
    businessType: profile.businessType,
    teamSize: profile.teamSize,
  };
}

/** True when the draft differs from what is saved (surrounding spaces don't count). */
export function isDraftDirty(draft: SettingsDraft, saved: SettingsDraft): boolean {
  return (
    draft.displayName.trim() !== saved.displayName.trim() ||
    draft.businessName.trim() !== saved.businessName.trim() ||
    draft.businessType !== saved.businessType ||
    draft.teamSize !== saved.teamSize
  );
}

/** Which parts need saving: the name goes to Firebase Auth, the business fields to the onboarding profile. */
export function draftChanges(draft: SettingsDraft, saved: SettingsDraft): { name: boolean; business: boolean } {
  return {
    name: draft.displayName.trim() !== saved.displayName.trim() && draft.displayName.trim() !== '',
    business:
      draft.businessName.trim() !== saved.businessName.trim() ||
      draft.businessType !== saved.businessType ||
      draft.teamSize !== saved.teamSize,
  };
}
