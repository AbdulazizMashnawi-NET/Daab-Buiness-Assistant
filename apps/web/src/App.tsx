import { useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TaskWorkspace } from './components/TaskWorkspace';
import { FirebaseProvider, useFirebase } from './context/FirebaseContext';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import { PreferencesProvider } from './context/PreferencesContext';
import { ThemeProvider } from './context/ThemeContext';
import { useOnboardingProfile } from './hooks/useOnboardingProfile';
import { LandingPage } from './screens/LandingPage';
import { OnboardingScreen } from './screens/OnboardingScreen';
import { SignInScreen, type AuthMode } from './screens/SignInScreen';

function AppContent() {
  const { user, isGuest, authReady } = useFirebase();
  const { t } = useLanguage();
  // Signed-out visitors land on the marketing page first; its buttons open sign-in or sign-up.
  const [authScreen, setAuthScreen] = useState<'landing' | AuthMode>('landing');
  // Each owner (guest or uid) sees the first-run onboarding once.
  const ownerId = user ? user.uid : isGuest ? 'guest' : null;
  const { profile, save } = useOnboardingProfile(ownerId);

  if (!authReady && !isGuest) {
    return (
      <div className="min-h-dvh bg-surface flex items-center justify-center px-6 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] transition-colors motion-reduce:transition-none">
        <div className="text-center space-y-3">
          <div className="w-6 h-6 mx-auto border-2 border-line border-t-brand rounded-full animate-spin motion-reduce:animate-none" />
          <p className="text-sm text-ink-muted">{t.loadingWorkspace}</p>
        </div>
      </div>
    );
  }

  if (user || isGuest) {
    if (!profile.completed) {
      return (
        <OnboardingScreen
          key={ownerId ?? 'none'}
          initialProfile={profile}
          firstName={user?.displayName?.trim().split(/\s+/)[0]}
          onComplete={save}
        />
      );
    }
    return (
      <div className="daab-app-enter">
        <TaskWorkspace />
      </div>
    );
  }

  return authScreen === 'landing' ? (
    <LandingPage onSignIn={() => setAuthScreen('signIn')} onStart={() => setAuthScreen('signUp')} />
  ) : (
    <SignInScreen key={authScreen} initialMode={authScreen} onBack={() => setAuthScreen('landing')} />
  );
}

export default function App() {
  return (
    <LanguageProvider>
      <ThemeProvider>
        <PreferencesProvider>
          <ErrorBoundary>
            <FirebaseProvider>
              <AppContent />
            </FirebaseProvider>
          </ErrorBoundary>
        </PreferencesProvider>
      </ThemeProvider>
    </LanguageProvider>
  );
}
