import type { SavedTrip } from '../../types';

export const NOT_TRIP_MEMBER_MESSAGE =
  '你還不是這個行程的成員，請向行程擁有者索取 8 碼邀請碼';

export const OFFLINE_CACHE_READONLY_MESSAGE =
  '目前離線，顯示的是上次儲存的內容（僅供查看）';

export const TRIP_PERMISSION_REVOKED_MESSAGE =
  '你已經沒有這個行程的權限';

export interface TripAccessSummary {
  ownerUid?: string | null;
  memberUids?: unknown;
  error?: unknown;
  code?: unknown;
  status?: unknown;
}

export interface CanOpenTripResult {
  allowed: boolean;
  reason?: 'unauthenticated' | 'not-member' | 'permission-denied' | 'missing-summary';
  message?: string;
}

function getErrorCodeAndMessage(err: unknown): { code: string; message: string } {
  if (!err || typeof err !== 'object') {
    return { code: '', message: typeof err === 'string' ? err.toLowerCase() : '' };
  }
  const obj = err as { code?: unknown; error?: unknown; message?: unknown };
  const rawCode = obj.code ?? obj.error ?? '';
  const code = String(rawCode).toLowerCase().replace(/^firestore\//, '');
  const message =
    err instanceof Error
      ? err.message.toLowerCase()
      : typeof obj.message === 'string'
      ? obj.message.toLowerCase()
      : '';
  return { code, message };
}

export function isPermissionOrNotFoundError(err: unknown): boolean {
  const { code, message } = getErrorCodeAndMessage(err);
  return (
    code === 'permission-denied' ||
    code === 'not-found' ||
    message.includes('missing or insufficient permissions') ||
    message.includes('permission-denied') ||
    message.includes('not-found') ||
    message.includes('找不到此行程') ||
    message.includes('還不是這個行程的成員')
  );
}

export function isNetworkOrOfflineError(err: unknown): boolean {
  // Never misclassify permission-denied / not-found as offline
  if (isPermissionOrNotFoundError(err)) return false;

  const { code, message } = getErrorCodeAndMessage(err);
  if (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'network-request-failed'
  ) {
    return true;
  }

  if (
    message.includes('offline') ||
    message.includes('network') ||
    message.includes('failed to fetch') ||
    message.includes('load failed') ||
    message.includes('could not reach cloud firestore')
  ) {
    return true;
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }

  return false;
}

/**
 * Verifies whether `uid` is permitted to open a trip based on its summary doc.
 * Allowed if `isSuperAdmin === true` (and doc exists without error), or `uid === ownerUid`,
 * or `uid` is included in `memberUids`.
 */
export function canOpenTrip(
  summary: TripAccessSummary | null | undefined,
  uid?: string | null,
  isSuperAdmin = false
): CanOpenTripResult {
  const cleanUid = typeof uid === 'string' ? uid.trim() : '';
  if (!cleanUid) {
    return {
      allowed: false,
      reason: 'unauthenticated',
      message: NOT_TRIP_MEMBER_MESSAGE,
    };
  }

  if (!summary || typeof summary !== 'object') {
    return {
      allowed: false,
      reason: 'missing-summary',
      message: NOT_TRIP_MEMBER_MESSAGE,
    };
  }

  if (isPermissionOrNotFoundError(summary)) {
    return {
      allowed: false,
      reason: 'permission-denied',
      message: NOT_TRIP_MEMBER_MESSAGE,
    };
  }

  if (isSuperAdmin) {
    return { allowed: true };
  }

  const ownerUid =
    typeof summary.ownerUid === 'string' ? summary.ownerUid.trim() : '';
  if (ownerUid && ownerUid === cleanUid) {
    return { allowed: true };
  }

  if (Array.isArray(summary.memberUids)) {
    const isMember = summary.memberUids.some(
      (member) => typeof member === 'string' && member.trim() === cleanUid
    );
    if (isMember) {
      return { allowed: true };
    }
  }

  return {
    allowed: false,
    reason: 'not-member',
    message: NOT_TRIP_MEMBER_MESSAGE,
  };
}

export function deduplicateSavedTrips(trips: SavedTrip[]): SavedTrip[] {
  const seen = new Set<string>();
  const unique: SavedTrip[] = [];
  for (const trip of trips) {
    if (trip && trip.id && !seen.has(trip.id)) {
      seen.add(trip.id);
      unique.push(trip);
    }
  }
  return unique;
}
