export interface ShouldThrottleParams {
  force: boolean;
  now: number;
  lastSuccessCheckAt: number;
  minCooldownMs: number;
}

/**
 * 判斷一般自動檢查是否仍在冷卻期間內。
 * 僅參考「上次成功檢查時間」，避免網路剛喚醒失敗時誤鎖後續重試。
 */
export function shouldThrottleUpdateCheck({
  force,
  now,
  lastSuccessCheckAt,
  minCooldownMs,
}: ShouldThrottleParams): boolean {
  if (force) return false;
  if (lastSuccessCheckAt <= 0) return false;
  return now - lastSuccessCheckAt < minCooldownMs;
}

export interface EvaluateServerVersionParams {
  serverVersion: unknown;
  currentBuildVersion: string;
  dismissedVersion: string | null;
}

export interface EvaluateServerVersionResult {
  isNewVersion: boolean;
  shouldShowBanner: boolean;
  normalizedServerVersion: string | null;
}

/**
 * 比對伺服器 version.json 與當前編譯版本。
 * 若使用者先前關閉過舊版提示，當伺服器出現更新一版時應重新彈出提示。
 */
export function evaluateServerVersion({
  serverVersion,
  currentBuildVersion,
  dismissedVersion,
}: EvaluateServerVersionParams): EvaluateServerVersionResult {
  const normalizedServer =
    typeof serverVersion === 'string' ? serverVersion.trim() : '';
  const normalizedCurrent = currentBuildVersion.trim();

  if (!normalizedServer || !normalizedCurrent || normalizedServer === normalizedCurrent) {
    return {
      isNewVersion: false,
      shouldShowBanner: false,
      normalizedServerVersion: normalizedServer || null,
    };
  }

  return {
    isNewVersion: true,
    shouldShowBanner: dismissedVersion !== normalizedServer,
    normalizedServerVersion: normalizedServer,
  };
}

export interface ShouldAutoCheckActivityParams {
  now: number;
  lastAttemptAt: number;
  activityIntervalMs: number;
  visibilityState: DocumentVisibilityState | string;
  isOnline: boolean;
}

/**
 * 判斷使用者互動（點擊/輸入）是否已超過檢查間隔，可在不重開 App 時即時觸發版本檢查。
 */
export function shouldAutoCheckOnUserActivity({
  now,
  lastAttemptAt,
  activityIntervalMs,
  visibilityState,
  isOnline,
}: ShouldAutoCheckActivityParams): boolean {
  if (!isOnline) return false;
  if (visibilityState !== 'visible') return false;
  if (lastAttemptAt <= 0) return true;
  return now - lastAttemptAt >= activityIntervalMs;
}
