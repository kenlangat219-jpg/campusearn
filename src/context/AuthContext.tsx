import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  ensureFreshVerifiedToken,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import { ADMIN_EMAIL, type UserProfile } from '../types';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  profileLoading: boolean;
  isAdmin: boolean;
  needsEmailVerification: boolean;
  googleAccessToken: string | null;
  signInWithGoogle: () => Promise<void>;
  connectGoogleContacts: () => Promise<string | null>;
  clearGoogleAccessToken: () => void;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (params: {
    name: string;
    email: string;
    password: string;
    campus: string;
    mpesaNumber: string;
  }) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshVerificationState: () => Promise<boolean>;
  sendPasswordReset: (email: string) => Promise<void>;
  updateStudentProfile: (updates: {
    name: string;
    phone: string;
    mpesaNumber: string;
    campus: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function generateReferralCode(uid: string): string {
  return `CE${uid.slice(0, 6).toUpperCase()}`;
}

function readPendingProfileDefaults(uid: string): {
  name?: string;
  campus?: string;
  mpesaNumber?: string;
} | undefined {
  try {
    const raw = localStorage.getItem(`ce_pending_profile_${uid}`);
    if (!raw) return undefined;
    return JSON.parse(raw) as { name?: string; campus?: string; mpesaNumber?: string };
  } catch {
    return undefined;
  }
}

function clearPendingProfileDefaults(uid: string) {
  try {
    localStorage.removeItem(`ce_pending_profile_${uid}`);
  } catch {
    // ignore storage failure
  }
}

function isPermissionDeniedError(error: unknown): boolean {
  const code = (error as { code?: string })?.code;
  const msg = error instanceof Error ? error.message : String(error);
  return code === 'permission-denied' || msg.includes('Missing or insufficient permissions');
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [adminDocExists, setAdminDocExists] = useState(false);
  const [emailVerifiedTick, setEmailVerifiedTick] = useState(0);
  const [fatalError, setFatalError] = useState<Error | null>(null);
  // In-memory only OAuth token (never persisted to localStorage/sessionStorage)
  const [googleAccessToken, setGoogleAccessToken] = useState<string | null>(null);
  const ensureInFlightRef = useRef<Map<string, Promise<void>>>(new Map());

  if (fatalError) {
    throw fatalError;
  }

  const isEmailVerified = Boolean(
    firebaseUser?.emailVerified || (emailVerifiedTick > 0 && auth.currentUser?.emailVerified)
  );
  const needsEmailVerification = Boolean(firebaseUser && !isEmailVerified);
  const isAdmin = Boolean(
    firebaseUser &&
      isEmailVerified &&
      (firebaseUser.email === ADMIN_EMAIL || adminDocExists)
  );

  async function ensureUserDocuments(
    user: User,
    defaults?: { campus?: string; mpesaNumber?: string; name?: string }
  ): Promise<void> {
    if (!user.emailVerified) return;

    const existingPromise = ensureInFlightRef.current.get(user.uid);
    if (existingPromise) {
      return existingPromise;
    }

    const run = (async () => {
      const userRef = doc(db, 'users', user.uid);
      const lbRef = doc(db, 'leaderboard', user.uid);
      const mergedDefaults = defaults || readPendingProfileDefaults(user.uid);

      const writeMissingDocs = async (forceRefreshToken: boolean) => {
        await ensureFreshVerifiedToken(user, forceRefreshToken);
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
          const rawName = (
            mergedDefaults?.name ||
            user.displayName ||
            user.email?.split('@')[0] ||
            'Student'
          ).trim();
          const displayName = (rawName.length >= 1 ? rawName : 'Student').slice(0, 100);
          const rawCampus = (mergedDefaults?.campus || 'University of Nairobi').trim();
          const campus = (rawCampus.length >= 1 ? rawCampus : 'University of Nairobi').slice(0, 100);
          const mpesa = (mergedDefaults?.mpesaNumber || '').trim().slice(0, 24);
          const email = (user.email || '').trim().slice(0, 160);

          const batch = writeBatch(db);
          batch.set(userRef, {
            userID: user.uid,
            name: displayName,
            email,
            phone: mpesa,
            mpesaNumber: mpesa,
            campus,
            packageType: 'none',
            tasksCompleted: 0,
            totalEarnings: 0,
            balance: 0,
            referralCode: generateReferralCode(user.uid),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          batch.set(lbRef, {
            userID: user.uid,
            displayName,
            campus,
            packageType: 'none',
            tasksCompleted: 0,
            totalEarnings: 0,
            updatedAt: serverTimestamp(),
          });
          await batch.commit();
        }
        clearPendingProfileDefaults(user.uid);
      };

      try {
        await writeMissingDocs(false);
      } catch (error) {
        if (isPermissionDeniedError(error)) {
          try {
            await writeMissingDocs(true);
            return;
          } catch (retryError) {
            handleFirestoreError(retryError, OperationType.WRITE, `users/${user.uid}`);
          }
        }
        handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
      }
    })();

    ensureInFlightRef.current.set(user.uid, run);
    try {
      await run;
    } finally {
      ensureInFlightRef.current.delete(user.uid);
    }
  }

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setProfile(null);
        setAdminDocExists(false);
        setGoogleAccessToken(null);
        setFatalError(null);
        return;
      }
      if (user.emailVerified) {
        try {
          await ensureUserDocuments(user);
        } catch (err) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
        }
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!authReady || !firebaseUser || !isEmailVerified) {
      setProfile(null);
      setProfileLoading(false);
      return;
    }

    setProfileLoading(true);
    const userPath = `users/${firebaseUser.uid}`;
    const unsubProfile = onSnapshot(
      doc(db, 'users', firebaseUser.uid),
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
        } else {
          setProfile(null);
        }
        setProfileLoading(false);
      },
      (error) => {
        setProfileLoading(false);
        try {
          handleFirestoreError(error, OperationType.GET, userPath);
        } catch (err) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
        }
      }
    );

    const adminRef = doc(db, 'admins', firebaseUser.uid);
    getDoc(adminRef)
      .then((snap) => setAdminDocExists(snap.exists()))
      .catch(() => setAdminDocExists(false));

    return () => unsubProfile();
  }, [authReady, firebaseUser?.uid, isEmailVerified]);

  async function signInWithGoogle() {
    const res = await signInWithPopup(auth, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(res);
    if (credential?.accessToken) {
      setGoogleAccessToken(credential.accessToken);
    }
    await ensureUserDocuments(res.user);
  }

  async function connectGoogleContacts(): Promise<string | null> {
    const res = await signInWithPopup(auth, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(res);
    const token = credential?.accessToken || null;
    if (!token) {
      throw new Error('Google haikurudisha access token. Jaribu tena.');
    }
    setGoogleAccessToken(token);
    await ensureUserDocuments(res.user);
    return token;
  }

  function clearGoogleAccessToken() {
    setGoogleAccessToken(null);
  }

  async function signInWithEmail(email: string, password: string) {
    const res = await signInWithEmailAndPassword(auth, email.trim(), password);
    if (res.user.emailVerified) {
      await ensureUserDocuments(res.user);
    }
  }

  async function signUpWithEmail(params: {
    name: string;
    email: string;
    password: string;
    campus: string;
    mpesaNumber: string;
  }) {
    const res = await createUserWithEmailAndPassword(auth, params.email.trim(), params.password);
    await updateProfile(res.user, { displayName: params.name.trim() });
    try {
      localStorage.setItem(
        `ce_pending_profile_${res.user.uid}`,
        JSON.stringify({
          name: params.name.trim(),
          campus: params.campus.trim(),
          mpesaNumber: params.mpesaNumber.trim(),
        })
      );
    } catch {
      // ignore storage failure
    }
    await sendEmailVerification(res.user);
  }

  async function resendVerificationEmail() {
    if (!auth.currentUser) return;
    await sendEmailVerification(auth.currentUser);
  }

  async function sendPasswordReset(email: string) {
    await sendPasswordResetEmail(auth, email.trim());
  }

  async function refreshVerificationState(): Promise<boolean> {
    if (!auth.currentUser) return false;
    await reload(auth.currentUser);
    const refreshed = auth.currentUser;
    if (refreshed.emailVerified) {
      // Force-refresh ID token so Firestore request.auth.token.email_verified is true immediately
      await ensureFreshVerifiedToken(refreshed, true);
      setFirebaseUser(refreshed);
      setEmailVerifiedTick((t) => t + 1);
      const defaults = readPendingProfileDefaults(refreshed.uid);
      await ensureUserDocuments(refreshed, defaults);
      return true;
    }
    return false;
  }

  async function updateStudentProfile(updates: {
    name: string;
    phone: string;
    mpesaNumber: string;
    campus: string;
  }) {
    if (!firebaseUser) return;
    const cleanName = updates.name.trim().slice(0, 100);
    if (!cleanName) {
      throw new Error('Weka jina lako kamili.');
    }
    const cleanCampus = (updates.campus.trim() || 'University of Nairobi').slice(0, 100);
    const cleanPhone = updates.phone.trim().slice(0, 24);
    const cleanMpesa = updates.mpesaNumber.trim().slice(0, 24);

    await ensureFreshVerifiedToken(firebaseUser);
    const userRef = doc(db, 'users', firebaseUser.uid);
    const lbRef = doc(db, 'leaderboard', firebaseUser.uid);
    try {
      const batch = writeBatch(db);
      batch.update(userRef, {
        name: cleanName,
        phone: cleanPhone,
        mpesaNumber: cleanMpesa,
        campus: cleanCampus,
        updatedAt: serverTimestamp(),
      });
      batch.update(lbRef, {
        displayName: cleanName,
        campus: cleanCampus,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${firebaseUser.uid}`);
    }
  }

  async function logout() {
    setGoogleAccessToken(null);
    setFatalError(null);
    await signOut(auth);
  }

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        authReady,
        profileLoading,
        isAdmin,
        needsEmailVerification,
        googleAccessToken,
        signInWithGoogle,
        connectGoogleContacts,
        clearGoogleAccessToken,
        signInWithEmail,
        signUpWithEmail,
        resendVerificationEmail,
        refreshVerificationState,
        sendPasswordReset,
        updateStudentProfile,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
