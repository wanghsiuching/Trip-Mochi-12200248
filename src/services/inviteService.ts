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
    const inviteSnap = await getDoc(doc(db, 'invites', cleanCode));
    if (!inviteSnap.exists()) {
      throw new Error('找不到此 8 碼邀請碼，請向行程擁有者確認是否輸入正確。');
    }

    const data = inviteSnap.data() as Record<string, unknown>;
    tripId = typeof data.tripId === 'string' ? data.tripId.trim().toUpperCase() : '';
    if (!tripId) {
      throw new Error('邀請碼資料異常，請請擁有者重新產生邀請碼。');
    }

    if (data.active !== true) {
      throw new Error('此邀請碼已停用，請向行程擁有者索取新的邀請碼。');
    }

    const expMs = parseTimestampMillis(data.expiresAt);
    if (expMs !== null && Date.now() >= expMs) {
      throw new Error('此邀請碼已過期，請向行程擁有者索取新的邀請碼。');
    }

    const maxUses = typeof data.maxUses === 'number' ? data.maxUses : 1;
    const usedCount = typeof data.usedCount === 'number' ? data.usedCount : 0;
    if (usedCount >= maxUses) {
      throw new Error('此邀請碼已達使用次數上限，請向擁有者索取新的邀請碼。');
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
    const rawCodeErr =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    const msgErr = err instanceof Error ? err.message.toLowerCase() : '';
    const isPermError =
      rawCodeErr.includes('permission-denied') ||
      msgErr.includes('missing or insufficient permissions') ||
      msgErr.includes('permission-denied');

    if (isPermError && tripId) {
      try {
        const existingTripSnap = await getDoc(doc(db, 'trips', tripId));
        if (existingTripSnap.exists()) {
          return { tripId, alreadyMember: true };
        }
      } catch {
        // Not a member yet; fall through to friendly error message
      }
      throw new Error('無法加入行程：可能已達人數上限、行程已到期鎖定（唯讀），或您的帳號尚未啟用。');
    }

    if (err instanceof Error && !isPermError) {
      throw err;
    }
    throw new Error(formatTripErrorMessage(err, '加入行程失敗，請稍後再試'));
  }
}
