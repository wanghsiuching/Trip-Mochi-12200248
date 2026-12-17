import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Ban, CheckCircle2, Trash2, X } from 'lucide-react';
import type { BatchActionKind, BatchPreviewData } from '../../utils/adminUserGroups';

export interface AdminBatchConfirmModalProps {
  isOpen: boolean;
  action: BatchActionKind;
  preview: BatchPreviewData;
  tripsSummary?: { usersWithTripsCount: number; totalTripsCreated: number };
  skippedActiveCount?: number;
  isExecuting: boolean;
  progress: { completed: number; total: number } | null;
  onClose: () => void;
  onConfirm: () => void;
}

export const AdminBatchConfirmModal: React.FC<AdminBatchConfirmModalProps> = ({
  isOpen,
  action,
  preview,
  tripsSummary = { usersWithTripsCount: 0, totalTripsCreated: 0 },
  skippedActiveCount = 0,
  isExecuting,
  progress,
  onClose,
  onConfirm,
}) => {
  const [confirmInput, setConfirmInput] = useState('');

  useEffect(() => {
    if (isOpen) {
      setConfirmInput('');
    }
  }, [isOpen, action, preview.total]);

  if (!isOpen) return null;

  const isDelete = action === 'delete';
  const isApprove = action === 'approve';
  const title = isApprove ? '批次核准帳號' : action === 'disable' ? '批次停用帳號' : '批次刪除帳號';
  const actionBtnLabel = isApprove ? '確認核准' : action === 'disable' ? '確認停用' : '確認刪除';
  const trimmedInput = confirmInput.trim();
  const canConfirmDelete =
    !isDelete || trimmedInput === String(preview.total) || trimmedInput === '刪除';

  const modalContent = (
    <div
      className="fixed inset-0 z-[260] bg-[#2B2420]/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={() => {
        if (!isExecuting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="batch-confirm-title"
        className="bg-[#FAF8F2] w-full max-w-md rounded-[24px] p-5 sm:p-6 shadow-2xl border-2 border-[#E2D8C4] flex flex-col max-h-[90dvh] overflow-hidden text-[#2B2420]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b border-[#E2D8C4] flex-shrink-0">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center border ${
                isApprove
                  ? 'bg-[#DCEFE2] text-[#1E5A38] border-[#BBDDC6]'
                  : action === 'disable'
                  ? 'bg-[#FFF0C7] text-[#7A4E00] border-[#E7D4AF]'
                  : 'bg-[#F6DEDE] text-[#8A2A2A] border-[#E5B8B8]'
              }`}
            >
              {isApprove ? (
                <CheckCircle2 size={18} />
              ) : action === 'disable' ? (
                <Ban size={18} />
              ) : (
                <Trash2 size={18} />
              )}
            </div>
            <div>
              <h3 id="batch-confirm-title" className="text-base font-black text-[#2B2420]">
                {title}
              </h3>
              <p className="text-xs font-bold text-[#5E554C] tabular-nums">
                將處理 <span className="text-[#2D4A3A] font-black">{preview.total}</span> 位帳號
                {isApprove && skippedActiveCount > 0 && (
                  <span>（另將略過 {skippedActiveCount} 位原已啟用）</span>
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isExecuting}
            onClick={onClose}
            aria-label="關閉確認視窗"
            className="w-9 h-9 rounded-full bg-white border border-[#E2D8C4] text-[#5E554C] hover:text-[#8A2A2A] flex items-center justify-center disabled:opacity-40 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto py-4 space-y-3.5">
          {isDelete && (
            <div className="bg-[#F6DEDE] border border-[#E5B8B8] text-[#8A2A2A] rounded-2xl p-3.5 text-xs font-bold leading-relaxed flex items-start gap-2.5">
              <AlertTriangle size={16} className="flex-shrink-0 mt-0.5" />
              <p>
                刪除只會移除站上的帳號資料，不會刪除他們用過的 Google／Email 登入帳號，也不會刪除他們建立的行程。對方如果再次登入，會被當成新註冊（若自動核准是開啟的，會再次自動啟用）。要擋住濫用者，請使用『停用』。
              </p>
            </div>
          )}

          <div className="bg-white border border-[#E2D8C4] rounded-2xl p-3.5 space-y-2">
            <div className="text-xs font-black text-[#5E554C]">預計受影響帳號名單</div>
            <ul className="space-y-1.5 text-xs">
              {preview.previewUsers.map((item, idx) => (
                <li
                  key={item.uid}
                  className="flex items-center justify-between gap-2 pb-1.5 last:pb-0 border-b last:border-b-0 border-[#EFE7D6]"
                >
                  <span className="font-bold text-[#2B2420] truncate">
                    {idx + 1}. {item.displayName}
                  </span>
                  <span className="text-[#5E554C] truncate max-w-[55%]">{item.email}</span>
                </li>
              ))}
            </ul>
            {preview.remainingCount > 0 && (
              <p className="text-xs font-bold text-[#7A6B60] pt-1 tabular-nums">
                …另外還有 {preview.remainingCount} 位
              </p>
            )}
          </div>

          <div className="bg-[#FAF5EA] border border-[#E2D8C4] rounded-2xl p-3 space-y-1">
            <p className="text-xs font-bold text-[#2D4A3A] tabular-nums">
              其中 {tripsSummary.usersWithTripsCount} 位曾建立過行程（共 {tripsSummary.totalTripsCreated} 個）
            </p>
            <p className="text-[11px] font-medium text-[#7A6B60] leading-relaxed">
              閒置帳號建議先『停用』觀察，不建議直接刪除。停用不會刪除他們建立的行程，也能隨時恢復。
            </p>
          </div>

          {isDelete && (
            <div className="space-y-1.5">
              <label
                htmlFor="batch-delete-confirm-input"
                className="block text-xs font-black text-[#8A2A2A]"
              >
                請輸入人數「{preview.total}」或「刪除」二字才能執行刪除：
              </label>
              <input
                id="batch-delete-confirm-input"
                type="text"
                value={confirmInput}
                disabled={isExecuting}
                onChange={(e) => setConfirmInput(e.target.value)}
                placeholder={`輸入 ${preview.total} 或 刪除`}
                className="w-full h-11 px-3 rounded-xl bg-white border-2 border-[#E5B8B8] focus:border-[#8A2A2A] outline-none text-sm font-bold text-[#2B2420]"
              />
            </div>
          )}

          {isExecuting && progress && (
            <div className="bg-[#FAF5EA] border border-[#E2D8C4] rounded-xl px-3.5 py-2.5 text-xs font-black text-[#2D4A3A] tabular-nums">
              處理進度：已完成 {progress.completed} / 共 {progress.total}
            </div>
          )}
        </div>

        <div className="flex gap-2.5 pt-3 border-t border-[#E2D8C4] flex-shrink-0">
          <button
            type="button"
            disabled={isExecuting}
            onClick={onClose}
            className="flex-1 min-h-[44px] rounded-xl bg-white border border-[#E2D8C4] text-xs font-black text-[#5E554C] hover:bg-[#FAF5EA] disabled:opacity-40 cursor-pointer"
          >
            取消
          </button>
          <button
            type="button"
            disabled={isExecuting || !canConfirmDelete || preview.total === 0}
            onClick={onConfirm}
            className={`flex-1 min-h-[44px] rounded-xl text-xs font-black text-white disabled:opacity-40 cursor-pointer ${
              isApprove
                ? 'bg-[#2D4A3A] hover:opacity-95'
                : action === 'disable'
                ? 'bg-[#9A6300] hover:opacity-95'
                : 'bg-[#8A2A2A] hover:opacity-95'
            }`}
          >
            {isExecuting && progress
              ? `處理中 (${progress.completed}/${progress.total})`
              : actionBtnLabel}
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
