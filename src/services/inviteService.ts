import {
  arrayRemove,
  arrayUnion,
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../../firebase';
import type { TripInvite, TripMemberRecord } from '../../types';
import type { TripOwnerContext } from '../../services/tripService';
import {
  formatTripErrorMessage,
  generateInviteCode,
  normalizeInviteCode,
  parseTimestampMillis,
} from '../utils/tripLimits';

function mapInviteDoc(id: string, data: Record<string, unknown>): TripInvite {
  return {
    code: typeof data.code === 'string' && data.code ? data.code : id,
    tripId: typeof data.tripId === 'string' ? data.tripId : '',
    createdBy: typeof data.createdBy === 'string' ? data.createdBy : '',
    createdAt: data.createdAt,
    expiresAt: data.expiresAt ?? null,
    maxUses: typeof data.maxUses === 'number' && data.maxUses > 0 ? data.maxUses : 50,
    usedCount: typeof data.usedCount === 'number' && data.usedCount >= 0 ? data.usedCount : 0,
    active: Boolean(data.active),
  };
}

export async function fetchTripInvites(
  tripId: string,
  actorUid: string,
  isSuperAdmin: boolean
): Promise<TripInvite[]> {
  if (!tripId || !actorUid) return [];
  try {
    const invitesCol = collection(db, 'invites');
    // Single-field equality filter to avoid composite index requirements while complying with security rules
    const q = isSuperAdmin
      ? query(invitesCol, where('tripId', '==', tripId), limit(50))
      : query(invitesCol, where('createdBy', '==', actorUid), limit(50));

    const snap = await getDocs(q);
    const items = snap.docs
      .map((d) => mapInviteDoc(d.id, d.data() as Record<string, unknown>))
      .filter((inv) => inv.tripId === tripId);

    items.sort((a, b) => {
      const aMs = parseTimestampMillis(a.createdAt) ?? 0;
      const bMs = parseTimestampMillis(b.createdAt) ?? 0;
      return bMs - aMs;
    });
    return items;
  } catch (err) {
    throw new Error(formatTripErrorMessage(err, '讀取行程邀請碼失敗'));
  }
}

export async function fetchTripAccessMembers(tripId: string): Promise<TripMemberRecord[]> {
  if (!tripId) return [];
  try {
    const snap = await getDocs(
      query(collection(db, 'trips', tripId, 'tripMembers'), limit(100))
    );
    const list: TripMemberRecord[] = snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      const email = typeof data.email === 'string' ? data.email : '';
      const displayName =
        typeof data.displayName === 'string' && data.displayName.trim()
          ? data.displayName.trim()
          : email
          ? email.split('@')[0]
          : '旅伴';
      return {
        uid: typeof data.uid === 'string' && data.uid ? data.uid : d.id,
        email,
        displayName,
        role: data.role === 'owner' ? 'owner' : 'member',
        joinedAt: data.joinedAt,
        ...(typeof data.inviteCode === 'string' ? { inviteCode: data.inviteCode } : {}),
      };
    });

    list.sort((a, b) => {
      if (a.role === 'owner' && b.role !== 'owner') return -1;
      if (a.role !== 'owner' && b.role === 'owner') return 1;
      const aMs = parseTimestampMillis(a.joinedAt) ?? 0;
      const bMs = parseTimestampMillis(b.joinedAt) ?? 0;
      return aMs - bMs;
    });
    return list;
  } catch (err) {
    throw new Error(formatTripErrorMessage(err, '讀取行程共用成員名單失敗'));
  }
}

export async function createTripInviteCode(params: {
  tripId: string;
  actorUid: string;
  ownerUid?: string;
  maxUses?: number;
  deactivateExistingCodes?: string[];
}): Promise<TripInvite> {
  const { tripId, actorUid, ownerUid, maxUses = 50, deactivateExistingCodes = [] } = params;
  if (!tripId || !actorUid) {
    throw new Error('缺少行程或帳號資訊，無法產生邀請碼');
  }

  try {
    let code = generateInviteCode(8);
    let attempts = 0;
    while (attempts < 4) {
      const existing = await getDoc(doc(db, 'invites', code));
      if (!existing.exists()) break;
      code = generateInviteCode(8);
      attempts++;
    }

    const batch = writeBatch(db);
    for (const oldCode of deactivateExistingCodes) {
      if (oldCode && oldCode !== code) {
        batch.update(doc(db, 'invites', oldCode), { active: false });
      }
    }

    const normalizedMaxUses = Math.max(1, Math.floor(maxUses));
    batch.set(doc(db, 'invites', code), {
      code,
      tripId,
      createdBy: actorUid,
      ownerUid: ownerUid || actorUid,
      active: true,
      maxUses: normalizedMaxUses,
      usedCount: 0,
      createdAt: serverTimestamp(),
      expiresAt: null,
    });

    await batch.commit();

    return {
      code,
      tripId,
      createdBy: actorUid,
      createdAt: Timestamp.now(),
      expiresAt: null,
      maxUses: normalizedMaxUses,
      usedCount: 0,
      active: true,
    };
  } catch (err) {
    throw new Error(formatTripErrorMessage(err, '產生邀請碼失敗'));
  }
}

export async function toggleTripInviteActive(code: string, active: boolean): Promise<void> {
  if (!code) return;
  try {
    await updateDoc(doc(db, 'invites', code), { active });
  } catch (err) {
    throw new Error(formatTripErrorMessage(err, active ? '啟用邀請碼失敗' : '停用邀請碼失敗'));
  }
}

export async function removeTripAccessMember(params: {
  tripId: string;
  memberUid: string;
  deactivateInviteCodes?: string[];
}): Promise<void> {
  const { tripId, memberUid, deactivateInviteCodes = [] } = params;
  if (!tripId || !memberUid) {
    throw new Error('缺少成員或行程資訊');
  }

  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'trips', tripId, 'tripMembers', memberUid));
    batch.update(doc(db, 'trips', tripId), {
      memberUids: arrayRemove(memberUid),
      memberCount: increment(-1),
    });

    for (const code of deactivateInviteCodes) {
      if (code) {
        batch.update(doc(db, 'invites', code), { active: false });
      }
    }

    await batch.commit();
  } catch (err) {
    throw new Error(formatTripErrorMessage(err, '移除成員失敗'));
  }
}

export function isFirestorePermissionError(err: unknown): boolean {
  const rawCode =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '').toLowerCase()
      : '';
  const msg = err instanceof Error ? err.message.toLowerCase() : '';
  return (
    rawCode.includes('permission-denied') ||
    msg.includes('missing or insufficient permissions') ||
    msg.includes('permission-denied')
  );
}

export function validateInviteStatus(
  data: Record<string, unknown>,
  nowMs: number = Date.now()
): string | null {
  const tripId = typeof data.tripId === 'string' ? data.tripId.trim().toUpperCase() : '';
  if (!tripId) {
    return '邀請碼資料異常，請向行程擁有者索取新的邀請碼。';
  }
  if (data.active !== true) {
    return '此邀請碼已停用，請向行程擁有者索取新的邀請碼。';
  }
  const expMs = parseTimestampMillis(data.expiresAt);
  if (expMs !== null && nowMs >= expMs) {
    return '此邀請碼已過期，請向行程擁有者索取新的邀請碼。';
  }
  const maxUses = typeof data.maxUses === 'number' ? data.maxUses : 1;
  const usedCount = typeof data.usedCount === 'number' ? data.usedCount : 0;
  if (usedCount >= maxUses) {
    return '此邀請碼已額滿（已達使用次數上限），請向行程擁有者索取新的邀請碼。';
  }
  return null;
}

export function validateTripJoinLimits(
  tripData: Record<string, unknown>,
  uid: string,
  nowMs: number = Date.now()
): { alreadyMember: boolean; errorMessage: string | null } {
  const memberUids = Array.isArray(tripData.memberUids)
    ? tripData.memberUids.filter((id): id is string => typeof id === 'string')
    : [];
  if (uid && memberUids.includes(uid)) {
    return { alreadyMember: true, errorMessage: null };
  }

  const limits =
    tripData.limits && typeof tripData.limits === 'object'
      ? (tripData.limits as Record<string, unknown>)
      : undefined;

  if (limits?.locked === true) {
    return { alreadyMember: false, errorMessage: '此行程已鎖定為唯讀，無法加入新成員。' };
  }
  const tripExpMs = parseTimestampMillis(limits?.expiresAt);
  if (tripExpMs !== null && nowMs >= tripExpMs) {
    return { alreadyMember: false, errorMessage: '此行程已到期（唯讀），無法加入新成員。' };
  }
  const maxMembers = typeof limits?.maxMembers === 'number' ? limits.maxMembers : 0;
  const memberCount =
    typeof tripData.memberCount === 'number' ? tripData.memberCount : memberUids.length;
  if (maxMembers > 0 && memberCount >= maxMembers) {
    return { alreadyMember: false, errorMessage: '此行程人數已達上限，無法再加入新成員。' };
  }

  return { alreadyMember: false, errorMessage: null };
}

export async function joinTripWithInviteCode(
  rawCode: string,
  member: TripOwnerContext
): Promise<{ tripId: string; alreadyMember: boolean }> {
  const cleanCode = normalizeInviteCode(rawCode);
  if (cleanCode.length !== 8) {
    throw new Error('請輸入 8 碼邀請碼（或 6 碼行程代碼）');
  }
  if (!member?.uid) {
    throw new Error('請先登入後再加入行程');
  }

  let tripId = '';
  try {
    let inviteSnap;
    try {
      inviteSnap = await getDoc(doc(db, 'invites', cleanCode));
    } catch (inviteReadErr) {
      if (isFirestorePermissionError(inviteReadErr)) {
        throw new Error('無法讀取此邀請碼：邀請碼可能已停用、已額滿或已過期，或您的帳號尚未通過審核。');
      }
      throw inviteReadErr;
    }

    if (!inviteSnap.exists()) {
      throw new Error('找不到此 8 碼邀請碼，請向行程擁有者確認是否輸入正確。');
    }

    const data = inviteSnap.data() as Record<string, unknown>;
    tripId = typeof data.tripId === 'string' ? data.tripId.trim().toUpperCase() : '';
    if (!tripId) {
      throw new Error('邀請碼資料異常，請向行程擁有者索取新的邀請碼。');
    }

    // Check existing membership before validating/writing so members never trigger redundant writes
    try {
      const existingTripSnap = await getDoc(doc(db, 'trips', tripId));
      if (!existingTripSnap.exists()) {
        throw new Error('此邀請碼對應的行程已不存在。');
      }
      const tripCheck = validateTripJoinLimits(
        existingTripSnap.data() as Record<string, unknown>,
        member.uid
      );
      if (tripCheck.alreadyMember) {
        return { tripId, alreadyMember: true };
      }
      if (tripCheck.errorMessage) {
        throw new Error(tripCheck.errorMessage);
      }
    } catch (tripReadErr) {
      if (!isFirestorePermissionError(tripReadErr)) {
        throw tripReadErr;
      }
      // Non-members cannot read trips/{tripId} before joining; continue to invite check and atomic batch write
    }

    const inviteError = validateInviteStatus(data);
    if (inviteError) {
      throw new Error(inviteError);
    }

    const batch = writeBatch(db);
    batch.set(doc(db, 'trips', tripId, 'tripMembers', member.uid), {
      uid: member.uid,
      email: member.email || '',
      displayName: member.displayName || '旅伴',
      role: 'member',
      inviteCode: cleanCode,
      joinedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'trips', tripId), {
      memberUids: arrayUnion(member.uid),
      memberCount: increment(1),
    });
    batch.update(doc(db, 'invites', cleanCode), {
      usedCount: increment(1),
    });

    await batch.commit();
    return { tripId, alreadyMember: false };
  } catch (err) {
    const isPermError = isFirestorePermissionError(err);

    if (isPermError && tripId) {
      try {
        const existingTripSnap = await getDoc(doc(db, 'trips', tripId));
        if (existingTripSnap.exists()) {
          const tripCheck = validateTripJoinLimits(
            existingTripSnap.data() as Record<string, unknown>,
            member.uid
          );
          if (tripCheck.alreadyMember) {
            return { tripId, alreadyMember: true };
          }
          if (tripCheck.errorMessage) {
            throw new Error(tripCheck.errorMessage);
          }
        }
      } catch (recheckTripErr) {
        if (recheckTripErr instanceof Error && !isFirestorePermissionError(recheckTripErr)) {
          throw recheckTripErr;
        }
      }

      try {
        const latestInviteSnap = await getDoc(doc(db, 'invites', cleanCode));
        if (!latestInviteSnap.exists()) {
          throw new Error('此邀請碼已失效或不存在，請向行程擁有者索取新的邀請碼。');
        }
        const latestInviteErr = validateInviteStatus(
          latestInviteSnap.data() as Record<string, unknown>
        );
        if (latestInviteErr) {
          throw new Error(latestInviteErr);
        }
      } catch (recheckInviteErr) {
        if (recheckInviteErr instanceof Error && !isFirestorePermissionError(recheckInviteErr)) {
          throw recheckInviteErr;
        }
      }

      throw new Error(
        '無法加入行程：可能邀請碼已停用、已額滿或已過期，或是行程人數已達上限、已鎖定／已到期（唯讀）。'
      );
    }

    if (isPermError) {
      throw new Error(
        '無法加入行程：邀請碼可能已停用、已額滿或已過期，或您的帳號尚未通過審核。'
      );
    }

    if (err instanceof Error && !err.message.toLowerCase().includes('firebase')) {
      throw err;
    }
    throw new Error(formatTripErrorMessage(err, '加入行程失敗，請稍後再試'));
  }
}
