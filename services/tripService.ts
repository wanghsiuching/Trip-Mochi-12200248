import { db } from '../firebase';
import { 
  doc, 
  setDoc, 
  getDoc, 
  deleteDoc,
  updateDoc,
  deleteField,
  collection,
  getDocs,
  onSnapshot, 
  arrayUnion, 
  arrayRemove,
  Timestamp,
  writeBatch,
  increment,
  query,
  where,
  limit,
  serverTimestamp
} from 'firebase/firestore';
import { Member, PocketItem, Journal, ScheduleItem, SavedTrip, TripDay, TripLimits } from '../types';
import { compressBase64IfNeeded, calculateImageBudget, balanceImagesForDocument } from '../utils/imageService';
import { buildDuplicateTripPayload, partitionWritesIntoBatches, SubcollectionWriteOp } from '../src/utils/duplicateTripHelpers';
import { ApplyMemberRenameResult } from '../src/utils/memberRename';
import { fetchAppConfig } from '../src/services/userService';
import { computeDefaultTripLimits, formatTripErrorMessage } from '../src/utils/tripLimits';
import { NOT_TRIP_MEMBER_MESSAGE, isPermissionOrNotFoundError } from '../src/utils/tripAccess';
import { randomCode } from '../utils/secureRandom';
import { formatLocalDate } from '../utils/dateUtils';

const BOOKING_SUBCOLLECTIONS = new Set(['flights', 'accommodations', 'carRentals']);

const sanitizeBookingItemForFirestore = async (collectionName: string, item: any): Promise<any> => {
  if (!item) return item;
  const copy: any = { ...item };

  // Normalize images & avoid storing duplicate photos + images arrays on Accommodation
  let rawImages: string[] = [];
  if (Array.isArray(copy.images) && copy.images.length > 0) {
    rawImages = copy.images.filter(Boolean);
  } else if (collectionName === 'accommodations' && Array.isArray(copy.photos) && copy.photos.length > 0) {
    rawImages = copy.photos.filter(Boolean);
  }

  if (collectionName === 'accommodations') {
    delete copy.photos;
  }

  if (rawImages.length > 0) {
    copy.images = await balanceImagesForDocument(rawImages, 680000);
  } else {
    copy.images = [];
  }

  let cleaned = cleanData(copy);
  if (JSON.stringify(cleaned).length > 880000 && Array.isArray(cleaned.images) && cleaned.images.length > 0) {
    cleaned.images = await balanceImagesForDocument(cleaned.images, 500000);
  }
  return cleaned;
};

/**
 * Sorts schedule items reliably based on:
 * 1. Date (always chronological by date string)
 * 2. Item-level `order` property (numeric position on that date)
 * 3. Root trip document `scheduleOrder` (ordered array of item IDs)
 * 4. Fallback to `time` (chronological) and deterministic ID
 */
export const sortScheduleItems = (items: ScheduleItem[], scheduleOrder?: string[]): ScheduleItem[] => {
  if (!Array.isArray(items) || items.length <= 1) return items || [];

  const orderMap = new Map<string, number>();
  if (Array.isArray(scheduleOrder) && scheduleOrder.length > 0) {
    scheduleOrder.forEach((id, idx) => orderMap.set(String(id), idx));
  }

  return [...items].sort((a, b) => {
    // 1. Always sort by date first (chronological by date string)
    const dateA = a.date || '';
    const dateB = b.date || '';
    if (dateA !== dateB) {
      return dateA.localeCompare(dateB);
    }

    // 2. Within the same date: If both items have explicit numeric order, sort by order
    const hasOrderA = typeof a.order === 'number';
    const hasOrderB = typeof b.order === 'number';
    if (hasOrderA && hasOrderB && a.order !== b.order) {
      return a.order! - b.order!;
    }
    if (hasOrderA && !hasOrderB) return -1;
    if (!hasOrderA && hasOrderB) return 1;

    // 3. If explicit scheduleOrder exists from root doc, use it
    const hasMapA = orderMap.has(String(a.id));
    const hasMapB = orderMap.has(String(b.id));
    if (hasMapA && hasMapB && orderMap.get(String(a.id)) !== orderMap.get(String(b.id))) {
      return orderMap.get(String(a.id))! - orderMap.get(String(b.id))!;
    }
    if (hasMapA && !hasMapB) return -1;
    if (!hasMapA && hasMapB) return 1;

    // 4. Chronological by time
    const timeA = a.time || '';
    const timeB = b.time || '';
    if (timeA && timeB && timeA !== timeB) {
      return timeA.localeCompare(timeB);
    }
    if (timeA && !timeB) return -1;
    if (!timeA && timeB) return 1;

    // 5. Deterministic fallback by id
    return String(a.id).localeCompare(String(b.id));
  });
};

/**
 * Utility to recursively remove undefined properties from an object.
 * Firestore does not allow undefined values.
 */
const cleanData = (obj: any): any => {
  if (Array.isArray(obj)) {
    return obj.map(cleanData);
  } else if (obj !== null && typeof obj === 'object' && !(obj instanceof Timestamp)) {
    return Object.fromEntries(
      Object.entries(obj)
        .filter(([_, v]) => v !== undefined)
        .map(([k, v]) => [k, cleanData(v)])
    );
  }
  return obj;
};

/**
 * Sequential write queue to serialize outgoing Firestore writes with throttling and backoff.
 * Prevents overlapping concurrent writes from exceeding Firestore's HTTP/2 write stream
 * capacity ("Write stream exhausted maximum allowed queued writes") and handles temporary rate limits.
 */
let writeQueue = Promise.resolve();
let activeQueuedWrites = 0;
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export const waitForWriteQueueIdle = async (): Promise<void> => {
  if (activeQueuedWrites === 0) return;
  await writeQueue;
};

export const queueWrite = <T>(op: () => Promise<T>): Promise<T> => {
  const executeWithRetry = async (): Promise<T> => {
    let attempts = 0;
    const maxAttempts = 3;
    let backoff = 1000;

    while (true) {
      try {
        const result = await Promise.race([
          op(),
          new Promise<T>((_, reject) => setTimeout(() => reject(new Error('Write operation watchdog timeout')), 30000))
        ]);
        // Inter-write pacing to prevent stream buffer exhaustion
        await delay(120);
        return result;
      } catch (err: any) {
        attempts++;
        const isResourceExhausted = 
          err?.code === 'resource-exhausted' || 
          err?.message?.includes('resource-exhausted') ||
          err?.message?.includes('Write stream exhausted') ||
          err?.message?.includes('overloading the backend') ||
          err?.code === 'unavailable';

        if (isResourceExhausted && attempts < maxAttempts) {
          console.warn(`Firestore write stream throttled: backing off for ${backoff}ms before retry (attempt ${attempts}/${maxAttempts})...`);
          await delay(backoff);
          backoff *= 2;
          continue;
        }
        throw err;
      }
    }
  };

  activeQueuedWrites++;
  const result = writeQueue.then(executeWithRetry, executeWithRetry);
  writeQueue = result.then(
    () => {
      activeQueuedWrites = Math.max(0, activeQueuedWrites - 1);
    },
    () => {
      activeQueuedWrites = Math.max(0, activeQueuedWrites - 1);
    }
  );
  return result;
};

/**
 * Generates a readable 6-digit trip code.
 * Excludes confusing characters like I, 1, O, 0.
 */
export const generateTripCode = (): string => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return randomCode(6, chars);
};

export interface TripOwnerContext {
  uid: string;
  email: string;
  displayName: string;
}

const buildTripLimitsPayload = async (): Promise<TripLimits> => {
  const appConfig = await fetchAppConfig();
  const computed = computeDefaultTripLimits(appConfig);
  return {
    maxDays: computed.maxDays,
    maxMembers: computed.maxMembers,
    expiresAt: computed.expiresAtDate ? Timestamp.fromDate(computed.expiresAtDate) : null,
    locked: false,
  };
};

/**
 * Creates a new trip document with a unique 6-digit ID.
 * Performs collision check to ensure ID uniqueness and initializes ownership + limits.
 */
export const createTrip = async (name: string, owner?: TripOwnerContext): Promise<string> => {
  try {
    let code = generateTripCode();
    let collision = true;
    let attempts = 0;

    // Basic collision check
    while (collision && attempts < 5) {
      const docRef = doc(db, 'trips', code);
      const snap = await getDoc(docRef);
      if (!snap.exists()) {
        collision = false;
      } else {
        code = generateTripCode();
        attempts++;
      }
    }

    const limits = await buildTripLimitsPayload();

    const initialData: Record<string, any> = {
      id: code,
      name,
      createdAt: Timestamp.now(),
      tripDays: [{ date: formatLocalDate(new Date()), location: '第一天' }],
      dayCount: 1,
      scheduleItems: [],
      members: [{ id: '1', name: owner?.displayName?.trim() || '我', fruit: '🍎' }],
      flights: [],
      accommodations: [],
      carRentals: [],
      tickets: [],
      expenses: [],
      journals: [],
      planning: { todo: [], packing: [], wish: [], shopping: [] },
      currencies: [
        { code: 'JPY', rate: 0.21 }, 
        { code: 'USD', rate: 32.5 }, 
        { code: 'KRW', rate: 0.024 }
      ],
      pocketItems: [],
      limits,
    };

    if (owner?.uid) {
      initialData.ownerUid = owner.uid;
      initialData.memberUids = [owner.uid];
      initialData.memberCount = 1;
    }

    const tripRef = doc(db, 'trips', code);
    if (owner?.uid) {
      const batch = writeBatch(db);
      batch.set(tripRef, initialData);
      batch.set(doc(db, 'trips', code, 'tripMembers', owner.uid), {
        uid: owner.uid,
        email: owner.email || '',
        displayName: owner.displayName || '旅伴',
        role: 'owner',
        joinedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', owner.uid), {
        tripsCreated: increment(1),
      });
      await batch.commit();
    } else {
      await setDoc(tripRef, initialData);
    }
    
    return code;
  } catch (error) {
    console.error("Failed to create trip:", error);
    throw new Error(formatTripErrorMessage(error, "建立行程失敗，請檢查網路連線。"));
  }
};

export interface DuplicateTripOptions {
  snapshotData?: Record<string, any> | null;
  onProgress?: (completedSteps: number, totalSteps: number) => void;
  owner?: TripOwnerContext;
}

const runBatchWithRetry = async (
  newCode: string,
  chunk: SubcollectionWriteOp[]
): Promise<void> => {
  let attempts = 0;
  const maxAttempts = 3;
  let backoff = 800;

  while (true) {
    try {
      const batch = writeBatch(db);
      for (const op of chunk) {
        const targetRef = doc(db, 'trips', newCode, op.collectionName, op.docId);
        // op.data is already undefined-stripped by buildDuplicateTripPayload
        batch.set(targetRef, op.data);
      }
      await batch.commit();
      return;
    } catch (err: any) {
      attempts++;
      const isTransient =
        err?.code === 'resource-exhausted' ||
        err?.code === 'unavailable' ||
        err?.message?.includes('resource-exhausted') ||
        err?.message?.includes('Write stream exhausted') ||
        err?.message?.includes('overloading the backend');

      if (isTransient && attempts < maxAttempts) {
        await delay(backoff);
        backoff *= 2;
        continue;
      }

      // If single batch still failed (e.g. unexpected payload overhead), split into concurrent per-doc writes
      if (chunk.length > 1) {
        console.warn('Duplicate trip batch fallback to per-doc writes:', err);
        const PER_DOC_CONCURRENCY = 4;
        for (let j = 0; j < chunk.length; j += PER_DOC_CONCURRENCY) {
          const slice = chunk.slice(j, j + PER_DOC_CONCURRENCY);
          await Promise.all(
            slice.map((op) =>
              setDoc(doc(db, 'trips', newCode, op.collectionName, op.docId), op.data)
            )
          );
        }
        return;
      }
      throw err;
    }
  }
};

/**
 * Duplicates an existing trip with a new code.
 * - Uses caller's live snapshotData when available to avoid re-downloading large photo payloads.
 * - Partitions subcollection writes by both doc count and byte payload (<= 2MB / 100 docs per batch).
 * - Commits batches with controlled concurrency (4x) so large 18-day trips finish rapidly.
 */
export const duplicateTrip = async (
  originalTripId: string,
  options?: DuplicateTripOptions
): Promise<string> => {
  try {
    await waitForWriteQueueIdle();

    let newCode = generateTripCode();
    let collision = true;
    let attempts = 0;

    const freshLimits = await buildTripLimitsPayload();
    const ownership = options?.owner?.uid
      ? { ownerUid: options.owner.uid, limits: freshLimits }
      : { limits: freshLimits };

    let payloadResult: { rootDoc: Record<string, any>; writes: SubcollectionWriteOp[] };

    if (options?.snapshotData && typeof options.snapshotData === 'object') {
      // Check code collision in parallel with preparing payload
      while (collision && attempts < 5) {
        const s = await getDoc(doc(db, 'trips', newCode));
        if (!s.exists()) {
          collision = false;
        } else {
          newCode = generateTripCode();
          attempts++;
        }
      }
      payloadResult = buildDuplicateTripPayload(options.snapshotData, newCode, Timestamp.now(), undefined, ownership);
    } else {
      const originalRef = doc(db, 'trips', originalTripId);
      const codeCheckPromise = getDoc(doc(db, 'trips', newCode));
      const [
        snap,
        scheduleSnap,
        pocketSnap,
        journalSnap,
        flightsSnap,
        accSnap,
        carSnap,
        firstCodeSnap,
      ] = await Promise.all([
        getDoc(originalRef),
        getDocs(collection(db, 'trips', originalTripId, 'scheduleItems')),
        getDocs(collection(db, 'trips', originalTripId, 'pocketItems')),
        getDocs(collection(db, 'trips', originalTripId, 'journals')),
        getDocs(collection(db, 'trips', originalTripId, 'flights')),
        getDocs(collection(db, 'trips', originalTripId, 'accommodations')),
        getDocs(collection(db, 'trips', originalTripId, 'carRentals')),
        codeCheckPromise,
      ]);

      if (!snap.exists()) {
        throw new Error("找不到原始行程資料");
      }

      if (!firstCodeSnap.exists()) {
        collision = false;
      } else {
        attempts = 1;
        while (collision && attempts < 5) {
          newCode = generateTripCode();
          const s = await getDoc(doc(db, 'trips', newCode));
          if (!s.exists()) {
            collision = false;
          } else {
            attempts++;
          }
        }
      }

      const data = snap.data();
      payloadResult = buildDuplicateTripPayload(data, newCode, Timestamp.now(), {
        scheduleItems: scheduleSnap.docs.map((d) => ({ docId: d.id, data: d.data() as ScheduleItem })),
        pocketItems: pocketSnap.docs.map((d) => ({ docId: d.id, data: d.data() as PocketItem })),
        journals: journalSnap.docs.map((d) => ({ docId: d.id, data: d.data() as Journal })),
        flights: flightsSnap.docs.map((d) => ({ docId: d.id, data: d.data() })),
        accommodations: accSnap.docs.map((d) => ({ docId: d.id, data: d.data() })),
        carRentals: carSnap.docs.map((d) => ({ docId: d.id, data: d.data() })),
      }, ownership);
    }

    const { rootDoc, writes } = payloadResult;
    const batches = partitionWritesIntoBatches(writes, 100, 2_000_000);
    const totalSteps = 1 + batches.length;
    let completedSteps = 0;

    options?.onProgress?.(0, totalSteps);

    const newTripRef = doc(db, 'trips', newCode);
    if (options?.owner?.uid) {
      const initBatch = writeBatch(db);
      initBatch.set(newTripRef, cleanData(rootDoc));
      initBatch.set(doc(db, 'trips', newCode, 'tripMembers', options.owner.uid), {
        uid: options.owner.uid,
        email: options.owner.email || '',
        displayName: options.owner.displayName || '旅伴',
        role: 'owner',
        joinedAt: serverTimestamp(),
      });
      initBatch.update(doc(db, 'users', options.owner.uid), {
        tripsCreated: increment(1),
      });
      await initBatch.commit();
    } else {
      await setDoc(newTripRef, cleanData(rootDoc));
    }
    completedSteps++;
    options?.onProgress?.(completedSteps, totalSteps);

    if (batches.length > 0) {
      const BATCH_CONCURRENCY = 4;
      let nextIndex = 0;
      const worker = async () => {
        while (nextIndex < batches.length) {
          const idx = nextIndex++;
          await runBatchWithRetry(newCode, batches[idx]);
          completedSteps++;
          options?.onProgress?.(completedSteps, totalSteps);
        }
      };
      const workerCount = Math.min(BATCH_CONCURRENCY, batches.length);
      await Promise.all(Array.from({ length: workerCount }, () => worker()));
    }

    return newCode;
  } catch (error) {
    console.error("Duplicate trip failed", error);
    throw new Error(formatTripErrorMessage(error, "建立副本失敗"));
  }
};

const createCodedTripError = (message: string, code: string): Error & { code: string } => {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
};

/**
 * Lightweight single-doc trip lookup (1 Firestore read) used before opening subscribeToTrip,
 * avoiding 6 redundant subcollection reads before real-time listeners mount.
 */
export const fetchTripSummaryByCode = async (code: string): Promise<Record<string, any>> => {
  try {
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode) throw new Error('請輸入代碼');
    const snap = await getDoc(doc(db, 'trips', cleanCode));
    if (!snap.exists()) {
      throw createCodedTripError(NOT_TRIP_MEMBER_MESSAGE, 'not-found');
    }
    const data = snap.data() as Record<string, any>;
    return {
      ...data,
      id: snap.id,
      ownerUid: typeof data.ownerUid === 'string' ? data.ownerUid : undefined,
      memberUids: Array.isArray(data.memberUids) ? data.memberUids : undefined,
    };
  } catch (error: any) {
    if (isPermissionOrNotFoundError(error)) {
      const codeStr = String(error?.code || '').toLowerCase();
      throw createCodedTripError(
        NOT_TRIP_MEMBER_MESSAGE,
        codeStr.includes('not-found') ? 'not-found' : 'permission-denied'
      );
    }
    throw error;
  }
};

/**
 * Joins an existing trip by its 6-digit code.
 */
export const joinTripByCode = async (code: string): Promise<any> => {
  try {
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode) throw new Error("請輸入代碼");

    const tripRef = doc(db, 'trips', cleanCode);
    const scheduleCol = collection(db, 'trips', cleanCode, 'scheduleItems');
    const pocketCol = collection(db, 'trips', cleanCode, 'pocketItems');
    const journalCol = collection(db, 'trips', cleanCode, 'journals');
    const flightsCol = collection(db, 'trips', cleanCode, 'flights');
    const accCol = collection(db, 'trips', cleanCode, 'accommodations');
    const carCol = collection(db, 'trips', cleanCode, 'carRentals');

    const catchSubcollectionNonAuth = (label: string) => (e: unknown) => {
      if (isPermissionOrNotFoundError(e)) {
        throw e;
      }
      console.warn(`Subcollection read fallback (${label}):`, e);
      return null;
    };

    // Main document read MUST succeed; never merge/return partial subcollection data if main doc fails
    const [snap, scheduleSnap, pocketSnap, journalSnap, flightsSnap, accSnap, carSnap] = await Promise.all([
      getDoc(tripRef),
      getDocs(scheduleCol).catch(catchSubcollectionNonAuth('schedule')),
      getDocs(pocketCol).catch(catchSubcollectionNonAuth('pocket')),
      getDocs(journalCol).catch(catchSubcollectionNonAuth('journal')),
      getDocs(flightsCol).catch(catchSubcollectionNonAuth('flights')),
      getDocs(accCol).catch(catchSubcollectionNonAuth('accommodations')),
      getDocs(carCol).catch(catchSubcollectionNonAuth('carRentals')),
    ]);

    if (!snap.exists()) {
      throw createCodedTripError(NOT_TRIP_MEMBER_MESSAGE, 'not-found');
    }

    const data = snap.data();

    // 1. Fetch schedule items from subcollection and merge
    const scheduleMap = new Map<string, ScheduleItem>();
    if (Array.isArray(data.scheduleItems)) {
      for (const item of data.scheduleItems) {
        if (item && item.id) scheduleMap.set(String(item.id), item);
      }
    }
    if (scheduleSnap) {
      for (const d of scheduleSnap.docs) {
        const item = d.data() as ScheduleItem;
        if (item && item.id) scheduleMap.set(String(item.id), item);
      }
    }
    const rawSchedule = Array.from(scheduleMap.values());
    data.scheduleItems = sortScheduleItems(rawSchedule, data.scheduleOrder);

    // 2. Fetch pocket items from subcollection and merge defensively
    const pocketMap = new Map<string, PocketItem>();
    if (Array.isArray(data.pocketItems)) {
      for (const item of data.pocketItems) {
        if (item && item.id) pocketMap.set(String(item.id), item);
      }
    }
    if (pocketSnap) {
      for (const d of pocketSnap.docs) {
        const item = d.data() as PocketItem;
        if (item && item.id) {
          const prevItem = pocketMap.get(String(item.id));
          if (prevItem) {
            // Defensively preserve notes, images, priceRange, etc. if subcollection doc was missing any field
            pocketMap.set(String(item.id), {
              ...prevItem,
              ...item,
              notes: item.notes || (item as any).note || prevItem.notes || (prevItem as any).note || '',
              images: (Array.isArray(item.images) && item.images.length > 0) ? item.images : (prevItem.images || []),
              location: item.location || (item as any).address || prevItem.location || (prevItem as any).address || '',
              url: item.url || (item as any).googleMapUrl || (item as any).link || prevItem.url || (prevItem as any).googleMapUrl || '',
              priceRange: item.priceRange || (item as any).price || prevItem.priceRange || (prevItem as any).price || '',
            });
          } else {
            pocketMap.set(String(item.id), item);
          }
        }
      }
    }
    const finalPocket = Array.from(pocketMap.values());
    finalPocket.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    data.pocketItems = finalPocket;

    // 3. Fetch journals from subcollection and merge
    const journalMap = new Map<string, Journal>();
    if (Array.isArray(data.journals)) {
      for (const item of data.journals) {
        if (item && item.id) {
          const photos = (Array.isArray(item.photos) && item.photos.length > 0)
            ? item.photos
            : (Array.isArray((item as any).images) && (item as any).images.length > 0)
            ? (item as any).images
            : [];
          journalMap.set(String(item.id), { ...item, photos });
        }
      }
    }
    if (journalSnap) {
      for (const d of journalSnap.docs) {
        const item = d.data() as Journal;
        if (item && item.id) {
          const prev = journalMap.get(String(item.id));
          const photos = (Array.isArray(item.photos) && item.photos.length > 0)
            ? item.photos
            : (Array.isArray((item as any).images) && (item as any).images.length > 0)
            ? (item as any).images
            : (prev?.photos || []);
          journalMap.set(String(item.id), { ...(prev || {}), ...item, photos });
        }
      }
    }
    const finalJournals = Array.from(journalMap.values());
    finalJournals.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    data.journals = finalJournals;

    // 4. Merge booking subcollections (flights, accommodations, carRentals) with legacy root arrays
    const mergeBookingSnap = (legacyArr: any[], subSnap: any) => {
      const map = new Map<string, any>();
      if (Array.isArray(legacyArr)) {
        for (const item of legacyArr) {
          if (item && item.id !== undefined) map.set(String(item.id), item);
        }
      }
      if (subSnap) {
        for (const d of subSnap.docs) {
          const item = d.data();
          if (item && item.id !== undefined) map.set(String(item.id), item);
        }
      }
      return Array.from(map.values()).sort((a, b) => Number(a.id || 0) - Number(b.id || 0));
    };

    data.flights = mergeBookingSnap(data.flights, flightsSnap);
    data.accommodations = mergeBookingSnap(data.accommodations, accSnap);
    data.carRentals = mergeBookingSnap(data.carRentals, carSnap);

    return data;
  } catch (error: any) {
    if (error?.message !== '請輸入代碼' && !isPermissionOrNotFoundError(error)) {
      console.warn("Failed to join trip:", error);
    }
    if (isPermissionOrNotFoundError(error)) {
      const codeStr = String(error?.code || '').toLowerCase();
      throw createCodedTripError(
        NOT_TRIP_MEMBER_MESSAGE,
        codeStr.includes('not-found') ? 'not-found' : 'permission-denied'
      );
    }
    throw error;
  }
};


export interface FetchUserTripsResult {
  trips: SavedTrip[];
  fromServer: boolean;
}

/**
 * Fetches trips where the signed-in user is in `memberUids` (single query, NOT onSnapshot).
 * Distinguishes an empty server result (`fromServer: true`) from a network/offline failure (`fromServer: false`).
 */
export const fetchUserTrips = async (uid: string): Promise<FetchUserTripsResult> => {
  if (!uid) return { trips: [], fromServer: false };
  try {
    const q = query(collection(db, 'trips'), where('memberUids', 'array-contains', uid), limit(50));
    const snap = await getDocs(q);
    const trips = snap.docs.map((d) => {
      const data = d.data() as Record<string, any>;
      const firstDate =
        Array.isArray(data.tripDays) && data.tripDays[0]?.date
          ? String(data.tripDays[0].date)
          : formatLocalDate(new Date());
      return {
        id: d.id,
        name: typeof data.name === 'string' && data.name.trim() ? data.name.trim() : '未命名行程',
        date: firstDate,
        ownerUid: typeof data.ownerUid === 'string' ? data.ownerUid : undefined,
      };
    });
    return { trips, fromServer: true };
  } catch (err) {
    console.warn('fetchUserTrips fallback (local cache preserved):', err);
    return { trips: [], fromServer: false };
  }
};

/**
 * Saves a single schedule item into subcollection (prevents 1MB root doc limit)
 */
export const saveScheduleItem = async (tripId: string, item: ScheduleItem): Promise<void> => {
  if (!tripId || !item || !item.id) return;
  return queueWrite(async () => {
    try {
      // Proactive safety: Only re-compress if an image is abnormally giant (>380KB Base64) before saving
      if (Array.isArray(item.images) && item.images.length > 0) {
        const sanitizedImages: string[] = [];
        for (const img of item.images) {
          if (typeof img === 'string' && img.startsWith('data:image/') && img.length > 380000) {
            const compressed = await compressBase64IfNeeded(img, 1200, 320000);
            sanitizedImages.push(compressed);
          } else {
            sanitizedImages.push(img);
          }
        }
        item = { ...item, images: sanitizedImages };
      }

      let cleaned = cleanData(item);

      // Check total estimated payload size (scheduleItem subcollection doc limit is 1,048,576 bytes)
      const payloadSize = JSON.stringify(cleaned).length;
      if (payloadSize > 880000 && Array.isArray(cleaned.images)) {
        cleaned.images = await Promise.all(
          cleaned.images.map((img: string) => compressBase64IfNeeded(img, 1000, 200000))
        );
      }

      const itemRef = doc(db, 'trips', tripId, 'scheduleItems', String(item.id));

      try {
        await setDoc(itemRef, cleaned);
      } catch (setErr: any) {
        // Automatic recovery ONLY if Firestore throws maximum document size exceeded error
        const isSizeError = setErr?.message?.includes('size') || setErr?.message?.includes('1,048,576') || setErr?.message?.includes('too large');
        if (isSizeError) {
          console.warn("Firestore size exceeded, applying emergency image compression...", setErr);
          if (Array.isArray(cleaned.images)) {
            cleaned.images = await Promise.all(
              cleaned.images.map((img: string) => compressBase64IfNeeded(img, 900, 140000))
            );
            await setDoc(itemRef, cleaned);
          } else {
            throw setErr;
          }
        } else {
          throw setErr;
        }
      }
    } catch (err) {
      console.error("Failed to save schedule item to subcollection:", err);
      throw new Error(formatTripErrorMessage(err, '儲存行程項目失敗'));
    }
  });
};

/**
 * Updates specific top-level fields on a schedule item document without overwriting sibling fields
 * (e.g., prevents saving routeToNextFromEnd from wiping routeToNext or gps/gpsEnd).
 * Passing `null` or `undefined` deletes that field via Firestore `deleteField()`.
 */
export const patchScheduleItemFields = async (
  tripId: string,
  itemId: string,
  fields: Partial<Record<keyof ScheduleItem, unknown>>
): Promise<void> => {
  if (!tripId || !itemId || !fields || typeof fields !== 'object') return;
  const entries = Object.entries(fields);
  if (entries.length === 0) return;

  return queueWrite(async () => {
    try {
      const itemRef = doc(db, 'trips', tripId, 'scheduleItems', String(itemId));
      const payload: Record<string, any> = {};
      for (const [key, value] of entries) {
        if (value === null || value === undefined) {
          payload[key] = deleteField();
        } else {
          payload[key] = cleanData(value);
        }
      }
      try {
        await updateDoc(itemRef, payload);
      } catch (updateErr: any) {
        if (updateErr?.code === 'not-found') {
          const mergePayload: Record<string, any> = {};
          for (const [key, value] of entries) {
            if (value !== null && value !== undefined) {
              mergePayload[key] = cleanData(value);
            }
          }
          if (Object.keys(mergePayload).length > 0) {
            await setDoc(itemRef, mergePayload, { merge: true });
          }
        } else {
          throw updateErr;
        }
      }
    } catch (err) {
      console.error("Failed to patch schedule item fields:", err);
      throw new Error(formatTripErrorMessage(err, '更新行程項目失敗'));
    }
  });
};

/**
 * Deletes a single schedule item from subcollection
 */
export const deleteScheduleItem = async (tripId: string, itemId: string): Promise<void> => {
  if (!tripId || !itemId) return;
  return queueWrite(async () => {
    try {
      const itemRef = doc(db, 'trips', tripId, 'scheduleItems', String(itemId));
      await deleteDoc(itemRef);
    } catch (err) {
      console.error("Failed to delete schedule item from subcollection:", err);
      throw new Error(formatTripErrorMessage(err, '刪除行程項目失敗'));
    }
  });
};

/**
 * Saves a single pocket item into subcollection (prevents 1MB root doc limit)
 */
export const savePocketItem = async (tripId: string, item: PocketItem): Promise<void> => {
  if (!tripId || !item || !item.id) return;
  return queueWrite(async () => {
    try {
      // 1. Gather all images into a unified array, eliminating duplicate legacy 'image' field
      let allImages: string[] = [];
      if (Array.isArray(item.images)) {
        allImages.push(...item.images.filter(Boolean));
      }
      if ((item as any).image && typeof (item as any).image === 'string' && !allImages.includes((item as any).image)) {
        allImages.push((item as any).image);
      }
      // Deduplicate images
      allImages = Array.from(new Set(allImages));

      const imgCount = Math.max(1, allImages.length);
      const budget = calculateImageBudget(imgCount);
      const perImageBudget = budget.maxChars || Math.floor(450000 / imgCount);

      // Proactively compress images according to budget to ensure safety buffer
      const sanitizedImages: string[] = [];
      for (const img of allImages) {
        if (typeof img === 'string' && img.startsWith('data:image/')) {
          if (img.length > perImageBudget) {
            const compressed = await compressBase64IfNeeded(img, 1200, perImageBudget);
            sanitizedImages.push(compressed);
          } else {
            sanitizedImages.push(img);
          }
        } else {
          sanitizedImages.push(img);
        }
      }

      // Strictly format clean document according to PocketItem schema to strip any legacy bloated fields
      const cleanedDoc: any = {
        id: String(item.id),
        title: String(item.title || ''),
        category: item.category || 'spot',
        location: item.location || '',
        url: item.url || '',
        notes: item.notes || '',
        tag: item.tag || '',
        rating: typeof item.rating === 'number' ? item.rating : 5,
        assignedDate: item.assignedDate || '',
        isVisited: Boolean(item.isVisited),
        createdAt: item.createdAt || Date.now(),
        updatedAt: Date.now(),
        images: sanitizedImages,
      };
      if (item.priceRange) {
        cleanedDoc.priceRange = item.priceRange;
      }

      // 2. Multi-image document safety: If total size > 420KB, compress images further to guarantee Firestore safety
      let payloadSize = JSON.stringify(cleanedDoc).length;
      if (payloadSize > 420000 && Array.isArray(cleanedDoc.images) && cleanedDoc.images.length > 0) {
        const tightenedBudget = Math.floor(350000 / cleanedDoc.images.length);
        cleanedDoc.images = await Promise.all(
          cleanedDoc.images.map((img: string) => compressBase64IfNeeded(img, 1000, tightenedBudget))
        );
      }

      const itemRef = doc(db, 'trips', tripId, 'pocketItems', String(item.id));
      
      try {
        // Complete overwrite removes any legacy bloated fields (like imageReferences or old image strings)
        await setDoc(itemRef, cleanData(cleanedDoc));
      } catch (setErr: any) {
        const isSizeError = setErr?.message?.includes('size') || setErr?.message?.includes('1,048,576') || setErr?.message?.includes('too large');
        if (isSizeError && Array.isArray(cleanedDoc.images) && cleanedDoc.images.length > 0) {
          console.warn("Firestore pocketItem size exceeded, applying emergency compression...", setErr);
          const emergencyBudget = Math.floor(220000 / cleanedDoc.images.length);
          cleanedDoc.images = await Promise.all(
            cleanedDoc.images.map((img: string) => compressBase64IfNeeded(img, 800, emergencyBudget))
          );
          try {
            await setDoc(itemRef, cleanData(cleanedDoc));
          } catch (retryErr: any) {
            console.warn("Tier-1 failed, applying tier-2 deep rescue compression...", retryErr);
            const deepBudget = Math.floor(140000 / cleanedDoc.images.length);
            cleanedDoc.images = await Promise.all(
              cleanedDoc.images.map((img: string) => compressBase64IfNeeded(img, 600, deepBudget))
            );
            await setDoc(itemRef, cleanData(cleanedDoc));
          }
        } else {
          throw setErr;
        }
      }
    } catch (err) {
      console.error("Failed to save pocket item to subcollection:", err);
      throw new Error(formatTripErrorMessage(err, '儲存口袋名單失敗'));
    }
  });
};

/**
 * Deletes a single pocket item from subcollection
 */
export const deletePocketItem = async (tripId: string, itemId: string): Promise<void> => {
  if (!tripId || !itemId) return;
  return queueWrite(async () => {
    try {
      const itemRef = doc(db, 'trips', tripId, 'pocketItems', String(itemId));
      await deleteDoc(itemRef);
    } catch (err) {
      console.error("Failed to delete pocket item from subcollection:", err);
      throw new Error(formatTripErrorMessage(err, '刪除口袋名單失敗'));
    }
  });
};

/**
 * Saves a single journal item into subcollection (prevents 1MB root doc limit for photos)
 */
export const saveJournalItem = async (tripId: string, journal: Journal): Promise<void> => {
  if (!tripId || !journal || !journal.id) return;
  return queueWrite(async () => {
    try {
      // Gather photos from both photos and legacy images fields
      const rawPhotos = Array.isArray(journal.photos) && journal.photos.length > 0
        ? journal.photos
        : Array.isArray((journal as any).images) && (journal as any).images.length > 0
        ? (journal as any).images
        : [];

      if (rawPhotos.length > 0) {
        const sanitizedPhotos: string[] = [];
        for (const img of rawPhotos) {
          if (typeof img === 'string' && img.startsWith('data:image/') && img.length > 250000) {
            sanitizedPhotos.push(await compressBase64IfNeeded(img, 1200, 200000));
          } else {
            sanitizedPhotos.push(img);
          }
        }
        journal = { ...journal, photos: sanitizedPhotos, images: sanitizedPhotos } as any;
      }

      let cleaned = cleanData(journal);

      // Check total estimated payload size (journal subcollection doc limit is 1,048,576 bytes)
      const payloadSize = JSON.stringify(cleaned).length;
      if (payloadSize > 820000 && Array.isArray(cleaned.photos) && cleaned.photos.length > 0) {
        const perImageBudget = Math.floor(650000 / cleaned.photos.length);
        cleaned.photos = await Promise.all(
          cleaned.photos.map((img: string) => compressBase64IfNeeded(img, 1000, perImageBudget))
        );
        cleaned.images = cleaned.photos;
      }

      const itemRef = doc(db, 'trips', tripId, 'journals', String(journal.id));
      
      try {
        await setDoc(itemRef, cleaned);
      } catch (setErr: any) {
        const isSizeError = setErr?.message?.includes('size') || setErr?.message?.includes('1,048,576') || setErr?.message?.includes('too large');
        if (isSizeError) {
          console.warn("Firestore journal size exceeded, applying emergency compression...", setErr);
          const targetArray = Array.isArray(cleaned.photos) && cleaned.photos.length > 0 ? cleaned.photos : cleaned.images;
          if (Array.isArray(targetArray) && targetArray.length > 0) {
            const emergencyBudget = Math.floor(450000 / targetArray.length);
            const compressed = await Promise.all(
              targetArray.map((img: string) => compressBase64IfNeeded(img, 850, emergencyBudget))
            );
            cleaned.photos = compressed;
            cleaned.images = compressed;
            await setDoc(itemRef, cleaned);
          } else {
            throw setErr;
          }
        } else {
          throw setErr;
        }
      }
    } catch (err) {
      console.error("Failed to save journal item to subcollection:", err);
      throw new Error(formatTripErrorMessage(err, '儲存旅遊日誌失敗'));
    }
  });
};

/**
 * Deletes a single journal item from subcollection
 */
export const deleteJournalItem = async (tripId: string, journalId: number | string): Promise<void> => {
  if (!tripId || !journalId) return;
  return queueWrite(async () => {
    try {
      const itemRef = doc(db, 'trips', tripId, 'journals', String(journalId));
      await deleteDoc(itemRef);
    } catch (err) {
      console.error("Failed to delete journal item from subcollection:", err);
      throw new Error(formatTripErrorMessage(err, '刪除旅遊日誌失敗'));
    }
  });
};

/**
 * Subscribes to real-time updates for a specific trip.
 * Automatically synchronizes subcollections `scheduleItems`, `pocketItems`, and `journals` to avoid 1MB document limit.
 */
export const subscribeToTrip = (
  tripId: string,
  onUpdate: (data: any) => void,
  onPermissionDenied?: (error: unknown) => void,
  onSourcesLoaded?: (loaded: boolean) => void
) => {
  try {
    const tripRef = doc(db, 'trips', tripId);
    const scheduleColRef = collection(db, 'trips', tripId, 'scheduleItems');
    const pocketColRef = collection(db, 'trips', tripId, 'pocketItems');
    const journalColRef = collection(db, 'trips', tripId, 'journals');
    const flightsColRef = collection(db, 'trips', tripId, 'flights');
    const accColRef = collection(db, 'trips', tripId, 'accommodations');
    const carColRef = collection(db, 'trips', tripId, 'carRentals');
    
    let currentTripData: any = null;
    let subcollectionScheduleItems: ScheduleItem[] = [];
    let subcollectionPocketItems: PocketItem[] = [];
    let subcollectionJournals: Journal[] = [];
    let subcollectionFlights: any[] = [];
    let subcollectionAccommodations: any[] = [];
    let subcollectionCarRentals: any[] = [];

    // Track initial resolution of all subscriptions to prevent emitting premature empty arrays
    let hasTripDoc = false;
    let hasScheduleCol = false;
    let hasPocketCol = false;
    let hasJournalCol = false;
    let hasFlightsCol = false;
    let hasAccCol = false;
    let hasCarCol = false;
    let initialSyncComplete = false;
    let initialSyncTimer: ReturnType<typeof setTimeout> | null = null;

    const notifyCombined = () => {
      if (!currentTripData) return;

      // 1. Merge schedule items: Subcollection takes precedence over legacy root array
      const scheduleMap = new Map<string, ScheduleItem>();
      if (Array.isArray(currentTripData.scheduleItems)) {
        for (const item of currentTripData.scheduleItems) {
          if (item && item.id) {
            scheduleMap.set(String(item.id), item);
          }
        }
      }
      for (const item of subcollectionScheduleItems) {
        if (item && item.id) {
          scheduleMap.set(String(item.id), item);
        }
      }
      const rawSchedule = Array.from(scheduleMap.values());
      const finalSchedule = sortScheduleItems(rawSchedule, currentTripData.scheduleOrder);

      // 2. Merge pocket items: Subcollection takes precedence, defensively preserving fields
      const pocketMap = new Map<string, PocketItem>();
      if (Array.isArray(currentTripData.pocketItems)) {
        for (const item of currentTripData.pocketItems) {
          if (item && item.id) {
            pocketMap.set(String(item.id), item);
          }
        }
      }
      for (const item of subcollectionPocketItems) {
        if (item && item.id) {
          const prevItem = pocketMap.get(String(item.id));
          if (prevItem) {
            const mergedItem: any = {
              ...prevItem,
              ...item,
              notes: item.notes || (item as any).note || prevItem.notes || (prevItem as any).note || '',
              images: (Array.isArray(item.images) && item.images.length > 0) 
                ? item.images 
                : (Array.isArray(prevItem.images) && prevItem.images.length > 0)
                ? prevItem.images
                : (prevItem as any).image ? [(prevItem as any).image] : [],
              location: item.location || (item as any).address || prevItem.location || (prevItem as any).address || '',
              url: item.url || (item as any).googleMapUrl || (item as any).link || prevItem.url || (prevItem as any).googleMapUrl || '',
              priceRange: item.priceRange || (item as any).price || prevItem.priceRange || (prevItem as any).price || '',
            };
            if (Array.isArray(mergedItem.images) && mergedItem.images.length > 0) {
              delete mergedItem.image;
            }
            pocketMap.set(String(item.id), mergedItem);
          } else {
            const cleanItem: any = { ...item };
            if (Array.isArray(cleanItem.images) && cleanItem.images.length > 0) {
              delete cleanItem.image;
            }
            pocketMap.set(String(item.id), cleanItem);
          }
        }
      }
      const finalPocket = Array.from(pocketMap.values());
      finalPocket.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

      // 3. Merge journals: Subcollection takes precedence
      const journalMap = new Map<string, Journal>();
      if (Array.isArray(currentTripData.journals)) {
        for (const item of currentTripData.journals) {
          if (item && item.id) {
            const photos = (Array.isArray(item.photos) && item.photos.length > 0)
              ? item.photos
              : (Array.isArray((item as any).images) && (item as any).images.length > 0)
              ? (item as any).images
              : [];
            journalMap.set(String(item.id), { ...item, photos });
          }
        }
      }
      for (const item of subcollectionJournals) {
        if (item && item.id) {
          const prev = journalMap.get(String(item.id));
          const photos = (Array.isArray(item.photos) && item.photos.length > 0)
            ? item.photos
            : (Array.isArray((item as any).images) && (item as any).images.length > 0)
            ? (item as any).images
            : (prev?.photos || []);
          journalMap.set(String(item.id), { ...(prev || {}), ...item, photos });
        }
      }
      const finalJournals = Array.from(journalMap.values());
      finalJournals.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

      const combined: any = {
        ...currentTripData,
      };

      // Only attach scheduleItems if subcollection has resolved OR legacy items exist
      if (hasScheduleCol || (Array.isArray(currentTripData.scheduleItems) && currentTripData.scheduleItems.length > 0)) {
        combined.scheduleItems = finalSchedule;
      }

      // Only attach pocketItems if subcollection has resolved OR legacy items exist, avoiding premature empty wipeouts
      if (hasPocketCol || (Array.isArray(currentTripData.pocketItems) && currentTripData.pocketItems.length > 0)) {
        combined.pocketItems = finalPocket;
      }

      // Only attach journals if subcollection has resolved OR legacy items exist
      if (hasJournalCol || (Array.isArray(currentTripData.journals) && currentTripData.journals.length > 0)) {
        combined.journals = finalJournals;
      }

      // 4. Merge booking subcollections (flights, accommodations, carRentals) with legacy root arrays
      const mergeBookingList = (legacyList: any[], subList: any[]) => {
        const map = new Map<string, any>();
        if (Array.isArray(legacyList)) {
          for (const item of legacyList) {
            if (item && item.id !== undefined) map.set(String(item.id), item);
          }
        }
        for (const item of subList) {
          if (item && item.id !== undefined) map.set(String(item.id), item);
        }
        return Array.from(map.values()).sort((a, b) => Number(a.id || 0) - Number(b.id || 0));
      };

      if (hasFlightsCol || (Array.isArray(currentTripData.flights) && currentTripData.flights.length > 0)) {
        combined.flights = mergeBookingList(currentTripData.flights, subcollectionFlights);
      }
      if (hasAccCol || (Array.isArray(currentTripData.accommodations) && currentTripData.accommodations.length > 0)) {
        combined.accommodations = mergeBookingList(currentTripData.accommodations, subcollectionAccommodations);
      }
      if (hasCarCol || (Array.isArray(currentTripData.carRentals) && currentTripData.carRentals.length > 0)) {
        combined.carRentals = mergeBookingList(currentTripData.carRentals, subcollectionCarRentals);
      }

      onUpdate(combined);
    };

    let sourcesLoadedNotified = false;
    const tryInitialNotify = () => {
      if (!sourcesLoadedNotified && hasScheduleCol && hasFlightsCol && hasAccCol && hasCarCol) {
        sourcesLoadedNotified = true;
        onSourcesLoaded?.(true);
      }
      if (initialSyncComplete) {
        notifyCombined();
        return;
      }
      // Check if all essential initial snapshots have arrived
      if (hasTripDoc && hasScheduleCol && hasPocketCol && hasJournalCol && hasFlightsCol && hasAccCol && hasCarCol) {
        if (initialSyncTimer) {
          clearTimeout(initialSyncTimer);
          initialSyncTimer = null;
        }
        initialSyncComplete = true;
        notifyCombined();
      } else if (hasTripDoc) {
        // If trip doc is here, start safety timer so we never wait more than 350ms for subcollections
        if (!initialSyncTimer) {
          initialSyncTimer = setTimeout(() => {
            initialSyncComplete = true;
            initialSyncTimer = null;
            notifyCombined();
          }, 350);
        }
      }
    };

    // 1. Subscribe to main trip document
    const unsubTrip = onSnapshot(tripRef, (docSnap) => {
      if (docSnap.exists()) {
        hasTripDoc = true;
        currentTripData = docSnap.data();
        tryInitialNotify();
      } else {
        if (initialSyncTimer) {
          clearTimeout(initialSyncTimer);
          initialSyncTimer = null;
        }
        currentTripData = null;
        onPermissionDenied?.({ code: 'not-found' });
      }
    }, (error) => {
      console.error("Real-time sync error (trip doc):", error);
      if (isPermissionOrNotFoundError(error)) {
        if (initialSyncTimer) {
          clearTimeout(initialSyncTimer);
          initialSyncTimer = null;
        }
        currentTripData = null;
        onPermissionDenied?.(error);
      }
    });

    // 2. Subscribe to scheduleItems subcollection
    const unsubSchedule = onSnapshot(scheduleColRef, (colSnap) => {
      hasScheduleCol = true;
      subcollectionScheduleItems = colSnap.docs.map(d => d.data() as ScheduleItem);
      tryInitialNotify();
    }, (error) => {
      console.error("Real-time sync error (schedule subcollection):", error);
    });

    // 3. Subscribe to pocketItems subcollection
    const unsubPocket = onSnapshot(pocketColRef, (colSnap) => {
      hasPocketCol = true;
      subcollectionPocketItems = colSnap.docs.map(d => d.data() as PocketItem);
      tryInitialNotify();
    }, (error) => {
      console.error("Real-time sync error (pocket subcollection):", error);
    });

    // 4. Subscribe to journals subcollection
    const unsubJournal = onSnapshot(journalColRef, (colSnap) => {
      hasJournalCol = true;
      subcollectionJournals = colSnap.docs.map(d => d.data() as Journal);
      tryInitialNotify();
    }, (error) => {
      console.error("Real-time sync error (journal subcollection):", error);
    });

    // 5. Subscribe to booking subcollections (flights, accommodations, carRentals)
    const unsubFlights = onSnapshot(flightsColRef, (colSnap) => {
      hasFlightsCol = true;
      subcollectionFlights = colSnap.docs.map(d => d.data());
      tryInitialNotify();
    }, (error) => {
      console.error("Real-time sync error (flights subcollection):", error);
    });

    const unsubAcc = onSnapshot(accColRef, (colSnap) => {
      hasAccCol = true;
      subcollectionAccommodations = colSnap.docs.map(d => d.data());
      tryInitialNotify();
    }, (error) => {
      console.error("Real-time sync error (accommodations subcollection):", error);
    });

    const unsubCar = onSnapshot(carColRef, (colSnap) => {
      hasCarCol = true;
      subcollectionCarRentals = colSnap.docs.map(d => d.data());
      tryInitialNotify();
    }, (error) => {
      console.error("Real-time sync error (carRentals subcollection):", error);
    });

    return () => {
      if (initialSyncTimer) clearTimeout(initialSyncTimer);
      unsubTrip();
      unsubSchedule();
      unsubPocket();
      unsubJournal();
      unsubFlights();
      unsubAcc();
      unsubCar();
    };
  } catch (error) {
    console.error("Failed to subscribe to trip:", error);
    return () => {};
  }
};

/**
 * Adds an item to a specific collection or array field in the trip document atomically.
 */
export const saveBookingItem = async (tripId: string, collectionName: string, item: any): Promise<void> => {
  if (!tripId || !item || item.id === undefined) return;
  return queueWrite(async () => {
    try {
      const cleaned = await sanitizeBookingItemForFirestore(collectionName, item);
      const itemRef = doc(db, 'trips', tripId, collectionName, String(item.id));
      try {
        await setDoc(itemRef, cleaned);
      } catch (setErr: any) {
        const isSizeError = setErr?.message?.includes('size') || setErr?.message?.includes('1,048,576') || setErr?.message?.includes('too large');
        if (isSizeError && Array.isArray(cleaned.images) && cleaned.images.length > 0) {
          console.warn(`Firestore ${collectionName} size exceeded, applying emergency image compression...`, setErr);
          cleaned.images = await balanceImagesForDocument(cleaned.images, 350000);
          await setDoc(itemRef, cleaned);
        } else {
          throw setErr;
        }
      }
    } catch (err) {
      console.error(`Failed to save ${collectionName} item to subcollection:`, err);
      throw new Error(formatTripErrorMessage(err, '儲存預訂資料失敗'));
    }
  });
};

export const addTripItem = async (tripId: string, collectionName: string, item: any): Promise<void> => {
  if (!tripId) return;
  if (collectionName === 'scheduleItems') {
    await saveScheduleItem(tripId, item);
    return;
  }
  if (collectionName === 'pocketItems') {
    await savePocketItem(tripId, item);
    return;
  }
  if (collectionName === 'journals') {
    await saveJournalItem(tripId, item);
    return;
  }
  if (BOOKING_SUBCOLLECTIONS.has(collectionName)) {
    await saveBookingItem(tripId, collectionName, item);
    return;
  }

  return queueWrite(async () => {
    try {
      const tripRef = doc(db, 'trips', tripId);
      const cleanedItem = cleanData(item);
      await setDoc(tripRef, {
        [collectionName]: arrayUnion(cleanedItem)
      }, { merge: true });
    } catch (error) {
      console.error(`Failed to add item to ${collectionName}:`, error);
      throw new Error(formatTripErrorMessage(error, "更新資料失敗"));
    }
  });
};

/**
 * Ultra-lightweight schedule reorder persistence.
 * Only updates the `order` field of items on the modified day,
 * and updates the root trip document `scheduleOrder` array.
 * This takes <1KB payload and 1 atomic commit, completely preventing write-stream exhaustion.
 */
export const reorderScheduleItems = async (
  tripId: string,
  updatedItems: { id: string | number; order: number }[],
  fullScheduleOrderIds: string[]
): Promise<void> => {
  if (!tripId) return;
  return queueWrite(async () => {
    try {
      const batch = writeBatch(db);

      for (const item of updatedItems) {
        if (item && item.id) {
          const itemRef = doc(db, 'trips', tripId, 'scheduleItems', String(item.id));
          batch.update(itemRef, { order: item.order });
        }
      }

      const tripRef = doc(db, 'trips', tripId);
      batch.set(tripRef, { scheduleOrder: fullScheduleOrderIds }, { merge: true });

      await batch.commit();
    } catch (err) {
      console.error("Failed to persist reordered schedule items:", err);
      throw new Error(formatTripErrorMessage(err, '調整行程順序失敗'));
    }
  });
};

export interface UpdateTripDaysAndScheduleOptions {
  scheduleOrderIds?: string[];
  pocketItemsToUpdate?: PocketItem[];
}

/**
 * Coordinated update for tripDays and scheduleItems.
 * Upserts only caller-supplied items via merge:true and deletes ONLY ids explicitly listed in deletedItemIds.
 * Never scans & deletes remote subcollection items absent from the local array (prevents multi-user overwrite loss).
 */
export const updateTripDaysAndSchedule = async (
  tripId: string,
  tripDays: any[],
  scheduleItems: ScheduleItem[],
  deletedItemIds: string[] = [],
  options?: UpdateTripDaysAndScheduleOptions
): Promise<void> => {
  if (!tripId) return;
  return queueWrite(async () => {
    try {
      const deletedSet = new Set(
        Array.isArray(deletedItemIds)
          ? deletedItemIds.map(id => String(id || '').trim()).filter(Boolean)
          : []
      );
      const orderIds = Array.isArray(options?.scheduleOrderIds)
        ? options.scheduleOrderIds.map(id => String(id))
        : scheduleItems.map(i => String(i.id));

      const batch = writeBatch(db);
      let batchCount = 0;

      // 1. Delete ONLY items explicitly requested for deletion
      for (const delId of deletedSet) {
        const delRef = doc(db, 'trips', tripId, 'scheduleItems', delId);
        batch.delete(delRef);
        batchCount++;
      }

      // 2. Upsert caller-supplied schedule items using merge:true (preserving existing order)
      for (let idx = 0; idx < scheduleItems.length; idx++) {
        const item = scheduleItems[idx];
        if (!item || !item.id) continue;
        const itemId = String(item.id);
        if (deletedSet.has(itemId)) continue;
        const itemRef = doc(db, 'trips', tripId, 'scheduleItems', itemId);
        const targetOrder = typeof item.order === 'number' ? item.order : idx;
        batch.set(itemRef, cleanData({ ...item, order: targetOrder }), { merge: true });
        batchCount++;
      }

      // 3. Synchronize any affected pocketItems (e.g., assignedDate during day swap) in the same atomic batch
      if (Array.isArray(options?.pocketItemsToUpdate)) {
        for (const pocket of options.pocketItemsToUpdate) {
          if (!pocket || !pocket.id) continue;
          const pocketRef = doc(db, 'trips', tripId, 'pocketItems', String(pocket.id));
          batch.set(pocketRef, cleanData({ ...pocket }), { merge: true });
          batchCount++;
        }
      }

      // 4. Update root document with tripDays, dayCount, and scheduleOrder (NEVER bloated scheduleItems)
      const tripRef = doc(db, 'trips', tripId);
      batch.set(tripRef, {
        tripDays: cleanData(tripDays),
        dayCount: Array.isArray(tripDays) ? tripDays.length : 0,
        scheduleOrder: orderIds
      }, { merge: true });
      batchCount++;

      if (batchCount > 0) {
        await batch.commit();
      }
    } catch (err) {
      console.error("Failed to update trip days and schedule:", err);
      throw new Error(formatTripErrorMessage(err, '更新天數與行程失敗'));
    }
  });
};

/**
 * Atomically updates a day's date, location, and fruit, while synchronizing all schedule items
 * and pocketItems assigned to that day to the new date in a single atomic batch.
 */
export const updateTripDayDateAndDetails = async (
  tripId: string,
  oldDate: string,
  newDate: string,
  newLocation: string,
  newFruit: string,
  allTripDays: TripDay[],
  allScheduleItems: ScheduleItem[],
  allPocketItems: PocketItem[] = []
): Promise<void> => {
  if (!tripId) return;
  return queueWrite(async () => {
    try {
      const batch = writeBatch(db);

      // 1. Update tripDays in memory and sort chronologically
      const updatedDays = allTripDays.map(d =>
        d.date === oldDate ? { ...d, date: newDate, location: newLocation, fruit: newFruit } : d
      ).sort((a, b) => a.date.localeCompare(b.date));

      // 2. Identify all items on this day that need their date updated
      const updatedSchedule = allScheduleItems.map(item =>
        item.date === oldDate ? { ...item, date: newDate } : item
      );

      // 3. Atomically sync affected subcollection items & pocketItems when date changes
      if (oldDate !== newDate) {
        const affectedItems = allScheduleItems.filter(item => item.date === oldDate);
        for (const item of affectedItems) {
          if (item && item.id) {
            const itemRef = doc(db, 'trips', tripId, 'scheduleItems', String(item.id));
            batch.set(itemRef, cleanData({ ...item, date: newDate }), { merge: true });
          }
        }

        const affectedPockets = Array.isArray(allPocketItems)
          ? allPocketItems.filter(p => p && p.assignedDate === oldDate && p.id)
          : [];
        for (const pocket of affectedPockets) {
          const pocketRef = doc(db, 'trips', tripId, 'pocketItems', String(pocket.id));
          batch.set(pocketRef, cleanData({ ...pocket, assignedDate: newDate }), { merge: true });
        }
      }

      // 4. Update the root trip document with new tripDays, dayCount, and scheduleOrder (NEVER bloated scheduleItems)
      const tripRef = doc(db, 'trips', tripId);
      batch.set(tripRef, {
        tripDays: cleanData(updatedDays),
        dayCount: updatedDays.length,
        scheduleOrder: updatedSchedule.map(i => String(i.id))
      }, { merge: true });

      // 5. Commit atomic batch in a single request
      await batch.commit();
    } catch (err) {
      console.error("Failed to atomically update trip day date and details:", err);
      throw new Error(formatTripErrorMessage(err, '更新行程日期與地點失敗'));
    }
  });
};

/**
 * Updates a specific field or replaces a full list in the trip document with ultra-fast writeBatch.
 */
export const updateTripField = async (tripId: string, field: string, value: any): Promise<void> => {
  if (!tripId) return;
  return queueWrite(async () => {
    try {
      // If updating scheduleItems, upsert only caller-supplied items with merge:true (never delete remote collaborators' items)
      if (field === 'scheduleItems' && Array.isArray(value)) {
        const batch = writeBatch(db);
        let batchCount = 0;

        for (let idx = 0; idx < value.length; idx++) {
          const item = value[idx];
          if (!item || !item.id) continue;
          const itemId = String(item.id);
          const itemRef = doc(db, 'trips', tripId, 'scheduleItems', itemId);
          const targetOrder = typeof item.order === 'number' ? item.order : idx;
          batch.set(itemRef, cleanData({ ...item, order: targetOrder }), { merge: true });
          batchCount++;
        }

        const tripRef = doc(db, 'trips', tripId);
        const orderIds = value.map(i => String(i.id));
        batch.set(tripRef, {
          scheduleItems: [],
          scheduleOrder: orderIds
        }, { merge: true });
        batchCount++;

        if (batchCount > 0) {
          await batch.commit();
        }
        return;
      }

      // If updating pocketItems, store them in the subcollection using atomic writeBatch (diffing unchanged items)
      if (field === 'pocketItems' && Array.isArray(value)) {
        const pocketColRef = collection(db, 'trips', tripId, 'pocketItems');
        const existingSnap = await getDocs(pocketColRef);
        const existingMap = new Map<string, string>();
        for (const d of existingSnap.docs) {
          existingMap.set(d.id, JSON.stringify(d.data()));
        }
        const newIds = new Set(value.map(p => String(p.id)));

        const batch = writeBatch(db);
        let batchCount = 0;

        for (const existingDoc of existingSnap.docs) {
          if (!newIds.has(existingDoc.id)) {
            batch.delete(existingDoc.ref);
            batchCount++;
          }
        }

        for (const item of value) {
          if (item && item.id) {
            const cleaned = cleanData(item);
            const itemId = String(item.id);
            if (existingMap.get(itemId) !== JSON.stringify(cleaned)) {
              const itemRef = doc(db, 'trips', tripId, 'pocketItems', itemId);
              batch.set(itemRef, cleaned);
              batchCount++;
            }
          }
        }

        const tripRef = doc(db, 'trips', tripId);
        batch.set(tripRef, { pocketItems: [] }, { merge: true });
        batchCount++;

        if (batchCount > 0) {
          await batch.commit();
        }
        return;
      }

      // If updating journals, store them in the subcollection using atomic writeBatch (diffing unchanged items)
      if (field === 'journals' && Array.isArray(value)) {
        const journalColRef = collection(db, 'trips', tripId, 'journals');
        const existingSnap = await getDocs(journalColRef);
        const existingMap = new Map<string, string>();
        for (const d of existingSnap.docs) {
          existingMap.set(d.id, JSON.stringify(d.data()));
        }
        const newIds = new Set(value.map(j => String(j.id)));

        const batch = writeBatch(db);
        let batchCount = 0;

        for (const existingDoc of existingSnap.docs) {
          if (!newIds.has(existingDoc.id)) {
            batch.delete(existingDoc.ref);
            batchCount++;
          }
        }

        for (const item of value) {
          if (item && item.id) {
            const cleaned = cleanData(item);
            const itemId = String(item.id);
            if (existingMap.get(itemId) !== JSON.stringify(cleaned)) {
              const itemRef = doc(db, 'trips', tripId, 'journals', itemId);
              batch.set(itemRef, cleaned);
              batchCount++;
            }
          }
        }

        const tripRef = doc(db, 'trips', tripId);
        batch.set(tripRef, { journals: [] }, { merge: true });
        batchCount++;

        if (batchCount > 0) {
          await batch.commit();
        }
        return;
      }

      // If updating booking collections (flights, accommodations, carRentals), store each item in its subcollection
      if (BOOKING_SUBCOLLECTIONS.has(field) && Array.isArray(value)) {
        const bookingColRef = collection(db, 'trips', tripId, field);
        const existingSnap = await getDocs(bookingColRef);
        const existingMap = new Map<string, string>();
        for (const d of existingSnap.docs) {
          existingMap.set(d.id, JSON.stringify(d.data()));
        }
        const newIds = new Set(value.map(v => String(v.id)));

        const batch = writeBatch(db);
        let batchCount = 0;

        for (const existingDoc of existingSnap.docs) {
          if (!newIds.has(existingDoc.id)) {
            batch.delete(existingDoc.ref);
            batchCount++;
          }
        }

        for (const item of value) {
          if (item && item.id !== undefined) {
            const sanitized = await sanitizeBookingItemForFirestore(field, item);
            const itemId = String(item.id);
            if (existingMap.get(itemId) !== JSON.stringify(sanitized)) {
              const itemRef = doc(db, 'trips', tripId, field, itemId);
              batch.set(itemRef, sanitized);
              batchCount++;
            }
          }
        }

        const tripRef = doc(db, 'trips', tripId);
        batch.set(tripRef, { [field]: [] }, { merge: true });
        batchCount++;

        if (batchCount > 0) {
          await batch.commit();
        }
        return;
      }

      const tripRef = doc(db, 'trips', tripId);
      const cleanedValue = cleanData(value);
      const payload: Record<string, any> = {
        [field]: cleanedValue,
      };
      if (field === 'tripDays' && Array.isArray(value)) {
        payload.dayCount = value.length;
      }
      await setDoc(tripRef, payload, { merge: true });
    } catch (error) {
      console.error(`Failed to update field ${field}:`, error);
      throw new Error(formatTripErrorMessage(error, "同步資料失敗"));
    }
  });
};

/**
 * 成員更名時，原子性更新 members 陣列及所有關聯行程資料（主文件欄位與子集合項目）。
 * 僅寫入實際受影響的項目，避免無謂的 Firestore 寫入消耗。
 */
export const updateTripMemberAndReferences = async (
  tripId: string,
  updatedMembers: Member[],
  migration?: ApplyMemberRenameResult | null
): Promise<void> => {
  if (!tripId) return;
  return queueWrite(async () => {
    try {
      const tripRef = doc(db, 'trips', tripId);
      const rootPayload: Record<string, any> = {
        members: cleanData(updatedMembers),
      };

      const subWrites: SubcollectionWriteOp[] = [];

      if (migration) {
        if (migration.expensesChanged) {
          rootPayload.expenses = cleanData(migration.updatedExpenses);
        }
        if (migration.ticketsChanged) {
          rootPayload.tickets = cleanData(migration.updatedBookingTickets);
        }
        if (migration.planningChanged && migration.updatedPlanningLists) {
          rootPayload.planning = cleanData(migration.updatedPlanningLists);
        }

        for (const item of migration.changedScheduleItems) {
          if (item && item.id) {
            subWrites.push({
              collectionName: 'scheduleItems',
              docId: String(item.id),
              data: cleanData(item),
            });
          }
        }
        for (const flight of migration.changedBookingFlights) {
          if (flight && flight.id !== undefined) {
            subWrites.push({
              collectionName: 'flights',
              docId: String(flight.id),
              data: cleanData(flight),
            });
          }
        }
        for (const acc of migration.changedBookingAccommodations) {
          if (acc && acc.id !== undefined) {
            subWrites.push({
              collectionName: 'accommodations',
              docId: String(acc.id),
              data: cleanData(acc),
            });
          }
        }
        for (const car of migration.changedBookingCarRentals) {
          if (car && car.id !== undefined) {
            subWrites.push({
              collectionName: 'carRentals',
              docId: String(car.id),
              data: cleanData(car),
            });
          }
        }
        for (const journal of migration.changedJournals) {
          if (journal && journal.id !== undefined) {
            subWrites.push({
              collectionName: 'journals',
              docId: String(journal.id),
              data: cleanData(journal),
            });
          }
        }
      }

      const MAX_BATCH_BYTES = 2_000_000;
      let rootBytes = 1024;
      try {
        rootBytes = JSON.stringify(rootPayload).length + 512;
      } catch {
        rootBytes = 1024;
      }

      const subBatches = partitionWritesIntoBatches(subWrites, 100, MAX_BATCH_BYTES);
      let rootSubBatch: SubcollectionWriteOp[] = [];
      let preRootBatches: SubcollectionWriteOp[][] = subBatches;

      if (subBatches.length > 0) {
        let lastBatchBytes = 0;
        const lastBatch = subBatches[subBatches.length - 1];
        try {
          lastBatchBytes = lastBatch.reduce((sum, op) => sum + JSON.stringify(op.data).length + 256, 0);
        } catch {
          lastBatchBytes = MAX_BATCH_BYTES;
        }
        if (rootBytes + lastBatchBytes <= MAX_BATCH_BYTES && lastBatch.length < 100) {
          rootSubBatch = lastBatch;
          preRootBatches = subBatches.slice(0, -1);
        }
      }

      // 先寫入溢出的子集合遷移（改名完成前舊名與 memberId 皆可解析），再寫入主文件 members/expenses
      for (const batchOps of preRootBatches) {
        const extraBatch = writeBatch(db);
        for (const op of batchOps) {
          extraBatch.set(
            doc(db, 'trips', tripId, op.collectionName, op.docId),
            op.data,
            { merge: true }
          );
        }
        await extraBatch.commit();
      }

      const finalBatch = writeBatch(db);
      finalBatch.set(tripRef, rootPayload, { merge: true });
      for (const op of rootSubBatch) {
        finalBatch.set(
          doc(db, 'trips', tripId, op.collectionName, op.docId),
          op.data,
          { merge: true }
        );
      }
      await finalBatch.commit();
    } catch (error) {
      console.error('Failed to update member and references:', error);
      throw new Error(formatTripErrorMessage(error, '更新成員與關聯資料失敗'));
    }
  });
};
