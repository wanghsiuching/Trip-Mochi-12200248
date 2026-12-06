import type { AppConfig, TripLimits, TripMeta, UserProfile } from '../../types';

export const DEFAULT_APP_CONFIG: AppConfig = {
  defaultMaxDays: 14,
  defaultMaxMembers: 10,
  defaultValidDays: 90,
  defaultTripQuota: 1,
  allowSignup: true,
};

export function normalizeAppConfig(raw?: Record<string, unknown> | null): AppConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_APP_CONFIG };
  }
  const toPositiveInt = (val: unknown, fallback: number, allowZero = false): number => {
    if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
    const rounded = Math.floor(val);
    if (allowZero) return rounded >= 0 ? rounded : fallback;
    return rounded >= 1 ? rounded : fallback;
  };

  return {
    defaultMaxDays: toPositiveInt(raw.defaultMaxDays, DEFAULT_APP_CONFIG.defaultMaxDays),
    defaultMaxMembers: toPositiveInt(raw.defaultMaxMembers, DEFAULT_APP_CONFIG.defaultMaxMembers),
    defaultValidDays: toPositiveInt(raw.defaultValidDays, DEFAULT_APP_CONFIG.defaultValidDays, true),
    defaultTripQuota: toPositiveInt(raw.defaultTripQuota, DEFAULT_APP_CONFIG.defaultTripQuota, true),
    allowSignup: raw.allowSignup !== false,
  };
}

export function parseTimestampMillis(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof value === 'string') {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof value === 'object') {
    const obj = value as { toMillis?: () => number; seconds?: number; nanoseconds?: number };
    if (typeof obj.toMillis === 'function') {
      const ms = obj.toMillis();
      return Number.isFinite(ms) ? ms : null;
    }
    if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds)) {
      const ns = typeof obj.nanoseconds === 'number' && Number.isFinite(obj.nanoseconds) ? obj.nanoseconds : 0;
      return obj.seconds * 1000 + Math.floor(ns / 1_000_000);
    }
  }
  return null;
}

export function computeDefaultTripLimits(
  config: AppConfig,
  nowMs: number = Date.now()
): {
  maxDays: number;
  maxMembers: number;
  expiresAtDate: Date | null;
  locked: boolean;
} {
  const validDays = typeof config.defaultValidDays === 'number' && config.defaultValidDays > 0
    ? Math.floor(config.defaultValidDays)
    : 0;
  const expiresAtDate = validDays > 0
    ? new Date(nowMs + validDays * 24 * 60 * 60 * 1000)
    : null;

  return {
    maxDays: config.defaultMaxDays > 0 ? Math.floor(config.defaultMaxDays) : DEFAULT_APP_CONFIG.defaultMaxDays,
    maxMembers: config.defaultMaxMembers > 0 ? Math.floor(config.defaultMaxMembers) : DEFAULT_APP_CONFIG.defaultMaxMembers,
    expiresAtDate,
    locked: false,
  };
}

export function isLegacyTrip(tripData: { ownerUid?: unknown } | null | undefined): boolean {
  if (!tripData || typeof tripData !== 'object') return false;
  return typeof tripData.ownerUid !== 'string' || tripData.ownerUid.trim().length === 0;
}

export function isTripExpired(limits: TripLimits | null | undefined, nowMs: number = Date.now()): boolean {
  if (!limits || !limits.expiresAt) return false;
  const expMs = parseTimestampMillis(limits.expiresAt);
  if (expMs === null) return false;
  return nowMs >= expMs;
}

export function isTripReadOnly(
  tripData: { limits?: TripLimits | null } | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!tripData?.limits) return false;
  return Boolean(tripData.limits.locked) || isTripExpired(tripData.limits, nowMs);
}

export function extractTripMeta(data: Record<string, unknown> | null | undefined): TripMeta | null {
  if (!data || typeof data !== 'object') return null;
  const ownerUid = typeof data.ownerUid === 'string' && data.ownerUid.trim() ? data.ownerUid.trim() : undefined;
  const memberUids = Array.isArray(data.memberUids)
    ? data.memberUids.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
    : undefined;
  const memberCount = typeof data.memberCount === 'number' ? data.memberCount : undefined;
  const dayCount =
    typeof data.dayCount === 'number'
      ? data.dayCount
      : Array.isArray(data.tripDays)
      ? data.tripDays.length
      : undefined;

  let limits: TripLimits | undefined;
  if (data.limits && typeof data.limits === 'object') {
    const rawLimits = data.limits as Record<string, unknown>;
    limits = {
      maxDays: typeof rawLimits.maxDays === 'number' ? rawLimits.maxDays : DEFAULT_APP_CONFIG.defaultMaxDays,
      maxMembers: typeof rawLimits.maxMembers === 'number' ? rawLimits.maxMembers : DEFAULT_APP_CONFIG.defaultMaxMembers,
      expiresAt: rawLimits.expiresAt ?? null,
      locked: Boolean(rawLimits.locked),
    };
  }

  return {
    ownerUid,
    memberUids,
    memberCount,
    dayCount,
    limits,
    claimedFromLegacy: Boolean(data.claimedFromLegacy),
  };
}

export function canUserCreateTrip(
  profile: UserProfile | null | undefined,
  isSuperAdmin = false
): {
  allowed: boolean;
  reason?: string;
} {
  if (!profile) {
    return { allowed: false, reason: '尚未取得帳號資訊，請重新整理後再試' };
  }
  if (isSuperAdmin) {
    return { allowed: true };
  }
  if (profile.status !== 'active') {
    return { allowed: false, reason: '帳號尚未啟用，無法建立新行程' };
  }
  const quota = typeof profile.tripQuota === 'number' ? profile.tripQuota : 0;
  const created = typeof profile.tripsCreated === 'number' ? profile.tripsCreated : 0;
  if (created >= quota) {
    return {
      allowed: false,
      reason: `已達可建立行程上限（目前 ${created} / ${quota}），請聯絡管理員調整額度`,
    };
  }
  return { allowed: true };
}

export function canAddTripDay(
  currentDayCount: number,
  limits?: TripLimits | null
): { allowed: boolean; reason?: string } {
  if (!limits) return { allowed: true };
  if (limits.locked) {
    return { allowed: false, reason: '此行程已鎖定為唯讀，無法新增天數' };
  }
  if (isTripExpired(limits)) {
    return { allowed: false, reason: '此行程已到期為唯讀，無法新增天數' };
  }
  if (typeof limits.maxDays === 'number' && limits.maxDays > 0 && currentDayCount >= limits.maxDays) {
    return {
      allowed: false,
      reason: `此行程已達天數上限（最多 ${limits.maxDays} 天）`,
    };
  }
  return { allowed: true };
}

export const INVITE_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function generateInviteCode(length = 8): string {
  let code = '';
  for (let i = 0; i < length; i++) {
    code += INVITE_CODE_ALPHABET.charAt(Math.floor(Math.random() * INVITE_CODE_ALPHABET.length));
  }
  return code;
}

export function normalizeInviteCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function isEightCharInviteCode(raw: string): boolean {
  return normalizeInviteCode(raw).length === 8;
}

export interface RemainingDaysInfo {
  label: string;
  tone: 'ok' | 'warn' | 'danger' | 'unlimited';
  daysLeft: number | null;
  isExpired: boolean;
}

export function getRemainingDaysInfo(
  limits?: TripLimits | null,
  nowMs: number = Date.now()
): RemainingDaysInfo {
  if (!limits) {
    return { label: '不限期', tone: 'unlimited', daysLeft: null, isExpired: false };
  }
  if (limits.locked) {
    return { label: '已鎖定唯讀', tone: 'danger', daysLeft: 0, isExpired: isTripExpired(limits, nowMs) };
  }
  if (!limits.expiresAt) {
    return { label: '不限期', tone: 'unlimited', daysLeft: null, isExpired: false };
  }
  const expMs = parseTimestampMillis(limits.expiresAt);
  if (expMs === null) {
    return { label: '不限期', tone: 'unlimited', daysLeft: null, isExpired: false };
  }
  const diffMs = expMs - nowMs;
  if (diffMs <= 0) {
    return { label: '已到期', tone: 'danger', daysLeft: 0, isExpired: true };
  }
  const daysLeft = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
  if (daysLeft <= 1) {
    return { label: '今日到期', tone: 'warn', daysLeft: 1, isExpired: false };
  }
  if (daysLeft <= 3) {
    return { label: `剩 ${daysLeft} 天`, tone: 'warn', daysLeft, isExpired: false };
  }
  return { label: `剩 ${daysLeft} 天`, tone: 'ok', daysLeft, isExpired: false };
}

export interface TripReadOnlyReason {
  reason: 'locked' | 'expired';
  title: string;
  description: string;
}

export function getTripReadOnlyReason(
  limits?: TripLimits | null,
  nowMs: number = Date.now()
): TripReadOnlyReason | null {
  if (!limits) return null;
  if (limits.locked) {
    return {
      reason: 'locked',
      title: '此行程已鎖定為唯讀模式',
      description: '管理員已鎖定此行程，無法進行新增、修改或刪除；您仍可完整瀏覽與匯出 JSON／PDF。',
    };
  }
  if (isTripExpired(limits, nowMs)) {
    return {
      reason: 'expired',
      title: '此行程已到期（唯讀模式）',
      description: '行程授權期間已結束，已自動轉為唯讀狀態；您仍可完整瀏覽與匯出 JSON／PDF。',
    };
  }
  return null;
}

export function formatTripErrorMessage(err: unknown, fallback = '操作失敗，請稍後再試'): string {
  if (!err) return fallback;
  const rawCode = typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  const code = rawCode.replace(/^firestore\//, '');
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && 'message' in err
      ? String((err as { message?: unknown }).message || '')
      : '';
  const lower = msg.toLowerCase();

  if (
    code === 'permission-denied' ||
    lower.includes('missing or insufficient permissions') ||
    lower.includes('permission-denied')
  ) {
    return '權限不足，或此行程已達人數／天數上限、已到期鎖定為唯讀';
  }
  if (code === 'unauthenticated') {
    return '登入狀態已過期，請重新登入後再試';
  }
  if (code === 'not-found') {
    return '找不到指定的資料或行程';
  }
  if (code === 'already-exists') {
    return '資料已存在，請勿重複送出';
  }
  if (code === 'failed-precondition') {
    return '資料狀態不符合操作條件，請重新整理後再試';
  }
  if (code === 'resource-exhausted') {
    return '目前寫入過於頻繁，請稍候再試';
  }
  if (code === 'unavailable' || code === 'deadline-exceeded') {
    return '網路連線不穩定或服務暫時無法使用，請稍後再試';
  }
  return msg || fallback;
}
