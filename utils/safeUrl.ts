/**
 * 連結網址白名單驗證工具
 * 只允許 http:// 與 https:// 協定，阻擋 javascript:、data:、vbscript: 等危險協定。
 */

const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/;
const SCHEME_PREFIX_RE = /^[a-zA-Z][a-zA-Z\d+\-.]*:/;

/**
 * 嚴格驗證網址僅限 http:// 或 https://。
 * 不合法或非 http(s) 協定（如 javascript:、data:、vbscript:、含換行空白變形）一律回傳空字串。
 */
export function safeHttpUrl(input?: string | null): string {
  if (typeof input !== 'string') return '';
  const trimmed = input.trim();
  if (!trimmed) return '';

  // 若含有任何控制字元（如換行 \n、\r、\t、\0 等常見繞過注入），一律拒絕
  if (CONTROL_CHARS_RE.test(trimmed)) {
    return '';
  }

  const compact = trimmed.replace(/\s+/g, '');

  // 不接受 protocol-relative URL (例如 //evil.com)
  if (trimmed.startsWith('//')) {
    return '';
  }

  try {
    const parsed = new URL(trimmed);
    const protocol = parsed.protocol.toLowerCase();
    if (protocol !== 'http:' && protocol !== 'https:') {
      return '';
    }
    if (!parsed.hostname) {
      return '';
    }
    // 再雙重確認無空白壓縮偽裝協定
    if (SCHEME_PREFIX_RE.test(compact)) {
      const lowerCompact = compact.toLowerCase();
      if (!lowerCompact.startsWith('http://') && !lowerCompact.startsWith('https://')) {
        return '';
      }
    }
    return parsed.href;
  } catch {
    return '';
  }
}

/**
 * 用於使用者可省略 https:// 的網站欄位（例如 PocketPlaces / 租車網站）：
 * 若已有協定則交由 safeHttpUrl 驗證；若完全無協定且像網域（含 '.' 且無 ':' 或空白），才補上 https:// 後再驗證。
 */
export function normalizeSafeHttpUrl(input?: string | null): string {
  if (typeof input !== 'string') return '';
  const trimmed = input.trim();
  if (!trimmed) return '';

  if (CONTROL_CHARS_RE.test(trimmed)) return '';
  if (trimmed.startsWith('//')) return '';

  const compact = trimmed.replace(/\s+/g, '');
  if (SCHEME_PREFIX_RE.test(trimmed) || SCHEME_PREFIX_RE.test(compact)) {
    return safeHttpUrl(trimmed);
  }

  if (/\s/.test(trimmed) || !trimmed.includes('.')) {
    return '';
  }

  return safeHttpUrl(`https://${trimmed}`);
}
