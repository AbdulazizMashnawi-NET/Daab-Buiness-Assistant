import { useCallback, useEffect, useState } from 'react';

// Answers from the first-run onboarding (Figma 08a–08c). There is no backend model for these yet,
// so they are kept on this device per owner (guest or Firebase uid). Moving them to Firestore means
// adding a collection to firebase/firestore.rules, firebase-blueprint.json and the TS types together.

export type BusinessType = 'design' | 'consulting' | 'tech' | 'ecommerce' | 'services' | 'other';
export type TeamSize = 'solo' | 'small' | 'medium' | 'large';
export type EmailProvider = 'gmail' | 'outlook' | 'other';
export type DauobRule = 'approveMessages' | 'remindInvoices' | 'contractRenewals' | 'organizeInbox';
export type DiscountLimit = 0 | 5 | 10 | 15;

export interface OnboardingProfile {
  completed: boolean;
  businessName: string;
  businessType: BusinessType | null;
  teamSize: TeamSize | null;
  /** Provider the user picked. Mailbox connection itself is not implemented yet. */
  emailProvider: EmailProvider | null;
  rules: Record<DauobRule, boolean>;
  maxDiscount: DiscountLimit;
  /** Longest payment deferral in days Dauob may offer; 0 forbids it. */
  maxDeferralDays: number;
  /** Dauob answers client messages on the server. */
  autoReply: boolean;
}

export const DEFAULT_ONBOARDING_PROFILE: OnboardingProfile = {
  completed: false,
  businessName: '',
  businessType: null,
  teamSize: null,
  emailProvider: null,
  // Defaults match the Figma 08c screen: approval on, reminders on, renewals on, inbox sorting off, 10%.
  rules: { approveMessages: true, remindInvoices: true, contractRenewals: true, organizeInbox: false },
  maxDiscount: 10,
  maxDeferralDays: 7,
  autoReply: false,
};

const CHANGED_EVENT = 'daab-onboarding-changed';
const storageKey = (ownerId: string) => `daab-onboarding:${ownerId}`;

function read(ownerId: string): OnboardingProfile {
  try {
    const raw = window.localStorage.getItem(storageKey(ownerId));
    if (!raw) return DEFAULT_ONBOARDING_PROFILE;
    const parsed = JSON.parse(raw) as Partial<OnboardingProfile>;
    return {
      ...DEFAULT_ONBOARDING_PROFILE,
      ...parsed,
      rules: { ...DEFAULT_ONBOARDING_PROFILE.rules, ...(parsed.rules ?? {}) },
    };
  } catch {
    return DEFAULT_ONBOARDING_PROFILE;
  }
}

/** Reads and writes the onboarding profile for one owner ('guest' or a uid). */
export function useOnboardingProfile(ownerId: string | null) {
  // Every copy of the profile on screen follows a change made in another one.

  const [profile, setProfile] = useState<OnboardingProfile>(() => (ownerId ? read(ownerId) : DEFAULT_ONBOARDING_PROFILE));

  useEffect(() => {
    const refresh = () => setProfile(ownerId ? read(ownerId) : DEFAULT_ONBOARDING_PROFILE);
    refresh();
    window.addEventListener(CHANGED_EVENT, refresh);
    return () => window.removeEventListener(CHANGED_EVENT, refresh);
  }, [ownerId]);

  const save = useCallback(
    (next: OnboardingProfile) => {
      setProfile(next);
      if (!ownerId) return;
      try {
        window.localStorage.setItem(storageKey(ownerId), JSON.stringify(next));
        window.dispatchEvent(new Event(CHANGED_EVENT));
      } catch {
        // Storage unavailable (private mode): keep the answers for this session only.
      }
    },
    [ownerId],
  );

  return { profile, save };
}
