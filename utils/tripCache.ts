import type { SavedTrip } from '../types';
import { deduplicateSavedTrips } from '../src/utils/tripAccess';

/**
 * tripCache.ts - User-Isolated Hybrid High-Capacity Caching Engine for Trip Mochi
 *
 * Features:
 * 1. Strict per-user isolation: keys use `${uid}:${tripId}` and every payload stores `cachedForUid`.
 *    Legacy caches without `cachedForUid` (or belonging to a different uid) are rejected and purged.
 * 2. In-Memory Cache: 0ms instant retrieval for the active user session.
 * 3. IndexedDB Persistent Store (50MB+ quota): Stores full trip data including high-res photos.
 * 4. LocalStorage Synchronous Fallback + uid-scoped savedTrips temporary index.
 */

const CACHE_PREFIX = 'trip_mochi_cache_';
const LEGACY_SAVED_TRIPS_KEY = 'trip_mochi_index';
const SAVED_TRIPS_PREFIX = 'trip_mochi_index_v2_';
const IDB_DB_NAME = 'trip_mochi_storage_v1';
const IDB_STORE_NAME = 'trip_data';

export interface CachedTripData {
  data: any;
  cachedAt: number;
  cachedForUid: string;
}

// In-memory cache keyed by `${uid}:${tripId}`
const memoryCache = new Map<string, CachedTripData>();

const buildCacheKey = (tripId: string, uid: string): string => {
  return `${uid.trim()}:${tripId.trim()}`;
};

const isValidCachePayload = (value: unknown, expectedUid: string): value is CachedTripData => {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<CachedTripData>;
  return (
    typeof candidate.cachedForUid === 'string' &&
    candidate.cachedForUid === expectedUid &&
    Boolean(candidate.data) &&
    typeof candidate.data === 'object'
  );
};

/**
 * Open or create IndexedDB instance for high-capacity trip storage
 */
const openDatabase = (): Promise<IDBDatabase | null> => {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(IDB_DB_NAME, 1);

      request.onupgradeneeded = (event: IDBVersionChangeEvent) => {
        const db = (event.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
          db.createObjectStore(IDB_STORE_NAME);
        }
      };

      request.onsuccess = () => {
        resolve(request.result);
      };

      request.onerror = (err) => {
        console.warn('[tripCache] IndexedDB open error:', err);
        resolve(null);
      };
    } catch (e) {
      console.warn('[tripCache] IndexedDB initialization error:', e);
      resolve(null);
    }
  });
};

/**
 * Retrieve full cached trip data from IndexedDB for a specific signed-in user.
 * Returns null if `uid` is missing or if the entry does not match `uid`.
 */
export const getCachedTripAsync = async (
  tripId: string,
  uid?: string | null
): Promise<any | null> => {
  const cleanUid = typeof uid === 'string' ? uid.trim() : '';
  const cleanTripId = typeof tripId === 'string' ? tripId.trim() : '';
  if (!cleanTripId || !cleanUid || typeof window === 'undefined') return null;

  const cacheKey = buildCacheKey(cleanTripId, cleanUid);

  // 1. Check memory cache first
  const mem = memoryCache.get(cacheKey);
  if (isValidCachePayload(mem, cleanUid)) {
    return mem.data;
  }

  // 2. Read from IndexedDB
  try {
    const db = await openDatabase();
    if (db) {
      const result = await new Promise<CachedTripData | null>((resolve) => {
        try {
          const transaction = db.transaction(IDB_STORE_NAME, 'readonly');
          const store = transaction.objectStore(IDB_STORE_NAME);
          const request = store.get(cacheKey);

          request.onsuccess = () => {
            const val = request.result;
            if (isValidCachePayload(val, cleanUid)) {
              resolve(val);
            } else {
              resolve(null);
            }
          };

          request.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });

      if (result) {
        memoryCache.set(cacheKey, result);
        return result.data;
      }
    }
  } catch (err) {
    console.warn('[tripCache] getCachedTripAsync error:', err);
  }

  // 3. Fallback to localStorage
  return getCachedTrip(cleanTripId, cleanUid);
};

/**
 * Synchronous retrieve cached trip data for a specific signed-in user.
 */
export const getCachedTrip = (tripId: string, uid?: string | null): any | null => {
  const cleanUid = typeof uid === 'string' ? uid.trim() : '';
  const cleanTripId = typeof tripId === 'string' ? tripId.trim() : '';
  if (!cleanTripId || !cleanUid || typeof window === 'undefined') return null;

  const cacheKey = buildCacheKey(cleanTripId, cleanUid);

  // Check memory cache first
  const mem = memoryCache.get(cacheKey);
  if (isValidCachePayload(mem, cleanUid)) {
    return mem.data;
  }

  try {
    const lsKey = `${CACHE_PREFIX}${cacheKey}`;
    const raw = window.localStorage.getItem(lsKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!isValidCachePayload(parsed, cleanUid)) {
      window.localStorage.removeItem(lsKey);
      return null;
    }
    memoryCache.set(cacheKey, parsed);
    return parsed.data;
  } catch (err) {
    console.warn('[tripCache] Failed to read cached trip:', err);
    return null;
  }
};

/**
 * Persist trip data for a specific signed-in user to memory, IndexedDB, and localStorage.
 * Does nothing when `uid` is empty (unauthenticated).
 */
export const setCachedTrip = (
  tripId: string,
  tripData: any,
  uid?: string | null
): void => {
  const cleanUid = typeof uid === 'string' ? uid.trim() : '';
  const cleanTripId = typeof tripId === 'string' ? tripId.trim() : '';
  if (!cleanTripId || !tripData || !cleanUid || typeof window === 'undefined') return;

  const cacheKey = buildCacheKey(cleanTripId, cleanUid);
  const lsKey = `${CACHE_PREFIX}${cacheKey}`;

  try {
    const prevEntry = memoryCache.get(cacheKey);
    const prev = isValidCachePayload(prevEntry, cleanUid)
      ? prevEntry.data
      : getCachedTrip(cleanTripId, cleanUid);

    // Merge pocket items defensively by ID to prevent dropping any items or fields
    const pocketMap = new Map<string, any>();
    if (prev?.pocketItems && Array.isArray(prev.pocketItems)) {
      for (const p of prev.pocketItems) {
        if (p && p.id) pocketMap.set(String(p.id), p);
      }
    }
    if (tripData.pocketItems && Array.isArray(tripData.pocketItems)) {
      for (const p of tripData.pocketItems) {
        if (p && p.id) {
          const old = pocketMap.get(String(p.id));
          pocketMap.set(String(p.id), old ? { ...old, ...p } : p);
        }
      }
    }
    const mergedPocketItems = pocketMap.size > 0
      ? Array.from(pocketMap.values())
      : (Array.isArray(tripData.pocketItems) ? tripData.pocketItems : (prev?.pocketItems || []));

    // Merge journals defensively to never drop photos if a partial update arrived
    const journalMap = new Map<string, any>();
    if (prev?.journals && Array.isArray(prev.journals)) {
      for (const j of prev.journals) {
        if (j && j.id) journalMap.set(String(j.id), j);
      }
    }
    if (tripData.journals && Array.isArray(tripData.journals)) {
      for (const j of tripData.journals) {
        if (j && j.id) {
          const old = journalMap.get(String(j.id));
          const photos = (Array.isArray(j.photos) && j.photos.length > 0)
            ? j.photos
            : (Array.isArray((j as any).images) && (j as any).images.length > 0)
            ? (j as any).images
            : (old?.photos || (old as any)?.images || []);

          journalMap.set(String(j.id), {
            ...(old || {}),
            ...j,
            photos
          });
        }
      }
    }
    const mergedJournals = journalMap.size > 0
      ? Array.from(journalMap.values())
      : (Array.isArray(tripData.journals) ? tripData.journals : (prev?.journals || []));

    const mergedData = {
      ...(prev || {}),
      ...tripData,
      pocketItems: mergedPocketItems,
      scheduleItems: (Array.isArray(tripData.scheduleItems) && tripData.scheduleItems.length > 0)
        ? tripData.scheduleItems
        : (prev?.scheduleItems || tripData.scheduleItems || []),
      journals: mergedJournals
    };

    const payload: CachedTripData = {
      data: mergedData,
      cachedAt: Date.now(),
      cachedForUid: cleanUid,
    };

    // 1. Update in-memory cache
    memoryCache.set(cacheKey, payload);

    // 2. Save full data (including ALL high-res photos) to IndexedDB asynchronously
    openDatabase().then(db => {
      if (db) {
        try {
          const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
          const store = tx.objectStore(IDB_STORE_NAME);
          store.put(payload, cacheKey);
        } catch (idbErr) {
          console.warn('[tripCache] IndexedDB save error:', idbErr);
        }
      }
    }).catch(() => {});

    // 3. Save to localStorage (with fallback if 5MB quota is exceeded)
    try {
      const serialized = JSON.stringify(payload);
      window.localStorage.setItem(lsKey, serialized);
    } catch {
      try {
        for (let i = window.localStorage.length - 1; i >= 0; i--) {
          const key = window.localStorage.key(i);
          if (key && key.startsWith(CACHE_PREFIX) && key !== lsKey) {
            window.localStorage.removeItem(key);
          }
        }
        window.localStorage.setItem(lsKey, JSON.stringify(payload));
      } catch {
        try {
          const lightweightData = {
            ...mergedData,
            scheduleItems: Array.isArray(mergedData.scheduleItems)
              ? mergedData.scheduleItems.map((item: any) => ({ ...item, images: (item.images || []).slice(0, 1) }))
              : [],
            pocketItems: Array.isArray(mergedData.pocketItems)
              ? mergedData.pocketItems.map((p: any) => ({ ...p, images: (p.images || []).slice(0, 1) }))
              : [],
            journals: Array.isArray(mergedData.journals)
              ? mergedData.journals.map((j: any) => ({ ...j, photos: (j.photos || []).slice(0, 1) }))
              : []
          };
          const lightweightPayload: CachedTripData = {
            data: lightweightData,
            cachedAt: Date.now(),
            cachedForUid: cleanUid,
          };
          window.localStorage.setItem(lsKey, JSON.stringify(lightweightPayload));
        } catch (_) {}
      }
    }
  } catch (err) {
    console.warn('[tripCache] setCachedTrip error:', err);
  }
};

/**
 * Remove cached trip data for a trip (for specified uid, or across all uids when uid is omitted).
 */
export const clearCachedTrip = (tripId: string, uid?: string | null): void => {
  const cleanTripId = typeof tripId === 'string' ? tripId.trim() : '';
  const cleanUid = typeof uid === 'string' ? uid.trim() : '';
  if (!cleanTripId || typeof window === 'undefined') return;

  if (cleanUid) {
    const cacheKey = buildCacheKey(cleanTripId, cleanUid);
    memoryCache.delete(cacheKey);
    try {
      window.localStorage.removeItem(`${CACHE_PREFIX}${cacheKey}`);
      window.localStorage.removeItem(`${CACHE_PREFIX}${cleanTripId}`);
    } catch (_) {}

    openDatabase().then(db => {
      if (db) {
        try {
          const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
          const store = tx.objectStore(IDB_STORE_NAME);
          store.delete(cacheKey);
          store.delete(cleanTripId);
        } catch (_) {}
      }
    }).catch(() => {});
    return;
  }

  for (const key of Array.from(memoryCache.keys())) {
    if (key === cleanTripId || key.endsWith(`:${cleanTripId}`)) {
      memoryCache.delete(key);
    }
  }

  try {
    for (let i = window.localStorage.length - 1; i >= 0; i--) {
      const k = window.localStorage.key(i);
      if (
        k &&
        (k === `${CACHE_PREFIX}${cleanTripId}` ||
          (k.startsWith(CACHE_PREFIX) && k.endsWith(`:${cleanTripId}`)) ||
          k === cleanTripId)
      ) {
        window.localStorage.removeItem(k);
      }
    }
  } catch (_) {}

  openDatabase().then(db => {
    if (db) {
      try {
        const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
        const store = tx.objectStore(IDB_STORE_NAME);
        store.delete(cleanTripId);
        if (typeof store.getAllKeys === 'function') {
          const keysReq = store.getAllKeys();
          keysReq.onsuccess = () => {
            for (const key of keysReq.result || []) {
              const s = String(key);
              if (s === cleanTripId || s.endsWith(`:${cleanTripId}`)) {
                store.delete(key);
              }
            }
          };
        }
      } catch (_) {}
    }
  }).catch(() => {});
};

/**
 * Purges legacy caches without uid scoping, and (when `activeUid` is provided)
 * removes any caches belonging to a different uid.
 */
export const purgeLegacyTripCaches = (activeUid?: string | null): void => {
  if (typeof window === 'undefined') return;
  const cleanActiveUid = typeof activeUid === 'string' ? activeUid.trim() : '';

  for (const key of Array.from(memoryCache.keys())) {
    const entry = memoryCache.get(key);
    if (
      !key.includes(':') ||
      !entry?.cachedForUid ||
      (cleanActiveUid && entry.cachedForUid !== cleanActiveUid)
    ) {
      memoryCache.delete(key);
    }
  }

  try {
    window.localStorage.removeItem(LEGACY_SAVED_TRIPS_KEY);
    for (let i = window.localStorage.length - 1; i >= 0; i--) {
      const k = window.localStorage.key(i);
      if (!k) continue;

      if (k.startsWith(SAVED_TRIPS_PREFIX)) {
        if (cleanActiveUid && k !== `${SAVED_TRIPS_PREFIX}${cleanActiveUid}`) {
          window.localStorage.removeItem(k);
        }
        continue;
      }

      if (k.startsWith(CACHE_PREFIX)) {
        const suffix = k.slice(CACHE_PREFIX.length);
        if (!suffix.includes(':')) {
          window.localStorage.removeItem(k);
          continue;
        }
        if (cleanActiveUid && !suffix.startsWith(`${cleanActiveUid}:`)) {
          window.localStorage.removeItem(k);
          continue;
        }
        try {
          const parsed = JSON.parse(window.localStorage.getItem(k) || '');
          if (
            !parsed ||
            typeof parsed.cachedForUid !== 'string' ||
            (cleanActiveUid && parsed.cachedForUid !== cleanActiveUid)
          ) {
            window.localStorage.removeItem(k);
          }
        } catch {
          window.localStorage.removeItem(k);
        }
      }
    }
  } catch (_) {}

  openDatabase().then(db => {
    if (!db) return;
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IDB_STORE_NAME);
      if (typeof store.openCursor === 'function') {
        const cursorReq = store.openCursor();
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor) return;
          const keyStr = String(cursor.key);
          const val = cursor.value as Partial<CachedTripData> | undefined;
          const isLegacyKey = !keyStr.includes(':');
          const missingUid = !val || typeof val.cachedForUid !== 'string';
          const wrongUid = Boolean(cleanActiveUid && val?.cachedForUid !== cleanActiveUid);
          if (isLegacyKey || missingUid || wrongUid) {
            cursor.delete();
          }
          cursor.continue();
        };
      }
    } catch (_) {}
  }).catch(() => {});
};

/**
 * Clears all trip caches (memory, localStorage, and IndexedDB) and all savedTrips caches.
 * Called on sign-out or when switching authenticated users.
 */
export const clearAllTripCaches = async (knownTripIds: string[] = []): Promise<void> => {
  memoryCache.clear();
  if (typeof window === 'undefined') return;

  const knownIdSet = new Set(
    knownTripIds.map((id) => String(id).trim()).filter(Boolean)
  );

  try {
    window.localStorage.removeItem(LEGACY_SAVED_TRIPS_KEY);
    for (let i = window.localStorage.length - 1; i >= 0; i--) {
      const k = window.localStorage.key(i);
      if (!k) continue;
      if (
        k.startsWith(CACHE_PREFIX) ||
        k.startsWith(SAVED_TRIPS_PREFIX) ||
        knownIdSet.has(k) ||
        /^[A-Z0-9]{6}$/.test(k)
      ) {
        window.localStorage.removeItem(k);
      }
    }
  } catch (_) {}

  try {
    const db = await openDatabase();
    if (db) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
          const req = tx.objectStore(IDB_STORE_NAME).clear();
          req.onsuccess = () => resolve();
          req.onerror = () => resolve();
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }
  } catch (_) {}
};

export const getCachedSavedTrips = (uid?: string | null): SavedTrip[] => {
  const cleanUid = typeof uid === 'string' ? uid.trim() : '';
  if (!cleanUid || typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${SAVED_TRIPS_PREFIX}${cleanUid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return deduplicateSavedTrips(parsed);
  } catch {
    return [];
  }
};

export const setCachedSavedTrips = (uid: string | null | undefined, trips: SavedTrip[]): void => {
  const cleanUid = typeof uid === 'string' ? uid.trim() : '';
  if (!cleanUid || typeof window === 'undefined') return;
  try {
    const unique = deduplicateSavedTrips(trips);
    const key = `${SAVED_TRIPS_PREFIX}${cleanUid}`;
    if (unique.length === 0) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(unique));
    }
  } catch (_) {}
};

export const clearCachedSavedTrips = (uid?: string | null): void => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LEGACY_SAVED_TRIPS_KEY);
    if (uid && uid.trim()) {
      window.localStorage.removeItem(`${SAVED_TRIPS_PREFIX}${uid.trim()}`);
      return;
    }
    for (let i = window.localStorage.length - 1; i >= 0; i--) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(SAVED_TRIPS_PREFIX)) {
        window.localStorage.removeItem(k);
      }
    }
  } catch (_) {}
};
