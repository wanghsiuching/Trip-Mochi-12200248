import { describe, it, expect } from 'vitest';
import {
  insertPoint,
  MAX_ROUTE_POINTS,
  movePoint,
  removePoint,
  resolveRouteForSegment,
  routeLengthKm,
  sanitizeRoutePoints,
} from './routePath';
import { haversineDistanceKm } from './geo';
import type { ScheduleItem } from '../types';

const makeStation = (overrides: Partial<ScheduleItem>): ScheduleItem => ({
  id: 'st-1',
  date: '2026-10-14',
  time: '09:00',
  title: '測試站點',
  type: 'spot',
  location: '測試地點',
  ...overrides,
});

describe('sanitizeRoutePoints', () => {
  it('accepts empty array and valid coordinates rounded to 6 decimals', () => {
    expect(sanitizeRoutePoints([])).toEqual([]);
    expect(
      sanitizeRoutePoints([
        { lat: 25.033964123, lng: 121.564468789 },
        { lat: -33.86882, lng: 151.209296 },
      ])
    ).toEqual([
      { lat: 25.033964, lng: 121.564469 },
      { lat: -33.86882, lng: 151.209296 },
    ]);
  });

  it('rejects null, undefined, non-arrays, and arrays exceeding 80 points', () => {
    expect(sanitizeRoutePoints(null)).toBeNull();
    expect(sanitizeRoutePoints(undefined)).toBeNull();
    expect(sanitizeRoutePoints('not-array')).toBeNull();
    expect(sanitizeRoutePoints({ lat: 25, lng: 121 })).toBeNull();

    const eighty = Array.from({ length: MAX_ROUTE_POINTS }, (_, idx) => ({
      lat: 25 + idx * 0.001,
      lng: 121 + idx * 0.001,
    }));
    expect(sanitizeRoutePoints(eighty)).toHaveLength(80);

    const eightyOne = [...eighty, { lat: 25.5, lng: 121.5 }];
    expect(sanitizeRoutePoints(eightyOne)).toBeNull();
  });

  it('rejects NaN, Infinity, strings, (0,0), lat 91, and lng 181', () => {
    expect(sanitizeRoutePoints([{ lat: Number.NaN, lng: 121 }])).toBeNull();
    expect(sanitizeRoutePoints([{ lat: 25, lng: Number.POSITIVE_INFINITY }])).toBeNull();
    expect(sanitizeRoutePoints([{ lat: '25.03', lng: '121.56' }])).toBeNull();
    expect(sanitizeRoutePoints([{ lat: 0, lng: 0 }])).toBeNull();
    expect(sanitizeRoutePoints([{ lat: 91, lng: 10 }])).toBeNull();
    expect(sanitizeRoutePoints([{ lat: -91, lng: 10 }])).toBeNull();
    expect(sanitizeRoutePoints([{ lat: 10, lng: 181 }])).toBeNull();
    expect(sanitizeRoutePoints([{ lat: 10, lng: -181 }])).toBeNull();
    expect(
      sanitizeRoutePoints([
        { lat: 25.03, lng: 121.56 },
        { lat: 91, lng: 121.56 },
      ])
    ).toBeNull();
  });
});

describe('routeLengthKm', () => {
  it('equals direct haversine distance when pts is empty', () => {
    const from = { lat: 25.033964, lng: 121.564468 };
    const to = { lat: 25.04776, lng: 121.517058 };
    expect(routeLengthKm(from, [], to)).toBeCloseTo(haversineDistanceKm(from, to), 10);
  });

  it('is greater than or equal to straight line when waypoints detour', () => {
    const from = { lat: 25.033964, lng: 121.564468 };
    const to = { lat: 25.04776, lng: 121.517058 };
    const pts = [{ lat: 25.02, lng: 121.54 }];
    expect(routeLengthKm(from, pts, to)).toBeGreaterThanOrEqual(
      haversineDistanceKm(from, to)
    );
  });

  it('computes two 1-degree segments along the equator (~222.38 km within 0.5%)', () => {
    const from = { lat: 0, lng: 0 };
    const mid = { lat: 0, lng: 1 };
    const to = { lat: 0, lng: 2 };
    const totalKm = routeLengthKm(from, [mid], to);
    const expectedKm = 222.38;
    expect(Math.abs(totalKm - expectedKm) / expectedKm).toBeLessThan(0.005);
  });
});

describe('insertPoint / movePoint / removePoint', () => {
  const base = [
    { lat: 25.01, lng: 121.51 },
    { lat: 25.02, lng: 121.52 },
  ];

  it('inserts immutably and handles out-of-range indices safely', () => {
    const copyBefore = base.map((p) => ({ ...p }));
    const inserted = insertPoint(base, 1, { lat: 25.01512345, lng: 121.51598765 });
    expect(base).toEqual(copyBefore);
    expect(inserted).toEqual([
      { lat: 25.01, lng: 121.51 },
      { lat: 25.015123, lng: 121.515988 },
      { lat: 25.02, lng: 121.52 },
    ]);

    expect(insertPoint(base, -1, { lat: 25.0, lng: 121.5 })).toEqual(base);
    expect(insertPoint(base, base.length + 1, { lat: 25.0, lng: 121.5 })).toEqual(base);
  });

  it('moves immutably and handles out-of-range indices safely', () => {
    const copyBefore = base.map((p) => ({ ...p }));
    const moved = movePoint(base, 0, { lat: 25.09, lng: 121.59 });
    expect(base).toEqual(copyBefore);
    expect(moved).toEqual([
      { lat: 25.09, lng: 121.59 },
      { lat: 25.02, lng: 121.52 },
    ]);

    expect(movePoint(base, -1, { lat: 25.0, lng: 121.5 })).toEqual(base);
    expect(movePoint(base, base.length, { lat: 25.0, lng: 121.5 })).toEqual(base);
  });

  it('removes immutably and handles out-of-range indices safely', () => {
    const copyBefore = base.map((p) => ({ ...p }));
    const removed = removePoint(base, 0);
    expect(base).toEqual(copyBefore);
    expect(removed).toEqual([{ lat: 25.02, lng: 121.52 }]);

    expect(removePoint(base, -1)).toEqual(base);
    expect(removePoint(base, base.length)).toEqual(base);
  });
});

describe('resolveRouteForSegment', () => {
  it('returns sanitized pts when toId matches toItem.id and points are valid', () => {
    const fromItem = makeStation({
      id: 'st-1',
      routeToNext: {
        toId: 'st-2',
        pts: [{ lat: 25.0412348, lng: 121.5312348 }],
      },
    });
    const toItem = makeStation({ id: 'st-2' });

    expect(resolveRouteForSegment(fromItem, toItem)).toEqual([
      { lat: 25.041235, lng: 121.531235 },
    ]);
  });

  it('returns null when toId mismatches, pts are invalid, or field is absent', () => {
    const toItem = makeStation({ id: 'st-2' });
    const otherItem = makeStation({ id: 'st-3' });

    const withRoute = makeStation({
      id: 'st-1',
      routeToNext: {
        toId: 'st-2',
        pts: [{ lat: 25.04, lng: 121.53 }],
      },
    });
    expect(resolveRouteForSegment(withRoute, otherItem)).toBeNull();

    const invalidPts = makeStation({
      id: 'st-1',
      routeToNext: {
        toId: 'st-2',
        pts: [{ lat: 95, lng: 121.53 }],
      },
    });
    expect(resolveRouteForSegment(invalidPts, toItem)).toBeNull();

    const emptyPts = makeStation({
      id: 'st-1',
      routeToNext: {
        toId: 'st-2',
        pts: [],
      },
    });
    expect(resolveRouteForSegment(emptyPts, toItem)).toBeNull();

    const noField = makeStation({ id: 'st-1' });
    expect(resolveRouteForSegment(noField, toItem)).toBeNull();
  });
});
