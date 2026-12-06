import {
  collection,
  deleteDoc,
  doc,
  documentId,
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

export const ADMIN_PAGE_SIZE = 25;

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
  if (
    code === 'permission-denied' ||
    lower.includes('missing or insufficient permissions') ||
    lower.includes('permission-denied')
  ) {
    return `管理員權限驗證失敗（permission-denied）：請確認 Firebase Console 的 Firestore Rules 已將 ADMIN_UID_HERE 替換為「${ADMIN_UID}」並按下「發佈（Publish）」。`;
  }
  return formatTripErrorMessage(err, fallback);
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
    ...(typeof data.note === 'string' ? { note: data.note } : {}),
    createdAt: data.createdAt,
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
    if (assigned.isLegacyClaim) {
      updatePayload.claimedFromLegacy = true;
      updatePayload.claimedAt = serverTimestamp();
    }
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
