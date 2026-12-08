/**
 * 密碼學等級亂數工具（取代 Math.random / Date.now() 產生 ID 與安全代碼）
 */

const getCryptoApi = (): Crypto => {
  const c = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (!c || typeof c.getRandomValues !== 'function') {
    throw new Error('Crypto API (getRandomValues) is unavailable in this environment');
  }
  return c;
};

/**
 * 產生 [0, max) 區間的均勻隨機整數（使用拒絕取樣避免 modulo 偏差）
 */
export function randomInt(max: number): number {
  if (!Number.isInteger(max) || max <= 0) {
    throw new RangeError('randomInt(max) requires a positive integer max');
  }
  if (max === 1) return 0;

  const c = getCryptoApi();
  const limit = 0x1_0000_0000 - (0x1_0000_0000 % max);
  const buf = new Uint32Array(1);

  let value = 0;
  do {
    c.getRandomValues(buf);
    value = buf[0];
  } while (value >= limit);

  return value % max;
}

/**
 * 依指定字元集與長度產生密碼學隨機代碼
 */
export function randomCode(length: number, alphabet: string): string {
  if (!Number.isInteger(length) || length < 0) {
    throw new RangeError('randomCode(length, alphabet) requires a non-negative integer length');
  }
  if (typeof alphabet !== 'string' || alphabet.length === 0) {
    throw new RangeError('randomCode(length, alphabet) requires a non-empty alphabet');
  }
  let code = '';
  for (let i = 0; i < length; i++) {
    code += alphabet.charAt(randomInt(alphabet.length));
  }
  return code;
}

/**
 * 產生不可預測的唯一 ID（優先使用 crypto.randomUUID，缺少時以 getRandomValues 組成 v4 UUID）
 */
export function randomId(prefix?: string): string {
  const c = getCryptoApi();
  let uuid: string;
  if (typeof c.randomUUID === 'function') {
    uuid = c.randomUUID();
  } else {
    const bytes = new Uint8Array(16);
    c.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    uuid = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return prefix ? `${prefix}-${uuid}` : uuid;
}
