import { describe, it, expect } from 'vitest';
import {
  buildCopiedScheduleItem,
  doesScheduleItemHaveCost,
  getScheduleItemCostSummary,
} from './copyScheduleItem';
import { resolveStayDetails, resolveTransitDetails } from './splitCost';
import type { ScheduleItem } from '../../types';

describe('copyScheduleItem', () => {
  const stayItem: ScheduleItem = {
    id: 'stay-1',
    order: 3,
    date: '2026-10-15',
    time: '15:00',
    title: 'Colmar Hotel',
    type: 'stay',
    location: 'Colmar',
    checkIn: '15:00',
    checkOut: '11:00',
    meals: { breakfast: true, dinner: false },
    notes: '含早餐',
    stayDetails: {
      totalAmount: 20000,
      currency: 'TWD',
      payers: ['m1', 'm2'],
      feeEnabled: true,
      feeRate: 0.015,
      includeInBudget: true,
      checkIn: '2026-10-15',
      checkOut: '2026-10-20',
    },
  };

  it('detects cost & breakdownLines on stay item and clears cost when includeCost is false', () => {
    expect(doesScheduleItemHaveCost(stayItem)).toBe(true);
    const summary = getScheduleItemCostSummary(stayItem);
    expect(summary).toMatchObject({
      hasCost: true,
      label: '住宿總價',
      amountText: 'TWD 20,000',
      includeInBudget: true,
    });
    expect(summary.breakdownLines).toEqual([
      '手續費 (1.5%)：+TWD 300',
      '含費合計：TWD 20,300',
      '住宿晚數：共 5 晚',
      '分攤試算 (2 人)：每人 TWD 10,150（每人每晚約 TWD 2,030）',
      '預算設定：列入旅程總預算',
    ]);

    const copiedNoCost = buildCopiedScheduleItem(stayItem, '2026-10-16', false);
    expect((copiedNoCost as any).id).toBeUndefined();
    expect((copiedNoCost as any).order).toBeUndefined();
    expect(copiedNoCost.date).toBe('2026-10-16');
    expect(copiedNoCost.title).toBe('Colmar Hotel');
    expect(copiedNoCost.meals).toEqual({ breakfast: true, dinner: false });
    expect(copiedNoCost.notes).toBe('含早餐');

    const resolved = resolveStayDetails(copiedNoCost.stayDetails, []);
    expect(resolved.totalAmount).toBeUndefined();
    expect(resolved.perPerson).toBeNull();
    expect(resolved.isLegacy).toBe(false);
  });

  it('preserves full cost and split calculations when includeCost is true on stay item', () => {
    const copiedWithCost = buildCopiedScheduleItem(stayItem, '2026-10-16', true);
    const resolved = resolveStayDetails(copiedWithCost.stayDetails, [
      { id: 'm1', name: 'A' },
      { id: 'm2', name: 'B' },
    ]);
    expect(resolved.totalAmount).toBe(20000);
    expect(resolved.feeEnabled).toBe(true);
    expect(resolved.perPerson).toBe(10150);
    expect(resolved.nights).toBe(5);
  });

  it('keeps pass_free transit calculation metadata intact even when includeCost is false', () => {
    const passFreeTransit: ScheduleItem = {
      id: 'tr-free',
      date: '2026-10-15',
      time: '08:30',
      title: 'Zurich -> Bern (Swiss Pass)',
      type: 'transport',
      location: 'Zurich HB',
      transitDetails: {
        legs: [
          {
            id: 'leg-1',
            fromStation: 'Zurich HB',
            toStation: 'Bern',
            departureTime: '08:30',
            arrivalTime: '09:30',
            transportType: 'train',
          },
        ],
        fare: {
          passUsed: 'pass_free',
          originalPrice: '50',
          discountedPrice: '0',
          ticketCount: 4,
          currency: 'CHF',
          hasServiceFee: false,
          extraFees: [],
          notes: 'Pass 免費搭乘',
        },
        participants: ['m1', 'm2', 'm3', 'm4'],
        includeInBudget: false,
        isPotential: true,
      },
    };

    expect(doesScheduleItemHaveCost(passFreeTransit)).toBe(false);
    const copied = buildCopiedScheduleItem(passFreeTransit, '2026-10-16', false);
    expect(copied.transitDetails?.fare.passUsed).toBe('pass_free');
    expect(copied.transitDetails?.fare.originalPrice).toBe('50');
    expect(copied.transitDetails?.fare.ticketCount).toBe(4);
    expect(copied.transitDetails?.participants).toEqual(['m1', 'm2', 'm3', 'm4']);
    expect(copied.transitDetails?.includeInBudget).toBe(false);
  });

  it('includes combined ticket + extraFees試算 in transit summary and preserves full calculation when includeCost is true', () => {
    const transitItem: ScheduleItem = {
      id: 'tr-1',
      order: 1,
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
          passUsed: 'point_to_point',
          originalPrice: '17',
          discountedPrice: '17',
          ticketCount: 4,
          currency: 'CHF',
          hasServiceFee: true,
          serviceFeePercentage: '1.5',
          extraFees: [
            {
              id: 'ex-1',
              name: '訂位費',
              amount: '5',
              currency: 'CHF',
              hasServiceFee: false,
            },
          ],
          notes: '靠右側風景好',
        },
        participants: ['m1', 'm2', 'm3', 'm4'],
        includeInBudget: true,
        isPotential: false,
      },
    };

    const summary = getScheduleItemCostSummary(transitItem);
    expect(summary.hasCost).toBe(true);
    expect(summary.label).toBe('車票費用');
    expect(summary.amountText).toBe('CHF 69.02');
    expect(summary.breakdownLines).toContain('額外加價 (訂位費)：CHF 5');

    const copiedWithCost = buildCopiedScheduleItem(transitItem, '2026-10-17', true);
    const resolvedFull = resolveTransitDetails(copiedWithCost.transitDetails, []);
    expect(resolvedFull.unitPrice).toBe(17);
    expect(resolvedFull.ticketCount).toBe(4);
    expect(resolvedFull.feeEnabled).toBe(true);
    expect(resolvedFull.feePercentage).toBe(1.5);
    expect(resolvedFull.split.sum).toBe(69.02);
    expect(resolvedFull.extraItems).toHaveLength(1);
    expect(resolvedFull.extraItems[0].amount).toBe(5);

    const copiedNoCost = buildCopiedScheduleItem(transitItem, '2026-10-17', false);
    expect(copiedNoCost.transitDetails?.legs).toHaveLength(1);
    expect(copiedNoCost.transitDetails?.fare.notes).toBe('靠右側風景好');

    const resolvedCleared = resolveTransitDetails(copiedNoCost.transitDetails, []);
    expect(resolvedCleared.unitPrice).toBe(0);
    expect(resolvedCleared.split.sum).toBe(0);
    expect(resolvedCleared.extraItems).toHaveLength(0);
  });

  it('detects food cost with service fee even without explicit hasTicket and clears/preserves properly', () => {
    const foodItem: ScheduleItem = {
      id: 'fd-1',
      date: '2026-10-15',
      time: '12:00',
      title: '法式小館午餐',
      type: 'food',
      location: 'Colmar',
      spotDetails: {
        hasTicket: false,
        ticketCost: 40,
        currency: 'EUR',
        hasServiceFee: true,
        serviceFeePercentage: 10,
        participants: ['m1', 'm2'],
        isPotential: true,
      },
    };

    const summary = getScheduleItemCostSummary(foodItem);
    expect(summary.hasCost).toBe(true);
    expect(summary.label).toBe('餐飲費用');
    expect(summary.amountText).toBe('EUR 44');
    expect(summary.breakdownLines).toContain('分攤人數：2 人（總計 EUR 88）');

    const copiedWithCost = buildCopiedScheduleItem(foodItem, '2026-10-16', true);
    expect(copiedWithCost.spotDetails?.ticketCost).toBe(40);
    expect(copiedWithCost.spotDetails?.serviceFeePercentage).toBe(10);

    const copiedNoCost = buildCopiedScheduleItem(foodItem, '2026-10-16', false);
    expect(copiedNoCost.spotDetails?.hasTicket).toBe(false);
    expect(copiedNoCost.spotDetails?.ticketCost).toBeUndefined();
  });

  it('handles flight service fee and carRental fee + fuel + expenses in summary', () => {
    const flightItem: ScheduleItem = {
      id: 'fl-1',
      date: '2026-10-15',
      time: '17:40',
      title: '桃園國際機場',
      type: 'flight',
      location: 'TPE',
      flightDetails: {
        airline: '阿提哈德航空',
        flightCode: 'EY899',
        cost: 30000,
        currency: 'TWD',
        hasServiceFee: true,
        serviceFeePercentage: 1.5,
        participants: ['m1', 'm2'],
        isPotential: false,
      },
    };

    const flightSummary = getScheduleItemCostSummary(flightItem);
    expect(flightSummary.hasCost).toBe(true);
    expect(flightSummary.amountText).toBe('TWD 30,450');
    expect(flightSummary.breakdownLines).toContain('分攤人數：2 人（總計 TWD 60,900）');

    const freeSpot: ScheduleItem = {
      id: 'sp-2',
      date: '2026-10-15',
      time: '11:00',
      title: '老街散步',
      type: 'spot',
      location: 'Colmar',
    };
    expect(doesScheduleItemHaveCost(freeSpot)).toBe(false);
  });

  it('strips routeToNext and id when copying a schedule item so copied items do not inherit manual map routes', () => {
    const itemWithRoute: ScheduleItem = {
      id: 'spot-origin',
      order: 2,
      date: '2026-10-15',
      time: '14:00',
      title: '人頭屋',
      type: 'spot',
      location: 'Colmar',
      gps: { lat: '48.077123', lng: '7.357456' },
      routeToNext: {
        toId: 'spot-next',
        pts: [
          { lat: 48.0775, lng: 7.358 },
          { lat: 48.078, lng: 7.359 },
        ],
      },
    };

    const copiedNoCost = buildCopiedScheduleItem(itemWithRoute, '2026-10-16', false);
    expect('routeToNext' in copiedNoCost).toBe(false);
    expect(copiedNoCost.routeToNext).toBeUndefined();
    expect('id' in copiedNoCost).toBe(false);
    expect('order' in copiedNoCost).toBe(false);
    expect(copiedNoCost.gps).toEqual({ lat: '48.077123', lng: '7.357456' });

    const copiedWithCost = buildCopiedScheduleItem(itemWithRoute, '2026-10-16', true);
    expect('routeToNext' in copiedWithCost).toBe(false);
    expect(copiedWithCost.routeToNext).toBeUndefined();
    expect('id' in copiedWithCost).toBe(false);
  });
});
