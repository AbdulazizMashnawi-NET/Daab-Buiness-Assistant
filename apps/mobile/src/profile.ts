// Same shape, defaults and storage key as apps/web/src/hooks/useOnboardingProfile.ts.
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { OnboardingProfile } from '../../web/src/hooks/useOnboardingProfile';

export type { OnboardingProfile };

export const DEFAULT_PROFILE: OnboardingProfile = {
  completed: false,
  businessName: '',
  businessType: null,
  teamSize: null,
  emailProvider: null,
  rules: { approveMessages: true, remindInvoices: true, contractRenewals: true, organizeInbox: false },
  maxDiscount: 10,
  maxDeferralDays: 7,
  autoReply: false,
};

const KEY = 'daab-onboarding:guest';

export async function loadProfile(): Promise<OnboardingProfile | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? { ...DEFAULT_PROFILE, ...(JSON.parse(raw) as Partial<OnboardingProfile>) } : null;
  } catch {
    return null;
  }
}

export function saveProfile(profile: OnboardingProfile) {
  AsyncStorage.setItem(KEY, JSON.stringify(profile)).catch(() => {});
}

export function clearProfile() {
  AsyncStorage.removeItem(KEY).catch(() => {});
}
