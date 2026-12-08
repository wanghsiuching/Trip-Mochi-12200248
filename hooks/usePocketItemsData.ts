import { useState } from 'react';
import { PocketItem, ScheduleItem, Member, TripLimits } from '../types';
import { savePocketItem, deletePocketItem, saveScheduleItem } from '../services/tripService';
import { formatTripErrorMessage, isTripReadOnly, TRIP_READONLY_NOTICE } from '../src/utils/tripLimits';
import { randomId } from '../utils/secureRandom';

export const usePocketItemsData = (
  currentTripId: string,
  tripLimits?: TripLimits | null,
  onError?: (message: string) => void
) => {
  const [pocketItems, setPocketItems] = useState<PocketItem[]>([]);

  const ensureEditable = (): boolean => {
    if (isTripReadOnly({ limits: tripLimits })) {
      onError?.(TRIP_READONLY_NOTICE);
      return false;
    }
    return true;
  };

  const handleAddPocketItem = async (item: Omit<PocketItem, 'id' | 'createdAt'>): Promise<void> => {
    if (!ensureEditable()) {
      throw new Error(TRIP_READONLY_NOTICE);
    }
    const newItem: PocketItem = {
      ...item,
      id: randomId(),
      createdAt: Date.now(),
    };
    setPocketItems(prev => [newItem, ...prev.filter(p => p.id !== newItem.id)]);
    try {
      await savePocketItem(currentTripId, newItem);
    } catch (err) {
      console.error('Failed to add pocket item:', err);
      throw err;
    }
  };

  const handleUpdatePocketItem = async (updated: PocketItem): Promise<void> => {
    if (!ensureEditable()) {
      throw new Error(TRIP_READONLY_NOTICE);
    }
    setPocketItems(prev => prev.map(p => p.id === updated.id ? updated : p));
    try {
      await savePocketItem(currentTripId, updated);
    } catch (err) {
      console.error('Failed to update pocket item:', err);
      throw err;
    }
  };

  const handleDeletePocketItem = (id: string) => {
    if (!ensureEditable()) return;
    setPocketItems(prev => prev.filter(p => String(p.id) !== String(id)));
    deletePocketItem(currentTripId, id).catch(err => {
      console.error('Failed to delete pocket item:', err);
      onError?.(formatTripErrorMessage(err));
    });
  };

  const handleAddToScheduleFromPocket = (
    item: PocketItem,
    targetDate: string,
    time: string,
    fallbackDate: string = '',
    members: Member[] = []
  ) => {
    if (!ensureEditable()) return;
    const newScheduleItem: ScheduleItem = {
      id: randomId(),
      date: targetDate || fallbackDate,
      time: time || '12:00',
      title: item.title,
      type: item.category === 'food' ? 'food' : 'spot',
      location: item.location || (item as any).address || item.title,
      notes: item.notes || (item as any).note || '',
      address: item.location || (item as any).address,
      googleMapUrl: item.url || (item as any).googleMapUrl || ((item.location || (item as any).address) ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(item.location || (item as any).address)}` : undefined),
      spotDetails: {
        hasTicket: false,
        participants: members.map(m => m.id),
        isPotential: false,
      },
      order: Date.now(),
    };
    saveScheduleItem(currentTripId, newScheduleItem).catch(err => {
      console.error('Failed to add schedule item from pocket:', err);
      onError?.(formatTripErrorMessage(err));
    });

    const updatedPocket: PocketItem = { ...item, assignedDate: targetDate };
    setPocketItems(prev => prev.map(p => p.id === item.id ? updatedPocket : p));
    savePocketItem(currentTripId, updatedPocket).catch(err => {
      console.error('Failed to update assignedDate in pocket:', err);
      onError?.(formatTripErrorMessage(err));
    });
  };

  return {
    pocketItems,
    setPocketItems,
    handleAddPocketItem,
    handleUpdatePocketItem,
    handleDeletePocketItem,
    handleAddToScheduleFromPocket
  };
};
