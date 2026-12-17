import { describe, expect, it } from 'vitest';
import type { UserProfile } from '../../types';
import { ADMIN_UID } from '../constants/admin';
import {
  buildBatchPreview,
  chunkArray,
  computeBatchTripsSummary,
  formatAdminDateLabel,
  formatBatchResultMessage,
  formatHourRangeLabel,
  formatLastActiveLabel,
  formatLocalDateKey,
  getLastActiveTone,
  getLocalDayRange,
  getLocalHourRange,
  getRecentLocalDateKeys,
  groupUsersByLocalHour,
  sanitizeBatchTargetUids,
} from './adminUserGroups';

function makeUser(uid: string, createdAtMs: number, overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    uid,
    email: `${uid}@example.com`,
    displayName: `User ${uid}`,
    status: 'pending',
    tripQuota: 1,
    tripsCreated: 0,
    provider: 'google',
    createdAt: new Date(createdAtMs),
    ...overrides,
  };
}

describe('adminUserGroups date & hour helpers', () => {
  it('formats local date keys and generates recent 14 days sequentially', () => {
    const now = new Date(2026, 11, 17, 15, 30, 0); // 2026-12-17 15:30 local
    expect(formatLocalDateKey(now)).toBe('2026-12-17');

    const keys = getRecentLocalDateKeys(14, 0, now);
    expect(keys).toHaveLength(14);
    expect(keys[0]).toBe('2026-12-17');
    expect(keys[1]).toBe('2026-12-16');
    expect(keys[13]).toBe('2026-12-04');

    const older = getRecentLocalDateKeys(14, 14, now);
    expect(older[0]).toBe('2026-12-03');
  });

  it('computes exact local midnight boundaries for days and hours', () => {
    const { start, end } = getLocalDayRange('2026-12-17');
    expect(start.getFullYear()).toBe(2026);
    expect(start.getMonth()).toBe(11);
    expect(start.getDate()).toBe(17);
    expect(start.getHours()).toBe(0);
    expect(end.getTime() - start.getTime()).toBe(24 * 60 * 60 * 1000);

    const hRange = getLocalHourRange('2026-12-17', 14);
    expect(hRange.start.getHours()).toBe(14);
    expect(hRange.end.getHours()).toBe(15);
    expect(hRange.end.getTime() - hRange.start.getTime()).toBe(60 * 60 * 1000);
  });

  it('formats date labels for today, yesterday, and older M/D（週）', () => {
    const now = new Date(2026, 11, 17, 10, 0, 0); // 2026-12-17 (Thu)
    expect(formatAdminDateLabel('2026-12-17', now)).toBe('今天');
    expect(formatAdminDateLabel('2026-12-16', now)).toBe('昨天');
    expect(formatAdminDateLabel('2026-12-13', now)).toBe('12/13（日）');
    expect(formatHourRangeLabel(14)).toBe('14:00–14:59');
    expect(formatHourRangeLabel(3)).toBe('03:00–03:59');
  });

  it('groups users by local hour descending and ignores users without createdAt', () => {
    const u1 = makeUser('u1', new Date(2026, 11, 17, 9, 15).getTime());
    const u2 = makeUser('u2', new Date(2026, 11, 17, 14, 5).getTime());
    const u3 = makeUser('u3', new Date(2026, 11, 17, 14, 55).getTime());
    const uNoDate = makeUser('u4', 0, { createdAt: undefined });

    const groups = groupUsersByLocalHour([u3, u2, u1, uNoDate]);
    expect(groups.map((g) => g.hour)).toEqual([14, 9]);
    expect(groups[0].label).toBe('14:00–14:59');
    expect(groups[0].users.map((u) => u.uid)).toEqual(['u3', 'u2']);
    expect(groups[1].users.map((u) => u.uid)).toEqual(['u1']);
  });
});

describe('adminUserGroups batch helpers', () => {
  it('excludes ADMIN_UID, extraExcludeUid, empty strings, and duplicates', () => {
    const sanitized = sanitizeBatchTargetUids(
      ['u1', ADMIN_UID, 'u2', 'u1', '', '  ', 'self-admin'],
      'self-admin'
    );
    expect(sanitized).toEqual(['u1', 'u2']);
  });

  it('chunks 450 items into 400 + 50 and supports chunkSize=10', () => {
    const uids = Array.from({ length: 450 }, (_, i) => `user-${i}`);
    const defaultChunks = chunkArray(uids, 400);
    expect(defaultChunks).toHaveLength(2);
    expect(defaultChunks[0]).toHaveLength(400);
    expect(defaultChunks[1]).toHaveLength(50);

    const smallChunks = chunkArray(uids.slice(0, 25), 10);
    expect(smallChunks.map((c) => c.length)).toEqual([10, 10, 5]);
  });

  it('builds confirmation preview with first 5 users and remaining count', () => {
    const users = Array.from({ length: 8 }, (_, i) =>
      makeUser(`u${i + 1}`, Date.now(), { displayName: `使用者${i + 1}`, email: `u${i + 1}@t.co` })
    );
    const map = Object.fromEntries(users.map((u) => [u.uid, u]));
    const preview = buildBatchPreview(
      users.map((u) => u.uid),
      map
    );
    expect(preview.total).toBe(8);
    expect(preview.previewUsers).toHaveLength(5);
    expect(preview.previewUsers[0].displayName).toBe('使用者1');
    expect(preview.remainingCount).toBe(3);
  });

  it('formats batch result messages cleanly', () => {
    expect(formatBatchResultMessage('approve', { succeeded: 5, failed: [], skipped: 2 })).toBe(
      '已核准 5 位（已略過 2 位原已啟用）'
    );
    expect(formatBatchResultMessage('disable', { succeeded: 10, failed: [] })).toBe('已停用 10 位');
    expect(formatBatchResultMessage('delete', { succeeded: 390, failed: ['a', 'b'] })).toBe(
      '已刪除 390 位，失敗 2 位'
    );
  });

  it('formats lastActiveAt relative labels and status dot tones accurately', () => {
    const now = new Date(2026, 11, 17, 15, 0, 0);
    const nowMs = now.getTime();
    const DAY = 24 * 60 * 60 * 1000;

    expect(formatLastActiveLabel(undefined, now)).toBe('尚無紀錄');
    expect(getLastActiveTone(undefined, 7, 30, nowMs)).toBe('none');

    const todayEarlier = new Date(2026, 11, 17, 9, 5, 0);
    expect(formatLastActiveLabel(todayEarlier, now)).toBe('今天 09:05');
    expect(getLastActiveTone(todayEarlier, 7, 30, nowMs)).toBe('active');

    const yesterday = new Date(2026, 11, 16, 20, 0, 0);
    expect(formatLastActiveLabel(yesterday, now)).toBe('昨天');
    expect(getLastActiveTone(yesterday, 7, 30, nowMs)).toBe('active');

    const tenDaysAgo = new Date(nowMs - 10 * DAY);
    expect(formatLastActiveLabel(tenDaysAgo, now)).toBe('10 天前');
    expect(getLastActiveTone(tenDaysAgo, 7, 30, nowMs)).toBe('idle_warn');

    const fortyFiveDaysAgo = new Date(nowMs - 45 * DAY);
    expect(formatLastActiveLabel(fortyFiveDaysAgo, now)).toBe('1 個月前');
    expect(getLastActiveTone(fortyFiveDaysAgo, 7, 30, nowMs)).toBe('idle_long');
  });

  it('computes batch created trips summary across selected users', () => {
    const u1 = makeUser('u1', Date.now(), { tripsCreated: 0 });
    const u2 = makeUser('u2', Date.now(), { tripsCreated: 3 });
    const u3 = makeUser('u3', Date.now(), { tripsCreated: 2 });
    const summary = computeBatchTripsSummary(['u1', 'u2', 'u3', 'missing'], {
      u1,
      u2,
      u3,
    });
    expect(summary).toEqual({ usersWithTripsCount: 2, totalTripsCreated: 5 });
  });
});
