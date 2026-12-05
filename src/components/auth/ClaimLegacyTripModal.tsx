import React, { useEffect, useState } from 'react';
import { Check, KeyRound, Loader2, X, ArrowRight } from 'lucide-react';
import type { SavedTrip } from '../../../types';
import { claimLegacyTrip, type TripOwnerContext, type ClaimLegacyTripResult } from '../../../services/tripService';

interface ClaimLegacyTripModalProps {
  isOpen: boolean;
  onClose: () => void;
  owner: TripOwnerContext | null;
  initialTripCode?: string;
  savedTrips?: SavedTrip[];
  onClaimed: (result: ClaimLegacyTripResult) => void;
  onOpenClaimedTrip?: (tripId: string, tripName: string) => void;
}

export const ClaimLegacyTripModal: React.FC<ClaimLegacyTripModalProps> = ({
  isOpen,
  onClose,
  owner,
  initialTripCode = '',
  savedTrips = [],
  onClaimed,
  onOpenClaimedTrip,
}) => {
  const [tripCode, setTripCode] = useState(initialTripCode);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [claimedResult, setClaimedResult] = useState<ClaimLegacyTripResult | null>(null);
  const [alreadyOwnedMode, setAlreadyOwnedMode] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setTripCode(initialTripCode.trim().toUpperCase());
      setErrorMsg(null);
      setClaimedResult(null);
      setAlreadyOwnedMode(false);
      setIsSubmitting(false);
    }
  }, [isOpen, initialTripCode]);

  if (!isOpen) return null;

  const candidateTrips = savedTrips.filter((t) => !t.ownerUid);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!owner?.uid || isSubmitting) return;
    const clean = tripCode.trim().toUpperCase();
    if (!clean) {
      setErrorMsg('請輸入要認領的 6 碼行程代碼');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    const outcome = await claimLegacyTrip(clean, owner);
    setIsSubmitting(false);

    if (outcome.ok) {
      setAlreadyOwnedMode(false);
      setClaimedResult(outcome.result);
      onClaimed(outcome.result);
      return;
    } else if (outcome.status === 'already-owner' && outcome.result) {
      onClaimed(outcome.result);
      setAlreadyOwnedMode(true);
      setClaimedResult(outcome.result);
      return;
    } else {
      setErrorMsg('message' in outcome ? outcome.message : '認領舊行程失敗，請稍後再試');
    }
  };

  return (
    <div
      className="fixed inset-0 bg-cocoa/60 backdrop-blur-sm z-[75] flex flex-col items-center justify-end sm:justify-center sm:p-4 animate-fade-in"
      onClick={() => {
        if (!isSubmitting) onClose();
      }}
    >
      <div
        className="bg-[#FAF8F2] w-full sm:max-w-md sm:rounded-[2rem] rounded-t-[2rem] p-6 shadow-2xl border-t-4 sm:border-4 border-[#E5DFD5] flex flex-col max-h-[90dvh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b-2 border-[#E5DFD5] flex-shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-[#EEF3EC] text-[#5D7A64] flex items-center justify-center border border-[#D8E2D6]">
              <KeyRound size={16} strokeWidth={2.5} />
            </div>
            <h3 className="text-lg font-black text-[#4A3B32]">
              {claimedResult
                ? alreadyOwnedMode
                  ? '您已是此行程擁有者'
                  : '舊行程認領完成'
                : '認領舊版行程'}
            </h3>
          </div>
          {!isSubmitting && (
            <button
              type="button"
              onClick={onClose}
              aria-label="關閉認領舊行程視窗"
              className="p-2 bg-white rounded-full text-gray-400 hover:text-red-400 border border-[#E5DFD5] shadow-sm transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
          )}
        </div>

        <div className="overflow-y-auto py-5 space-y-4">
          {claimedResult ? (
            <div className="text-center space-y-4">
              <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 border-2 border-emerald-200 flex items-center justify-center mx-auto shadow-sm">
                <Check size={30} strokeWidth={3} />
              </div>
              <div>
                <h4 className="text-xl font-black text-[#4A3B32]">{claimedResult.tripName}</h4>
                <p className="text-xs font-bold text-[#7A6B60] mt-1">
                  {alreadyOwnedMode
                    ? `此行程已屬於您的帳號，無需重複認領（上限 ${claimedResult.limits.maxDays} 天 / ${claimedResult.limits.maxMembers} 人）`
                    : `已綁定為您的行程（上限 ${claimedResult.limits.maxDays} 天 / ${claimedResult.limits.maxMembers} 人）`}
                </p>
              </div>
              <div className="bg-white border-2 border-[#E5DFD5] rounded-2xl px-4 py-3 text-xs font-bold text-[#7A6B60]">
                行程代碼：<span className="font-mono font-black text-[#4A3B32] tracking-wider">{claimedResult.tripId}</span>
              </div>
            </div>
          ) : (
            <form id="claim-legacy-form" onSubmit={handleSubmit} className="space-y-4">
              <div className="bg-white border border-[#E5DFD5] rounded-2xl p-4 text-xs text-[#7A6B60] leading-relaxed font-medium">
                將尚未設定擁有者的舊版行程綁定至您的帳號，並套用預設天數與人數限制。認領舊行程<span className="font-bold text-[#4A3B32]">不會扣抵</span>新建行程額度。
              </div>

              <div>
                <label className="block text-xs font-black text-[#4A3B32] mb-1.5" htmlFor="legacy-trip-code">
                  6 碼行程代碼
                </label>
                <input
                  id="legacy-trip-code"
                  type="text"
                  value={tripCode}
                  onChange={(e) => {
                    setTripCode(e.target.value.toUpperCase());
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="例如：WPRBHE"
                  autoCapitalize="characters"
                  className="w-full min-h-[48px] bg-white px-4 py-3 rounded-2xl text-[#4A3B32] font-mono font-black text-base tracking-wider border-2 border-[#E5DFD5] focus:border-[#5D7A64] outline-none uppercase"
                />
              </div>

              {candidateTrips.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-black text-[#7A6B60]">本機尚未標記擁有者的收藏行程：</p>
                  <div className="flex flex-wrap gap-2">
                    {candidateTrips.slice(0, 6).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setTripCode(t.id.toUpperCase());
                          if (errorMsg) setErrorMsg(null);
                        }}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                          tripCode === t.id.toUpperCase()
                            ? 'bg-[#2D4A3A] text-white border-[#2D4A3A]'
                            : 'bg-white text-[#4A3B32] border-[#E5DFD5] hover:border-[#5D7A64]'
                        }`}
                      >
                        {t.name} ({t.id})
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {errorMsg && (
                <div className="rounded-2xl bg-[#F6DEDE] border border-[#E5B8B8] px-4 py-3 text-xs font-bold text-[#8A2A2A]">
                  {errorMsg}
                </div>
              )}
            </form>
          )}
        </div>

        <div className="pt-3 border-t-2 border-[#E5DFD5] flex gap-3 flex-shrink-0">
          {claimedResult ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="flex-1 min-h-[46px] py-3 rounded-2xl font-bold text-[#7A6B60] bg-white border-2 border-[#E5DFD5] hover:bg-gray-50 transition-colors cursor-pointer"
              >
                完成
              </button>
              {onOpenClaimedTrip && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenClaimedTrip(claimedResult.tripId, claimedResult.tripName);
                  }}
                  className="flex-1 min-h-[46px] py-3 rounded-2xl font-bold text-white bg-[#5D7A64] hover:bg-[#496350] border-2 border-[#496350] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <span>開啟行程</span>
                  <ArrowRight size={16} strokeWidth={2.5} />
                </button>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={onClose}
                className="flex-1 min-h-[46px] py-3 rounded-2xl font-bold text-[#7A6B60] bg-white border-2 border-[#E5DFD5] hover:bg-gray-50 disabled:opacity-50 transition-colors cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                form="claim-legacy-form"
                disabled={isSubmitting || !tripCode.trim()}
                className="flex-1 min-h-[46px] py-3 rounded-2xl font-bold text-white bg-[#5D7A64] hover:bg-[#496350] border-2 border-[#496350] disabled:opacity-50 flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>認領中...</span>
                  </>
                ) : (
                  <span>確認認領</span>
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
