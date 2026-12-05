import { describe, it, expect } from 'vitest';
import { computeExpenseSplit, formatExpenseAmount, formatFeeAmount } from './expenseSplit';

describe('computeExpenseSplit', () => {
  it('computes base, fee, totalWithFee, and perPerson including fee for foreign currency', () => {
    const res = computeExpenseSplit({
      amount: 100,
      currency: 'EUR',
      exchangeRate: 35,
      hasServiceFee: true,
      serviceFeePercentage: 1.5,
      participantCount: 2,
    });

    expect(res.baseAmount).toBe(100);
    expect(res.feeEnabled).toBe(true);
    expect(res.feeAmount).toBe(1.5);
    expect(res.totalWithFee).toBe(101.5);
    expect(res.totalTWD).toBe(3553);
    expect(res.perPersonOrig).toBe(50.75);
    expect(res.perPersonTWD).toBe(1777);
  });

  it('computes TWD split with service fee cleanly', () => {
    const res = computeExpenseSplit({
      amount: 1000,
      currency: 'TWD',
      exchangeRate: 1,
      hasServiceFee: true,
      serviceFeePercentage: 1.5,
      participantCount: 2,
    });

    expect(res.feeAmount).toBe(15);
    expect(res.totalWithFee).toBe(1015);
    expect(res.totalTWD).toBe(1015);
    expect(res.perPersonOrig).toBe(507.5);
    expect(res.perPersonTWD).toBe(508);
  });

  it('omits fee when hasServiceFee is false', () => {
    const res = computeExpenseSplit({
      amount: 1200,
      currency: 'JPY',
      exchangeRate: 0.21,
      hasServiceFee: false,
      serviceFeePercentage: 1.5,
      participantCount: 3,
    });

    expect(res.feeEnabled).toBe(false);
    expect(res.feeAmount).toBe(0);
    expect(res.totalWithFee).toBe(1200);
    expect(res.totalTWD).toBe(252);
    expect(res.perPersonOrig).toBe(400);
    expect(res.perPersonTWD).toBe(84);
  });

  it('returns null per-person values when participantCount is 0', () => {
    const res = computeExpenseSplit({
      amount: 500,
      currency: 'TWD',
      exchangeRate: 1,
      hasServiceFee: true,
      serviceFeePercentage: 1.5,
      participantCount: 0,
    });

    expect(res.totalWithFee).toBe(507.5);
    expect(res.perPersonOrig).toBeNull();
    expect(res.perPersonTWD).toBeNull();
  });

  it('formats amounts and fee values consistently', () => {
    expect(formatExpenseAmount(50.75)).toBe('50.75');
    expect(formatExpenseAmount(1000)).toBe('1,000');
    expect(formatFeeAmount(15)).toBe('15.00');
    expect(formatFeeAmount(1.5)).toBe('1.50');
  });
});
