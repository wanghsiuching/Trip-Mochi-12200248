import type { UserProfile } from '../../types';
import { ADMIN_UID } from '../constants/admin';
import { parseTimestampMillis } from './tripLimits';

export const MAX_ADMIN_GROUP_LOAD_ALL = 500;
export const HOURLY_SPLIT_THRESHOLD = 30;

const WEEKDAY_LABELS = ['日', '一', '二', '三', '四', '五', '六'] as const;

export function formatLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getLocalDayRange(dateKey: string): { start: Date; end: Date } {
  const [y, m, d] = dateKey.split('-').map((n) => parseInt(n, 10));
  const start = new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
  const end = new Date(y, (m || 1) - 1, (d || 1) + 1, 0, 0, 0, 0);
  return { start, end };
}

export function getLocalHourRange(dateKey: string, hour: number): { start: Date; end: Date } {
  const [y, m, d] = dateKey.split('-').map((n) => parseInt(n, 10));
  const safeHour = Math.max(0, Math.min(23, Math.floor(hour)));
  const start = new Date(y, (m || 1) - 1, d || 1, safeHour, 0, 0, 0);
  const end = new Date(y, (m || 1) - 1, d || 1, safeHour + 1, 0, 0, 0);
  return { start, end };
}

export function getRecentLocalDateKeys(
  daysCount: number,
  offsetDays = 0,
  now: Date = new Date()
): string[] {
  const keys: string[] = [];
  const baseYear = now.getFullYear();
  const baseMonth = now.getMonth();
  const baseDate = now.getDate();
  for (let i = 0; i < daysCount; i++) {
    const d = new Date(baseYear, baseMonth, baseDate - (offsetDays + i), 0, 0, 0, 0);
    keys.push(formatLocalDateKey(d));
  }
  return keys;
}

export function formatAdminDateLabel(dateKey: string, now: Date = new Date()): string {
  const todayKey = formatLocalDateKey(now);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const yesterdayKey = formatLocalDateKey(yesterday);
  if (dateKey === todayKey) return '今天';
  if (dateKey === yesterdayKey) return '昨天';
  const [y, m, d] = dateKey.split('-').map((n) => parseInt(n, 10));
  const dateObj = new Date(y, (m || 1) - 1, d || 1);
  const weekday = WEEKDAY_LABELS[dateObj.getDay()] ?? '';
  return `${dateObj.getMonth() + 1}/${dateObj.getDate()}（${weekday}）`;
}

export function formatAdminDateSubLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map((n) => parseInt(n, 10));
  const dateObj = new Date(y, (m || 1) - 1, d || 1);
  const weekday = WEEKDAY_LABELS[dateObj.getDay()] ?? '';
  return `${dateObj.getMonth() + 1}/${dateObj.getDate()}（${weekday}）`;
}

export function formatHourRangeLabel(hour: number): string {
  const safeHour = Math.max(0, Math.min(23, Math.floor(hour)));
  const hh = String(safeHour).padStart(2, '0');
  return `${hh}:00–${hh}:59`;
}

export function getUserLocalDateKey(user: Pick<UserProfile, 'createdAt'>): string | null {
  const ms = parseTimestampMillis(user.createdAt);
  if (ms === null) return null;
  return formatLocalDateKey(new Date(ms));
}

export function getUserLocalHour(user: Pick<UserProfile, 'createdAt'>): number | null {
  const ms = parseTimestampMillis(user.createdAt);
  if (ms === null) return null;
  return new Date(ms).getHours();
}

export interface HourUserBucket {
  hour: number;
  label: string;
  users: UserProfile[];
}

export function groupUsersByLocalHour(users: UserProfile[]): HourUserBucket[] {
  const buckets = new Map<number, UserProfile[]>();
  for (const user of users) {
    const hour = getUserLocalHour(user);
    if (hour === null) continue;
    const list = buckets.get(hour);
    if (list) {
      list.push(user);
    } else {
      buckets.set(hour, [user]);
    }
  }
  return Array.from(buckets.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([hour, list]) => ({
      hour,
      label: formatHourRangeLabel(hour),
      users: list,
    }));
}

export function sanitizeBatchTargetUids(uids: string[], extraExcludeUid?: string | null): string[] {
  const seen = new Set<string>();
  const excluded = new Set<string>();
  if (ADMIN_UID && ADMIN_UID !== 'ADMIN_UID_HERE') {
    excluded.add(ADMIN_UID);
  }
  if (extraExcludeUid) {
    excluded.add(extraExcludeUid.trim());
  }

  const result: string[] = [];
  for (const raw of uids) {
    const clean = typeof raw === 'string' ? raw.trim() : '';
    if (!clean || excluded.has(clean) || seen.has(clean)) continue;
    seen.add(clean);
    result.push(clean);
  }
  return result;
}

export function chunkArray<T>(items: T[], chunkSize: number): T[][] {
  const size = Math.max(1, Math.floor(chunkSize));
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export interface BatchPreviewData {
  total: number;
  previewUsers: Array<{ uid: string; displayName: string; email: string }>;
  remainingCount: number;
}

export function buildBatchPreview(
  uids: string[],
  userMap: Record<string, UserProfile>
): BatchPreviewData {
  const total = uids.length;
  const previewUsers = uids.slice(0, 5).map((uid) => {
    const u = userMap[uid];
    return {
      uid,
      displayName: u?.displayName || uid.slice(0, 8),
      email: u?.email || '（尚未載入 Email）',
    };
  });
  return {
    total,
    previewUsers,
    remainingCount: Math.max(0, total - previewUsers.length),
  };
}

export type BatchActionKind = 'approve' | 'disable' | 'delete';

export function formatBatchResultMessage(
  action: BatchActionKind,
  result: { succeeded: number; failed: string[]; skipped?: number }
): string {
  const verb = action === 'approve' ? '已核准' : action === 'disable' ? '已停用' : '已刪除';
  const parts: string[] = [`${verb} ${result.succeeded} 位`];
  if (result.failed.length > 0) {
    parts.push(`失敗 ${result.failed.length} 位`);
  }
  let text = parts.join('，');
  if (typeof result.skipped === 'number' && result.skipped > 0) {
    text += `（已略過 ${result.skipped} 位原已啟用）`;
  }
  return text;
}

export type LastActiveTone = 'active' | 'idle_warn' | 'idle_long' | 'none';

const DAY_MS = 24 * 60 * 60 * 1000;

export function getLastActiveTone(
  lastActiveAt: unknown,
  activeDays = 7,
  idleDays = 30,
  nowMs: number = Date.now()
): LastActiveTone {
  const ms = parseTimestampMillis(lastActiveAt);
  if (ms === null) return 'none';
  const activeCutoff = nowMs - activeDays * DAY_MS;
  const idleCutoff = nowMs - idleDays * DAY_MS;
  if (ms >= activeCutoff) return 'active';
  if (ms >= idleCutoff) return 'idle_warn';
  return 'idle_long';
}

export function formatLastActiveLabel(lastActiveAt: unknown, now: Date = new Date()): string {
  const ms = parseTimestampMillis(lastActiveAt);
  if (ms === null) return '尚無紀錄';

  const d = new Date(ms);
  const targetKey = formatLocalDateKey(d);
  const todayKey = formatLocalDateKey(now);
  if (targetKey === todayKey) {
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `今天 ${hh}:${mm}`;
  }

  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (targetKey === formatLocalDateKey(yesterday)) {
    return '昨天';
  }

  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetMidnight = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.max(1, Math.round((todayMidnight - targetMidnight) / DAY_MS));
  if (diffDays < 30) {
    return `${diffDays} 天前`;
  }
  const diffMonths = Math.max(1, Math.floor(diffDays / 30));
  return `${diffMonths} 個月前`;
}

export function computeBatchTripsSummary(
  uids: string[],
  userMap: Record<string, UserProfile>
): { usersWithTripsCount: number; totalTripsCreated: number } {
  let usersWithTripsCount = 0;
  let totalTripsCreated = 0;
  for (const uid of uids) {
    const created = userMap[uid]?.tripsCreated;
    if (typeof created === 'number' && created > 0) {
      usersWithTripsCount++;
      totalTripsCreated += created;
    }
  }
  return { usersWithTripsCount, totalTripsCreated };
}
