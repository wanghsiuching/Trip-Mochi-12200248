import { describe, expect, it } from 'vitest';
import type { ScheduleItem } from '../../types';
import {
  ABNORMAL_SEGMENT_DISTANCE_KM,
  buildDayChain,
  formatChainNodeLabel,
  getChainNodeById,
  getIncomingSegmentByToId,
  getSegmentByFromId,
  isTransportSegment,
  makeTransportEndNodeId,
  shouldRenderSegmentLine,
} from './dayChain';
import { makeMapStartFromId, type ResolvedDayStart } from './dayStart';

const DATE = '2026-10-05';

function makeStart(overrides: Partial<ResolvedDayStart> = {}): ResolvedDayStart {
  return {
    source: 'stay',
    name: '科爾馬飯店',
    subtitle: '住宿出發',
    coords: { lat: 48.0794, lng: 7.3585, latStr: '48.079400', lngStr: '7.358500' },
    stayItemId: 'stay-colmar',
    ...overrides,
  };
}

function makeItem(overrides: Partial<ScheduleItem> = {}): ScheduleItem {
  return {
    id: 'item-1',
    date: DATE,
    time: '09:00',
    title: '測試項目',
    type: 'spot',
    location: 'Colmar',
    gps: { lat: '48.077800', lng: '7.357900' },
    ...overrides,
  };
}

function makeTransitLegs(transportType: 'walk' | 'bus' | 'train', duration?: string) {
  return {
    legs: [
      {
        id: 'leg-1',
        transportType,
        fromStation: 'A',
        toStation: 'B',
        departureTime: '09:00',
        arrivalTime: '09:30',
        ...(duration ? { duration } : {}),
      },
    ],
    fare: { currency: 'CHF' },
  };
}

describe('buildDayChain (18b)', () => {
  it('builds station -> station chain when there is no start point', () => {
    const s1 = makeItem({
      id: 's1',
      title: '小威尼斯',
      type: 'spot',
      gps: { lat: '48.073900', lng: '7.356300' },
    });
    const s2 = makeItem({
      id: 's2',
      title: '人頭屋',
      type: 'spot',
      gps: { lat: '48.077100', lng: '7.355600' },
    });

    const chain = buildDayChain({
      date: DATE,
      start: null,
      allDaySorted: [s1, s2],
    });

    expect(chain.nodes.map((n) => n.id)).toEqual(['s1', 's2']);
    expect(chain.stationCount).toBe(2);
    expect(chain.transportCount).toBe(0);
    expect(chain.segments).toHaveLength(1);
    expect(chain.segments[0].fromId).toBe('s1');
    expect(chain.segments[0].toId).toBe('s2');
    expect(chain.segments[0].fromLabel).toBe('第 1 站');
    expect(chain.segments[0].toLabel).toBe('第 2 站');
    expect(getSegmentByFromId(chain, 's2')).toBeNull();
    expect(getIncomingSegmentByToId(chain, 's1')).toBeNull();
    expect(getIncomingSegmentByToId(chain, 's2')?.fromId).toBe('s1');
  });

  it('keeps a stay card sharing stayItemId with start as a normal station node with no edge back to start', () => {
    const startId = makeMapStartFromId(DATE);
    const start = makeStart({ stayItemId: 'stay-1', name: 'Kandersteg 飯店' });
    const spot1 = makeItem({
      id: 's1',
      title: '科爾馬小威尼斯',
      type: 'spot',
      gps: { lat: '48.073900', lng: '7.356300' },
    });
    const sameStayCard = makeItem({
      id: 'stay-1',
      title: 'Kandersteg 飯店',
      type: 'stay',
      gps: { lat: '46.493700', lng: '7.673100' },
    });

    const chain = buildDayChain({
      date: DATE,
      start,
      allDaySorted: [spot1, sameStayCard],
    });

    expect(chain.nodes.map((n) => `${n.kind}:${n.id}`)).toEqual([
      `start:${startId}`,
      'station:s1',
      'station:stay-1',
    ]);
    // Adding start must never shift station lookups or point any edge back to start
    expect(chain.segments.every((seg) => seg.toId !== startId)).toBe(true);
    const segFromSpot = getSegmentByFromId(chain, 's1');
    expect(segFromSpot?.fromId).toBe('s1');
    expect(segFromSpot?.toId).toBe('stay-1');
    expect(segFromSpot?.toKind).toBe('station');
    expect(segFromSpot?.toLabel).toBe('第 2 站');
    expect(segFromSpot?.straightDistanceKm).toBeGreaterThan(150);
    expect(getSegmentByFromId(chain, 'stay-1')).toBeNull();
  });

  it('places located transport card as the FIRST node (with and without start)', () => {
    const t1 = makeItem({
      id: 't1',
      title: 'SBB 火車',
      type: 'transport',
      transitDetails: makeTransitLegs('train'),
      gps: { lat: '48.073500', lng: '7.347700' },
    });
    const s1 = makeItem({
      id: 's1',
      title: '巴塞爾車站',
      type: 'spot',
      gps: { lat: '47.547400', lng: '7.589600' },
    });

    const chainNoStart = buildDayChain({
      date: DATE,
      start: null,
      allDaySorted: [t1, s1],
    });
    expect(chainNoStart.nodes.map((n) => n.id)).toEqual(['t1', 's1']);
    expect(chainNoStart.stationCount).toBe(1);
    expect(chainNoStart.transportCount).toBe(1);
    expect(chainNoStart.nodes[0].dayNumber).toBeNull();
    expect(chainNoStart.nodes[1].dayNumber).toBe(1);
    expect(getSegmentByFromId(chainNoStart, 't1')?.fromKind).toBe('transport');
    expect(getSegmentByFromId(chainNoStart, 't1')?.toId).toBe('s1');

    const start = makeStart();
    const chainWithStart = buildDayChain({
      date: DATE,
      start,
      allDaySorted: [t1, s1],
    });
    const startId = makeMapStartFromId(DATE);
    expect(chainWithStart.nodes.map((n) => n.id)).toEqual([startId, 't1', 's1']);
    expect(getSegmentByFromId(chainWithStart, startId)?.toId).toBe('t1');
    expect(getSegmentByFromId(chainWithStart, 't1')?.toId).toBe('s1');
  });

  it('places located transport card as the LAST node with null outgoing segment and valid incoming segment', () => {
    const s1 = makeItem({
      id: 's1',
      title: '老城廣場',
      type: 'spot',
      gps: { lat: '48.077100', lng: '7.355600' },
    });
    const tLast = makeItem({
      id: 't-last',
      title: '回程巴士',
      type: 'transport',
      transitDetails: makeTransitLegs('bus'),
      gps: { lat: '48.073500', lng: '7.347700' },
    });

    const chain = buildDayChain({
      date: DATE,
      start: null,
      allDaySorted: [s1, tLast],
    });

    expect(chain.nodes.map((n) => n.id)).toEqual(['s1', 't-last']);
    expect(getSegmentByFromId(chain, 't-last')).toBeNull();
    const incoming = getIncomingSegmentByToId(chain, 't-last');
    expect(incoming?.fromId).toBe('s1');
    expect(incoming?.toId).toBe('t-last');
  });

  it('chains 2 located transport cards between stations (4 nodes, 3 segments) without renumbering stations', () => {
    const s1 = makeItem({
      id: 's1',
      title: '科爾馬',
      type: 'spot',
      gps: { lat: '48.077100', lng: '7.355600' },
      routeToNext: {
        toId: 't1',
        pts: [{ lat: 48.075, lng: 7.352 }],
      },
    });
    const t1 = makeItem({
      id: 't1',
      title: '區域列車',
      type: 'transport',
      transitDetails: makeTransitLegs('train'),
      gps: { lat: '48.073500', lng: '7.347700' },
      routeToNext: {
        toId: 't2',
        pts: [{ lat: 47.8, lng: 7.45 }],
      },
    });
    const t2 = makeItem({
      id: 't2',
      title: '伯恩轉車',
      type: 'transport',
      transitDetails: makeTransitLegs('train'),
      gps: { lat: '47.547400', lng: '7.589600' },
      routeToNext: {
        toId: 's2',
        pts: [{ lat: 47.2, lng: 7.6 }],
      },
    });
    const s2 = makeItem({
      id: 's2',
      title: '伯恩',
      type: 'spot',
      gps: { lat: '46.948000', lng: '7.447400' },
    });

    const chain = buildDayChain({
      date: DATE,
      start: null,
      allDaySorted: [s1, t1, t2, s2],
    });

    expect(chain.nodes).toHaveLength(4);
    expect(chain.segments).toHaveLength(3);
    expect(chain.stationCount).toBe(2);
    expect(chain.transportCount).toBe(2);

    expect(getChainNodeById(chain, 's1')?.dayNumber).toBe(1);
    expect(getChainNodeById(chain, 't1')?.dayNumber).toBeNull();
    expect(getChainNodeById(chain, 't2')?.dayNumber).toBeNull();
    expect(getChainNodeById(chain, 's2')?.dayNumber).toBe(2);

    expect(getSegmentByFromId(chain, 's1')?.customRoute).toEqual([{ lat: 48.075, lng: 7.352 }]);
    expect(getSegmentByFromId(chain, 't1')?.customRoute).toEqual([{ lat: 47.8, lng: 7.45 }]);
    expect(getSegmentByFromId(chain, 't2')?.customRoute).toEqual([{ lat: 47.2, lng: 7.6 }]);
    expect(getSegmentByFromId(chain, 's2')).toBeNull();
  });

  it('excludes unlocated transport from nodes but uses it as legacy dashed hint between start/station nodes', () => {
    const start = makeStart();
    const tUnlocated1 = makeItem({
      id: 'tu1',
      title: '接駁車',
      type: 'transport',
      transitDetails: makeTransitLegs('bus'),
      gps: undefined,
    });
    const s1 = makeItem({
      id: 's1',
      title: '第1站',
      type: 'spot',
      gps: { lat: '48.073900', lng: '7.356300' },
    });
    const tLocated = makeItem({
      id: 'tl1',
      title: '步行轉場',
      type: 'transport',
      transitDetails: makeTransitLegs('walk'),
      gps: { lat: '48.075500', lng: '7.356000' },
    });
    const tUnlocated2 = makeItem({
      id: 'tu2',
      title: '火車一段',
      type: 'transport',
      transitDetails: makeTransitLegs('train'),
      gps: undefined,
    });
    const s2 = makeItem({
      id: 's2',
      title: '第2站',
      type: 'spot',
      gps: { lat: '48.077100', lng: '7.355600' },
    });

    const chain = buildDayChain({
      date: DATE,
      start,
      allDaySorted: [tUnlocated1, s1, tLocated, tUnlocated2, s2],
    });

    const startId = makeMapStartFromId(DATE);
    expect(chain.nodes.map((n) => n.id)).toEqual([startId, 's1', 'tl1', 's2']);
    expect(getChainNodeById(chain, 'tu1')).toBeNull();
    expect(getChainNodeById(chain, 'tu2')).toBeNull();

    // start -> s1 sees unlocated bus -> dashed
    const segStart = getSegmentByFromId(chain, startId);
    expect(segStart?.estimate.lineStyle).toBe('dashed');
    // s1 -> tl1 has no unlocated transit between -> solid walking
    const segS1 = getSegmentByFromId(chain, 's1');
    expect(segS1?.estimate.lineStyle).toBe('solid');
    // tl1 -> s2 is transport origin (walk) -> ignores unlocated train after it -> solid walking
    const segTl1 = getSegmentByFromId(chain, 'tl1');
    expect(segTl1?.estimate.lineStyle).toBe('solid');
  });

  it('uses transport origin mode for line style and preserves explicit duration', () => {
    const tWalk = makeItem({
      id: 'tw',
      title: '散步前往',
      type: 'transport',
      transitDetails: makeTransitLegs('walk'),
      gps: { lat: '48.074000', lng: '7.356000' },
    });
    const tCar = makeItem({
      id: 'tc',
      title: '租車自駕',
      type: 'transport',
      carRental: { hasRental: true } as ScheduleItem['carRental'],
      gps: { lat: '48.075000', lng: '7.356000' },
    });
    const tTrain = makeItem({
      id: 'tt',
      title: 'TGV',
      type: 'transport',
      transitDetails: makeTransitLegs('train', '45 分鐘'),
      gps: { lat: '48.076000', lng: '7.356000' },
    });
    const tFlight = makeItem({
      id: 'tf',
      title: 'BR65',
      type: 'flight',
      gps: { lat: '48.077000', lng: '7.356000' },
    });
    const sEnd = makeItem({
      id: 'se',
      title: '終點站',
      type: 'spot',
      gps: { lat: '48.078000', lng: '7.356000' },
    });

    const chain = buildDayChain({
      date: DATE,
      start: null,
      allDaySorted: [tWalk, tCar, tTrain, tFlight, sEnd],
    });

    expect(getSegmentByFromId(chain, 'tw')?.estimate.lineStyle).toBe('solid');
    expect(getSegmentByFromId(chain, 'tc')?.estimate.lineStyle).toBe('solid');
    expect(getSegmentByFromId(chain, 'tt')?.estimate.lineStyle).toBe('dashed');
    expect(getSegmentByFromId(chain, 'tt')?.estimate.minutes).toBe(45);
    expect(getSegmentByFromId(chain, 'tt')?.estimate.isEstimated).toBe(false);
    expect(getSegmentByFromId(chain, 'tf')?.estimate.lineStyle).toBe('dashed');
  });

  it('flags legacy route as stale with transport-inserted reason without mutating stored routeToNext', () => {
    const originalPts = [{ lat: 48.075, lng: 7.355 }];
    const s1 = makeItem({
      id: 's1',
      title: 'A站',
      type: 'spot',
      gps: { lat: '48.073900', lng: '7.356300' },
      routeToNext: { toId: 's2', pts: originalPts },
    });
    const tMid = makeItem({
      id: 't-mid',
      title: '新增的交通',
      type: 'transport',
      transitDetails: makeTransitLegs('bus'),
      gps: { lat: '48.075500', lng: '7.355900' },
    });
    const s2 = makeItem({
      id: 's2',
      title: 'B站',
      type: 'spot',
      gps: { lat: '48.077100', lng: '7.355600' },
    });

    const chain = buildDayChain({
      date: DATE,
      start: null,
      allDaySorted: [s1, tMid, s2],
    });

    const seg = getSegmentByFromId(chain, 's1');
    expect(seg?.hasCustomRoute).toBe(false);
    expect(seg?.customRoute).toBeNull();
    expect(seg?.hasStaleRoute).toBe(true);
    expect(seg?.staleRouteToId).toBe('s2');
    expect(seg?.staleRouteReason).toBe('transport-inserted');
    // Stored data must remain untouched
    expect(s1.routeToNext).toEqual({ toId: 's2', pts: originalPts });
  });

  it('marks stale route as target-changed when station order changes without transport inserted', () => {
    const s1 = makeItem({
      id: 's1',
      title: 'A站',
      type: 'spot',
      gps: { lat: '48.073900', lng: '7.356300' },
      routeToNext: { toId: 's3', pts: [{ lat: 48.075, lng: 7.355 }] },
    });
    const s2 = makeItem({
      id: 's2',
      title: '新插入站',
      type: 'spot',
      gps: { lat: '48.075500', lng: '7.355900' },
    });
    const s3 = makeItem({
      id: 's3',
      title: 'C站',
      type: 'spot',
      gps: { lat: '48.077100', lng: '7.355600' },
    });

    const chain = buildDayChain({
      date: DATE,
      start: null,
      allDaySorted: [s1, s2, s3],
    });

    const seg = getSegmentByFromId(chain, 's1');
    expect(seg?.hasStaleRoute).toBe(true);
    expect(seg?.staleRouteReason).toBe('target-changed');
  });

  it('never reuses start routeToFirst on non-start segments', () => {
    const startId = makeMapStartFromId(DATE);
    const start = makeStart({
      routeToFirst: {
        toId: 's1',
        pts: [{ lat: 48.078, lng: 7.357 }],
      },
    });
    const s1 = makeItem({
      id: 's1',
      title: '第1站',
      type: 'spot',
      gps: { lat: '48.073900', lng: '7.356300' },
    });
    const s2 = makeItem({
      id: 's2',
      title: '第2站',
      type: 'spot',
      gps: { lat: '48.077100', lng: '7.355600' },
    });

    const chain = buildDayChain({
      date: DATE,
      start,
      allDaySorted: [s1, s2],
    });

    expect(getSegmentByFromId(chain, startId)?.hasCustomRoute).toBe(true);
    expect(getSegmentByFromId(chain, 's1')?.hasCustomRoute).toBe(false);
    expect(getSegmentByFromId(chain, 's1')?.customRoute).toBeNull();
  });

  it('flags isAbnormalDistance when straightDistanceKm > 300', () => {
    const colmar = makeItem({
      id: 's1',
      title: '科爾馬',
      type: 'spot',
      gps: { lat: '48.079400', lng: '7.358500' },
    });
    const vienna = makeItem({
      id: 's2',
      title: '維也納',
      type: 'spot',
      gps: { lat: '48.208200', lng: '16.373800' },
    });
    const basel = makeItem({
      id: 's3',
      title: '巴塞爾',
      type: 'spot',
      gps: { lat: '47.559600', lng: '7.588600' },
    });

    const farChain = buildDayChain({
      date: DATE,
      start: null,
      allDaySorted: [colmar, vienna],
    });
    expect(farChain.segments[0].straightDistanceKm).toBeGreaterThan(ABNORMAL_SEGMENT_DISTANCE_KM);
    expect(farChain.segments[0].isAbnormalDistance).toBe(true);

    const nearChain = buildDayChain({
      date: DATE,
      start: null,
      allDaySorted: [colmar, basel],
    });
    expect(nearChain.segments[0].straightDistanceKm).toBeLessThanOrEqual(ABNORMAL_SEGMENT_DISTANCE_KM);
    expect(nearChain.segments[0].isAbnormalDistance).toBe(false);
  });

  it('formats node labels cleanly for start, station, and transport/flight', () => {
    const tFlight = makeItem({
      id: 'tf',
      title: 'BR65',
      type: 'flight',
      gps: { lat: '48.077000', lng: '7.356000' },
    });
    const chain = buildDayChain({
      date: DATE,
      start: makeStart(),
      allDaySorted: [tFlight, makeItem({ id: 's1', type: 'spot' })],
    });

    expect(formatChainNodeLabel(chain.nodes[0])).toBe('出發點');
    expect(formatChainNodeLabel(chain.nodes[1])).toBe('✈️ BR65');
    expect(formatChainNodeLabel(chain.nodes[2])).toBe('第 1 站');
  });

  it('hides transport and dashed transit segments unless user explicitly draws a custom route', () => {
    const s1 = makeItem({
      id: 's1',
      title: 'A站',
      type: 'spot',
      gps: { lat: '48.073900', lng: '7.356300' },
    });
    const s2 = makeItem({
      id: 's2',
      title: 'B站',
      type: 'spot',
      gps: { lat: '48.075000', lng: '7.356000' },
    });
    const tUnlocated = makeItem({
      id: 'tu',
      title: '未定位公車',
      type: 'transport',
      transitDetails: makeTransitLegs('bus'),
      gps: undefined,
    });
    const s3 = makeItem({
      id: 's3',
      title: 'C站',
      type: 'spot',
      gps: { lat: '48.077100', lng: '7.355600' },
    });
    const tLocated = makeItem({
      id: 'tl',
      title: '火車',
      type: 'transport',
      transitDetails: makeTransitLegs('train'),
      gps: { lat: '48.078500', lng: '7.355000' },
    });
    const s4 = makeItem({
      id: 's4',
      title: 'D站',
      type: 'spot',
      gps: { lat: '48.079900', lng: '7.354000' },
    });

    const chainNoCustom = buildDayChain({
      date: DATE,
      start: null,
      allDaySorted: [s1, s2, tUnlocated, s3, tLocated, s4],
    });

    const segWalk = getSegmentByFromId(chainNoCustom, 's1')!;
    const segUnlocatedBus = getSegmentByFromId(chainNoCustom, 's2')!;
    const segToTransport = getSegmentByFromId(chainNoCustom, 's3')!;
    const segFromTransport = getSegmentByFromId(chainNoCustom, 'tl')!;

    // Plain walking station -> station still renders by default
    expect(isTransportSegment(segWalk)).toBe(false);
    expect(shouldRenderSegmentLine(segWalk)).toBe(true);

    // Unlocated transit (dashed) and segments touching located transport do NOT auto-draw
    expect(isTransportSegment(segUnlocatedBus)).toBe(true);
    expect(shouldRenderSegmentLine(segUnlocatedBus)).toBe(false);
    expect(isTransportSegment(segToTransport)).toBe(true);
    expect(shouldRenderSegmentLine(segToTransport)).toBe(false);
    expect(isTransportSegment(segFromTransport)).toBe(true);
    expect(shouldRenderSegmentLine(segFromTransport)).toBe(false);

    // Once user explicitly draws a custom route on the transport segment, it renders
    const chainWithCustom = buildDayChain({
      date: DATE,
      start: null,
      allDaySorted: [
        s1,
        s2,
        tUnlocated,
        s3,
        {
          ...tLocated,
          routeToNext: { toId: 's4', pts: [{ lat: 48.0792, lng: 7.3545 }] },
        },
        s4,
      ],
    });
    const segDrawn = getSegmentByFromId(chainWithCustom, 'tl')!;
    expect(shouldRenderSegmentLine(segDrawn)).toBe(true);
  });

  it('splits a transport card with both gps (Point A) and gpsEnd (Point B) into paired nodes without doubling transportCount', () => {
    const train = makeItem({
      id: 't-zrh-bsl',
      title: '瑞士火車',
      type: 'transport',
      transitDetails: {
        legs: [
          {
            id: 'leg-1',
            transportType: 'train',
            fromStation: '蘇黎世機場',
            toStation: 'Basel SBB',
            departureTime: '10:00',
            arrivalTime: '11:15',
          },
        ],
        fare: { currency: 'CHF' },
      },
      gps: { lat: '47.458216', lng: '8.555476' },
      gpsEnd: { lat: '47.547412', lng: '7.589577' },
    });
    const colmar = makeItem({
      id: 's-colmar',
      title: 'Colmar 車站',
      type: 'spot',
      gps: { lat: '48.073528', lng: '7.347704' },
    });

    const endNodeId = makeTransportEndNodeId('t-zrh-bsl');
    const chain = buildDayChain({
      date: DATE,
      start: null,
      allDaySorted: [train, colmar],
    });

    expect(chain.nodes.map((n) => n.id)).toEqual(['t-zrh-bsl', endNodeId, 's-colmar']);
    expect(chain.transportCount).toBe(1);
    expect(chain.stationCount).toBe(1);

    const nodeA = getChainNodeById(chain, 't-zrh-bsl')!;
    const nodeB = getChainNodeById(chain, endNodeId)!;
    expect(nodeA.kind).toBe('transport');
    expect(nodeB.kind).toBe('transport');
    if (nodeA.kind === 'transport' && nodeB.kind === 'transport') {
      expect(nodeA.itemId).toBe('t-zrh-bsl');
      expect(nodeA.endpoint).toBe('start');
      expect(nodeA.hasPairedEndpoint).toBe(true);
      expect(nodeB.itemId).toBe('t-zrh-bsl');
      expect(nodeB.endpoint).toBe('end');
      expect(nodeB.hasPairedEndpoint).toBe(true);
    }

    const segAB = getSegmentByFromId(chain, 't-zrh-bsl')!;
    expect(segAB.toId).toBe(endNodeId);
    expect(segAB.sourceItemId).toBe('t-zrh-bsl');
    expect(segAB.routeField).toBe('routeToNext');
    expect(segAB.fromLabel).toContain('（A）');
    expect(segAB.toLabel).toContain('（B）');
    expect(shouldRenderSegmentLine(segAB)).toBe(false);

    const segBNext = getSegmentByFromId(chain, endNodeId)!;
    expect(segBNext.toId).toBe('s-colmar');
    expect(segBNext.sourceItemId).toBe('t-zrh-bsl');
    expect(segBNext.routeField).toBe('routeToNextFromEnd');
    expect(segBNext.fromLabel).toContain('（B）');
    expect(shouldRenderSegmentLine(segBNext)).toBe(false);

    // Custom routes on A->B and B->Colmar are stored and read independently
    const chainWithRoutes = buildDayChain({
      date: DATE,
      start: null,
      allDaySorted: [
        {
          ...train,
          routeToNext: {
            toId: endNodeId,
            pts: [{ lat: 47.5, lng: 8.1 }],
          },
          routeToNextFromEnd: {
            toId: 's-colmar',
            pts: [{ lat: 47.8, lng: 7.45 }],
          },
        },
        colmar,
      ],
    });
    const drawnAB = getSegmentByFromId(chainWithRoutes, 't-zrh-bsl')!;
    const drawnBNext = getSegmentByFromId(chainWithRoutes, endNodeId)!;
    expect(drawnAB.customRoute).toEqual([{ lat: 47.5, lng: 8.1 }]);
    expect(shouldRenderSegmentLine(drawnAB)).toBe(true);
    expect(drawnBNext.customRoute).toEqual([{ lat: 47.8, lng: 7.45 }]);
    expect(shouldRenderSegmentLine(drawnBNext)).toBe(true);
  });

  it('emits an end-only transport node when only gpsEnd is set and skips it as an unlocated transit hint', () => {
    const s1 = makeItem({
      id: 's1',
      title: '出發站',
      type: 'spot',
      gps: { lat: '47.458216', lng: '8.555476' },
    });
    const trainEndOnly = makeItem({
      id: 't-end-only',
      title: '空港快線',
      type: 'transport',
      transitDetails: makeTransitLegs('train'),
      gps: undefined,
      gpsEnd: { lat: '47.547412', lng: '7.589577' },
    });
    const s2 = makeItem({
      id: 's2',
      title: '抵達站',
      type: 'spot',
      gps: { lat: '48.073528', lng: '7.347704' },
    });

    const endNodeId = makeTransportEndNodeId('t-end-only');
    const chain = buildDayChain({
      date: DATE,
      start: null,
      allDaySorted: [s1, trainEndOnly, s2],
    });

    expect(chain.nodes.map((n) => n.id)).toEqual(['s1', endNodeId, 's2']);
    expect(chain.transportCount).toBe(1);
    expect(formatChainNodeLabel(chain.nodes[1])).toContain('（終點 B）');

    // Because trainEndOnly has gpsEnd, it is a located node, NOT an unlocated hint between s1 and itself
    const segS1ToEnd = getSegmentByFromId(chain, 's1')!;
    expect(segS1ToEnd.toId).toBe(endNodeId);
    expect(segS1ToEnd.estimate.lineStyle).toBe('solid');
  });

  it('renders a transport segment saved as a straight line (pts: []) when toId matches, and hides it on mismatch', () => {
    const flight = makeItem({
      id: 'fl-tpe-zrh',
      title: '桃園國際機場',
      type: 'flight',
      gps: { lat: '25.079651', lng: '121.234217' },
      routeToNext: { toId: 'tr-zrh', pts: [] },
    });
    const train = makeItem({
      id: 'tr-zrh',
      title: 'Zürich Flughafen',
      type: 'transport',
      transitDetails: makeTransitLegs('train'),
      gps: { lat: '47.450400', lng: '8.562400' },
      gpsEnd: { lat: '47.547400', lng: '7.589600' },
      // Mismatched toId should NOT be treated as connected
      routeToNext: { toId: 'wrong-id', pts: [] },
    });

    const chain = buildDayChain({
      date: DATE,
      start: null,
      allDaySorted: [flight, train],
    });

    const segFlight = getSegmentByFromId(chain, 'fl-tpe-zrh')!;
    expect(segFlight.hasCustomRoute).toBe(false);
    expect(segFlight.customRoute).toBeNull();
    expect(segFlight.isExplicitlyConnected).toBe(true);
    expect(shouldRenderSegmentLine(segFlight)).toBe(true);

    const segTrainAB = getSegmentByFromId(chain, 'tr-zrh')!;
    expect(segTrainAB.isExplicitlyConnected).toBe(false);
    expect(shouldRenderSegmentLine(segTrainAB)).toBe(false);
  });
});
