import React from 'react';
import { AlertCircle } from 'lucide-react';
import { Currency } from '../../types';
import { ToggleSwitch } from './ToggleSwitch';
import {
  getExchangeRate,
  isTwdCurrency,
  formatMissingRateWarning,
} from '../../utils/currency';
import { parseStrictNumber } from '../../src/utils/participants';
import {
  computePerPersonCardBreakdown,
  formatFeePercentDisplay,
  formatRateDisplay,
  formatTicketAmount,
} from '../../src/utils/splitCost';

interface ServiceFeeFieldProps {
  checked: boolean;
  onToggle: (checked: boolean) => void;
  percentage: string;
  onPercentageChange: (value: string) => void;
  toggleColorClass?: string;
  label?: string;
  helperText?: string;
  inputAriaLabel?: string;
}

export const ServiceFeeField: React.FC<ServiceFeeFieldProps> = ({
  checked,
  onToggle,
  percentage,
  onPercentageChange,
  toggleColorClass = 'bg-sage',
  label = '加計刷卡手續費',
  helperText = '預設費率 1.5%（可自訂），算在金額上',
  inputAriaLabel = '手續費百分比',
}) => {
  const handleToggle = (nextChecked: boolean) => {
    onToggle(nextChecked);
    if (nextChecked && percentage.trim() === '') {
      onPercentageChange('1.5');
    }
  };

  return (
    <div className="pt-1 space-y-1">
      <div className="flex items-center justify-between gap-3">
        <ToggleSwitch
          checked={checked}
          onChange={handleToggle}
          label={label}
          colorClass={toggleColorClass}
        />
        {checked && (
          <div className="flex items-center bg-white px-2.5 py-1 rounded-xl border-2 border-beige-dark shadow-2xs min-h-[38px] focus-within:border-sage">
            <input
              type="number"
              step="any"
              inputMode="decimal"
              value={percentage}
              onChange={(e) => onPercentageChange(e.target.value)}
              className="w-14 bg-transparent text-xs font-black outline-none text-right text-cocoa font-sans tabular-nums"
              placeholder="1.5"
              aria-label={inputAriaLabel}
            />
            <span className="text-xs font-bold text-gray-400 ml-1">%</span>
          </div>
        )}
      </div>
      <p className="text-[11px] font-bold text-gray-500 ml-1">{helperText}</p>
    </div>
  );
};

interface SplitParticipantsHeaderProps {
  count: number;
  title?: string;
}

export const SplitParticipantsHeader: React.FC<SplitParticipantsHeaderProps> = ({
  count,
  title = '誰要分攤',
}) => (
  <div className="flex items-center justify-between gap-2">
    <span className="text-xs font-black text-gray-600">{title}</span>
    <span
      className={`text-xs font-black font-sans tabular-nums ${
        count > 0 ? 'text-sage-dark' : 'text-red-500'
      }`}
    >
      {count > 0 ? `已選 ${count} 人` : '請至少選一位分攤的人'}
    </span>
  </div>
);

interface IncludeInBudgetFieldProps {
  includeInBudget: boolean;
  onChange: (includeInBudget: boolean) => void;
  helperText?: string;
}

export const IncludeInBudgetField: React.FC<IncludeInBudgetFieldProps> = ({
  includeInBudget,
  onChange,
  helperText = '打開後，這筆會計入旅程總預算；關閉則只當潛在花費參考',
}) => (
  <div className="pt-1">
    <ToggleSwitch
      checked={includeInBudget}
      onChange={onChange}
      label="列入預算"
      colorClass="bg-sage"
    />
    <p className="text-[11px] font-bold text-gray-500 -mt-1 ml-1">{helperText}</p>
  </div>
);

export interface SummaryExtraRow {
  id: string;
  label: string;
  value: string;
  accent?: boolean;
}

interface PerPersonMoneySummaryCardProps {
  baseLabel: string;
  rawAmount: string | number;
  currency: string;
  currencies: Currency[];
  hasServiceFee: boolean;
  rawFeePercentage: string | number;
  peopleCount: number;
  extraPerPersonInCurrency?: number;
  extraRows?: SummaryExtraRow[];
  missingExtraCurrencies?: string[];
  extraBottomNote?: string;
}

export const PerPersonMoneySummaryCard: React.FC<PerPersonMoneySummaryCardProps> = ({
  baseLabel,
  rawAmount,
  currency,
  currencies,
  hasServiceFee,
  rawFeePercentage,
  peopleCount,
  extraPerPersonInCurrency = 0,
  extraRows = [],
  missingExtraCurrencies = [],
  extraBottomNote,
}) => {
  const targetCurrency = currency || 'TWD';
  const isTwd = isTwdCurrency(targetCurrency);
  const exchangeRate = getExchangeRate(targetCurrency, currencies);

  const parsedAmount = parseStrictNumber(rawAmount);
  const amountNum = parsedAmount.ok ? parsedAmount.value : 0;
  const hasAmountInput =
    (parsedAmount.ok && amountNum > 0) || extraPerPersonInCurrency > 0;

  const parsedFee = parseStrictNumber(rawFeePercentage);
  const feePctNum = hasServiceFee && parsedFee.ok ? parsedFee.value : 0;

  const breakdown = computePerPersonCardBreakdown({
    perPersonAmount: amountNum,
    extraPerPersonInCurrency,
    feeEnabled: hasServiceFee,
    feePercentage: feePctNum,
    peopleCount,
    exchangeRate,
    isTwd,
  });

  const missingSet = new Set<string>(missingExtraCurrencies);
  if (hasAmountInput && breakdown.missingRate) {
    missingSet.add(targetCurrency);
  }

  return (
    <div
      aria-live="polite"
      className="bg-[#2D5037] text-white p-4 rounded-2xl shadow-sm space-y-2 border border-[#23402B]"
    >
      <div className="flex justify-between items-center text-xs font-bold text-white/85">
        <span>{baseLabel}</span>
        <span className="font-sans tabular-nums font-black text-white">
          {parsedAmount.ok && amountNum > 0
            ? `${targetCurrency} ${formatTicketAmount(breakdown.basePerPerson)}`
            : '—'}
        </span>
      </div>

      {hasServiceFee && (
        <div className="flex justify-between items-center text-xs font-bold text-white/85">
          <span>
            {feePctNum >= 0
              ? `＋ 手續費 ${formatFeePercentDisplay(feePctNum)}%`
              : `折扣／手續費 ${formatFeePercentDisplay(feePctNum)}%`}
          </span>
          <span className="font-sans tabular-nums font-black text-white">
            {parsedAmount.ok && amountNum > 0
              ? `${targetCurrency} ${breakdown.feePerPerson.toLocaleString('en-US', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}`
              : '—'}
          </span>
        </div>
      )}

      {extraRows.map((row) => (
        <div
          key={row.id}
          className={`flex justify-between items-center text-xs font-bold gap-2 ${
            row.accent ? 'text-emerald-100/95' : 'text-white/85'
          }`}
        >
          <span className="min-w-0 break-words">{row.label}</span>
          <span className="font-sans tabular-nums font-black text-white whitespace-nowrap">
            {row.value}
          </span>
        </div>
      ))}

      {(hasServiceFee || extraRows.length > 0) && (
        <div className="flex justify-between items-center text-xs font-bold text-white/95 pt-1 border-t border-white/15">
          <span>每人合計</span>
          <span className="font-sans tabular-nums font-black text-white">
            {hasAmountInput
              ? `${targetCurrency} ${formatTicketAmount(breakdown.perPersonTotal)}`
              : '—'}
          </span>
        </div>
      )}

      {!isTwd && breakdown.exchangeRate !== null && (
        <div className="flex justify-between items-center text-xs font-bold text-emerald-100/95">
          <span>設定匯率</span>
          <span className="font-sans tabular-nums font-black text-white">
            1 {targetCurrency} = NT$ {formatRateDisplay(breakdown.exchangeRate)}
          </span>
        </div>
      )}

      <div className="flex justify-between items-center text-xs font-bold text-white/85">
        <span>× 分攤人數</span>
        <span className="font-sans tabular-nums font-black text-white">
          {peopleCount} 人
        </span>
      </div>

      <div className="flex justify-between items-center text-xs font-bold text-white/95">
        <span>全體合計</span>
        <span className="font-sans tabular-nums font-black text-white text-right">
          {hasAmountInput && peopleCount > 0 ? (
            <>
              {targetCurrency} {formatTicketAmount(breakdown.grandTotal)}
              {!isTwd && breakdown.grandTotalTWD !== null && (
                <span className="text-emerald-100/85 font-bold ml-1.5">
                  (≈ NT$ {breakdown.grandTotalTWD.toLocaleString('en-US')})
                </span>
              )}
            </>
          ) : (
            '—'
          )}
        </span>
      </div>

      {missingSet.size > 0 && (
        <div className="text-[11px] font-bold text-amber-200 bg-amber-900/40 border border-amber-400/40 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
          <AlertCircle size={13} className="flex-shrink-0" />
          <span>
            {Array.from(missingSet)
              .map((code) => formatMissingRateWarning(code))
              .join(' · ')}
          </span>
        </div>
      )}

      <div className="pt-2.5 mt-1 border-t border-white/20">
        <div className="flex justify-between items-baseline gap-2">
          <span className="text-sm font-black text-white">每人應付</span>
          <span className="text-2xl font-black text-white font-sans tabular-nums tracking-tight">
            {hasAmountInput
              ? `${targetCurrency} ${formatTicketAmount(breakdown.perPersonTotal)}`
              : '—'}
          </span>
        </div>
        <p className="text-[11px] font-bold text-emerald-100/90 mt-1 text-right font-sans tabular-nums">
          {peopleCount === 0 && hasAmountInput
            ? '請至少選一位分攤的人'
            : hasAmountInput
            ? !isTwd && breakdown.perPersonTWD !== null && breakdown.exchangeRate !== null
              ? `每人約 NT$ ${breakdown.perPersonTWD.toLocaleString('en-US')}（匯率 ${formatRateDisplay(
                  breakdown.exchangeRate
                )}）· ${peopleCount} 人合計約 NT$ ${(
                  breakdown.grandTotalTWD ?? 0
                ).toLocaleString('en-US')}`
              : `${peopleCount} 人合計 ${targetCurrency} ${formatTicketAmount(
                  breakdown.grandTotal
                )}`
            : '輸入金額後自動計算'}
        </p>
        {extraBottomNote && (
          <p className="text-[11px] font-bold text-emerald-100/80 mt-0.5 text-right font-sans tabular-nums">
            {extraBottomNote}
          </p>
        )}
      </div>
    </div>
  );
};
