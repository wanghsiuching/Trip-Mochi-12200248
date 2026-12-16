import { describe, expect, it } from 'vitest';
import {
  getInitialShowPunchPreference,
  getRunDuration,
  MONKEY_RUN_SVG,
  MONKEY_VIEWBOX,
  PUNCH_STORAGE_KEY,
  saveShowPunchPreference,
} from './monkeyRun';

describe('monkeyRun', () => {
  it('MONKEY_RUN_SVG is static, safe, and uses pk prefix rather than mo prefix', () => {
    expect(MONKEY_VIEWBOX).toBe('0 0 200 150');
    expect(MONKEY_RUN_SVG.startsWith('<')).toBe(true);
    expect(MONKEY_RUN_SVG.toLowerCase()).not.toContain('<script');
    expect(MONKEY_RUN_SVG.toLowerCase()).not.toContain('onload');
    expect(MONKEY_RUN_SVG.toLowerCase()).not.toContain('onclick');
    expect(MONKEY_RUN_SVG).not.toContain('class="mo');
  });

  it('MONKEY_RUN_SVG has balanced <g> tags and no inner <svg> wrapper', () => {
    const openGroups = MONKEY_RUN_SVG.match(/<g\b/g)?.length ?? 0;
    const closeGroups = MONKEY_RUN_SVG.match(/<\/g>/g)?.length ?? 0;
    expect(openGroups).toBeGreaterThan(0);
    expect(openGroups).toBe(closeGroups);
    expect(MONKEY_RUN_SVG.toLowerCase()).not.toContain('<svg');
  });

  it('getRunDuration keeps constant speed regardless of lane width', () => {
    expect(getRunDuration(0)).toBe(5);
    expect(getRunDuration(275)).toBe(5);
    expect(getRunDuration(550)).toBe(10);
    expect(getRunDuration(1100)).toBe(20);
  });

  it('Punch visibility preference defaults to false and persists changes', () => {
    const map = new Map<string, string>();
    const memoryStorage = {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, val: string) => {
        map.set(key, val);
      },
    };

    expect(getInitialShowPunchPreference(memoryStorage)).toBe(false);

    saveShowPunchPreference(true, memoryStorage);
    expect(map.get(PUNCH_STORAGE_KEY)).toBe('true');
    expect(getInitialShowPunchPreference(memoryStorage)).toBe(true);

    saveShowPunchPreference(false, memoryStorage);
    expect(map.get(PUNCH_STORAGE_KEY)).toBe('false');
    expect(getInitialShowPunchPreference(memoryStorage)).toBe(false);
  });
});
