import type { TripDay } from '../../types';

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

  const [yStr, mStr, dStr] = trimmed.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;

  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

/**
 * Pure UTC date arithmetic returning YYYY-MM-DD, immune to local timezone / DST shifts.
 */
export function addDaysToIsoDate(dateStr: string, days: number): string | null {
  if (!isValidIsoDate(dateStr) || !Number.isFinite(days)) return null;
  const [yStr, mStr, dStr] = dateStr.trim().split('-');
  const probe = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr) + Math.trunc(days)));
  const y = String(probe.getUTCFullYear()).padStart(4, '0');
  const m = String(probe.getUTCMonth() + 1).padStart(2, '0');
  const d = String(probe.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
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
