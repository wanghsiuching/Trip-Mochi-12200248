import {
  BookingAccommodation,
  BookingCarRental,
  BookingFlight,
  ItemType,
  ScheduleItem,
  SharedImageBookingCollection,
  SharedImageRef,
} from '../types';
import {
  applyImageCapacityGuard,
  balanceImagesForDocument,
  DEFAULT_MAX_IMAGES_PER_ITEM,
  MAX_DOCUMENT_IMAGE_CHARS,
} from './imageService';
import { fingerprintImage } from './imageFingerprint';

export interface ImageSources {
  schedule: Map<string, ScheduleItem>;
  flights: Map<string, BookingFlight>;
  accommodations: Map<string, BookingAccommodation>;
  carRentals: Map<string, BookingCarRental>;
}

export interface EffectiveImagesResult {
  images: string[];
  ownCount: number;
  sharedCount: number;
  dangling: SharedImageRef[];
  resolvedShared: Array<{
    ref: SharedImageRef;
    refIndex: number;
    url: string | null;
    isDuplicateOfOwn: boolean;
    sourceLabel: string;
  }>;
}

export interface SharedPhotoQuota {
  maxTotal: number;
  ownCount: number;
  sharedCount: number;
  totalUsed: number;
  remaining: number;
  atLimit: boolean;
}

export interface EligibleSharedPhotoSource {
  key: string;
  src: 'schedule' | 'booking';
  col?: SharedImageBookingCollection;
  fromId: string;
  title: string;
  subtitle?: string;
  date?: string;
  images: string[];
}

export const SHARED_PHOTO_REF_HASH_RE = /^[0-9a-f]{8}$/;

export function isValidSharedImageRef(value: unknown): value is SharedImageRef {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  if (typeof v.fromId !== 'string' || !v.fromId.trim()) return false;
  if (typeof v.hash !== 'string' || !SHARED_PHOTO_REF_HASH_RE.test(v.hash)) return false;

  if (v.src === 'schedule') {
    return true;
  }
  if (v.src === 'booking') {
    return v.col === 'flights' || v.col === 'accommodations' || v.col === 'carRentals';
  }
  return false;
}

export function buildSharedImageRefKey(ref: Pick<SharedImageRef, 'src' | 'col' | 'fromId' | 'hash'>): string {
  return `${ref.src}:${ref.col || ''}:${ref.fromId}:${ref.hash}`;
}

export function sanitizeSharedImageRefs(refs?: SharedImageRef[] | null): SharedImageRef[] | undefined {
  if (!Array.isArray(refs) || refs.length === 0) return undefined;
  const seen = new Set<string>();
  const clean: SharedImageRef[] = [];
  for (const r of refs) {
    if (!isValidSharedImageRef(r)) continue;
    const normalized: SharedImageRef =
      r.src === 'booking'
        ? { src: 'booking', col: r.col, fromId: String(r.fromId), hash: r.hash }
        : { src: 'schedule', fromId: String(r.fromId), hash: r.hash };
    const key = buildSharedImageRefKey(normalized);
    if (seen.has(key)) continue;
    seen.add(key);
    clean.push(normalized);
  }
  return clean.length > 0 ? clean : undefined;
}

export function buildImageSources(
  scheduleItems: ScheduleItem[] = [],
  flights: BookingFlight[] = [],
  accommodations: BookingAccommodation[] = [],
  carRentals: BookingCarRental[] = []
): ImageSources {
  const schedule = new Map<string, ScheduleItem>();
  for (const item of scheduleItems) {
    if (item && item.id !== undefined && item.id !== null) {
      schedule.set(String(item.id), item);
    }
  }

  const flightsMap = new Map<string, BookingFlight>();
  for (const flight of flights) {
    if (flight && flight.id !== undefined && flight.id !== null) {
      flightsMap.set(String(flight.id), flight);
    }
  }

  const accMap = new Map<string, BookingAccommodation>();
  for (const acc of accommodations) {
    if (acc && acc.id !== undefined && acc.id !== null) {
      accMap.set(String(acc.id), acc);
    }
  }

  const carMap = new Map<string, BookingCarRental>();
  for (const car of carRentals) {
    if (car && car.id !== undefined && car.id !== null) {
      carMap.set(String(car.id), car);
    }
  }

  return {
    schedule,
    flights: flightsMap,
    accommodations: accMap,
    carRentals: carMap,
  };
}

/**
 * Reads a source record's OWN images only (no chaining into sharedImages).
 * For accommodations, reads `images` if non-empty, otherwise falls back to legacy `photos`.
 */
export function getAccommodationOwnImages(acc?: BookingAccommodation | null): string[] {
  if (!acc) return [];
  if (Array.isArray(acc.images) && acc.images.length > 0) {
    return acc.images.filter((img): img is string => typeof img === 'string' && img.length > 0);
  }
  if (Array.isArray(acc.photos) && acc.photos.length > 0) {
    return acc.photos.filter((img): img is string => typeof img === 'string' && img.length > 0);
  }
  return [];
}

export function getSourceImages(
  ref: SharedImageRef | null | undefined,
  sources: ImageSources | null | undefined
): string[] {
  if (!ref || !sources || !isValidSharedImageRef(ref)) return [];
  const id = String(ref.fromId);

  if (ref.src === 'schedule') {
    const item = sources.schedule.get(id);
    if (!item || !Array.isArray(item.images)) return [];
    return item.images.filter((img): img is string => typeof img === 'string' && img.length > 0);
  }

  if (ref.src === 'booking') {
    if (ref.col === 'flights') {
      const flight = sources.flights.get(id);
      if (!flight || !Array.isArray(flight.images)) return [];
      return flight.images.filter((img): img is string => typeof img === 'string' && img.length > 0);
    }
    if (ref.col === 'accommodations') {
      const acc = sources.accommodations.get(id);
      return getAccommodationOwnImages(acc);
    }
    if (ref.col === 'carRentals') {
      const car = sources.carRentals.get(id);
      if (!car || !Array.isArray(car.images)) return [];
      return car.images.filter((img): img is string => typeof img === 'string' && img.length > 0);
    }
  }

  return [];
}

export function getBookingDisplayLabel(
  col: SharedImageBookingCollection,
  record: BookingFlight | BookingAccommodation | BookingCarRental
): string {
  if (col === 'flights') {
    const f = record as BookingFlight;
    const airlineAndCode = `${f.airline || ''} ${f.code || ''}`.trim();
    if (airlineAndCode) return airlineAndCode;
    if (f.origin || f.dest) return `${f.origin || ''} → ${f.dest || ''}`.trim();
    return '航班預訂';
  }
  if (col === 'accommodations') {
    const a = record as BookingAccommodation;
    return (a.name || '').trim() || '未命名住宿';
  }
  const c = record as BookingCarRental;
  const label = `${c.company || ''} ${c.carModel || ''}`.trim();
  return label || '未命名租車';
}

export function getSourceDisplayLabel(
  ref: SharedImageRef,
  sources: ImageSources | null | undefined
): string {
  if (!sources || !isValidSharedImageRef(ref)) return '來源已不存在';
  const id = String(ref.fromId);
  if (ref.src === 'schedule') {
    const item = sources.schedule.get(id);
    return item?.title?.trim() || '已刪除的行程卡';
  }
  if (ref.col === 'flights') {
    const f = sources.flights.get(id);
    return f ? getBookingDisplayLabel('flights', f) : '已刪除的機票預訂';
  }
  if (ref.col === 'accommodations') {
    const a = sources.accommodations.get(id);
    return a ? getBookingDisplayLabel('accommodations', a) : '已刪除的住宿預訂';
  }
  if (ref.col === 'carRentals') {
    const c = sources.carRentals.get(id);
    return c ? getBookingDisplayLabel('carRentals', c) : '已刪除的租車預訂';
  }
  return '來源已不存在';
}

/**
 * Resolves a single SharedImageRef against the source record's own images only.
 * If duplicate hashes exist within the same source list, returns the first match.
 * Returns null if the source or matching photo no longer exists or if ref is invalid.
 */
export function resolveSharedImage(
  ref: SharedImageRef | null | undefined,
  sources: ImageSources | null | undefined
): string | null {
  try {
    if (!ref || !sources || !isValidSharedImageRef(ref)) return null;
    const sourceImages = getSourceImages(ref, sources);
    if (sourceImages.length === 0) return null;

    for (const img of sourceImages) {
      if (fingerprintImage(img) === ref.hash) {
        return img;
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Single resolution layer for ScheduleItem display images.
 * - Own images first (in original order)
 * - Resolved shared images next (in sharedImages order)
 * - Deduplicates shared images whose fingerprint matches an own image (or earlier shared image)
 * - Never throws; invalid or unresolved refs are reported in `dangling`
 */
export function getEffectiveImages(
  item: Pick<ScheduleItem, 'images' | 'sharedImages'> | null | undefined,
  sources: ImageSources | null | undefined
): EffectiveImagesResult {
  const ownImages =
    item && Array.isArray(item.images)
      ? item.images.filter((img): img is string => typeof img === 'string' && img.length > 0)
      : [];

  const refs = item && Array.isArray(item.sharedImages) ? item.sharedImages : [];

  if (refs.length === 0) {
    return {
      images: ownImages,
      ownCount: ownImages.length,
      sharedCount: 0,
      dangling: [],
      resolvedShared: [],
    };
  }

  // Only hash own images when we actually have shared refs to deduplicate against.
  const ownHashes = new Set<string>();
  for (const img of ownImages) {
    ownHashes.add(fingerprintImage(img));
  }

  const resolvedImages: string[] = [...ownImages];
  const seenSharedHashes = new Set<string>();
  const dangling: SharedImageRef[] = [];
  const resolvedShared: EffectiveImagesResult['resolvedShared'] = [];
  let sharedCount = 0;

  for (let i = 0; i < refs.length; i++) {
    const ref = refs[i];
    if (!isValidSharedImageRef(ref)) {
      dangling.push(ref as SharedImageRef);
      resolvedShared.push({
        ref: ref as SharedImageRef,
        refIndex: i,
        url: null,
        isDuplicateOfOwn: false,
        sourceLabel: '無效引用',
      });
      continue;
    }

    const url = resolveSharedImage(ref, sources);
    const sourceLabel = getSourceDisplayLabel(ref, sources);

    if (!url) {
      dangling.push(ref);
      resolvedShared.push({
        ref,
        refIndex: i,
        url: null,
        isDuplicateOfOwn: false,
        sourceLabel,
      });
      continue;
    }

    const isDupOfOwn = ownHashes.has(ref.hash);
    if (!isDupOfOwn && !seenSharedHashes.has(ref.hash)) {
      resolvedImages.push(url);
      seenSharedHashes.add(ref.hash);
      sharedCount++;
    }

    resolvedShared.push({
      ref,
      refIndex: i,
      url,
      isDuplicateOfOwn: isDupOfOwn,
      sourceLabel,
    });
  }

  return {
    images: resolvedImages,
    ownCount: ownImages.length,
    sharedCount,
    dangling,
    resolvedShared,
  };
}

export function getSharedPhotoQuota(
  ownCount: number,
  sharedCount: number,
  maxTotal: number = DEFAULT_MAX_IMAGES_PER_ITEM
): SharedPhotoQuota {
  const safeOwn = Math.max(0, Math.floor(Number.isFinite(ownCount) ? ownCount : 0));
  const safeShared = Math.max(0, Math.floor(Number.isFinite(sharedCount) ? sharedCount : 0));
  const safeMax = Math.max(0, Math.floor(Number.isFinite(maxTotal) ? maxTotal : DEFAULT_MAX_IMAGES_PER_ITEM));
  const totalUsed = safeOwn + safeShared;
  const remaining = Math.max(0, safeMax - totalUsed);
  return {
    maxTotal: safeMax,
    ownCount: safeOwn,
    sharedCount: safeShared,
    totalUsed,
    remaining,
    atLimit: remaining === 0,
  };
}

/**
 * Returns eligible sources that share photos for a ScheduleItem of the given type.
 * - Same-type ScheduleItems (excluding self) that have own images, sorted by date ascending
 * - Matching booking collection records that have own images:
 *   - flight -> flights
 *   - stay -> accommodations
 *   - transport (car rental only: isCarRental === true) -> carRentals
 */
export function getEligibleSharedPhotoSources(params: {
  itemType: ItemType;
  excludeItemId?: string | null;
  isCarRental?: boolean;
  sources: ImageSources;
}): {
  scheduleSources: EligibleSharedPhotoSource[];
  bookingSources: EligibleSharedPhotoSource[];
} {
  const { itemType, excludeItemId, isCarRental = false, sources } = params;
  const excludeId = excludeItemId !== undefined && excludeItemId !== null ? String(excludeItemId) : null;

  const scheduleSources: EligibleSharedPhotoSource[] = [];
  for (const item of sources.schedule.values()) {
    if (excludeId !== null && String(item.id) === excludeId) continue;
    if (item.type !== itemType) continue;
    const ownImages = Array.isArray(item.images)
      ? item.images.filter((img): img is string => typeof img === 'string' && img.length > 0)
      : [];
    if (ownImages.length === 0) continue;

    scheduleSources.push({
      key: `schedule:${item.id}`,
      src: 'schedule',
      fromId: String(item.id),
      title: item.title || '未命名行程',
      subtitle: item.date || undefined,
      date: item.date || '',
      images: ownImages,
    });
  }

  scheduleSources.sort((a, b) => {
    const da = a.date || '';
    const db = b.date || '';
    if (da !== db) return da.localeCompare(db);
    return a.title.localeCompare(b.title);
  });

  const bookingSources: EligibleSharedPhotoSource[] = [];

  if (itemType === 'flight') {
    for (const flight of sources.flights.values()) {
      const imgs = Array.isArray(flight.images)
        ? flight.images.filter((img): img is string => typeof img === 'string' && img.length > 0)
        : [];
      if (imgs.length === 0) continue;
      bookingSources.push({
        key: `booking:flights:${flight.id}`,
        src: 'booking',
        col: 'flights',
        fromId: String(flight.id),
        title: getBookingDisplayLabel('flights', flight),
        subtitle: flight.date ? flight.date.slice(0, 10) : undefined,
        date: flight.date ? flight.date.slice(0, 10) : '',
        images: imgs,
      });
    }
  } else if (itemType === 'stay') {
    for (const acc of sources.accommodations.values()) {
      const imgs = getAccommodationOwnImages(acc);
      if (imgs.length === 0) continue;
      bookingSources.push({
        key: `booking:accommodations:${acc.id}`,
        src: 'booking',
        col: 'accommodations',
        fromId: String(acc.id),
        title: getBookingDisplayLabel('accommodations', acc),
        subtitle: acc.checkInDate ? acc.checkInDate.slice(0, 10) : undefined,
        date: acc.checkInDate ? acc.checkInDate.slice(0, 10) : '',
        images: imgs,
      });
    }
  } else if (itemType === 'transport' && isCarRental) {
    for (const car of sources.carRentals.values()) {
      const imgs = Array.isArray(car.images)
        ? car.images.filter((img): img is string => typeof img === 'string' && img.length > 0)
        : [];
      if (imgs.length === 0) continue;
      bookingSources.push({
        key: `booking:carRentals:${car.id}`,
        src: 'booking',
        col: 'carRentals',
        fromId: String(car.id),
        title: getBookingDisplayLabel('carRentals', car),
        subtitle: car.pickupDate ? car.pickupDate.slice(0, 10) : undefined,
        date: car.pickupDate ? car.pickupDate.slice(0, 10) : '',
        images: imgs,
      });
    }
  }

  bookingSources.sort((a, b) => {
    const da = a.date || '';
    const db = b.date || '';
    if (da !== db) return da.localeCompare(db);
    return a.title.localeCompare(b.title);
  });

  return { scheduleSources, bookingSources };
}

/**
 * Counts how many OTHER schedule cards reference the given source document (any photo hash).
 */
export function countReferencesToSource(params: {
  scheduleItems: ScheduleItem[];
  src: 'schedule' | 'booking';
  col?: SharedImageBookingCollection;
  fromId: string | number;
}): number {
  const { scheduleItems, src, col, fromId } = params;
  const targetId = String(fromId);
  let count = 0;

  for (const item of scheduleItems) {
    if (!item || !Array.isArray(item.sharedImages) || item.sharedImages.length === 0) continue;
    if (src === 'schedule' && String(item.id) === targetId) continue;

    const matched = item.sharedImages.some((ref) => {
      if (!isValidSharedImageRef(ref)) return false;
      if (ref.src !== src) return false;
      if (src === 'booking' && ref.col !== col) return false;
      return String(ref.fromId) === targetId;
    });

    if (matched) count++;
  }

  return count;
}

/**
 * Counts how many OTHER schedule cards reference a specific photo hash from a given source.
 */
export function countReferencesToPhotoHash(params: {
  scheduleItems: ScheduleItem[];
  src: 'schedule' | 'booking';
  col?: SharedImageBookingCollection;
  fromId: string | number;
  hash: string;
}): number {
  const { scheduleItems, src, col, fromId, hash } = params;
  const targetId = String(fromId);
  let count = 0;

  for (const item of scheduleItems) {
    if (!item || !Array.isArray(item.sharedImages) || item.sharedImages.length === 0) continue;
    if (src === 'schedule' && String(item.id) === targetId) continue;

    const matched = item.sharedImages.some((ref) => {
      if (!isValidSharedImageRef(ref)) return false;
      if (ref.src !== src) return false;
      if (src === 'booking' && ref.col !== col) return false;
      return String(ref.fromId) === targetId && ref.hash === hash;
    });

    if (matched) count++;
  }

  return count;
}

export interface PromoteSharedImageResult {
  ok: boolean;
  images: string[];
  sharedImages: SharedImageRef[];
  reason?: string;
}

/**
 * Attempts to convert one shared image reference into an own image on the card.
 * Guarded by the 10-image cap and MAX_DOCUMENT_IMAGE_CHARS capacity guard.
 */
export async function tryPromoteSharedImageToOwn(params: {
  ownImages: string[];
  sharedImages: SharedImageRef[];
  refIndex: number;
  sources: ImageSources;
  maxTotalChars?: number;
  balancer?: (imgs: string[], maxTotalChars: number) => Promise<string[]>;
}): Promise<PromoteSharedImageResult> {
  const {
    ownImages,
    sharedImages,
    refIndex,
    sources,
    maxTotalChars = MAX_DOCUMENT_IMAGE_CHARS,
    balancer = balanceImagesForDocument,
  } = params;

  const ref = sharedImages[refIndex];
  if (!ref || !isValidSharedImageRef(ref)) {
    return { ok: false, images: ownImages, sharedImages, reason: '找不到這張共用照片的引用資料。' };
  }

  const resolvedUrl = resolveSharedImage(ref, sources);
  if (!resolvedUrl) {
    return { ok: false, images: ownImages, sharedImages, reason: '這張共用照片的來源已不存在，無法轉存。' };
  }

  // If the card already owns an identical photo, just drop the redundant ref
  const alreadyOwned = ownImages.some((img) => fingerprintImage(img) === ref.hash);
  const nextShared = sharedImages.filter((_, idx) => idx !== refIndex);
  if (alreadyOwned) {
    return { ok: true, images: ownImages, sharedImages: nextShared };
  }

  // Check total image cap (replacing 1 ref with 1 own photo keeps total unchanged unless already > 10)
  const remainingCountAfterRemove = ownImages.length + nextShared.length;
  if (remainingCountAfterRemove >= DEFAULT_MAX_IMAGES_PER_ITEM) {
    return {
      ok: false,
      images: ownImages,
      sharedImages,
      reason: `已達 ${DEFAULT_MAX_IMAGES_PER_ITEM} 張上限，請先移除部分照片再轉存。`,
    };
  }

  const guardResult = await applyImageCapacityGuard(ownImages, [resolvedUrl], {
    maxCount: DEFAULT_MAX_IMAGES_PER_ITEM - nextShared.length,
    maxTotalChars,
    balancer,
  });

  if (guardResult.limitReached || guardResult.images.length <= ownImages.length) {
    return {
      ok: false,
      images: ownImages,
      sharedImages,
      reason: '照片容量超過單張卡片的儲存上限，無法轉存為自己的照片。請改為保留共用，或先刪除部分既有照片後再試。',
    };
  }

  return {
    ok: true,
    images: guardResult.images,
    sharedImages: nextShared,
  };
}
