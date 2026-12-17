import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type QueryConstraint,
  type QueryDocumentSnapshot,
  type UpdateData,
} from 'firebase/firestore';
import { db } from '../../firebase';
import type { AppConfig, TripInvite, TripLimits, UserProfile, UserStatus } from '../../types';
import { fetchAppConfig } from './userService';
import { computeDefaultTripLimits, formatTripErrorMessage, normalizeAppConfig } from '../utils/tripLimits';
import {
  computeAssignedOwnerFields,
  mapRawTripToAdminSummary,
  type AdminTripSummary,
} from '../utils/adminHelpers';
import { ADMIN_UID } from '../constants/admin';
import {
  chunkArray,
  formatHourRangeLabel,
  formatLocalDateKey,
  getLocalDayRange,
  getLocalHourRange,
  MAX_ADMIN_GROUP_LOAD_ALL,
  sanitizeBatchTargetUids,
} from '../utils/adminUserGroups';

export const ADMIN_PAGE_SIZE = 25;
export const ADMIN_USERS_PAGE_SIZE = 50;
export const BATCH_WRITE_CHUNK_SIZE = 400;

export interface MissingFirestoreIndex {
  label: string;
  url: string | null;
}

export class FirestoreIndexRequiredError extends Error {
  readonly indexUrl: string | null;
  constructor(indexUrl: string | null = null) {
    super('需要建立索引，請查看主控台');
    this.name = 'FirestoreIndexRequiredError';
    this.indexUrl = indexUrl;
  }
}

export function extractFirestoreIndexUrl(err: unknown): string | null {
  if (!err || typeof err !== 'object') return null;
  const msg =
    err instanceof Error
      ? err.message
      : 'message' in err
      ? String((err as { message?: unknown }).message || '')
      : '';
  const match = msg.match(/https:\/\/console\.firebase\.google\.com\/[^\s"'<>]+/);
  return match ? match[0] : null;
}

export function isFirestoreIndexError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  if (err instanceof FirestoreIndexRequiredError) return true;
  const rawCode =
    'code' in err ? String((err as { code?: unknown }).code || '') : '';
  const code = rawCode.replace(/^firestore\//, '');
  const msg =
    err instanceof Error
      ? err.message
      : 'message' in err
      ? String((err as { message?: unknown }).message || '')
      : '';
  const lower = msg.toLowerCase();
  return (
    code === 'failed-precondition' ||
    lower.includes('requires an index') ||
    lower.includes('create_composite')
  );
}

function formatAdminError(err: unknown, fallback: string): string {
  const rawCode =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  const code = rawCode.replace(/^firestore\//, '');
  const msg =
    err instanceof Error
      ? err.message
      : err && typeof err === 'object' && 'message' in err
      ? String((err as { message?: unknown }).message || '')
      : '';
  const lower = msg.toLowerCase();
  if (isFirestoreIndexError(err)) {
    console.warn('[TripMochi Admin] Firestore 查詢需要建立複合索引：', err);
    return '需要建立索引，請查看主控台';
  }
  if (
    code === 'permission-denied' ||
    lower.includes('missing or insufficient permissions') ||
    lower.includes('permission-denied')
  ) {
    return `管理員權限驗證失敗（permission-denied）：請確認 Firebase Console 的 Firestore Rules 已將 ADMIN_UID_HERE 替換為「${ADMIN_UID}」並按下「發佈（Publish）」。`;
  }
  return formatTripErrorMessage(err, fallback);
}

function toAdminError(err: unknown, fallback: string): Error {
  if (isFirestoreIndexError(err)) {
    console.warn('[TripMochi Admin] Firestore 查詢需要建立複合索引：', err);
    return new FirestoreIndexRequiredError(extractFirestoreIndexUrl(err));
  }
  return new Error(formatAdminError(err, fallback));
}

export type AdminUserFilter = 'all' | 'pending' | 'active' | 'disabled';
export type AdminInviteFilter = 'all' | 'active' | 'inactive';

export interface PaginatedResult<T> {
  items: T[];
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}

function mapUserDoc(uid: string, data: Record<string, unknown>): UserProfile {
  const email = typeof data.email === 'string' ? data.email : '';
  const displayName =
    typeof data.displayName === 'string' && data.displayName.trim()
      ? data.displayName
      : email
      ? email.split('@')[0]
      : '旅伴';
  return {
    uid,
    email,
    displayName,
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
}

export async function fetchAdminUsersPage(
  filter: AdminUserFilter,
  cursor: QueryDocumentSnapshot<DocumentData> | null = null,
  pageSize: number = ADMIN_PAGE_SIZE
): Promise<PaginatedResult<UserProfile>> {
  try {
    const usersCol = collection(db, 'users');
    const q =
      filter === 'all'
        ? query(usersCol, orderBy('createdAt', 'desc'), ...(cursor ? [startAfter(cursor)] : []), limit(pageSize))
        : query(usersCol, where('status', '==', filter), ...(cursor ? [startAfter(cursor)] : []), limit(pageSize));

    const snap = await getDocs(q);
    const items = snap.docs.map((d) => mapUserDoc(d.id, d.data() as Record<string, unknown>));
    return {
      items,
      lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
      hasMore: snap.docs.length === pageSize,
    };
  } catch (err) {
    throw new Error(formatAdminError(err, '讀取使用者清單失敗'));
  }
}

export interface AdminUserContact {
  uid: string;
  email: string;
  displayName: string;
}

export async function fetchAdminUserContactsByUids(
  uids: string[]
): Promise<Record<string, AdminUserContact>> {
  const uniqueUids = Array.from(
    new Set(uids.map((u) => u.trim()).filter((u) => u.length > 0))
  ).slice(0, 50);

  if (uniqueUids.length === 0) return {};

  const entries = await Promise.all(
    uniqueUids.map(async (uid): Promise<[string, AdminUserContact]> => {
      try {
        const snap = await getDoc(doc(db, 'users', uid));
        if (!snap.exists()) {
          return [uid, { uid, email: '', displayName: '' }];
        }
        const data = snap.data() as Record<string, unknown>;
        const email = typeof data.email === 'string' ? data.email : '';
        const displayName =
          typeof data.displayName === 'string' && data.displayName.trim()
            ? data.displayName.trim()
            : email
            ? email.split('@')[0]
            : '';
        return [uid, { uid, email, displayName }];
      } catch {
        return [uid, { uid, email: '', displayName: '' }];
      }
    })
  );

  return Object.fromEntries(entries);
}

export async function updateAdminUser(
  uid: string,
  patch: { status?: UserStatus; tripQuota?: number; tripsCreated?: number; note?: string }
): Promise<void> {
  try {
    const payload: UpdateData<DocumentData> = {};
    if (patch.status) {
      payload.status = patch.status;
    }
    if (typeof patch.tripQuota === 'number' && Number.isFinite(patch.tripQuota)) {
      payload.tripQuota = Math.max(0, Math.floor(patch.tripQuota));
    }
    if (typeof patch.tripsCreated === 'number' && Number.isFinite(patch.tripsCreated)) {
      payload.tripsCreated = Math.max(0, Math.floor(patch.tripsCreated));
    }
    if (typeof patch.note === 'string') {
      payload.note = patch.note.trim();
    }
    if (Object.keys(payload).length === 0) return;
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (err) {
    throw new Error(formatAdminError(err, '更新帳號設定失敗'));
  }
}

export async function fetchAdminTripsPage(
  cursor: QueryDocumentSnapshot<DocumentData> | null = null,
  pageSize: number = ADMIN_PAGE_SIZE
): Promise<PaginatedResult<AdminTripSummary>> {
  try {
    const tripsCol = collection(db, 'trips');
    // Order by documentId() so legacy trips missing createdAt are always included without composite indexes
    const q = query(
      tripsCol,
      orderBy(documentId()),
      ...(cursor ? [startAfter(cursor)] : []),
      limit(pageSize)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => mapRawTripToAdminSummary(d.id, d.data() as Record<string, unknown>));
    return {
      items,
      lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
      hasMore: snap.docs.length === pageSize,
    };
  } catch (err) {
    throw new Error(formatAdminError(err, '讀取行程列表失敗'));
  }
}

export async function fetchAdminTripById(tripId: string): Promise<AdminTripSummary | null> {
  const cleanId = tripId.trim().toUpperCase();
  if (!cleanId) return null;
  try {
    const snap = await getDoc(doc(db, 'trips', cleanId));
    if (!snap.exists()) return null;
    return mapRawTripToAdminSummary(snap.id, snap.data() as Record<string, unknown>);
  } catch (err) {
    throw new Error(formatAdminError(err, '查詢指定行程失敗'));
  }
}

export async function updateAdminTripLimits(
  tripId: string,
  limits: {
    maxDays: number;
    maxMembers: number;
    expiresAtDate: Date | null;
    locked: boolean;
  }
): Promise<TripLimits> {
  const normalized: TripLimits = {
    maxDays: Math.max(1, Math.floor(limits.maxDays)),
    maxMembers: Math.max(1, Math.floor(limits.maxMembers)),
    expiresAt: limits.expiresAtDate ? Timestamp.fromDate(limits.expiresAtDate) : null,
    locked: Boolean(limits.locked),
  };
  try {
    await updateDoc(doc(db, 'trips', tripId), { limits: normalized });
    return normalized;
  } catch (err) {
    throw new Error(formatAdminError(err, '更新行程限制失敗'));
  }
}

export async function assignAdminTripOwner(
  tripId: string,
  targetUser: { uid: string; email?: string; displayName?: string },
  keepExistingMembers = true
): Promise<AdminTripSummary> {
  const cleanId = tripId.trim().toUpperCase();
  const targetUid = targetUser.uid.trim();
  if (!cleanId || !targetUid) {
    throw new Error('請輸入有效的行程代碼與擁有者 UID');
  }

  try {
    const tripRef = doc(db, 'trips', cleanId);
    const snap = await getDoc(tripRef);
    if (!snap.exists()) {
      throw new Error('找不到該行程');
    }
    const raw = snap.data() as Record<string, unknown>;
    const appCfg = await fetchAppConfig();
    const computed = computeDefaultTripLimits(appCfg);
    const fallbackLimits: TripLimits = {
      maxDays: computed.maxDays,
      maxMembers: computed.maxMembers,
      expiresAt: computed.expiresAtDate ? Timestamp.fromDate(computed.expiresAtDate) : null,
      locked: false,
    };

    const assigned = computeAssignedOwnerFields(raw, targetUid, fallbackLimits, keepExistingMembers);

    const batch = writeBatch(db);
    const updatePayload: UpdateData<DocumentData> = {
      ownerUid: targetUid,
      memberUids: assigned.memberUids,
      memberCount: assigned.memberCount,
      dayCount: assigned.dayCount,
      limits: assigned.limits,
    };
    batch.update(tripRef, updatePayload);

    batch.set(
      doc(db, 'trips', cleanId, 'tripMembers', targetUid),
      {
        uid: targetUid,
        email: targetUser.email || '',
        displayName: targetUser.displayName || targetUid.slice(0, 8),
        role: 'owner',
        joinedAt: serverTimestamp(),
      },
      { merge: true }
    );

    if (
      keepExistingMembers &&
      assigned.previousOwnerUid &&
      assigned.previousOwnerUid !== targetUid
    ) {
      batch.set(
        doc(db, 'trips', cleanId, 'tripMembers', assigned.previousOwnerUid),
        { role: 'member' },
        { merge: true }
      );
    }

    await batch.commit();

    return mapRawTripToAdminSummary(cleanId, {
      ...raw,
      ...(updatePayload as Record<string, unknown>),
    });
  } catch (err) {
    if (err instanceof Error && (err.message === '找不到該行程' || err.message.includes('有效的行程代碼'))) {
      throw err;
    }
    throw new Error(formatAdminError(err, '指派擁有者失敗'));
  }
}

export async function fetchAdminInvitesPage(
  filter: AdminInviteFilter,
  cursor: QueryDocumentSnapshot<DocumentData> | null = null,
  pageSize: number = ADMIN_PAGE_SIZE
): Promise<PaginatedResult<TripInvite>> {
  try {
    const invitesCol = collection(db, 'invites');
    const q =
      filter === 'all'
        ? query(invitesCol, orderBy('createdAt', 'desc'), ...(cursor ? [startAfter(cursor)] : []), limit(pageSize))
        : query(
            invitesCol,
            where('active', '==', filter === 'active'),
            ...(cursor ? [startAfter(cursor)] : []),
            limit(pageSize)
          );

    const snap = await getDocs(q);
    const items: TripInvite[] = snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        code: typeof data.code === 'string' ? data.code : d.id,
        tripId: typeof data.tripId === 'string' ? data.tripId : '',
        createdBy: typeof data.createdBy === 'string' ? data.createdBy : '',
        createdAt: data.createdAt,
        expiresAt: data.expiresAt ?? null,
        maxUses: typeof data.maxUses === 'number' ? data.maxUses : 1,
        usedCount: typeof data.usedCount === 'number' ? data.usedCount : 0,
        active: Boolean(data.active),
      };
    });

    return {
      items,
      lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
      hasMore: snap.docs.length === pageSize,
    };
  } catch (err) {
    throw new Error(formatAdminError(err, '讀取邀請碼列表失敗'));
  }
}

export async function toggleAdminInviteActive(code: string, active: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'invites', code), { active });
  } catch (err) {
    throw new Error(formatAdminError(err, '更新邀請碼狀態失敗'));
  }
}

export async function deleteAdminInvite(code: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'invites', code));
  } catch (err) {
    throw new Error(formatAdminError(err, '刪除邀請碼失敗'));
  }
}

export async function fetchAdminAppConfig(): Promise<AppConfig> {
  return fetchAppConfig(true);
}

export async function saveAdminAppConfig(input: AppConfig): Promise<AppConfig> {
  const normalized = normalizeAppConfig(input as unknown as Record<string, unknown>);
  try {
    await setDoc(
      doc(db, 'config', 'app'),
      {
        ...normalized,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    await fetchAppConfig(true);
    return normalized;
  } catch (err) {
    throw new Error(formatAdminError(err, '儲存全站設定失敗'));
  }
}

export interface AdminUsersSummary {
  last24hCount: number;
  todayCount: number;
  pendingTotalCount: number;
}

export async function fetchAdminUsersSummary(now: Date = new Date()): Promise<AdminUsersSummary> {
  try {
    const usersCol = collection(db, 'users');
    const last24hStart = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const { start: todayStart, end: todayEnd } = getLocalDayRange(formatLocalDateKey(now));

    const q24h = query(usersCol, where('createdAt', '>=', Timestamp.fromDate(last24hStart)));
    const qToday = query(
      usersCol,
      where('createdAt', '>=', Timestamp.fromDate(todayStart)),
      where('createdAt', '<', Timestamp.fromDate(todayEnd))
    );
    const qPending = query(usersCol, where('status', '==', 'pending'));

    const [snap24h, snapToday, snapPending] = await Promise.all([
      getCountFromServer(q24h),
      getCountFromServer(qToday),
      getCountFromServer(qPending),
    ]);

    return {
      last24hCount: snap24h.data().count,
      todayCount: snapToday.data().count,
      pendingTotalCount: snapPending.data().count,
    };
  } catch (err) {
    throw new Error(formatAdminError(err, '讀取註冊摘要失敗'));
  }
}

export interface AdminUserDaySummary {
  dateKey: string;
  totalCount: number;
  pendingCount: number | null;
  autoApprovedCount: number | null;
}

export interface FetchDaySummariesResult {
  summaries: AdminUserDaySummary[];
  indexWarning: string | null;
  missingIndexes?: MissingFirestoreIndex[];
}

export async function fetchAdminUserDaySummaries(
  dateKeys: string[],
  filter: AdminUserFilter,
  options?: { knownTodayKey?: string; knownTodayAllCount?: number }
): Promise<FetchDaySummariesResult> {
  if (dateKeys.length === 0) {
    return { summaries: [], indexWarning: null, missingIndexes: [] };
  }

  const usersCol = collection(db, 'users');
  let indexWarning: string | null = null;
  const seenMissing = new Map<string, MissingFirestoreIndex>();

  const recordMissingIndex = (label: string, err: unknown) => {
    indexWarning = '需要建立索引，請查看主控台';
    const url = extractFirestoreIndexUrl(err);
    const key = url || label;
    if (!seenMissing.has(key)) {
      seenMissing.set(key, { label, url });
      console.warn(`[TripMochi Admin] ${label}需要建立索引：`, err);
    }
  };

  try {
    const baseCounts = await Promise.all(
      dateKeys.map(async (dateKey) => {
        if (
          filter === 'all' &&
          options?.knownTodayKey === dateKey &&
          typeof options.knownTodayAllCount === 'number'
        ) {
          return { dateKey, totalCount: options.knownTodayAllCount };
        }
        const { start, end } = getLocalDayRange(dateKey);
        const constraints: QueryConstraint[] = [
          where('createdAt', '>=', Timestamp.fromDate(start)),
          where('createdAt', '<', Timestamp.fromDate(end)),
        ];
        if (filter !== 'all') {
          constraints.unshift(where('status', '==', filter));
        }
        const snap = await getCountFromServer(query(usersCol, ...constraints));
        return { dateKey, totalCount: snap.data().count };
      })
    );

    const summaries = await Promise.all(
      baseCounts.map(async ({ dateKey, totalCount }): Promise<AdminUserDaySummary> => {
        if (totalCount === 0) {
          return {
            dateKey,
            totalCount: 0,
            pendingCount: 0,
            autoApprovedCount: 0,
          };
        }

        const { start, end } = getLocalDayRange(dateKey);
        const startTs = Timestamp.fromDate(start);
        const endTs = Timestamp.fromDate(end);

        let pendingCount: number | null = 0;
        if (filter === 'pending') {
          pendingCount = totalCount;
        } else if (filter === 'all') {
          try {
            const pSnap = await getCountFromServer(
              query(
                usersCol,
                where('status', '==', 'pending'),
                where('createdAt', '>=', startTs),
                where('createdAt', '<', endTs)
              )
            );
            pendingCount = pSnap.data().count;
          } catch (err) {
            if (isFirestoreIndexError(err)) {
              recordMissingIndex('待審核每日計數（status + createdAt）', err);
              pendingCount = null;
            } else {
              throw err;
            }
          }
        }

        let autoApprovedCount: number | null = 0;
        if (filter === 'all' || filter === 'active' || filter === 'disabled') {
          try {
            const autoConstraints: QueryConstraint[] = [
              where('approvedBy', '==', 'auto'),
              where('createdAt', '>=', startTs),
              where('createdAt', '<', endTs),
            ];
            if (filter !== 'all') {
              autoConstraints.unshift(where('status', '==', filter));
            }
            const aSnap = await getCountFromServer(query(usersCol, ...autoConstraints));
            autoApprovedCount = aSnap.data().count;
          } catch (err) {
            if (isFirestoreIndexError(err)) {
              recordMissingIndex('自動核准每日計數（approvedBy + createdAt）', err);
              autoApprovedCount = null;
            } else {
              throw err;
            }
          }
        }

        return {
          dateKey,
          totalCount,
          pendingCount,
          autoApprovedCount,
        };
      })
    );

    return {
      summaries,
      indexWarning,
      missingIndexes: Array.from(seenMissing.values()),
    };
  } catch (err) {
    throw toAdminError(err, '讀取每日帳號統計失敗');
  }
}

export async function fetchAdminUsersByTimeRangePage(params: {
  start: Date;
  end: Date;
  filter: AdminUserFilter;
  cursor?: QueryDocumentSnapshot<DocumentData> | null;
  pageSize?: number;
}): Promise<PaginatedResult<UserProfile>> {
  const { start, end, filter, cursor = null, pageSize = ADMIN_USERS_PAGE_SIZE } = params;
  try {
    const usersCol = collection(db, 'users');
    const constraints: QueryConstraint[] = [];
    if (filter !== 'all') {
      constraints.push(where('status', '==', filter));
    }
    constraints.push(
      where('createdAt', '>=', Timestamp.fromDate(start)),
      where('createdAt', '<', Timestamp.fromDate(end)),
      orderBy('createdAt', 'desc')
    );
    if (cursor) {
      constraints.push(startAfter(cursor));
    }
    constraints.push(limit(pageSize));

    const snap = await getDocs(query(usersCol, ...constraints));
    const items = snap.docs.map((d) => mapUserDoc(d.id, d.data() as Record<string, unknown>));
    return {
      items,
      lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
      hasMore: snap.docs.length === pageSize,
    };
  } catch (err) {
    throw toAdminError(err, '讀取該時段帳號清單失敗');
  }
}

export async function fetchAdminAllUsersInTimeRange(params: {
  start: Date;
  end: Date;
  filter: AdminUserFilter;
  maxLimit?: number;
}): Promise<{ items: UserProfile[]; lastDoc: QueryDocumentSnapshot<DocumentData> | null; truncated: boolean }> {
  const { start, end, filter, maxLimit = MAX_ADMIN_GROUP_LOAD_ALL } = params;
  const collected: UserProfile[] = [];
  let cursor: QueryDocumentSnapshot<DocumentData> | null = null;
  let hasMore = true;

  while (hasMore && collected.length < maxLimit) {
    const remaining = maxLimit - collected.length;
    const pageLimit = Math.min(100, remaining);
    const page = await fetchAdminUsersByTimeRangePage({
      start,
      end,
      filter,
      cursor,
      pageSize: pageLimit,
    });
    collected.push(...page.items);
    cursor = page.lastDoc;
    hasMore = page.hasMore;
  }

  return {
    items: collected,
    lastDoc: cursor,
    truncated: hasMore && collected.length >= maxLimit,
  };
}

export interface AdminUserHourSummary {
  hour: number;
  label: string;
  totalCount: number;
}

export async function fetchAdminUserHourSummaries(
  dateKey: string,
  filter: AdminUserFilter
): Promise<AdminUserHourSummary[]> {
  try {
    const usersCol = collection(db, 'users');
    const hours = Array.from({ length: 24 }, (_, idx) => 23 - idx);
    const results = await Promise.all(
      hours.map(async (hour): Promise<AdminUserHourSummary> => {
        const { start, end } = getLocalHourRange(dateKey, hour);
        const constraints: QueryConstraint[] = [
          where('createdAt', '>=', Timestamp.fromDate(start)),
          where('createdAt', '<', Timestamp.fromDate(end)),
        ];
        if (filter !== 'all') {
          constraints.unshift(where('status', '==', filter));
        }
        const snap = await getCountFromServer(query(usersCol, ...constraints));
        return {
          hour,
          label: formatHourRangeLabel(hour),
          totalCount: snap.data().count,
        };
      })
    );
    return results.filter((h) => h.totalCount > 0);
  } catch (err) {
    throw new Error(formatAdminError(err, '讀取依小時統計失敗'));
  }
}

export async function fetchAdminUserByUid(uid: string): Promise<UserProfile | null> {
  const cleanUid = uid.trim();
  if (!cleanUid) return null;
  try {
    const snap = await getDoc(doc(db, 'users', cleanUid));
    if (!snap.exists()) return null;
    return mapUserDoc(snap.id, snap.data() as Record<string, unknown>);
  } catch (err) {
    throw new Error(formatAdminError(err, '依 UID 查詢帳號失敗'));
  }
}

export interface BatchActionResult {
  succeeded: number;
  failed: string[];
}

export interface BatchActionOptions {
  chunkSize?: number;
  excludeUid?: string | null;
  onProgress?: (completed: number, total: number) => void;
}

export async function batchUpdateAdminUserStatus(
  uids: string[],
  status: 'active' | 'disabled',
  options?: BatchActionOptions
): Promise<BatchActionResult> {
  const targets = sanitizeBatchTargetUids(uids, options?.excludeUid);
  if (targets.length === 0) {
    return { succeeded: 0, failed: [] };
  }

  const chunkSize = options?.chunkSize ?? BATCH_WRITE_CHUNK_SIZE;
  const chunks = chunkArray(targets, chunkSize);
  let succeeded = 0;
  const failed: string[] = [];
  let processed = 0;

  options?.onProgress?.(0, targets.length);

  for (const chunk of chunks) {
    const batch = writeBatch(db);
    for (const uid of chunk) {
      batch.update(doc(db, 'users', uid), { status });
    }
    try {
      await batch.commit();
      succeeded += chunk.length;
    } catch {
      failed.push(...chunk);
    }
    processed += chunk.length;
    options?.onProgress?.(processed, targets.length);
  }

  return { succeeded, failed };
}

export async function batchDeleteAdminUsers(
  uids: string[],
  options?: BatchActionOptions
): Promise<BatchActionResult> {
  const targets = sanitizeBatchTargetUids(uids, options?.excludeUid);
  if (targets.length === 0) {
    return { succeeded: 0, failed: [] };
  }

  const chunkSize = options?.chunkSize ?? BATCH_WRITE_CHUNK_SIZE;
  const chunks = chunkArray(targets, chunkSize);
  let succeeded = 0;
  const failed: string[] = [];
  let processed = 0;

  options?.onProgress?.(0, targets.length);

  for (const chunk of chunks) {
    const batch = writeBatch(db);
    for (const uid of chunk) {
      batch.delete(doc(db, 'users', uid));
    }
    try {
      await batch.commit();
      succeeded += chunk.length;
    } catch {
      failed.push(...chunk);
    }
    processed += chunk.length;
    options?.onProgress?.(processed, targets.length);
  }

  return { succeeded, failed };
}

export interface AdminUserActivitySummary {
  activeTotalCount: number;
  recentActiveCount: number | null;
  midIdleCount: number | null;
  deepIdleCount: number | null;
  neverCreatedTripCount: number | null;
  noRecordCount: number | null;
  indexWarning: string | null;
  missingIndexes?: MissingFirestoreIndex[];
}

const DAY_IN_MS = 24 * 60 * 60 * 1000;

export async function fetchAdminUserActivitySummary(
  activeDays = 7,
  idleDays = 30,
  now: Date = new Date()
): Promise<AdminUserActivitySummary> {
  const usersCol = collection(db, 'users');
  const activeTs = Timestamp.fromDate(new Date(now.getTime() - activeDays * DAY_IN_MS));
  const idleTs = Timestamp.fromDate(new Date(now.getTime() - idleDays * DAY_IN_MS));
  let indexWarning: string | null = null;
  const seenMissing = new Map<string, MissingFirestoreIndex>();

  try {
    const activeTotalSnap = await getCountFromServer(
      query(usersCol, where('status', '==', 'active'))
    );
    const activeTotalCount = activeTotalSnap.data().count;

    const runOptionalCount = async (
      label: string,
      constraints: QueryConstraint[]
    ): Promise<number | null> => {
      try {
        const snap = await getCountFromServer(query(usersCol, ...constraints));
        return snap.data().count;
      } catch (err) {
        if (isFirestoreIndexError(err)) {
          indexWarning = '需要建立索引，請查看主控台';
          const url = extractFirestoreIndexUrl(err);
          const key = url || label;
          if (!seenMissing.has(key)) {
            seenMissing.set(key, { label, url });
            console.warn(`[TripMochi Admin] ${label} 需要建立複合索引：`, err);
          }
          return null;
        }
        throw err;
      }
    };

    const [recentActiveCount, midIdleCount, deepIdleCount, neverCreatedTripCount] =
      await Promise.all([
        runOptionalCount('活躍與閒置統計（status + lastActiveAt）', [
          where('status', '==', 'active'),
          where('lastActiveAt', '>=', activeTs),
        ]),
        runOptionalCount('活躍與閒置統計（status + lastActiveAt）', [
          where('status', '==', 'active'),
          where('lastActiveAt', '>=', idleTs),
          where('lastActiveAt', '<', activeTs),
        ]),
        runOptionalCount('活躍與閒置統計（status + lastActiveAt）', [
          where('status', '==', 'active'),
          where('lastActiveAt', '<', idleTs),
        ]),
        runOptionalCount('從未建立行程統計（status + tripsCreated）', [
          where('status', '==', 'active'),
          where('tripsCreated', '==', 0),
        ]),
      ]);

    const noRecordCount =
      recentActiveCount !== null && midIdleCount !== null && deepIdleCount !== null
        ? Math.max(0, activeTotalCount - (recentActiveCount + midIdleCount + deepIdleCount))
        : null;

    return {
      activeTotalCount,
      recentActiveCount,
      midIdleCount,
      deepIdleCount,
      neverCreatedTripCount,
      noRecordCount,
      indexWarning,
      missingIndexes: Array.from(seenMissing.values()),
    };
  } catch (err) {
    throw toAdminError(err, '讀取活躍與閒置統計失敗');
  }
}

export type LastActiveFilter = 'recent' | 'mid_idle' | 'deep_idle' | 'never_created';

export async function fetchAdminUsersByLastActivePage(params: {
  filter: LastActiveFilter;
  activeDays?: number;
  idleDays?: number;
  cursor?: QueryDocumentSnapshot<DocumentData> | null;
  pageSize?: number;
  now?: Date;
}): Promise<PaginatedResult<UserProfile>> {
  const {
    filter,
    activeDays = 7,
    idleDays = 30,
    cursor = null,
    pageSize = ADMIN_USERS_PAGE_SIZE,
    now = new Date(),
  } = params;

  try {
    const usersCol = collection(db, 'users');
    const activeTs = Timestamp.fromDate(new Date(now.getTime() - activeDays * DAY_IN_MS));
    const idleTs = Timestamp.fromDate(new Date(now.getTime() - idleDays * DAY_IN_MS));
    const constraints: QueryConstraint[] = [where('status', '==', 'active')];

    if (filter === 'recent') {
      constraints.push(where('lastActiveAt', '>=', activeTs), orderBy('lastActiveAt', 'desc'));
    } else if (filter === 'mid_idle') {
      constraints.push(
        where('lastActiveAt', '>=', idleTs),
        where('lastActiveAt', '<', activeTs),
        orderBy('lastActiveAt', 'asc')
      );
    } else if (filter === 'deep_idle') {
      constraints.push(where('lastActiveAt', '<', idleTs), orderBy('lastActiveAt', 'asc'));
    } else {
      constraints.push(where('tripsCreated', '==', 0), orderBy('createdAt', 'asc'));
    }

    if (cursor) {
      constraints.push(startAfter(cursor));
    }
    constraints.push(limit(pageSize));

    const snap = await getDocs(query(usersCol, ...constraints));
    const items = snap.docs.map((d) => mapUserDoc(d.id, d.data() as Record<string, unknown>));
    return {
      items,
      lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
      hasMore: snap.docs.length === pageSize,
    };
  } catch (err) {
    throw toAdminError(err, '讀取最後使用清單失敗');
  }
}

export interface AdminUserUsageStats {
  ownedTripsCount: number;
  joinedTripsCount: number;
}

export async function fetchAdminUserUsageStats(uid: string): Promise<AdminUserUsageStats> {
  const cleanUid = uid.trim();
  if (!cleanUid) {
    return { ownedTripsCount: 0, joinedTripsCount: 0 };
  }
  try {
    const tripsCol = collection(db, 'trips');
    const [ownedSnap, joinedSnap] = await Promise.all([
      getCountFromServer(query(tripsCol, where('ownerUid', '==', cleanUid))),
      getCountFromServer(query(tripsCol, where('memberUids', 'array-contains', cleanUid))),
    ]);
    return {
      ownedTripsCount: ownedSnap.data().count,
      joinedTripsCount: joinedSnap.data().count,
    };
  } catch (err) {
    throw new Error(formatAdminError(err, '計算該帳號行程數量失敗'));
  }
}


