import type {
  BookingAccommodation,
  BookingCarRental,
  BookingFlight,
  BookingTicket,
  Comment,
  Expense,
  Journal,
  Member,
  ScheduleItem,
  TodoItem,
  TravelDocument,
} from '../../types';
import { hasDuplicateMemberName, normalizeMemberNameKey } from './participants';

export interface MemberPlanningListsInput {
  todo: TodoItem[];
  packing: TodoItem[];
  wish: TodoItem[];
  shopping: TodoItem[];
  documents?: TravelDocument[];
}

export interface ApplyMemberRenameParams {
  memberId: string;
  oldName: string;
  newName: string;
  members?: Member[];
  scheduleItems?: ScheduleItem[];
  expenses?: Expense[];
  bookingFlights?: BookingFlight[];
  bookingAccommodations?: BookingAccommodation[];
  bookingCarRentals?: BookingCarRental[];
  bookingTickets?: BookingTicket[];
  planningLists?: MemberPlanningListsInput;
  journals?: Journal[];
}

export interface ApplyMemberRenameResult {
  updatedScheduleItems: ScheduleItem[];
  changedScheduleItems: ScheduleItem[];
  updatedExpenses: Expense[];
  expensesChanged: boolean;
  updatedBookingFlights: BookingFlight[];
  changedBookingFlights: BookingFlight[];
  updatedBookingAccommodations: BookingAccommodation[];
  changedBookingAccommodations: BookingAccommodation[];
  updatedBookingCarRentals: BookingCarRental[];
  changedBookingCarRentals: BookingCarRental[];
  updatedBookingTickets: BookingTicket[];
  ticketsChanged: boolean;
  updatedPlanningLists?: MemberPlanningListsInput;
  planningChanged: boolean;
  updatedJournals: Journal[];
  changedJournals: Journal[];
  hasAnyReferenceChanges: boolean;
}

const createOldNameMatcher = (
  oldName: string,
  memberId: string,
  members?: Member[]
) => {
  const oldTrimmed = oldName.trim();
  const oldNormalized = normalizeMemberNameKey(oldName);
  const allowNormalizedFallback =
    oldNormalized !== '' &&
    (!members || !hasDuplicateMemberName(oldName, members, memberId));

  return (value: unknown): value is string => {
    if (typeof value !== 'string') return false;
    if (value === oldName) return true;
    if (oldTrimmed !== '' && value.trim() === oldTrimmed) return true;
    return allowNormalizedFallback && normalizeMemberNameKey(value) === oldNormalized;
  };
};

const migrateIdArray = (
  entries: string[] | undefined,
  memberId: string,
  matchesOldName: (value: unknown) => value is string
): { next: string[] | undefined; changed: boolean } => {
  if (!Array.isArray(entries)) {
    return { next: entries, changed: false };
  }

  let matchedAny = false;
  const seen = new Set<string>();
  const next: string[] = [];

  for (const rawInput of entries) {
    if (typeof rawInput !== 'string' && typeof rawInput !== 'number') continue;
    const raw = String(rawInput);
    if ((raw.trim() === memberId && rawInput !== memberId) || matchesOldName(raw)) {
      if (rawInput !== memberId) {
        matchedAny = true;
      }
      if (!seen.has(memberId)) {
        seen.add(memberId);
        next.push(memberId);
      }
    } else {
      if (!seen.has(raw)) {
        seen.add(raw);
        next.push(raw);
      }
    }
  }

  if (!matchedAny) {
    return { next: entries, changed: false };
  }

  return { next, changed: true };
};

const migrateNameArray = (
  entries: string[] | undefined,
  newName: string,
  matchesOldName: (value: unknown) => value is string
): { next: string[] | undefined; changed: boolean } => {
  if (!Array.isArray(entries)) {
    return { next: entries, changed: false };
  }

  let matchedAny = false;
  const seen = new Set<string>();
  const next: string[] = [];

  for (const raw of entries) {
    if (typeof raw !== 'string') continue;
    if (raw !== '全體' && raw !== 'all' && matchesOldName(raw)) {
      if (raw !== newName) {
        matchedAny = true;
      }
      if (!seen.has(newName)) {
        seen.add(newName);
        next.push(newName);
      }
    } else {
      if (!seen.has(raw)) {
        seen.add(raw);
        next.push(raw);
      }
    }
  }

  if (!matchedAny) {
    return { next: entries, changed: false };
  }

  return { next, changed: true };
};

const migrateComments = (
  comments: Comment[] | undefined,
  memberId: string,
  matchesOldName: (value: unknown) => value is string
): { next: Comment[] | undefined; changed: boolean } => {
  if (!Array.isArray(comments) || comments.length === 0) {
    return { next: comments, changed: false };
  }

  let changed = false;
  const next = comments.map((comment) => {
    if (comment && matchesOldName(comment.authorId) && comment.authorId !== memberId) {
      changed = true;
      return { ...comment, authorId: memberId };
    }
    return comment;
  });

  return { next: changed ? next : comments, changed };
};

/**
 * 當現有成員僅更改名稱（未刪除或新增）時，將行程所有歷史紀錄中仍以「舊名字」儲存的參考，
 * 同步轉換為穩定的 memberId（分攤/付款/參與欄位）或新名字（待辦/證件/日誌顯示欄位），
 * 避免舊資料找不到成員而被誤判為「已離開的成員」。
 */
export function applyMemberRenameAcrossTrip(
  params: ApplyMemberRenameParams
): ApplyMemberRenameResult {
  const {
    memberId: rawMemberId,
    oldName,
    newName,
    members,
    scheduleItems = [],
    expenses = [],
    bookingFlights = [],
    bookingAccommodations = [],
    bookingCarRentals = [],
    bookingTickets = [],
    planningLists,
    journals = [],
  } = params;

  const memberId = rawMemberId !== undefined && rawMemberId !== null ? String(rawMemberId).trim() : '';
  const safeOldName = typeof oldName === 'string' ? oldName : '';
  const trimmedNewName = typeof newName === 'string' ? newName.trim() : '';
  if (!memberId || !safeOldName.trim() || !trimmedNewName || safeOldName === trimmedNewName) {
    return {
      updatedScheduleItems: scheduleItems,
      changedScheduleItems: [],
      updatedExpenses: expenses,
      expensesChanged: false,
      updatedBookingFlights: bookingFlights,
      changedBookingFlights: [],
      updatedBookingAccommodations: bookingAccommodations,
      changedBookingAccommodations: [],
      updatedBookingCarRentals: bookingCarRentals,
      changedBookingCarRentals: [],
      updatedBookingTickets: bookingTickets,
      ticketsChanged: false,
      updatedPlanningLists: planningLists,
      planningChanged: false,
      updatedJournals: journals,
      changedJournals: [],
      hasAnyReferenceChanges: false,
    };
  }

  const matchesOldName = createOldNameMatcher(safeOldName, memberId, members);

  // 1. Schedule Items (stayDetails, flightDetails, transitDetails, carRental, spotDetails)
  const changedScheduleItems: ScheduleItem[] = [];
  const updatedScheduleItems = scheduleItems.map((item) => {
    if (!item) return item;
    let itemChanged = false;
    let nextItem: ScheduleItem = item;

    if (item.stayDetails) {
      const payersRes = migrateIdArray(item.stayDetails.payers, memberId, matchesOldName);
      const participantsRes = migrateIdArray(item.stayDetails.participants, memberId, matchesOldName);
      if (payersRes.changed || participantsRes.changed) {
        itemChanged = true;
        nextItem = {
          ...nextItem,
          stayDetails: {
            ...item.stayDetails,
            ...(payersRes.changed ? { payers: payersRes.next } : {}),
            ...(participantsRes.changed ? { participants: participantsRes.next } : {}),
          },
        };
      }
    }

    if (item.flightDetails) {
      const flightRes = migrateIdArray(item.flightDetails.participants, memberId, matchesOldName);
      if (flightRes.changed) {
        itemChanged = true;
        nextItem = {
          ...nextItem,
          flightDetails: {
            ...item.flightDetails,
            participants: flightRes.next,
          },
        };
      }
    }

    if (item.transitDetails) {
      const transitRes = migrateIdArray(item.transitDetails.participants, memberId, matchesOldName);
      if (transitRes.changed) {
        itemChanged = true;
        nextItem = {
          ...nextItem,
          transitDetails: {
            ...item.transitDetails,
            participants: transitRes.next,
          },
        };
      }
    }

    if (item.carRental) {
      const carRes = migrateIdArray(item.carRental.participants, memberId, matchesOldName);
      if (carRes.changed) {
        itemChanged = true;
        nextItem = {
          ...nextItem,
          carRental: {
            ...item.carRental,
            participants: carRes.next,
          },
        };
      }
    }

    if (item.spotDetails) {
      const spotRes = migrateIdArray(item.spotDetails.participants, memberId, matchesOldName);
      if (spotRes.changed) {
        itemChanged = true;
        nextItem = {
          ...nextItem,
          spotDetails: {
            ...item.spotDetails,
            participants: spotRes.next,
          },
        };
      }
    }

    if (itemChanged) {
      changedScheduleItems.push(nextItem);
    }
    return nextItem;
  });

  // 2. Expenses (payer, involvedMembers, settledMembers, comments)
  let expensesChanged = false;
  const updatedExpenses = expenses.map((exp) => {
    if (!exp) return exp;
    const rawPayer = (exp as { payer?: unknown }).payer;
    const payerStr = typeof rawPayer === 'string' ? rawPayer : typeof rawPayer === 'number' ? String(rawPayer) : '';
    const payerChanged =
      payerStr !== '' &&
      payerStr !== '公費' &&
      payerStr.trim() !== '公費' &&
      ((matchesOldName(payerStr) && rawPayer !== memberId) || (payerStr.trim() === memberId && rawPayer !== memberId));
    const involvedRes = migrateIdArray(exp.involvedMembers, memberId, matchesOldName);
    const settledRes = migrateIdArray(exp.settledMembers, memberId, matchesOldName);
    const commentsRes = migrateComments(exp.comments, memberId, matchesOldName);

    if (!payerChanged && !involvedRes.changed && !settledRes.changed && !commentsRes.changed) {
      return exp;
    }

    expensesChanged = true;
    return {
      ...exp,
      ...(payerChanged ? { payer: memberId } : {}),
      ...(involvedRes.changed ? { involvedMembers: involvedRes.next } : {}),
      ...(settledRes.changed ? { settledMembers: settledRes.next } : {}),
      ...(commentsRes.changed ? { comments: commentsRes.next } : {}),
    };
  });

  // 3. Bookings (Flights, Accommodations, CarRentals, Tickets)
  const changedBookingFlights: BookingFlight[] = [];
  const updatedBookingFlights = bookingFlights.map((flight) => {
    if (!flight) return flight;
    const res = migrateIdArray(flight.participants, memberId, matchesOldName);
    if (!res.changed) return flight;
    const nextFlight: BookingFlight = { ...flight, participants: res.next || [] };
    changedBookingFlights.push(nextFlight);
    return nextFlight;
  });

  const changedBookingAccommodations: BookingAccommodation[] = [];
  const updatedBookingAccommodations = bookingAccommodations.map((acc) => {
    if (!acc) return acc;
    const res = migrateIdArray(acc.participants, memberId, matchesOldName);
    if (!res.changed) return acc;
    const nextAcc: BookingAccommodation = { ...acc, participants: res.next || [] };
    changedBookingAccommodations.push(nextAcc);
    return nextAcc;
  });

  const changedBookingCarRentals: BookingCarRental[] = [];
  const updatedBookingCarRentals = bookingCarRentals.map((car) => {
    if (!car) return car;
    const res = migrateIdArray(car.participants, memberId, matchesOldName);
    if (!res.changed) return car;
    const nextCar: BookingCarRental = { ...car, participants: res.next || [] };
    changedBookingCarRentals.push(nextCar);
    return nextCar;
  });

  let ticketsChanged = false;
  const updatedBookingTickets = bookingTickets.map((ticket) => {
    if (!ticket) return ticket;
    const res = migrateIdArray(ticket.participants, memberId, matchesOldName);
    if (!res.changed) return ticket;
    ticketsChanged = true;
    return { ...ticket, participants: res.next || [] };
  });

  // 4. Planning Lists (todo, packing, wish, shopping, documents)
  let planningChanged = false;
  let updatedPlanningLists: MemberPlanningListsInput | undefined = planningLists;

  if (planningLists) {
    const migrateTodoList = (list: TodoItem[] | undefined): { next: TodoItem[]; changed: boolean } => {
      if (!Array.isArray(list)) return { next: [], changed: false };
      let listChanged = false;
      const next = list.map((todo) => {
        if (!todo) return todo;
        let itemChanged = false;
        let nextAssignee = todo.assignee;

        if (typeof todo.assignee === 'string') {
          if (
            todo.assignee !== '全體' &&
            todo.assignee !== 'all' &&
            matchesOldName(todo.assignee) &&
            todo.assignee !== trimmedNewName
          ) {
            nextAssignee = trimmedNewName;
            itemChanged = true;
          }
        } else if (Array.isArray(todo.assignee)) {
          const assigneeRes = migrateNameArray(todo.assignee, trimmedNewName, matchesOldName);
          if (assigneeRes.changed && assigneeRes.next) {
            nextAssignee = assigneeRes.next;
            itemChanged = true;
          }
        }

        const completedRes = migrateNameArray(todo.completedBy, trimmedNewName, matchesOldName);
        if (completedRes.changed) {
          itemChanged = true;
        }

        const commentsRes = migrateComments(todo.comments, memberId, matchesOldName);
        if (commentsRes.changed) {
          itemChanged = true;
        }

        if (!itemChanged) return todo;
        listChanged = true;
        return {
          ...todo,
          assignee: nextAssignee,
          ...(completedRes.changed ? { completedBy: completedRes.next } : {}),
          ...(commentsRes.changed ? { comments: commentsRes.next } : {}),
        };
      });
      return { next: listChanged ? next : list, changed: listChanged };
    };

    const todoRes = migrateTodoList(planningLists.todo);
    const packingRes = migrateTodoList(planningLists.packing);
    const wishRes = migrateTodoList(planningLists.wish);
    const shoppingRes = migrateTodoList(planningLists.shopping);

    let docsChanged = false;
    const rawDocs = planningLists.documents || [];
    const nextDocs = rawDocs.map((docItem) => {
      if (!docItem) return docItem;
      const holderChanged =
        docItem.holder !== '全體' &&
        matchesOldName(docItem.holder) &&
        docItem.holder !== trimmedNewName;
      const commentsRes = migrateComments(docItem.comments, memberId, matchesOldName);
      if (!holderChanged && !commentsRes.changed) return docItem;
      docsChanged = true;
      return {
        ...docItem,
        ...(holderChanged ? { holder: trimmedNewName } : {}),
        ...(commentsRes.changed ? { comments: commentsRes.next } : {}),
      };
    });

    if (
      todoRes.changed ||
      packingRes.changed ||
      wishRes.changed ||
      shoppingRes.changed ||
      docsChanged
    ) {
      planningChanged = true;
      updatedPlanningLists = {
        ...planningLists,
        todo: todoRes.next,
        packing: packingRes.next,
        wish: wishRes.next,
        shopping: shoppingRes.next,
        ...(planningLists.documents !== undefined
          ? { documents: docsChanged ? nextDocs : planningLists.documents }
          : {}),
      };
    }
  }

  // 5. Journals (author, comments)
  const changedJournals: Journal[] = [];
  const updatedJournals = journals.map((journal) => {
    if (!journal) return journal;
    const authorChanged = matchesOldName(journal.author) && journal.author !== trimmedNewName;
    const commentsRes = migrateComments(journal.comments, memberId, matchesOldName);
    if (!authorChanged && !commentsRes.changed) return journal;
    const nextJournal: Journal = {
      ...journal,
      ...(authorChanged ? { author: trimmedNewName } : {}),
      ...(commentsRes.changed ? { comments: commentsRes.next } : {}),
    };
    changedJournals.push(nextJournal);
    return nextJournal;
  });

  const hasAnyReferenceChanges =
    changedScheduleItems.length > 0 ||
    expensesChanged ||
    changedBookingFlights.length > 0 ||
    changedBookingAccommodations.length > 0 ||
    changedBookingCarRentals.length > 0 ||
    ticketsChanged ||
    planningChanged ||
    changedJournals.length > 0;

  return {
    updatedScheduleItems,
    changedScheduleItems,
    updatedExpenses,
    expensesChanged,
    updatedBookingFlights,
    changedBookingFlights,
    updatedBookingAccommodations,
    changedBookingAccommodations,
    updatedBookingCarRentals,
    changedBookingCarRentals,
    updatedBookingTickets,
    ticketsChanged,
    updatedPlanningLists,
    planningChanged,
    updatedJournals,
    changedJournals,
    hasAnyReferenceChanges,
  };
}
