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

export type UpdateApplyStrategy = 'force-unregister-reload' | 'activate-waiting-sw';

export interface ResolveUpdateApplyStrategyParams {
  hasVersionMismatch: boolean;
  hasWaitingWorker: boolean;
  needRefresh: boolean;
}

/**
 * 決定「立即更新」的執行策略：
 * - 若偵測到伺服器 version.json 已更新（hasVersionMismatch），舊的 waiting SW 可能仍是更早一版，
 *   或新版 SW 尚未安裝完成；此時應完整清除舊 SW 與快取並帶時間戳重新載入，確保載入最新內容。
 * - 若僅為當前 SW 更新且沒有較新的伺服器版本差異，保留新 SW 的 precache 並直接啟用切換。
 */
export function resolveUpdateApplyStrategy({
  hasVersionMismatch,
  hasWaitingWorker,
  needRefresh,
}: ResolveUpdateApplyStrategyParams): UpdateApplyStrategy {
  if (hasVersionMismatch) {
    return 'force-unregister-reload';
  }
  if (needRefresh || hasWaitingWorker) {
    return 'activate-waiting-sw';
  }
  return 'force-unregister-reload';
}
