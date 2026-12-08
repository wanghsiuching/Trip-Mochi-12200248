import { describe, it, expect, vi } from 'vitest';
import { randomInt, randomCode, randomId } from '../../utils/secureRandom';
import { safeHttpUrl, normalizeSafeHttpUrl } from '../../utils/safeUrl';
import {
  parseLocalDate,
  formatLocalDate,
  formatLocalTime,
  formatLocalDateTime,
  addDays,
  diffDays,
} from '../../utils/dateUtils';
import { generateInviteCode, INVITE_CODE_ALPHABET } from './tripLimits';
import { addDaysToIsoDate, isValidIsoDate } from './dateValidation';
import { calculateNights } from './splitCost';
import { generateTripPdfHtml } from '../../utils/pdfExport';
import { formatTripAsText } from '../../utils/shareTrip';
import type { TripDate } from '../../types';

vi.mock('../../firebase', () => ({
  db: {},
}));

import { generateTripCode } from '../../services/tripService';

describe('選配 A｜密碼學亂數工具與代碼產生', () => {
  it('randomInt 使用拒絕取樣產生 [0, max) 整數且拒絕非法上限', () => {
    expect(() => randomInt(0)).toThrow(RangeError);
    expect(() => randomInt(-5)).toThrow(RangeError);
    expect(() => randomInt(3.5)).toThrow(RangeError);
    expect(randomInt(1)).toBe(0);

    for (let i = 0; i < 100; i++) {
      const val = randomInt(6);
      expect(Number.isInteger(val)).toBe(true);
      expect(val).toBeGreaterThanOrEqual(0);
      expect(val).toBeLessThan(6);
    }

    // 驗證拒絕取樣：若第一次抽到 >= limit (0x1_0000_0000 - (2^32 % 6) = 4294967292) 必須重抽
    let calls = 0;
    const spy = vi.spyOn(globalThis.crypto, 'getRandomValues').mockImplementation((arr) => {
      const view = arr as Uint32Array;
      calls += 1;
      view[0] = calls === 1 ? 0xffffffff : 11;
      return arr;
    });
    try {
      const picked = randomInt(6);
      expect(calls).toBe(2);
      expect(picked).toBe(11 % 6);
    } finally {
      spy.mockRestore();
    }
  });

  it('randomCode、generateInviteCode(8) 與 generateTripCode(6) 僅使用無混淆字元集且長度正確', () => {
    const sample = randomCode(12, 'ABC123');
    expect(sample).toHaveLength(12);
    expect(/^[ABC123]{12}$/.test(sample)).toBe(true);

    const tripCodeAlphabet = new Set('ABCDEFGHJKLMNPQRSTUVWXYZ23456789');
    const inviteAlphabet = new Set(INVITE_CODE_ALPHABET);

    for (let i = 0; i < 30; i++) {
      const invite = generateInviteCode(8);
      expect(invite).toHaveLength(8);
      for (const ch of invite) {
        expect(inviteAlphabet.has(ch)).toBe(true);
      }

      const tripCode = generateTripCode();
      expect(tripCode).toHaveLength(6);
      for (const ch of tripCode) {
        expect(tripCodeAlphabet.has(ch)).toBe(true);
      }
    }
  });

  it('randomId 支援 UUID 與前綴，且在無 randomUUID 時可透過 getRandomValues 生成', () => {
    const a = randomId();
    const b = randomId();
    expect(a).not.toBe(b);
    expect(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(a)).toBe(true);

    const prefixed = randomId('exp');
    expect(prefixed.startsWith('exp-')).toBe(true);

    const cryptoObj = globalThis.crypto as unknown as { randomUUID?: () => string };
    const origRandomUUID = cryptoObj.randomUUID;
    Object.defineProperty(cryptoObj, 'randomUUID', { value: undefined, configurable: true });
    try {
      const fallback = randomId('card');
      expect(fallback.startsWith('card-')).toBe(true);
      const rawUuid = fallback.slice('card-'.length);
      expect(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(rawUuid)).toBe(true);
    } finally {
      Object.defineProperty(cryptoObj, 'randomUUID', { value: origRandomUUID, configurable: true });
    }
  });
});

describe('選配 B｜連結網址白名單驗證', () => {
  const maliciousUrls = [
    'javascript:alert(1)',
    'JaVaScRiPt:alert(document.cookie)',
    '  javascript:alert(1)  ',
    'java\nscript:alert(1)',
    'java\r\nscript:alert(1)',
    'java\tscript:alert(1)',
    '  \n\tjavascript:alert(1)',
    'javascript\u0000:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'DATA:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==',
    'vbscript:msgbox(1)',
    'file:///etc/passwd',
    '//evil.com/phishing',
    '',
    '   ',
  ];

  it('阻擋 javascript:、大小寫混合、空白換行變形與 data:text/html 等危險網址', () => {
    for (const bad of maliciousUrls) {
      expect(safeHttpUrl(bad)).toBe('');
      expect(normalizeSafeHttpUrl(bad)).toBe('');
    }
    // 重複連續呼叫同一含控制字元變形，確認無 RegExp lastIndex 殘留狀態問題
    expect(normalizeSafeHttpUrl('java\nscript:alert(1)')).toBe('');
    expect(normalizeSafeHttpUrl('java\nscript:alert(1)')).toBe('');
  });

  it('放行合法 http:// 與 https:// 網址並支援省略協定網域正規化', () => {
    expect(safeHttpUrl('https://www.myswitzerland.com/en/')).toBe('https://www.myswitzerland.com/en/');
    expect(safeHttpUrl('http://example.com/path?x=1&y=2#top')).toBe('http://example.com/path?x=1&y=2#top');
    expect(safeHttpUrl('  https://sbb.ch/en  ')).toBe('https://sbb.ch/en');

    expect(normalizeSafeHttpUrl('www.sbb.ch/en')).toBe('https://www.sbb.ch/en');
    expect(normalizeSafeHttpUrl('https://maps.google.com/?q=Zermatt')).toBe('https://maps.google.com/?q=Zermatt');
  });

  it('PDF 匯出 HTML 對危險口袋名單網址不輸出 <a href>，合法 https 網址則加上安全屬性', () => {
    const html = generateTripPdfHtml({
      tripId: 'TRIP01',
      tripName: '測試行程',
      tripDays: [
        { date: '2026-05-02', location: 'Zermatt', fruit: '🍎' },
      ],
      scheduleItems: [],
      pocketItems: [
        {
          id: 'p1',
          title: '危險連結景點',
          location: 'Test',
          category: 'spot',
          url: 'javascript:alert(1)',
        },
        {
          id: 'p2',
          title: 'Data XSS 景點',
          location: 'Test',
          category: 'food',
          url: 'data:text/html,<script>alert(1)</script>',
        },
        {
          id: 'p3',
          title: '瑞士國鐵官網',
          location: 'Zermatt',
          category: 'spot',
          url: 'https://www.sbb.ch/en',
        },
      ],
      currencies: [{ code: 'CHF', rate: 36 }],
      expenses: [],
      members: [],
      bookingFlights: [],
      bookingAccommodations: [],
      bookingCarRentals: [],
      bookingTickets: [],
    });

    expect(html).not.toContain('href="javascript:');
    expect(html).not.toContain('href="data:');
    expect(html).toContain('href="https://www.sbb.ch/en" target="_blank" rel="noopener noreferrer"');
    expect(html).toContain('週六');
  });
});

describe('選配 E｜本機日期字串與跨時區/跨月/跨年/閏日計算', () => {
  it('parseLocalDate 解析本機午夜並拒絕不存在的日期', () => {
    const d = parseLocalDate('2026-05-02');
    expect(Number.isNaN(d.getTime())).toBe(false);
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(4);
    expect(d.getDate()).toBe(2);
    expect(d.getHours()).toBe(0);
    expect(d.getMinutes()).toBe(0);

    expect(Number.isNaN(parseLocalDate('2027-02-30').getTime())).toBe(true);
    expect(Number.isNaN(parseLocalDate('2026-04-31').getTime())).toBe(true);
    expect(Number.isNaN(parseLocalDate('').getTime())).toBe(true);
    expect(isValidIsoDate('2028-02-29')).toBe(true);
    expect(isValidIsoDate('2026-02-29')).toBe(false);
  });

  it('在凌晨 00:30 本機時間建立支出時，formatLocalDate 仍為當天本機日期而非前一天', () => {
    const localMidnightPlus30 = new Date(2026, 4, 2, 0, 30, 0);
    expect(formatLocalDate(localMidnightPlus30)).toBe('2026-05-02');
    expect(formatLocalTime(localMidnightPlus30)).toBe('00:30');
    expect(formatLocalDateTime(localMidnightPlus30)).toBe('2026-05-02T00:30');
  });

  it('addDays 與 addDaysToIsoDate 正確處理跨月、跨年與閏日', () => {
    // 跨月
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    // 跨年
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    // 閏年 2028 vs 平年 2026
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2028-02-29', 1)).toBe('2028-03-01');
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');

    expect(addDaysToIsoDate('2026-12-31', 2)).toBe('2027-01-02');
    expect(addDaysToIsoDate('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('diffDays 與 calculateNights 在跨月、跨年、閏日與夏令時間切換日保持整數精確', () => {
    expect(diffDays('2026-01-30', '2026-02-02')).toBe(3);
    expect(diffDays('2026-12-30', '2027-01-02')).toBe(3);
    expect(diffDays('2028-02-28', '2028-03-01')).toBe(2);
    // Europe/Zurich 春季/秋季夏令時間切換日
    expect(calculateNights('2026-03-28', '2026-03-30')).toBe(2);
    expect(calculateNights('2026-10-24', '2026-10-26')).toBe(2);
    expect(calculateNights('2028-02-28', '2028-03-01')).toBe(2);
  });

  it('formatTripAsText 在各時區下皆依據本機日期正確顯示月日與星期', () => {
    const dates: TripDate[] = [
      {
        date: '2026-05-02', // 2026-05-02 是週六
        dayNum: 1,
        weekday: '週六',
        location: 'Zermatt',
      },
    ];
    const text = formatTripAsText({
      tripName: '瑞士測試',
      dates,
      scheduleItems: [],
      scope: 'all',
    });
    expect(text).toContain('5/2（六）');
  });
});
