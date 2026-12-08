import { useState } from 'react';
import { TodoItem, TravelDocument, Member, TripLimits } from '../types';
import { updateTripField } from '../services/tripService';
import { formatTripErrorMessage, isTripReadOnly, TRIP_READONLY_NOTICE } from '../src/utils/tripLimits';
import { randomId } from '../utils/secureRandom';

export interface PlanningListsState {
  todo: TodoItem[];
  packing: TodoItem[];
  wish: TodoItem[];
  shopping: TodoItem[];
  documents?: TravelDocument[];
}

export const usePlanningData = (
  currentTripId: string,
  members: Member[] = [],
  onError?: (message: string) => void,
  tripLimits?: TripLimits | null
) => {
  const [planningLists, setPlanningLists] = useState<PlanningListsState>({
    todo: [],
    packing: [],
    wish: [],
    shopping: [],
    documents: []
  });

  const ensureEditable = (): boolean => {
    if (isTripReadOnly({ limits: tripLimits })) {
      onError?.(TRIP_READONLY_NOTICE);
      return false;
    }
    return true;
  };

  const handleAddPlanning = (
    type: 'todo' | 'packing' | 'wish' | 'shopping',
    text: string,
    assignee: string | string[],
    image?: string,
    note?: string,
    url?: string,
    category?: string
  ) => {
    if (!ensureEditable()) return;
    const newItem: TodoItem = { id: randomId(), text, assignee, completedBy: [], done: false, note, url, category };
    const currentList = planningLists[type] || [];
    const newLists = { ...planningLists, [type]: [...currentList, newItem] };
    setPlanningLists(newLists);
    updateTripField(currentTripId, 'planning', newLists).catch((err) => {
      console.error('Failed to add planning item:', err);
      onError?.(formatTripErrorMessage(err));
    });
  };

  const handleTogglePlanning = (
    type: 'todo' | 'packing' | 'wish' | 'shopping',
    id: string | number,
    memberName?: string
  ) => {
    if (!ensureEditable()) return;
    const currentList = planningLists[type] || [];
    const newLists = {
      ...planningLists,
      [type]: currentList.map(item => {
        if (String(item.id) !== String(id)) return item;
        if (type === 'todo' && (item.assignee === '全體' || (Array.isArray(item.assignee) && item.assignee.length > 1))) {
          if (!memberName) return item;
          const currentCompleted = item.completedBy || [];
          const newCompleted = currentCompleted.includes(memberName)
            ? currentCompleted.filter(m => m !== memberName)
            : [...currentCompleted, memberName];
          let targets: string[] = [];
          if (item.assignee === '全體') targets = members.map(m => m.name);
          else if (Array.isArray(item.assignee)) targets = item.assignee;
          else targets = [item.assignee as string];
          const allDone = targets.every(t => newCompleted.includes(t));
          return { ...item, completedBy: newCompleted, done: allDone };
        } else {
          return { ...item, done: !item.done };
        }
      })
    };
    setPlanningLists(newLists);
    updateTripField(currentTripId, 'planning', newLists).catch((err) => {
      console.error('Failed to toggle planning item:', err);
      onError?.(formatTripErrorMessage(err));
    });
  };

  const handleUpdatePlanning = (
    type: 'todo' | 'packing' | 'wish' | 'shopping',
    id: string | number,
    updates: Partial<TodoItem>
  ) => {
    if (!ensureEditable()) return;
    const currentList = planningLists[type] || [];
    const newLists = {
      ...planningLists,
      [type]: currentList.map(item => String(item.id) === String(id) ? { ...item, ...updates } : item)
    };
    setPlanningLists(newLists);
    updateTripField(currentTripId, 'planning', newLists).catch((err) => {
      console.error('Failed to update planning item:', err);
      onError?.(formatTripErrorMessage(err));
    });
  };

  const handleDeletePlanning = (
    type: 'todo' | 'packing' | 'wish' | 'shopping',
    id: string | number
  ) => {
    if (!ensureEditable()) return;
    const currentList = planningLists[type] || [];
    const newLists = {
      ...planningLists,
      [type]: currentList.filter(item => String(item.id) !== String(id))
    };
    setPlanningLists(newLists);
    updateTripField(currentTripId, 'planning', newLists).catch((err) => {
      console.error('Failed to delete planning item:', err);
      onError?.(formatTripErrorMessage(err));
    });
  };

  const handleAddDocument = (newDoc: Omit<TravelDocument, 'id' | 'createdAt'>) => {
    if (!ensureEditable()) return;
    const docWithId: TravelDocument = {
      ...newDoc,
      id: randomId(),
      createdAt: Date.now(),
    };
    const updatedDocs = [...(planningLists.documents || []), docWithId];
    const newPlanning = { ...planningLists, documents: updatedDocs };
    setPlanningLists(newPlanning);
    updateTripField(currentTripId, 'planning', newPlanning).catch((err) => {
      console.error('Failed to add document:', err);
      onError?.(formatTripErrorMessage(err));
    });
  };

  const handleUpdateDocument = (id: string | number, updates: Partial<TravelDocument>) => {
    if (!ensureEditable()) return;
    const updatedDocs = (planningLists.documents || []).map(d => String(d.id) === String(id) ? { ...d, ...updates } : d);
    const newPlanning = { ...planningLists, documents: updatedDocs };
    setPlanningLists(newPlanning);
    updateTripField(currentTripId, 'planning', newPlanning).catch((err) => {
      console.error('Failed to update document:', err);
      onError?.(formatTripErrorMessage(err));
    });
  };

  const handleDeleteDocument = (id: string | number) => {
    if (!ensureEditable()) return;
    const updatedDocs = (planningLists.documents || []).filter(d => String(d.id) !== String(id));
    const newPlanning = { ...planningLists, documents: updatedDocs };
    setPlanningLists(newPlanning);
    updateTripField(currentTripId, 'planning', newPlanning).catch((err) => {
      console.error('Failed to delete document:', err);
      onError?.(formatTripErrorMessage(err));
    });
  };

  return {
    planningLists,
    setPlanningLists,
    handleAddPlanning,
    handleTogglePlanning,
    handleUpdatePlanning,
    handleDeletePlanning,
    handleAddDocument,
    handleUpdateDocument,
    handleDeleteDocument
  };
};
