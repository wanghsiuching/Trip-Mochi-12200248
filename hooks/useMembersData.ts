import { useState } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import {
  BookingAccommodation,
  BookingCarRental,
  BookingFlight,
  BookingTicket,
  Expense,
  Journal,
  Member,
  ScheduleItem,
  TripLimits,
} from '../types';
import { defaultAvatarId, parseAvatarId } from '../src/avatar/avatarSvg';
import { addTripItem, updateTripField, updateTripMemberAndReferences } from '../services/tripService';
import { formatTripErrorMessage, isTripReadOnly, TRIP_READONLY_NOTICE } from '../src/utils/tripLimits';
import { resolveParticipantIds, validateMemberName } from '../src/utils/participants';
import { applyMemberRenameAcrossTrip, MemberPlanningListsInput } from '../src/utils/memberRename';
import type { PlanningListsState } from './usePlanningData';
import { randomId, randomInt } from '../utils/secureRandom';

export interface MemberRenameSyncContext {
  scheduleItems: ScheduleItem[];
  setScheduleItems: Dispatch<SetStateAction<ScheduleItem[]>>;
  expenses: Expense[];
  setExpenses: Dispatch<SetStateAction<Expense[]>>;
  bookingFlights: BookingFlight[];
  setBookingFlights: Dispatch<SetStateAction<BookingFlight[]>>;
  bookingAccommodations: BookingAccommodation[];
  setBookingAccommodations: Dispatch<SetStateAction<BookingAccommodation[]>>;
  bookingCarRentals: BookingCarRental[];
  setBookingCarRentals: Dispatch<SetStateAction<BookingCarRental[]>>;
  bookingTickets: BookingTicket[];
  setBookingTickets: Dispatch<SetStateAction<BookingTicket[]>>;
  planningLists: MemberPlanningListsInput;
  setPlanningLists: Dispatch<SetStateAction<PlanningListsState>>;
  journals: Journal[];
  setJournals: Dispatch<SetStateAction<Journal[]>>;
}

export const useMembersData = (
  currentTripId: string,
  onError?: (message: string) => void,
  tripLimits?: TripLimits | null,
  syncContextRef?: MutableRefObject<MemberRenameSyncContext | null>
) => {
  const [members, setMembers] = useState<Member[]>([]);

  const ensureEditable = (): boolean => {
    if (isTripReadOnly({ limits: tripLimits })) {
      onError?.(TRIP_READONLY_NOTICE);
      return false;
    }
    return true;
  };

  const handleAddMember = (name: string, avatar?: string | null): boolean => {
    if (!ensureEditable()) return false;
    const trimmed = name.trim();
    const validationError = validateMemberName(trimmed, members);
    if (validationError) {
      onError?.(validationError);
      return false;
    }
    const fruits = [
      '🍎', '🍏', '🍐', '🍊', '🍋', '🍌', '🍉', '🍇', '🍓', '🫐',
      '🍈', '🍒', '🍑', '🥭', '🍍', '🥥', '🥝', '🍅', '🥑', '🍆',
      '🥕', '🌽', '🌶️', '🫑', '🥒', '🥬', '🥦', '🍄', '栗', '🌰'
    ];
    const randomFruit = fruits[randomInt(fruits.length)];
    const parsed = parseAvatarId(avatar);
    const finalAvatar = parsed ? avatar! : defaultAvatarId(trimmed || randomId('member'));
    const newMember: Member = {
      id: randomId(),
      name: trimmed,
      avatar: finalAvatar,
      fruit: randomFruit
    };
    setMembers(prev => [...prev, newMember]);
    addTripItem(currentTripId, 'members', newMember).catch((err) => {
      console.error('Failed to add member:', err);
      onError?.(formatTripErrorMessage(err));
    });
    return true;
  };

  const handleUpdateMember = (updated: Member): boolean => {
    if (!ensureEditable()) return false;
    const trimmed = updated.name.trim();
    const validationError = validateMemberName(trimmed, members, updated.id);
    if (validationError) {
      onError?.(validationError);
      return false;
    }

    const targetId = String(updated.id);
    const prevMembers = members;
    const oldMember = members.find(m => String(m.id) === targetId);
    const canonicalId = oldMember ? String(oldMember.id) : targetId;
    const normalized = { ...updated, id: canonicalId, name: trimmed };
    const updatedMembers = members.map(m => String(m.id) === canonicalId ? normalized : m);

    const syncCtx = syncContextRef?.current;
    const prevSnapshot = syncCtx
      ? {
          scheduleItems: syncCtx.scheduleItems,
          expenses: syncCtx.expenses,
          bookingFlights: syncCtx.bookingFlights,
          bookingAccommodations: syncCtx.bookingAccommodations,
          bookingCarRentals: syncCtx.bookingCarRentals,
          bookingTickets: syncCtx.bookingTickets,
          planningLists: syncCtx.planningLists,
          journals: syncCtx.journals,
        }
      : null;

    const migration =
      oldMember && oldMember.name !== trimmed && syncCtx
        ? applyMemberRenameAcrossTrip({
            memberId: normalized.id,
            oldName: oldMember.name,
            newName: trimmed,
            members,
            scheduleItems: syncCtx.scheduleItems,
            expenses: syncCtx.expenses,
            bookingFlights: syncCtx.bookingFlights,
            bookingAccommodations: syncCtx.bookingAccommodations,
            bookingCarRentals: syncCtx.bookingCarRentals,
            bookingTickets: syncCtx.bookingTickets,
            planningLists: syncCtx.planningLists,
            journals: syncCtx.journals,
          })
        : null;

    setMembers(updatedMembers);

    if (migration && syncCtx) {
      if (migration.changedScheduleItems.length > 0) {
        syncCtx.setScheduleItems(migration.updatedScheduleItems);
      }
      if (migration.expensesChanged) {
        syncCtx.setExpenses(migration.updatedExpenses);
      }
      if (migration.changedBookingFlights.length > 0) {
        syncCtx.setBookingFlights(migration.updatedBookingFlights);
      }
      if (migration.changedBookingAccommodations.length > 0) {
        syncCtx.setBookingAccommodations(migration.updatedBookingAccommodations);
      }
      if (migration.changedBookingCarRentals.length > 0) {
        syncCtx.setBookingCarRentals(migration.updatedBookingCarRentals);
      }
      if (migration.ticketsChanged) {
        syncCtx.setBookingTickets(migration.updatedBookingTickets);
      }
      if (migration.planningChanged && migration.updatedPlanningLists) {
        syncCtx.setPlanningLists(migration.updatedPlanningLists as PlanningListsState);
      }
      if (migration.changedJournals.length > 0) {
        syncCtx.setJournals(migration.updatedJournals);
      }
    }

    updateTripMemberAndReferences(currentTripId, updatedMembers, migration).catch((err) => {
      console.error('Failed to update member:', err);
      setMembers(prevMembers);
      const latestCtx = syncContextRef?.current;
      if (migration && prevSnapshot && latestCtx) {
        if (migration.changedScheduleItems.length > 0) {
          latestCtx.setScheduleItems(prevSnapshot.scheduleItems);
        }
        if (migration.expensesChanged) {
          latestCtx.setExpenses(prevSnapshot.expenses);
        }
        if (migration.changedBookingFlights.length > 0) {
          latestCtx.setBookingFlights(prevSnapshot.bookingFlights);
        }
        if (migration.changedBookingAccommodations.length > 0) {
          latestCtx.setBookingAccommodations(prevSnapshot.bookingAccommodations);
        }
        if (migration.changedBookingCarRentals.length > 0) {
          latestCtx.setBookingCarRentals(prevSnapshot.bookingCarRentals);
        }
        if (migration.ticketsChanged) {
          latestCtx.setBookingTickets(prevSnapshot.bookingTickets);
        }
        if (migration.planningChanged) {
          latestCtx.setPlanningLists(prevSnapshot.planningLists as PlanningListsState);
        }
        if (migration.changedJournals.length > 0) {
          latestCtx.setJournals(prevSnapshot.journals);
        }
      }
      onError?.(formatTripErrorMessage(err));
    });
    return true;
  };

  const handleDeleteMember = (id: string) => {
    if (!ensureEditable()) return;
    if (members.length > 1) {
      updateTripField(currentTripId, 'members', members.filter(m => m.id !== id)).catch((err) => {
        console.error('Failed to delete member:', err);
        onError?.(formatTripErrorMessage(err));
      });
    }
  };

  const getMemberNames = (ids?: string[]) => {
    if (!ids || ids.length === 0) return '';
    return resolveParticipantIds(ids, members).participantNames.join(', ');
  };

  return {
    members,
    setMembers,
    handleAddMember,
    handleUpdateMember,
    handleDeleteMember,
    getMemberNames
  };
};
