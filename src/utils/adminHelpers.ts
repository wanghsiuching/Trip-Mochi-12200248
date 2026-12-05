import type { TripLimits } from '../../types';
import { DEFAULT_APP_CONFIG, isLegacyTrip, isTripExpired, parseTimestampMillis } from './tripLimits';

export interface AdminTripSummary {
  id: string;
  name: string;
  ownerUid: string | null;
  memberUids: string[];
  memberCount: number;
  dayCount: number;
  limits: TripLimits;
  claimedFromLegacy: boolean;
  createdAt?: unknown;
}

export type AdminTripFilter = 'all' | 'legacy' | 'restricted';

export function mapRawTripToAdminSummary(id: string, raw: Record<string, unknown>): AdminTripSummary {
  const ownerUid =
    typeof raw.ownerUid === 'string' && raw.ownerUid.trim().length > 0 ? raw.ownerUid.trim() : null;
  const memberUids = Array.isArray(raw.memberUids)
    ? raw.memberUids.filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
    : ownerUid
    ? [ownerUid]
    : [];
  const rawLimits = raw.limits && typeof raw.limits === 'object' ? (raw.limits as Record<string, unknown>) : {};
  const limits: TripLimits = {
    maxDays:
      typeof rawLimits.maxDays === 'number' && rawLimits.maxDays > 0
        ? Math.floor(rawLimits.maxDays)
        : DEFAULT_APP_CONFIG.defaultMaxDays,
    maxMembers:
      typeof rawLimits.maxMembers === 'number' && rawLimits.maxMembers > 0
        ? Math.floor(rawLimits.maxMembers)
        : DEFAULT_APP_CONFIG.defaultMaxMembers,
    expiresAt: rawLimits.expiresAt ?? null,
    locked: Boolean(rawLimits.locked),
  };

  const dayCount =
    typeof raw.dayCount === 'number' && raw.dayCount >= 0
      ? raw.dayCount
      : Array.isArray(raw.tripDays)
      ? raw.tripDays.length
      : 0;

  const memberCount =
    typeof raw.memberCount === 'number' && raw.memberCount >= 0
      ? raw.memberCount
      : memberUids.length;

  return {
    id,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : '未命名行程',
    ownerUid,
    memberUids,
    memberCount,
    dayCount,
    limits,
    claimedFromLegacy: Boolean(raw.claimedFromLegacy),
    createdAt: raw.createdAt,
  };
}

export function filterAdminTrips(
  trips: AdminTripSummary[],
  filter: AdminTripFilter,
  nowMs: number = Date.now()
): AdminTripSummary[] {
  if (filter === 'legacy') {
    return trips.filter((t) => isLegacyTrip({ ownerUid: t.ownerUid }));
  }
  if (filter === 'restricted') {
    return trips.filter((t) => t.limits.locked || isTripExpired(t.limits, nowMs));
  }
  return trips;
}

export function formatDateInputValue(value: unknown): string {
  const ms = parseTimestampMillis(value);
  if (ms === null) return '';
  const d = new Date(ms);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseDateInputToEndOfDay(dateStr: string): Date | null {
  const trimmed = dateStr.trim();
  if (!trimmed) return null;
  const parts = trimmed.split('-').map((p) => parseInt(p, 10));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const [year, month, day] = parts;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return new Date(year, month - 1, day, 23, 59, 59, 999);
}

export function computeAssignedOwnerFields(
  rawTrip: Record<string, unknown>,
  newOwnerUid: string,
  fallbackLimits: TripLimits,
  keepExistingMembers = true
): {
  previousOwnerUid: string | null;
  memberUids: string[];
  memberCount: number;
  dayCount: number;
  limits: TripLimits;
  isLegacyClaim: boolean;
} {
  const previousOwnerUid =
    typeof rawTrip.ownerUid === 'string' && rawTrip.ownerUid.trim() ? rawTrip.ownerUid.trim() : null;
  const existingMembers = Array.isArray(rawTrip.memberUids)
    ? rawTrip.memberUids.filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
    : [];

  const memberSet = new Set<string>(keepExistingMembers ? existingMembers : []);
  if (keepExistingMembers && previousOwnerUid) {
    memberSet.add(previousOwnerUid);
  }
  memberSet.add(newOwnerUid);
  const memberUids = Array.from(memberSet);

  const dayCount =
    typeof rawTrip.dayCount === 'number' && rawTrip.dayCount > 0
      ? rawTrip.dayCount
      : Array.isArray(rawTrip.tripDays) && rawTrip.tripDays.length > 0
      ? rawTrip.tripDays.length
      : 1;

  const hasLimits = rawTrip.limits && typeof rawTrip.limits === 'object';
  const limits: TripLimits = hasLimits
    ? {
        maxDays:
          typeof (rawTrip.limits as Record<string, unknown>).maxDays === 'number'
            ? Number((rawTrip.limits as Record<string, unknown>).maxDays)
            : fallbackLimits.maxDays,
        maxMembers:
          typeof (rawTrip.limits as Record<string, unknown>).maxMembers === 'number'
            ? Number((rawTrip.limits as Record<string, unknown>).maxMembers)
            : fallbackLimits.maxMembers,
        expiresAt: (rawTrip.limits as Record<string, unknown>).expiresAt ?? null,
        locked: Boolean((rawTrip.limits as Record<string, unknown>).locked),
      }
    : fallbackLimits;

  return {
    previousOwnerUid,
    memberUids,
    memberCount: memberUids.length,
    dayCount,
    limits,
    isLegacyClaim: !previousOwnerUid,
  };
}
