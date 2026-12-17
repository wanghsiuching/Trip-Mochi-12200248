import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  User,
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import { auth, googleProvider } from '../../firebase';
import { UserProfile } from '../../types';
import {
  clearAllCachedUserProfiles,
  clearCachedUserProfile,
  ensureUserProfileOnLogin,
  fetchUserProfile,
  getCachedUserProfile,
  mapFirebaseAuthError,
  setCachedUserProfile,
  touchLastActive,
  tryAutoApprovePendingUser,
} from '../services/userService';
import { clearAllTripCaches, purgeLegacyTripCaches } from '../../utils/tripCache';

export type AuthGateState =
  | 'loading'
  | 'unauthenticated'
  | 'pending'
  | 'disabled'
  | 'signup-closed'
  | 'active'
  | 'error';

interface AuthContextValue {
  firebaseUser: User | null;
  userProfile: UserProfile | null;
  authGateState: AuthGateState;
  authError: string | null;
  isRechecking: boolean;
  recheckNotice: string | null;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (email: string, password: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  recheckUserStatus: () => Promise<void>;
  incrementLocalTripsCreated: () => void;
  signOutUser: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function resolveGateFromProfile(profile: UserProfile): AuthGateState {
  if (profile.status === 'active') return 'active';
  if (profile.status === 'disabled') return 'disabled';
  return 'pending';
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authGateState, setAuthGateState] = useState<AuthGateState>('loading');
  const [authError, setAuthError] = useState<string | null>(null);
  const [isRechecking, setIsRechecking] = useState(false);
  const [recheckNotice, setRecheckNotice] = useState<string | null>(null);
  const previousUidRef = useRef<string | null>(null);
  const latestProfileRef = useRef<UserProfile | null>(null);
  const lastTouchAttemptAtRef = useRef<number>(0);

  useEffect(() => {
    latestProfileRef.current = userProfile;
  }, [userProfile]);

  const syncSignedInUser = useCallback(async (user: User) => {
    const cached = getCachedUserProfile(user.uid);
    if (cached) {
      setUserProfile(cached);
      setAuthGateState(resolveGateFromProfile(cached));
    } else {
      setAuthGateState('loading');
    }

    try {
      const result = await ensureUserProfileOnLogin(user);
      if (result.kind === 'signup-closed') {
        setUserProfile(null);
        setAuthGateState('signup-closed');
        return;
      }
      setUserProfile(result.profile);
      setAuthGateState(resolveGateFromProfile(result.profile));
      setAuthError(null);

      lastTouchAttemptAtRef.current = Date.now();
      void touchLastActive(result.profile).then((updated) => {
        if (updated) {
          setUserProfile((prev) => (prev && prev.uid === updated.uid ? updated : prev));
        }
      });
    } catch (err) {
      console.error('Failed to sync user profile:', err);
      if (!cached) {
        setAuthError('讀取帳號資料失敗，請確認 Firestore 權限或網路連線後重試。');
        setAuthGateState('error');
      }
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    getRedirectResult(auth).catch((err) => {
      if (!mounted) return;
      const mapped = mapFirebaseAuthError(err);
      if (mapped) setAuthError(mapped);
    });

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!mounted) return;
      const prevUid = previousUidRef.current;
      const nextUid = user?.uid ?? null;
      previousUidRef.current = nextUid;

      if (prevUid && prevUid !== nextUid) {
        clearCachedUserProfile(prevUid);
        clearAllCachedUserProfiles();
        await clearAllTripCaches();
      } else if (nextUid) {
        purgeLegacyTripCaches(nextUid);
      } else {
        purgeLegacyTripCaches(null);
      }

      setFirebaseUser(user);
      setRecheckNotice(null);

      if (!user) {
        lastTouchAttemptAtRef.current = 0;
        setUserProfile(null);
        setAuthGateState('unauthenticated');
        return;
      }

      await syncSignedInUser(user);
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [syncSignedInUser]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const VISIBILITY_COOLDOWN_MS = 30 * 60 * 1000;
    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      const profile = latestProfileRef.current;
      if (!profile || (profile.status !== 'active' && profile.status !== 'pending')) return;
      const now = Date.now();
      if (now - lastTouchAttemptAtRef.current < VISIBILITY_COOLDOWN_MS) return;
      lastTouchAttemptAtRef.current = now;
      void touchLastActive(profile, now).then((updated) => {
        if (updated) {
          setUserProfile((prev) => (prev && prev.uid === updated.uid ? updated : prev));
        }
      });
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-browser') {
        await signInWithRedirect(auth, googleProvider);
        return;
      }
      const mapped = mapFirebaseAuthError(err);
      if (mapped) {
        setAuthError(mapped);
        throw new Error(mapped);
      }
    }
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    setAuthError(null);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) {
      const mapped = mapFirebaseAuthError(err) || '登入失敗，請稍後再試';
      setAuthError(mapped);
      throw new Error(mapped);
    }
  }, []);

  const registerWithEmail = useCallback(async (email: string, password: string) => {
    setAuthError(null);
    try {
      await createUserWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) {
      const mapped = mapFirebaseAuthError(err) || '註冊失敗，請稍後再試';
      setAuthError(mapped);
      throw new Error(mapped);
    }
  }, []);

  const sendPasswordReset = useCallback(async (email: string) => {
    setAuthError(null);
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err: unknown) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      // 不透露該 Email 是否存在，僅處理格式/流量/網路錯誤
      if (code === 'auth/user-not-found') {
        return;
      }
      if (code === 'auth/invalid-email' || code === 'auth/too-many-requests' || code === 'auth/network-request-failed') {
        const mapped = mapFirebaseAuthError(err) || '寄送失敗，請稍後再試';
        throw new Error(mapped);
      }
    }
  }, []);

  const recheckUserStatus = useCallback(async () => {
    if (!firebaseUser || isRechecking) return;
    setIsRechecking(true);
    setRecheckNotice(null);
    try {
      const freshProfile = await fetchUserProfile(firebaseUser.uid);
      if (!freshProfile) {
        const ensured = await ensureUserProfileOnLogin(firebaseUser);
        if (ensured.kind === 'signup-closed') {
          setAuthGateState('signup-closed');
          return;
        }
        setUserProfile(ensured.profile);
        setAuthGateState(resolveGateFromProfile(ensured.profile));
        if (ensured.profile.status === 'pending') {
          setRecheckNotice('目前仍為待審核狀態，請稍後再按一次檢查。');
        }
        return;
      }

      const resolvedProfile =
        freshProfile.status === 'pending'
          ? await tryAutoApprovePendingUser(firebaseUser, freshProfile)
          : freshProfile;

      setUserProfile(resolvedProfile);
      const nextGate = resolveGateFromProfile(resolvedProfile);
      setAuthGateState(nextGate);
      if (nextGate === 'pending') {
        setRecheckNotice('目前仍為待審核狀態，請稍後再按一次檢查。');
      }
    } catch (err) {
      console.error('Failed to recheck user status:', err);
      setRecheckNotice('檢查失敗，請確認網路連線後再試。');
    } finally {
      setIsRechecking(false);
    }
  }, [firebaseUser, isRechecking]);

  const signOutUser = useCallback(async () => {
    const currentUid = firebaseUser?.uid;
    clearCachedUserProfile(currentUid);
    clearAllCachedUserProfiles();
    await clearAllTripCaches();
    setUserProfile(null);
    setAuthError(null);
    setRecheckNotice(null);
    await signOut(auth);
  }, [firebaseUser?.uid]);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const incrementLocalTripsCreated = useCallback(() => {
    setUserProfile((prev) => {
      if (!prev) return prev;
      const updated: UserProfile = {
        ...prev,
        tripsCreated: (typeof prev.tripsCreated === 'number' ? prev.tripsCreated : 0) + 1,
      };
      setCachedUserProfile(updated);
      return updated;
    });
  }, []);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        userProfile,
        authGateState,
        authError,
        isRechecking,
        recheckNotice,
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        sendPasswordReset,
        recheckUserStatus,
        incrementLocalTripsCreated,
        signOutUser,
        clearAuthError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
