import type { ScheduleItem } from '../../types';
import {
  estimateSegmentTravel,
  findBetweenScheduleItems,
  getValidItemCoords,
  haversineDistanceKm,
  isStationItem,
  resolveSegmentTransit,
  SegmentTransitInfo,
  SegmentTravelEstimate,
  ValidCoords,
} from '../../utils/geo';
import {
  resolveRouteForSegment,
  routeLengthKm,
  RouteLatLng,
  sanitizeRoutePoints,
} from '../../utils/routePath';
import {
  findBetweenForStart,
  makeMapStartFromId,
  ResolvedDayStart,
  resolveStartRoute,
} from './dayStart';

export const ABNORMAL_SEGMENT_DISTANCE_KM = 300;

export type DayChainNodeKind = 'start' | 'station' | 'transport';

export interface DayChainStartNode {
  id: string;
  kind: 'start';
  title: string;
  subtitle?: string;
  coords: ValidCoords;
  start: ResolvedDayStart;
  dayNumber: null;
}

export interface DayChainStationNode {
  id: string;
  kind: 'station';
  title: string;
  coords: ValidCoords;
  item: ScheduleItem;
  dayNumber: number; // 1-based station number (spot/food/stay only)
}

export interface DayChainTransportNode {
  id: string;
  kind: 'transport';
  title: string;
  coords: ValidCoords;
  item: ScheduleItem;
  transitInfo: SegmentTransitInfo;
  dayNumber: null;
}

export type DayChainNode =
  | DayChainStartNode
  | DayChainStationNode
  | DayChainTransportNode;

export interface DayChainSegment {
  fromId: string;
  toId: string;
  fromKind: DayChainNodeKind;
  toKind: DayChainNodeKind;
  from: DayChainNode;
  to: DayChainNode;
  distanceKm: number;
  straightDistanceKm: number;
  customRoute: RouteLatLng[] | null;
  hasCustomRoute: boolean;
  hasStaleRoute: boolean;
  staleRouteToId: string | null;
  staleRouteReason: 'transport-inserted' | 'target-changed' | null;
  isAbnormalDistance: boolean;
  estimate: SegmentTravelEstimate;
  fromLabel: string;
  toLabel: string;
  segmentLabel: string;
}

export interface DayChain {
  nodes: DayChainNode[];
  segments: DayChainSegment[];
  segmentByFromId: Map<string, DayChainSegment>;
  segmentByToId: Map<string, DayChainSegment>;
  nodeById: Map<string, DayChainNode>;
  stationCount: number;
  transportCount: number;
  hasAnyCustomRoute: boolean;
  totalDistanceKm: number;
}

function isTransitType(item: Pick<ScheduleItem, 'type'> | null | undefined): boolean {
  return Boolean(item && (item.type === 'transport' || item.type === 'flight'));
}

export function formatChainNodeLabel(node: DayChainNode): string {
  if (node.kind === 'start') {
    return '出發點';
  }
  if (node.kind === 'station') {
    return `第 ${node.dayNumber} 站`;
  }
  const icon = node.item.type === 'flight' ? '✈️' : node.transitInfo.emoji;
  return `${icon} ${node.title}`;
}

function hasValidNonEmptyStoredRoute(
  stored: { toId: string; pts: Array<{ lat: number; lng: number }> } | undefined
): stored is { toId: string; pts: Array<{ lat: number; lng: number }> } {
  if (!stored || typeof stored.toId !== 'string' || !stored.toId.trim()) return false;
  const clean = sanitizeRoutePoints(stored.pts);
  return Boolean(clean && clean.length > 0);
}

/**
 * Builds the unified daily route chain strictly in chronological/manual order:
 * optional Start node -> located spot/food/stay/transport/flight items.
 *
 * Invariants:
 * - Only spot/food/stay items receive 1-based station numbers (transport cards never take a number).
 * - Start node always uses the synthetic id `__map_start__:<date>`, so even if a stay card
 *   on the same day shares `stayItemId`, that stay card remains a normal station node and
 *   no edge ever points back to the start node.
 * - Unlocated items (including unlocated transport cards) never enter `nodes`; unlocated
 *   transport cards between two station/start nodes still serve purely as line-style hints.
 * - Every segment is keyed by `fromId` via `segmentByFromId` (never by array index).
 * - Stored `routeToNext` / `routeToFirst` are NEVER deleted or mutated; when `toId` does not
 *   match the current next node, the segment falls back to straight line and sets `hasStaleRoute`.
 */
export function buildDayChain(params: {
  date: string;
  start: ResolvedDayStart | null;
  allDaySorted: ScheduleItem[];
  stationDayNumberById?: Map<string, number>;
}): DayChain {
  const { date, start, allDaySorted, stationDayNumberById } = params;
  const nodes: DayChainNode[] = [];
  let stationCount = 0;
  let transportCount = 0;

  if (start) {
    nodes.push({
      id: makeMapStartFromId(date),
      kind: 'start',
      title: start.name,
      subtitle: start.subtitle,
      coords: start.coords,
      start,
      dayNumber: null,
    });
  }

  let runningStationNumber = 0;
  for (const item of Array.isArray(allDaySorted) ? allDaySorted : []) {
    if (!item) continue;
    const id = String(item.id);
    if (isStationItem(item)) {
      runningStationNumber += 1;
      const coords = getValidItemCoords(item);
      if (!coords) continue;
      const dayNumber = stationDayNumberById?.get(id) ?? runningStationNumber;
      stationCount += 1;
      nodes.push({
        id,
        kind: 'station',
        title: item.title,
        coords,
        item,
        dayNumber,
      });
    } else if (isTransitType(item)) {
      const coords = getValidItemCoords(item);
      if (!coords) continue;
      transportCount += 1;
      nodes.push({
        id,
        kind: 'transport',
        title: item.title,
        coords,
        item,
        transitInfo: resolveSegmentTransit([item]),
        dayNumber: null,
      });
    }
  }

  const nodeById = new Map<string, DayChainNode>();
  const nodeIndexById = new Map<string, number>();
  nodes.forEach((node, idx) => {
    nodeById.set(node.id, node);
    nodeIndexById.set(node.id, idx);
  });

  const segments: DayChainSegment[] = [];
  const segmentByFromId = new Map<string, DayChainSegment>();
  const segmentByToId = new Map<string, DayChainSegment>();
  let totalDistanceKm = 0;
  let hasAnyCustomRoute = false;

  for (let i = 0; i < nodes.length - 1; i++) {
    const from = nodes[i];
    const to = nodes[i + 1];

    let customRoute: RouteLatLng[] | null = null;
    let storedRoute: { toId: string; pts: Array<{ lat: number; lng: number }> } | undefined;

    if (from.kind === 'start') {
      storedRoute = from.start.routeToFirst;
      customRoute = resolveStartRoute(from.start, to.id);
    } else {
      storedRoute = from.item.routeToNext;
      customRoute = resolveRouteForSegment(from.item, { id: to.id });
    }

    let hasStaleRoute = false;
    let staleRouteToId: string | null = null;
    let staleRouteReason: DayChainSegment['staleRouteReason'] = null;

    if (!customRoute && hasValidNonEmptyStoredRoute(storedRoute)) {
      const storedToId = String(storedRoute.toId);
      if (storedToId !== to.id) {
        hasStaleRoute = true;
        staleRouteToId = storedToId;
        const storedToIdx = nodeIndexById.get(storedToId);
        const hasTransportBetween =
          to.kind === 'transport' ||
          (storedToIdx !== undefined &&
            storedToIdx > i + 1 &&
            nodes.slice(i + 1, storedToIdx).some((n) => n.kind === 'transport'));
        staleRouteReason = hasTransportBetween ? 'transport-inserted' : 'target-changed';
      }
    }

    const straightDistanceKm = haversineDistanceKm(from.coords, to.coords);
    const distanceKm = customRoute
      ? routeLengthKm(from.coords, customRoute, to.coords)
      : straightDistanceKm;

    // Line style & duration estimate:
    // - Transport node origin uses its OWN transit type/duration.
    // - Start/station origin defaults to walking (solid), only checking UNLOCATED transit
    //   items between `from` and `to` as legacy line-style hints.
    let transitHints: ScheduleItem[];
    if (from.kind === 'transport') {
      transitHints = [from.item];
    } else {
      const rawBetween =
        from.kind === 'start'
          ? findBetweenForStart(allDaySorted, to.id)
          : findBetweenScheduleItems(allDaySorted, from.id, to.id);
      transitHints = rawBetween.filter(
        (b) => isTransitType(b) && getValidItemCoords(b) === null
      );
    }

    const estimate = estimateSegmentTravel(distanceKm, transitHints, {
      pathIsReal: Boolean(customRoute),
    });

    const fromLabel = formatChainNodeLabel(from);
    const toLabel = formatChainNodeLabel(to);
    const seg: DayChainSegment = {
      fromId: from.id,
      toId: to.id,
      fromKind: from.kind,
      toKind: to.kind,
      from,
      to,
      distanceKm,
      straightDistanceKm,
      customRoute,
      hasCustomRoute: Boolean(customRoute),
      hasStaleRoute,
      staleRouteToId,
      staleRouteReason,
      isAbnormalDistance: straightDistanceKm > ABNORMAL_SEGMENT_DISTANCE_KM,
      estimate,
      fromLabel,
      toLabel,
      segmentLabel: `${fromLabel} → ${toLabel}`,
    };

    segments.push(seg);
    segmentByFromId.set(from.id, seg);
    segmentByToId.set(to.id, seg);
    totalDistanceKm += distanceKm;
    if (seg.hasCustomRoute) hasAnyCustomRoute = true;
  }

  return {
    nodes,
    segments,
    segmentByFromId,
    segmentByToId,
    nodeById,
    stationCount,
    transportCount,
    hasAnyCustomRoute,
    totalDistanceKm,
  };
}

export function getSegmentByFromId(
  chain: DayChain | null | undefined,
  fromId: string | null | undefined
): DayChainSegment | null {
  if (!chain || !fromId) return null;
  return chain.segmentByFromId.get(String(fromId)) ?? null;
}

export function getIncomingSegmentByToId(
  chain: DayChain | null | undefined,
  toId: string | null | undefined
): DayChainSegment | null {
  if (!chain || !toId) return null;
  return chain.segmentByToId.get(String(toId)) ?? null;
}

export function getChainNodeById(
  chain: DayChain | null | undefined,
  nodeId: string | null | undefined
): DayChainNode | null {
  if (!chain || !nodeId) return null;
  return chain.nodeById.get(String(nodeId)) ?? null;
}

/**
 * Returns true when a segment involves a transport/flight node or is styled as dashed transit.
 * Such segments are NOT auto-drawn on the map unless the user explicitly connects them.
 */
export function isTransportSegment(
  seg: Pick<DayChainSegment, 'fromKind' | 'toKind' | 'estimate'>
): boolean {
  return (
    seg.fromKind === 'transport' ||
    seg.toKind === 'transport' ||
    seg.estimate.lineStyle === 'dashed'
  );
}

/**
 * Determines whether a polyline should be rendered on the map for a segment.
 * Transport / dashed transit segments are hidden until the user draws a custom route.
 */
export function shouldRenderSegmentLine(
  seg: Pick<DayChainSegment, 'fromKind' | 'toKind' | 'estimate' | 'hasCustomRoute' | 'customRoute'>
): boolean {
  if (seg.hasCustomRoute && Array.isArray(seg.customRoute) && seg.customRoute.length > 0) {
    return true;
  }
  return !isTransportSegment(seg);
}
