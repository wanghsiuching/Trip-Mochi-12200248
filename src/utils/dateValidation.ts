import type { TripDay } from '../../types';
import { addDays, parseLocalDate } from '../../utils/dateUtils';

export const INVALID_DATE_MESSAGE = '日期格式無效或不存在，請選擇有效的日期';
export const DUPLICATE_DATE_MESSAGE = '這個日期已經有另一天了，請選別的日期';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Validates that a value is a strict YYYY-MM-DD calendar date (rejects "", malformed dates,
 * and roll-over invalid dates like "2027-02-30" or "2026-04-31").
 */
export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!ISO_DATE_RE.test(trimmed)) return false;

  const d = parseLocalDate(trimmed);
  return !Number.isNaN(d.getTime());
}

/**
 * Local-calendar date arithmetic returning YYYY-MM-DD without UTC cross-day shifts.
 */
export function addDaysToIsoDate(dateStr: string, days: number): string | null {
  if (!isValidIsoDate(dateStr) || !Number.isFinite(days)) return null;
  const next = addDays(dateStr.trim(), days);
  return next || null;
}

/**
 * Checks whether newDate already exists on another TripDay (excluding currentDate when editing).
 */
export function isDuplicateTripDate(
  newDate: string,
  currentDate: string | null,
  tripDays: Pick<TripDay, 'date'>[]
): boolean {
  const normalizedNew = newDate.trim();
  if (!normalizedNew) return false;
  if (currentDate !== null && normalizedNew === currentDate) return false;
  return tripDays.some(d => d.date === normalizedNew);
}
