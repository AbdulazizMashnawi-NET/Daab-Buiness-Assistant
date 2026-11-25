import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  deleteUser,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { collection, getDocs, query, where, writeBatch } from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase';

const GUEST_MODE_STORAGE_KEY = 'daab-guest-mode';

interface FirebaseContextValue {
  user: User | null;
  isGuest: boolean;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  enterGuestMode: () => void;
  exitGuestMode: () => void;
  signOutUser: () => Promise<void>;
  deleteAccountAndData: () => Promise<{ ok: boolean; error?: string }>;
  clearAuthError: () => void;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

function getInitialGuestMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(GUEST_MODE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function FirebaseProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isGuest, setIsGuest] = useState<boolean>(getInitialGuestMode);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      (nextUser) => {
        setUser(nextUser);
        if (nextUser) {
          setIsGuest(false);
          try {
            window.localStorage.removeItem(GUEST_MODE_STORAGE_KEY);
          } catch {
            // Ignore storage access failures
          }
        }
        setAuthReady(true);
      },
      (error) => {
        setAuthError(error.message || 'Unable to verify authentication session.');
        setAuthReady(true);
      }
    );

    return () => unsubscribe();
  }, []);

  const enterGuestMode = () => {
    setAuthError(null);
    setIsGuest(true);
    try {
      window.localStorage.setItem(GUEST_MODE_STORAGE_KEY, 'true');
    } catch {
      // Ignore storage access failures
    }
  };

  const exitGuestMode = () => {
    setIsGuest(false);
    try {
      window.localStorage.removeItem(GUEST_MODE_STORAGE_KEY);
    } catch {
      // Ignore storage access failures
    }
  };

  const signInWithGoogle = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      exitGuestMode();
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: string }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError('Sign-in popup was closed before completing. Please try again.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Browser blocked the sign-in popup. Please allow popups for this site.');
      } else if (code === 'auth/network-request-failed') {
        setAuthError(
          'Unable to reach Google Sign-In servers (network request failed). Check your connection or open the app in a standalone tab and try again.'
        );
      } else if (code === 'auth/unauthorized-domain') {
        setAuthError(
          'This domain is not authorized for Google Sign-In in Firebase Authentication settings.'
        );
      } else {
        setAuthError(
          error instanceof Error ? error.message : 'Unable to sign in with Google right now.'
        );
      }
    } finally {
      setSigningIn(false);
    }
  };

  const signOutUser = async () => {
    setAuthError(null);
    if (isGuest && !user) {
      exitGuestMode();
      return;
    }
    try {
      await signOut(auth);
      exitGuestMode();
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Failed to sign out.');
    }
  };

  const deleteAccountAndData = async (): Promise<{ ok: boolean; error?: string }> => {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      return { ok: false, error: 'You must be signed in to delete your account.' };
    }

    try {
      const lastSignInMs = currentUser.metadata.lastSignInTime
        ? Date.parse(currentUser.metadata.lastSignInTime)
        : 0;
      const isStaleSession = !lastSignInMs || Date.now() - lastSignInMs > 4 * 60 * 1000;

      if (isStaleSession) {
        await reauthenticateWithPopup(currentUser, googleProvider);
      }

      const tasksQuery = query(
        collection(db, 'tasks'),
        where('ownerId', '==', currentUser.uid)
      );

      let snapshot;
      try {
        snapshot = await getDocs(tasksQuery);
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'tasks');
      }

      const docs = snapshot.docs;
      for (let i = 0; i < docs.length; i += 450) {
        const batch = writeBatch(db);
        const chunk = docs.slice(i, i + 450);
        for (const docSnap of chunk) {
          batch.delete(docSnap.ref);
        }
        try {
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, 'tasks');
        }
      }

      try {
        await deleteUser(currentUser);
      } catch (err) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: string }).code)
            : '';
        if (code === 'auth/requires-recent-login') {
          await reauthenticateWithPopup(currentUser, googleProvider);
          await deleteUser(currentUser);
        } else {
          throw err;
        }
      }

      return { ok: true };
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: string }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return {
          ok: false,
          error: 'Re-authentication popup was closed. Account deletion was cancelled.',
        };
      }
      if (code === 'auth/popup-blocked') {
        return {
          ok: false,
          error: 'Please allow popups so we can verify your account before deleting it.',
        };
      }
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Unable to delete account right now.',
      };
    }
  };

  const clearAuthError = () => setAuthError(null);

  return (
    <FirebaseContext.Provider
      value={{
        user,
        isGuest,
        authReady,
        signingIn,
        authError,
        signInWithGoogle,
        enterGuestMode,
        exitGuestMode,
        signOutUser,
        deleteAccountAndData,
        clearAuthError,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
}

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase must be used within a FirebaseProvider.');
  }
  return ctx;
}
