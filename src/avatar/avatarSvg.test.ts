import { describe, it, expect } from 'vitest';
import {
  AVATAR_COUNT,
  AVATAR_STYLES,
  avatarId,
  parseAvatarId,
  avatarSvg,
  defaultAvatarId,
} from './avatarSvg';

describe('avatarSvg', () => {
  it('avatarId and parseAvatarId are inverses for all styles and indices', () => {
    for (const styleDef of AVATAR_STYLES) {
      for (let i = 0; i < AVATAR_COUNT; i++) {
        const id = avatarId(styleDef.id, i);
        expect(parseAvatarId(id)).toEqual({ style: styleDef.id, index: i });
      }
    }
  });

  it('parseAvatarId returns null for invalid inputs', () => {
    expect(parseAvatarId('mini-00')).toBeNull();
    expect(parseAvatarId('mini-49')).toBeNull();
    expect(parseAvatarId('abc')).toBeNull();
    expect(parseAvatarId(null)).toBeNull();
  });

  it('generates valid SVG strings starting with "<svg" and without "undefined" or "NaN"', () => {
    for (const styleDef of AVATAR_STYLES) {
      for (let i = 0; i < AVATAR_COUNT; i++) {
        const svg = avatarSvg(styleDef.id, i);
        expect(svg.startsWith('<svg')).toBe(true);
        expect(svg).not.toContain('undefined');
        expect(svg).not.toContain('NaN');
      }
    }
  });

  it('defaultAvatarId is deterministic for the same seed', () => {
    const first = defaultAvatarId('小明');
    const second = defaultAvatarId('小明');
    const third = defaultAvatarId('TripMochi');
    expect(first).toBe(second);
    expect(defaultAvatarId('TripMochi')).toBe(third);
    expect(parseAvatarId(first)).not.toBeNull();
  });
});
