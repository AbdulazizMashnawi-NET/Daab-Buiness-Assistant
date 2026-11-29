// Dauob's AI features: asks for the consent the first time. Drafting sends only the typed request and
// the business name; without consent the local sample draft is returned instead.
import { useCallback, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AiConsentModal } from '../components/AiConsentModal';
import { usePreferences } from '../context/PreferencesContext';
import { organizeContractWithDauob } from '../services/dauob';
import type { DraftRole } from '../services/dauobDraftShape';
import { useOnboardingProfile } from './useOnboardingProfile';

export function useDauobDraft(ownerKey: string | null) {
  const { aiConsent, setAiConsent } = usePreferences();
  const { profile } = useOnboardingProfile(ownerKey);
  const [asking, setAsking] = useState(false);
  const resolveRef = useRef<((allow: boolean) => void) | null>(null);

  const decide = (allow: boolean) => {
    setAiConsent(allow ? 'granted' : 'declined');
    setAsking(false);
    resolveRef.current?.(allow);
    resolveRef.current = null;
  };

  const ensureConsent = useCallback(
    async () =>
      aiConsent === 'unset'
        ? new Promise<boolean>((resolve) => {
            resolveRef.current = resolve;
            setAsking(true);
          })
        : aiConsent === 'granted',
    [aiConsent],
  );

  const draftContract = useCallback(
    async (prompt: string, lang: 'en' | 'ar', role?: DraftRole) =>
      organizeContractWithDauob(prompt, lang, { useAi: await ensureConsent(), businessName: profile.businessName, role }),
    [ensureConsent, profile.businessName],
  );

  // Portalled when it opens, so it sits above a dialog that is already open (the contract draft one).
  const consentModal = asking
    ? createPortal(<AiConsentModal open onAllow={() => decide(true)} onDecline={() => decide(false)} />, document.body)
    : null;

  return { draftContract, ensureConsent, consentModal };
}
