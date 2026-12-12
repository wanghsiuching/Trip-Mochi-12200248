import { describe, it, expect } from 'vitest';
import { applyMemberRenameAcrossTrip } from './memberRename';
import {
  hasDuplicateMemberName,
  resolveParticipantIds,
  resolveSingleMember,
  validateMemberName,
} from './participants';
import { resolveStayDetails } from './splitCost';
import type {
  BookingAccommodation,
  BookingCarRental,
  BookingFlight,
  BookingTicket,
  Expense,
  Journal,
  Member,
  ScheduleItem,
} from '../../types';

describe('成員更名同步與重複名稱限制', () => {
  it('住宿卡片以舊名稱儲存分攤人員時，成員更名後不會變成「已離開的成員」且分攤金額不變', () => {
    const members: Member[] = [
      { id: 'm1', name: 'Show' },
      { id: 'm2', name: '旅伴A' },
      { id: 'm3', name: '旅伴B' },
      { id: 'm4', name: '旅伴C' },
    ];

    let scheduleItems: ScheduleItem[] = [
      {
        id: 'stay-colmar',
        date: '2027-10-15',
        time: '16:00',
        title: '法國-科爾馬Colmar(Airbnb)',
        type: 'stay',
        location: 'Colmar',
        stayDetails: {
          totalAmount: 4246.44,
          currency: 'TWD',
          feeEnabled: true,
          feeRate: 0.015,
          payers: ['Show', '旅伴A', '旅伴B', '旅伴C'],
          participants: ['Show', '旅伴A', '旅伴B', '旅伴C'],
          checkIn: '2027-10-15',
          checkOut: '2027-10-16',
        },
      },
    ];

    const beforeStay = resolveStayDetails(scheduleItems[0].stayDetails, members);
    expect(beforeStay.payerNames).toEqual(['Show', '旅伴A', '旅伴B', '旅伴C']);
    expect(beforeStay.missingParticipantEntries).toEqual([]);
    expect(beforeStay.perPerson).toBe(1078);

    // 依序更改 3 位成員名稱（不是刪除或新增）
    const renames: Array<{ id: string; oldName: string; newName: string }> = [
      { id: 'm2', oldName: '旅伴A', newName: '阿明' },
      { id: 'm3', oldName: '旅伴B', newName: '小美' },
      { id: 'm4', oldName: '旅伴C', newName: 'Ken' },
    ];

    let updatedMembers = [...members];
    for (const r of renames) {
      updatedMembers = updatedMembers.map((m) =>
        m.id === r.id ? { ...m, name: r.newName } : m
      );
      const res = applyMemberRenameAcrossTrip({
        memberId: r.id,
        oldName: r.oldName,
        newName: r.newName,
        scheduleItems,
      });
      scheduleItems = res.updatedScheduleItems;
    }

    expect(scheduleItems[0].stayDetails?.payers).toEqual(['Show', 'm2', 'm3', 'm4']);
    const afterStay = resolveStayDetails(scheduleItems[0].stayDetails, updatedMembers);
    expect(afterStay.missingParticipantEntries).toEqual([]);
    expect(afterStay.payerNames).toEqual(['Show', '阿明', '小美', 'Ken']);
    expect(afterStay.perPerson).toBe(1078);
  });

  it('應同步更新所有行程項目、記帳、預訂、清單（保留全體/公費）、證件與日誌，且僅標記實際異動的項目', () => {
    const scheduleItems: ScheduleItem[] = [
      {
        id: 'stay-1',
        date: '2026-05-01',
        time: '15:00',
        title: '飯店',
        type: 'stay',
        location: '東京',
        stayDetails: {
          payers: ['m1', '小明', 'removed-user'],
          participants: ['小明'],
        },
      },
      {
        id: 'flight-1',
        date: '2026-05-01',
        time: '09:00',
        title: '去程班機',
        type: 'flight',
        location: 'NRT',
        flightDetails: { participants: ['小明', 'm2'] },
      },
      {
        id: 'transit-1',
        date: '2026-05-02',
        time: '10:00',
        title: '新幹線',
        type: 'transport',
        location: '東京站',
        transitDetails: {
          legs: [],
          fare: { currency: 'JPY' },
          participants: ['小明'],
        },
      },
      {
        id: 'car-1',
        date: '2026-05-03',
        time: '09:00',
        title: '自駕',
        type: 'transport',
        location: '富士山',
        carRental: {
          hasRental: true,
          participants: ['小明'],
        },
      },
      {
        id: 'spot-1',
        date: '2026-05-04',
        time: '13:00',
        title: '樂園',
        type: 'spot',
        location: '東京',
        spotDetails: { hasTicket: true, participants: ['小明', 'm1'] },
      },
      {
        id: 'untouched-spot',
        date: '2026-05-05',
        time: '11:00',
        title: '無關景點',
        type: 'spot',
        location: '淺草',
        spotDetails: { hasTicket: false, participants: ['m2'] },
      },
    ];

    const expenses: Expense[] = [
      {
        id: 'exp-1',
        amount: 500,
        title: '晚餐',
        currency: 'TWD',
        payer: '小明',
        paymentMethod: '現金',
        location: '東京',
        image: null,
        date: '2026-05-01',
        time: '19:00',
        involvedMembers: ['小明', 'm1', 'm2'],
        settledMembers: ['小明'],
      },
      {
        id: 'exp-public',
        amount: 1000,
        title: '公費儲值',
        currency: 'TWD',
        payer: '公費',
        paymentMethod: '公費',
        location: '東京',
        image: null,
        date: '2026-05-01',
        time: '10:00',
        category: 'public_fund',
        fundType: 'expense',
        involvedMembers: ['m1', 'm2'],
      },
    ];

    const bookingFlights: BookingFlight[] = [
      {
        id: 'bf-1',
        airline: 'ANA',
        code: 'NH852',
        date: '2026-05-01',
        arrivalDate: '2026-05-01',
        origin: 'TSA',
        originCity: '台北',
        dest: 'HND',
        destCity: '東京',
        duration: '3h',
        aircraft: '787',
        checkedBag: '23kg',
        carryOnBag: '7kg',
        baggage: '',
        color: '',
        purchaseDate: '2026-01-01',
        platform: '',
        type: '去程',
        tripType: 'oneway',
        cost: 12000,
        currency: 'TWD',
        hasServiceFee: false,
        serviceFeePercentage: 0,
        participants: ['小明', 'm2'],
        note: '',
      },
    ];

    const bookingAccommodations: BookingAccommodation[] = [
      {
        id: 'ba-1',
        name: 'Shinjuku Hotel',
        city: '東京',
        platform: 'Agoda',
        address: 'Tokyo',
        checkInDate: '2026-05-01',
        checkOutDate: '2026-05-03',
        nights: 2,
        cost: 8000,
        currency: 'TWD',
        hasServiceFee: false,
        serviceFeePercentage: 0,
        participants: ['小明'],
        note: '',
      },
    ];

    const bookingCarRentals: BookingCarRental[] = [
      {
        id: 'bc-1',
        company: 'Toyota',
        platform: '',
        carModel: 'Yaris',
        pickupDate: '2026-05-03',
        pickupLocation: '東京',
        returnDate: '2026-05-04',
        returnLocation: '東京',
        note: '',
        price: 3000,
        currency: 'TWD',
        hasServiceFee: false,
        serviceFeePercentage: 0,
        participants: ['小明', 'm1'],
        hasRental: true,
      },
    ];

    const bookingTickets: BookingTicket[] = [
      {
        id: 'bt-1',
        name: 'TeamLab',
        date: '2026-05-02',
        cost: 1000,
        currency: 'TWD',
        participants: ['小明'],
      },
    ];

    const planningLists = {
      todo: [
        { id: 't1', text: '換匯', done: false, assignee: '小明' },
        { id: 't2', text: '訂網卡', done: false, assignee: ['小明', 'Anita'], completedBy: ['小明'] },
        { id: 't3', text: '帶護照', done: false, assignee: '全體', completedBy: ['小明'] },
      ],
      packing: [{ id: 'p1', text: '行動電源', done: false, assignee: '小明' }],
      wish: [{ id: 'w1', text: '晴空塔', done: false, assignee: '小明' }],
      shopping: [{ id: 's1', text: '伴手禮', done: false, assignee: '小明' }],
      documents: [
        { id: 'd1', title: '護照', category: 'passport' as const, holder: '小明' },
        { id: 'd2', title: '保險單', category: 'insurance' as const, holder: '全體' },
      ],
    };

    const journals: Journal[] = [
      { id: 'j1', date: '2026-05-01', author: '小明', content: 'Day 1', photos: [] },
      { id: 'j2', date: '2026-05-02', author: 'Anita', content: 'Day 2', photos: [] },
    ];

    const result = applyMemberRenameAcrossTrip({
      memberId: 'm1',
      oldName: '小明',
      newName: '大明',
      scheduleItems,
      expenses,
      bookingFlights,
      bookingAccommodations,
      bookingCarRentals,
      bookingTickets,
      planningLists,
      journals,
    });

    expect(result.hasAnyReferenceChanges).toBe(true);
    // 未受影響的 untouched-spot 不應被寫入子集合
    expect(result.changedScheduleItems.map((i) => i.id)).toEqual([
      'stay-1',
      'flight-1',
      'transit-1',
      'car-1',
      'spot-1',
    ]);
    // 混合 id + 舊名應去重且保留已刪除成員
    expect(result.updatedScheduleItems[0].stayDetails?.payers).toEqual(['m1', 'removed-user']);
    expect(result.updatedScheduleItems[0].stayDetails?.participants).toEqual(['m1']);
    expect(result.updatedScheduleItems[1].flightDetails?.participants).toEqual(['m1', 'm2']);
    expect(result.updatedScheduleItems[2].transitDetails?.participants).toEqual(['m1']);
    expect(result.updatedScheduleItems[3].carRental?.participants).toEqual(['m1']);
    expect(result.updatedScheduleItems[4].spotDetails?.participants).toEqual(['m1']);

    // 記帳（保留「公費」）
    expect(result.expensesChanged).toBe(true);
    expect(result.updatedExpenses[0].payer).toBe('m1');
    expect(result.updatedExpenses[0].involvedMembers).toEqual(['m1', 'm2']);
    expect(result.updatedExpenses[0].settledMembers).toEqual(['m1']);
    expect(result.updatedExpenses[1].payer).toBe('公費');

    // 預訂
    expect(result.changedBookingFlights).toHaveLength(1);
    expect(result.updatedBookingFlights[0].participants).toEqual(['m1', 'm2']);
    expect(result.updatedBookingAccommodations[0].participants).toEqual(['m1']);
    expect(result.updatedBookingCarRentals[0].participants).toEqual(['m1']);
    expect(result.ticketsChanged).toBe(true);
    expect(result.updatedBookingTickets[0].participants).toEqual(['m1']);

    // 規劃與證件（保留「全體」）
    expect(result.planningChanged).toBe(true);
    expect(result.updatedPlanningLists?.todo[0].assignee).toBe('大明');
    expect(result.updatedPlanningLists?.todo[1].assignee).toEqual(['大明', 'Anita']);
    expect(result.updatedPlanningLists?.todo[1].completedBy).toEqual(['大明']);
    expect(result.updatedPlanningLists?.todo[2].assignee).toBe('全體');
    expect(result.updatedPlanningLists?.todo[2].completedBy).toEqual(['大明']);
    expect(result.updatedPlanningLists?.packing[0].assignee).toBe('大明');
    expect(result.updatedPlanningLists?.wish[0].assignee).toBe('大明');
    expect(result.updatedPlanningLists?.shopping[0].assignee).toBe('大明');
    expect(result.updatedPlanningLists?.documents?.[0].holder).toBe('大明');
    expect(result.updatedPlanningLists?.documents?.[1].holder).toBe('全體');

    // 日誌僅更新對應作者
    expect(result.changedJournals.map((j) => j.id)).toEqual(['j1']);
    expect(result.updatedJournals[0].author).toBe('大明');
    expect(result.updatedJournals[1].author).toBe('Anita');
  });

  it('僅更換頭像（名稱未變更）時不應改動任何關聯資料；僅更改大小寫時則需遷移', () => {
    const scheduleItems: ScheduleItem[] = [
      {
        id: 'stay-1',
        date: '2026-05-01',
        time: '15:00',
        title: '飯店',
        type: 'stay',
        location: '東京',
        stayDetails: { payers: ['show'] },
      },
    ];

    const avatarOnly = applyMemberRenameAcrossTrip({
      memberId: 'm1',
      oldName: 'show',
      newName: 'show',
      scheduleItems,
    });
    expect(avatarOnly.hasAnyReferenceChanges).toBe(false);
    expect(avatarOnly.changedScheduleItems).toEqual([]);

    const caseChange = applyMemberRenameAcrossTrip({
      memberId: 'm1',
      oldName: 'show',
      newName: 'Show',
      scheduleItems,
    });
    expect(caseChange.hasAnyReferenceChanges).toBe(true);
    expect(caseChange.updatedScheduleItems[0].stayDetails?.payers).toEqual(['m1']);
  });

  it('hasDuplicateMemberName 與 validateMemberName 應阻擋空白、大小寫、多餘空白重名及系統保留名稱「全體」「公費」', () => {
    const members: Member[] = [
      { id: 'm1', name: 'Show' },
      { id: 'm2', name: 'Alice Chen' },
    ];

    expect(hasDuplicateMemberName('show', members)).toBe(true);
    expect(hasDuplicateMemberName('  SHOW  ', members)).toBe(true);
    expect(hasDuplicateMemberName('alice   chen', members)).toBe(true);
    expect(hasDuplicateMemberName('Show', members, 'm1')).toBe(false);

    expect(validateMemberName('   ', members)).toBe('請輸入成員姓名');
    expect(validateMemberName('全體', members)).toBe('「全體」與「公費」為系統保留名稱，請改用其他姓名');
    expect(validateMemberName(' 公費 ', members)).toBe('「全體」與「公費」為系統保留名稱，請改用其他姓名');
    expect(validateMemberName('show', members)).toBe('成員名稱不可重複，請使用不同姓名');
    expect(validateMemberName('Show', members, 'm2')).toBe('成員名稱不可重複，請使用不同姓名');
    expect(validateMemberName('Show', members, 'm1')).toBeNull();
    expect(validateMemberName('新旅伴', members)).toBeNull();
  });

  it('分帳紀錄含空值付款人、大小寫／多餘空白差異或數字型舊 ID 時，更名同步不中斷且不會變為「已離開的成員」', () => {
    const legacyMembers = [
      { id: 1 as unknown as string, name: 'Alice Chen' },
      { id: 'm2', name: 'Bob' },
    ];

    const expenses = [
      {
        id: 'exp-missing-payer',
        amount: 200,
        title: '零食',
        currency: 'TWD',
        payer: undefined as unknown as string,
        paymentMethod: '現金',
        location: '',
        image: null,
        date: '2026-05-01',
        time: '12:00',
        involvedMembers: ['alice   chen', 'm2'],
        settledMembers: ['ALICE CHEN'],
      },
      {
        id: 'exp-numeric-id',
        amount: 1000,
        title: '交通票',
        currency: 'TWD',
        payer: 1 as unknown as string,
        paymentMethod: '現金',
        location: '',
        image: null,
        date: '2026-05-01',
        time: '14:00',
        involvedMembers: [1 as unknown as string, 'm2'],
      },
      {
        id: 'exp-deposit',
        amount: 3000,
        title: '公費入金',
        currency: 'TWD',
        payer: ' alice  chen ',
        paymentMethod: '現金',
        location: '',
        image: null,
        date: '2026-05-01',
        time: '09:00',
        category: 'public_fund',
        fundType: 'deposit',
        involvedMembers: [],
      },
    ] as Expense[];

    const result = applyMemberRenameAcrossTrip({
      memberId: '1',
      oldName: 'Alice Chen',
      newName: '小愛',
      members: legacyMembers,
      expenses,
    });

    expect(result.expensesChanged).toBe(true);
    expect(result.updatedExpenses[0].involvedMembers).toEqual(['1', 'm2']);
    expect(result.updatedExpenses[0].settledMembers).toEqual(['1']);
    expect(result.updatedExpenses[1].payer).toBe('1');
    expect(result.updatedExpenses[1].involvedMembers).toEqual(['1', 'm2']);
    expect(result.updatedExpenses[2].payer).toBe('1');

    const renamedMembers: Member[] = [
      { id: '1', name: '小愛' },
      { id: 'm2', name: 'Bob' },
    ];
    expect(resolveSingleMember(result.updatedExpenses[1].payer, renamedMembers).name).toBe('小愛');
    expect(resolveSingleMember(result.updatedExpenses[2].payer, renamedMembers).isMissing).toBe(false);
    expect(resolveParticipantIds(result.updatedExpenses[0].involvedMembers, renamedMembers)).toMatchObject({
      participantIds: ['1', 'm2'],
      participantNames: ['小愛', 'Bob'],
      missingEntries: [],
      hasDeletedMembers: false,
    });
  });

  it('舊行程若同時存在僅大小寫不同的兩位成員，更名不應誤遷另一位成員的紀錄', () => {
    const duplicateLegacyMembers: Member[] = [
      { id: 'm1', name: 'Show' },
      { id: 'm2', name: 'show' },
    ];
    const expenses: Expense[] = [
      {
        id: 'exp-1',
        amount: 300,
        title: '咖啡',
        currency: 'TWD',
        payer: 'show',
        paymentMethod: '現金',
        location: '',
        image: null,
        date: '2026-05-01',
        time: '15:00',
        involvedMembers: ['Show', 'show'],
      },
    ];

    const result = applyMemberRenameAcrossTrip({
      memberId: 'm1',
      oldName: 'Show',
      newName: '大秀',
      members: duplicateLegacyMembers,
      expenses,
    });

    expect(result.updatedExpenses[0].payer).toBe('show');
    expect(result.updatedExpenses[0].involvedMembers).toEqual(['m1', 'show']);
  });
});
