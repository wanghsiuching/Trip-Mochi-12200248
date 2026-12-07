import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PocketItem, ScheduleItem, TripDay } from '../types';

const firestoreMocks = vi.hoisted(() => {
  const batchSet = vi.fn();
  const batchDelete = vi.fn();
  const batchUpdate = vi.fn();
  const batchCommit = vi.fn(async () => undefined);
  const getDocsMock = vi.fn(async () => ({ docs: [] }));
  const docMock = vi.fn((_db: unknown, ...segments: string[]) => ({
    path: segments.join('/'),
    id: segments[segments.length - 1],
  }));
  const collectionMock = vi.fn((_db: unknown, ...segments: string[]) => ({
    path: segments.join('/'),
  }));
  const writeBatchMock = vi.fn(() => ({
    set: batchSet,
    delete: batchDelete,
    update: batchUpdate,
    commit: batchCommit,
  }));

  return {
    batchSet,
    batchDelete,
    batchUpdate,
    batchCommit,
    getDocsMock,
    docMock,
    collectionMock,
    writeBatchMock,
  };
});

vi.mock('../firebase', () => ({
  db: { __mockDb: true },
}));

vi.mock('firebase/firestore', () => ({
  doc: firestoreMocks.docMock,
  setDoc: vi.fn(async () => undefined),
  getDoc: vi.fn(async () => ({ exists: () => false, data: () => undefined })),
  deleteDoc: vi.fn(async () => undefined),
  updateDoc: vi.fn(async () => undefined),
  deleteField: vi.fn(() => '__deleteField__'),
  collection: firestoreMocks.collectionMock,
  getDocs: firestoreMocks.getDocsMock,
  onSnapshot: vi.fn(() => () => undefined),
  arrayUnion: vi.fn((v: unknown) => v),
  arrayRemove: vi.fn((v: unknown) => v),
  writeBatch: firestoreMocks.writeBatchMock,
  increment: vi.fn((n: number) => n),
  query: vi.fn((...args: unknown[]) => args),
  where: vi.fn((...args: unknown[]) => args),
  limit: vi.fn((n: number) => n),
  serverTimestamp: vi.fn(() => 'serverTimestamp'),
  Timestamp: class MockTimestamp {
    seconds: number;
    nanoseconds: number;
    constructor(seconds = 0, nanoseconds = 0) {
      this.seconds = seconds;
      this.nanoseconds = nanoseconds;
    }
    static now = vi.fn(() => new MockTimestamp(0, 0));
    static fromDate = vi.fn((d: Date) => new MockTimestamp(Math.floor(d.getTime() / 1000), 0));
  },
}));

import {
  updateTripDayDateAndDetails,
  updateTripDaysAndSchedule,
  updateTripField,
} from './tripService';

describe('tripService schedule persistence (Tasks 1 & 3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('Task 1: does not delete remote cards omitted from local array when deletedItemIds is empty', async () => {
    const tripDays: TripDay[] = [
      { date: '2026-05-01', location: '東京', fruit: '🍓' },
      { date: '2026-05-02', location: '鎌倉', fruit: '🍊' },
    ];
    // Simulate collaborator B created "card-remote-by-collaborator", which is missing from A's local array
    const localItemsWithoutRemoteCard: ScheduleItem[] = [
      {
        id: 'card-local-1',
        date: '2026-05-01',
        time: '09:00',
        title: '東京車站',
        location: '東京',
        type: 'spot',
        order: 0,
      },
    ];

    await updateTripDaysAndSchedule('TRIP01', tripDays, localItemsWithoutRemoteCard);

    // Must NOT scan subcollection to diff & delete missing docs
    expect(firestoreMocks.getDocsMock).not.toHaveBeenCalled();
    expect(firestoreMocks.batchDelete).not.toHaveBeenCalled();

    // Caller-supplied item must be written with merge:true
    expect(firestoreMocks.batchSet).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'trips/TRIP01/scheduleItems/card-local-1' }),
      expect.objectContaining({ id: 'card-local-1', date: '2026-05-01', order: 0 }),
      { merge: true }
    );
    expect(firestoreMocks.batchCommit).toHaveBeenCalledTimes(1);
  });

  it('Task 1: deletes ONLY ids explicitly listed in deletedItemIds', async () => {
    const tripDays: TripDay[] = [{ date: '2026-05-01', location: '東京', fruit: '🍓' }];

    await updateTripDaysAndSchedule(
      'TRIP01',
      tripDays,
      [],
      ['day2-card-1', 'day2-card-2'],
      { scheduleOrderIds: ['day1-card-1'] }
    );

    expect(firestoreMocks.getDocsMock).not.toHaveBeenCalled();
    expect(firestoreMocks.batchDelete).toHaveBeenCalledTimes(2);
    expect(firestoreMocks.batchDelete).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'trips/TRIP01/scheduleItems/day2-card-1' })
    );
    expect(firestoreMocks.batchDelete).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'trips/TRIP01/scheduleItems/day2-card-2' })
    );
    expect(firestoreMocks.batchCommit).toHaveBeenCalledTimes(1);
  });

  it('Task 1: updateTripField(scheduleItems) also avoids scanning/deleting absent docs', async () => {
    const items: ScheduleItem[] = [
      {
        id: 'card-1',
        date: '2026-05-01',
        time: '10:00',
        title: '明治神宮',
        location: '原宿',
        type: 'spot',
        order: 0,
      },
    ];

    await updateTripField('TRIP01', 'scheduleItems', items);

    expect(firestoreMocks.getDocsMock).not.toHaveBeenCalled();
    expect(firestoreMocks.batchDelete).not.toHaveBeenCalled();
    expect(firestoreMocks.batchSet).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'trips/TRIP01/scheduleItems/card-1' }),
      expect.objectContaining({ id: 'card-1', date: '2026-05-01' }),
      { merge: true }
    );
    expect(firestoreMocks.batchCommit).toHaveBeenCalledTimes(1);
  });

  it('Task 3: updateTripDayDateAndDetails atomically updates affected scheduleItems date and pocketItems assignedDate', async () => {
    const allDays: TripDay[] = [
      { date: '2026-05-01', location: '東京', fruit: '🍓' },
      { date: '2026-05-02', location: '鎌倉', fruit: '🍊' },
    ];
    const allSchedule: ScheduleItem[] = [
      {
        id: 'c1',
        date: '2026-05-01',
        time: '18:00',
        title: '晴空塔夜景',
        location: '押上',
        type: 'spot',
        order: 0,
      },
      {
        id: 'c2',
        date: '2026-05-01',
        time: '09:00',
        title: '築地早市',
        location: '築地',
        type: 'food',
        order: 1,
      },
      {
        id: 'c3',
        date: '2026-05-02',
        time: '11:00',
        title: '鎌倉大佛',
        location: '長谷',
        type: 'spot',
        order: 0,
      },
    ];
    const allPockets: PocketItem[] = [
      { id: 'p1', category: 'food', title: '抹茶冰', createdAt: 1, assignedDate: '2026-05-01' },
      { id: 'p2', category: 'spot', title: '江之島', createdAt: 2, assignedDate: '2026-05-02' },
    ];

    await updateTripDayDateAndDetails(
      'TRIP01',
      '2026-05-01',
      '2026-05-10',
      '東京新區',
      '🍑',
      allDays,
      allSchedule,
      allPockets
    );

    expect(firestoreMocks.batchDelete).not.toHaveBeenCalled();

    // Affected schedule items follow new date while preserving manual order
    expect(firestoreMocks.batchSet).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'trips/TRIP01/scheduleItems/c1' }),
      expect.objectContaining({ id: 'c1', date: '2026-05-10', order: 0 }),
      { merge: true }
    );
    expect(firestoreMocks.batchSet).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'trips/TRIP01/scheduleItems/c2' }),
      expect.objectContaining({ id: 'c2', date: '2026-05-10', order: 1 }),
      { merge: true }
    );
    // Unaffected day item (c3) should NOT be rewritten
    expect(firestoreMocks.batchSet).not.toHaveBeenCalledWith(
      expect.objectContaining({ path: 'trips/TRIP01/scheduleItems/c3' }),
      expect.anything(),
      expect.anything()
    );

    // Affected pocket item assignedDate synced in same batch
    expect(firestoreMocks.batchSet).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'trips/TRIP01/pocketItems/p1' }),
      expect.objectContaining({ id: 'p1', assignedDate: '2026-05-10' }),
      { merge: true }
    );
    expect(firestoreMocks.batchSet).not.toHaveBeenCalledWith(
      expect.objectContaining({ path: 'trips/TRIP01/pocketItems/p2' }),
      expect.anything(),
      expect.anything()
    );

    // Root trip doc updated with sorted tripDays and dayCount
    expect(firestoreMocks.batchSet).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'trips/TRIP01' }),
      expect.objectContaining({
        dayCount: 2,
        tripDays: [
          { date: '2026-05-02', location: '鎌倉', fruit: '🍊' },
          { date: '2026-05-10', location: '東京新區', fruit: '🍑' },
        ],
      }),
      { merge: true }
    );
    expect(firestoreMocks.batchCommit).toHaveBeenCalledTimes(1);
  });
});
