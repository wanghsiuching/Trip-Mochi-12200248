import type { Journal, PocketItem, ScheduleItem, TripLimits } from '../../types';

export interface DuplicateTripSubcollections {
  scheduleItems: Array<{ docId?: string; data: ScheduleItem }>;
  pocketItems: Array<{ docId?: string; data: PocketItem }>;
  journals: Array<{ docId?: string; data: Journal }>;
  flights: Array<{ docId?: string; data: any }>;
  accommodations: Array<{ docId?: string; data: any }>;
  carRentals: Array<{ docId?: string; data: any }>;
}

export interface SubcollectionWriteOp {
  collectionName: 'scheduleItems' | 'pocketItems' | 'journals' | 'flights' | 'accommodations' | 'carRentals';
  docId: string;
  data: any;
}

const cloneDeepPlain = <T>(value: T): T => {
  if (value === null || value === undefined) return value;
  if (typeof value !== 'object') return value;
  // Preserve non-plain objects such as Firestore Timestamp (which has toDate / seconds)
  if (typeof (value as any).toDate === 'function' || value instanceof Date) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((v) => cloneDeepPlain(v)) as unknown as T;
  }
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(value as Record<string, any>)) {
    if (v !== undefined) {
      out[k] = cloneDeepPlain(v);
    }
  }
  return out as T;
};

/**
 * 將主文件中的舊版陣列與子集合文件合併（子集合以 id 優先覆蓋，確保試算與所有明細完整不漏失）
 */
export function mergeScheduleCollectionsForDuplicate(
  legacyItems: ScheduleItem[] | undefined,
  subItems: Array<{ docId?: string; data: ScheduleItem }>
): Array<{ docId: string; data: ScheduleItem }> {
  const map = new Map<string, { docId: string; data: ScheduleItem }>();

  if (Array.isArray(legacyItems)) {
    for (const item of legacyItems) {
      if (item && item.id !== undefined && item.id !== null) {
        const docId = String(item.id);
        map.set(docId, { docId, data: cloneDeepPlain(item) });
      }
    }
  }

  for (const entry of subItems) {
    if (!entry || !entry.data) continue;
    const rawId = entry.data.id ?? entry.docId;
    if (rawId === undefined || rawId === null) continue;
    const docId = String(rawId);
    const cloned = cloneDeepPlain({ ...entry.data, id: entry.data.id ?? docId });
    map.set(docId, { docId, data: cloned });
  }

  return Array.from(map.values());
}

export function mergePocketCollectionsForDuplicate(
  legacyItems: PocketItem[] | undefined,
  subItems: Array<{ docId?: string; data: PocketItem }>
): Array<{ docId: string; data: PocketItem }> {
  const map = new Map<string, { docId: string; data: PocketItem }>();

  if (Array.isArray(legacyItems)) {
    for (const item of legacyItems) {
      if (item && item.id !== undefined && item.id !== null) {
        const docId = String(item.id);
        map.set(docId, { docId, data: cloneDeepPlain(item) });
      }
    }
  }

  for (const entry of subItems) {
    if (!entry || !entry.data) continue;
    const rawId = entry.data.id ?? entry.docId;
    if (rawId === undefined || rawId === null) continue;
    const docId = String(rawId);
    const item = cloneDeepPlain(entry.data) as any;
    const prev = map.get(docId)?.data as any;
    const merged = prev
      ? {
          ...prev,
          ...item,
          notes: item.notes || item.note || prev.notes || prev.note || '',
          images:
            Array.isArray(item.images) && item.images.length > 0
              ? item.images
              : Array.isArray(prev.images) && prev.images.length > 0
              ? prev.images
              : prev.image
              ? [prev.image]
              : [],
          location: item.location || item.address || prev.location || prev.address || '',
          url: item.url || item.googleMapUrl || item.link || prev.url || prev.googleMapUrl || '',
          priceRange: item.priceRange || item.price || prev.priceRange || prev.price || '',
        }
      : item;
    if (Array.isArray(merged.images) && merged.images.length > 0) {
      delete merged.image;
    }
    map.set(docId, { docId, data: { ...merged, id: merged.id ?? docId } });
  }

  return Array.from(map.values());
}

export function mergeJournalCollectionsForDuplicate(
  legacyItems: Journal[] | undefined,
  subItems: Array<{ docId?: string; data: Journal }>
): Array<{ docId: string; data: Journal }> {
  const map = new Map<string, { docId: string; data: Journal }>();

  if (Array.isArray(legacyItems)) {
    for (const item of legacyItems) {
      if (item && item.id !== undefined && item.id !== null) {
        const docId = String(item.id);
        const photos =
          Array.isArray(item.photos) && item.photos.length > 0
            ? item.photos
            : Array.isArray((item as any).images) && (item as any).images.length > 0
            ? (item as any).images
            : [];
        map.set(docId, { docId, data: cloneDeepPlain({ ...item, photos }) });
      }
    }
  }

  for (const entry of subItems) {
    if (!entry || !entry.data) continue;
    const rawId = entry.data.id ?? entry.docId;
    if (rawId === undefined || rawId === null) continue;
    const docId = String(rawId);
    const item = cloneDeepPlain(entry.data);
    const prev = map.get(docId)?.data;
    const photos =
      Array.isArray(item.photos) && item.photos.length > 0
        ? item.photos
        : Array.isArray((item as any).images) && (item as any).images.length > 0
        ? (item as any).images
        : prev?.photos || [];
    const numericId = typeof item.id === 'number' ? item.id : !Number.isNaN(Number(docId)) ? Number(docId) : item.id;
    map.set(docId, { docId, data: { ...(prev || {}), ...item, id: numericId, photos } });
  }

  return Array.from(map.values());
}

export function mergeBookingCollectionsForDuplicate(
  legacyItems: any[] | undefined,
  subItems: Array<{ docId?: string; data: any }>
): Array<{ docId: string; data: any }> {
  const map = new Map<string, { docId: string; data: any }>();

  if (Array.isArray(legacyItems)) {
    for (const item of legacyItems) {
      if (item && item.id !== undefined && item.id !== null) {
        const docId = String(item.id);
        map.set(docId, { docId, data: cloneDeepPlain(item) });
      }
    }
  }

  for (const entry of subItems) {
    if (!entry || !entry.data) continue;
    const rawId = entry.data.id ?? entry.docId;
    if (rawId === undefined || rawId === null) continue;
    const docId = String(rawId);
    map.set(docId, { docId, data: cloneDeepPlain({ ...entry.data, id: entry.data.id ?? docId }) });
  }

  return Array.from(map.values());
}

export interface DuplicateTripOwnership {
  ownerUid?: string;
  limits?: TripLimits;
}

/**
 * 建構行程副本的主文件與所有子集合寫入項目（合併舊版根陣列 + 子集合，避免副本遺失試算與明細）
 */
export function buildDuplicateTripPayload(
  originalData: Record<string, any>,
  newCode: string,
  createdAt: any,
  subcollections: DuplicateTripSubcollections = {
    scheduleItems: [],
    pocketItems: [],
    journals: [],
    flights: [],
    accommodations: [],
    carRentals: [],
  },
  ownership?: DuplicateTripOwnership
): {
  rootDoc: Record<string, any>;
  writes: SubcollectionWriteOp[];
} {
  const mergedSchedule = mergeScheduleCollectionsForDuplicate(
    originalData.scheduleItems,
    subcollections.scheduleItems
  );
  const mergedPocket = mergePocketCollectionsForDuplicate(
    originalData.pocketItems,
    subcollections.pocketItems
  );
  const mergedJournals = mergeJournalCollectionsForDuplicate(
    originalData.journals,
    subcollections.journals
  );
  const mergedFlights = mergeBookingCollectionsForDuplicate(
    originalData.flights,
    subcollections.flights
  );
  const mergedAccommodations = mergeBookingCollectionsForDuplicate(
    originalData.accommodations,
    subcollections.accommodations
  );
  const mergedCarRentals = mergeBookingCollectionsForDuplicate(
    originalData.carRentals,
    subcollections.carRentals
  );

  const writes: SubcollectionWriteOp[] = [
    ...mergedSchedule.map((entry) => ({
      collectionName: 'scheduleItems' as const,
      docId: entry.docId,
      data: entry.data,
    })),
    ...mergedPocket.map((entry) => ({
      collectionName: 'pocketItems' as const,
      docId: entry.docId,
      data: entry.data,
    })),
    ...mergedJournals.map((entry) => ({
      collectionName: 'journals' as const,
      docId: entry.docId,
      data: entry.data,
    })),
    ...mergedFlights.map((entry) => ({
      collectionName: 'flights' as const,
      docId: entry.docId,
      data: entry.data,
    })),
    ...mergedAccommodations.map((entry) => ({
      collectionName: 'accommodations' as const,
      docId: entry.docId,
      data: entry.data,
    })),
    ...mergedCarRentals.map((entry) => ({
      collectionName: 'carRentals' as const,
      docId: entry.docId,
      data: entry.data,
    })),
  ];

  const baseRoot = cloneDeepPlain(originalData);
  delete baseRoot.ownerUid;
  delete baseRoot.memberUids;
  delete baseRoot.memberCount;
  delete baseRoot.limits;
  delete baseRoot.claimedAt;
  delete baseRoot.claimedFromLegacy;

  const dayCount = Array.isArray(baseRoot.tripDays) && baseRoot.tripDays.length > 0
    ? baseRoot.tripDays.length
    : 1;

  const rootDoc: Record<string, any> = {
    ...baseRoot,
    id: newCode,
    name: `${originalData.name || '未命名行程'} (副本)`,
    createdAt,
    dayCount,
    scheduleItems: [],
    pocketItems: [],
    journals: [],
    flights: [],
    accommodations: [],
    carRentals: [],
  };

  if (ownership?.ownerUid) {
    rootDoc.ownerUid = ownership.ownerUid;
    rootDoc.memberUids = [ownership.ownerUid];
    rootDoc.memberCount = 1;
  }
  if (ownership?.limits) {
    rootDoc.limits = ownership.limits;
  }

  return { rootDoc, writes };
}

/**
 * 依單筆大小與筆數上限切分寫入批次，避免超過 Firestore 單批 10 MiB 上限導致失敗與退回逐筆慢速寫入
 */
export function partitionWritesIntoBatches(
  writes: SubcollectionWriteOp[],
  maxOpsPerBatch = 100,
  maxBytesPerBatch = 2_000_000
): SubcollectionWriteOp[][] {
  if (!Array.isArray(writes) || writes.length === 0) return [];

  const batches: SubcollectionWriteOp[][] = [];
  let currentBatch: SubcollectionWriteOp[] = [];
  let currentBytes = 0;

  for (const op of writes) {
    let opBytes = 512;
    try {
      opBytes = JSON.stringify(op.data).length + 256;
    } catch {
      opBytes = 512;
    }

    const exceedsOps = currentBatch.length >= maxOpsPerBatch;
    const exceedsBytes = currentBatch.length > 0 && currentBytes + opBytes > maxBytesPerBatch;

    if (exceedsOps || exceedsBytes) {
      batches.push(currentBatch);
      currentBatch = [];
      currentBytes = 0;
    }

    currentBatch.push(op);
    currentBytes += opBytes;
  }

  if (currentBatch.length > 0) {
    batches.push(currentBatch);
  }

  return batches;
}
