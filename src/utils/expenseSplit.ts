import type { Currency, Member } from '../../types';
import { getExchangeRate } from '../../utils/currency';
import { resolveParticipantIds } from './participants';

export interface ExpenseSplitInput {
  amount: number;
  currency: string;
  exchangeRate: number;
  hasServiceFee: boolean;
  serviceFeePercentage: number;
  participantCount: number;
}

export interface ExpenseSplitResult {
  baseAmount: number;
  feeEnabled: boolean;
  feePercentage: number;
  feeAmount: number;
  totalWithFee: number;
  totalTWD: number;
  participantCount: number;
  perPersonOrig: number | null;
  perPersonTWD: number | null;
}

export function computeExpenseSplit(input: ExpenseSplitInput): ExpenseSplitResult {
  const baseAmount =
    Number.isFinite(input.amount) && input.amount > 0
      ? Number(input.amount.toFixed(6))
      : 0;
  const rawPct = Number.isFinite(input.serviceFeePercentage)
    ? input.serviceFeePercentage
    : 0;
  const feeEnabled = Boolean(input.hasServiceFee) && rawPct !== 0;
  const feePercentage = feeEnabled ? rawPct : 0;
  const feeAmount = feeEnabled
    ? Number(((baseAmount * feePercentage) / 100).toFixed(6))
    : 0;
  const totalWithFee = Number((baseAmount + feeAmount).toFixed(6));

  const rate =
    input.currency === 'TWD'
      ? 1
      : Number.isFinite(input.exchangeRate) && input.exchangeRate > 0
      ? input.exchangeRate
      : 1;

  const totalTWD =
    input.currency === 'TWD'
      ? totalWithFee
      : Math.round(totalWithFee * rate);

  const participantCount =
    Number.isFinite(input.participantCount) && input.participantCount > 0
      ? Math.floor(input.participantCount)
      : 0;

  const perPersonOrig =
    participantCount > 0
      ? Number((totalWithFee / participantCount).toFixed(6))
      : null;

  const perPersonTWD =
    participantCount > 0
      ? Math.round(totalTWD / participantCount)
      : null;

  return {
    baseAmount,
    feeEnabled,
    feePercentage,
    feeAmount,
    totalWithFee,
    totalTWD,
    participantCount,
    perPersonOrig,
    perPersonTWD,
  };
}

export interface MemberExpenseSplitInput {
  amount: number;
  currency: string;
  currencies?: Currency[];
  hasServiceFee: boolean;
  serviceFeePercentage: number;
  participants: string[];
  members: Member[];
}

export interface MemberExpenseSplitResult {
  baseAmount: number;
  feeEnabled: boolean;
  feePercentage: number;
  feeAmount: number;
  totalWithFee: number;
  exchangeRate: number | null;
  missingRate: boolean;
  totalTWD: number;
  participantIds: string[];
  missingEntries: string[];
  participantCount: number;
  perPersonOrig: number;
  perPersonTWD: number;
}

/**
 * 依成員列表與行程設定計算費用分攤：
 * - 參與者為空時 perPersonOrig / perPersonTWD 回傳 0（不回傳 null 或 NaN）
 * - 同一個人同時以 id 與 name 出現時去重為 1 人
 * - 找不到匯率時 missingRate = true，totalTWD 與 perPersonTWD 為 0
 */
export function computeMemberExpenseSplit(
  input: MemberExpenseSplitInput
): MemberExpenseSplitResult {
  const baseAmount =
    Number.isFinite(input.amount) && input.amount > 0
      ? Number(input.amount.toFixed(6))
      : 0;
  const rawPct = Number.isFinite(input.serviceFeePercentage)
    ? input.serviceFeePercentage
    : 0;
  const feeEnabled = Boolean(input.hasServiceFee) && rawPct !== 0;
  const feePercentage = feeEnabled ? rawPct : 0;
  const feeAmount = feeEnabled
    ? Number(((baseAmount * feePercentage) / 100).toFixed(6))
    : 0;
  const totalWithFee = Number((baseAmount + feeAmount).toFixed(6));

  const rate = getExchangeRate(input.currency, input.currencies || []);
  const missingRate = rate === null;
  const totalTWD =
    missingRate
      ? 0
      : rate === 1 && (!input.currency || input.currency.trim().toUpperCase() === 'TWD')
      ? totalWithFee
      : Math.round(totalWithFee * rate);

  const resolved = resolveParticipantIds(input.participants, input.members);
  const participantCount = resolved.totalCount;

  const perPersonOrig =
    participantCount > 0
      ? Number((totalWithFee / participantCount).toFixed(6))
      : 0;
  const perPersonTWD =
    participantCount > 0 && !missingRate
      ? Math.round(totalTWD / participantCount)
      : 0;

  return {
    baseAmount,
    feeEnabled,
    feePercentage,
    feeAmount,
    totalWithFee,
    exchangeRate: rate,
    missingRate,
    totalTWD,
    participantIds: resolved.participantIds,
    missingEntries: resolved.missingEntries,
    participantCount,
    perPersonOrig,
    perPersonTWD,
  };
}


export function formatExpenseAmount(value: number, maxFractionDigits: number = 2): string {
  if (!Number.isFinite(value)) return '0';
  return value.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxFractionDigits,
  });
}

export function formatFeeAmount(value: number): string {
  if (!Number.isFinite(value)) return '0.00';
  return value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}
