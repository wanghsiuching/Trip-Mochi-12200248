import { describe, expect, it } from 'vitest';
import { findSnapTarget, type SnapCandidate } from './snapToPin';

const identityProject = (lat: number, lng: number) => ({ x: lng, y: lat });

function makeCand(key: string, label: string, x: number, y: number): SnapCandidate {
  return { key, label, lat: y, lng: x };
}

describe('findSnapTarget', () => {
  it('returns null when candidates are empty', () => {
    expect(findSnapTarget({ x: 100, y: 100 }, [], identityProject, 24)).toBeNull();
  });

  it('snaps at 23px and 24px, does not snap at 25px', () => {
    const cand = makeCand('p1', '第 2 站 測試', 100, 100);

    const hit23 = findSnapTarget({ x: 123, y: 100 }, [cand], identityProject, 24);
    expect(hit23).not.toBeNull();
    expect(hit23?.candidate.key).toBe('p1');
    expect(hit23?.distancePx).toBeCloseTo(23, 6);

    const hit24 = findSnapTarget({ x: 124, y: 100 }, [cand], identityProject, 24);
    expect(hit24).not.toBeNull();
    expect(hit24?.distancePx).toBeCloseTo(24, 6);

    const miss25 = findSnapTarget({ x: 125, y: 100 }, [cand], identityProject, 24);
    expect(miss25).toBeNull();
  });

  it('returns the closest candidate when multiple candidates fall within threshold', () => {
    const c1 = makeCand('far', '較遠站', 120, 100); // 20px away
    const c2 = makeCand('near', '較近站', 108, 106); // 10px away
    const c3 = makeCand('outside', '超出門檻', 130, 100); // 30px away

    const result = findSnapTarget({ x: 100, y: 100 }, [c1, c2, c3], identityProject, 24);
    expect(result).not.toBeNull();
    expect(result?.candidate.key).toBe('near');
    expect(result?.distancePx).toBeCloseTo(10, 6);
  });
});
