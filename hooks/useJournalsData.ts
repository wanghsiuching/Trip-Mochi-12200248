import { useState } from 'react';
import { Journal, TripLimits } from '../types';
import { saveJournalItem, deleteJournalItem } from '../services/tripService';
import { formatTripErrorMessage, isTripReadOnly, TRIP_READONLY_NOTICE } from '../src/utils/tripLimits';

export const useJournalsData = (
  currentTripId: string,
  onError?: (message: string) => void,
  tripLimits?: TripLimits | null
) => {
  const [journals, setJournals] = useState<Journal[]>([]);

  const ensureEditable = (): boolean => {
    if (isTripReadOnly({ limits: tripLimits })) {
      onError?.(TRIP_READONLY_NOTICE);
      return false;
    }
    return true;
  };

  const handleAddJournal = async (newJournal: Journal): Promise<void> => {
    if (!ensureEditable()) {
      throw new Error(TRIP_READONLY_NOTICE);
    }
    setJournals(prev => [newJournal, ...prev.filter(j => String(j.id) !== String(newJournal.id))]);
    try {
      await saveJournalItem(currentTripId, newJournal);
    } catch (err) {
      console.error("Failed to save journal:", err);
      throw err;
    }
  };

  const handleUpdateJournal = async (updated: Journal): Promise<void> => {
    if (!ensureEditable()) {
      throw new Error(TRIP_READONLY_NOTICE);
    }
    setJournals(prev => prev.map(j => String(j.id) === String(updated.id) ? updated : j));
    try {
      await saveJournalItem(currentTripId, updated);
    } catch (err) {
      console.error("Failed to update journal:", err);
      throw err;
    }
  };

  const handleDeleteJournal = (id: string | number) => {
    if (!ensureEditable()) return;
    setJournals(prev => prev.filter(j => String(j.id) !== String(id)));
    deleteJournalItem(currentTripId, id).catch(err => {
      console.error("Failed to delete journal:", err);
      onError?.(formatTripErrorMessage(err));
    });
  };

  return {
    journals,
    setJournals,
    handleAddJournal,
    handleUpdateJournal,
    handleDeleteJournal
  };
};
