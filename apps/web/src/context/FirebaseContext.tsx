import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  getAdditionalUserInfo,
  deleteUser,
  onAuthStateChanged,
  reauthenticateWithPopup,
  isSignInWithEmailLink,
  signInWithEmailLink,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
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
import { SessionGuard } from '../components/SessionGuard';
import { clearStore } from '../screens/dauob/chatStore';
import { LINK_EMAIL_KEY, sendConfirmationEmail, sendResetEmail, sendSignInEmail, sendWelcomeEmail } from '../services/authEmail';
import { isIdle, type SessionEndReason } from '../services/sessionPolicy';
import { disconnectGoogle } from '../services/googleLink';
import { disconnectMicrosoft } from '../services/microsoftLink';
import { forgetExternal, resumeExternalSync } from '../services/dauobExternalSync';
import { forgetFollowUps } from '../services/followUps';
import { forgetMailAuto } from '../services/mailAutoReply';
import { clearContractLibrary } from '../hooks/useContractLibrary';
import { clearSuggestionMemory } from '../hooks/useSuggestionMemory';
import { endedReason, lastActivity, releaseSession, setEndedReason } from '../services/sessionRegistry';

const GUEST_MODE_STORAGE_KEY = 'daab-guest-mode';

const signInTime = (user: User | null) => Date.parse(user?.metadata.lastSignInTime ?? '') || 0;

/**
 * Auth failures are exposed as stable codes; screens translate them via t.auth.errors.
 * Unknown Firebase codes collapse to 'unknown'.
 */
export type AuthErrorCode =
  | 'invalid-credentials'
  | 'email-in-use'
  | 'weak-password'
  | 'password-outdated'
  | 'invalid-email'
  | 'missing-email'
  | 'provider-disabled'
  | 'too-many-requests'
  | 'network'
  | 'popup-closed'
  | 'popup-blocked'
  | 'unauthorized-domain'
  | 'link-expired'
  | 'unknown';

export type AuthResult = { ok: true } | { ok: false; code: AuthErrorCode };

function firebaseCode(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code?: string }).code)
    : '';
}

function toAuthErrorCode(error: unknown): AuthErrorCode {
  switch (firebaseCode(error)) {
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return 'invalid-credentials';
    case 'auth/email-already-in-use':
      return 'email-in-use';
    case 'auth/weak-password':
    case 'auth/password-does-not-meet-requirements':
      return 'weak-password';
    case 'auth/invalid-email':
      return 'invalid-email';
    case 'auth/missing-email':
      return 'missing-email';
    case 'auth/operation-not-allowed':
      return 'provider-disabled';
    case 'auth/too-many-requests':
      return 'too-many-requests';
    case 'auth/network-request-failed':
      return 'network';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'popup-closed';
    case 'auth/popup-blocked':
      return 'popup-blocked';
    case 'auth/unauthorized-domain':
      return 'unauthorized-domain';
    case 'auth/invalid-action-code':
    case 'auth/expired-action-code':
      return 'link-expired';
    default:
      return 'unknown';
  }
}

interface FirebaseContextValue {
  user: User | null;
  isGuest: boolean;
  authReady: boolean;
  signingIn: boolean;
  authError: AuthErrorCode | null;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string, remember: boolean) => Promise<AuthResult>;
  signUpWithEmail: (name: string, email: string, password: string) => Promise<AuthResult>;
  sendPasswordReset: (email: string) => Promise<AuthResult>;
  /** Sends the address confirmation again to the signed-in user. */
  resendVerification: () => Promise<AuthResult>;
  /** Asks Firebase whether the address is confirmed now. */
  refreshVerification: () => Promise<boolean>;
  /** Emails a link that signs in, or creates the account, without a password. */
  sendSignInLink: (email: string, name?: string) => Promise<AuthResult>;
  /** The page was opened from a sign-in link and the address is needed to finish. */
  pendingLink: boolean;
  completeLinkSignIn: (email: string) => Promise<AuthResult>;
  enterGuestMode: () => void;
  exitGuestMode: () => void;
  signOutUser: () => Promise<void>;
  /** Set when Daab signed the user out by itself; its page shows until dismissed. */
  sessionEnded: SessionEndReason | null;
  dismissSessionEnded: () => void;
  /** Renames the signed-in user (Firebase Auth profile). */
  updateDisplayName: (name: string) => Promise<boolean>;
  deleteAccountAndData: () => Promise<{ ok: boolean; error?: string }>;
  clearAuthError: () => void;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

function getInitialGuestMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    // Guest mode was removed: clear a flag left from an earlier visit so that browser goes back to sign-in
    window.localStorage.removeItem(GUEST_MODE_STORAGE_KEY);
  } catch {
    // Ignore storage access failures
  }
  return false;
}

export function FirebaseProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isGuest, setIsGuest] = useState<boolean>(getInitialGuestMode);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<AuthErrorCode | null>(null);
  const [pendingLink, setPendingLink] = useState(() => isSignInWithEmailLink(auth, window.location.href));
  const linkTried = useRef(false);
  const [sessionEnded, setSessionEnded] = useState<SessionEndReason | null>(endedReason);
  const ending = useRef(false);

  /** Signs out because the session ran out, or another browser took its place. */
  const endSession = async (reason: SessionEndReason) => {
    const current = auth.currentUser;
    if (!current || ending.current) return;
    ending.current = true;
    try {
      // Stored before signing out: this tab and the others read it as they lose the user.
      setEndedReason(reason);
      await releaseSession(current.uid);
      await signOut(auth);
    } catch (error) {
      setAuthError(toAuthErrorCode(error));
    } finally {
      ending.current = false;
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      (nextUser) => {
        // Reopened after the limit: signed out before any of the account is shown.
        if (nextUser?.emailVerified && isIdle(lastActivity(nextUser.uid), signInTime(nextUser), Date.now())) {
          void endSession('expired');
          return;
        }
        setUser(nextUser);
        if (!nextUser) setSessionEnded(endedReason());
        if (nextUser) {
          setEndedReason(null);
          setSessionEnded(null);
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
        setAuthError(toAuthErrorCode(error));
        setAuthReady(true);
      }
    );

    return () => unsubscribe();
  }, []);

  const dismissSessionEnded = () => {
    setEndedReason(null);
    setSessionEnded(null);
  };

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
      const credential = await signInWithPopup(auth, googleProvider);
      if (getAdditionalUserInfo(credential)?.isNewUser) void sendWelcomeEmail(credential.user);
      exitGuestMode();
    } catch (error) {
      setAuthError(toAuthErrorCode(error));
    } finally {
      setSigningIn(false);
    }
  };

  const signInWithEmail = async (email: string, password: string, remember: boolean): Promise<AuthResult> => {
    setSigningIn(true);
    setAuthError(null);
    try {
      // "Remember me" keeps the session after the browser closes; otherwise it ends with the tab.
      await setPersistence(auth, remember ? browserLocalPersistence : browserSessionPersistence);
      await signInWithEmailAndPassword(auth, email.trim(), password);
      exitGuestMode();
      return { ok: true };
    } catch (error) {
      // With the policy set to "Require", an older password that misses the rules no longer
      // signs in: the owner has to choose a new one through "Forgot password?".
      const code = firebaseCode(error) === 'auth/password-does-not-meet-requirements' ? 'password-outdated' : toAuthErrorCode(error);
      setAuthError(code);
      return { ok: false, code };
    } finally {
      setSigningIn(false);
    }
  };

  const signUpWithEmail = async (name: string, email: string, password: string): Promise<AuthResult> => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await setPersistence(auth, browserLocalPersistence);
      const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
      if (name.trim()) {
        await updateProfile(credential.user, { displayName: name.trim() });
        // onAuthStateChanged fired before the name was set; refresh so the UI sees it.
        setUser(Object.assign(Object.create(Object.getPrototypeOf(credential.user)), credential.user));
      }
      // The account exists either way; the confirmation screen can send it again.
      await sendConfirmationEmail(auth, credential.user).catch(() => undefined);
      void sendWelcomeEmail(credential.user);
      exitGuestMode();
      return { ok: true };
    } catch (error) {
      const code = toAuthErrorCode(error);
      setAuthError(code);
      return { ok: false, code };
    } finally {
      setSigningIn(false);
    }
  };

  const sendSignInLink = async (email: string, name?: string): Promise<AuthResult> => {
    setAuthError(null);
    if (!email.trim()) {
      setAuthError('missing-email');
      return { ok: false, code: 'missing-email' };
    }
    try {
      await sendSignInEmail(auth, email.trim());
      // A new account takes the name typed on the sign-up form.
      if (name?.trim()) window.localStorage.setItem(`${LINK_EMAIL_KEY}-name`, name.trim());
      return { ok: true };
    } catch (error) {
      const code = toAuthErrorCode(error);
      setAuthError(code);
      return { ok: false, code };
    }
  };

  const completeLinkSignIn = async (email: string): Promise<AuthResult> => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await setPersistence(auth, browserLocalPersistence);
      const credential = await signInWithEmailLink(auth, email.trim(), window.location.href);
      const name = window.localStorage.getItem(`${LINK_EMAIL_KEY}-name`);
      if (name && !credential.user.displayName) {
        await updateProfile(credential.user, { displayName: name });
        setUser(Object.assign(Object.create(Object.getPrototypeOf(credential.user)), credential.user));
      }
      if (getAdditionalUserInfo(credential)?.isNewUser) void sendWelcomeEmail(credential.user);
      window.localStorage.removeItem(LINK_EMAIL_KEY);
      window.localStorage.removeItem(`${LINK_EMAIL_KEY}-name`);
      // The one-time code must not stay in the address bar or history.
      window.history.replaceState(null, '', window.location.pathname);
      setPendingLink(false);
      exitGuestMode();
      return { ok: true };
    } catch (error) {
      const code = toAuthErrorCode(error);
      setAuthError(code);
      // A mistyped address can be retried; a used or expired link cannot.
      if (code === 'link-expired') {
        window.history.replaceState(null, '', window.location.pathname);
        setPendingLink(false);
      }
      return { ok: false, code };
    } finally {
      setSigningIn(false);
    }
  };

  // Opened from the link in the browser that asked for it: finish without asking.
  useEffect(() => {
    if (!pendingLink || linkTried.current) return;
    linkTried.current = true;
    const email = window.localStorage.getItem(LINK_EMAIL_KEY);
    if (email) void completeLinkSignIn(email);
  }, [pendingLink]);

  const resendVerification = async (): Promise<AuthResult> => {
    const currentUser = auth.currentUser;
    if (!currentUser) return { ok: false, code: 'unknown' };
    try {
      await sendConfirmationEmail(auth, currentUser);
      return { ok: true };
    } catch (error) {
      return { ok: false, code: toAuthErrorCode(error) };
    }
  };

  const refreshVerification = async (): Promise<boolean> => {
    const currentUser = auth.currentUser;
    if (!currentUser) return false;
    try {
      await currentUser.reload();
      if (!currentUser.emailVerified) return false;
      // The database reads the confirmation from the token, so a new one is needed.
      await currentUser.getIdToken(true);
      setUser(Object.assign(Object.create(Object.getPrototypeOf(currentUser)), currentUser));
      return true;
    } catch {
      return false;
    }
  };

  const sendPasswordReset = async (email: string): Promise<AuthResult> => {
    setAuthError(null);
    if (!email.trim()) {
      setAuthError('missing-email');
      return { ok: false, code: 'missing-email' };
    }
    try {
      await sendResetEmail(auth, email.trim());
      return { ok: true };
    } catch (error) {
      const code = toAuthErrorCode(error);
      setAuthError(code);
      return { ok: false, code };
    }
  };

  const signOutUser = async () => {
    setAuthError(null);
    if (isGuest && !user) {
      exitGuestMode();
      return;
    }
    try {
      setEndedReason(null);
      if (auth.currentUser) await releaseSession(auth.currentUser.uid);
      await signOut(auth);
      exitGuestMode();
    } catch (error) {
      setAuthError(toAuthErrorCode(error));
    }
  };

  const updateDisplayName = async (name: string): Promise<boolean> => {
    const currentUser = auth.currentUser;
    if (!currentUser || !name.trim()) return false;
    try {
      await updateProfile(currentUser, { displayName: name.trim() });
      // Auth doesn't notify profile changes; hand React a fresh object so the new name shows.
      setUser(Object.assign(Object.create(Object.getPrototypeOf(currentUser)), currentUser));
      return true;
    } catch {
      return false;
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

      // Google accounts can re-verify with a popup; email accounts must sign in again first.
      const usesGoogle = currentUser.providerData.some((p) => p.providerId === 'google.com');
      if (isStaleSession && usesGoogle) {
        await reauthenticateWithPopup(currentUser, googleProvider);
      }

      // Followed conversations first: with them gone nothing more is sent for this account.
      if (!(await forgetFollowUps()) || !(await forgetMailAuto())) {
        const en = document.documentElement.lang === 'en';
        return { ok: false, error: en ? 'Your follow-ups could not be erased, so nothing was deleted. Try again.' : 'تعذّر حذف المتابعات، فلم يُحذف شيء. حاول مرة أخرى.' };
      }

      // The Google and Outlook connections live where the browser cannot delete them: the server removes
      // them, while the account can still prove who it is.
      if (!(await disconnectGoogle()) || !(await disconnectMicrosoft())) {
        const en = document.documentElement.lang === 'en';
        return { ok: false, error: en ? 'The Google or Outlook connection could not be removed, so nothing was deleted. Try again.' : 'تعذّر فصل ربط Google أو Outlook، فلم يُحذف شيء. حاول مرة أخرى.' };
      }

      // Client-conversation records are on the server's own disk, not in Firestore.
      if (!(await forgetExternal())) {
        const en = document.documentElement.lang === 'en';
        return { ok: false, error: en ? 'The client conversation records could not be erased, so your account was not deleted. Try again.' : 'تعذّر حذف سجلات محادثات العملاء، فلم يُحذف حسابك. حاول مرة أخرى.' };
      }

      // Off the list first, so removing the sessions below is not read as a sign-in elsewhere.
      await releaseSession(currentUser.uid);

      // Delete every owner-scoped collection, not just tasks.
      for (const collectionName of ['tasks', 'contracts', 'invoices', 'documentArchive', 'chats', 'sessions'] as const) {
        const ownedQuery = query(collection(db, collectionName), where('ownerId', '==', currentUser.uid));
        let snapshot;
        try {
          snapshot = await getDocs(ownedQuery);
        } catch (err) {
          // Until the rules that allow conversations and sessions are deployed, none can have been saved.
          if ((collectionName === 'chats' || collectionName === 'sessions') && (err as { code?: string }).code === 'permission-denied') continue;
          handleFirestoreError(err, OperationType.LIST, collectionName);
        }
        const docs = snapshot.docs;
        for (let i = 0; i < docs.length; i += 450) {
          const batch = writeBatch(db);
          for (const docSnap of docs.slice(i, i + 450)) {
            batch.delete(docSnap.ref);
          }
          try {
            await batch.commit();
          } catch (err) {
            handleFirestoreError(err, OperationType.DELETE, collectionName);
          }
        }
      }

      try {
        await deleteUser(currentUser);
        clearStore(currentUser.uid);
        clearContractLibrary(currentUser.uid);
        clearSuggestionMemory(currentUser.uid);
      } catch (err) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: string }).code)
            : '';
        if (code === 'auth/requires-recent-login' && usesGoogle) {
          await reauthenticateWithPopup(currentUser, googleProvider);
          await deleteUser(currentUser);
        clearStore(currentUser.uid);
        clearContractLibrary(currentUser.uid);
        clearSuggestionMemory(currentUser.uid);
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
    } finally {
      resumeExternalSync();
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
        signInWithEmail,
        signUpWithEmail,
        sendPasswordReset,
        sendSignInLink,
        pendingLink,
        completeLinkSignIn,
        resendVerification,
        refreshVerification,
        enterGuestMode,
        exitGuestMode,
        signOutUser,
        sessionEnded,
        dismissSessionEnded,
        updateDisplayName,
        deleteAccountAndData,
        clearAuthError,
      }}
    >
      {children}
      <SessionGuard
        uid={user?.emailVerified ? user.uid : null}
        signedInAt={signInTime(user)}
        onEnd={(reason) => void endSession(reason)}
        onSignOut={() => void signOutUser()}
      />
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
