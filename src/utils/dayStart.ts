import type { DayMapStart, ScheduleItem, TripDay } from '../../types';
import {
  DayStationEntry,
  getValidItemCoords,
  validateLatLng,
  ValidCoords,
} from '../../utils/geo';
import { RouteLatLng, sanitizeRoutePoints } from '../../utils/routePath';
import { isValidIsoDate } from './dateValidation';
import { isBackupItem } from './backupItems';

export const MAP_START_ID_PREFIX = '__map_start__:';

export function makeMapStartFromId(date: string): string {
  return `${MAP_START_ID_PREFIX}${date}`;
}

export function isMapStartFromId(id: string | null | undefined): boolean {
  return typeof id === 'string' && id.startsWith(MAP_START_ID_PREFIX);
}

export interface ResolvedDayStart {
  source: 'auto-stay' | 'stay' | 'custom';
  name: string;
  subtitle?: string;
  coords: ValidCoords;
  stayItemId?: string;
  routeToFirst?: { toId: string; pts: Array<{ lat: number; lng: number }> };
}

export interface LocatedStayOption {
  item: ScheduleItem;
  coords: ValidCoords;
  checkInDate: string | null;
  checkOutDate: string | null;
  isSuggested: boolean;
}

export interface StartSegmentRef {
  fromId: string;
  toStationId: string;
  toDayNumber: number;
  hasCustomRoute: boolean;
}

export interface StationSegmentRef {
  from: { item: ScheduleItem; dayNumber: number };
  to: { item: ScheduleItem; dayNumber: number };
  hasCustomRoute: boolean;
}

export type TransportSegmentTargetResult =
  | {
      ok: true;
      kind: 'start' | 'station';
      segmentIndex: number; // -1 for start segment, >= 0 for station-to-station segment
      fromId: string;
      toId: string;
      label: string;
      sharedTransitCount: number;
      hasCustomRoute: boolean;
    }
  | {
      ok: false;
      reason: string;
    };

function isTransitScheduleItem(item: Pick<ScheduleItem, 'type'> | null | undefined): boolean {
  return Boolean(item && (item.type === 'transport' || item.type === 'flight'));
}

/**
 * Extracts valid ISO (YYYY-MM-DD) check-in / check-out dates from a stay ScheduleItem.
 * Note: top-level item.checkIn / item.checkOut store times (e.g., "15:00"), not dates.
 */
export function getStayCheckInOutDates(item: ScheduleItem): {
  checkInDate: string | null;
  checkOutDate: string | null;
} {
  const details = item.stayDetails;
  const rawCheckIn = details?.checkInDate || details?.checkIn || '';
  const rawCheckOut = details?.checkOutDate || details?.checkOut || '';
  return {
    checkInDate: isValidIsoDate(rawCheckIn) ? rawCheckIn.trim() : null,
    checkOutDate: isValidIsoDate(rawCheckOut) ? rawCheckOut.trim() : null,
  };
}

/**
 * Picks the covering stay card for a given morning (`checkInDate < date && date <= checkOutDate`).
 * Requires type === 'stay', valid GPS coords, and valid ISO check-in / check-out dates.
 * On overlapping stays, the one with the latest checkInDate wins (tie-break by latest checkOutDate).
 */
export function pickCoveringStay(
  date: string,
  scheduleItems: ScheduleItem[]
): ScheduleItem | null {
  if (!isValidIsoDate(date) || !Array.isArray(scheduleItems)) return null;
  const targetDate = date.trim();

  let best: { item: ScheduleItem; checkInDate: string; checkOutDate: string } | null = null;

  for (const item of scheduleItems) {
    if (!item || item.type !== 'stay' || isBackupItem(item)) continue;
    if (!getValidItemCoords(item)) continue;
    const { checkInDate, checkOutDate } = getStayCheckInOutDates(item);
    if (!checkInDate || !checkOutDate) continue;
    if (checkInDate < targetDate && targetDate <= checkOutDate) {
      if (
        !best ||
        checkInDate > best.checkInDate ||
        (checkInDate === best.checkInDate && checkOutDate > best.checkOutDate)
      ) {
        best = { item, checkInDate, checkOutDate };
      }
    }
  }

  return best ? best.item : null;
}

/**
 * Lists all stay cards with valid coordinates, pinning the covering stay (if any) first.
 */
export function getLocatedStayOptions(
  scheduleItems: ScheduleItem[],
  date: string
): LocatedStayOption[] {
  if (!Array.isArray(scheduleItems)) return [];
  const suggested = pickCoveringStay(date, scheduleItems);
  const suggestedId = suggested ? String(suggested.id) : null;

  const list: LocatedStayOption[] = [];
  for (const item of scheduleItems) {
    if (!item || item.type !== 'stay' || isBackupItem(item)) continue;
    const coords = getValidItemCoords(item);
    if (!coords) continue;
    const { checkInDate, checkOutDate } = getStayCheckInOutDates(item);
    list.push({
      item,
      coords,
      checkInDate,
      checkOutDate,
      isSuggested: suggestedId !== null && String(item.id) === suggestedId,
    });
  }

  list.sort((a, b) => {
    if (a.isSuggested !== b.isSuggested) return a.isSuggested ? -1 : 1;
    const aDate = a.checkInDate || a.item.date || '';
    const bDate = b.checkInDate || b.item.date || '';
    return aDate.localeCompare(bDate);
  });

  return list;
}

function buildValidCoordsFromStrings(
  rawLat?: string,
  rawLng?: string
): ValidCoords | null {
  if (typeof rawLat !== 'string' || typeof rawLng !== 'string') return null;
  const latStr = rawLat.trim();
  const lngStr = rawLng.trim();
  if (!latStr || !lngStr) return null;
  const latNum = Number(latStr);
  const lngNum = Number(lngStr);
  const check = validateLatLng(latNum, lngNum);
  if (!check.ok) return null;
  return {
    lat: Number(check.lat),
    lng: Number(check.lng),
    latStr: check.lat,
    lngStr: check.lng,
  };
}

/**
 * Resolves the effective map-only starting point for a given trip day.
 */
export function resolveDayStart(
  day: TripDay | undefined | null,
  date: string,
  scheduleItems: ScheduleItem[]
): ResolvedDayStart | null {
  const mapStart = day?.mapStart;

  if (!mapStart) {
    const stay = pickCoveringStay(date, scheduleItems);
    if (!stay) return null;
    const coords = getValidItemCoords(stay);
    if (!coords) return null;
    return {
      source: 'auto-stay',
      name: stay.title?.trim() || '住宿',
      subtitle:
        stay.location && stay.location !== '未指定地點' ? stay.location : undefined,
      coords,
      stayItemId: String(stay.id),
    };
  }

  if (mapStart.mode === 'none') {
    return null;
  }

  if (mapStart.mode === 'stay') {
    if (!mapStart.stayItemId) return null;
    const stay = Array.isArray(scheduleItems)
      ? scheduleItems.find(
          (i) => i && i.type === 'stay' && !isBackupItem(i) && String(i.id) === String(mapStart.stayItemId)
        )
      : undefined;
    if (!stay) return null;
    const coords = getValidItemCoords(stay);
    if (!coords) return null;
    return {
      source: 'stay',
      name: stay.title?.trim() || '住宿',
      subtitle:
        stay.location && stay.location !== '未指定地點' ? stay.location : undefined,
      coords,
      stayItemId: String(stay.id),
      routeToFirst: mapStart.routeToFirst,
    };
  }

  if (mapStart.mode === 'custom') {
    const coords = buildValidCoordsFromStrings(mapStart.gps?.lat, mapStart.gps?.lng);
    if (!coords) return null;
    return {
      source: 'custom',
      name: mapStart.name?.trim() || '自訂起點',
      coords,
      routeToFirst: mapStart.routeToFirst,
    };
  }

  return null;
}

/**
 * Resolves the sanitized custom route from the day's start point to the first located station.
 * Returns null if routeToFirst is missing, targets a different station, or fails validation.
 */
export function resolveStartRoute(
  start: Pick<ResolvedDayStart, 'routeToFirst'> | null | undefined,
  firstStationId: string | null | undefined
): RouteLatLng[] | null {
  if (!start?.routeToFirst || !firstStationId) return null;
  if (String(start.routeToFirst.toId) !== String(firstStationId)) return null;
  const pts = sanitizeRoutePoints(start.routeToFirst.pts);
  return pts && pts.length > 0 ? pts : null;
}

/**
 * Finds all schedule items ordered before the first located station of the day.
 */
export function findBetweenForStart(
  allDaySorted: ScheduleItem[],
  firstStationId: string
): ScheduleItem[] {
  if (!Array.isArray(allDaySorted) || !firstStationId) return [];
  const idx = allDaySorted.findIndex((i) => String(i.id) === String(firstStationId));
  if (idx <= 0) return [];
  return allDaySorted.slice(0, idx);
}

/**
 * Builds a DayMapStart object for persisting a drawn route from the start point.
 * Promotes 'auto-stay' to an explicit { mode: 'stay', stayItemId, routeToFirst }.
 * Passing route = null removes only routeToFirst while preserving the start source.
 */
export function buildUpdatedDayMapStartRoute(
  currentMapStart: DayMapStart | undefined,
  resolvedStart: ResolvedDayStart,
  route: { toId: string; pts: Array<{ lat: number; lng: number }> } | null
): DayMapStart | null {
  const sanitized = route ? sanitizeRoutePoints(route.pts) : null;
  const validRoute =
    route && sanitized !== null && typeof route.toId === 'string' && route.toId.trim()
      ? { toId: String(route.toId), pts: sanitized }
      : undefined;

  if (!currentMapStart) {
    if (!validRoute) {
      // Nothing to clear on auto-stay without an explicit saved config
      return null;
    }
    if (resolvedStart.source === 'auto-stay' && resolvedStart.stayItemId) {
      return {
        mode: 'stay',
        stayItemId: resolvedStart.stayItemId,
        routeToFirst: validRoute,
      };
    }
    return null;
  }

  const next: DayMapStart = { ...currentMapStart };
  if (validRoute) {
    next.routeToFirst = validRoute;
  } else {
    delete next.routeToFirst;
  }
  return next;
}

/**
 * Strips routeToFirst when applying a start point source to other days.
 */
export function stripStartRoute(mapStart: DayMapStart): DayMapStart {
  if (!mapStart.routeToFirst) return { ...mapStart };
  const { routeToFirst: _omit, ...rest } = mapStart;
  return rest;
}

/**
 * Finds the map route segment corresponding to a day transit item (transport/flight).
 */
export function getTransportSegmentTarget(
  item: ScheduleItem,
  allDaySorted: ScheduleItem[],
  locatedStations: Array<DayStationEntry & { coords: ValidCoords }>,
  segments: StationSegmentRef[],
  startSegment?: StartSegmentRef | null
): TransportSegmentTargetResult {
  const idx = allDaySorted.findIndex((i) => String(i.id) === String(item.id));
  if (idx === -1) {
    return { ok: false, reason: '找不到這項交通在當日的順序' };
  }

  const locatedIndexById = new Map<string, number>();
  locatedStations.forEach((st, locIdx) => {
    locatedIndexById.set(String(st.item.id), locIdx);
  });

  let prev: { allIdx: number; locIdx: number; station: DayStationEntry & { coords: ValidCoords } } | null = null;
  let next: { allIdx: number; locIdx: number; station: DayStationEntry & { coords: ValidCoords } } | null = null;

  for (let i = idx - 1; i >= 0; i--) {
    const locIdx = locatedIndexById.get(String(allDaySorted[i].id));
    if (locIdx !== undefined) {
      prev = { allIdx: i, locIdx, station: locatedStations[locIdx] };
      break;
    }
  }

  for (let i = idx + 1; i < allDaySorted.length; i++) {
    const locIdx = locatedIndexById.get(String(allDaySorted[i].id));
    if (locIdx !== undefined) {
      next = { allIdx: i, locIdx, station: locatedStations[locIdx] };
      break;
    }
  }

  if (prev && next) {
    const seg = segments[prev.locIdx];
    if (!seg) {
      return { ok: false, reason: '目前找不到對應的站間路段' };
    }
    const between = allDaySorted.slice(prev.allIdx + 1, next.allIdx);
    const sharedTransitCount = between.filter(isTransitScheduleItem).length;
    return {
      ok: true,
      kind: 'station',
      segmentIndex: prev.locIdx,
      fromId: String(seg.from.item.id),
      toId: String(seg.to.item.id),
      label: `第 ${seg.from.dayNumber} 站 → 第 ${seg.to.dayNumber} 站`,
      sharedTransitCount,
      hasCustomRoute: seg.hasCustomRoute,
    };
  }

  if (!prev && next) {
    if (
      startSegment &&
      String(startSegment.toStationId) === String(next.station.item.id)
    ) {
      const beforeFirst = allDaySorted.slice(0, next.allIdx);
      const sharedTransitCount = beforeFirst.filter(isTransitScheduleItem).length;
      return {
        ok: true,
        kind: 'start',
        segmentIndex: -1,
        fromId: startSegment.fromId,
        toId: String(next.station.item.id),
        label: `出發點 → 第 ${next.station.dayNumber} 站`,
        sharedTransitCount,
        hasCustomRoute: startSegment.hasCustomRoute,
      };
    }
    return {
      ok: false,
      reason: '在第 1 站之前，設定當日出發點後才能畫出路線',
    };
  }

  if (prev && !next) {
    return {
      ok: false,
      reason: '之後沒有已定位的站點，無法形成路線',
    };
  }

  return {
    ok: false,
    reason: '前後沒有已定位的站點，請先為站點補上座標',
  };
}
