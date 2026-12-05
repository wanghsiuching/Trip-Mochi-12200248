import { describe, it, expect } from 'vitest';
import {
  buildDuplicateTripPayload,
  partitionWritesIntoBatches,
  SubcollectionWriteOp,
} from './duplicateTripHelpers';
import type { ScheduleItem } from '../../types';

describe('duplicateTripHelpers', () => {
  it('merges legacy root scheduleItems with subcollection items while preserving all試算 details', () => {
    const legacyStay: ScheduleItem = {
      id: 'stay-legacy',
      date: '2026-10-15',
      time: '15:00',
      title: 'Legacy Hotel',
      type: 'stay',
      location: 'Basel',
      stayDetails: {
        totalAmount: 18000,
        currency: 'TWD',
        payers: ['m1', 'm2'],
        feeEnabled: true,
        feeRate: 0.015,
        includeInBudget: true,
        checkIn: '2026-10-15',
        checkOut: '2026-10-18',
      },
    };

    const staleRootTransit: ScheduleItem = {
      id: 'tr-1',
      date: '2026-10-15',
      time: '09:00',
      title: 'Basel -> Colmar',
      type: 'transport',
      location: 'Basel SBB',
      transitDetails: {
        legs: [],
        fare: { originalPrice: '10', ticketCount: 1, currency: 'CHF' },
        participants: ['m1'],
        includeInBudget: false,
      },
    };

    const updatedSubTransit: ScheduleItem = {
      id: 'tr-1',
      date: '2026-10-15',
      time: '09:00',
      title: 'Basel -> Colmar',
      type: 'transport',
      location: 'Basel SBB',
      transitDetails: {
        legs: [
          {
            id: 'leg-1',
            fromStation: 'Basel SBB',
            toStation: 'Colmar',
            departureTime: '09:00',
            arrivalTime: '09:45',
            transportType: 'train',
          },
        ],
        fare: {
          passUsed: 'pass_discount',
          originalPrice: '34',
          discountedPrice: '17',
          ticketCount: 4,
          currency: 'CHF',
          hasServiceFee: true,
          serviceFeePercentage: '1.5',
          extraFees: [{ id: 'ex-1', name: '訂位費', amount: '5', currency: 'CHF', hasServiceFee: false }],
        },
        participants: ['m1', 'm2', 'm3', 'm4'],
        includeInBudget: true,
        isPotential: false,
      },
    };

    const { rootDoc, writes } = buildDuplicateTripPayload(
      {
        id: 'ORIG01',
        name: '瑞士CH義大利IT秋季18天旅遊',
        members: [{ id: 'm1', name: 'A' }, { id: 'm2', name: 'B' }],
        scheduleOrder: ['tr-1', 'stay-legacy'],
        scheduleItems: [legacyStay, staleRootTransit],
        flights: [{ id: 101, airline: 'EY', cost: 32000 }],
        accommodations: [],
        carRentals: [],
        pocketItems: [],
        journals: [],
      },
      'COPY02',
      { seconds: 1234567, nanoseconds: 0 },
      {
        scheduleItems: [{ docId: 'tr-1', data: updatedSubTransit }],
        pocketItems: [],
        journals: [],
        flights: [],
        accommodations: [{ docId: '201', data: { id: 201, name: 'Colmar Stay', totalCost: 24000 } }],
        carRentals: [],
      }
    );

    expect(rootDoc.id).toBe('COPY02');
    expect(rootDoc.name).toBe('瑞士CH義大利IT秋季18天旅遊 (副本)');
    expect(rootDoc.scheduleOrder).toEqual(['tr-1', 'stay-legacy']);
    expect(rootDoc.scheduleItems).toEqual([]);
    expect(rootDoc.flights).toEqual([]);

    const copiedScheduleWrites = writes.filter((w) => w.collectionName === 'scheduleItems');
    expect(copiedScheduleWrites).toHaveLength(2);

    const copiedStay = copiedScheduleWrites.find((w) => w.docId === 'stay-legacy')?.data;
    expect(copiedStay.stayDetails.totalAmount).toBe(18000);
    expect(copiedStay.stayDetails.feeEnabled).toBe(true);

    const copiedTransit = copiedScheduleWrites.find((w) => w.docId === 'tr-1')?.data;
    expect(copiedTransit.transitDetails.fare.discountedPrice).toBe('17');
    expect(copiedTransit.transitDetails.fare.ticketCount).toBe(4);
    expect(copiedTransit.transitDetails.fare.extraFees).toHaveLength(1);

    const copiedFlights = writes.filter((w) => w.collectionName === 'flights');
    expect(copiedFlights).toHaveLength(1);
    expect(copiedFlights[0].data.cost).toBe(32000);

    const copiedAcc = writes.filter((w) => w.collectionName === 'accommodations');
    expect(copiedAcc).toHaveLength(1);
    expect(copiedAcc[0].data.totalCost).toBe(24000);
  });

  it('builds complete duplicate writes from live snapshotData without subcollection argument', () => {
    const { rootDoc, writes } = buildDuplicateTripPayload(
      {
        id: 'LIVE01',
        name: '日本關西',
        scheduleItems: [{ id: 's1', date: '2026-11-01', time: '10:00', title: '清水寺', type: 'spot', location: '京都' }],
        pocketItems: [{ id: 'p1', title: '抹茶店', category: 'food', images: ['data:image/jpeg;base64,AAA'] }],
        journals: [],
        flights: [],
        accommodations: [],
        carRentals: [],
      },
      'COPY99',
      { seconds: 1000, nanoseconds: 0 }
    );

    expect(rootDoc.name).toBe('日本關西 (副本)');
    expect(writes).toHaveLength(2);
    expect(writes.map((w) => w.collectionName)).toEqual(['scheduleItems', 'pocketItems']);
  });

  it('partitions writes by both byte budget and op count to prevent batch overflow', () => {
    const largeString = 'x'.repeat(600_000);
    const ops: SubcollectionWriteOp[] = [
      { collectionName: 'scheduleItems', docId: '1', data: { id: '1', img: largeString } },
      { collectionName: 'scheduleItems', docId: '2', data: { id: '2', img: largeString } },
      { collectionName: 'scheduleItems', docId: '3', data: { id: '3', img: largeString } },
      { collectionName: 'scheduleItems', docId: '4', data: { id: '4', img: 'small' } },
      { collectionName: 'scheduleItems', docId: '5', data: { id: '5', img: 'small' } },
    ];

    // Max 10 ops, max 1.3 MB per batch -> docs 1 & 2 (~1.2MB) in batch 1, doc 3 + 4 + 5 in batch 2
    const batches = partitionWritesIntoBatches(ops, 10, 1_300_000);
    expect(batches).toHaveLength(2);
    expect(batches[0].map((b) => b.docId)).toEqual(['1', '2']);
    expect(batches[1].map((b) => b.docId)).toEqual(['3', '4', '5']);

    // Also respects maxOpsPerBatch even when tiny
    const opsBatches = partitionWritesIntoBatches(ops, 2, 10_000_000);
    expect(opsBatches).toHaveLength(3);
    expect(opsBatches.map((b) => b.length)).toEqual([2, 2, 1]);
  });

  it('assigns new ownerUid, memberUids, memberCount, dayCount, and fresh limits on duplicate', () => {
    const { rootDoc } = buildDuplicateTripPayload(
      {
        id: 'ORIG99',
        name: '瑞士行',
        ownerUid: 'old-owner',
        memberUids: ['old-owner', 'friend-1'],
        memberCount: 2,
        claimedFromLegacy: true,
        tripDays: [{ date: '2026-10-01', location: 'D1' }, { date: '2026-10-02', location: 'D2' }],
        limits: { maxDays: 30, maxMembers: 20, expiresAt: null, locked: true },
      },
      'COPY88',
      { seconds: 2000, nanoseconds: 0 },
      undefined,
      {
        ownerUid: 'new-owner',
        limits: { maxDays: 14, maxMembers: 10, expiresAt: null, locked: false },
      }
    );

    expect(rootDoc.ownerUid).toBe('new-owner');
    expect(rootDoc.memberUids).toEqual(['new-owner']);
    expect(rootDoc.memberCount).toBe(1);
    expect(rootDoc.dayCount).toBe(2);
    expect(rootDoc.claimedFromLegacy).toBeUndefined();
    expect(rootDoc.limits).toEqual({ maxDays: 14, maxMembers: 10, expiresAt: null, locked: false });
  });
});

