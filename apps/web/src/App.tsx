import { useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SignInView } from './components/SignInView';
import { TaskWorkspace } from './components/TaskWorkspace';
import { FirebaseProvider, useFirebase } from './context/FirebaseContext';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import { PreferencesProvider } from './context/PreferencesContext';
import { ThemeProvider } from './context/ThemeContext';
import { LandingPage } from './screens/LandingPage';

function AppContent() {
  const { user, isGuest, authReady } = useFirebase();
  const { t } = useLanguage();
  // Signed-out visitors land on the marketing page first; its buttons open sign-in.
  const [authScreen, setAuthScreen] = useState<'landing' | 'signIn'>('landing');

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

  return user || isGuest ? (
    <div className="daab-app-enter">
      <TaskWorkspace />
    </div>
  ) : authScreen === 'landing' ? (
    <LandingPage onSignIn={() => setAuthScreen('signIn')} onStart={() => setAuthScreen('signIn')} />
  ) : (
    <SignInView />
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
