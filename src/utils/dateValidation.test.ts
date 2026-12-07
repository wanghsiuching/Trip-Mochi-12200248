import { describe, it, expect } from 'vitest';
import type { PocketItem, ScheduleItem, TripDay, TripLimits } from '../../types';
import {
  addDaysToIsoDate,
  DUPLICATE_DATE_MESSAGE,
  INVALID_DATE_MESSAGE,
  isDuplicateTripDate,
  isValidIsoDate,
} from './dateValidation';
import {
  planAddTripDay,
  planSwapTripDays,
  planUpdateTripDayDetails,
} from '../../hooks/useTripData';
import { TRIP_READONLY_NOTICE } from './tripLimits';

describe('dateValidation helpers', () => {
  it('validates real YYYY-MM-DD dates and rejects empty/malformed/non-existent dates', () => {
    expect(isValidIsoDate('2026-05-15')).toBe(true);
    expect(isValidIsoDate('2024-02-29')).toBe(true); // leap year
    expect(isValidIsoDate('2026-12-31')).toBe(true);

    expect(isValidIsoDate('')).toBe(false);
    expect(isValidIsoDate('   ')).toBe(false);
    expect(isValidIsoDate('2027-02-30')).toBe(false);
    expect(isValidIsoDate('2025-02-29')).toBe(false); // non-leap year
    expect(isValidIsoDate('2026-04-31')).toBe(false);
    expect(isValidIsoDate('2026-13-01')).toBe(false);
    expect(isValidIsoDate('2026/05/15')).toBe(false);
    expect(isValidIsoDate(null)).toBe(false);
    expect(isValidIsoDate(undefined)).toBe(false);
  });

  it('adds days cleanly across month and year boundaries in UTC', () => {
    expect(addDaysToIsoDate('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysToIsoDate('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDaysToIsoDate('2025-02-28', 1)).toBe('2025-03-01');
    expect(addDaysToIsoDate('2027-02-30', 1)).toBeNull();
  });

  it('detects duplicate dates while ignoring the current day being edited', () => {
    const days: TripDay[] = [
      { date: '2026-05-01', location: '東京' },
      { date: '2026-05-02', location: '鎌倉' },
    ];
    expect(isDuplicateTripDate('2026-05-01', '2026-05-01', days)).toBe(false);
    expect(isDuplicateTripDate('2026-05-02', '2026-05-01', days)).toBe(true);
    expect(isDuplicateTripDate('2026-05-03', '2026-05-01', days)).toBe(false);
  });
});

describe('trip day planning pure helpers (Tasks 2, 3, 4)', () => {
  const baseDays: TripDay[] = [
    { date: '2026-05-01', location: '東京', fruit: '🍓' },
    { date: '2026-05-02', location: '箱根', fruit: '🍊' },
    { date: '2026-05-03', location: '橫濱', fruit: '🍋' },
  ];

  // Intentionally place a later time (15:00) at order 0 before an earlier time (09:00) at order 1
  // to verify manual card ordering is preserved (never auto-sorted by time).
  const baseSchedule: ScheduleItem[] = [
    {
      id: 'd1-c1',
      date: '2026-05-01',
      time: '15:00',
      title: '淺草寺午後',
      location: '淺草',
      type: 'spot',
      order: 0,
    },
    {
      id: 'd1-c2',
      date: '2026-05-01',
      time: '09:00',
      title: '築地早餐',
      location: '築地',
      type: 'food',
      order: 1,
    },
    {
      id: 'd2-c1',
      date: '2026-05-02',
      time: '10:30',
      title: '箱根纜車',
      location: '早雲山',
      type: 'spot',
      order: 0,
    },
    {
      id: 'd3-c1',
      date: '2026-05-03',
      time: '11:00',
      title: '紅磚倉庫',
      location: '橫濱',
      type: 'spot',
      order: 0,
    },
  ];

  const basePockets: PocketItem[] = [
    { id: 'p1', category: 'food', title: '箱根蕎麥麵', createdAt: 1, assignedDate: '2026-05-02' },
    { id: 'p2', category: 'spot', title: '明治神宮', createdAt: 2, assignedDate: '2026-05-01' },
    { id: 'p3', category: 'shopping', title: '伴手禮', createdAt: 3, assignedDate: '2026-05-03' },
  ];

  it('Task 2: rejects invalid or duplicate dates in planUpdateTripDayDetails with UI errors', () => {
    const invalidEmpty = planUpdateTripDayDetails({
      selectedDate: '2026-05-01',
      newDate: '',
      newLoc: '東京',
      newFruit: '🍓',
      tripDays: baseDays,
      scheduleItems: baseSchedule,
    });
    expect(invalidEmpty).toEqual({ ok: false, reason: INVALID_DATE_MESSAGE });

    const invalidCalendar = planUpdateTripDayDetails({
      selectedDate: '2026-05-01',
      newDate: '2027-02-30',
      newLoc: '東京',
      newFruit: '🍓',
      tripDays: baseDays,
      scheduleItems: baseSchedule,
    });
    expect(invalidCalendar).toEqual({ ok: false, reason: INVALID_DATE_MESSAGE });

    const duplicate = planUpdateTripDayDetails({
      selectedDate: '2026-05-01',
      newDate: '2026-05-02',
      newLoc: '東京',
      newFruit: '🍓',
      tripDays: baseDays,
      scheduleItems: baseSchedule,
    });
    expect(duplicate).toEqual({ ok: false, reason: DUPLICATE_DATE_MESSAGE });
  });

  it('Task 2 & 3: planUpdateTripDayDetails updates day date and syncs card & pocket dates', () => {
    const res = planUpdateTripDayDetails({
      selectedDate: '2026-05-01',
      newDate: '2026-05-10',
      newLoc: '上野',
      newFruit: '🍑',
      tripDays: baseDays,
      scheduleItems: baseSchedule,
      pocketItems: basePockets,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.newDays.map(d => d.date)).toEqual(['2026-05-02', '2026-05-03', '2026-05-10']);
    expect(res.newSchedule.find(i => i.id === 'd1-c1')?.date).toBe('2026-05-10');
    expect(res.newSchedule.find(i => i.id === 'd1-c2')?.date).toBe('2026-05-10');
    expect(res.newSchedule.find(i => i.id === 'd2-c1')?.date).toBe('2026-05-02');
    expect(res.newPocketItems.find(p => p.id === 'p2')?.assignedDate).toBe('2026-05-10');
    expect(res.newPocketItems.find(p => p.id === 'p1')?.assignedDate).toBe('2026-05-02');
  });

  it('Task 3: planSwapTripDays swaps day contents and keeps every card date equal to its assigned day while preserving manual order', () => {
    // Before swap: Day 0 (2026-05-01, 東京) owns d1-c1, d1-c2; Day 1 (2026-05-02, 箱根) owns d2-c1
    const day0Before = baseDays[0].date;
    const day1Before = baseDays[1].date;
    expect(baseSchedule.filter(c => c.date === day0Before).map(c => c.id)).toEqual(['d1-c1', 'd1-c2']);
    expect(baseSchedule.filter(c => c.date === day1Before).map(c => c.id)).toEqual(['d2-c1']);

    const res = planSwapTripDays({
      idx1: 0,
      idx2: 1,
      tripDays: baseDays,
      scheduleItems: baseSchedule,
      pocketItems: basePockets,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    // Day positions keep their calendar dates while locations/fruits swap
    expect(res.newTripDays[0]).toMatchObject({ date: '2026-05-01', location: '箱根', fruit: '🍊' });
    expect(res.newTripDays[1]).toMatchObject({ date: '2026-05-02', location: '東京', fruit: '🍓' });

    // After swap: every card moved with its day has its date strictly equal to its new day's date
    const afterDay0Cards = res.updatedScheduleItems.filter(c => c.date === res.newTripDays[0].date);
    const afterDay1Cards = res.updatedScheduleItems.filter(c => c.date === res.newTripDays[1].date);
    const afterDay2Cards = res.updatedScheduleItems.filter(c => c.date === res.newTripDays[2].date);

    expect(afterDay0Cards.map(c => ({ id: c.id, date: c.date, order: c.order }))).toEqual([
      { id: 'd2-c1', date: '2026-05-01', order: 0 },
    ]);
    // Manual order preserved (15:00 order:0 before 09:00 order:1)
    expect(afterDay1Cards.map(c => ({ id: c.id, date: c.date, order: c.order }))).toEqual([
      { id: 'd1-c1', date: '2026-05-02', order: 0 },
      { id: 'd1-c2', date: '2026-05-02', order: 1 },
    ]);
    // Uninvolved day stays intact
    expect(afterDay2Cards.map(c => ({ id: c.id, date: c.date }))).toEqual([
      { id: 'd3-c1', date: '2026-05-03' },
    ]);

    // Pocket items assignedDate swapped consistently
    expect(res.updatedPocketItems.find(p => p.id === 'p1')?.assignedDate).toBe('2026-05-01');
    expect(res.updatedPocketItems.find(p => p.id === 'p2')?.assignedDate).toBe('2026-05-02');
    expect(res.updatedPocketItems.find(p => p.id === 'p3')?.assignedDate).toBe('2026-05-03');
  });

  it('Task 4: blocks add/update/swap when trip is locked or expired', () => {
    const lockedLimits: TripLimits = { maxDays: 14, maxMembers: 10, expiresAt: null, locked: true };
    const expiredLimits: TripLimits = {
      maxDays: 14,
      maxMembers: 10,
      locked: false,
      expiresAt: new Date(Date.now() - 86_400_000),
    };

    expect(planAddTripDay({ tripDays: baseDays, tripLimits: lockedLimits })).toEqual({
      ok: false,
      reason: TRIP_READONLY_NOTICE,
    });
    expect(
      planUpdateTripDayDetails({
        selectedDate: '2026-05-01',
        newDate: '2026-05-10',
        newLoc: '上野',
        newFruit: '🍎',
        tripDays: baseDays,
        scheduleItems: baseSchedule,
        tripLimits: expiredLimits,
      })
    ).toEqual({ ok: false, reason: TRIP_READONLY_NOTICE });
    expect(
      planSwapTripDays({
        idx1: 0,
        idx2: 1,
        tripDays: baseDays,
        scheduleItems: baseSchedule,
        tripLimits: lockedLimits,
      })
    ).toEqual({ ok: false, reason: TRIP_READONLY_NOTICE });
  });
});
