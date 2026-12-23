import { BackupReason, ScheduleItem, ScheduleItemBackup } from '../../types';

export type { BackupReason, ScheduleItemBackup };

export const MAX_BACKUP_LABEL_LENGTH = 12;

export interface BackupReasonOption {
  reason: BackupReason;
  label: string;
}

export const BACKUP_REASON_OPTIONS: readonly BackupReasonOption[] = [
  { reason: 'rain', label: '雨天備案' },
  { reason: 'tight', label: '可能趕不上' },
  { reason: 'custom', label: '自訂' },
] as const;

const DEFAULT_LABELS: Record<Exclude<BackupReason, 'custom'>, string> = {
  rain: '雨天備案',
  tight: '可能趕不上',
};

export function isBackupItem(item?: Pick<ScheduleItem, 'backup'> | null): boolean {
  return Boolean(item && item.backup && typeof item.backup === 'object' && item.backup.reason);
}

/**
 * Normalizes a backup input value:
 * - Returns undefined when disabled or invalid.
 * - For `custom`, trims and limits to 12 chars; empty falls back to `rain`.
 * - For `rain` / `tight`, omits `label`.
 */
export function normalizeBackup(
  input?: { enabled?: boolean; reason?: BackupReason; label?: string } | ScheduleItemBackup | null
): ScheduleItemBackup | undefined {
  if (!input) return undefined;
  if ('enabled' in input && !input.enabled) return undefined;

  const rawReason = input.reason;
  const reason: BackupReason =
    rawReason === 'rain' || rawReason === 'tight' || rawReason === 'custom'
      ? rawReason
      : 'rain';

  if (reason === 'custom') {
    const trimmed = typeof input.label === 'string' ? input.label.trim() : '';
    const sliced = Array.from(trimmed).slice(0, MAX_BACKUP_LABEL_LENGTH).join('');
    if (!sliced) {
      return { reason: 'rain' };
    }
    return { reason: 'custom', label: sliced };
  }

  return { reason };
}

export function getBackupLabel(itemOrBackup?: Pick<ScheduleItem, 'backup'> | ScheduleItemBackup | null): string {
  if (!itemOrBackup || typeof itemOrBackup !== 'object') return '';
  const backup: ScheduleItemBackup | undefined =
    'reason' in itemOrBackup
      ? itemOrBackup
      : itemOrBackup.backup;

  if (!backup || !backup.reason) return '';

  if (backup.reason === 'custom') {
    const trimmed = typeof backup.label === 'string' ? backup.label.trim() : '';
    if (trimmed) return Array.from(trimmed).slice(0, MAX_BACKUP_LABEL_LENGTH).join('');
    return DEFAULT_LABELS.rain;
  }

  if (backup.reason === 'tight') return DEFAULT_LABELS.tight;
  return DEFAULT_LABELS.rain;
}

export function splitMainAndBackup<T extends Pick<ScheduleItem, 'backup'>>(
  items: T[]
): { main: T[]; backup: T[] } {
  const main: T[] = [];
  const backup: T[] = [];
  if (!Array.isArray(items)) return { main, backup };
  for (const item of items) {
    if (isBackupItem(item)) {
      backup.push(item);
    } else {
      main.push(item);
    }
  }
  return { main, backup };
}

/**
 * Returns only non-backup (main) items to be counted in costs, map routes, numbering, and stats.
 */
export function getCountedItems<T extends Pick<ScheduleItem, 'backup'>>(items: T[]): T[] {
  if (!Array.isArray(items)) return [];
  return items.filter((item) => !isBackupItem(item));
}
