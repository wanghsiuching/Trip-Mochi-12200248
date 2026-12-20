export type ColorGroupState = 'all' | 'some' | 'none';

export interface OverviewColorGroup {
  color: string;
  dates: string[];
  count: number;
  state: ColorGroupState;
}

export function toggleDate(hidden: ReadonlySet<string>, date: string): Set<string> {
  const next = new Set(hidden);
  if (next.has(date)) {
    next.delete(date);
  } else {
    next.add(date);
  }
  return next;
}

export function colorGroupState(
  hidden: ReadonlySet<string>,
  dates: readonly string[]
): ColorGroupState {
  if (dates.length === 0) return 'none';
  let visibleCount = 0;
  for (const date of dates) {
    if (!hidden.has(date)) visibleCount += 1;
  }
  if (visibleCount === 0) return 'none';
  if (visibleCount === dates.length) return 'all';
  return 'some';
}

export function toggleColorGroup(
  hidden: ReadonlySet<string>,
  dates: readonly string[]
): Set<string> {
  const next = new Set(hidden);
  if (dates.length === 0) return next;
  const state = colorGroupState(hidden, dates);
  if (state === 'none') {
    for (const date of dates) {
      next.delete(date);
    }
  } else {
    for (const date of dates) {
      next.add(date);
    }
  }
  return next;
}

export function showOnly(allDates: readonly string[], targetDate: string): Set<string> {
  const next = new Set<string>();
  for (const date of allDates) {
    if (date !== targetDate) {
      next.add(date);
    }
  }
  return next;
}

export function showAll(): { hiddenDates: Set<string>; focusDate: null } {
  return {
    hiddenDates: new Set<string>(),
    focusDate: null,
  };
}

export function hideAll(allDates: readonly string[]): Set<string> {
  return new Set(allDates);
}

export function buildColorGroups(
  days: ReadonlyArray<{ date: string; color: string }>,
  hidden: ReadonlySet<string>
): OverviewColorGroup[] {
  const order: string[] = [];
  const datesByColor = new Map<string, string[]>();

  for (const day of days) {
    let list = datesByColor.get(day.color);
    if (!list) {
      list = [];
      datesByColor.set(day.color, list);
      order.push(day.color);
    }
    list.push(day.date);
  }

  return order.map((color) => {
    const dates = datesByColor.get(color) ?? [];
    return {
      color,
      dates,
      count: dates.length,
      state: colorGroupState(hidden, dates),
    };
  });
}
