import { haversineDistanceKm } from '../../utils/geo';

export type ClusterPinKind = 'station' | 'start' | 'transport';

export interface ClusterPinInput {
  key: string;
  lat: number;
  lng: number;
  date: string;
  kind: ClusterPinKind;
}

export interface ProjectedPoint {
  x: number;
  y: number;
}

export interface PinCluster<T extends ClusterPinInput = ClusterPinInput> {
  key: string;
  members: T[];
  lat: number;
  lng: number;
  dayDates: string[];
  isSameDay: boolean;
  isIdentical: boolean;
}

export interface ClusterPinsOptions {
  isMaxZoom?: boolean;
  identicalThresholdMeters?: number;
}

export interface SpiderfyOffset {
  dx: number;
  dy: number;
  ring: 0 | 1;
}

export const DEFAULT_CLUSTER_RADIUS_PX = 34;
export const DEFAULT_IDENTICAL_THRESHOLD_METERS = 8;

function areAllMembersIdentical(
  members: readonly ClusterPinInput[],
  thresholdMeters: number
): boolean {
  if (members.length <= 1) return true;
  const thresholdKm = thresholdMeters / 1000;
  for (let i = 0; i < members.length; i++) {
    for (let j = i + 1; j < members.length; j++) {
      if (haversineDistanceKm(members[i], members[j]) >= thresholdKm) {
        return false;
      }
    }
  }
  return true;
}

function buildClusterKey(members: readonly ClusterPinInput[]): string {
  if (members.length === 1) return members[0].key;
  const sortedKeys = members.map((m) => m.key).sort();
  return `cluster:${sortedKeys.join('|')}`;
}

interface InternalCluster<T extends ClusterPinInput> {
  anchor: T;
  anchorPx: ProjectedPoint;
  members: T[];
}

/**
 * Deterministic world-pixel grid clustering for overview map pins.
 * - Uses fixed input order (by date, then node order) with zero randomness.
 * - Checks 3x3 neighboring grid cells (cell = radiusPx) so pins close across cell seams still merge.
 * - At max zoom (`isMaxZoom: true`), only coincident points (< 8 m apart) merge.
 */
export function clusterPins<T extends ClusterPinInput>(
  pins: readonly T[],
  project: (lat: number, lng: number) => ProjectedPoint,
  radiusPx: number = DEFAULT_CLUSTER_RADIUS_PX,
  options?: ClusterPinsOptions
): PinCluster<T>[] {
  if (pins.length === 0) return [];

  const isMaxZoom = Boolean(options?.isMaxZoom);
  const thresholdMeters = options?.identicalThresholdMeters ?? DEFAULT_IDENTICAL_THRESHOLD_METERS;
  const thresholdKm = thresholdMeters / 1000;
  const cellSize = Math.max(1, radiusPx);
  const radiusSq = radiusPx * radiusPx;

  const clusters: InternalCluster<T>[] = [];
  const grid = new Map<string, InternalCluster<T>[]>();

  for (const pin of pins) {
    const px = project(pin.lat, pin.lng);
    const gx = Math.floor(px.x / cellSize);
    const gy = Math.floor(px.y / cellSize);

    let matched: InternalCluster<T> | null = null;

    if (isMaxZoom) {
      // At max zoom, only merge pins strictly within identicalThresholdMeters
      for (const existing of clusters) {
        if (haversineDistanceKm(existing.anchor, pin) < thresholdKm) {
          matched = existing;
          break;
        }
      }
    } else {
      for (let dx = -1; dx <= 1 && !matched; dx++) {
        for (let dy = -1; dy <= 1 && !matched; dy++) {
          const bucket = grid.get(`${gx + dx},${gy + dy}`);
          if (!bucket) continue;
          for (const existing of bucket) {
            const distX = px.x - existing.anchorPx.x;
            const distY = px.y - existing.anchorPx.y;
            if (distX * distX + distY * distY <= radiusSq) {
              matched = existing;
              break;
            }
          }
        }
      }
    }

    if (matched) {
      matched.members.push(pin);
    } else {
      const created: InternalCluster<T> = {
        anchor: pin,
        anchorPx: px,
        members: [pin],
      };
      clusters.push(created);
      if (!isMaxZoom) {
        const cellKey = `${gx},${gy}`;
        let bucket = grid.get(cellKey);
        if (!bucket) {
          bucket = [];
          grid.set(cellKey, bucket);
        }
        bucket.push(created);
      }
    }
  }

  return clusters.map((c) => {
    let sumLat = 0;
    let sumLng = 0;
    const dayDates: string[] = [];
    const seenDates = new Set<string>();

    for (const m of c.members) {
      sumLat += m.lat;
      sumLng += m.lng;
      if (!seenDates.has(m.date)) {
        seenDates.add(m.date);
        dayDates.push(m.date);
      }
    }

    return {
      key: buildClusterKey(c.members),
      members: c.members,
      lat: sumLat / c.members.length,
      lng: sumLng / c.members.length,
      dayDates,
      isSameDay: dayDates.length === 1,
      isIdentical: areAllMembersIdentical(c.members, thresholdMeters),
    };
  });
}

/**
 * Computes pixel offsets around (0, 0) for spiderfying overlapping pins.
 * - `<= 8` items: single circle ring (min radius 40px, expands so pins don't overlap).
 * - `> 8` items: two concentric rings with generous spacing for 36px+ touch targets.
 */
export function computeSpiderfyOffsets(
  count: number,
  baseRadiusPx: number = 40
): SpiderfyOffset[] {
  if (count <= 0) return [];
  if (count === 1) return [{ dx: 0, dy: 0, ring: 0 }];

  const minChordPx = 42;
  const startAngle = -Math.PI / 2;

  if (count <= 8) {
    const radius = Math.max(baseRadiusPx, Math.ceil((count * minChordPx) / (2 * Math.PI)));
    return Array.from({ length: count }, (_, i) => {
      const angle = startAngle + (2 * Math.PI * i) / count;
      return {
        dx: Math.cos(angle) * radius,
        dy: Math.sin(angle) * radius,
        ring: 0 as const,
      };
    });
  }

  const innerCount = Math.min(6, Math.floor(count / 2));
  const outerCount = count - innerCount;
  const innerRadius = Math.max(
    baseRadiusPx + 6,
    Math.ceil((innerCount * minChordPx) / (2 * Math.PI))
  );
  const outerRadius = Math.max(
    innerRadius + 46,
    Math.ceil((outerCount * minChordPx) / (2 * Math.PI))
  );
  const outerOffset = Math.PI / outerCount;

  const offsets: SpiderfyOffset[] = [];
  for (let i = 0; i < innerCount; i++) {
    const angle = startAngle + (2 * Math.PI * i) / innerCount;
    offsets.push({
      dx: Math.cos(angle) * innerRadius,
      dy: Math.sin(angle) * innerRadius,
      ring: 0,
    });
  }
  for (let i = 0; i < outerCount; i++) {
    const angle = startAngle + outerOffset + (2 * Math.PI * i) / outerCount;
    offsets.push({
      dx: Math.cos(angle) * outerRadius,
      dy: Math.sin(angle) * outerRadius,
      ring: 1,
    });
  }
  return offsets;
}
