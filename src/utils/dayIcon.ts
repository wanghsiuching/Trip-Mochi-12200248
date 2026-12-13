import type { MochiVariant } from '../../components/MochiAvatar';

export interface MochiVariantMeta {
  variant: MochiVariant;
  label: string;
  usage: string;
}

export const MOCHI_VARIANTS: readonly MochiVariantMeta[] = [
  { variant: 'idle', label: '待機', usage: '預設、標題列頭像' },
  { variant: 'happy', label: '開心', usage: '點擊頭像、儲存成功' },
  { variant: 'sleepy', label: '想睡', usage: '沒有內容的空狀態' },
  { variant: 'loading', label: '載入中', usage: '全頁載入畫面' },
  { variant: 'hello', label: '打招呼', usage: '登入畫面、歡迎訊息' },
  { variant: 'travel', label: '出發囉', usage: '出發日倒數、行前提醒' },
  { variant: 'eat', label: '好好吃', usage: '美食項目、餐廳卡片' },
  { variant: 'celebrate', label: '太棒了', usage: '匯出完成、行程達成' },
  { variant: 'think', label: '想一想', usage: '試算中、比對行程' },
  { variant: 'surprised', label: '咦？', usage: '資料變動、對調確認' },
  { variant: 'sad', label: '哎呀', usage: '讀取失敗、連線異常' },
  { variant: 'search', label: '找一找', usage: '無搜尋結果、口袋空狀態' },
] as const;

const MOCHI_VARIANT_SET = new Set<string>(MOCHI_VARIANTS.map((item) => item.variant));
const MOCHI_PREFIX = 'mochi:';

export function isMochiVariant(value: string): value is MochiVariant {
  return MOCHI_VARIANT_SET.has(value);
}

export function parseMochiDayIcon(value?: string | null): MochiVariant | null {
  if (!value || typeof value !== 'string') return null;
  if (!value.startsWith(MOCHI_PREFIX)) return null;
  const candidate = value.slice(MOCHI_PREFIX.length).trim();
  return isMochiVariant(candidate) ? candidate : null;
}

export function formatMochiDayIcon(variant: MochiVariant): string {
  return `${MOCHI_PREFIX}${variant}`;
}

export function getMochiVariantLabel(variant: MochiVariant): string {
  return MOCHI_VARIANTS.find((item) => item.variant === variant)?.label || '待機';
}

export function getPlainTextDayIcon(value?: string | null, fallback = '📍'): string {
  const variant = parseMochiDayIcon(value);
  if (variant) {
    return '🍡';
  }
  return value && value.trim() ? value : fallback;
}
