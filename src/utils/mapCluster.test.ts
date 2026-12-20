import { describe, expect, it } from 'vitest';
import { clusterPins, computeSpiderfyOffsets, type ClusterPinInput } from './mapCluster';

function makeProjector(scale = 10000) {
  return (lat: number, lng: number) => ({
    x: lng * scale,
    y: -lat * scale,
  });
}

function makePin(
  key: string,
  lat: number,
  lng: number,
  date = '2026-10-15',
  kind: ClusterPinInput['kind'] = 'station'
): ClusterPinInput {
  return { key, lat, lng, date, kind };
}

describe('clusterPins', () => {
  it('returns empty array for empty input', () => {
    expect(clusterPins([], makeProjector())).toEqual([]);
  });

  it('keeps far-apart pins in separate singleton clusters', () => {
    const pins = [
      makePin('a', 48.0794, 7.3585, '2026-10-15'),
      makePin('b', 47.5596, 7.5886, '2026-10-15'),
    ];
    const clusters = clusterPins(pins, makeProjector(1000), 34);
    expect(clusters).toHaveLength(2);
    expect(clusters[0].members.map((m) => m.key)).toEqual(['a']);
    expect(clusters[1].members.map((m) => m.key)).toEqual(['b']);
    expect(clusters[0].isSameDay).toBe(true);
    expect(clusters[0].isIdentical).toBe(true);
  });

  it('merges nearby pins across cell borders and distinguishes same-day vs cross-day', () => {
    // 1 px per 0.001 deg -> x = 33 and x = 35 fall in different 34px cells but are only 2px apart
    const project = (lat: number, lng: number) => ({ x: lng, y: lat });
    const pins = [
      makePin('p1', 10, 33, '2026-10-15'),
      makePin('p2', 10, 35, '2026-10-16'),
    ];
    const clusters = clusterPins(pins, project, 34);
    expect(clusters).toHaveLength(1);
    expect(clusters[0].members).toHaveLength(2);
    expect(clusters[0].isSameDay).toBe(false);
    expect(clusters[0].dayDates).toEqual(['2026-10-15', '2026-10-16']);
    expect(clusters[0].isIdentical).toBe(false);
    expect(clusters[0].lat).toBeCloseTo(10, 6);
    expect(clusters[0].lng).toBeCloseTo(34, 6);
  });

  it('marks coincident points within 8m as isIdentical', () => {
    const pins = [
      makePin('a', 48.0794, 7.3585, '2026-10-15'),
      makePin('b', 48.07942, 7.35852, '2026-10-15'), // ~2.7m apart
    ];
    const clusters = clusterPins(pins, makeProjector(100000), 34);
    expect(clusters).toHaveLength(1);
    expect(clusters[0].isIdentical).toBe(true);
    expect(clusters[0].isSameDay).toBe(true);
  });

  it('produces identical deterministic output on repeated calls', () => {
    const pins = [
      makePin('c', 48.0794, 7.3585, '2026-10-15'),
      makePin('a', 48.07941, 7.35851, '2026-10-16'),
      makePin('b', 48.1000, 7.3600, '2026-10-15'),
    ];
    const project = makeProjector(100000);
    const first = clusterPins(pins, project, 34);
    const second = clusterPins(pins, project, 34);
    expect(first).toEqual(second);
  });

  it('at maxZoom only merges identical (< 8m) points', () => {
    const pins = [
      makePin('a', 48.0794, 7.3585, '2026-10-15'),
      makePin('b', 48.07942, 7.35852, '2026-10-15'), // ~2.7m apart -> merge
      makePin('c', 48.0796, 7.3585, '2026-10-15'), // ~22m apart -> separate even if close in px
    ];
    const clusters = clusterPins(pins, () => ({ x: 10, y: 10 }), 34, { isMaxZoom: true });
    expect(clusters).toHaveLength(2);
    expect(clusters[0].members.map((m) => m.key)).toEqual(['a', 'b']);
    expect(clusters[0].isIdentical).toBe(true);
    expect(clusters[1].members.map((m) => m.key)).toEqual(['c']);
  });
});

describe('computeSpiderfyOffsets', () => {
  it('places <= 8 pins on a single non-overlapping ring', () => {
    const offsets = computeSpiderfyOffsets(6, 40);
    expect(offsets).toHaveLength(6);
    expect(offsets.every((o) => o.ring === 0)).toBe(true);
    for (let i = 0; i < offsets.length; i++) {
      const next = offsets[(i + 1) % offsets.length];
      const dist = Math.hypot(offsets[i].dx - next.dx, offsets[i].dy - next.dy);
      expect(dist).toBeGreaterThanOrEqual(38);
    }
  });

  it('uses two concentric rings with spacing when > 8 pins', () => {
    const offsets = computeSpiderfyOffsets(12, 40);
    expect(offsets).toHaveLength(12);
    expect(offsets.some((o) => o.ring === 0)).toBe(true);
    expect(offsets.some((o) => o.ring === 1)).toBe(true);

    for (let i = 0; i < offsets.length; i++) {
      for (let j = i + 1; j < offsets.length; j++) {
        const dist = Math.hypot(offsets[i].dx - offsets[j].dx, offsets[i].dy - offsets[j].dy);
        expect(dist).toBeGreaterThanOrEqual(38);
      }
    }
  });
});
