import type { ScheduleItem } from '../types';

/**
 * 組出編輯既有一筆行程項目時的完整物件：
 * - 以表單送出的 itemData 為主（不展開整個 editingItem，避免已被使用者清空的選填欄位復活）
 * - 若 itemData 未帶有 routeToNext / routeToNextFromEnd / gpsEnd，則原樣保留既有地圖資料（表單沒有這些欄位）
 * - id 與 order 沿用 editingItem（若 editingItem.order 為 undefined 則預設 0）
 */
export function buildEditedItem(
  itemData: Omit<ScheduleItem, 'id'>,
  editingItem: ScheduleItem
): ScheduleItem {
  const gpsEnd =
    itemData.gpsEnd !== undefined
      ? itemData.gpsEnd
      : editingItem.gpsEnd;
  const routeToNext =
    itemData.routeToNext !== undefined
      ? itemData.routeToNext
      : editingItem.routeToNext;
  const routeToNextFromEnd =
    itemData.routeToNextFromEnd !== undefined
      ? itemData.routeToNextFromEnd
      : editingItem.routeToNextFromEnd;

  return {
    ...itemData,
    id: editingItem.id,
    order: editingItem.order !== undefined ? editingItem.order : 0,
    ...(gpsEnd !== undefined ? { gpsEnd } : {}),
    ...(routeToNext !== undefined ? { routeToNext } : {}),
    ...(routeToNextFromEnd !== undefined ? { routeToNextFromEnd } : {}),
  };
}
