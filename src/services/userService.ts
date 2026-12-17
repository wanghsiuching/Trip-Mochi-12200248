import { User } from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc, serverTimestamp, Timestamp } from 'firebase/firestore';
import { db } from '../../firebase';
import { AppConfig, AuthProviderType, UserProfile } from '../../types';
import { DEFAULT_APP_CONFIG, normalizeAppConfig, parseTimestampMillis } from '../utils/tripLimits';
import { decideSignupStatus, resolveSignupProvider } from '../../utils/signupPolicy';

const USER_PROFILE_CACHE_PREFIX = 'trip_mochi_user_profile_v1_';
const APP_CONFIG_TTL_MS = 60_000;
let cachedAppConfig: AppConfig | null = null;
let cachedAppConfigAt = 0;
let pendingAppConfigPromise: Promise<AppConfig> | null = null;

export function getCachedUserProfile(uid: string): UserProfile | null {
  if (typeof window === 'undefined' || !uid) return null;
  try {
    const raw = window.localStorage.getItem(`${USER_PROFILE_CACHE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserProfile;
    if (!parsed || parsed.uid !== uid || !parsed.status) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function setCachedUserProfile(profile: UserProfile): void {
  if (typeof window === 'undefined' || !profile?.uid) return;
  try {
    const lastActiveMs = parseTimestampMillis(profile.lastActiveAt);
    const serializable: UserProfile = {
      uid: profile.uid,
      email: profile.email,
      displayName: profile.displayName,
      status: profile.status,
      tripQuota: profile.tripQuota,
      tripsCreated: profile.tripsCreated,
      provider: profile.provider,
      ...(typeof profile.approvedBy === 'string' && profile.approvedBy.trim()
        ? { approvedBy: profile.approvedBy.trim() }
        : {}),
      ...(profile.note ? { note: profile.note } : {}),
      ...(lastActiveMs !== null
        ? {
            lastActiveAt: {
              seconds: Math.floor(lastActiveMs / 1000),
              nanoseconds: (lastActiveMs % 1000) * 1_000_000,
            },
          }
        : {}),
    };
    window.localStorage.setItem(
      `${USER_PROFILE_CACHE_PREFIX}${profile.uid}`,
      JSON.stringify(serializable)
    );
  } catch {
    // Ignore storage quota issues
  }
}

export function clearCachedUserProfile(uid?: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (uid) {
      window.localStorage.removeItem(`${USER_PROFILE_CACHE_PREFIX}${uid}`);
    }
  } catch {
    // Ignore
  }
}

export function clearAllCachedUserProfiles(): void {
  if (typeof window === 'undefined') return;
  try {
    for (let i = window.localStorage.length - 1; i >= 0; i--) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(USER_PROFILE_CACHE_PREFIX)) {
        window.localStorage.removeItem(k);
      }
    }
  } catch {
    // Ignore
  }
}

export function inferAuthProvider(user: Pick<User, 'providerData'>): AuthProviderType {
  const isGoogle = user.providerData?.some((p) => p?.providerId === 'google.com');
  return isGoogle ? 'google' : 'password';
}

export function getInitials(displayName?: string | null, email?: string | null): string {
  const source = (displayName || email || 'TM').trim();
  if (!source) return 'TM';
  const clean = source.split('@')[0].trim();
  if (!clean) return 'TM';
  return clean.slice(0, 2).toUpperCase();
}

export async function fetchAppConfig(forceRefresh = false): Promise<AppConfig> {
  const now = Date.now();
  if (!forceRefresh && cachedAppConfig && now - cachedAppConfigAt < APP_CONFIG_TTL_MS) {
    return cachedAppConfig;
  }
  if (!forceRefresh && pendingAppConfigPromise) {
    return pendingAppConfigPromise;
  }
  const requestPromise = (async () => {
    try {
      const configSnap = await getDoc(doc(db, 'config', 'app'));
      const normalized = configSnap.exists()
        ? normalizeAppConfig(configSnap.data() as Record<string, unknown>)
        : { ...DEFAULT_APP_CONFIG };
      cachedAppConfig = normalized;
      cachedAppConfigAt = Date.now();
      return normalized;
    } catch {
      return cachedAppConfig || { ...DEFAULT_APP_CONFIG };
    } finally {
      pendingAppConfigPromise = null;
    }
  })();
  pendingAppConfigPromise = requestPromise;
  return requestPromise;
}

export async function fetchAppSignupConfig(forceRefresh = false): Promise<{
  allowSignup: boolean;
  autoApproveGoogle: boolean;
  autoApproveEmail: boolean;
  defaultTripQuota: number;
}> {
  const config = await fetchAppConfig(forceRefresh);
  return {
    allowSignup: config.allowSignup !== false,
    autoApproveGoogle: config.autoApproveGoogle === true,
    autoApproveEmail: config.autoApproveEmail === true,
    defaultTripQuota:
      typeof config.defaultTripQuota === 'number' && config.defaultTripQuota >= 0
        ? config.defaultTripQuota
        : 0,
  };
}

function isPermissionDeniedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code =
    'code' in err ? String((err as { code?: unknown }).code || '').replace(/^firestore\//, '') : '';
  const msg =
    err instanceof Error
      ? err.message.toLowerCase()
      : 'message' in err
      ? String((err as { message?: unknown }).message || '').toLowerCase()
      : '';
  return (
    code === 'permission-denied' ||
    msg.includes('permission-denied') ||
    msg.includes('missing or insufficient permissions')
  );
}

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  const userRef = doc(db, 'users', uid);
  const snap = await getDoc(userRef);
  if (!snap.exists()) return null;

  const data = snap.data();
  const profile: UserProfile = {
    uid,
    email: typeof data.email === 'string' ? data.email : '',
    displayName: typeof data.displayName === 'string' && data.displayName.trim()
      ? data.displayName
      : (typeof data.email === 'string' && data.email ? data.email.split('@')[0] : '旅伴'),
    status: data.status === 'active' || data.status === 'disabled' ? data.status : 'pending',
    tripQuota: typeof data.tripQuota === 'number' && data.tripQuota >= 0 ? data.tripQuota : 0,
    tripsCreated: typeof data.tripsCreated === 'number' && data.tripsCreated >= 0 ? data.tripsCreated : 0,
    provider: data.provider === 'google' ? 'google' : 'password',
    ...(typeof data.approvedBy === 'string' && data.approvedBy.trim()
      ? { approvedBy: data.approvedBy.trim() }
      : {}),
    ...(typeof data.note === 'string' ? { note: data.note } : {}),
    createdAt: data.createdAt,
    ...(data.lastActiveAt !== undefined ? { lastActiveAt: data.lastActiveAt } : {}),
  };
  setCachedUserProfile(profile);
  return profile;
}

export const LAST_ACTIVE_THROTTLE_MS = 12 * 60 * 60 * 1000;

export async function touchLastActive(
  profile: UserProfile,
  nowMs: number = Date.now()
): Promise<UserProfile | null> {
  if (!profile?.uid) return null;
  if (profile.status !== 'active' && profile.status !== 'pending') {
    return null;
  }

  const lastActiveMs = parseTimestampMillis(profile.lastActiveAt);
  if (lastActiveMs !== null && nowMs - lastActiveMs < LAST_ACTIVE_THROTTLE_MS) {
    return null;
  }

  try {
    await updateDoc(doc(db, 'users', profile.uid), {
      lastActiveAt: serverTimestamp(),
    });
    const updated: UserProfile = {
      ...profile,
      lastActiveAt: Timestamp.now(),
    };
    setCachedUserProfile(updated);
    return updated;
  } catch (err) {
    console.warn('[TripMochi] Failed to update lastActiveAt:', err);
    return null;
  }
}

export async function tryAutoApprovePendingUser(
  user: User,
  profile: UserProfile
): Promise<UserProfile> {
  // 僅針對 pending 嘗試自動核准；disabled 或 active 絕不更動
  if (profile.status !== 'pending') {
    return profile;
  }

  try {
    const signupConfig = await fetchAppSignupConfig(true);
    const signupProvider = resolveSignupProvider(user);
    const decision = decideSignupStatus({
      autoApproveGoogle: signupConfig.autoApproveGoogle,
      autoApproveEmail: signupConfig.autoApproveEmail,
      provider: signupProvider,
    });
    if (decision !== 'active') {
      return profile;
    }

    await updateDoc(doc(db, 'users', user.uid), {
      status: 'active',
      approvedBy: 'auto',
    });

    const updatedProfile: UserProfile = {
      ...profile,
      status: 'active',
      approvedBy: 'auto',
    };
    setCachedUserProfile(updatedProfile);
    return updatedProfile;
  } catch {
    // 若寫入被規則拒絕或其他失敗，維持 pending，不顯示錯誤
    return profile;
  }
}

export type EnsureProfileResult =
  | { kind: 'profile'; profile: UserProfile }
  | { kind: 'signup-closed' };

export async function ensureUserProfileOnLogin(user: User): Promise<EnsureProfileResult> {
  const existing = await fetchUserProfile(user.uid);
  if (existing) {
    const resolved = await tryAutoApprovePendingUser(user, existing);
    return { kind: 'profile', profile: resolved };
  }

  const signupConfig = await fetchAppSignupConfig(true);
  if (!signupConfig.allowSignup) {
    return { kind: 'signup-closed' };
  }

  const provider = inferAuthProvider(user);
  const signupProvider = resolveSignupProvider(user);
  const decision = decideSignupStatus({
    autoApproveGoogle: signupConfig.autoApproveGoogle,
    autoApproveEmail: signupConfig.autoApproveEmail,
    provider: signupProvider,
  });

  const email = user.email || '';
  const displayName =
    (user.displayName && user.displayName.trim()) ||
    (email ? email.split('@')[0] : '旅伴');

  const writePendingDoc = async (quota: number): Promise<EnsureProfileResult> => {
    const pendingPayload = {
      uid: user.uid,
      email,
      displayName,
      status: 'pending' as const,
      tripQuota: quota,
      tripsCreated: 0,
      provider,
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'users', user.uid), pendingPayload);
    const createdProfile: UserProfile = {
      uid: user.uid,
      email,
      displayName,
      status: 'pending',
      tripQuota: quota,
      tripsCreated: 0,
      provider,
      createdAt: Timestamp.now(),
    };
    setCachedUserProfile(createdProfile);
    return { kind: 'profile', profile: createdProfile };
  };

  if (decision === 'active') {
    const activePayload = {
      uid: user.uid,
      email,
      displayName,
      status: 'active' as const,
      approvedBy: 'auto' as const,
      tripQuota: signupConfig.defaultTripQuota,
      tripsCreated: 0,
      provider,
      createdAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'users', user.uid), activePayload);
      const createdProfile: UserProfile = {
        uid: user.uid,
        email,
        displayName,
        status: 'active',
        approvedBy: 'auto',
        tripQuota: signupConfig.defaultTripQuota,
        tripsCreated: 0,
        provider,
        createdAt: Timestamp.now(),
      };
      setCachedUserProfile(createdProfile);
      return { kind: 'profile', profile: createdProfile };
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        const latestConfig = await fetchAppSignupConfig(true);
        if (!latestConfig.allowSignup) {
          return { kind: 'signup-closed' };
        }
        return writePendingDoc(latestConfig.defaultTripQuota);
      }
      throw err;
    }
  }

  return writePendingDoc(signupConfig.defaultTripQuota);
}

export function mapFirebaseAuthError(errorOrCode: unknown): string | null {
  let code = '';
  if (typeof errorOrCode === 'string') {
    code = errorOrCode;
  } else if (errorOrCode && typeof errorOrCode === 'object' && 'code' in errorOrCode) {
    code = String((errorOrCode as { code?: unknown }).code || '');
  }

  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return null;
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email 或密碼不正確';
    case 'auth/email-already-in-use':
      return '這個 Email 已經註冊過';
    case 'auth/weak-password':
      return '密碼至少需要 6 個字元';
    case 'auth/too-many-requests':
      return '嘗試次數過多，請稍後再試';
    case 'auth/account-exists-with-different-credential':
      return '這個 Email 已用其他登入方式註冊，請改用原本的方式登入';
    case 'auth/invalid-email':
      return '請輸入正確的 Email 格式';
    case 'auth/network-request-failed':
      return '網路連線異常，請確認網路後再試';
    case 'auth/unauthorized-domain':
      return '此網域尚未加入 Firebase Authentication 已授權網域';
    default:
      return '登入失敗，請稍後再試';
  }
}
