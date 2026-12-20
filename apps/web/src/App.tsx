import { lazy, Suspense, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FirebaseProvider, useFirebase } from './context/FirebaseContext';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import { PreferencesProvider } from './context/PreferencesContext';
import { ThemeProvider } from './context/ThemeContext';
import { useOnboardingProfile } from './hooks/useOnboardingProfile';
import { AccountActionScreen } from './screens/AccountActionScreen';
import { LandingPage } from './screens/LandingPage';
import { OnboardingScreen } from './screens/OnboardingScreen';
import { SessionEndedScreen } from './screens/SessionEndedScreen';
import { SignInScreen, type AuthMode } from './screens/SignInScreen';
import { VerifyEmailScreen } from './screens/VerifyEmailScreen';
import { readAccountAction } from './services/accountAction';
import { BandsLoader } from './ui/BandsLoader';

// The signed-in app is most of the code: visitors on the landing and sign-in screens don't download it.
const TaskWorkspace = lazy(() => import('./components/TaskWorkspace').then((m) => ({ default: m.TaskWorkspace })));

function AppContent() {
  const { user, isGuest, authReady, pendingLink, sessionEnded, dismissSessionEnded } = useFirebase();
  const { t } = useLanguage();
  // Signed-out visitors land on the marketing page first; its buttons open sign-in or sign-up.
  const [authScreen, setAuthScreen] = useState<'landing' | AuthMode>('landing');
  // Opened from a button in an account email (new password, confirm address).
  const [action, setAction] = useState(() => readAccountAction(window.location.search));
  // Each owner (guest or uid) sees the first-run onboarding once.
  const ownerId = user ? user.uid : isGuest ? 'guest' : null;
  const { profile, save } = useOnboardingProfile(ownerId);

  if (!authReady && !isGuest) {
    return (
      <div className="min-h-dvh bg-surface flex items-center justify-center px-6 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] transition-colors motion-reduce:transition-none">
        <div className="text-center space-y-3">
          <BandsLoader size={24} />
          <p className="text-sm text-ink-muted">{t.loadingWorkspace}</p>
        </div>
      </div>
    );
  }

  if (action) {
    return (
      <div className="daab-page">
        <AccountActionScreen
          action={action}
          onDone={() => {
            // The one-time code must not stay in the address bar or history.
            window.history.replaceState(null, '', window.location.pathname);
            setAction(null);
            setAuthScreen('signIn');
          }}
        />
      </div>
    );
  }

  // Opened from a sign-in link: finishing that comes before anything else.
  if (pendingLink && !user) {
    return (
      <div className="daab-page">
        <SignInScreen initialMode="signIn" onBack={() => window.location.replace(window.location.pathname)} />
      </div>
    );
  }

  // Nothing can be saved before the address is confirmed (firestore.rules).
  if (user && !user.emailVerified) {
    return (
      <div className="daab-page">
        <VerifyEmailScreen />
      </div>
    );
  }

  if (user || isGuest) {
    if (!profile.completed) {
      return (
        <div className="daab-page">
          <OnboardingScreen
            key={ownerId ?? 'none'}
            initialProfile={profile}
            firstName={user?.displayName?.trim().split(/\s+/)[0]}
            onComplete={save}
          />
        </div>
      );
    }
    return (
      <div className="daab-app-enter">
        <Suspense
          fallback={
            <div className="min-h-dvh bg-surface flex items-center justify-center">
              <div className="text-center space-y-3">
                <BandsLoader size={24} />
                <p className="text-sm text-ink-muted">{t.loadingWorkspace}</p>
              </div>
            </div>
          }
        >
          <TaskWorkspace />
        </Suspense>
      </div>
    );
  }

  // Signed out by Daab: say why before anything else.
  if (sessionEnded) {
    const leave = (next: 'landing' | AuthMode) => {
      setAuthScreen(next);
      dismissSessionEnded();
    };
    return (
      <div className="daab-page">
        <SessionEndedScreen reason={sessionEnded} onSignIn={() => leave('signIn')} onHome={() => leave('landing')} />
      </div>
    );
  }

  return (
    <div key={authScreen} className="daab-page">
      {authScreen === 'landing' ? (
        <LandingPage onSignIn={() => setAuthScreen('signIn')} onStart={() => setAuthScreen('signUp')} />
      ) : (
        <SignInScreen initialMode={authScreen} onBack={() => setAuthScreen('landing')} />
      )}
    </div>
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
