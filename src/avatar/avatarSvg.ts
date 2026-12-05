/**
 * Trip Mochi 成員頭像：用程式畫出 SVG，不需要圖片檔，也不需要 Firebase Storage。
 * 資料庫只要存一個短代碼，例如 "mini-13"（風格-第幾款，從 01 開始）。
 *
 * 兩種風格：
 *   mini  簡約：只有頭，淡色扁平，細線
 *   mochi 麻糬：平塗圓潤，線條乾淨，有肩膀
 * 每種風格都有同樣的 48 位角色。
 */

export type AvatarStyle = 'mini' | 'mochi';
export const AVATAR_COUNT = 48;
export const DEFAULT_AVATAR_STYLE: AvatarStyle = 'mini';

export const AVATAR_STYLES: ReadonlyArray<{ id: AvatarStyle; name: string; desc: string }> = [
  { id: 'mini', name: '簡約', desc: '只有頭，淡色扁平，細線' },
  { id: 'mochi', name: '麻糬', desc: '平塗圓潤，線條乾淨' },
];

type Hair =
  | 'bob' | 'long' | 'twin' | 'bun' | 'ponytail' | 'wavy' | 'twinbun' | 'puff'
  | 'lowtail' | 'braids' | 'halfup' | 'curly' | 'center' | 'shortboy' | 'spiky'
  | 'messy' | 'bowl' | 'pixie';
type Eyes = 'dot' | 'happy' | 'big' | 'line' | 'wink';
type Mouth = 'smile' | 'open' | 'cat';
type Acc =
  | 'none' | 'clipP' | 'clipB' | 'ribbon' | 'headband' | 'cap' | 'glasses'
  | 'sqglasses' | 'mustache' | 'flower' | 'beanie';
// 髮型, 髮色, 膚色(0-2), 眼睛, 嘴, 配件, 衣服顏色
type Cfg = readonly [Hair, string, 0 | 1 | 2, Eyes, Mouth, Acc, string];

const CFG: ReadonlyArray<Cfg> = [
  ['bob', '#6E4528', 0, 'dot', 'smile', 'none', '#F29B5B'],
  ['bob', '#2E2622', 1, 'happy', 'open', 'clipP', '#8EC8A5'],
  ['long', '#A86A3F', 0, 'dot', 'smile', 'none', '#F5C84C'],
  ['long', '#2E2622', 1, 'big', 'smile', 'ribbon', '#F2A0B5'],
  ['twin', '#6E4528', 0, 'dot', 'open', 'none', '#F5C84C'],
  ['twin', '#C99A64', 1, 'big', 'smile', 'clipB', '#7DB7E8'],
  ['bun', '#A86A3F', 0, 'happy', 'smile', 'none', '#F2A0B5'],
  ['bun', '#2E2622', 2, 'dot', 'smile', 'glasses', '#E9E2D2'],
  ['ponytail', '#6E4528', 1, 'dot', 'smile', 'none', '#8EC8A5'],
  ['ponytail', '#C99A64', 0, 'big', 'open', 'glasses', '#F29B5B'],
  ['wavy', '#A86A3F', 0, 'dot', 'smile', 'ribbon', '#B9A5E3'],
  ['wavy', '#2E2622', 1, 'happy', 'open', 'none', '#7DB7E8'],
  ['shortboy', '#2E2622', 1, 'dot', 'smile', 'none', '#4FAE7B'],
  ['shortboy', '#6E4528', 0, 'big', 'open', 'none', '#E8574B'],
  ['spiky', '#2E2622', 2, 'dot', 'open', 'headband', '#4C8FD9'],
  ['spiky', '#A86A3F', 0, 'happy', 'smile', 'none', '#F5C84C'],
  ['messy', '#6E4528', 1, 'dot', 'smile', 'glasses', '#8EC8A5'],
  ['messy', '#B7B2AB', 0, 'happy', 'smile', 'none', '#C9806B'],
  ['bowl', '#2E2622', 0, 'dot', 'smile', 'none', '#F29B5B'],
  ['messy', '#C99A64', 1, 'big', 'open', 'cap', '#7DB7E8'],
  ['twinbun', '#6E4528', 0, 'big', 'smile', 'none', '#F2A0B5'],
  ['twinbun', '#2E2622', 1, 'dot', 'open', 'ribbon', '#F5C84C'],
  ['puff', '#2E2622', 2, 'happy', 'open', 'none', '#4FAE7B'],
  ['puff', '#A86A3F', 1, 'dot', 'smile', 'glasses', '#B9A5E3'],
  ['lowtail', '#2E2622', 1, 'dot', 'smile', 'none', '#F29B5B'],
  ['lowtail', '#A86A3F', 0, 'happy', 'smile', 'flower', '#8EC8A5'],
  ['braids', '#6E4528', 0, 'dot', 'open', 'none', '#F5C84C'],
  ['braids', '#C99A64', 1, 'big', 'smile', 'ribbon', '#F2A0B5'],
  ['halfup', '#2E2622', 0, 'dot', 'smile', 'none', '#B9A5E3'],
  ['halfup', '#A86A3F', 2, 'big', 'open', 'flower', '#F2A0B5'],
  ['curly', '#6E4528', 0, 'dot', 'smile', 'none', '#7DB7E8'],
  ['curly', '#2E2622', 2, 'happy', 'open', 'ribbon', '#F5C84C'],
  ['pixie', '#2E2622', 0, 'dot', 'smile', 'sqglasses', '#E9E2D2'],
  ['pixie', '#C99A64', 1, 'big', 'smile', 'none', '#F29B5B'],
  ['center', '#6E4528', 1, 'dot', 'smile', 'none', '#8EC8A5'],
  ['center', '#B7B2AB', 0, 'happy', 'smile', 'none', '#B9A5E3'],
  ['shortboy', '#2E2622', 1, 'dot', 'smile', 'mustache', '#4C8FD9'],
  ['shortboy', '#B7B2AB', 0, 'happy', 'smile', 'mustache', '#C9806B'],
  ['messy', '#6E4528', 0, 'wink', 'cat', 'beanie', '#F29B5B'],
  ['bowl', '#A86A3F', 1, 'line', 'smile', 'none', '#8EC8A5'],
  ['spiky', '#C99A64', 1, 'big', 'open', 'none', '#E8574B'],
  ['spiky', '#6E4528', 0, 'wink', 'smile', 'sqglasses', '#7DB7E8'],
  ['bun', '#6E4528', 1, 'wink', 'cat', 'flower', '#F5C84C'],
  ['twin', '#2E2622', 2, 'big', 'smile', 'flower', '#F2A0B5'],
  ['twinbun', '#C99A64', 0, 'line', 'cat', 'none', '#B9A5E3'],
  ['puff', '#6E4528', 0, 'big', 'smile', 'ribbon', '#F29B5B'],
  ['long', '#2E2622', 0, 'wink', 'smile', 'clipP', '#7DB7E8'],
  ['bob', '#C99A64', 1, 'line', 'cat', 'glasses', '#4FAE7B'],
];

export type AvatarGroup = 'short' | 'long' | 'tied';
const GROUPS: Record<AvatarGroup, ReadonlyArray<Hair>> = {
  short: ['shortboy', 'spiky', 'messy', 'bowl', 'pixie', 'puff', 'curly', 'bob'],
  long: ['long', 'wavy', 'center', 'halfup'],
  tied: ['twin', 'bun', 'ponytail', 'twinbun', 'lowtail', 'braids'],
};

/** 髮型分類，給篩選用（短髮 / 長髮 / 綁髮）。index 從 0 開始。 */
export function avatarGroup(index: number): AvatarGroup {
  const hair = CFG[index][0];
  if (GROUPS.short.includes(hair)) return 'short';
  if (GROUPS.long.includes(hair)) return 'long';
  return 'tied';
}

/** 是否有配件（眼鏡、髮飾、帽子、鬍子等），給篩選用。 */
export function avatarHasAccessory(index: number): boolean {
  return CFG[index][5] !== 'none';
}

interface StyleDef {
  out: string;
  w: number;
  name: string;
  gloss?: boolean;
  head?: boolean;
  skin?: ReadonlyArray<string>;
  hmap?: Record<string, string>;
  fout?: string;
  fw?: number;
  backDark?: boolean;
  blushFill?: string;
  blushOp?: number;
  es?: number;
  nohl?: boolean;
  strand?: boolean;
}

const SKIN = ['#FFE3D0', '#F8D3B8', '#EFBE9B'];
const ACC_COLORS: Record<string, string> = {
  clipP: '#F58FAE',
  clipB: '#6DB3EB',
  ribbon: '#F2668B',
  headband: '#E8574B',
  cap: '#4C8FD9',
};
const HM: Record<string, string> = {
  '#2E2622': '#6B5648',
  '#6E4528': '#9A7552',
  '#A86A3F': '#BC9769',
  '#C99A64': '#D6BA8E',
  '#B7B2AB': '#A39A91',
};
const STYLE_DEFS: Record<AvatarStyle, StyleDef> = {
  mini: {
    name: '簡約', out: '#2B2420', w: 1.6, head: true,
    skin: ['#FCF3E6', '#F9EAD7', '#F3DCC4'], hmap: HM,
    fout: '#BFA990', fw: 1.1, backDark: true, blushFill: '#F4B3B3', blushOp: 0.55,
    es: 0.85, nohl: true, strand: true,
  },
  mochi: { name: '麻糬', out: '#5B3A29', w: 2, gloss: true },
};

const STRANDS = new Set<Hair>(['bob', 'twin', 'bun', 'twinbun', 'lowtail', 'braids', 'bowl', 'curly']);
const GLOSS_HAIR = new Set<Hair>([
  'bob', 'long', 'twin', 'bun', 'ponytail', 'shortboy', 'wavy', 'bowl', 'twinbun',
  'lowtail', 'braids', 'halfup', 'curly', 'pixie', 'center',
]);

const CAP = 'M21 50 C19 26 34 16 50 16 C66 16 81 26 79 50 Z';
const F1 = 'M22 50 C20 28 34 18 50 18 C66 18 80 28 78 50 C74 42 66 40 50 40 C34 40 26 42 22 50 Z';
const F2 = 'M22 52 C20 28 34 18 50 18 C66 18 80 28 78 52 C72 44 62 38 52 34 C44 40 32 46 22 52 Z';
const F3 = 'M22 52 C20 28 34 18 50 18 C66 18 80 28 78 52 C76 44 72 38 66 36 C56 42 40 40 32 34 C28 38 24 44 22 52 Z';
const F4 = 'M20 58 C18 28 33 17 50 17 C67 17 82 28 80 58 C78 48 76 42 72 40 C62 38 38 38 28 40 C24 42 22 48 20 58 Z';
const F5 = 'M26 46 C28 34 38 30 50 30 C62 30 72 34 74 46 C66 40 58 38 50 38 C42 38 34 40 26 46 Z';
const F6 = 'M21 50 L18 36 L30 38 L28 22 L40 30 L46 16 L54 28 L64 18 L66 32 L78 26 L76 40 L82 50 C76 44 72 40 66 38 C58 42 42 42 34 38 C28 40 24 44 21 50 Z';
const F7 = 'M21 52 C17 30 32 18 50 18 C68 18 83 30 79 52 C77 44 72 36 66 40 C62 34 56 38 50 34 C44 38 38 34 34 40 C28 36 23 44 21 52 Z';
const F9 = 'M22 52 C20 28 34 18 50 18 C66 18 80 28 78 52 C75 46 70 40 60 34 Q55 31 50 30 Q45 31 40 34 C30 40 25 46 22 52 Z';
const LONGBACK = 'M19 50 C17 26 33 15 50 15 C67 15 83 26 81 50 L86 96 L14 96 Z';
const SHORTLONG = 'M19 50 C17 26 33 15 50 15 C67 15 83 26 81 50 L84 86 Q84 92 76 92 L24 92 Q16 92 16 86 Z';
const FRONT: Record<Hair, string> = {
  bob: F1, long: F2, twin: F1, bun: F1, ponytail: F2, shortboy: F3, spiky: F6, wavy: F2,
  messy: F7, bowl: F4, twinbun: F1, puff: F5, lowtail: F1, braids: F1, halfup: F2,
  curly: F1, pixie: F3, center: F9,
};

function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  return (
    '#' +
    [n >> 16, (n >> 8) & 255, n & 255]
      .map((v) => {
        const c = Math.max(0, Math.min(255, Math.round(v * f)));
        return (c < 16 ? '0' : '') + c.toString(16);
      })
      .join('')
  );
}

function pad(n: number): string {
  return (n < 10 ? '0' : '') + n;
}

/** 代碼格式：風格-兩位數字，例如 "mini-13"、"mochi-07"。index 從 0 開始。 */
export function avatarId(style: AvatarStyle, index: number): string {
  return style + '-' + pad(index + 1);
}

/** 解析代碼；格式不對、超出範圍或空值都回傳 null。 */
export function parseAvatarId(id: string | null | undefined): { style: AvatarStyle; index: number } | null {
  if (!id) return null;
  const m = /^(mini|mochi)-(\d{2})$/.exec(id);
  if (!m) return null;
  const n = parseInt(m[2], 10);
  if (n < 1 || n > AVATAR_COUNT) return null;
  return { style: m[1] as AvatarStyle, index: n - 1 };
}

/** 沒有設定頭像的成員：用名字算出固定的一款，同一個名字永遠得到同一個頭像。 */
export function defaultAvatarId(seed: string, style: AvatarStyle = DEFAULT_AVATAR_STYLE): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return avatarId(style, h % AVATAR_COUNT);
}

/** 回傳一段 SVG 字串。內容完全由上面的常數組成，不含任何使用者輸入，可以安全地用 innerHTML。 */
export function avatarSvg(style: AvatarStyle, index: number): string {
  const c = CFG[index];
  const st = STYLE_DEFS[style];
  const OUT = st.out;
  const S = ` stroke="${OUT}" stroke-width="${st.w}" stroke-linejoin="round" stroke-linecap="round"`;
  const k = c[0];
  const hc = (st.hmap && st.hmap[c[1]]) || c[1];
  const skin = (st.skin || SKIN)[c[2]];
  const cl = c[6];
  const LB = st.head ? SHORTLONG : LONGBACK;

  const P = (d: string, fill: string, x = '') => `<path d="${d}" fill="${fill}"${S}${x}/>`;
  const C = (cx: number, cy: number, r: number, fill: string) =>
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"${S}/>`;

  let back = '';
  if (k === 'bob') back = P('M19 50 C17 26 33 15 50 15 C67 15 83 26 81 50 L82 74 Q82 82 73 82 L27 82 Q18 82 18 74 Z', hc);
  else if (k === 'long') back = P(LB, hc);
  else if (k === 'twin')
    back =
      P('M24 50 C8 52 4 78 14 92 C22 84 26 70 26 56 Z', hc) +
      P('M76 50 C92 52 96 78 86 92 C78 84 74 70 74 56 Z', hc) +
      P(CAP, hc) + C(23, 49, 4.2, '#F27A9A') + C(77, 49, 4.2, '#F27A9A');
  else if (k === 'bun') back = P(CAP, hc) + C(50, 14, 10, hc);
  else if (k === 'ponytail')
    back = P('M72 34 C92 30 98 60 88 84 C84 72 80 62 74 52 Z', hc) + P(CAP, hc) + C(74, 37, 3.6, '#F27A9A');
  else if (k === 'wavy')
    back = P('M19 50 C16 26 33 15 50 15 C67 15 84 26 81 50 C88 60 82 70 86 78 C80 84 78 76 76 82 C72 88 68 80 64 82 L36 82 C32 80 28 88 24 82 C22 76 20 84 14 78 C18 70 12 60 19 50 Z', hc);
  else if (k === 'twinbun') back = P(CAP, hc) + C(24, 26, 9.5, hc) + C(76, 26, 9.5, hc);
  else if (k === 'puff') back = C(50, 42, 34, hc);
  else if (k === 'lowtail')
    back = P('M27 52 C10 60 10 84 20 94 C28 86 30 72 32 58 Z', hc) + P(CAP, hc) + C(28, 52, 3.6, '#F27A9A');
  else if (k === 'braids') {
    back =
      P(CAP, hc) +
      P('M20 48 C16 58 16 64 18 66 L28 66 L27 52 Z', hc) +
      P('M80 48 C84 58 84 64 82 66 L72 66 L73 52 Z', hc);
    for (const bx of [22, 78]) {
      back +=
        `<ellipse cx="${bx}" cy="70" rx="5.4" ry="6" fill="${hc}"${S}/>` +
        `<ellipse cx="${bx}" cy="80" rx="5.4" ry="6" fill="${hc}"${S}/>` +
        `<ellipse cx="${bx}" cy="90" rx="5.4" ry="6" fill="${hc}"${S}/>` +
        C(bx, 97, 3.2, '#F27A9A');
    }
  } else if (k === 'halfup') back = P(LB, hc) + C(50, 14, 8, hc) + C(50, 23, 3, '#F27A9A');
  else if (k === 'curly')
    back = P('M18 50 C14 30 32 15 50 15 C68 15 86 30 82 50 C90 58 86 68 80 70 C86 78 78 86 72 82 L28 82 C22 86 14 78 20 70 C14 68 10 58 18 50 Z', hc);
  else if (k === 'center') back = P(LB, hc);
  else if (k !== 'spiky') back = P(CAP, hc);

  const clothes = st.head
    ? ''
    : P('M14 106 C14 88 28 80 42 77 L58 77 C72 80 86 88 86 106 Z', cl) +
      `<path d="M42 77 Q50 87 58 77" fill="none"${S}/>`;
  let ears = C(24.5, 58, 4.2, skin) + C(75.5, 58, 4.2, skin);
  let face = `<ellipse cx="50" cy="56" rx="26" ry="24" fill="${skin}"${S}/>`;
  if (st.fout) {
    const FS2 = ` stroke="${st.fout}" stroke-width="${st.fw}" stroke-linejoin="round" stroke-linecap="round"`;
    face = face.split(S).join(FS2);
    ears = ears.split(S).join(FS2);
  }
  if (st.backDark) back = back.split(`fill="${hc}"`).join(`fill="${shade(hc, 0.8)}"`);
  const bf = st.blushFill || '#F5A3A3';
  const bo = st.blushOp || 0.7;
  const blush =
    `<ellipse cx="33" cy="64" rx="4.8" ry="3.2" fill="${bf}" opacity="${bo}"/>` +
    `<ellipse cx="67" cy="64" rx="4.8" ry="3.2" fill="${bf}" opacity="${bo}"/>`;
  const es = st.es || 1;
  const ec = '#3A2A22';
  let eyes = '';
  [40, 60].forEach((x, e) => {
    let t: Eyes = c[3];
    if (t === 'wink') t = e === 0 ? 'dot' : 'happy';
    if (t === 'dot')
      eyes +=
        `<ellipse cx="${x}" cy="57" rx="${2.5 * es}" ry="${3.1 * es}" fill="${ec}"/>` +
        (st.nohl ? '' : `<circle cx="${x + 0.9}" cy="55.6" r="0.9" fill="#fff"/>`);
    else if (t === 'line')
      eyes += `<path d="M${x - 3.6} 56.4 Q${x} 60.2 ${x + 3.6} 56.4" fill="none" stroke="${ec}" stroke-width="2.3" stroke-linecap="round"/>`;
    else if (t === 'big')
      eyes +=
        `<ellipse cx="${x}" cy="57" rx="3.6" ry="4.5" fill="${ec}"/>` +
        `<circle cx="${x + 1.2}" cy="55" r="1.4" fill="#fff"/><circle cx="${x - 1.2}" cy="59" r="0.7" fill="#fff"/>`;
    else
      eyes += `<path d="M${x - 3.6} 58.5 Q${x} 53 ${x + 3.6} 58.5" fill="none" stroke="${ec}" stroke-width="2.3" stroke-linecap="round"/>`;
  });
  const mouth =
    c[4] === 'open'
      ? `<path d="M45 64.5 Q50 74.5 55 64.5 Z" fill="#C5483F" stroke="${ec}" stroke-width="1.6" stroke-linejoin="round"/><ellipse cx="50" cy="69.6" rx="2.6" ry="1.5" fill="#F08A8A"/>`
      : c[4] === 'cat'
        ? `<path d="M44.5 65 Q47.2 69 50 65 Q52.8 69 55.5 65" fill="none" stroke="${ec}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
        : `<path d="M45.5 65.5 Q50 70.5 54.5 65.5" fill="none" stroke="${ec}" stroke-width="2" stroke-linecap="round"/>`;
  const glasses =
    c[5] === 'glasses'
      ? '<circle cx="40" cy="57" r="8.4" fill="#fff" fill-opacity=".3" stroke="#4A3426" stroke-width="2"/><circle cx="60" cy="57" r="8.4" fill="#fff" fill-opacity=".3" stroke="#4A3426" stroke-width="2"/><path d="M48.4 56 L51.6 56" stroke="#4A3426" stroke-width="2" stroke-linecap="round"/>'
      : '';
  let front = P(FRONT[k], hc);
  if (k === 'pixie') front = `<g transform="translate(100 0) scale(-1 1)">${front}</g>`;
  const sq =
    c[5] === 'sqglasses'
      ? '<rect x="31.4" y="49.6" width="17.2" height="14.6" rx="4.6" fill="#fff" fill-opacity=".3" stroke="#4A3426" stroke-width="2"/><rect x="51.4" y="49.6" width="17.2" height="14.6" rx="4.6" fill="#fff" fill-opacity=".3" stroke="#4A3426" stroke-width="2"/><path d="M48.6 55 L51.4 55" stroke="#4A3426" stroke-width="2" stroke-linecap="round"/>'
      : '';
  const must =
    c[5] === 'mustache'
      ? `<path d="M41 66.4 Q45 60.6 50 63.8 Q55 60.6 59 66.4 Q55 67.6 50 65.6 Q45 67.6 41 66.4 Z" fill="${hc}" stroke="${OUT}" stroke-width="1.3" stroke-linejoin="round"/>`
      : '';
  const gloss =
    st.gloss && GLOSS_HAIR.has(k)
      ? '<path d="M33 27 Q40 22 50 22" fill="none" stroke="#fff" stroke-opacity=".42" stroke-width="3" stroke-linecap="round"/>'
      : '';
  let acc = '';
  const a = c[5];
  if (a === 'clipP' || a === 'clipB') {
    const cc = ACC_COLORS[a];
    acc = `<g transform="rotate(-25 36 34)"><rect x="29" y="31" width="14" height="4" rx="2" fill="${cc}"${S} stroke-width="1.5"/><rect x="29" y="37" width="14" height="4" rx="2" fill="${cc}"${S} stroke-width="1.5"/></g>`;
  } else if (a === 'ribbon') {
    const rc = ACC_COLORS.ribbon;
    acc =
      P('M66 27 L55 21 L55 33 Z', rc, ' stroke-width="1.6"') +
      P('M66 27 L77 21 L77 33 Z', rc, ' stroke-width="1.6"') +
      C(66, 27, 3.4, rc).replace(`stroke-width="${st.w}"`, 'stroke-width="1.6"');
  } else if (a === 'headband') {
    acc =
      `<path d="M23 42 Q50 27 77 42" fill="none" stroke="${OUT}" stroke-width="7.4" stroke-linecap="round"/>` +
      `<path d="M23 42 Q50 27 77 42" fill="none" stroke="${ACC_COLORS.headband}" stroke-width="4.4" stroke-linecap="round"/>`;
  } else if (a === 'flower') {
    acc = `<g stroke="${OUT}" stroke-width="1.4"><circle cx="64" cy="28" r="3.6" fill="#FFB7C8"/><circle cx="70" cy="32.4" r="3.6" fill="#FFB7C8"/><circle cx="67.8" cy="39" r="3.6" fill="#FFB7C8"/><circle cx="60.2" cy="39" r="3.6" fill="#FFB7C8"/><circle cx="58" cy="32.4" r="3.6" fill="#FFB7C8"/><circle cx="64" cy="34" r="3" fill="#FFD84D"/></g>`;
  } else if (a === 'beanie') {
    acc =
      P('M19 46 C19 20 34 12 50 12 C66 12 81 20 81 46 Z', '#E8A25A') +
      P('M17 41 L83 41 Q85 49 79 49 L21 49 Q15 49 17 41 Z', '#D4883E') +
      C(50, 9, 6, '#FFF2D8');
  } else if (a === 'cap') {
    acc =
      P('M20 44 C20 20 34 13 50 13 C66 13 80 20 80 44 Z', ACC_COLORS.cap) +
      P('M17 45 Q50 57 83 45 Q76 40 50 40 Q24 40 17 45 Z', '#3B78C4') +
      C(50, 13, 2.6, '#3B78C4');
  }
  const strands =
    st.strand && STRANDS.has(k)
      ? `<path d="M41 24 Q40 32 41 38 M52 19 Q52 29 52 39 M63 24 Q64 32 63 38" fill="none" stroke="${OUT}" stroke-width="1" stroke-linecap="round" opacity=".55"/>`
      : '';

  let body = back + clothes + ears + face + blush + eyes + mouth + must + glasses + sq + front + strands + gloss + acc;
  if (st.head) body = `<g transform="translate(-4 -6) scale(1.08)">${body}</g>`;
  return `<svg viewBox="-4 -4 108 108" role="img" aria-label="${st.name}風格 第 ${index + 1} 款" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
}
