import { describe, expect, it } from 'vitest';
import {
  MOCHI_VARIANTS,
  formatMochiDayIcon,
  getMochiVariantLabel,
  getPlainTextDayIcon,
  parseMochiDayIcon,
} from './dayIcon';

describe('dayIcon helpers', () => {
  it('lists all 12 Mochi variants', () => {
    expect(MOCHI_VARIANTS).toHaveLength(12);
    const variants = MOCHI_VARIANTS.map((v) => v.variant);
    expect(variants).toEqual([
      'idle',
      'happy',
      'sleepy',
      'loading',
      'hello',
      'travel',
      'eat',
      'celebrate',
      'think',
      'surprised',
      'sad',
      'search',
    ]);
  });

  it('round-trips encoded mochi day icons and rejects unknown values', () => {
    for (const item of MOCHI_VARIANTS) {
      const encoded = formatMochiDayIcon(item.variant);
      expect(encoded).toBe(`mochi:${item.variant}`);
      expect(parseMochiDayIcon(encoded)).toBe(item.variant);
      expect(getMochiVariantLabel(item.variant)).toBe(item.label);
    }

    expect(parseMochiDayIcon('🍎')).toBeNull();
    expect(parseMochiDayIcon('mochi:unknown')).toBeNull();
    expect(parseMochiDayIcon('')).toBeNull();
    expect(parseMochiDayIcon(null)).toBeNull();
  });

  it('maps mochi icons to clean plain text emoji while preserving fruit emojis', () => {
    expect(getPlainTextDayIcon('mochi:travel')).toBe('🍡');
    expect(getPlainTextDayIcon('🥐')).toBe('🥐');
    expect(getPlainTextDayIcon('', '📍')).toBe('📍');
  });
});
