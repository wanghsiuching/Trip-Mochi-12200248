import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_UID } from '../constants/admin';

const mocks = vi.hoisted(() => {
  const batchCommits: Array<{ ops: Array<{ type: 'update' | 'delete'; uid: string; data?: unknown }> }> = [];
  const countQueries: Array<{ filters: unknown[] }> = [];
  let failOnBatchIndex: number | null = null;
  let commitCounter = 0;
  let countResolver: (filters: unknown[]) => number = () => 0;

  return {
    batchCommits,
    countQueries,
    getDocsQueue: [] as Array<{ docs: Array<{ id: string; data: () => Record<string, unknown> }> }>,
    setFailOnBatchIndex(idx: number | null) {
      failOnBatchIndex = idx;
    },
    setCountResolver(fn: (filters: unknown[]) => number) {
      countResolver = fn;
    },
    reset() {
      batchCommits.length = 0;
      countQueries.length = 0;
      failOnBatchIndex = null;
      commitCounter = 0;
      countResolver = () => 0;
    },
    collection: vi.fn((_db: unknown, name: string) => ({ name })),
    doc: vi.fn((_db: unknown, col: string, id: string) => ({ col, id })),
    where: vi.fn((field: string, op: string, value: unknown) => ({ kind: 'where', field, op, value })),
    orderBy: vi.fn((field: string, dir: string = 'asc') => ({ kind: 'orderBy', field, dir })),
    limit: vi.fn((n: number) => ({ kind: 'limit', n })),
    startAfter: vi.fn((cursor: unknown) => ({ kind: 'startAfter', cursor })),
    query: vi.fn((col: unknown, ...constraints: unknown[]) => ({ col, constraints })),
    getDocs: vi.fn(async (_q: unknown) => ({ docs: [] })),
    getCountFromServer: vi.fn(async (q: { constraints: unknown[] }) => {
      countQueries.push({ filters: q.constraints });
      const val = countResolver(q.constraints);
      return {
        data: () => ({ count: val }),
      };
    }),
    writeBatch: vi.fn(() => {
      const ops: Array<{ type: 'update' | 'delete'; uid: string; data?: unknown }> = [];
      return {
        update: vi.fn((ref: { id: string }, data: unknown) => {
          ops.push({ type: 'update', uid: ref.id, data });
        }),
        delete: vi.fn((ref: { id: string }) => {
          ops.push({ type: 'delete', uid: ref.id });
        }),
        commit: vi.fn(async () => {
          const currentIdx = commitCounter++;
          batchCommits.push({ ops });
          if (failOnBatchIndex !== null && currentIdx === failOnBatchIndex) {
            throw new Error('simulated batch failure');
          }
        }),
      };
    }),
  };
});

vi.mock('../../firebase', () => ({
  db: { __mockDb: true },
}));

vi.mock('firebase/firestore', async () => {
  const actual = await vi.importActual<typeof import('firebase/firestore')>('firebase/firestore');
  return {
    ...actual,
    collection: mocks.collection,
    doc: mocks.doc,
    where: mocks.where,
    orderBy: mocks.orderBy,
    limit: mocks.limit,
    startAfter: mocks.startAfter,
    query: mocks.query,
    getDocs: mocks.getDocs,
    getCountFromServer: mocks.getCountFromServer,
    writeBatch: mocks.writeBatch,
  };
});

import {
  BATCH_WRITE_CHUNK_SIZE,
  batchDeleteAdminUsers,
  batchUpdateAdminUserStatus,
  fetchAdminUserActivitySummary,
  fetchAdminUserDaySummaries,
  fetchAdminUserUsageStats,
  fetchAdminUsersByLastActivePage,
  fetchAdminUsersSummary,
  isFirestoreIndexError,
} from './adminService';

describe('adminService batch operations', () => {
  beforeEach(() => {
    mocks.reset();
    vi.clearAllMocks();
  });

  it('uses chunk size 400 to batch 450 users into 2 sequential commits and excludes ADMIN_UID', async () => {
    expect(BATCH_WRITE_CHUNK_SIZE).toBe(400);
    const uids = [ADMIN_UID, ...Array.from({ length: 450 }, (_, i) => `u-${i}`)];
    const progressEvents: Array<[number, number]> = [];

    const res = await batchUpdateAdminUserStatus(uids, 'active', {
      onProgress: (done, total) => progressEvents.push([done, total]),
    });

    expect(res).toEqual({ succeeded: 450, failed: [] });
    expect(mocks.batchCommits).toHaveLength(2);
    expect(mocks.batchCommits[0].ops).toHaveLength(400);
    expect(mocks.batchCommits[1].ops).toHaveLength(50);
    expect(mocks.batchCommits.flatMap((b) => b.ops.map((o) => o.uid))).not.toContain(ADMIN_UID);
    expect(mocks.batchCommits[0].ops[0]).toEqual({
      type: 'update',
      uid: 'u-0',
      data: { status: 'active' },
    });
    expect(progressEvents).toEqual([
      [0, 450],
      [400, 450],
      [450, 450],
    ]);
  });

  it('continues remaining chunks when one batch fails and reports failed uids (chunkSize=10)', async () => {
    const uids = Array.from({ length: 25 }, (_, i) => `user-${i + 1}`);
    mocks.setFailOnBatchIndex(1);

    const res = await batchDeleteAdminUsers(uids, {
      chunkSize: 10,
    });

    expect(res.succeeded).toBe(15);
    expect(res.failed).toEqual(Array.from({ length: 10 }, (_, i) => `user-${i + 11}`));
    expect(mocks.batchCommits).toHaveLength(3);
    expect(mocks.batchCommits[0].ops.every((o) => o.type === 'delete')).toBe(true);
  });

  it('never updates or deletes ADMIN_UID or extraExcludeUid even if passed alone', async () => {
    const res1 = await batchUpdateAdminUserStatus([ADMIN_UID, 'extra-self'], 'disabled', {
      excludeUid: 'extra-self',
    });
    const res2 = await batchDeleteAdminUsers([ADMIN_UID]);

    expect(res1).toEqual({ succeeded: 0, failed: [] });
    expect(res2).toEqual({ succeeded: 0, failed: [] });
    expect(mocks.batchCommits).toHaveLength(0);
  });

  it('detects Firestore composite index errors cleanly', () => {
    expect(
      isFirestoreIndexError({
        code: 'failed-precondition',
        message: 'The query requires an index. You can create it here: https://console.firebase.google.com/...',
      })
    ).toBe(true);
    expect(isFirestoreIndexError({ code: 'permission-denied', message: 'Missing permissions' })).toBe(
      false
    );
  });
});

describe('adminService summary & day aggregation read efficiency', () => {
  beforeEach(() => {
    mocks.reset();
    vi.clearAllMocks();
  });

  it('runs exactly 3 getCountFromServer calls for fetchAdminUsersSummary', async () => {
    let idx = 0;
    mocks.setCountResolver(() => [12, 5, 3][idx++] ?? 0);
    const summary = await fetchAdminUsersSummary(new Date(2026, 11, 17, 13, 0, 0));
    expect(summary).toEqual({
      last24hCount: 12,
      todayCount: 5,
      pendingTotalCount: 3,
    });
    expect(mocks.getCountFromServer).toHaveBeenCalledTimes(3);
  });

  it('skips secondary count queries on 0-count days and reuses knownTodayAllCount', async () => {
    mocks.setCountResolver((constraints) => {
      const hasApprovedBy = constraints.some(
        (c) => (c as { field?: string }).field === 'approvedBy'
      );
      const hasStatusPending = constraints.some(
        (c) => (c as { field?: string; value?: string }).field === 'status' && (c as { value?: string }).value === 'pending'
      );
      if (hasApprovedBy) return 4;
      if (hasStatusPending) return 2;
      // Only 2026-12-16 has signups besides known today
      const firstStart = (constraints.find((c) => (c as { op?: string }).op === '>=') as { value?: { toDate: () => Date } })?.value?.toDate();
      if (firstStart && firstStart.getDate() === 16) return 7;
      return 0;
    });

    const dateKeys = ['2026-12-17', '2026-12-16', '2026-12-15'];
    const result = await fetchAdminUserDaySummaries(dateKeys, 'all', {
      knownTodayKey: '2026-12-17',
      knownTodayAllCount: 5,
    });

    expect(result.summaries).toEqual([
      { dateKey: '2026-12-17', totalCount: 5, pendingCount: 2, autoApprovedCount: 4 },
      { dateKey: '2026-12-16', totalCount: 7, pendingCount: 2, autoApprovedCount: 4 },
      { dateKey: '2026-12-15', totalCount: 0, pendingCount: 0, autoApprovedCount: 0 },
    ]);
    // 2 base queries (12-17 reused from summary) + 2*(pending + autoApproved) for the 2 non-zero days = 6 total
    expect(mocks.getCountFromServer).toHaveBeenCalledTimes(6);
  });

  it('degrades gracefully with friendly indexWarning when autoApprovedCount hits missing index', async () => {
    const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mocks.setCountResolver((constraints) => {
      const hasApprovedBy = constraints.some(
        (c) => (c as { field?: string }).field === 'approvedBy'
      );
      if (hasApprovedBy) {
        const err = new Error('The query requires an index: https://console.firebase.google.com/v1/r/project/x/indexes');
        (err as Error & { code?: string }).code = 'failed-precondition';
        throw err;
      }
      return 3;
    });

    const result = await fetchAdminUserDaySummaries(['2026-12-17'], 'all');
    expect(result.indexWarning).toBe('需要建立索引，請查看主控台');
    expect(result.missingIndexes).toEqual([
      {
        label: '自動核准每日計數（approvedBy + createdAt）',
        url: 'https://console.firebase.google.com/v1/r/project/x/indexes',
      },
    ]);
    expect(result.summaries).toEqual([
      { dateKey: '2026-12-17', totalCount: 3, pendingCount: 3, autoApprovedCount: null },
    ]);
    consoleSpy.mockRestore();
  });
});

describe('adminService activity summary, last-active filters & usage stats', () => {
  beforeEach(() => {
    mocks.reset();
    vi.clearAllMocks();
  });

  it('computes noRecordCount by subtracting active buckets without an extra query (5 count queries total)', async () => {
    let idx = 0;
    // activeTotal=100, recent=40, midIdle=25, deepIdle=15, neverCreated=12 => noRecord = 100 - (40+25+15) = 20
    mocks.setCountResolver(() => [100, 40, 25, 15, 12][idx++] ?? 0);

    const summary = await fetchAdminUserActivitySummary(7, 30, new Date(2026, 11, 17, 12, 0, 0));
    expect(summary).toEqual({
      activeTotalCount: 100,
      recentActiveCount: 40,
      midIdleCount: 25,
      deepIdleCount: 15,
      neverCreatedTripCount: 12,
      noRecordCount: 20,
      indexWarning: null,
      missingIndexes: [],
    });
    expect(mocks.getCountFromServer).toHaveBeenCalledTimes(5);
  });

  it('clamps noRecordCount at 0 even if counts shift concurrently', async () => {
    let idx = 0;
    mocks.setCountResolver(() => [10, 8, 4, 2, 0][idx++] ?? 0);
    const summary = await fetchAdminUserActivitySummary(7, 30);
    expect(summary.noRecordCount).toBe(0);
  });

  it('queries ownerUid and memberUids counts for lazy user usage stats', async () => {
    mocks.setCountResolver((constraints) => {
      const hasOwner = constraints.some((c) => (c as { field?: string }).field === 'ownerUid');
      return hasOwner ? 3 : 5;
    });
    const stats = await fetchAdminUserUsageStats('user-abc');
    expect(stats).toEqual({ ownedTripsCount: 3, joinedTripsCount: 5 });
    expect(mocks.getCountFromServer).toHaveBeenCalledTimes(2);
  });

  it('builds expected orderBy direction and limit(50) for last-active filters & maps index error cleanly', async () => {
    mocks.getDocs.mockResolvedValueOnce({
      docs: [
        {
          id: 'u-1',
          data: () => ({
            email: 'u1@test.com',
            displayName: 'U1',
            status: 'active',
            tripQuota: 2,
            tripsCreated: 1,
            provider: 'google',
            approvedBy: 'auto',
            lastActiveAt: 1_700_000_000_000,
          }),
        },
      ],
    } as never);

    const res = await fetchAdminUsersByLastActivePage({
      filter: 'recent',
      activeDays: 7,
      idleDays: 30,
    });
    expect(res.items).toHaveLength(1);
    expect(res.items[0].approvedBy).toBe('auto');
    expect(res.items[0].lastActiveAt).toBe(1_700_000_000_000);
    expect(mocks.orderBy).toHaveBeenCalledWith('lastActiveAt', 'desc');
    expect(mocks.limit).toHaveBeenCalledWith(50);

    const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const idxErr = new Error('The query requires an index');
    (idxErr as Error & { code?: string }).code = 'failed-precondition';
    mocks.getDocs.mockRejectedValueOnce(idxErr);

    await expect(
      fetchAdminUsersByLastActivePage({ filter: 'never_created' })
    ).rejects.toThrow('需要建立索引，請查看主控台');
    consoleSpy.mockRestore();
  });
});
