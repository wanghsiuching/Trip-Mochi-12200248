import {
  ROUTE_TRANSPORT_CONFIG,
  RouteTransportType,
  ScheduleItem,
  UniversalTransportType,
} from '../types';
import { sortScheduleItems } from '../services/tripService';

export const STATION_ITEM_TYPES = new Set<ScheduleItem['type']>(['spot', 'food', 'stay']);

export function isStationItem(item: Pick<ScheduleItem, 'type'> | null | undefined): boolean {
  return Boolean(item && STATION_ITEM_TYPES.has(item.type));
}

export function formatCoord6(value: number): string {
  return value.toFixed(6);
}

export type ParseGpsResult =
  | { ok: true; lat: string; lng: string; reason?: undefined; swappedSuggestion?: undefined }
  | { ok: false; lat?: undefined; lng?: undefined; reason: string; swappedSuggestion?: { lat: string; lng: string } };

const SHORT_MAPS_URL_RE = /(?:^|https?:\/\/|\/\/)(?:maps\.app\.goo\.gl|goo\.gl\/maps)(?:\/|\?|$)/i;
const SHORT_MAPS_HOST_RE = /\b(?:maps\.app\.goo\.gl|goo\.gl\/maps)\b/i;

export const SHORT_URL_ERROR_MESSAGE =
  '短網址無法解析，請先在瀏覽器開啟，複製網址列裡的長網址再貼上。';
export const SWAPPED_COORDS_PROMPT = '看起來經緯度填反了，要對調嗎？';

export function validateLatLng(rawLat: number, rawLng: number): ParseGpsResult {
  if (!Number.isFinite(rawLat) || !Number.isFinite(rawLng)) {
    return { ok: false, reason: '經緯度格式無效，請輸入有效數字。' };
  }

  if (rawLat === 0 && rawLng === 0) {
    return { ok: false, reason: '座標 (0, 0) 無效，請輸入正確的經緯度。' };
  }

  const latValid = rawLat >= -90 && rawLat <= 90;
  const lngValid = rawLng >= -180 && rawLng <= 180;

  if (latValid && lngValid) {
    return {
      ok: true,
      lat: formatCoord6(rawLat),
      lng: formatCoord6(rawLng),
    };
  }

  const swappedLatValid = rawLng >= -90 && rawLng <= 90;
  const swappedLngValid = rawLat >= -180 && rawLat <= 180;
  if (!latValid && swappedLatValid && swappedLngValid) {
    return {
      ok: false,
      reason: SWAPPED_COORDS_PROMPT,
      swappedSuggestion: {
        lat: formatCoord6(rawLng),
        lng: formatCoord6(rawLat),
      },
    };
  }

  return {
    ok: false,
    reason: '經緯度超出有效範圍（緯度須在 -90～90，經度須在 -180～180）。',
  };
}

function tryParseCoordPairFromText(segment: string): { lat: number; lng: number } | null {
  const trimmed = segment.trim();
  if (!trimmed) return null;
  const match = /^\(?\s*([+-]?\d+(?:\.\d+)?)\s*(?:,|，|\s)\s*([+-]?\d+(?:\.\d+)?)\s*\)?$/.exec(trimmed);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng };
}

function extractQueryCoordPair(rawUrl: string): { lat: number; lng: number } | null {
  const candidates: string[] = [];

  try {
    const parsed = new URL(rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`);
    const keys = ['q', 'query', 'll', 'destination', 'origin', 'sll', 'center'];
    for (const key of keys) {
      const v = parsed.searchParams.get(key);
      if (v) candidates.push(v);
    }
  } catch {
    // Fallback regex for partial URLs or query fragments
  }

  const regex = /(?:[?&])(?:q|query|ll|destination|origin)=([^&#]+)/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(rawUrl)) !== null) {
    try {
      candidates.push(decodeURIComponent(m[1].replace(/\+/g, ' ')));
    } catch {
      candidates.push(m[1]);
    }
  }

  for (const val of candidates) {
    const clean = val.trim().replace(/^loc:/i, '');
    const pairMatch = /([+-]?\d+(?:\.\d+)?)\s*(?:,|，|\s)\s*([+-]?\d+(?:\.\d+)?)/.exec(clean);
    if (pairMatch) {
      // Only treat query param as coordinates if the matched pair is essentially the coordinate value
      const prefix = clean.slice(0, pairMatch.index).trim();
      const suffix = clean.slice(pairMatch.index + pairMatch[0].length).trim();
      if (!prefix && (!suffix || /^[\s()]+$/.test(suffix))) {
        const lat = Number(pairMatch[1]);
        const lng = Number(pairMatch[2]);
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          return { lat, lng };
        }
      }
    }
  }

  return null;
}

/**
 * Parses Google Maps long URLs or plain lat/lng coordinate strings.
 * Priority: !3d!4d > @lat,lng > ?q=/query=/ll= > plain "lat, lng"
 * Short URLs (maps.app.goo.gl, goo.gl/maps) are rejected without network requests.
 */
export function parseGpsInput(text: string): ParseGpsResult {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (!trimmed) {
    return { ok: false, reason: '請輸入經緯度或 Google Maps 連結' };
  }

  if (SHORT_MAPS_URL_RE.test(trimmed) || SHORT_MAPS_HOST_RE.test(trimmed)) {
    return { ok: false, reason: SHORT_URL_ERROR_MESSAGE };
  }

  // Priority 1: !3d<lat>!4d<lng> (true pin position in Google Maps URLs)
  const pinMatches = Array.from(
    trimmed.matchAll(/!3d([+-]?\d+(?:\.\d+)?)!4d([+-]?\d+(?:\.\d+)?)/g)
  );
  if (pinMatches.length > 0) {
    const chosen = pinMatches[pinMatches.length - 1];
    return validateLatLng(Number(chosen[1]), Number(chosen[2]));
  }

  // Priority 2: @<lat>,<lng> (viewport center)
  const atMatch = /@([+-]?\d+(?:\.\d+)?),([+-]?\d+(?:\.\d+)?)/.exec(trimmed);
  if (atMatch) {
    return validateLatLng(Number(atMatch[1]), Number(atMatch[2]));
  }

  // Priority 3: ?q= / query= / ll=
  if (/[?&](?:q|query|ll|destination|origin)=/i.test(trimmed)) {
    const queryPair = extractQueryCoordPair(trimmed);
    if (queryPair) {
      return validateLatLng(queryPair.lat, queryPair.lng);
    }
  }

  // Priority 4: plain "lat, lng" (halfwidth comma, fullwidth comma, or whitespace)
  const plainPair = tryParseCoordPairFromText(trimmed);
  if (plainPair) {
    return validateLatLng(plainPair.lat, plainPair.lng);
  }

  return {
    ok: false,
    reason: '無法辨識座標，請輸入「緯度, 經度」或貼上包含座標的 Google Maps 長網址。',
  };
}

export interface ValidCoords {
  lat: number;
  lng: number;
  latStr: string;
  lngStr: string;
}

export function getValidItemCoords(
  item: Pick<ScheduleItem, 'gps'> | null | undefined
): ValidCoords | null {
  if (!item?.gps) return null;
  const latRaw = Number(String(item.gps.lat ?? '').trim());
  const lngRaw = Number(String(item.gps.lng ?? '').trim());
  if (!String(item.gps.lat ?? '').trim() || !String(item.gps.lng ?? '').trim()) return null;
  const check = validateLatLng(latRaw, lngRaw);
  if (!check.ok) return null;
  return {
    lat: Number(check.lat),
    lng: Number(check.lng),
    latStr: check.lat,
    lngStr: check.lng,
  };
}

const EARTH_RADIUS_KM = 6371;

export function haversineDistanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  if (a.lat === b.lat && a.lng === b.lng) return 0;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function formatStraightDistanceLabel(km: number): string {
  return `直線約 ${km.toFixed(1)} km`;
}

export function parseDurationMinutes(raw?: string): number | null {
  if (!raw || typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!text) return null;

  // Format: "1:30" or "01:45"
  const colonMatch = /^(\d{1,2}):(\d{1,2})$/.exec(text);
  if (colonMatch) {
    const h = Number(colonMatch[1]);
    const m = Number(colonMatch[2]);
    if (Number.isFinite(h) && Number.isFinite(m) && m < 60) {
      const total = h * 60 + m;
      return total > 0 ? total : null;
    }
  }

  // Format: "1h 45m", "1小時20分", "45 分鐘", "45m", "2hr"
  let totalMinutes = 0;
  let matchedAny = false;

  const hourMatch = /(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours|小時|時)/i.exec(text);
  if (hourMatch) {
    totalMinutes += Math.round(Number(hourMatch[1]) * 60);
    matchedAny = true;
  }

  const minMatch = /(\d+(?:\.\d+)?)\s*(?:m|min|mins|minute|minutes|分鐘|分)/i.exec(text);
  if (minMatch) {
    totalMinutes += Math.round(Number(minMatch[1]));
    matchedAny = true;
  }

  if (matchedAny) {
    return totalMinutes > 0 ? totalMinutes : null;
  }

  // Plain integer minutes e.g. "45"
  if (/^\d+$/.test(text)) {
    const val = Number(text);
    return val > 0 ? val : null;
  }

  return null;
}

function parseClockMinutes(timeStr?: string): number | null {
  if (!timeStr || typeof timeStr !== 'string') return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

function parseTransitLegMinutes(dep?: string, arr?: string): number | null {
  const start = parseClockMinutes(dep);
  const end = parseClockMinutes(arr);
  if (start === null || end === null) return null;
  const diff = end - start;
  if (diff <= 0) return null;
  return diff;
}

export interface SegmentTransitInfo {
  routeType: RouteTransportType;
  lineStyle: 'solid' | 'dashed';
  label: string;
  emoji: string;
  googleMode: 'walking' | 'driving' | 'transit';
  explicitMinutes: number | null;
  supportsEstimate: boolean;
  speedKmh: number | null;
  detourFactor: number;
}

function mapUniversalToRouteMeta(
  universalType?: UniversalTransportType | string
): Omit<SegmentTransitInfo, 'explicitMinutes'> {
  switch (universalType) {
    case 'walk': {
      const cfg = ROUTE_TRANSPORT_CONFIG.WALK;
      return {
        routeType: cfg.type,
        lineStyle: 'solid',
        label: cfg.label,
        emoji: cfg.emoji,
        googleMode: 'walking',
        supportsEstimate: true,
        speedKmh: 5,
        detourFactor: 1.3,
      };
    }
    case 'car':
    case 'rental_car':
    case 'taxi': {
      const cfg = ROUTE_TRANSPORT_CONFIG.CAR;
      return {
        routeType: cfg.type,
        lineStyle: 'solid',
        label: '開車/自駕',
        emoji: cfg.emoji,
        googleMode: 'driving',
        supportsEstimate: true,
        speedKmh: 40,
        detourFactor: 1.3,
      };
    }
    case 'bus':
    case 'shuttle': {
      const cfg = ROUTE_TRANSPORT_CONFIG.BUS;
      return {
        routeType: cfg.type,
        lineStyle: 'dashed',
        label: cfg.label,
        emoji: cfg.emoji,
        googleMode: 'transit',
        supportsEstimate: true,
        speedKmh: 40,
        detourFactor: 1.3,
      };
    }
    case 'subway': {
      const cfg = ROUTE_TRANSPORT_CONFIG.SUBWAY;
      return {
        routeType: cfg.type,
        lineStyle: 'dashed',
        label: cfg.label,
        emoji: cfg.emoji,
        googleMode: 'transit',
        supportsEstimate: true,
        speedKmh: 60,
        detourFactor: 1,
      };
    }
    case 'high_speed':
    case 'train': {
      const cfg = ROUTE_TRANSPORT_CONFIG.TRAIN;
      return {
        routeType: cfg.type,
        lineStyle: 'dashed',
        label: universalType === 'high_speed' ? '高鐵/特急' : cfg.label,
        emoji: universalType === 'high_speed' ? '🚄' : cfg.emoji,
        googleMode: 'transit',
        supportsEstimate: true,
        speedKmh: 60,
        detourFactor: 1,
      };
    }
    case 'cable_car': {
      const cfg = ROUTE_TRANSPORT_CONFIG.OTHER;
      return {
        routeType: cfg.type,
        lineStyle: 'dashed',
        label: '纜車',
        emoji: '🚡',
        googleMode: 'transit',
        supportsEstimate: false,
        speedKmh: null,
        detourFactor: 1,
      };
    }
    case 'boat':
    case 'ferry': {
      const cfg = ROUTE_TRANSPORT_CONFIG.FERRY;
      return {
        routeType: cfg.type,
        lineStyle: 'dashed',
        label: cfg.label,
        emoji: cfg.emoji,
        googleMode: 'transit',
        supportsEstimate: false,
        speedKmh: null,
        detourFactor: 1,
      };
    }
    case 'flight': {
      const cfg = ROUTE_TRANSPORT_CONFIG.FLIGHT;
      return {
        routeType: cfg.type,
        lineStyle: 'dashed',
        label: cfg.label,
        emoji: cfg.emoji,
        googleMode: 'transit',
        supportsEstimate: false,
        speedKmh: null,
        detourFactor: 1,
      };
    }
    default: {
      const cfg = ROUTE_TRANSPORT_CONFIG.WALK;
      return {
        routeType: cfg.type,
        lineStyle: 'solid',
        label: cfg.label,
        emoji: cfg.emoji,
        googleMode: 'walking',
        supportsEstimate: true,
        speedKmh: 5,
        detourFactor: 1.3,
      };
    }
  }
}

export function resolveSegmentTransit(betweenItems: ScheduleItem[]): SegmentTransitInfo {
  const relevant = betweenItems.filter(
    (item) => item.type === 'transport' || item.type === 'flight'
  );

  if (relevant.length === 0) {
    return {
      ...mapUniversalToRouteMeta('walk'),
      explicitMinutes: null,
    };
  }

  let explicitMinutesSum = 0;
  let hasAnyExplicitMinutes = false;
  let primaryUniversalType: UniversalTransportType | string | undefined;

  for (const item of relevant) {
    if (item.type === 'flight') {
      if (!primaryUniversalType) primaryUniversalType = 'flight';
      const flightMins = parseDurationMinutes(item.flightDetails?.flightDuration);
      if (flightMins !== null) {
        explicitMinutesSum += flightMins;
        hasAnyExplicitMinutes = true;
      }
      continue;
    }

    if (item.carRental?.hasRental) {
      if (!primaryUniversalType) primaryUniversalType = 'car';
      continue;
    }

    const legs = item.transitDetails?.legs;
    if (Array.isArray(legs) && legs.length > 0) {
      for (const leg of legs) {
        if (!primaryUniversalType && leg?.transportType) {
          primaryUniversalType = leg.transportType;
        }
        const legDur =
          parseDurationMinutes(leg?.duration) ??
          parseTransitLegMinutes(leg?.departureTime, leg?.arrivalTime);
        if (legDur !== null) {
          explicitMinutesSum += legDur;
          hasAnyExplicitMinutes = true;
        }
      }
    }
  }

  const meta = mapUniversalToRouteMeta(primaryUniversalType);
  return {
    ...meta,
    explicitMinutes: hasAnyExplicitMinutes ? explicitMinutesSum : null,
  };
}

export interface SegmentTravelEstimate extends SegmentTransitInfo {
  distanceKm: number;
  minutes: number | null;
  isEstimated: boolean;
}

export function estimateSegmentTravel(
  distanceKm: number,
  betweenItems: ScheduleItem[]
): SegmentTravelEstimate {
  const transit = resolveSegmentTransit(betweenItems);

  if (transit.explicitMinutes !== null) {
    return {
      ...transit,
      distanceKm,
      minutes: transit.explicitMinutes,
      isEstimated: false,
    };
  }

  if (transit.supportsEstimate && transit.speedKmh) {
    const rawHours = (distanceKm * transit.detourFactor) / transit.speedKmh;
    const rounded = distanceKm <= 0 ? 0 : Math.max(1, Math.round(rawHours * 60));
    return {
      ...transit,
      distanceKm,
      minutes: rounded,
      isEstimated: true,
    };
  }

  return {
    ...transit,
    distanceKm,
    minutes: null,
    isEstimated: false,
  };
}

export function formatTravelDuration(minutes: number | null, isEstimated: boolean): string {
  if (minutes === null) return '—';
  const rounded = Math.max(0, Math.round(minutes));
  const timeText =
    rounded >= 60
      ? `${Math.floor(rounded / 60)} 時 ${rounded % 60} 分`.replace(' 0 分', '')
      : `${rounded} 分`;
  return isEstimated ? `約 ${timeText}（估算）` : `約 ${timeText}`;
}

export interface DayStationEntry {
  item: ScheduleItem;
  dayNumber: number; // 1-based station order within the day
  coords: ValidCoords | null;
}

export interface DayStationsSummary {
  allDaySorted: ScheduleItem[];
  stations: DayStationEntry[];
  locatedStations: Array<DayStationEntry & { coords: ValidCoords }>;
  unlocatedStations: DayStationEntry[];
}

export function extractDayStations(
  dayItems: ScheduleItem[],
  scheduleOrder?: string[]
): DayStationsSummary {
  const allDaySorted = sortScheduleItems(dayItems, scheduleOrder);
  const stations: DayStationEntry[] = [];
  let stationCounter = 0;

  for (const item of allDaySorted) {
    if (!isStationItem(item)) continue;
    stationCounter += 1;
    stations.push({
      item,
      dayNumber: stationCounter,
      coords: getValidItemCoords(item),
    });
  }

  const locatedStations = stations.filter(
    (entry): entry is DayStationEntry & { coords: ValidCoords } => entry.coords !== null
  );
  const unlocatedStations = stations.filter((entry) => entry.coords === null);

  return {
    allDaySorted,
    stations,
    locatedStations,
    unlocatedStations,
  };
}

export function findBetweenScheduleItems(
  allDaySorted: ScheduleItem[],
  fromItemId: string,
  toItemId: string
): ScheduleItem[] {
  const fromIdx = allDaySorted.findIndex((i) => String(i.id) === String(fromItemId));
  const toIdx = allDaySorted.findIndex((i) => String(i.id) === String(toItemId));
  if (fromIdx === -1 || toIdx === -1 || toIdx <= fromIdx + 1) {
    return [];
  }
  return allDaySorted.slice(fromIdx + 1, toIdx);
}

export function buildGoogleMapsPlaceUrl(lat: string | number, lng: string | number): string {
  const latStr = typeof lat === 'number' ? formatCoord6(lat) : lat;
  const lngStr = typeof lng === 'number' ? formatCoord6(lng) : lng;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${latStr},${lngStr}`)}`;
}

export function buildGoogleMapsDirectionsUrl(
  from: { lat: number | string; lng: number | string },
  to: { lat: number | string; lng: number | string },
  travelMode: 'walking' | 'driving' | 'transit' = 'walking'
): string {
  const origin = `${typeof from.lat === 'number' ? formatCoord6(from.lat) : from.lat},${
    typeof from.lng === 'number' ? formatCoord6(from.lng) : from.lng
  }`;
  const dest = `${typeof to.lat === 'number' ? formatCoord6(to.lat) : to.lat},${
    typeof to.lng === 'number' ? formatCoord6(to.lng) : to.lng
  }`;
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(dest)}&travelmode=${travelMode}`;
}

const ALLOWED_GOOGLE_MAP_HOSTS = new Set([
  'www.google.com',
  'google.com',
  'maps.google.com',
  'maps.app.goo.gl',
]);

export function sanitizeGoogleMapUrl(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (!ALLOWED_GOOGLE_MAP_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export interface RouteNavigationSegment<T> {
  segmentIndex: number;
  startPosition: number; // 1-based station index
  endPosition: number;   // 1-based station index
  label: string;
  stations: T[];
  url: string;
}

/**
 * Splits a day's located stations into Google Maps navigation URLs.
 * Mobile (pointer: coarse): max 5 stations (origin + 3 waypoints + destination).
 * Desktop: max 11 stations (origin + 9 waypoints + destination).
 * Consecutive segments overlap by 1 station (end of prev = start of next).
 */
export function buildRouteNavigationSegments<T extends { lat: number; lng: number }>(
  stations: T[],
  isMobilePointer: boolean,
  travelMode: 'walking' | 'driving' | 'transit' = 'walking'
): RouteNavigationSegment<T>[] {
  if (!Array.isArray(stations) || stations.length < 2) {
    return [];
  }

  const maxPerSegment = isMobilePointer ? 5 : 11;
  const step = maxPerSegment - 1;
  const rawChunks: Array<{ startIdx: number; endIdx: number }> = [];

  let startIdx = 0;
  while (startIdx < stations.length - 1) {
    const endIdx = Math.min(stations.length - 1, startIdx + step);
    rawChunks.push({ startIdx, endIdx });
    if (endIdx === stations.length - 1) break;
    startIdx = endIdx;
  }

  const singleSegment = rawChunks.length === 1;

  return rawChunks.map(({ startIdx: sIdx, endIdx: eIdx }, idx) => {
    const slice = stations.slice(sIdx, eIdx + 1);
    const origin = slice[0];
    const dest = slice[slice.length - 1];
    const waypoints = slice.slice(1, -1);

    const originStr = `${formatCoord6(origin.lat)},${formatCoord6(origin.lng)}`;
    const destStr = `${formatCoord6(dest.lat)},${formatCoord6(dest.lng)}`;
    let url = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(originStr)}&destination=${encodeURIComponent(destStr)}&travelmode=${travelMode}`;
    if (waypoints.length > 0) {
      const wpStr = waypoints
        .map((w) => `${formatCoord6(w.lat)},${formatCoord6(w.lng)}`)
        .join('|');
      url += `&waypoints=${encodeURIComponent(wpStr)}`;
    }

    const startPosition = sIdx + 1;
    const endPosition = eIdx + 1;
    const label = singleSegment
      ? '整天路線導航'
      : `第 ${startPosition}–${endPosition} 站`;

    return {
      segmentIndex: idx,
      startPosition,
      endPosition,
      label,
      stations: slice,
      url,
    };
  });
}
