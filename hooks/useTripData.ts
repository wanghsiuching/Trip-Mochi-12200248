import { useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { DayMapStart, TripDay, ScheduleItem, PocketItem, TripLimits } from '../types';
import { canAddTripDay, formatTripErrorMessage, isTripReadOnly, TRIP_READONLY_NOTICE } from '../src/utils/tripLimits';
import {
  addDaysToIsoDate,
  DUPLICATE_DATE_MESSAGE,
  INVALID_DATE_MESSAGE,
  isDuplicateTripDate,
  isValidIsoDate
} from '../src/utils/dateValidation';
import {
  saveScheduleItem,
  patchScheduleItemFields,
  deleteScheduleItem,
  updateTripField,
  sortScheduleItems,
  reorderScheduleItems,
  updateTripDaysAndSchedule,
  updateTripDayDateAndDetails
} from '../services/tripService';
import { randomId } from '../utils/secureRandom';
import { sanitizeRoutePoints } from '../utils/routePath';
import { buildEditedItem } from '../utils/mergeEditedItem';
import { stripStartRoute } from '../src/utils/dayStart';

export function applyDayMapStartUpdates(
  tripDays: TripDay[],
  targetDate: string,
  next: DayMapStart | null,
  applyToDates?: string[]
): TripDay[] {
  const applySet = new Set(
    (applyToDates || []).filter((d) => typeof d === 'string' && d && d !== targetDate)
  );
  const sanitizedNext = next
    ? (() => {
        const copy: DayMapStart = { ...next };
        if (copy.routeToFirst) {
          const cleanPts = sanitizeRoutePoints(copy.routeToFirst.pts);
          if (!cleanPts || cleanPts.length === 0 || !copy.routeToFirst.toId) {
            delete copy.routeToFirst;
          } else {
            copy.routeToFirst = { toId: String(copy.routeToFirst.toId), pts: cleanPts };
          }
        }
        return copy;
      })()
    : null;
  const copyForOtherDays = sanitizedNext ? stripStartRoute(sanitizedNext) : null;

  return tripDays.map((day) => {
    if (day.date === targetDate) {
      if (!sanitizedNext) {
        const { mapStart: _removed, ...rest } = day;
        return rest;
      }
      return { ...day, mapStart: sanitizedNext };
    }
    if (applySet.has(day.date)) {
      if (!copyForOtherDays) {
        const { mapStart: _removed, ...rest } = day;
        return rest;
      }
      return { ...day, mapStart: { ...copyForOtherDays } };
    }
    return day;
  });
}

export type PlanResult<T> =
  | ({ ok: true } & T)
  | { ok: false; reason: string };

export function planAddTripDay(params: {
  tripDays: TripDay[];
  tripLimits?: TripLimits | null;
}): PlanResult<{ newDate: string; newDays: TripDay[] }> {
  const { tripDays, tripLimits } = params;
  if (isTripReadOnly({ limits: tripLimits })) {
    return { ok: false, reason: TRIP_READONLY_NOTICE };
  }
  if (tripDays.length === 0) {
    return { ok: false, reason: INVALID_DATE_MESSAGE };
  }
  const check = canAddTripDay(tripDays.length, tripLimits);
  if (!check.allowed) {
    return { ok: false, reason: check.reason || TRIP_READONLY_NOTICE };
  }

  const sortedByDate = [...tripDays].sort((a, b) => a.date.localeCompare(b.date));
  const latestDay = sortedByDate[sortedByDate.length - 1];
  if (!isValidIsoDate(latestDay?.date)) {
    return { ok: false, reason: INVALID_DATE_MESSAGE };
  }

  let dateStr = addDaysToIsoDate(latestDay.date, 1);
  let guard = 0;
  while (dateStr && tripDays.some(d => d.date === dateStr) && guard < 3660) {
    dateStr = addDaysToIsoDate(dateStr, 1);
    guard++;
  }

  if (!dateStr || !isValidIsoDate(dateStr) || tripDays.some(d => d.date === dateStr)) {
    return { ok: false, reason: INVALID_DATE_MESSAGE };
  }

  const newDays = [
    ...tripDays,
    { date: dateStr, location: latestDay.location || '自由行程', fruit: latestDay.fruit || '🍎' }
  ].sort((a, b) => a.date.localeCompare(b.date));

  return { ok: true, newDate: dateStr, newDays };
}

export function planUpdateTripDayDetails(params: {
  selectedDate: string;
  newDate: string;
  newLoc: string;
  newFruit: string;
  tripDays: TripDay[];
  scheduleItems: ScheduleItem[];
  pocketItems?: PocketItem[];
  tripLimits?: TripLimits | null;
}): PlanResult<{
  newDays: TripDay[];
  newSchedule: ScheduleItem[];
  newPocketItems: PocketItem[];
}> {
  const {
    selectedDate,
    newDate,
    newLoc,
    newFruit,
    tripDays,
    scheduleItems,
    pocketItems = [],
    tripLimits
  } = params;

  if (isTripReadOnly({ limits: tripLimits })) {
    return { ok: false, reason: TRIP_READONLY_NOTICE };
  }

  const normalizedDate = typeof newDate === 'string' ? newDate.trim() : '';
  if (!isValidIsoDate(normalizedDate)) {
    return { ok: false, reason: INVALID_DATE_MESSAGE };
  }

  if (isDuplicateTripDate(normalizedDate, selectedDate, tripDays)) {
    return { ok: false, reason: DUPLICATE_DATE_MESSAGE };
  }

  const newDays = tripDays
    .map(d => (d.date === selectedDate ? { ...d, date: normalizedDate, location: newLoc, fruit: newFruit } : d))
    .sort((a, b) => a.date.localeCompare(b.date));

  const newSchedule = scheduleItems.map(item =>
    item.date === selectedDate ? { ...item, date: normalizedDate } : item
  );

  const newPocketItems = pocketItems.map(p =>
    p.assignedDate === selectedDate ? { ...p, assignedDate: normalizedDate } : p
  );

  return { ok: true, newDays, newSchedule, newPocketItems };
}

export function planSwapTripDays(params: {
  idx1: number;
  idx2: number;
  tripDays: TripDay[];
  scheduleItems: ScheduleItem[];
  pocketItems?: PocketItem[];
  tripLimits?: TripLimits | null;
}): PlanResult<{
  date1: string;
  date2: string;
  newTripDays: TripDay[];
  updatedScheduleItems: ScheduleItem[];
  swappedScheduleItems: ScheduleItem[];
  updatedPocketItems: PocketItem[];
  swappedPocketItems: PocketItem[];
}> {
  const { idx1, idx2, tripDays, scheduleItems, pocketItems = [], tripLimits } = params;

  if (isTripReadOnly({ limits: tripLimits })) {
    return { ok: false, reason: TRIP_READONLY_NOTICE };
  }
  if (
    idx1 === idx2 ||
    idx1 < 0 ||
    idx2 < 0 ||
    idx1 >= tripDays.length ||
    idx2 >= tripDays.length
  ) {
    return { ok: false, reason: '無效的日期互換索引' };
  }

  const newTripDays = [...tripDays];
  const day1 = { ...newTripDays[idx1] };
  const day2 = { ...newTripDays[idx2] };
  const date1 = day1.date;
  const date2 = day2.date;

  // Swap logical contents (locations, tips, fruit) while keeping calendar dates anchored at their positions
  newTripDays[idx1] = { ...day2, date: date1 };
  newTripDays[idx2] = { ...day1, date: date2 };

  // Keep schedule items' relative order intact while syncing each card's date to follow its swapped day
  const updatedScheduleItems = scheduleItems.map(item => {
    if (item.date === date1) return { ...item, date: date2 };
    if (item.date === date2) return { ...item, date: date1 };
    return item;
  });

  const swappedScheduleItems = updatedScheduleItems.filter(
    item => item.date === date1 || item.date === date2
  );

  const swappedPocketItems: PocketItem[] = [];
  const updatedPocketItems = pocketItems.map(p => {
    if (p.assignedDate === date1) {
      const updated = { ...p, assignedDate: date2 };
      swappedPocketItems.push(updated);
      return updated;
    }
    if (p.assignedDate === date2) {
      const updated = { ...p, assignedDate: date1 };
      swappedPocketItems.push(updated);
      return updated;
    }
    return p;
  });

  return {
    ok: true,
    date1,
    date2,
    newTripDays,
    updatedScheduleItems,
    swappedScheduleItems,
    updatedPocketItems,
    swappedPocketItems
  };
}

export const useTripData = (
  currentTripId: string,
  tripLimits?: TripLimits | null,
  onLimitBlocked?: (message: string) => void,
  pocketItems: PocketItem[] = [],
  setPocketItems?: Dispatch<SetStateAction<PocketItem[]>>
) => {
  const [tripDays, setTripDays] = useState<TripDay[]>([]);
  const [scheduleItems, setScheduleItems] = useState<ScheduleItem[]>([]);
  const scheduleItemsRef = useRef<ScheduleItem[]>(scheduleItems);
  scheduleItemsRef.current = scheduleItems;

  const ensureEditable = (): boolean => {
    if (isTripReadOnly({ limits: tripLimits })) {
      onLimitBlocked?.(TRIP_READONLY_NOTICE);
      return false;
    }
    return true;
  };

  const handleSaveItem = async (
    itemData: Omit<ScheduleItem, 'id'>,
    editingItem: ScheduleItem | null,
    onSaved?: () => void
  ): Promise<void> => {
    if (!ensureEditable()) {
      throw new Error(TRIP_READONLY_NOTICE);
    }

    if (editingItem) {
      const fullItem: ScheduleItem = buildEditedItem(itemData, editingItem);
      setScheduleItems(prev => sortScheduleItems(prev.map(item => item.id === editingItem.id ? fullItem : item)));
      if (onSaved) onSaved();
      try {
        await saveScheduleItem(currentTripId, fullItem);
      } catch (err) {
        console.error("Failed to save edited schedule item:", err);
        throw err;
      }
    } else {
      const sameDayItems = scheduleItems.filter(i => i.date === itemData.date);
      const nextOrder = sameDayItems.length > 0
        ? Math.max(...sameDayItems.map(i => (typeof i.order === 'number' ? i.order : 0)), -1) + 1
        : 0;
      const newItem: ScheduleItem = {
        ...itemData,
        id: randomId(),
        order: nextOrder
      };
      setScheduleItems(prev => sortScheduleItems([...prev, newItem]));
      if (onSaved) onSaved();
      try {
        await saveScheduleItem(currentTripId, newItem);
      } catch (err) {
        console.error("Failed to save new schedule item:", err);
        throw err;
      }
    }
  };

  /**
   * 專門更新 Schedule Item 的座標（預設 gps；交通/航班終點 B 可指定 'gpsEnd'）
   */
  const handleUpdateItemLocation = async (
    itemId: string,
    coords: { lat: string | number; lng: string | number },
    field: 'gps' | 'gpsEnd' = 'gps'
  ): Promise<void> => {
    if (!ensureEditable()) {
      throw new Error(TRIP_READONLY_NOTICE);
    }

    const latNum = Number(coords.lat);
    const lngNum = Number(coords.lng);
    if (!Number.isFinite(latNum) || !Number.isFinite(lngNum) || (latNum === 0 && lngNum === 0)) {
      throw new Error('座標格式無效，無法儲存');
    }
    if (latNum < -90 || latNum > 90 || lngNum < -180 || lngNum > 180) {
      throw new Error('經緯度超出有效範圍');
    }

    const target = scheduleItemsRef.current.find(i => String(i.id) === String(itemId));
    if (!target) return;

    const prevValue = target[field];
    const nextValue = { lat: latNum.toFixed(6), lng: lngNum.toFixed(6) };

    // 樂觀更新前端狀態（使用 prev 並同步 ref，避免連續操作互相覆蓋）
    setScheduleItems(prev => {
      const next = prev.map(item =>
        String(item.id) === String(itemId) ? { ...item, [field]: nextValue } : item
      );
      scheduleItemsRef.current = next;
      return next;
    });

    try {
      await patchScheduleItemFields(currentTripId, itemId, { [field]: nextValue });
    } catch (err) {
      console.error("Failed to persist location to Firestore:", err);
      setScheduleItems(prev => {
        const next = prev.map(item => {
          if (String(item.id) !== String(itemId)) return item;
          if (prevValue === undefined) {
            const copy = { ...item };
            delete copy[field];
            return copy;
          }
          return { ...item, [field]: prevValue };
        });
        scheduleItemsRef.current = next;
        return next;
      });
      throw err;
    }
  };

  /**
   * 專門更新或清除 Schedule Item 的自訂手繪路線（預設 routeToNext；交通終點 B 往下一節點可指定 'routeToNextFromEnd'）
   */
  const handleUpdateItemRoute = async (
    itemId: string,
    route: { toId: string; pts: Array<{ lat: number; lng: number }> } | null,
    field: 'routeToNext' | 'routeToNextFromEnd' = 'routeToNext'
  ): Promise<void> => {
    if (!ensureEditable()) {
      throw new Error(TRIP_READONLY_NOTICE);
    }

    const target = scheduleItemsRef.current.find(i => String(i.id) === String(itemId));
    if (!target) {
      throw new Error('找不到該行程項目，請重新整理後再試');
    }

    const prevValue = target[field];
    let nextValue: { toId: string; pts: Array<{ lat: number; lng: number }> } | null;

    if (route === null) {
      nextValue = null;
    } else {
      const toId = typeof route.toId === 'string' ? route.toId.trim() : '';
      const cleanPts = sanitizeRoutePoints(route.pts);
      if (!toId || !cleanPts) {
        throw new Error('手繪路線格式無效，無法儲存');
      }
      nextValue = cleanPts.length === 0 ? null : { toId, pts: cleanPts };
    }

    // 樂觀更新前端狀態，失敗時僅還原本次更新的欄位，避免覆蓋另一條路線（A→B / B→下一站）
    setScheduleItems(prev => {
      const next = prev.map(item => {
        if (String(item.id) !== String(itemId)) return item;
        if (nextValue === null) {
          const copy = { ...item };
          delete copy[field];
          return copy;
        }
        return { ...item, [field]: nextValue };
      });
      scheduleItemsRef.current = next;
      return next;
    });

    try {
      await patchScheduleItemFields(currentTripId, itemId, { [field]: nextValue });
    } catch (err) {
      console.error("Failed to persist route to Firestore:", err);
      setScheduleItems(prev => {
        const next = prev.map(item => {
          if (String(item.id) !== String(itemId)) return item;
          if (prevValue === undefined) {
            const copy = { ...item };
            delete copy[field];
            return copy;
          }
          return { ...item, [field]: prevValue };
        });
        scheduleItemsRef.current = next;
        return next;
      });
      throw err;
    }
  };

  /**
   * 更新或清除特定日期的「僅地圖出發點」（可選擇同步套用到其他天，僅複製來源、不複製 routeToFirst）
   */
  const handleUpdateDayMapStart = async (
    date: string,
    next: DayMapStart | null,
    applyToDates?: string[]
  ): Promise<void> => {
    if (!ensureEditable()) {
      throw new Error(TRIP_READONLY_NOTICE);
    }

    const exists = tripDays.some(d => d.date === date);
    if (!exists) {
      throw new Error('找不到該日期，請重新整理後再試');
    }

    const prevDays = tripDays;
    const updatedDays = applyDayMapStartUpdates(prevDays, date, next, applyToDates);

    setTripDays(updatedDays);
    try {
      await updateTripField(currentTripId, 'tripDays', updatedDays);
    } catch (err) {
      console.error('Failed to persist day mapStart to Firestore:', err);
      setTripDays(prevDays);
      throw err;
    }
  };

  const confirmDeleteItem = (itemToDelete: string | null, onDeleted?: () => void) => {
    if (!itemToDelete) return;
    if (!ensureEditable()) return;
    const targetId = String(itemToDelete);
    // Optimistic local state update
    setScheduleItems(prev => prev.filter(item => String(item.id) !== targetId));
    if (onDeleted) onDeleted();
    // Lightweight single document deletion
    deleteScheduleItem(currentTripId, targetId).catch(err => {
      console.error("Failed to delete schedule item:", err);
      onLimitBlocked?.(formatTripErrorMessage(err));
    });
  };

  const handleMoveItem = (
    index: number,
    direction: 'up' | 'down',
    selectedDate: string,
    currentId?: string,
    targetId?: string
  ) => {
    if (!ensureEditable()) return;

    // 1. Separate other days from selected date
    const otherDaysItems = scheduleItems.filter(i => i.date !== selectedDate);
    const currentDayRaw = scheduleItems.filter(i => i.date === selectedDate);
    const currentDayItems = sortScheduleItems(currentDayRaw);

    // 2. Identify target items
    let itemA: ScheduleItem | undefined;
    let itemB: ScheduleItem | undefined;

    if (currentId && targetId) {
      itemA = currentDayItems.find(i => String(i.id) === String(currentId));
      itemB = currentDayItems.find(i => String(i.id) === String(targetId));
    }

    if (!itemA || !itemB) {
      itemA = currentDayItems[index];
      const targetIndex = direction === 'up' ? index - 1 : index + 1;
      itemB = currentDayItems[targetIndex];
    }

    if (!itemA || !itemB) return;

    const idxA = currentDayItems.findIndex(i => String(i.id) === String(itemA!.id));
    const idxB = currentDayItems.findIndex(i => String(i.id) === String(itemB!.id));

    if (idxA === -1 || idxB === -1 || idxA === idxB) return;

    // 3. Swap in currentDayItems
    const swappedDayItems = [...currentDayItems];
    [swappedDayItems[idxA], swappedDayItems[idxB]] = [swappedDayItems[idxB], swappedDayItems[idxA]];

    // 4. Normalize explicit numeric order (0, 1, 2, 3...) for items on this date
    const normalizedDayItems = swappedDayItems.map((item, orderIdx) => ({
      ...item,
      order: orderIdx
    }));

    // 5. Combine with other days and sort
    const updatedArr = sortScheduleItems([...otherDaysItems, ...normalizedDayItems]);

    // 6. Optimistic state update (zero latency)
    setScheduleItems(updatedArr);

    // 7. Persist only the changed day items order (<1KB network payload)
    const changedItems = normalizedDayItems.map(item => ({
      id: item.id,
      order: item.order ?? 0
    }));
    const fullOrderIds = updatedArr.map(item => String(item.id));
    reorderScheduleItems(currentTripId, changedItems, fullOrderIds).catch(err => {
      console.error("Failed to reorder items in Firestore:", err);
      onLimitBlocked?.(formatTripErrorMessage(err));
    });
  };

  const handleAddDay = (): boolean => {
    const plan = planAddTripDay({ tripDays, tripLimits });
    if (plan.ok === false) {
      onLimitBlocked?.(plan.reason);
      return false;
    }

    setTripDays(plan.newDays);
    updateTripField(currentTripId, 'tripDays', plan.newDays).catch(err => {
      console.error(err);
      onLimitBlocked?.(formatTripErrorMessage(err));
    });
    return true;
  };

  const confirmDeleteDay = (
    selectedDate: string,
    onDeleted?: (newSelectedDate: string) => void
  ) => {
    if (!ensureEditable()) return;
    if (tripDays.length <= 1) return;

    const newDays = tripDays.filter(d => d.date !== selectedDate);
    const deletedIds = scheduleItems
      .filter(item => item.date === selectedDate && item?.id)
      .map(item => String(item.id));
    const newSchedule = scheduleItems.filter(item => item.date !== selectedDate);

    setTripDays(newDays);
    setScheduleItems(newSchedule);
    if (onDeleted) {
      if (!newDays.find(d => d.date === selectedDate)) {
        onDeleted(newDays[0].date);
      }
    }
    updateTripDaysAndSchedule(currentTripId, newDays, [], deletedIds, {
      scheduleOrderIds: newSchedule.map(i => String(i.id))
    }).catch(err => {
      console.error(err);
      onLimitBlocked?.(formatTripErrorMessage(err));
    });
  };

  const handleUpdateDayDetails = (
    selectedDate: string,
    newDate: string,
    newLoc: string,
    newFruit: string,
    onUpdated?: (updatedDate: string) => void
  ): boolean => {
    const plan = planUpdateTripDayDetails({
      selectedDate,
      newDate,
      newLoc,
      newFruit,
      tripDays,
      scheduleItems,
      pocketItems,
      tripLimits
    });
    if (plan.ok === false) {
      onLimitBlocked?.(plan.reason);
      return false;
    }

    const normalizedDate = newDate.trim();
    setTripDays(plan.newDays);
    setScheduleItems(plan.newSchedule);
    if (setPocketItems && normalizedDate !== selectedDate) {
      setPocketItems(plan.newPocketItems);
    }
    if (onUpdated) onUpdated(normalizedDate);

    updateTripDayDateAndDetails(
      currentTripId,
      selectedDate,
      normalizedDate,
      newLoc,
      newFruit,
      tripDays,
      scheduleItems,
      pocketItems
    ).catch(err => {
      console.error('Failed to atomically update trip day details:', err);
      onLimitBlocked?.(formatTripErrorMessage(err));
    });
    return true;
  };

  const handleSwapLogic = (
    idx1: number,
    idx2: number,
    onSwapped?: (newSelectedDate: string) => void
  ): boolean => {
    const plan = planSwapTripDays({
      idx1,
      idx2,
      tripDays,
      scheduleItems,
      pocketItems,
      tripLimits
    });
    if (plan.ok === false) {
      if (isTripReadOnly({ limits: tripLimits })) {
        onLimitBlocked?.(plan.reason);
      }
      return false;
    }

    // Instant optimistic update (0ms latency for user)
    setTripDays(plan.newTripDays);
    setScheduleItems(plan.updatedScheduleItems);
    if (setPocketItems && plan.swappedPocketItems.length > 0) {
      setPocketItems(plan.updatedPocketItems);
    }

    if (onSwapped) onSwapped(plan.date2);

    if (window.navigator.vibrate) window.navigator.vibrate([30, 50, 30]);

    // Atomic coordinated background update (only affected days' items, never deletes omitted cards)
    updateTripDaysAndSchedule(
      currentTripId,
      plan.newTripDays,
      plan.swappedScheduleItems,
      [],
      {
        scheduleOrderIds: plan.updatedScheduleItems.map(i => String(i.id)),
        pocketItemsToUpdate: plan.swappedPocketItems
      }
    ).catch(err => {
      console.error(err);
      onLimitBlocked?.(formatTripErrorMessage(err));
    });
    return true;
  };

  return {
    tripDays,
    setTripDays,
    scheduleItems,
    setScheduleItems,
    handleSaveItem,
    confirmDeleteItem,
    handleMoveItem,
    handleAddDay,
    confirmDeleteDay,
    handleUpdateDayDetails,
    handleSwapLogic,
    handleUpdateItemLocation,
    handleUpdateItemRoute,
    handleUpdateDayMapStart
  };
};
