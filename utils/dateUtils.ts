/**
 * 本機日期字串處理工具（一律使用本機年／月／日，避免 UTC 跨日偏移問題）
 */

const LOCAL_DATE_RE = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;

const pad2 = (n: number): string => String(n).padStart(2, '0');
const pad4 = (n: number): string => String(n).padStart(4, '0');

/**
 * 將 'YYYY-MM-DD' 解析為本機時區午夜 Date 物件：new Date(y, m - 1, d)
 * 若格式無效或日期不存在（如 2026-02-30）回傳 Invalid Date。
 */
export function parseLocalDate(dateStr: string): Date {
  if (typeof dateStr !== 'string') return new Date(NaN);
  const match = LOCAL_DATE_RE.exec(dateStr.trim());
  if (!match) return new Date(NaN);

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return new Date(NaN);
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return new Date(NaN);
  }

  const d = new Date(year, month - 1, day);
  if (
    d.getFullYear() !== year ||
    d.getMonth() !== month - 1 ||
    d.getDate() !== day
  ) {
    return new Date(NaN);
  }
  return d;
}

/**
 * 將 Date 物件轉為本機 'YYYY-MM-DD'（使用 getFullYear / getMonth / getDate）
 */
export function formatLocalDate(date: Date): string {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  return `${pad4(date.getFullYear())}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/**
 * 將 Date 物件轉為本機 'HH:mm'
 */
export function formatLocalTime(date: Date): string {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

/**
 * 將 Date 物件轉為本機 'YYYY-MM-DDTHH:mm'（供 datetime-local 表單預設值使用）
 */
export function formatLocalDateTime(date: Date): string {
  const datePart = formatLocalDate(date);
  const timePart = formatLocalTime(date);
  if (!datePart || !timePart) return '';
  return `${datePart}T${timePart}`;
}

/**
 * 對 'YYYY-MM-DD' 加減 n 天並回傳本機 'YYYY-MM-DD'（支援跨月、跨年、閏日）
 */
export function addDays(dateStr: string, n: number): string {
  if (!Number.isFinite(n)) return '';
  const parsed = parseLocalDate(dateStr);
  if (Number.isNaN(parsed.getTime())) return '';
  const shifted = new Date(
    parsed.getFullYear(),
    parsed.getMonth(),
    parsed.getDate() + Math.trunc(n)
  );
  return formatLocalDate(shifted);
}

/**
 * 計算兩個本機日期字串之間的天數差 (b - a)，以純日曆天計算不受日光節約時間影響
 */
export function diffDays(a: string, b: string): number {
  const da = parseLocalDate(a);
  const db = parseLocalDate(b);
  if (Number.isNaN(da.getTime()) || Number.isNaN(db.getTime())) return NaN;
  const utcA = Date.UTC(da.getFullYear(), da.getMonth(), da.getDate());
  const utcB = Date.UTC(db.getFullYear(), db.getMonth(), db.getDate());
  return Math.round((utcB - utcA) / 86_400_000);
}
