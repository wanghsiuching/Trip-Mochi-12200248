import { describe, expect, it } from 'vitest';
import type { ScheduleItem } from '../../types';
import {
  getBackupLabel,
  getCountedItems,
  isBackupItem,
  normalizeBackup,
  splitMainAndBackup,
} from './backupItems';
import { extractDayStations } from '../../utils/geo';
import { getLocatedStayOptions, pickCoveringStay, resolveDayStart } from './dayStart';
import { buildDayChain } from './dayChain';
import { generateTripPdfHtml } from '../../utils/pdfExport';
import { formatTripAsText } from '../../utils/shareTrip';
import { buildEditedItem } from '../../utils/mergeEditedItem';
import { buildCopiedScheduleItem } from './copyScheduleItem';

function makeItem(overrides: Partial<ScheduleItem> = {}): ScheduleItem {
  return {
    id: overrides.id ?? 'item-1',
    date: overrides.date ?? '2026-10-15',
    time: overrides.time ?? '09:00',
    title: overrides.title ?? 'Test Spot',
    type: overrides.type ?? 'spot',
    location: overrides.location ?? 'Zurich',
    ...overrides,
  };
}

describe('backupItems helpers', () => {
  it('identifies backup items and normalizes reasons and custom labels', () => {
    const main = makeItem({ id: 'm1' });
    const rain = makeItem({ id: 'b1', backup: { reason: 'rain' } });
    const tight = makeItem({ id: 'b2', backup: { reason: 'tight' } });
    const custom = makeItem({ id: 'b3', backup: { reason: 'custom', label: '  體力不夠再改這邊的超長文字限制測試再加三個字  ' } });
    const emptyCustom = makeItem({ id: 'b4', backup: { reason: 'custom', label: '   ' } });

    expect(isBackupItem(main)).toBe(false);
    expect(isBackupItem(rain)).toBe(true);
    expect(isBackupItem(tight)).toBe(true);
    expect(isBackupItem(custom)).toBe(true);

    expect(getBackupLabel(main)).toBe('');
    expect(getBackupLabel(rain)).toBe('雨天備案');
    expect(getBackupLabel(tight)).toBe('可能趕不上');
    expect(getBackupLabel(custom)).toBe('體力不夠再改這邊的超長文字限制測試再加三');
    expect(Array.from(getBackupLabel(custom)).length).toBe(20);
    expect(getBackupLabel(emptyCustom)).toBe('雨天備案');

    expect(normalizeBackup({ enabled: false, reason: 'rain' })).toBeUndefined();
    expect(normalizeBackup({ enabled: true, reason: 'custom', label: '   ' })).toEqual({ reason: 'rain' });
    expect(normalizeBackup({ enabled: true, reason: 'custom', label: '排隊太久' })).toEqual({
      reason: 'custom',
      label: '排隊太久',
    });
    expect(normalizeBackup({ enabled: true, reason: 'tight', label: 'should-drop' })).toEqual({
      reason: 'tight',
    });
  });

  it('splits main and backup items while preserving order', () => {
    const items = [
      makeItem({ id: '1' }),
      makeItem({ id: '2', backup: { reason: 'rain' } }),
      makeItem({ id: '3' }),
      makeItem({ id: '4', backup: { reason: 'tight' } }),
    ];
    const { main, backup } = splitMainAndBackup(items);
    expect(main.map((i) => i.id)).toEqual(['1', '3']);
    expect(backup.map((i) => i.id)).toEqual(['2', '4']);
    expect(getCountedItems(items).map((i) => i.id)).toEqual(['1', '3']);
  });
});

describe('extractDayStations & dayStart backup exclusion', () => {
  it('excludes backup items from stations/numbering and exposes located backupItems', () => {
    const s1 = makeItem({
      id: 's1',
      order: 1,
      title: '第一站',
      gps: { lat: '47.3769', lng: '8.5417' },
    });
    const backupLocated = makeItem({
      id: 'b1',
      order: 2,
      title: '備案博物館',
      gps: { lat: '47.3790', lng: '8.5400' },
      backup: { reason: 'rain' },
    });
    const backupUnlocated = makeItem({
      id: 'b2',
      order: 3,
      title: '未定位備案',
      backup: { reason: 'tight' },
    });
    const s2 = makeItem({
      id: 's2',
      order: 4,
      title: '第二站',
      gps: { lat: '47.3820', lng: '8.5450' },
    });

    const summary = extractDayStations([s1, backupLocated, backupUnlocated, s2]);
    expect(summary.stations.map((s) => `${s.dayNumber}:${s.item.id}`)).toEqual(['1:s1', '2:s2']);
    expect(summary.locatedStations.map((s) => s.item.id)).toEqual(['s1', 's2']);
    expect(summary.unlocatedStations).toHaveLength(0);
    expect(summary.backupItems.map((b) => b.item.id)).toEqual(['b1']);
  });

  it('excludes backup stay cards from pickCoveringStay, getLocatedStayOptions, and resolveDayStart', () => {
    const mainStay = makeItem({
      id: 'stay-main',
      type: 'stay',
      title: '主住宿',
      date: '2026-10-14',
      gps: { lat: '47.3769', lng: '8.5417' },
      stayDetails: { checkInDate: '2026-10-14', checkOutDate: '2026-10-17' } as any,
    });
    const backupStay = makeItem({
      id: 'stay-backup',
      type: 'stay',
      title: '備案住宿',
      date: '2026-10-15',
      gps: { lat: '47.3800', lng: '8.5500' },
      stayDetails: { checkInDate: '2026-10-15', checkOutDate: '2026-10-17' } as any,
      backup: { reason: 'custom', label: '候補飯店' },
    });

    expect(pickCoveringStay('2026-10-16', [mainStay, backupStay])?.id).toBe('stay-main');
    expect(pickCoveringStay('2026-10-16', [backupStay])).toBeNull();
    expect(getLocatedStayOptions([mainStay, backupStay], '2026-10-16').map((o) => o.item.id)).toEqual(['stay-main']);
    expect(
      resolveDayStart({ date: '2026-10-16', location: 'Zurich' } as any, '2026-10-16', [backupStay])
    ).toBeNull();
    expect(
      resolveDayStart(
        { date: '2026-10-16', location: 'Zurich', mapStart: { mode: 'stay', stayItemId: 'stay-backup' } } as any,
        '2026-10-16',
        [mainStay, backupStay]
      )
    ).toBeNull();
  });

  it('keeps backup transport and stations out of buildDayChain when filtered with getCountedItems', () => {
    const s1 = makeItem({ id: 's1', order: 1, gps: { lat: '47.3769', lng: '8.5417' } });
    const backupTransit = makeItem({
      id: 't-backup',
      type: 'transport',
      order: 2,
      title: '備案火車',
      gps: { lat: '47.3800', lng: '8.5450' },
      backup: { reason: 'tight' },
    });
    const s2 = makeItem({ id: 's2', order: 3, gps: { lat: '47.3900', lng: '8.5550' } });

    const summary = extractDayStations([s1, backupTransit, s2]);
    const stationDayNumberById = new Map(summary.stations.map((s) => [s.item.id, s.dayNumber]));
    const chain = buildDayChain({
      date: '2026-10-15',
      start: null,
      allDaySorted: getCountedItems(summary.allDaySorted),
      stationDayNumberById,
    });
    expect(chain.nodes.map((n) => n.id)).toEqual(['s1', 's2']);
    expect(chain.transportCount).toBe(0);
    expect(chain.stationCount).toBe(2);
  });
});

describe('PDF export, share text, copy & edit persistence behavior', () => {
  const mainSpot = makeItem({
    id: 'm1',
    title: '主要景點',
    spotDetails: { hasTicket: true, ticketCost: 1000, currency: 'TWD', participants: ['u1'] },
  });
  const backupSpot = makeItem({
    id: 'b1',
    title: '雨天備案美術館',
    notes: '室内免淋雨',
    backup: { reason: 'rain' },
    spotDetails: { hasTicket: true, ticketCost: 5000, currency: 'TWD', participants: ['u1'] },
  });

  it('excludes backup costs from PDF splits and respects includeBackups option', () => {
    const baseData = {
      tripId: 'T1',
      tripName: '測試旅程',
      tripDays: [{ date: '2026-10-15', location: '台北' }],
      scheduleItems: [mainSpot, backupSpot],
      members: [{ id: 'u1', name: '小麻糬', fruit: '🍓' }],
      currencies: [{ code: 'TWD', rate: 1 }],
    };

    const htmlWithBackups = generateTripPdfHtml({ ...baseData, includeBackups: true });
    expect(htmlWithBackups).toContain('1 個景點/行程（另有 1 項備案）');
    expect(htmlWithBackups).toContain('class="backup-section"');
    expect(htmlWithBackups).toContain('雨天備案美術館');
    expect(htmlWithBackups).toContain('NT$ 1,000');
    expect(htmlWithBackups).not.toContain('NT$ 6,000');

    const htmlWithoutBackups = generateTripPdfHtml({ ...baseData, includeBackups: false });
    expect(htmlWithoutBackups).not.toContain('雨天備案美術館');
    expect(htmlWithoutBackups).not.toContain('class="backup-section"');
    expect(htmlWithoutBackups).toContain('1 個景點/行程');
  });

  it('puts backup items in 【備案】 section in share text export', () => {
    const text = formatTripAsText({
      tripName: '測試旅程',
      dates: [{ date: '2026-10-15', dayNum: 1, month: 10, day: 15, monthDay: '10/15', weekday: '週四', location: '台北' }],
      scheduleItems: [mainSpot, backupSpot],
      scope: 'day',
      selectedDate: '2026-10-15',
    });

    expect(text).toContain('主要景點');
    expect(text).toContain('【備案】');
    expect(text).toContain('• 雨天備案美術館（雨天備案）');
    expect(text).not.toContain('5,000');
  });

  it('removes backup field when omitted on edit and preserves backup on copy', () => {
    const edited = buildEditedItem(
      {
        date: backupSpot.date,
        time: backupSpot.time,
        title: backupSpot.title,
        type: backupSpot.type,
        location: backupSpot.location,
      },
      backupSpot
    );
    expect('backup' in edited).toBe(false);

    const copied = buildCopiedScheduleItem(backupSpot, '2026-10-16', true);
    expect(copied.backup).toEqual({ reason: 'rain' });
  });
});
