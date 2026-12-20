import { describe, expect, it } from 'vitest';
import type { ScheduleItem } from '../../types';
import {
  buildCoordSuggestions,
  isAbnormalSuggestionDistance,
  normalizeEndpointName,
} from './coordSuggestions';
import type { ResolvedDayStart } from './dayStart';

const DATE = '2026-10-16';

function makeItem(overrides: Partial<ScheduleItem> = {}): ScheduleItem {
  return {
    id: 'item-1',
    date: DATE,
    time: '09:00',
    title: '測試項目',
    type: 'spot',
    location: 'Kandersteg',
    ...overrides,
  };
}

function makeTransit(
  id: string,
  title: string,
  fromStation: string,
  toStation: string,
  gps?: { lat: string; lng: string },
  gpsEnd?: { lat: string; lng: string },
  date = DATE
): ScheduleItem {
  return {
    id,
    date,
    time: '10:00',
    title,
    type: 'transport',
    location: '',
    ...(gps ? { gps } : {}),
    ...(gpsEnd ? { gpsEnd } : {}),
    transitDetails: {
      legs: [
        {
          id: `${id}-leg-1`,
          transportType: 'cable_car',
          fromStation,
          toStation,
          departureTime: '10:00',
          arrivalTime: '10:15',
        },
      ],
      fare: { currency: 'CHF' },
    },
  };
}

describe('normalizeEndpointName', () => {
  it('trims, collapses spaces, converts fullwidth parens, and lowercases', () => {
    expect(normalizeEndpointName('  Oeschinen  （Bergstation） ')).toBe(
      'oeschinen (bergstation)'
    );
  });
});

describe('buildCoordSuggestions', () => {
  it('recommends previous transport end B when editing start A', () => {
    const go = makeTransit(
      't-go',
      '去程纜車',
      'Kandersteg',
      'Oeschinen Bergstation',
      { lat: '46.498000', lng: '7.674000' },
      { lat: '46.498900', lng: '7.710500' }
    );
    const back = makeTransit(
      't-back',
      '回程纜車',
      'Oeschinen Bergstation',
      'Kandersteg'
    );

    const res = buildCoordSuggestions({
      item: back,
      field: 'gps',
      allDaySorted: [go, back],
      dayChain: null,
      start: null,
      otherDaysItems: [],
    });

    expect(res.recommended).toHaveLength(1);
    expect(res.recommended[0].label).toContain('同上一張交通卡的終點 B（Oeschinen Bergstation）');
    expect(res.recommended[0].lat).toBe('46.498900');
    expect(res.recommended[0].lng).toBe('7.710500');
  });

  it('recommends next node start A when editing end B', () => {
    const first = makeTransit(
      't-1',
      '第一段',
      'A',
      'B',
      { lat: '46.498000', lng: '7.674000' }
    );
    const second = makeTransit(
      't-2',
      '第二段',
      'B',
      'C',
      { lat: '46.500000', lng: '7.720000' },
      { lat: '46.510000', lng: '7.730000' }
    );

    const res = buildCoordSuggestions({
      item: first,
      field: 'gpsEnd',
      allDaySorted: [first, second],
      dayChain: null,
      start: null,
      otherDaysItems: [],
    });

    expect(res.recommended).toHaveLength(1);
    expect(res.recommended[0].label).toContain('同下一張交通卡的起點 A（B）');
    expect(res.recommended[0].lat).toBe('46.500000');
    expect(res.recommended[0].lng).toBe('7.720000');
  });

  it('detects reverseTrip only when uniquely matched with both A and B coordinates', () => {
    const go = makeTransit(
      't-go',
      '去程纜車',
      'Kandersteg',
      'Oeschinen（Berg）',
      { lat: '46.498000', lng: '7.674000' },
      { lat: '46.498900', lng: '7.710500' }
    );
    const back = makeTransit(
      't-back',
      '回程纜車',
      '  oeschinen (berg)  ',
      'Kandersteg'
    );

    // Unique match -> returns reverseTrip
    const unique = buildCoordSuggestions({
      item: back,
      field: 'gps',
      allDaySorted: [go, back],
      dayChain: null,
      start: null,
      otherDaysItems: [],
    });
    expect(unique.reverseTrip).not.toBeNull();
    expect(unique.reverseTrip?.targetStartCoords).toEqual({
      lat: '46.498900',
      lng: '7.710500',
    });
    expect(unique.reverseTrip?.targetEndCoords).toEqual({
      lat: '46.498000',
      lng: '7.674000',
    });
    expect(unique.reverseTrip?.previewText).toContain('A ← Oeschinen（Berg）');
    expect(unique.reverseTrip?.previewText).toContain('B ← Kandersteg');

    // Duplicate match -> null
    const go2 = makeTransit(
      't-go-2',
      '第二張去程',
      'Kandersteg',
      'Oeschinen (Berg)',
      { lat: '46.498000', lng: '7.674000' },
      { lat: '46.498900', lng: '7.710500' }
    );
    const multi = buildCoordSuggestions({
      item: back,
      field: 'gps',
      allDaySorted: [go, go2, back],
      dayChain: null,
      start: null,
      otherDaysItems: [],
    });
    expect(multi.reverseTrip).toBeNull();

    // Name mismatch -> null
    const unmatched = makeTransit('t-other', '其他', 'Zermatt', 'Gornergrat');
    const none = buildCoordSuggestions({
      item: unmatched,
      field: 'gps',
      allDaySorted: [go, unmatched],
      dayChain: null,
      start: null,
      otherDaysItems: [],
    });
    expect(none.reverseTrip).toBeNull();
  });

  it('merges identical coordinates with slash-separated labels and excludes self field', () => {
    const start: ResolvedDayStart = {
      source: 'stay',
      name: '住宿飯店',
      coords: { lat: 46.498, lng: 7.674, latStr: '46.498000', lngStr: '7.674000' },
    };
    const spot = makeItem({
      id: 'spot-1',
      title: '厄希嫩湖溜滑梯',
      gps: { lat: '46.498900', lng: '7.710500' },
    });
    const transit = makeTransit(
      't-1',
      '交通卡',
      '起點站',
      '終點站',
      { lat: '46.498900', lng: '7.710500' },
      { lat: '46.510000', lng: '7.720000' }
    );
    const editing = makeItem({
      id: 'spot-2',
      title: '編輯中站點',
      gps: { lat: '46.510000', lng: '7.720000' }, // matches transit B -> should be filtered out!
    });

    const res = buildCoordSuggestions({
      item: editing,
      field: 'gps',
      allDaySorted: [spot, transit, editing],
      dayChain: null,
      start,
      otherDaysItems: [],
    });

    // Self & identical-to-current (46.510000, 7.720000) must not appear anywhere
    const allOpts = [...res.recommended, ...res.dayNodes, ...res.otherDays];
    expect(allOpts.some((o) => o.lat === '46.510000' && o.lng === '7.720000')).toBe(false);
    expect(allOpts.some((o) => o.sourceKey === 'spot-2:gps')).toBe(false);

    // Identical coords from spot-1 and transit A merge into one entry with ／
    const mergedOpt = allOpts.find((o) => o.lat === '46.498900' && o.lng === '7.710500');
    expect(mergedOpt).toBeDefined();
    expect(mergedOpt?.label).toContain('厄希嫩湖溜滑梯');
    expect(mergedOpt?.label).toContain('交通卡 A');
    expect(mergedOpt?.label).toContain('／');
  });

  it('sorts otherDays by date proximity and caps at 50 entries', () => {
    const editing = makeItem({ id: 'e', date: '2026-10-16' });
    const others: ScheduleItem[] = [];
    for (let i = 0; i < 60; i++) {
      const day = String((i % 28) + 1).padStart(2, '0');
      const month = i < 30 ? '10' : '11';
      others.push(
        makeItem({
          id: `o-${i}`,
          date: `2026-${month}-${day}`,
          title: `別天站 ${i}`,
          gps: { lat: `${(45 + i * 0.01).toFixed(6)}`, lng: '7.500000' },
        })
      );
    }

    const res = buildCoordSuggestions({
      item: editing,
      field: 'gps',
      allDaySorted: [editing],
      dayChain: null,
      start: null,
      otherDaysItems: others,
    });

    expect(res.otherDays).toHaveLength(50);
    expect(res.otherDays[0].date).toBe('2026-10-15');
  });

  it('flags abnormal distance strictly above 300km', () => {
    expect(isAbnormalSuggestionDistance(299.9)).toBe(false);
    expect(isAbnormalSuggestionDistance(300)).toBe(false);
    expect(isAbnormalSuggestionDistance(300.1)).toBe(true);
    expect(isAbnormalSuggestionDistance(undefined)).toBe(false);
  });
});
