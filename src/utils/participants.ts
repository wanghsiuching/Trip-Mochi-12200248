import type { Member } from '../../types';

export const DELETED_MEMBER_LABEL = '已離開的成員';

export interface ResolvedParticipants {
  participantIds: string[];
  missingEntries: string[];
  participantNames: string[];
  totalCount: number;
  hasDeletedMembers: boolean;
}

export interface ResolvedSingleMember {
  id: string;
  name: string;
  member: Member | null;
  isMissing: boolean;
  isPublicFund: boolean;
}

/**
 * 將參與者陣列（可能混合 id、name、重複值或已刪除成員）解析為去重後的標準成員 id。
 * - 若同一人同時以 id 與 name 出現在同一陣列，去重只算一次。
 * - 若有已離開/找不到的成員，不計入 participantIds，集中記錄在 missingEntries，顯示名稱標記為「已離開的成員」。
 * - 若 members 為空陣列（例如單元測試僅傳入佔位資料），保留去重後的原始 entry 作為 participantIds。
 */
export function resolveParticipantIds(
  entries: string[] | undefined,
  members: Member[] = []
): ResolvedParticipants {
  const rawList = Array.isArray(entries) ? entries : [];

  const byId = new Map<string, Member>();
  const byExactName = new Map<string, Member>();
  const byTrimmedName = new Map<string, Member>();

  members.forEach((m) => {
    if (!m) return;
    if (m.id) byId.set(m.id, m);
    if (m.name) {
      byExactName.set(m.name, m);
      byTrimmedName.set(m.name.trim(), m);
    }
  });

  const seenIds = new Set<string>();
  const seenMissing = new Set<string>();
  const participantIds: string[] = [];
  const missingEntries: string[] = [];
  const participantNames: string[] = [];

  for (const raw of rawList) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;

    if (members.length === 0) {
      if (!seenIds.has(trimmed)) {
        seenIds.add(trimmed);
        participantIds.push(trimmed);
        participantNames.push(trimmed);
      }
      continue;
    }

    const matched =
      byId.get(raw) ||
      byId.get(trimmed) ||
      byExactName.get(raw) ||
      byTrimmedName.get(trimmed);

    if (matched) {
      if (!seenIds.has(matched.id)) {
        seenIds.add(matched.id);
        participantIds.push(matched.id);
        participantNames.push(matched.name);
      }
    } else if (!seenMissing.has(trimmed)) {
      seenMissing.add(trimmed);
      missingEntries.push(trimmed);
    }
  }

  for (let i = 0; i < missingEntries.length; i++) {
    participantNames.push(DELETED_MEMBER_LABEL);
  }

  return {
    participantIds,
    missingEntries,
    participantNames,
    totalCount: participantIds.length + missingEntries.length,
    hasDeletedMembers: missingEntries.length > 0,
  };
}

/**
 * 解析單一成員欄位（例如付款人 payer）
 */
export function resolveSingleMember(
  entry: string | undefined,
  members: Member[] = [],
  fallbackDeletedLabel: string = DELETED_MEMBER_LABEL
): ResolvedSingleMember {
  const raw = typeof entry === 'string' ? entry.trim() : '';
  if (!raw) {
    return {
      id: '',
      name: '',
      member: null,
      isMissing: false,
      isPublicFund: false,
    };
  }
  if (raw === '公費') {
    return {
      id: '公費',
      name: '公費',
      member: null,
      isMissing: false,
      isPublicFund: true,
    };
  }
  if (members.length === 0) {
    return {
      id: raw,
      name: raw,
      member: null,
      isMissing: false,
      isPublicFund: false,
    };
  }

  const matched = members.find(
    (m) => m.id === entry || m.id === raw || m.name === entry || m.name.trim() === raw
  );
  if (matched) {
    return {
      id: matched.id,
      name: matched.name,
      member: matched,
      isMissing: false,
      isPublicFund: false,
    };
  }

  return {
    id: raw,
    name: fallbackDeletedLabel,
    member: null,
    isMissing: true,
    isPublicFund: false,
  };
}

export const RESERVED_MEMBER_NAMES = ['全體', '公費'] as const;

/**
 * 標準化成員名稱比對鍵（去除前後空白、折疊連續空白並轉小寫）
 */
export function normalizeMemberNameKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

/**
 * 檢查成員名稱是否與現有成員重複（不分大小寫、比對 trim 與折疊空白後名稱）
 */
export function hasDuplicateMemberName(
  name: string,
  members: Member[],
  excludeId?: string
): boolean {
  const normalized = normalizeMemberNameKey(name);
  if (!normalized) return false;
  return members.some((m) => m.id !== excludeId && normalizeMemberNameKey(m.name || '') === normalized);
}

/**
 * 驗證成員名稱是否合法（非空白、不可為系統保留名稱、不可與其他成員重名）
 */
export function validateMemberName(
  name: string,
  members: Member[],
  excludeId?: string
): string | null {
  const trimmed = name.trim();
  if (!trimmed) {
    return '請輸入成員姓名';
  }
  if ((RESERVED_MEMBER_NAMES as readonly string[]).includes(trimmed)) {
    return '「全體」與「公費」為系統保留名稱，請改用其他姓名';
  }
  if (hasDuplicateMemberName(trimmed, members, excludeId)) {
    return '成員名稱不可重複，請使用不同姓名';
  }
  return null;
}

/**
 * 嚴格解析數字輸入：接受任意小數與負數，拒絕空字串、空白、NaN 或非有限數字
 */
export function parseStrictNumber(
  raw: unknown
): { ok: true; value: number } | { ok: false } {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? { ok: true, value: raw } : { ok: false };
  }
  if (typeof raw !== 'string') return { ok: false };
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false };
  const num = Number(trimmed);
  if (!Number.isFinite(num)) return { ok: false };
  return { ok: true, value: num };
}
