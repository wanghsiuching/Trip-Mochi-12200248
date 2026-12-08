import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Check,
  Copy,
  KeyRound,
  Link2,
  Loader2,
  PowerOff,
  RefreshCw,
  ShieldCheck,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import type { TripInvite, TripMemberRecord, TripMeta } from '../../../types';
import {
  createTripInviteCode,
  fetchTripAccessMembers,
  fetchTripInvites,
  removeTripAccessMember,
  toggleTripInviteActive,
} from '../../services/inviteService';
import { getRemainingDaysInfo, TRIP_READONLY_NOTICE } from '../../utils/tripLimits';

interface TripAccessModalProps {
  isOpen: boolean;
  onClose: () => void;
  tripId: string;
  tripName: string;
  tripMeta: TripMeta | null;
  currentUid: string;
  isSuperAdmin: boolean;
  isReadOnly: boolean;
  dayCount: number;
  onMembershipChanged?: () => void;
}

export const TripAccessModal: React.FC<TripAccessModalProps> = ({
  isOpen,
  onClose,
  tripId,
  tripName,
  tripMeta,
  currentUid,
  isSuperAdmin,
  isReadOnly,
  dayCount,
  onMembershipChanged,
}) => {
  const [invites, setInvites] = useState<TripInvite[]>([]);
  const [accessMembers, setAccessMembers] = useState<TripMemberRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmRemoveMember, setConfirmRemoveMember] = useState<TripMemberRecord | null>(null);
  const [showInactiveHistory, setShowInactiveHistory] = useState(false);

  const ownerUid = tripMeta?.ownerUid || '';
  const canManage = Boolean(currentUid && (currentUid === ownerUid || isSuperAdmin));
  const limits = tripMeta?.limits;
  const maxMembers = limits?.maxMembers ?? 10;
  const maxDays = limits?.maxDays ?? 14;
  const memberCount = accessMembers.length > 0 ? accessMembers.length : tripMeta?.memberCount ?? 1;
  const remainingInfo = useMemo(() => getRemainingDaysInfo(limits), [limits]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  const handleCopyText = useCallback((text: string, key: string, feedback: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedKey(key);
      showToast(feedback);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    });
  }, [showToast]);

  const loadData = useCallback(async () => {
    if (!tripId || !currentUid) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const membersPromise = fetchTripAccessMembers(tripId);
      const invitesPromise = canManage
        ? fetchTripInvites(tripId, currentUid, isSuperAdmin)
        : Promise.resolve([] as TripInvite[]);

      const [loadedMembers, loadedInvites] = await Promise.all([membersPromise, invitesPromise]);
      setAccessMembers(loadedMembers);
      setInvites(loadedInvites);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '讀取共編權限資料失敗');
    } finally {
      setLoading(false);
    }
  }, [tripId, currentUid, canManage, isSuperAdmin]);

  useEffect(() => {
    if (isOpen) {
      setConfirmRemoveMember(null);
      setErrorMsg(null);
      loadData();
    }
  }, [isOpen, loadData]);

  if (!isOpen) return null;

  const activeInvites = invites.filter((inv) => inv.active);
  const inactiveInvites = invites.filter((inv) => !inv.active);
  const primaryActiveInvite = activeInvites[0] || null;
  const hasMissingOwner = !ownerUid;

  const handleGenerateInvite = async (regenerate: boolean) => {
    if (!canManage || busyAction) return;
    setBusyAction(regenerate ? 'regenerate' : 'generate');
    setErrorMsg(null);
    try {
      const created = await createTripInviteCode({
        tripId,
        actorUid: currentUid,
        ownerUid: ownerUid || currentUid,
        maxUses: Math.max(20, maxMembers * 3),
        deactivateExistingCodes: regenerate ? activeInvites.map((i) => i.code) : [],
      });
      setInvites((prev) => [
        created,
        ...prev.map((i) => (regenerate && i.active ? { ...i, active: false } : i)),
      ]);
      showToast(regenerate ? `已重新產生邀請碼：${created.code}` : `已產生邀請碼：${created.code}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '產生邀請碼失敗');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeactivateInvite = async (code: string) => {
    if (!canManage || busyAction) return;
    setBusyAction(`deactivate-${code}`);
    setErrorMsg(null);
    try {
      await toggleTripInviteActive(code, false);
      setInvites((prev) => prev.map((i) => (i.code === code ? { ...i, active: false } : i)));
      showToast(`已停用邀請碼 ${code}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '停用邀請碼失敗');
    } finally {
      setBusyAction(null);
    }
  };

  const handleExecuteRemoveMember = async (deactivateCodes: boolean) => {
    if (isReadOnly) return;
    if (!confirmRemoveMember || busyAction) return;
    setBusyAction(`remove-${confirmRemoveMember.uid}`);
    setErrorMsg(null);
    const codesToDisable = deactivateCodes ? activeInvites.map((i) => i.code) : [];
    try {
      await removeTripAccessMember({
        tripId,
        memberUid: confirmRemoveMember.uid,
        deactivateInviteCodes: codesToDisable,
      });
      setAccessMembers((prev) => prev.filter((m) => m.uid !== confirmRemoveMember.uid));
      if (codesToDisable.length > 0) {
        const disabledSet = new Set(codesToDisable);
        setInvites((prev) =>
          prev.map((inv) => (disabledSet.has(inv.code) ? { ...inv, active: false } : inv))
        );
      }
      showToast(
        codesToDisable.length > 0
          ? `已停用舊邀請碼並移除「${confirmRemoveMember.displayName}」`
          : `已移除「${confirmRemoveMember.displayName}」`
      );
      setConfirmRemoveMember(null);
      onMembershipChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '移除成員失敗');
    } finally {
      setBusyAction(null);
    }
  };

  const inviteShareUrl =
    primaryActiveInvite && typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?inviteCode=${primaryActiveInvite.code}`
      : '';

  return createPortal(
    <div
      className="fixed inset-0 bg-[#FAF8F2] z-[85] flex flex-col animate-fade-in"
      onClick={() => {
        if (!busyAction) onClose();
      }}
    >
      <div
        className="bg-[#FAF8F2] w-full h-full pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 flex items-center justify-between pb-3 border-b-2 border-[#E5DFD5] flex-shrink-0 gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-[#EEF3EC] text-[#2D4A3A] flex items-center justify-center border border-[#D8E2D6] flex-shrink-0">
              <KeyRound size={18} strokeWidth={2.5} />
            </div>
            <div className="min-w-0">
              <h3 className="text-lg font-black text-[#4A3B32] truncate">邀請碼與共編權限</h3>
              <p className="text-[11px] font-bold text-[#7A6B60] truncate">{tripName}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <button
              type="button"
              onClick={loadData}
              disabled={loading || !!busyAction}
              aria-label="重新整理權限資料"
              className="min-h-[40px] min-w-[40px] p-2 bg-white rounded-full text-[#5D7A64] hover:bg-[#EEF3EC] border border-[#E5DFD5] shadow-xs flex items-center justify-center cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={onClose}
              disabled={!!busyAction}
              aria-label="關閉視窗"
              className="min-h-[40px] min-w-[40px] p-2 bg-white rounded-full text-gray-400 hover:text-red-400 border border-[#E5DFD5] shadow-xs flex items-center justify-center cursor-pointer disabled:opacity-50"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="overflow-y-auto custom-scroll flex-1">
        <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 py-4 space-y-5">
          {/* Limits Overview */}
          <div className="grid grid-cols-3 gap-2">
            <div className="bg-white border border-[#E5DFD5] rounded-2xl p-3 text-center">
              <span className="block text-[10px] font-black text-[#7A6B60]">帳號成員</span>
              <span className="text-base font-black text-[#4A3B32] font-sans tabular-nums">
                {memberCount} / {maxMembers}
              </span>
            </div>
            <div className="bg-white border border-[#E5DFD5] rounded-2xl p-3 text-center">
              <span className="block text-[10px] font-black text-[#7A6B60]">行程天數</span>
              <span className="text-base font-black text-[#4A3B32] font-sans tabular-nums">
                {dayCount} / {maxDays}
              </span>
            </div>
            <div className="bg-white border border-[#E5DFD5] rounded-2xl p-3 text-center">
              <span className="block text-[10px] font-black text-[#7A6B60]">效期狀態</span>
              <span
                className={`text-xs font-black inline-block mt-1 px-2 py-0.5 rounded-md ${
                  remainingInfo.tone === 'danger'
                    ? 'bg-[#F6DEDE] text-[#8A2A2A]'
                    : remainingInfo.tone === 'warn'
                    ? 'bg-[#FFF0C7] text-[#7A4E00]'
                    : 'bg-[#DCEFE2] text-[#1E5A38]'
                }`}
              >
                {remainingInfo.label}
              </span>
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-2xl bg-[#F6DEDE] border border-[#E5B8B8] px-4 py-3 text-xs font-bold text-[#8A2A2A]">
              {errorMsg}
            </div>
          )}

          {toastMsg && (
            <div className="rounded-2xl bg-[#DCEFE2] border border-[#BBDDC6] px-4 py-2.5 text-xs font-black text-[#1E5A38] flex items-center gap-2">
              <Check size={14} strokeWidth={2.5} />
              <span>{toastMsg}</span>
            </div>
          )}

          {hasMissingOwner && (
            <div className="rounded-2xl bg-[#FFF8EA] border border-[#E7D4AF] px-4 py-3 text-xs font-bold text-[#6E5322]">
              此行程尚未綁定擁有者，請聯絡管理員協助設定擁有者後再產生 8 碼邀請碼。
            </div>
          )}

          {/* Owner / Admin Invite Code Section */}
          {canManage && !hasMissingOwner && (
            <div className="bg-white border-2 border-[#E5DFD5] rounded-2xl p-4 space-y-3 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-black text-[#4A3B32] flex items-center gap-1.5">
                  <KeyRound size={15} className="text-[#5D7A64]" />
                  <span>朋友加入邀請碼（8 碼）</span>
                </h4>
                <span className="text-[11px] font-bold text-[#7A6B60]">
                  需登入且帳號已核准方可使用
                </span>
              </div>

              {loading && invites.length === 0 ? (
                <div className="py-5 flex items-center justify-center gap-2 text-xs font-bold text-[#7A6B60]">
                  <Loader2 size={15} className="animate-spin" />
                  <span>載入邀請碼中...</span>
                </div>
              ) : primaryActiveInvite ? (
                <div className="space-y-3">
                  <div className="bg-[#FAF8F2] border-2 border-[#D8E2D6] rounded-2xl p-4 flex flex-col items-center text-center gap-1.5">
                    <span className="text-[11px] font-bold text-[#5D7A64]">目前有效邀請碼</span>
                    <div className="text-2xl sm:text-3xl font-mono font-black text-[#2D4A3A] tracking-[0.22em] select-all">
                      {primaryActiveInvite.code}
                    </div>
                    <span className="text-[11px] font-bold text-[#7A6B60]">
                      已使用 {primaryActiveInvite.usedCount} 次 · 目前成員 {memberCount}/{maxMembers} 人
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyText(
                          primaryActiveInvite.code,
                          `code-${primaryActiveInvite.code}`,
                          `已複製邀請碼 ${primaryActiveInvite.code}`
                        )
                      }
                      className="min-h-[44px] px-3 py-2.5 rounded-xl bg-[#2D4A3A] text-white font-black text-xs flex items-center justify-center gap-1.5 hover:opacity-90 cursor-pointer"
                    >
                      {copiedKey === `code-${primaryActiveInvite.code}` ? (
                        <Check size={14} />
                      ) : (
                        <Copy size={14} />
                      )}
                      <span>複製邀請碼</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyText(
                          inviteShareUrl,
                          `link-${primaryActiveInvite.code}`,
                          '已複製邀請連結，可直接傳給旅伴！'
                        )
                      }
                      className="min-h-[44px] px-3 py-2.5 rounded-xl bg-[#EEF3EC] text-[#2D4A3A] border border-[#D8E2D6] font-black text-xs flex items-center justify-center gap-1.5 hover:bg-[#DCE8DA] cursor-pointer"
                    >
                      {copiedKey === `link-${primaryActiveInvite.code}` ? (
                        <Check size={14} />
                      ) : (
                        <Link2 size={14} />
                      )}
                      <span>複製邀請連結</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={!!busyAction}
                      onClick={() => handleGenerateInvite(true)}
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#E5DFD5] text-[#4A3B32] font-bold text-xs flex items-center justify-center gap-1.5 hover:border-[#5D7A64] cursor-pointer disabled:opacity-50"
                    >
                      {busyAction === 'regenerate' ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <RefreshCw size={14} />
                      )}
                      <span>重新產生新碼</span>
                    </button>
                    <button
                      type="button"
                      disabled={!!busyAction}
                      onClick={() => handleDeactivateInvite(primaryActiveInvite.code)}
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#E5B8B8] text-[#8A2A2A] font-bold text-xs flex items-center justify-center gap-1.5 hover:bg-[#F6DEDE]/40 cursor-pointer disabled:opacity-50"
                    >
                      {busyAction === `deactivate-${primaryActiveInvite.code}` ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <PowerOff size={14} />
                      )}
                      <span>停用此邀請碼</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="bg-[#FAF8F2] border border-dashed border-[#D6CEC2] rounded-2xl p-4 text-center space-y-3">
                  <p className="text-xs font-bold text-[#7A6B60]">
                    目前沒有啟用中的 8 碼邀請碼。產生後即可分享給已核准的朋友加入此行程。
                  </p>
                  <button
                    type="button"
                    disabled={!!busyAction}
                    onClick={() => handleGenerateInvite(false)}
                    className="min-h-[44px] w-full px-4 py-2.5 rounded-xl bg-[#5D7A64] hover:bg-[#496350] text-white font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {busyAction === 'generate' ? (
                      <Loader2 size={15} className="animate-spin" />
                    ) : (
                      <KeyRound size={15} />
                    )}
                    <span>產生 8 碼邀請碼</span>
                  </button>
                </div>
              )}

              {inactiveInvites.length > 0 && (
                <div className="pt-2 border-t border-[#F0EAE0]">
                  <button
                    type="button"
                    onClick={() => setShowInactiveHistory((prev) => !prev)}
                    className="text-[11px] font-bold text-[#7A6B60] hover:text-[#4A3B32] cursor-pointer"
                  >
                    {showInactiveHistory
                      ? '隱藏已停用邀請碼紀錄'
                      : `查看過往已停用邀請碼（${inactiveInvites.length} 筆）`}
                  </button>
                  {showInactiveHistory && (
                    <div className="mt-2 space-y-1.5">
                      {inactiveInvites.slice(0, 8).map((inv) => (
                        <div
                          key={inv.code}
                          className="flex items-center justify-between bg-[#FAF8F2] border border-[#EAE4D4] rounded-xl px-3 py-1.5 text-xs"
                        >
                          <span className="font-mono font-bold text-[#7A6B60] line-through">
                            {inv.code}
                          </span>
                          <span className="text-[11px] font-bold text-[#9A8C80]">
                            已停用 · 用過 {inv.usedCount} 次
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Cloud Member List */}
          <div className="bg-white border-2 border-[#E5DFD5] rounded-2xl p-4 space-y-3 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-black text-[#4A3B32] flex items-center gap-1.5">
                <Users size={15} className="text-[#5D7A64]" />
                <span>已加入此行程的帳號成員</span>
              </h4>
              <span className="text-[11px] font-bold text-[#7A6B60] font-sans tabular-nums">
                {memberCount} / {maxMembers}
              </span>
            </div>

            {isReadOnly && (
              <p className="text-[11px] font-bold text-[#8A2A2A] bg-[#F6DEDE]/60 border border-[#E5B8B8] rounded-xl px-3 py-2">
                {TRIP_READONLY_NOTICE}{canManage ? '（無法移除帳號成員，您仍可停用現有邀請碼。）' : ''}
              </p>
            )}

            {loading && accessMembers.length === 0 ? (
              <div className="py-5 flex items-center justify-center gap-2 text-xs font-bold text-[#7A6B60]">
                <Loader2 size={15} className="animate-spin" />
                <span>讀取成員名單中...</span>
              </div>
            ) : accessMembers.length === 0 ? (
              <p className="text-xs font-bold text-[#7A6B60] py-3 text-center">
                尚未有帳號成員紀錄。
              </p>
            ) : (
              <div className="space-y-2">
                {accessMembers.map((member) => {
                  const isOwnerRow = member.role === 'owner' || member.uid === ownerUid;
                  const isSelf = member.uid === currentUid;
                  const isConfirming = confirmRemoveMember?.uid === member.uid;

                  return (
                    <div
                      key={member.uid}
                      className="rounded-xl border border-[#E5DFD5] bg-[#FAF8F2] p-3 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-sm font-black text-[#4A3B32] truncate">
                              {member.displayName}
                            </span>
                            {isOwnerRow ? (
                              <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-[#DCEFE2] text-[#1E5A38] border border-[#BBDDC6] inline-flex items-center gap-1">
                                <ShieldCheck size={10} /> 擁有者
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-white text-[#7A6B60] border border-[#E5DFD5]">
                                旅伴成員
                              </span>
                            )}
                            {isSelf && (
                              <span className="text-[10px] font-bold text-[#5D7A64]">（我）</span>
                            )}
                          </div>
                          {member.email && (
                            <p className="text-[11px] font-medium text-[#7A6B60] truncate mt-0.5">
                              {member.email}
                            </p>
                          )}
                        </div>

                        {canManage && !isOwnerRow && (
                          <button
                            type="button"
                            disabled={isReadOnly || !!busyAction}
                            title={isReadOnly ? TRIP_READONLY_NOTICE : '移除成員'}
                            onClick={() => {
                              if (isReadOnly) return;
                              setConfirmRemoveMember(isConfirming ? null : member);
                            }}
                            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white border border-[#E5B8B8] text-[#8A2A2A] text-xs font-black flex items-center gap-1 hover:bg-[#F6DEDE]/50 cursor-pointer flex-shrink-0 disabled:opacity-45 disabled:cursor-not-allowed"
                          >
                            <UserMinus size={13} />
                            <span>移除</span>
                          </button>
                        )}
                      </div>

                      {isConfirming && (
                        <div className="rounded-xl bg-[#FFF8EA] border border-[#E7D4AF] p-3 space-y-2.5">
                          <div className="flex items-start gap-2 text-xs font-bold text-[#6E5322] leading-relaxed">
                            <AlertTriangle size={15} className="text-[#9E6A03] flex-shrink-0 mt-0.5" />
                            <span>
                              確定要移除「{member.displayName}」嗎？請同時停用或重新產生行程碼，否則對方可用舊碼再加入。
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={!!busyAction}
                              onClick={() => handleExecuteRemoveMember(true)}
                              className="min-h-[40px] flex-1 px-3 py-2 rounded-xl bg-[#8A2A2A] text-white text-xs font-black hover:opacity-90 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                            >
                              {busyAction === `remove-${member.uid}`
                                ? '處理中...'
                                : activeInvites.length > 0
                                ? '停用碼並移除'
                                : '確認移除成員'}
                            </button>
                            {activeInvites.length > 0 && (
                              <button
                                type="button"
                                disabled={!!busyAction}
                                onClick={() => handleExecuteRemoveMember(false)}
                                className="min-h-[40px] px-3 py-2 rounded-xl bg-white border border-[#E5DFD5] text-[#4A3B32] text-xs font-bold hover:bg-gray-50 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                              >
                                僅移除成員
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={!!busyAction}
                              onClick={() => setConfirmRemoveMember(null)}
                              className="min-h-[40px] px-3 py-2 rounded-xl bg-white border border-[#E5DFD5] text-[#7A6B60] text-xs font-bold hover:bg-gray-50 cursor-pointer disabled:opacity-50"
                            >
                              取消
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {!canManage && (
              <p className="text-[11px] font-bold text-[#7A6B60] pt-1">
                僅行程擁有者可以產生／停用 8 碼邀請碼或移除已加入帳號。
              </p>
            )}
          </div>
        </div>
        </div>

        {/* Footer */}
        <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 pt-3 border-t-2 border-[#E5DFD5] flex-shrink-0 pr-5.5 pb-1.5">
          <button
            type="button"
            disabled={!!busyAction}
            onClick={onClose}
            className="w-full min-h-[46px] py-3 rounded-2xl font-bold text-[#4A3B32] bg-white border-2 border-[#E5DFD5] hover:bg-gray-50 transition-colors cursor-pointer"
          >
            關閉
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
