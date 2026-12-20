export interface SnapCandidate {
  key: string;
  label: string;
  lat: number;
  lng: number;
}

export interface SnapProjectedPoint {
  x: number;
  y: number;
}

export interface SnapTargetResult<T extends SnapCandidate = SnapCandidate> {
  candidate: T;
  distancePx: number;
}

export const DEFAULT_SNAP_THRESHOLD_PX = 24;

/**
 * Finds the nearest pin candidate within `thresholdPx` in screen/container pixels.
 * Uses Euclidean distance in pixel space so snapping feels consistent at every zoom level.
 */
export function findSnapTarget<T extends SnapCandidate>(
  clickPx: SnapProjectedPoint,
  candidates: readonly T[],
  project: (lat: number, lng: number) => SnapProjectedPoint,
  thresholdPx: number = DEFAULT_SNAP_THRESHOLD_PX
): SnapTargetResult<T> | null {
  if (!candidates || candidates.length === 0) return null;
  if (!Number.isFinite(clickPx.x) || !Number.isFinite(clickPx.y)) return null;
  const maxDist = Math.max(0, thresholdPx);

  let best: SnapTargetResult<T> | null = null;
  for (const candidate of candidates) {
    const pt = project(candidate.lat, candidate.lng);
    if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
    const dist = Math.hypot(pt.x - clickPx.x, pt.y - clickPx.y);
    if (dist <= maxDist) {
      if (!best || dist < best.distancePx) {
        best = { candidate, distancePx: dist };
      }
    }
  }

  return best;
}
