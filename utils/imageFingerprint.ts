/**
 * Pure FNV-1a 32-bit image data-URI fingerprinting with bounded FIFO/LRU cache.
 * No external hashing dependencies.
 */

export const FINGERPRINT_CACHE_MAX_ENTRIES = 300;

const fingerprintCache = new Map<string, string>();

/**
 * Computes an 8-character lowercase hex FNV-1a 32-bit hash over the full input string.
 * Results are cached in a bounded Map (max 300 entries; oldest entry evicted when full).
 */
export function fingerprintImage(dataUri: string): string {
  const input = typeof dataUri === 'string' ? dataUri : String(dataUri ?? '');
  const cached = fingerprintCache.get(input);
  if (cached !== undefined) {
    // Refresh recency for LRU behavior
    fingerprintCache.delete(input);
    fingerprintCache.set(input, cached);
    return cached;
  }

  // FNV-1a 32-bit offset basis and prime
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    // Multiply by FNV prime 0x01000193 (16777619) using 32-bit unsigned math
    hash = Math.imul(hash, 0x01000193);
  }

  const hex = (hash >>> 0).toString(16).padStart(8, '0');

  if (fingerprintCache.size >= FINGERPRINT_CACHE_MAX_ENTRIES) {
    const oldestKey = fingerprintCache.keys().next().value;
    if (oldestKey !== undefined) {
      fingerprintCache.delete(oldestKey);
    }
  }
  fingerprintCache.set(input, hex);

  return hex;
}

/**
 * Exposes current cache entry count (intended for unit tests).
 */
export function getFingerprintCacheSize(): number {
  return fingerprintCache.size;
}

/**
 * Clears the internal fingerprint cache (intended for unit tests).
 */
export function clearFingerprintCache(): void {
  fingerprintCache.clear();
}
