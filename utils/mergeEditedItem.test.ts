import { describe, it, expect } from 'vitest';
import { buildEditedItem } from './mergeEditedItem';
import type { ScheduleItem } from '../types';

describe('buildEditedItem', () => {
  const baseItemData: Omit<ScheduleItem, 'id'> = {
    date: '2026-10-15',
    time: '10:30',
    title: '小威尼斯散策（已更新）',
    type: 'spot',
    location: 'Colmar Petite Venise',
    notes: '更新後的備註',
  };

  it('preserves editingItem.routeToNext when itemData does not provide one', () => {
    const existingRoute = {
      toId: 'spot-2',
      pts: [
        { lat: 48.075123, lng: 7.359456 },
        { lat: 48.076234, lng: 7.360567 },
      ],
    };
    const editingItem: ScheduleItem = {
      id: 'spot-1',
      order: 2,
      date: '2026-10-15',
      time: '09:00',
      title: '小威尼斯',
      type: 'spot',
      location: 'Colmar',
      routeToNext: existingRoute,
    };

    const result = buildEditedItem(baseItemData, editingItem);
    expect(result.routeToNext).toEqual(existingRoute);
    expect(result.title).toBe('小威尼斯散策（已更新）');
    expect(result.time).toBe('10:30');
    expect(result.notes).toBe('更新後的備註');
  });

  it('does not add routeToNext property when editingItem has no routeToNext', () => {
    const editingItem: ScheduleItem = {
      id: 'spot-1',
      order: 1,
      date: '2026-10-15',
      time: '09:00',
      title: '小威尼斯',
      type: 'spot',
      location: 'Colmar',
    };

    const result = buildEditedItem(baseItemData, editingItem);
    expect('routeToNext' in result).toBe(false);
    expect(result.routeToNext).toBeUndefined();
  });

  it('uses itemData.routeToNext when both itemData and editingItem have routeToNext', () => {
    const oldRoute = {
      toId: 'spot-2',
      pts: [{ lat: 48.075, lng: 7.359 }],
    };
    const newRoute = {
      toId: 'spot-3',
      pts: [
        { lat: 48.078, lng: 7.362 },
        { lat: 48.079, lng: 7.363 },
      ],
    };
    const editingItem: ScheduleItem = {
      id: 'spot-1',
      order: 1,
      date: '2026-10-15',
      time: '09:00',
      title: '小威尼斯',
      type: 'spot',
      location: 'Colmar',
      routeToNext: oldRoute,
    };
    const itemDataWithRoute: Omit<ScheduleItem, 'id'> = {
      ...baseItemData,
      routeToNext: newRoute,
    };

    const result = buildEditedItem(itemDataWithRoute, editingItem);
    expect(result.routeToNext).toEqual(newRoute);
  });

  it('does not resurrect cleared optional fields such as gps from editingItem', () => {
    const editingItem: ScheduleItem = {
      id: 'spot-1',
      order: 1,
      date: '2026-10-15',
      time: '09:00',
      title: '小威尼斯',
      type: 'spot',
      location: 'Colmar',
      gps: { lat: '48.075123', lng: '7.359456' },
      notes: '舊備註',
      routeToNext: {
        toId: 'spot-2',
        pts: [{ lat: 48.0755, lng: 7.36 }],
      },
    };

    const result = buildEditedItem(baseItemData, editingItem);
    expect('gps' in result).toBe(false);
    expect(result.gps).toBeUndefined();
    expect(result.routeToNext).toEqual(editingItem.routeToNext);
  });

  it('keeps id and order from editingItem (defaulting order to 0 when undefined)', () => {
    const withOrder: ScheduleItem = {
      id: 'spot-42',
      order: 7,
      date: '2026-10-15',
      time: '09:00',
      title: 'A',
      type: 'spot',
      location: 'L',
    };
    const withoutOrder: ScheduleItem = {
      id: 'spot-99',
      date: '2026-10-15',
      time: '09:00',
      title: 'B',
      type: 'spot',
      location: 'L',
    };

    const resWithOrder = buildEditedItem(baseItemData, withOrder);
    expect(resWithOrder.id).toBe('spot-42');
    expect(resWithOrder.order).toBe(7);

    const resWithoutOrder = buildEditedItem(baseItemData, withoutOrder);
    expect(resWithoutOrder.id).toBe('spot-99');
    expect(resWithoutOrder.order).toBe(0);
  });

  it('preserves gpsEnd and routeToNextFromEnd alongside routeToNext when editing a transport item', () => {
    const abRoute = {
      toId: 't-1__end',
      pts: [{ lat: 47.5, lng: 8.1 }],
    };
    const bNextRoute = {
      toId: 's-colmar',
      pts: [{ lat: 47.8, lng: 7.45 }],
    };
    const editingItem: ScheduleItem = {
      id: 't-1',
      order: 3,
      date: '2026-10-15',
      time: '10:00',
      title: 'ZRH → Basel SBB',
      type: 'transport',
      location: '蘇黎世機場',
      gps: { lat: '47.458216', lng: '8.555476' },
      gpsEnd: { lat: '47.547412', lng: '7.589577' },
      routeToNext: abRoute,
      routeToNextFromEnd: bNextRoute,
    };

    const result = buildEditedItem(
      {
        date: '2026-10-15',
        time: '10:15',
        title: 'ZRH → Basel SBB（更新）',
        type: 'transport',
        location: '蘇黎世機場',
      },
      editingItem
    );

    expect(result.gpsEnd).toEqual(editingItem.gpsEnd);
    expect(result.routeToNext).toEqual(abRoute);
    expect(result.routeToNextFromEnd).toEqual(bNextRoute);
    expect('gps' in result).toBe(false);
  });
});
