import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  canOpenTrip,
  isNetworkOrOfflineError,
  isPermissionOrNotFoundError,
  NOT_TRIP_MEMBER_MESSAGE,
} from './tripAccess';
import {
  getCachedTrip,
  getCachedTripAsync,
  setCachedTrip,
  clearAllTripCaches,
  purgeLegacyTripCaches,
  getCachedSavedTrips,
  setCachedSavedTrips,
} from '../../utils/tripCache';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe('canOpenTrip｜行程開啟權限判斷', () => {
  it('允許成員開啟行程', () => {
    const res = canOpenTrip(
      { ownerUid: 'owner-1', memberUids: ['owner-1', 'member-2'] },
      'member-2',
      false
    );
    expect(res).toEqual({ allowed: true });
  });

  it('允許擁有者開啟行程（即使舊資料未寫入 memberUids）', () => {
    const res = canOpenTrip({ ownerUid: 'owner-1' }, 'owner-1', false);
    expect(res).toEqual({ allowed: true });
  });

  it('拒絕非成員開啟行程並回傳邀請碼提示訊息', () => {
    const res = canOpenTrip(
      { ownerUid: 'owner-1', memberUids: ['owner-1', 'member-2'] },
      'stranger-9',
      false
    );
    expect(res.allowed).toBe(false);
    expect(res.reason).toBe('not-member');
    expect(res.message).toBe(NOT_TRIP_MEMBER_MESSAGE);
  });

  it('拒絕未登入使用者開啟行程', () => {
    const summary = { ownerUid: 'owner-1', memberUids: ['owner-1'] };
    expect(canOpenTrip(summary, '', false).allowed).toBe(false);
    expect(canOpenTrip(summary, null, false).allowed).toBe(false);
    expect(canOpenTrip(summary, undefined, false).allowed).toBe(false);
    expect(canOpenTrip(summary, '', true).allowed).toBe(false);
  });

  it('允許超級管理員開啟存在的行程', () => {
    const res = canOpenTrip(
      { ownerUid: 'owner-1', memberUids: ['owner-1'] },
      'admin-uid',
      true
    );
    expect(res).toEqual({ allowed: true });
  });

  it('permission-denied 或 not-found 或空資料一律拒絕且不視為離線', () => {
    expect(canOpenTrip({ code: 'permission-denied' }, 'member-2', false).allowed).toBe(false);
    expect(canOpenTrip({ error: 'permission-denied' }, 'admin-uid', true).allowed).toBe(false);
    expect(canOpenTrip({ code: 'not-found' }, 'owner-1', false).allowed).toBe(false);
    expect(canOpenTrip(null, 'owner-1', false).allowed).toBe(false);

    expect(isPermissionOrNotFoundError({ code: 'permission-denied' })).toBe(true);
    expect(isPermissionOrNotFoundError({ code: 'firestore/not-found' })).toBe(true);
    expect(isNetworkOrOfflineError({ code: 'permission-denied' })).toBe(false);
    expect(isNetworkOrOfflineError({ code: 'not-found' })).toBe(false);
    expect(isNetworkOrOfflineError({ code: 'unavailable' })).toBe(true);
  });
});

describe('tripCache｜使用者快取隔離與登出清除', () => {
  const originalWindow = globalThis.window;

  beforeEach(async () => {
    const mockStorage = createMemoryStorage();
    Object.defineProperty(globalThis, 'window', {
      value: {
        localStorage: mockStorage,
        indexedDB: undefined,
      },
      configurable: true,
    });
    await clearAllTripCaches();
  });

  afterEach(async () => {
    await clearAllTripCaches();
    Object.defineProperty(globalThis, 'window', {
      value: originalWindow,
      configurable: true,
    });
  });

  it('帳號 A 存入的快取，帳號 B 讀取必須為 miss（null），只有 A 讀得到', async () => {
    const tripData = {
      id: 'TRIP66',
      name: '瑞士之旅',
      ownerUid: 'uid-A',
      memberUids: ['uid-A'],
      tripDays: [{ date: '2026-06-01', location: 'Zürich' }],
    };

    setCachedTrip('TRIP66', tripData, 'uid-A');

    expect(getCachedTrip('TRIP66', 'uid-A')?.name).toBe('瑞士之旅');
    expect((await getCachedTripAsync('TRIP66', 'uid-A'))?.name).toBe('瑞士之旅');

    expect(getCachedTrip('TRIP66', 'uid-B')).toBeNull();
    expect(await getCachedTripAsync('TRIP66', 'uid-B')).toBeNull();
  });

  it('未登入時不得讀寫快取', async () => {
    setCachedTrip('TRIP66', { id: 'TRIP66', name: '秘密行程' }, '');
    setCachedTrip('TRIP66', { id: 'TRIP66', name: '秘密行程' }, null);

    expect(getCachedTrip('TRIP66', '')).toBeNull();
    expect(await getCachedTripAsync('TRIP66', null)).toBeNull();
    expect(window.localStorage.length).toBe(0);
  });

  it('舊格式（沒有 uid）的快取視為不存在，且啟動清理會移除舊格式並保留目前使用者的快取', () => {
    window.localStorage.setItem(
      'trip_mochi_cache_TRIP66',
      JSON.stringify({ data: { id: 'TRIP66', name: '舊快取' }, cachedAt: 12345 })
    );
    window.localStorage.setItem(
      'trip_mochi_index',
      JSON.stringify([{ id: 'TRIP66', name: '舊列表', date: '2026-01-01' }])
    );

    expect(getCachedTrip('TRIP66', 'uid-A')).toBeNull();

    setCachedTrip('TRIP77', { id: 'TRIP77', name: '新格式行程' }, 'uid-A');
    purgeLegacyTripCaches('uid-A');

    expect(window.localStorage.getItem('trip_mochi_cache_TRIP66')).toBeNull();
    expect(window.localStorage.getItem('trip_mochi_index')).toBeNull();
    expect(getCachedTrip('TRIP77', 'uid-A')?.name).toBe('新格式行程');
  });

  it('登出或切換帳號執行 clearAllTripCaches 後，行程與列表快取全部清空', async () => {
    setCachedTrip('TRIP66', { id: 'TRIP66', name: '瑞士之旅' }, 'uid-A');
    setCachedSavedTrips('uid-A', [{ id: 'TRIP66', name: '瑞士之旅', date: '2026-06-01' }]);
    window.localStorage.setItem('TRIP66', 'legacy-trip-key');

    expect(getCachedSavedTrips('uid-A')).toHaveLength(1);
    expect(getCachedSavedTrips('uid-B')).toHaveLength(0);

    await clearAllTripCaches(['TRIP66']);

    expect(getCachedTrip('TRIP66', 'uid-A')).toBeNull();
    expect(await getCachedTripAsync('TRIP66', 'uid-A')).toBeNull();
    expect(getCachedSavedTrips('uid-A')).toHaveLength(0);
    expect(window.localStorage.getItem('TRIP66')).toBeNull();
    expect(window.localStorage.length).toBe(0);
  });
});
