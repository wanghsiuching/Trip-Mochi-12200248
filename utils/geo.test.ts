import { describe, it, expect } from 'vitest';
import {
  buildGoogleMapsDirectionsUrl,
  buildGoogleMapsPlaceUrl,
  buildRouteNavigationSegments,
  estimateSegmentTravel,
  extractDayStations,
  extractShortMapsUrl,
  findBetweenScheduleItems,
  getValidItemEndCoords,
  haversineDistanceKm,
  parseGpsInput,
  sanitizeGoogleMapUrl,
  SHORT_URL_ERROR_MESSAGE,
  SWAPPED_COORDS_PROMPT,
} from './geo';
import type { ScheduleItem } from '../types';

const makeItem = (overrides: Partial<ScheduleItem>): ScheduleItem => ({
  id: 'id-1',
  date: '2026-10-14',
  time: '09:00',
  title: '測試項目',
  type: 'spot',
  location: '測試地點',
  ...overrides,
});

describe('haversineDistanceKm', () => {
  it('computes ~111.19 km from (0, 0) to (0, 1)', () => {
    const dist = haversineDistanceKm({ lat: 0, lng: 0 }, { lat: 0, lng: 1 });
    expect(Math.abs(dist - 111.19)).toBeLessThan(0.1);
  });

  it('returns 0 for identical coordinates', () => {
    expect(haversineDistanceKm({ lat: 47.051674, lng: 8.307418 }, { lat: 47.051674, lng: 8.307418 })).toBe(0);
  });
});

describe('parseGpsInput', () => {
  it('prioritizes !3d!4d over @lat,lng in Google Maps long URLs and rounds to 6 decimals', () => {
    const url =
      'https://www.google.com/maps/place/Lucerne/@47.0500,8.3000,15z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d47.0516744!4d8.3074182';
    const res = parseGpsInput(url);
    expect(res).toEqual({ ok: true, lat: '47.051674', lng: '8.307418' });
  });

  it('parses @lat,lng when !3d!4d is absent', () => {
    const url = 'https://www.google.com/maps/@47.0500,8.3000,14z';
    const res = parseGpsInput(url);
    expect(res).toEqual({ ok: true, lat: '47.050000', lng: '8.300000' });
  });

  it('parses ?q= and query= coordinates', () => {
    expect(parseGpsInput('https://www.google.com/maps?q=47.05,8.30')).toEqual({
      ok: true,
      lat: '47.050000',
      lng: '8.300000',
    });
    expect(parseGpsInput('https://www.google.com/maps/search/?api=1&query=47.05,8.30')).toEqual({
      ok: true,
      lat: '47.050000',
      lng: '8.300000',
    });
  });

  it('parses plain coordinates with fullwidth comma and spaces', () => {
    const res = parseGpsInput('47.05， 8.30');
    expect(res).toEqual({ ok: true, lat: '47.050000', lng: '8.300000' });
  });

  it('parses high-precision Google Maps copied coordinates', () => {
    const res = parseGpsInput('22.672280042828127, 120.27934771821229');
    expect(res).toEqual({ ok: true, lat: '22.672280', lng: '120.279348' });
  });

  it('rejects maps.app.goo.gl and goo.gl/maps short URLs with explicit guidance', () => {
    const res = parseGpsInput('https://maps.app.goo.gl/abc123XYZ');
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toBe(SHORT_URL_ERROR_MESSAGE);
    }
    const res2 = parseGpsInput('https://goo.gl/maps/xyz');
    expect(res2.ok).toBe(false);
    if (!res2.ok) {
      expect(res2.reason).toBe(SHORT_URL_ERROR_MESSAGE);
    }
  });

  it('prompts for swapped confirmation without auto-swapping when lat=139, lng=35', () => {
    const res = parseGpsInput('139, 35');
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toBe(SWAPPED_COORDS_PROMPT);
      expect(res.swappedSuggestion).toEqual({ lat: '35.000000', lng: '139.000000' });
    }
  });

  it('rejects out-of-range coordinates (lat 91 or lng 181)', () => {
    expect(parseGpsInput('91, 10').ok).toBe(false);
    expect(parseGpsInput('10, 181').ok).toBe(false);
  });

  it('rejects (0, 0)', () => {
    expect(parseGpsInput('0, 0').ok).toBe(false);
  });

  it('parses multi-line Google Maps app share text with place name and URL or decimal coords', () => {
    const shareWithUrl =
      '桃園國際機場\nhttps://www.google.com/maps/place/Taiwan+Taoyuan+International+Airport/@25.079651,121.234217,15z';
    expect(parseGpsInput(shareWithUrl)).toEqual({
      ok: true,
      lat: '25.079651',
      lng: '121.234217',
    });

    const shareWithCoords = '桃園國際機場\n25.079651, 121.234217';
    expect(parseGpsInput(shareWithCoords)).toEqual({
      ok: true,
      lat: '25.079651',
      lng: '121.234217',
    });

    const inlinePlaceWithCoords = '桃園國際機場 (25.079651, 121.234217)';
    expect(parseGpsInput(inlinePlaceWithCoords)).toEqual({
      ok: true,
      lat: '25.079651',
      lng: '121.234217',
    });
  });

  it('parses Google Maps mobile app URL variants, labeled ?q=loc:, custom schemes, and geo URI', () => {
    expect(
      parseGpsInput('https://maps.google.com/?q=loc:25.079651,121.234217')
    ).toEqual({ ok: true, lat: '25.079651', lng: '121.234217' });

    expect(
      parseGpsInput('https://maps.google.com/?q=25.079651,121.234217(%E6%A1%83%E5%9C%92%E6%A9%9F%E5%A0%B4)')
    ).toEqual({ ok: true, lat: '25.079651', lng: '121.234217' });

    expect(
      parseGpsInput('https://maps.google.com/?ll=35.658581,139.745433&z=16')
    ).toEqual({ ok: true, lat: '35.658581', lng: '139.745433' });

    expect(
      parseGpsInput('comgooglemaps://?center=47.051674,8.307418&zoom=15')
    ).toEqual({ ok: true, lat: '47.051674', lng: '8.307418' });

    expect(
      parseGpsInput('geo:25.033964,121.564468?q=25.033964,121.564468')
    ).toEqual({ ok: true, lat: '25.033964', lng: '121.564468' });

    expect(
      parseGpsInput('https://www.google.com/maps/search/25.079651,+121.234217?entry=tts')
    ).toEqual({ ok: true, lat: '25.079651', lng: '121.234217' });

    expect(
      parseGpsInput('https://www.google.com/maps/place/%4025.079651%2C121.234217')
    ).toEqual({ ok: true, lat: '25.079651', lng: '121.234217' });
  });

  it('parses DMS coordinates copied from Google Maps app (ASCII and Unicode primes)', () => {
    expect(parseGpsInput(`25°04'46.7"N 121°14'03.2"E`)).toEqual({
      ok: true,
      lat: '25.079639',
      lng: '121.234222',
    });

    expect(parseGpsInput('25°04′46.7″N 121°14′03.2″E')).toEqual({
      ok: true,
      lat: '25.079639',
      lng: '121.234222',
    });
  });

  it('extracts Google Maps app short links safely and ignores non-Maps hosts', () => {
    expect(
      extractShortMapsUrl('桃園國際機場\nhttps://maps.app.goo.gl/abc123XYZ?g_st=ic')
    ).toBe('https://maps.app.goo.gl/abc123XYZ?g_st=ic');

    expect(
      extractShortMapsUrl('桃園機場https://maps.app.goo.gl/abc123XYZ')
    ).toBe('https://maps.app.goo.gl/abc123XYZ');

    expect(extractShortMapsUrl('https://goo.gl/maps/xyz789')).toBe(
      'https://goo.gl/maps/xyz789'
    );

    expect(extractShortMapsUrl('https://evil.example.com/maps.app.goo.gl/fake')).toBeNull();
  });
});

describe('estimateSegmentTravel', () => {
  it('estimates walking 1 km straight line with 1.3 detour factor as ~16 min', () => {
    const res = estimateSegmentTravel(1, []);
    expect(res.lineStyle).toBe('solid');
    expect(res.minutes).toBe(16);
    expect(res.isEstimated).toBe(true);
  });

  it('prioritizes explicit transitDetails leg duration when available', () => {
    const transitCard = makeItem({
      id: 't1',
      type: 'transport',
      transitDetails: {
        legs: [
          {
            id: 'leg-1',
            fromStation: 'A',
            toStation: 'B',
            departureTime: '09:00',
            arrivalTime: '09:42',
            transportType: 'train',
            duration: '42m',
          },
        ],
        fare: { currency: 'CHF' },
      },
    });
    const res = estimateSegmentTravel(20, [transitCard]);
    expect(res.lineStyle).toBe('dashed');
    expect(res.minutes).toBe(42);
    expect(res.isEstimated).toBe(false);
  });

  it('returns null duration for flight without explicit duration', () => {
    const flightCard = makeItem({
      id: 'f1',
      type: 'flight',
      flightDetails: { airline: 'EK' },
    });
    const res = estimateSegmentTravel(500, [flightCard]);
    expect(res.lineStyle).toBe('dashed');
    expect(res.minutes).toBeNull();
  });

  it('uses detourFactor = 1 when pathIsReal is true unless explicitMinutes exist', () => {
    const realWalk = estimateSegmentTravel(1, [], { pathIsReal: true });
    expect(realWalk.minutes).toBe(12); // 1 km / 5 km/h * 60 = 12 min (no 1.3 detourFactor)
    expect(realWalk.isEstimated).toBe(true);

    const transitCard = makeItem({
      id: 't2',
      type: 'transport',
      transitDetails: {
        legs: [
          {
            id: 'leg-2',
            fromStation: 'A',
            toStation: 'B',
            departureTime: '10:00',
            arrivalTime: '10:25',
            transportType: 'bus',
            duration: '25m',
          },
        ],
        fare: { currency: 'TWD' },
      },
    });
    const realWithExplicit = estimateSegmentTravel(10, [transitCard], { pathIsReal: true });
    expect(realWithExplicit.minutes).toBe(25);
    expect(realWithExplicit.isEstimated).toBe(false);
  });
});

describe('buildRouteNavigationSegments', () => {
  const makePoints = (count: number) =>
    Array.from({ length: count }, (_, idx) => ({
      lat: 47.0 + idx * 0.01,
      lng: 8.3 + idx * 0.01,
    }));

  it('splits mobile routes: 5 -> 1 segment, 9 -> 2 segments (1-5, 5-9), 11 -> 3 segments (1-5, 5-9, 9-11)', () => {
    const m5 = buildRouteNavigationSegments(makePoints(5), true);
    expect(m5).toHaveLength(1);
    expect(m5[0].label).toBe('整天路線導航');

    const m9 = buildRouteNavigationSegments(makePoints(9), true);
    expect(m9).toHaveLength(2);
    expect(m9.map((s) => s.label)).toEqual(['第 1–5 站', '第 5–9 站']);

    const m11 = buildRouteNavigationSegments(makePoints(11), true);
    expect(m11).toHaveLength(3);
    expect(m11.map((s) => s.label)).toEqual(['第 1–5 站', '第 5–9 站', '第 9–11 站']);
  });

  it('keeps 11 stations on desktop in 1 segment and returns empty for 0 or 1 station', () => {
    const d11 = buildRouteNavigationSegments(makePoints(11), false);
    expect(d11).toHaveLength(1);
    expect(d11[0].label).toBe('整天路線導航');

    expect(buildRouteNavigationSegments([], true)).toHaveLength(0);
    expect(buildRouteNavigationSegments(makePoints(1), false)).toHaveLength(0);
  });
});

describe('extractDayStations & URL helpers', () => {
  it('excludes transport and flight from stations and unlocated list', () => {
    const dayItems: ScheduleItem[] = [
      makeItem({ id: 's1', order: 0, type: 'spot', title: '車站旁廣場', gps: { lat: '47.050000', lng: '8.310000' } }),
      makeItem({ id: 'tr1', order: 1, type: 'transport', title: '火車' }),
      makeItem({ id: 'f1', order: 2, type: 'food', title: '未定位咖啡廳' }),
      makeItem({ id: 'fl1', order: 3, type: 'flight', title: '航班' }),
      makeItem({ id: 'st1', order: 4, type: 'stay', title: '湖畔飯店' }),
    ];

    const summary = extractDayStations(dayItems);
    expect(summary.stations.map((s) => s.item.id)).toEqual(['s1', 'f1', 'st1']);
    expect(summary.locatedStations.map((s) => s.item.id)).toEqual(['s1']);
    expect(summary.unlocatedStations.map((s) => s.item.id)).toEqual(['f1', 'st1']);
    expect(summary.unlocatedStations.some((s) => s.item.type === 'transport' || s.item.type === 'flight')).toBe(false);

    const between = findBetweenScheduleItems(summary.allDaySorted, 's1', 'f1');
    expect(between.map((i) => i.id)).toEqual(['tr1']);
  });

  it('sanitizes googleMapUrl allowlist and generates pure coordinate links', () => {
    expect(sanitizeGoogleMapUrl('https://www.google.com/maps/place/Test')).toBe(
      'https://www.google.com/maps/place/Test'
    );
    expect(sanitizeGoogleMapUrl('https://maps.app.goo.gl/abc')).toBe(
      'https://maps.app.goo.gl/abc'
    );
    expect(sanitizeGoogleMapUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeGoogleMapUrl('https://evil.example.com/maps')).toBeNull();

    expect(buildGoogleMapsPlaceUrl(47.051674, 8.307418)).toBe(
      'https://www.google.com/maps/search/?api=1&query=47.051674%2C8.307418'
    );
    expect(
      buildGoogleMapsDirectionsUrl(
        { lat: 47.05, lng: 8.3 },
        { lat: 47.06, lng: 8.31 },
        'walking'
      )
    ).toBe(
      'https://www.google.com/maps/dir/?api=1&origin=47.050000%2C8.300000&destination=47.060000%2C8.310000&travelmode=walking'
    );
  });

  it('validates gpsEnd coordinates via getValidItemEndCoords', () => {
    expect(getValidItemEndCoords(makeItem({ type: 'transport' }))).toBeNull();
    expect(
      getValidItemEndCoords(
        makeItem({ type: 'transport', gpsEnd: { lat: '91', lng: '8.3' } })
      )
    ).toBeNull();
    expect(
      getValidItemEndCoords(
        makeItem({ type: 'transport', gpsEnd: { lat: '47.547412', lng: '7.589577' } })
      )
    ).toEqual({
      lat: 47.547412,
      lng: 7.589577,
      latStr: '47.547412',
      lngStr: '7.589577',
    });
  });
});
