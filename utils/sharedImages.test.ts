import { describe, expect, it, beforeEach } from 'vitest';
import {
  FINGERPRINT_CACHE_MAX_ENTRIES,
  clearFingerprintCache,
  fingerprintImage,
  getFingerprintCacheSize,
} from './imageFingerprint';
import {
  buildImageSources,
  countReferencesToPhotoHash,
  countReferencesToSource,
  getEffectiveImages,
  getEligibleSharedPhotoSources,
  getSharedPhotoQuota,
  resolveSharedImage,
  sanitizeSharedImageRefs,
  tryPromoteSharedImageToOwn,
} from './sharedImages';
import { buildCopiedScheduleItem } from '../src/utils/copyScheduleItem';
import { buildDuplicateTripPayload } from '../src/utils/duplicateTripHelpers';
import { buildEditedItem } from './mergeEditedItem';
import type {
  BookingAccommodation,
  BookingCarRental,
  BookingFlight,
  ScheduleItem,
  SharedImageRef,
} from '../types';

const makeScheduleItem = (overrides: Partial<ScheduleItem> = {}): ScheduleItem => ({
  id: 's1',
  date: '2026-05-01',
  time: '09:00',
  type: 'spot',
  title: 'Test Spot',
  location: 'Tokyo',
  images: [],
  ...overrides,
});

const makeFlight = (overrides: Partial<BookingFlight> = {}): BookingFlight => ({
  id: 'f1',
  type: 'outbound',
  tripType: 'oneway',
  airline: 'EVA',
  code: 'BR198',
  origin: 'TPE',
  originCity: 'Taipei',
  dest: 'NRT',
  destCity: 'Tokyo',
  date: '2026-05-01T08:50',
  arrivalDate: '2026-05-01T13:15',
  duration: '3h 25m',
  aircraft: '787',
  checkedBag: '23kg',
  carryOnBag: '7kg',
  baggage: '23kg',
  color: '#4f7a68',
  purchaseDate: '2026-01-01',
  platform: 'Official',
  cost: 0,
  currency: 'TWD',
  hasServiceFee: false,
  serviceFeePercentage: 0,
  participants: [],
  note: '',
  images: [],
  ...overrides,
});

const makeAccommodation = (
  overrides: Partial<BookingAccommodation> = {}
): BookingAccommodation => ({
  id: 'a1',
  name: 'Park Hotel',
  city: 'Tokyo',
  platform: 'Agoda',
  address: 'Minato-ku, Tokyo',
  checkInDate: '2026-05-01',
  checkOutDate: '2026-05-03',
  nights: 2,
  cost: 0,
  currency: 'TWD',
  hasServiceFee: false,
  serviceFeePercentage: 0,
  participants: [],
  note: '',
  images: [],
  ...overrides,
});

const makeCarRental = (overrides: Partial<BookingCarRental> = {}): BookingCarRental => ({
  id: 'c1',
  company: 'Toyota Rent a Car',
  platform: 'Official',
  carModel: 'Yaris',
  pickupDate: '2026-05-02',
  pickupLocation: 'NRT',
  returnDate: '2026-05-04',
  returnLocation: 'NRT',
  note: '',
  price: 0,
  currency: 'JPY',
  hasServiceFee: false,
  serviceFeePercentage: 0,
  participants: [],
  hasRental: true,
  images: [],
  ...overrides,
});

describe('fingerprintImage', () => {
  beforeEach(() => {
    clearFingerprintCache();
  });

  it('returns consistent 8-char lowercase hex hash', () => {
    const uri = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/';
    const h1 = fingerprintImage(uri);
    const h2 = fingerprintImage(uri);
    expect(h1).toBe(h2);
    expect(h1).toMatch(/^[0-9a-f]{8}$/);
  });

  it('handles empty string and distinguishes different inputs', () => {
    const hEmpty = fingerprintImage('');
    const hA = fingerprintImage('data:image/png;base64,AAA');
    const hB = fingerprintImage('data:image/png;base64,AAB');
    expect(hEmpty).toMatch(/^[0-9a-f]{8}$/);
    expect(hA).not.toBe(hB);
    expect(hA).not.toBe(hEmpty);
  });

  it('caps LRU cache at 300 entries and evicts oldest', () => {
    expect(FINGERPRINT_CACHE_MAX_ENTRIES).toBe(300);
    for (let i = 0; i < 305; i++) {
      fingerprintImage(`data:image/jpeg;base64,img-${i}`);
    }
    expect(getFingerprintCacheSize()).toBe(300);
  });
});

describe('resolveSharedImage & getEffectiveImages', () => {
  const imgA = 'data:image/jpeg;base64,photo-A';
  const imgB = 'data:image/jpeg;base64,photo-B';
  const imgC = 'data:image/jpeg;base64,photo-C';
  const hashA = fingerprintImage(imgA);
  const hashB = fingerprintImage(imgB);
  const hashC = fingerprintImage(imgC);

  it('resolves from schedule item even after source photo reorder', () => {
    const source = makeScheduleItem({ id: 'src1', images: [imgB, imgA] });
    const sources = buildImageSources([source], [], [], []);
    const ref: SharedImageRef = { src: 'schedule', fromId: 'src1', hash: hashA };
    expect(resolveSharedImage(ref, sources)).toBe(imgA);
  });

  it('resolves from booking flights, accommodations (including legacy photos fallback), and carRentals', () => {
    const flight = makeFlight({ id: 'fl1', images: [imgA] });
    const accLegacy = makeAccommodation({ id: 'ac1', images: [], photos: [imgB] });
    const accImagesPreferred = makeAccommodation({ id: 'ac2', images: [imgC], photos: [imgB] });
    const car = makeCarRental({ id: 'cr1', images: [imgA] });

    const sources = buildImageSources([], [flight], [accLegacy, accImagesPreferred], [car]);

    expect(
      resolveSharedImage({ src: 'booking', col: 'flights', fromId: 'fl1', hash: hashA }, sources)
    ).toBe(imgA);
    expect(
      resolveSharedImage(
        { src: 'booking', col: 'accommodations', fromId: 'ac1', hash: hashB },
        sources
      )
    ).toBe(imgB);
    expect(
      resolveSharedImage(
        { src: 'booking', col: 'accommodations', fromId: 'ac2', hash: hashB },
        sources
      )
    ).toBeNull();
    expect(
      resolveSharedImage(
        { src: 'booking', col: 'accommodations', fromId: 'ac2', hash: hashC },
        sources
      )
    ).toBe(imgC);
    expect(
      resolveSharedImage({ src: 'booking', col: 'carRentals', fromId: 'cr1', hash: hashA }, sources)
    ).toBe(imgA);
  });

  it('returns null on deleted photo, missing source, or invalid ref shape', () => {
    const source = makeScheduleItem({ id: 'src1', images: [imgA] });
    const sources = buildImageSources([source], [], [], []);

    expect(resolveSharedImage({ src: 'schedule', fromId: 'src1', hash: hashB }, sources)).toBeNull();
    expect(resolveSharedImage({ src: 'schedule', fromId: 'missing', hash: hashA }, sources)).toBeNull();
    expect(
      resolveSharedImage({ src: 'schedule', fromId: 'src1', hash: 'INVALID' } as SharedImageRef, sources)
    ).toBeNull();
    expect(
      resolveSharedImage({ src: 'booking', fromId: 'f1', hash: hashA } as SharedImageRef, sources)
    ).toBeNull();
  });

  it('never chains into another schedule card sharedImages', () => {
    const origin = makeScheduleItem({ id: 'origin', images: [imgA] });
    const middle = makeScheduleItem({
      id: 'middle',
      images: [],
      sharedImages: [{ src: 'schedule', fromId: 'origin', hash: hashA }],
    });
    const sources = buildImageSources([origin, middle], [], [], []);

    expect(
      resolveSharedImage({ src: 'schedule', fromId: 'middle', hash: hashA }, sources)
    ).toBeNull();
  });

  it('returns first match when source contains duplicate photos with same hash', () => {
    const source = makeScheduleItem({ id: 'dup', images: [imgA, imgA, imgB] });
    const sources = buildImageSources([source], [], [], []);
    expect(resolveSharedImage({ src: 'schedule', fromId: 'dup', hash: hashA }, sources)).toBe(imgA);
  });

  it('orders own images first, resolved shared next, deduplicates hashes, and reports dangling refs', () => {
    const src1 = makeScheduleItem({ id: 'src1', title: 'Src 1', images: [imgA, imgB] });
    const src2 = makeScheduleItem({ id: 'src2', title: 'Src 2', images: [imgB, imgC] });
    const target = makeScheduleItem({
      id: 'target',
      images: [imgA],
      sharedImages: [
        { src: 'schedule', fromId: 'src1', hash: hashA }, // dup of own
        { src: 'schedule', fromId: 'src1', hash: hashB }, // kept
        { src: 'schedule', fromId: 'src2', hash: hashB }, // dup of earlier shared
        { src: 'schedule', fromId: 'src2', hash: hashC }, // kept
        { src: 'schedule', fromId: 'gone', hash: hashA }, // dangling
      ],
    });
    const sources = buildImageSources([src1, src2, target], [], [], []);
    const result = getEffectiveImages(target, sources);

    expect(result.images).toEqual([imgA, imgB, imgC]);
    expect(result.ownCount).toBe(1);
    expect(result.sharedCount).toBe(2);
    expect(result.dangling).toHaveLength(1);
    expect(result.dangling[0].fromId).toBe('gone');
    expect(result.resolvedShared[0].isDuplicateOfOwn).toBe(true);
  });

  it('sanitizes invalid and duplicate refs and returns undefined when empty', () => {
    expect(sanitizeSharedImageRefs([])).toBeUndefined();
    expect(
      sanitizeSharedImageRefs([
        { src: 'schedule', fromId: 's1', hash: hashA },
        { src: 'schedule', fromId: 's1', hash: hashA },
        { src: 'schedule', fromId: 's1', hash: 'bad' } as SharedImageRef,
      ])
    ).toEqual([{ src: 'schedule', fromId: 's1', hash: hashA }]);
  });
});

describe('getSharedPhotoQuota & getEligibleSharedPhotoSources', () => {
  const imgA = 'data:image/jpeg;base64,q-A';
  const imgB = 'data:image/jpeg;base64,q-B';

  it('computes quota with default cap 10', () => {
    expect(getSharedPhotoQuota(3, 4)).toEqual({
      maxTotal: 10,
      ownCount: 3,
      sharedCount: 4,
      totalUsed: 7,
      remaining: 3,
      atLimit: false,
    });
    expect(getSharedPhotoQuota(6, 4).atLimit).toBe(true);
    expect(getSharedPhotoQuota(8, 5).remaining).toBe(0);
  });

  it('filters eligible sources by same type (excluding self) and matching booking collection', () => {
    const stayLater = makeScheduleItem({
      id: 'st2',
      type: 'stay',
      date: '2026-05-03',
      title: 'Hotel B',
      images: [imgA],
    });
    const stayEarlier = makeScheduleItem({
      id: 'st1',
      type: 'stay',
      date: '2026-05-01',
      title: 'Hotel A',
      images: [imgB],
    });
    const staySelf = makeScheduleItem({
      id: 'stSelf',
      type: 'stay',
      date: '2026-05-02',
      title: 'Self',
      images: [imgA],
    });
    const spotOther = makeScheduleItem({
      id: 'sp1',
      type: 'spot',
      date: '2026-05-01',
      images: [imgA],
    });
    const acc = makeAccommodation({ id: 'a1', images: [imgA] });
    const flight = makeFlight({ id: 'f1', images: [imgA] });
    const car = makeCarRental({ id: 'c1', images: [imgA] });

    const sources = buildImageSources(
      [stayLater, stayEarlier, staySelf, spotOther],
      [flight],
      [acc],
      [car]
    );

    const stayResult = getEligibleSharedPhotoSources({
      itemType: 'stay',
      excludeItemId: 'stSelf',
      sources,
    });
    expect(stayResult.scheduleSources.map((s) => s.fromId)).toEqual(['st1', 'st2']);
    expect(stayResult.bookingSources.map((s) => `${s.col}:${s.fromId}`)).toEqual([
      'accommodations:a1',
    ]);

    const transitNonCar = getEligibleSharedPhotoSources({
      itemType: 'transport',
      isCarRental: false,
      sources,
    });
    expect(transitNonCar.bookingSources).toEqual([]);

    const transitCar = getEligibleSharedPhotoSources({
      itemType: 'transport',
      isCarRental: true,
      sources,
    });
    expect(transitCar.bookingSources.map((s) => `${s.col}:${s.fromId}`)).toEqual([
      'carRentals:c1',
    ]);
  });
});

describe('tryPromoteSharedImageToOwn', () => {
  const imgA = 'data:image/jpeg;base64,prom-A';
  const imgB = 'data:image/jpeg;base64,prom-B';
  const hashA = fingerprintImage(imgA);
  const hashB = fingerprintImage(imgB);

  it('promotes a valid shared photo to own images and removes the ref', async () => {
    const src = makeScheduleItem({ id: 'src1', images: [imgB] });
    const sources = buildImageSources([src], [], [], []);
    const sharedImages: SharedImageRef[] = [{ src: 'schedule', fromId: 'src1', hash: hashB }];

    const result = await tryPromoteSharedImageToOwn({
      ownImages: [imgA],
      sharedImages,
      refIndex: 0,
      sources,
      maxTotalChars: 5000,
      balancer: async (imgs) => imgs,
    });

    expect(result.ok).toBe(true);
    expect(result.images).toEqual([imgA, imgB]);
    expect(result.sharedImages).toEqual([]);
  });

  it('drops redundant ref when card already owns identical photo', async () => {
    const src = makeScheduleItem({ id: 'src1', images: [imgA] });
    const sources = buildImageSources([src], [], [], []);
    const sharedImages: SharedImageRef[] = [{ src: 'schedule', fromId: 'src1', hash: hashA }];

    const result = await tryPromoteSharedImageToOwn({
      ownImages: [imgA],
      sharedImages,
      refIndex: 0,
      sources,
    });

    expect(result.ok).toBe(true);
    expect(result.images).toEqual([imgA]);
    expect(result.sharedImages).toEqual([]);
  });

  it('rejects promotion when over character budget without mutating arrays', async () => {
    const bigImg = `data:image/jpeg;base64,${'X'.repeat(500)}`;
    const bigHash = fingerprintImage(bigImg);
    const src = makeScheduleItem({ id: 'srcBig', images: [bigImg] });
    const sources = buildImageSources([src], [], [], []);
    const ownImages = [imgA];
    const sharedImages: SharedImageRef[] = [{ src: 'schedule', fromId: 'srcBig', hash: bigHash }];

    const result = await tryPromoteSharedImageToOwn({
      ownImages,
      sharedImages,
      refIndex: 0,
      sources,
      maxTotalChars: 100,
      balancer: async (imgs) => imgs,
    });

    expect(result.ok).toBe(false);
    expect(result.images).toEqual(ownImages);
    expect(result.sharedImages).toEqual(sharedImages);
    expect(result.reason).toBeTruthy();
  });

  it('rejects promotion when total photo count already exceeds the 10-photo cap', async () => {
    const src = makeScheduleItem({ id: 'srcCap', images: [imgB] });
    const sources = buildImageSources([src], [], [], []);
    const ownImages = Array.from({ length: 10 }, (_, i) => `data:image/jpeg;base64,own-${i}`);
    const sharedImages: SharedImageRef[] = [{ src: 'schedule', fromId: 'srcCap', hash: hashB }];

    const result = await tryPromoteSharedImageToOwn({
      ownImages,
      sharedImages,
      refIndex: 0,
      sources,
      maxTotalChars: 50000,
      balancer: async (imgs) => imgs,
    });

    expect(result.ok).toBe(false);
    expect(result.images).toEqual(ownImages);
    expect(result.sharedImages).toEqual(sharedImages);
  });
});

describe('reference counting', () => {
  const h1 = fingerprintImage('data:image/jpeg;base64,rc-1');
  const h2 = fingerprintImage('data:image/jpeg;base64,rc-2');

  it('counts distinct cards referencing a source or specific hash while excluding self', () => {
    const items: ScheduleItem[] = [
      makeScheduleItem({
        id: 's1',
        sharedImages: [{ src: 'schedule', fromId: 's1', hash: h1 }], // self-ref ignored
      }),
      makeScheduleItem({
        id: 's2',
        sharedImages: [
          { src: 'schedule', fromId: 's1', hash: h1 },
          { src: 'schedule', fromId: 's1', hash: h2 },
        ],
      }),
      makeScheduleItem({
        id: 's3',
        sharedImages: [
          { src: 'schedule', fromId: 's1', hash: h1 },
          { src: 'booking', col: 'flights', fromId: 'f1', hash: h2 },
        ],
      }),
    ];

    expect(countReferencesToSource({ scheduleItems: items, src: 'schedule', fromId: 's1' })).toBe(2);
    expect(
      countReferencesToPhotoHash({ scheduleItems: items, src: 'schedule', fromId: 's1', hash: h1 })
    ).toBe(2);
    expect(
      countReferencesToPhotoHash({ scheduleItems: items, src: 'schedule', fromId: 's1', hash: h2 })
    ).toBe(1);
    expect(
      countReferencesToSource({
        scheduleItems: items,
        src: 'booking',
        col: 'flights',
        fromId: 'f1',
      })
    ).toBe(1);
    expect(
      countReferencesToSource({
        scheduleItems: items,
        src: 'booking',
        col: 'accommodations',
        fromId: 'f1',
      })
    ).toBe(0);
  });
});

describe('copy, duplicate, and edit preservation', () => {
  const h = fingerprintImage('data:image/jpeg;base64,keep-me');
  const sharedRef: SharedImageRef = { src: 'booking', col: 'flights', fromId: 'f99', hash: h };

  it('buildCopiedScheduleItem preserves sharedImages and supports sharePhotos option', () => {
    const own1 = 'data:image/jpeg;base64,own-copy-1';
    const own2 = 'data:image/jpeg;base64,own-copy-2';
    const item = makeScheduleItem({
      id: 'orig1',
      type: 'flight',
      images: [own1, own2],
      sharedImages: [sharedRef],
    });

    const copiedOwn = buildCopiedScheduleItem(item, '2026-05-05', false, false);
    expect(copiedOwn.images).toEqual([own1, own2]);
    expect(copiedOwn.sharedImages).toEqual([sharedRef]);
    expect(copiedOwn.date).toBe('2026-05-05');

    const copiedShared = buildCopiedScheduleItem(item, '2026-05-05', false, true);
    expect(copiedShared.images).toEqual([]);
    expect(copiedShared.sharedImages).toEqual([
      { src: 'schedule', fromId: 'orig1', hash: fingerprintImage(own1) },
      { src: 'schedule', fromId: 'orig1', hash: fingerprintImage(own2) },
      sharedRef,
    ]);

    const manyOwnItem = makeScheduleItem({
      id: 'origMany',
      type: 'spot',
      images: Array.from({ length: 10 }, (_, i) => `data:image/jpeg;base64,m-${i}`),
      sharedImages: [sharedRef],
    });
    const copiedCapped = buildCopiedScheduleItem(manyOwnItem, '2026-05-06', false, true);
    expect(copiedCapped.images).toEqual([]);
    expect(copiedCapped.sharedImages).toHaveLength(10);
  });

  it('buildDuplicateTripPayload preserves sharedImages and matching source IDs', () => {
    const item = makeScheduleItem({
      id: 's10',
      type: 'flight',
      images: [],
      sharedImages: [sharedRef],
    });
    const flight = makeFlight({ id: 'f99', images: ['data:image/jpeg;base64,keep-me'] });
    const { writes } = buildDuplicateTripPayload(
      { name: 'Japan', tripDays: [{ date: '2026-05-01' }] },
      'NEWCODE',
      'now',
      {
        scheduleItems: [{ docId: 's10', data: item }],
        pocketItems: [],
        journals: [],
        flights: [{ docId: 'f99', data: flight }],
        accommodations: [],
        carRentals: [],
      }
    );

    const dupSchedule = writes.find((w) => w.collectionName === 'scheduleItems' && w.docId === 's10');
    const dupFlight = writes.find((w) => w.collectionName === 'flights' && w.docId === 'f99');
    expect(dupSchedule?.data.sharedImages).toEqual([sharedRef]);
    expect(dupFlight?.docId).toBe('f99');
  });

  it('buildEditedItem preserves sharedImages when passed and clears it when omitted', () => {
    const existing = makeScheduleItem({
      id: 'e1',
      order: 2,
      sharedImages: [sharedRef],
    });

    const kept = buildEditedItem(
      {
        date: existing.date,
        time: existing.time,
        type: existing.type,
        title: existing.title,
        location: existing.location,
        images: [],
        sharedImages: [sharedRef],
      },
      existing
    );
    expect(kept.sharedImages).toEqual([sharedRef]);

    const cleared = buildEditedItem(
      {
        date: existing.date,
        time: existing.time,
        type: existing.type,
        title: existing.title,
        location: existing.location,
        images: [],
      },
      existing
    );
    expect(cleared.sharedImages).toBeUndefined();
    expect('sharedImages' in cleared).toBe(false);
  });
});
