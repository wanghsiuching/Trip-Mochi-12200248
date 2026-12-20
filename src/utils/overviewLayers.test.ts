import { describe, expect, it } from 'vitest';
import {
  buildColorGroups,
  colorGroupState,
  hideAll,
  showAll,
  showOnly,
  toggleColorGroup,
  toggleDate,
} from './overviewLayers';

describe('overviewLayers', () => {
  const ALL_DATES = ['2026-10-14', '2026-10-15', '2026-10-16', '2026-10-17'];

  it('toggles a single date without mutating the input set', () => {
    const initial = new Set<string>();
    const afterHide = toggleDate(initial, '2026-10-15');
    expect(initial.size).toBe(0);
    expect(afterHide.has('2026-10-15')).toBe(true);

    const afterShow = toggleDate(afterHide, '2026-10-15');
    expect(afterHide.has('2026-10-15')).toBe(true);
    expect(afterShow.has('2026-10-15')).toBe(false);
  });

  it('reports colorGroupState accurately for all, some, and none', () => {
    const groupDates = ['2026-10-14', '2026-10-16'];
    expect(colorGroupState(new Set(), groupDates)).toBe('all');
    expect(colorGroupState(new Set(['2026-10-14']), groupDates)).toBe('some');
    expect(colorGroupState(new Set(['2026-10-14', '2026-10-16']), groupDates)).toBe('none');
    expect(colorGroupState(new Set(), [])).toBe('none');
  });

  it('toggles color group: any visible hides all; all hidden shows all', () => {
    const groupDates = ['2026-10-14', '2026-10-16'];
    const otherDate = '2026-10-15';

    // all -> none
    const hiddenAll = toggleColorGroup(new Set(), groupDates);
    expect(hiddenAll.has('2026-10-14')).toBe(true);
    expect(hiddenAll.has('2026-10-16')).toBe(true);
    expect(hiddenAll.has(otherDate)).toBe(false);

    // some -> none (leaves other colors alone)
    const partial = new Set(['2026-10-14', otherDate]);
    const fromSome = toggleColorGroup(partial, groupDates);
    expect(fromSome.has('2026-10-14')).toBe(true);
    expect(fromSome.has('2026-10-16')).toBe(true);
    expect(fromSome.has(otherDate)).toBe(true);

    // none -> all (leaves other colors alone)
    const fromNone = toggleColorGroup(fromSome, groupDates);
    expect(fromNone.has('2026-10-14')).toBe(false);
    expect(fromNone.has('2026-10-16')).toBe(false);
    expect(fromNone.has(otherDate)).toBe(true);
  });

  it('showOnly hides every date except the target', () => {
    const hidden = showOnly(ALL_DATES, '2026-10-15');
    expect(hidden.has('2026-10-15')).toBe(false);
    expect(hidden.has('2026-10-14')).toBe(true);
    expect(hidden.has('2026-10-16')).toBe(true);
    expect(hidden.has('2026-10-17')).toBe(true);
  });

  it('hideAll and showAll work properly and showAll clears focusDate', () => {
    const hidden = hideAll(ALL_DATES);
    expect(hidden.size).toBe(ALL_DATES.length);
    for (const d of ALL_DATES) {
      expect(hidden.has(d)).toBe(true);
    }

    const reset = showAll();
    expect(reset.hiddenDates.size).toBe(0);
    expect(reset.focusDate).toBeNull();
  });

  it('buildColorGroups preserves color order and calculates states', () => {
    const groups = buildColorGroups(
      [
        { date: '2026-10-14', color: '#47634F' },
        { date: '2026-10-15', color: '#D97757' },
        { date: '2026-10-16', color: '#47634F' },
        { date: '2026-10-17', color: '#D97757' },
      ],
      new Set(['2026-10-16', '2026-10-15', '2026-10-17'])
    );
    expect(groups).toEqual([
      {
        color: '#47634F',
        dates: ['2026-10-14', '2026-10-16'],
        count: 2,
        state: 'some',
      },
      {
        color: '#D97757',
        dates: ['2026-10-15', '2026-10-17'],
        count: 2,
        state: 'none',
      },
    ]);
  });
});
