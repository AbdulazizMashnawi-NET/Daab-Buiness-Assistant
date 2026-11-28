// Contract drafting with Dauob: asks for the AI consent the first time, then sends only the typed
// request and the business name. Without consent the local sample draft is returned instead.
import { useCallback, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AiConsentModal } from '../components/AiConsentModal';
import { usePreferences } from '../context/PreferencesContext';
import { organizeContractWithDauob } from '../services/dauob';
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

  const draftContract = useCallback(
    async (prompt: string, lang: 'en' | 'ar') => {
      const useAi =
        aiConsent === 'unset'
          ? await new Promise<boolean>((resolve) => {
              resolveRef.current = resolve;
              setAsking(true);
            })
          : aiConsent === 'granted';
      return organizeContractWithDauob(prompt, lang, { useAi, businessName: profile.businessName });
    },
    [aiConsent, profile.businessName],
  );

  // Portalled when it opens, so it sits above a dialog that is already open (the contract draft one).
  const consentModal = asking
    ? createPortal(<AiConsentModal open onAllow={() => decide(true)} onDecline={() => decide(false)} />, document.body)
    : null;

  return { draftContract, consentModal };
}
