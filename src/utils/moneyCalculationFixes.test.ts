import { describe, it, expect } from 'vitest';
import {
  getExchangeRate,
  getAllowedCurrencyCodes,
  convertToTWD,
  formatMissingRateWarning,
  formatMissingRatesSummary,
  DEFAULT_RATES,
} from '../../utils/currency';
import {
  DELETED_MEMBER_LABEL,
  resolveParticipantIds,
  resolveSingleMember,
  hasDuplicateMemberName,
  parseStrictNumber,
} from './participants';
import { computeExpenseSplit, computeMemberExpenseSplit } from './expenseSplit';
import {
  splitCost,
  splitTicketCost,
  resolveStayDetails,
  resolveTransitDetails,
  formatTicketAmount,
} from './splitCost';
import { generateTripPdfHtml } from '../../utils/pdfExport';
import type { Currency, Member, ScheduleItem, Expense } from '../../types';

const sampleMembers: Member[] = [
  { id: 'm1', name: 'Show' },
  { id: 'm2', name: 'Anita' },
  { id: 'm3', name: 'Ken' },
];

const tripCurrencies: Currency[] = [
  { code: 'JPY', rate: 0.22 },
  { code: 'CHF', rate: 38.5 },
];

describe('Task 1: 幣別與匯率單一來源（只從行程設定取得）', () => {
  it('getAllowedCurrencyCodes 只列出 TWD 與行程設定幣別，不混入未設定的熱門幣別', () => {
    const codes = getAllowedCurrencyCodes(tripCurrencies);
    expect(codes).toEqual(['TWD', 'JPY', 'CHF']);
    expect(codes).not.toContain('USD');
    expect(codes).not.toContain('EUR');
    expect(codes).not.toContain('GBP');
  });

  it('getAllowedCurrencyCodes 會標準化大小寫並排除重複的 TWD / NTD', () => {
    const codes = getAllowedCurrencyCodes([
      { code: 'ntd', rate: 1 },
      { code: ' jpy ', rate: 0.22 },
      { code: 'JPY', rate: 0.25 },
    ]);
    expect(codes).toEqual(['TWD', 'JPY']);
  });

  it('getExchangeRate 僅採用行程設定匯率，找不到時回傳 null，不套用 DEFAULT_RATES 或 1', () => {
    expect(DEFAULT_RATES.EUR).toBeGreaterThan(1);
    expect(getExchangeRate('JPY', tripCurrencies)).toBe(0.22);
    expect(getExchangeRate('EUR', tripCurrencies)).toBeNull();
    expect(getExchangeRate('USD', [])).toBeNull();
    expect(getExchangeRate('TWD', tripCurrencies)).toBe(1);
    expect(getExchangeRate('NT$', tripCurrencies)).toBe(1);
  });

  it('convertToTWD 在缺匯率時回傳 null，不會默默算成台幣總額', () => {
    expect(convertToTWD(1000, 'JPY', tripCurrencies)).toBeCloseTo(220, 6);
    expect(convertToTWD(100, 'EUR', tripCurrencies)).toBeNull();
    expect(formatMissingRateWarning('eur')).toBe('找不到 EUR 的匯率，請到行程設定新增');
    expect(formatMissingRatesSummary(2)).toBe('有 2 筆因缺匯率未計入');
  });

  it('computeMemberExpenseSplit 遇到缺匯率幣別會標記 missingRate 且不加入台幣總額', () => {
    const res = computeMemberExpenseSplit({
      amount: 100,
      currency: 'EUR',
      currencies: tripCurrencies,
      hasServiceFee: false,
      serviceFeePercentage: 0,
      participants: ['m1', 'm2'],
      members: sampleMembers,
    });

    expect(res.missingRate).toBe(true);
    expect(res.exchangeRate).toBeNull();
    expect(res.totalTWD).toBe(0);
    expect(res.perPersonTWD).toBe(0);
  });

  it('PDF 匯出遇到缺匯率支出時不套用預設匯率並顯示未計入筆數', () => {
    const expenses: Expense[] = [
      {
        id: 1,
        title: '拉麵',
        amount: 1000,
        currency: 'JPY',
        payer: 'm1',
        paymentMethod: '現金',
        location: '東京',
        image: null,
        involvedMembers: ['m1'],
        date: '2026-05-01',
        time: '12:00',
      },
      {
        id: 2,
        title: '未設定匯率支出',
        amount: 50,
        currency: 'EUR',
        payer: 'm1',
        paymentMethod: '現金',
        location: '東京',
        image: null,
        involvedMembers: ['m1'],
        date: '2026-05-01',
        time: '14:00',
      },
    ];
    const items: ScheduleItem[] = [];
    const html = generateTripPdfHtml({
      tripId: 'TRIP01',
      tripName: '東京測試',
      tripDays: [{ date: '2026-05-01', location: '東京' }],
      scheduleItems: items,
      expenses,
      members: sampleMembers,
      currencies: tripCurrencies,
    });

    // 只有 JPY 1000 * 0.22 = NT$ 220 計入，不會把 EUR 50 當作 1:1 或 DEFAULT_RATES.EUR 計入
    expect(html).toContain('NT$ 220');
    expect(html).toContain('有 1 筆因缺匯率未計入');
  });
});

describe('Task 2: 成員 ID 標準化、混合去重、移除成員保留與重複名稱驗證', () => {
  it('resolveParticipantIds 混合出現名字與 id 時只計算一次（例如 [Show, m1, Anita] -> 2 人）', () => {
    const resolved = resolveParticipantIds(['Show', 'm1', 'Anita'], sampleMembers);
    expect(resolved.participantIds).toEqual(['m1', 'm2']);
    expect(resolved.participantNames).toEqual(['Show', 'Anita']);
    expect(resolved.totalCount).toBe(2);
    expect(resolved.hasDeletedMembers).toBe(false);
  });

  it('resolveParticipantIds 遇到已移除成員時，標記為「已離開的成員」並保留總人數分母', () => {
    const resolved = resolveParticipantIds(['m1', 'deleted-member-id'], sampleMembers);
    expect(resolved.participantIds).toEqual(['m1']);
    expect(resolved.missingEntries).toEqual(['deleted-member-id']);
    expect(resolved.participantNames).toEqual(['Show', DELETED_MEMBER_LABEL]);
    expect(resolved.totalCount).toBe(2);
    expect(resolved.hasDeletedMembers).toBe(true);
  });

  it('resolveStayDetails 在成員被刪除後仍以原始人數 2 人計算，不會讓現存成員應付翻倍', () => {
    const stay = resolveStayDetails(
      {
        totalAmount: 1000,
        currency: 'TWD',
        feeEnabled: false,
        payers: ['m1', 'removed-user'],
        checkIn: '2026-05-01',
        checkOut: '2026-05-02',
      },
      sampleMembers
    );
    expect(stay.participantIds).toEqual(['m1']);
    expect(stay.missingParticipantEntries).toEqual(['removed-user']);
    expect(stay.payerNames).toEqual(['Show', DELETED_MEMBER_LABEL]);
    expect(stay.perPerson).toBe(500);
  });

  it('resolveTransitDetails 混合 id 與名字時不重複算人頭', () => {
    const transit = resolveTransitDetails(
      {
        legs: [],
        fare: {
          originalPrice: '100',
          ticketCount: 2,
          currency: 'TWD',
        },
        participants: ['Show', 'm1', 'Anita'],
      },
      sampleMembers
    );
    expect(transit.participantIds).toEqual(['m1', 'm2']);
    expect(transit.split.sum).toBe(200);
    expect(transit.split.perPerson).toBe(100);
  });

  it('computeMemberExpenseSplit 在 0 人分攤時回傳 0（不回傳 null 或 NaN），且混合陣列不重複計算', () => {
    const emptyRes = computeMemberExpenseSplit({
      amount: 100,
      currency: 'TWD',
      currencies: tripCurrencies,
      hasServiceFee: false,
      serviceFeePercentage: 0,
      participants: [],
      members: sampleMembers,
    });
    expect(emptyRes.participantCount).toBe(0);
    expect(emptyRes.perPersonOrig).toBe(0);
    expect(emptyRes.perPersonTWD).toBe(0);
    expect(Number.isNaN(emptyRes.perPersonTWD)).toBe(false);

    const dedupRes = computeMemberExpenseSplit({
      amount: 300,
      currency: 'TWD',
      currencies: tripCurrencies,
      hasServiceFee: false,
      serviceFeePercentage: 0,
      participants: ['Show', 'm1', 'Anita'],
      members: sampleMembers,
    });
    expect(dedupRes.participantCount).toBe(2);
    expect(dedupRes.perPersonTWD).toBe(150);
  });

  it('hasDuplicateMemberName 擋下 trim() 後重複名字，編輯自己時不誤擋', () => {
    expect(hasDuplicateMemberName(' Show ', sampleMembers)).toBe(true);
    expect(hasDuplicateMemberName(' Show ', sampleMembers, 'm1')).toBe(false);
    expect(hasDuplicateMemberName('Alex', sampleMembers)).toBe(false);
  });

  it('resolveSingleMember 找不到付款人時顯示「已離開的成員」', () => {
    expect(resolveSingleMember('Show', sampleMembers).name).toBe('Show');
    expect(resolveSingleMember('m1', sampleMembers).name).toBe('Show');
    expect(resolveSingleMember('ghost-id', sampleMembers).name).toBe(DELETED_MEMBER_LABEL);
    expect(resolveSingleMember('公費', sampleMembers).isPublicFund).toBe(true);
  });
});

describe('Task 3: 嚴格數字解析、任意小數保留、手續費無區間限制與既定進位測試相容', () => {
  it('parseStrictNumber 接受任意小數與負數，拒絕空白與無效字串', () => {
    expect(parseStrictNumber('33.4')).toEqual({ ok: true, value: 33.4 });
    expect(parseStrictNumber('-10.5')).toEqual({ ok: true, value: -10.5 });
    expect(parseStrictNumber('0')).toEqual({ ok: true, value: 0 });
    expect(parseStrictNumber('')).toEqual({ ok: false });
    expect(parseStrictNumber('   ')).toEqual({ ok: false });
    expect(parseStrictNumber('abc')).toEqual({ ok: false });
    expect(parseStrictNumber(NaN)).toEqual({ ok: false });
  });

  it('台幣與外幣保留小數（例如 33.4 台幣、12.75 日圓）不強迫四捨五入', () => {
    const twdSplit = computeMemberExpenseSplit({
      amount: 33.4,
      currency: 'TWD',
      currencies: tripCurrencies,
      hasServiceFee: false,
      serviceFeePercentage: 0,
      participants: ['m1'],
      members: sampleMembers,
    });
    expect(twdSplit.totalTWD).toBe(33.4);
    expect(twdSplit.perPersonOrig).toBe(33.4);
    expect(formatTicketAmount(33.4)).toBe('33.4');

    const jpyTicket = splitTicketCost({
      unitPrice: 12.75,
      ticketCount: 1,
      feeEnabled: false,
      feeRate: 0,
      people: 1,
    });
    expect(jpyTicket.sum).toBe(12.75);
    expect(jpyTicket.perPerson).toBe(12.75);
  });

  it('手續費百分比支援負數（折扣 -10%）與超過 100%（250%），不被夾住', () => {
    const negativeFee = computeExpenseSplit({
      amount: 100,
      currency: 'TWD',
      exchangeRate: 1,
      hasServiceFee: true,
      serviceFeePercentage: -10,
      participantCount: 2,
    });
    expect(negativeFee.feeEnabled).toBe(true);
    expect(negativeFee.feeAmount).toBe(-10);
    expect(negativeFee.totalWithFee).toBe(90);
    expect(negativeFee.perPersonTWD).toBe(45);

    const overHundredFee = computeExpenseSplit({
      amount: 100,
      currency: 'TWD',
      exchangeRate: 1,
      hasServiceFee: true,
      serviceFeePercentage: 250,
      participantCount: 2,
    });
    expect(overHundredFee.feeAmount).toBe(250);
    expect(overHundredFee.totalWithFee).toBe(350);
    expect(overHundredFee.perPersonTWD).toBe(175);

    const negativeStay = splitCost({
      total: 1000,
      feeEnabled: true,
      feeRate: -0.1,
      people: 2,
      nights: 1,
    });
    expect(negativeStay.fee).toBe(-100);
    expect(negativeStay.sum).toBe(900);
    expect(negativeStay.perPerson).toBe(450);
  });

  it('既定住宿進位規則仍保持完全一致（每人 17222）', () => {
    const result = splitCost({
      total: 67869.6,
      feeEnabled: true,
      feeRate: 0.015,
      people: 4,
      nights: 8,
    });
    expect(result.perPerson).toBe(17222);
    expect(result.perPersonPerNight).toBe(2153);
  });
});
