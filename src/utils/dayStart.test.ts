import { describe, expect, it } from 'vitest';
import type { ScheduleItem, TripDay } from '../../types';
import {
  applyDayMapStartUpdates,
  planAddTripDay,
  planSwapTripDays,
  planUpdateTripDayDetails,
} from '../../hooks/useTripData';
import { buildDuplicateTripPayload } from './duplicateTripHelpers';
import {
  buildUpdatedDayMapStartRoute,
  findBetweenForStart,
  getLocatedStayOptions,
  getTransportSegmentTarget,
  makeMapStartFromId,
  pickCoveringStay,
  resolveDayStart,
  resolveStartRoute,
} from './dayStart';
import { extractDayStations } from '../../utils/geo';

function makeStay(overrides: Partial<ScheduleItem> = {}): ScheduleItem {
  return {
    id: 'stay-1',
    date: '2026-10-01',
    time: '15:00',
    title: '新宿飯店',
    type: 'stay',
    location: '新宿',
    gps: { lat: '35.689500', lng: '139.691700' },
    checkIn: '15:00',
    checkOut: '11:00',
    stayDetails: {
      checkInDate: '2026-10-01',
      checkOutDate: '2026-10-03',
    },
    ...overrides,
  };
}

function makeSpot(id: string, date: string, time: string, lat?: string, lng?: string): ScheduleItem {
  return {
    id,
    date,
    time,
    title: `景點 ${id}`,
    type: 'spot',
    location: '東京',
    gps: lat && lng ? { lat, lng } : undefined,
  };
}

function makeTransit(id: string, date: string, time: string, type: 'transport' | 'flight' = 'transport'): ScheduleItem {
  return {
    id,
    date,
    time,
    title: `交通 ${id}`,
    type,
    location: '東京',
  };
}

describe('pickCoveringStay', () => {
  it('excludes check-in day, includes staying mornings and check-out day, excludes day after check-out', () => {
    const stay = makeStay();
    expect(pickCoveringStay('2026-10-01', [stay])).toBeNull();
    expect(pickCoveringStay('2026-10-02', [stay])?.id).toBe('stay-1');
    expect(pickCoveringStay('2026-10-03', [stay])?.id).toBe('stay-1');
    expect(pickCoveringStay('2026-10-04', [stay])).toBeNull();
  });

  it('picks the latest checkInDate when stays overlap', () => {
    const earlier = makeStay({
      id: 'stay-early',
      stayDetails: { checkInDate: '2026-10-01', checkOutDate: '2026-10-05' },
    });
    const later = makeStay({
      id: 'stay-late',
      stayDetails: { checkInDate: '2026-10-02', checkOutDate: '2026-10-04' },
    });
    expect(pickCoveringStay('2026-10-02', [earlier, later])?.id).toBe('stay-early');
    expect(pickCoveringStay('2026-10-03', [earlier, later])?.id).toBe('stay-late');
    expect(pickCoveringStay('2026-10-05', [earlier, later])?.id).toBe('stay-early');
  });

  it('ignores stays missing coords, missing dates, or non-stay items', () => {
    const noCoords = makeStay({ id: 'no-gps', gps: undefined });
    const noDates = makeStay({ id: 'no-dates', stayDetails: undefined });
    const spot = makeSpot('spot-1', '2026-10-01', '10:00', '35.689500', '139.691700');
    expect(pickCoveringStay('2026-10-02', [noCoords, noDates, spot])).toBeNull();
  });

  it('handles cross-month and cross-year boundaries cleanly', () => {
    const newYearStay = makeStay({
      id: 'stay-ny',
      stayDetails: { checkInDate: '2026-12-30', checkOutDate: '2027-01-02' },
    });
    expect(pickCoveringStay('2026-12-30', [newYearStay])).toBeNull();
    expect(pickCoveringStay('2026-12-31', [newYearStay])?.id).toBe('stay-ny');
    expect(pickCoveringStay('2027-01-01', [newYearStay])?.id).toBe('stay-ny');
    expect(pickCoveringStay('2027-01-02', [newYearStay])?.id).toBe('stay-ny');
    expect(pickCoveringStay('2027-01-03', [newYearStay])).toBeNull();
  });

  it('pins the suggested stay first in getLocatedStayOptions', () => {
    const s1 = makeStay({
      id: 'stay-a',
      title: 'A 飯店',
      stayDetails: { checkInDate: '2026-10-01', checkOutDate: '2026-10-02' },
    });
    const s2 = makeStay({
      id: 'stay-b',
      title: 'B 飯店',
      stayDetails: { checkInDate: '2026-10-02', checkOutDate: '2026-10-04' },
    });
    const opts = getLocatedStayOptions([s1, s2], '2026-10-03');
    expect(opts.map((o) => o.item.id)).toEqual(['stay-b', 'stay-a']);
    expect(opts[0].isSuggested).toBe(true);
    expect(opts[1].isSuggested).toBe(false);
  });
});

describe('resolveDayStart', () => {
  const stay = makeStay();

  it('auto-resolves covering stay when mapStart is undefined', () => {
    const day: TripDay = { date: '2026-10-02', location: '東京' };
    const resolved = resolveDayStart(day, '2026-10-02', [stay]);
    expect(resolved?.source).toBe('auto-stay');
    expect(resolved?.stayItemId).toBe('stay-1');
    expect(resolved?.name).toBe('新宿飯店');
  });

  it('returns null when mode is none even if covering stay exists', () => {
    const day: TripDay = {
      date: '2026-10-02',
      location: '東京',
      mapStart: { mode: 'none' },
    };
    expect(resolveDayStart(day, '2026-10-02', [stay])).toBeNull();
  });

  it('resolves explicit stay and returns null if stay deleted or unlocated', () => {
    const day: TripDay = {
      date: '2026-10-05',
      location: '東京',
      mapStart: { mode: 'stay', stayItemId: 'stay-1' },
    };
    expect(resolveDayStart(day, '2026-10-05', [stay])?.source).toBe('stay');
    expect(resolveDayStart(day, '2026-10-05', [])).toBeNull();
    expect(resolveDayStart(day, '2026-10-05', [makeStay({ gps: undefined })])).toBeNull();
  });

  it('resolves custom start with blank name defaulting to 自訂起點 and rejects invalid coords', () => {
    const validDay: TripDay = {
      date: '2026-10-02',
      location: '東京',
      mapStart: {
        mode: 'custom',
        name: '   ',
        gps: { lat: '35.681236', lng: '139.767125' },
      },
    };
    const resolved = resolveDayStart(validDay, '2026-10-02', []);
    expect(resolved?.source).toBe('custom');
    expect(resolved?.name).toBe('自訂起點');
    expect(resolved?.coords.latStr).toBe('35.681236');

    const invalidDay: TripDay = {
      date: '2026-10-02',
      location: '東京',
      mapStart: {
        mode: 'custom',
        name: '壞掉點',
        gps: { lat: '999', lng: '139.767125' },
      },
    };
    expect(resolveDayStart(invalidDay, '2026-10-02', [])).toBeNull();
  });
});

describe('resolveStartRoute & findBetweenForStart & buildUpdatedDayMapStartRoute', () => {
  it('accepts routeToFirst only when toId matches and points sanitize within 80 limit', () => {
    const ok = resolveStartRoute(
      { routeToFirst: { toId: 'spot-1', pts: [{ lat: 35.68, lng: 139.7 }] } },
      'spot-1'
    );
    expect(ok).toHaveLength(1);

    // Mismatched first station
    expect(
      resolveStartRoute(
        { routeToFirst: { toId: 'spot-1', pts: [{ lat: 35.68, lng: 139.7 }] } },
        'spot-2'
      )
    ).toBeNull();

    // > 80 points rejected
    const tooMany = Array.from({ length: 81 }, (_, i) => ({
      lat: 35.68 + i * 0.0001,
      lng: 139.7 + i * 0.0001,
    }));
    expect(
      resolveStartRoute({ routeToFirst: { toId: 'spot-1', pts: tooMany } }, 'spot-1')
    ).toBeNull();
  });

  it('finds items ordered before the first located station', () => {
    const tr = makeTransit('tr-1', '2026-10-02', '08:00');
    const unloc = makeSpot('s0', '2026-10-02', '08:30');
    const first = makeSpot('s1', '2026-10-02', '09:00', '35.6812', '139.7671');
    const second = makeSpot('s2', '2026-10-02', '11:00', '35.7100', '139.8107');
    const all = [tr, unloc, first, second];
    expect(findBetweenForStart(all, 's1').map((i) => i.id)).toEqual(['tr-1', 's0']);
    expect(findBetweenForStart(all, 'tr-1')).toEqual([]);
    expect(findBetweenForStart(all, 'missing')).toEqual([]);
  });

  it('promotes auto-stay to explicit stay when saving route and only strips routeToFirst on clear', () => {
    const stay = makeStay();
    const resolved = resolveDayStart({ date: '2026-10-02', location: '東京' }, '2026-10-02', [stay])!;
    const saved = buildUpdatedDayMapStartRoute(undefined, resolved, {
      toId: 's1',
      pts: [{ lat: 35.685, lng: 139.72 }],
    });
    expect(saved).toEqual({
      mode: 'stay',
      stayItemId: 'stay-1',
      routeToFirst: { toId: 's1', pts: [{ lat: 35.685, lng: 139.72 }] },
    });

    const cleared = buildUpdatedDayMapStartRoute(saved!, resolved, null);
    expect(cleared).toEqual({ mode: 'stay', stayItemId: 'stay-1' });
    expect(cleared?.routeToFirst).toBeUndefined();
    expect(buildUpdatedDayMapStartRoute(undefined, resolved, null)).toBeNull();
  });
});

describe('getTransportSegmentTarget', () => {
  it('maps transit items before first station, between stations, multi-transit sharing, and disabled reasons', () => {
    const trBefore = makeTransit('tr-before', '2026-10-02', '08:00');
    const trBefore2 = makeTransit('tr-before-2', '2026-10-02', '08:15', 'flight');
    const s1 = makeSpot('s1', '2026-10-02', '09:00', '35.6812', '139.7671');
    const trMid1 = makeTransit('tr-mid-1', '2026-10-02', '10:00');
    const trMid2 = makeTransit('tr-mid-2', '2026-10-02', '10:20');
    const s2 = makeSpot('s2', '2026-10-02', '11:00', '35.7100', '139.8107');
    const trAfter = makeTransit('tr-after', '2026-10-02', '15:00');

    const summary = extractDayStations([trBefore, trBefore2, s1, trMid1, trMid2, s2, trAfter]);
    const segs = [
      {
        from: summary.locatedStations[0],
        to: summary.locatedStations[1],
        hasCustomRoute: true,
      },
    ];
    const startRef = {
      fromId: makeMapStartFromId('2026-10-02'),
      toStationId: 's1',
      toDayNumber: 1,
      hasCustomRoute: false,
    };

    // Before first WITH start point
    const rBeforeWithStart = getTransportSegmentTarget(
      trBefore,
      summary.allDaySorted,
      summary.locatedStations,
      segs,
      startRef
    );
    expect(rBeforeWithStart).toEqual({
      ok: true,
      kind: 'start',
      segmentIndex: -1,
      fromId: makeMapStartFromId('2026-10-02'),
      toId: 's1',
      label: '出發點 → 第 1 站',
      sharedTransitCount: 2,
      hasCustomRoute: false,
    });

    // Before first WITHOUT start point
    const rBeforeNoStart = getTransportSegmentTarget(
      trBefore,
      summary.allDaySorted,
      summary.locatedStations,
      segs,
      null
    );
    expect(rBeforeNoStart.ok).toBe(false);

    // Between station 1 and 2 (shared across 2 transit items)
    const rMid = getTransportSegmentTarget(
      trMid1,
      summary.allDaySorted,
      summary.locatedStations,
      segs,
      startRef
    );
    expect(rMid).toEqual({
      ok: true,
      kind: 'station',
      segmentIndex: 0,
      fromId: 's1',
      toId: 's2',
      label: '第 1 站 → 第 2 站',
      sharedTransitCount: 2,
      hasCustomRoute: true,
    });

    // After last station
    const rAfter = getTransportSegmentTarget(
      trAfter,
      summary.allDaySorted,
      summary.locatedStations,
      segs,
      startRef
    );
    expect(rAfter.ok).toBe(false);

    // No located stations at all
    const rEmpty = getTransportSegmentTarget(
      trAfter,
      [trAfter],
      [],
      [],
      null
    );
    expect(rEmpty.ok).toBe(false);
  });
});

describe('TripDay.mapStart preservation across day operations & duplication', () => {
  const days: TripDay[] = [
    {
      date: '2026-10-01',
      location: '東京',
      mapStart: {
        mode: 'custom',
        name: '羽田機場',
        gps: { lat: '35.549393', lng: '139.779839' },
        routeToFirst: { toId: 's1', pts: [{ lat: 35.6, lng: 139.75 }] },
      },
    },
    {
      date: '2026-10-02',
      location: '新宿',
      mapStart: { mode: 'none' },
    },
  ];
  const items: ScheduleItem[] = [
    makeSpot('s1', '2026-10-01', '10:00', '35.6812', '139.7671'),
    makeSpot('s2', '2026-10-02', '10:00', '35.6895', '139.6917'),
  ];

  it('preserves mapStart on add day, date change, and strips routeToFirst on applyToDates', () => {
    const added = planAddTripDay({ tripDays: days });
    expect(added.ok).toBe(true);
    if (added.ok) {
      expect(added.newDays[0].mapStart).toEqual(days[0].mapStart);
      expect(added.newDays[2].mapStart).toBeUndefined();
    }

    const updatedDate = planUpdateTripDayDetails({
      selectedDate: '2026-10-01',
      newDate: '2026-10-03',
      newLoc: '東京',
      newFruit: '🍎',
      tripDays: days,
      scheduleItems: items,
    });
    expect(updatedDate.ok).toBe(true);
    if (updatedDate.ok) {
      const moved = updatedDate.newDays.find((d) => d.date === '2026-10-03');
      expect(moved?.mapStart).toEqual(days[0].mapStart);
    }

    const applied = applyDayMapStartUpdates(days, '2026-10-01', days[0].mapStart!, ['2026-10-02']);
    expect(applied[0].mapStart?.routeToFirst).toBeDefined();
    expect(applied[1].mapStart).toEqual({
      mode: 'custom',
      name: '羽田機場',
      gps: { lat: '35.549393', lng: '139.779839' },
    });
  });

  it('swaps mapStart along with schedule items in planSwapTripDays', () => {
    const swapped = planSwapTripDays({
      idx1: 0,
      idx2: 1,
      tripDays: days,
      scheduleItems: items,
    });
    expect(swapped.ok).toBe(true);
    if (swapped.ok) {
      expect(swapped.newTripDays[0].date).toBe('2026-10-01');
      expect(swapped.newTripDays[0].mapStart).toEqual({ mode: 'none' });
      expect(swapped.newTripDays[1].date).toBe('2026-10-02');
      expect(swapped.newTripDays[1].mapStart).toEqual(days[0].mapStart);
      // s1 moved to 2026-10-02 along with its matching routeToFirst.toId === 's1'
      expect(swapped.updatedScheduleItems.find((i) => i.id === 's1')?.date).toBe('2026-10-02');
    }
  });

  it('preserves mapStart and item IDs when duplicating a trip', () => {
    const { rootDoc, writes } = buildDuplicateTripPayload(
      { name: '東京', tripDays: days },
      'COPY01',
      'now',
      {
        scheduleItems: [{ docId: 's1', data: items[0] }],
        pocketItems: [],
        journals: [],
        flights: [],
        accommodations: [],
        carRentals: [],
      }
    );
    expect(rootDoc.tripDays[0].mapStart).toEqual(days[0].mapStart);
    expect(writes.find((w) => w.collectionName === 'scheduleItems')?.docId).toBe('s1');
  });
});
