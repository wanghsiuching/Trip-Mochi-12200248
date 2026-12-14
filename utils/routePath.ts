import type { ScheduleItem } from '../types';
import { haversineDistanceKm } from './geo';

export interface RouteLatLng {
  lat: number;
  lng: number;
}

export const MAX_ROUTE_POINTS = 80;

export function roundCoord6Number(value: number): number {
  const rounded = Number(value.toFixed(6));
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function sanitizeRoutePoints(input: unknown): RouteLatLng[] | null {
  if (!Array.isArray(input)) return null;
  if (input.length > MAX_ROUTE_POINTS) return null;

  const clean: RouteLatLng[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') return null;
    const { lat, lng } = raw as { lat?: unknown; lng?: unknown };
    if (typeof lat !== 'number' || typeof lng !== 'number') return null;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
    if (lat === 0 && lng === 0) return null;

    const rLat = roundCoord6Number(lat);
    const rLng = roundCoord6Number(lng);
    if (rLat === 0 && rLng === 0) return null;

    clean.push({ lat: rLat, lng: rLng });
  }

  return clean;
}

export function routeLengthKm(
  from: RouteLatLng,
  pts: readonly RouteLatLng[],
  to: RouteLatLng
): number {
  if (!Array.isArray(pts) || pts.length === 0) {
    return haversineDistanceKm(from, to);
  }

  let total = 0;
  let prev = from;
  for (const pt of pts) {
    total += haversineDistanceKm(prev, pt);
    prev = pt;
  }
  total += haversineDistanceKm(prev, to);
  return total;
}

export function insertPoint(
  pts: readonly RouteLatLng[],
  index: number,
  p: RouteLatLng
): RouteLatLng[] {
  if (!Number.isInteger(index) || index < 0 || index > pts.length) {
    return [...pts];
  }
  const cleanPoint: RouteLatLng = {
    lat: roundCoord6Number(p.lat),
    lng: roundCoord6Number(p.lng),
  };
  return [...pts.slice(0, index), cleanPoint, ...pts.slice(index)];
}

export function movePoint(
  pts: readonly RouteLatLng[],
  index: number,
  p: RouteLatLng
): RouteLatLng[] {
  if (!Number.isInteger(index) || index < 0 || index >= pts.length) {
    return [...pts];
  }
  const cleanPoint: RouteLatLng = {
    lat: roundCoord6Number(p.lat),
    lng: roundCoord6Number(p.lng),
  };
  return pts.map((item, i) => (i === index ? cleanPoint : item));
}

export function removePoint(pts: readonly RouteLatLng[], index: number): RouteLatLng[] {
  if (!Number.isInteger(index) || index < 0 || index >= pts.length) {
    return [...pts];
  }
  return [...pts.slice(0, index), ...pts.slice(index + 1)];
}

export function resolveRouteForSegment(
  fromItem: Pick<ScheduleItem, 'routeToNext'> | null | undefined,
  toItem: Pick<ScheduleItem, 'id'> | null | undefined
): RouteLatLng[] | null {
  if (!fromItem?.routeToNext || !toItem?.id) return null;
  const route = fromItem.routeToNext;
  if (typeof route.toId !== 'string' || String(route.toId) !== String(toItem.id)) {
    return null;
  }
  const pts = sanitizeRoutePoints(route.pts);
  if (!pts || pts.length === 0) return null;
  return pts;
}
