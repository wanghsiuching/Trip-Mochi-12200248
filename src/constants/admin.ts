/**
 * 超級管理員 UID（非祕密；安全控管仍以 firestore.rules 伺服器端驗證為準）
 * 請將 'ADMIN_UID_HERE' 替換成您本人帳號的 UID（與 firestore.rules 保持一致）
 */
export const ADMIN_UID: string = 'XiK6tTnbC9Zpc1FrDKRVOAmRUP52';

export function isSuperAdminUid(uid?: string | null): boolean {
  if (!uid || ADMIN_UID === 'ADMIN_UID_HERE') return false;
  return uid === ADMIN_UID;
}
