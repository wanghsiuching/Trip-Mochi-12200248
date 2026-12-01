import React, { useState, useEffect } from 'react';
import { X, Copy, Check, Loader2, ArrowRight } from 'lucide-react';

interface BackupConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  tripName: string;
  isProcessing?: boolean;
  progress?: { completed: number; total: number } | null;
  createdTripCode?: string | null;
  errorMessage?: string | null;
  onOpenCopiedTrip?: (code: string) => void;
}

export const BackupConfirmModal: React.FC<BackupConfirmModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  tripName,
  isProcessing = false,
  progress = null,
  createdTripCode = null,
  errorMessage = null,
  onOpenCopiedTrip,
}) => {
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    if (!isOpen) setCopiedCode(false);
  }, [isOpen]);

  if (!isOpen) return null;

  const pct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.completed / progress.total) * 100))
      : 0;

  const handleCopyCode = async () => {
    if (!createdTripCode) return;
    try {
      await navigator.clipboard.writeText(createdTripCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {}
  };

  return (
    <div
      className="fixed inset-0 bg-cocoa/60 backdrop-blur-sm z-[70] flex flex-col items-center justify-end sm:justify-center sm:p-4 animate-fade-in"
      onClick={() => {
        if (!isProcessing) onClose();
      }}
    >
      <div
        className="bg-[#FAF8F2] w-full h-full sm:h-auto sm:max-h-[90vh] sm:max-w-md sm:rounded-[2.5rem] rounded-none p-6 shadow-2xl border-0 sm:border-4 sm:border-beige-dark flex flex-col justify-between overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center pb-3 border-b-2 border-beige-dark flex-shrink-0">
          <h3 className="text-xl font-black text-cocoa">
            {createdTripCode ? '行程副本建立完成' : '建立行程副本'}
          </h3>
          {!isProcessing && (
            <button
              onClick={onClose}
              className="p-2 bg-white rounded-full text-gray-400 hover:text-red-400 border border-beige-dark shadow-sm transition-colors"
            >
              <X size={18} />
            </button>
          )}
        </div>

        <div className="my-auto py-6 text-center space-y-4">
          {createdTripCode ? (
            <>
              <div className="w-16 h-16 bg-emerald-100 rounded-full flex items-center justify-center mx-auto text-emerald-600 border-2 border-emerald-200 shadow-sm">
                <Check size={30} strokeWidth={3} />
              </div>
              <div>
                <h4 className="text-xl font-black text-cocoa mb-1">副本已建立成功！</h4>
                <p className="text-gray-400 font-bold text-xs">
                  已完整複製行程、訂房與所有試算明細
                </p>
              </div>
              <div className="bg-white border-2 border-beige-dark rounded-2xl p-3.5 flex items-center justify-between gap-2 max-w-xs mx-auto shadow-sm">
                <div className="text-left">
                  <div className="text-[10px] font-black text-gray-400 uppercase tracking-wider">
                    新行程代碼
                  </div>
                  <div className="text-lg font-black text-cocoa font-mono tracking-widest">
                    {createdTripCode}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="px-3 py-2 rounded-xl bg-sage/10 hover:bg-sage/20 text-sage font-black text-xs border border-sage/30 flex items-center gap-1 transition-colors"
                >
                  {copiedCode ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copiedCode ? '已複製' : '複製代碼'}</span>
                </button>
              </div>
            </>
          ) : isProcessing ? (
            <>
              <div className="w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center mx-auto text-blue-500 border-2 border-blue-200 shadow-sm">
                <Loader2 size={28} className="animate-spin" />
              </div>
              <div>
                <h4 className="text-xl font-black text-cocoa mb-1">正在建立行程副本...</h4>
                <p className="text-gray-400 font-bold text-sm">
                  {progress && progress.total > 0
                    ? `同步資料中 (${progress.completed} / ${progress.total})`
                    : '準備複製行程與試算資料...'}
                </p>
              </div>
              {progress && progress.total > 0 && (
                <div className="w-full max-w-xs mx-auto bg-beige-dark/60 h-2.5 rounded-full overflow-hidden">
                  <div
                    className="bg-blue-500 h-full transition-all duration-200 rounded-full"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              )}
            </>
          ) : (
            <>
              <div className="w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center mx-auto text-blue-500 border-2 border-blue-200 shadow-sm">
                <Copy size={28} />
              </div>
              <h4 className="text-xl font-black text-cocoa mb-2">建立行程副本</h4>
              <p className="text-gray-400 font-bold text-sm leading-relaxed">
                確定要複製 <span className="text-cocoa font-black">{tripName}</span> 嗎？
                <br />
                這將會產生一個全新的行程代碼。
              </p>
              {errorMessage && (
                <p className="text-xs font-bold text-red-500 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                  {errorMessage}
                </p>
              )}
            </>
          )}
        </div>

        <div className="flex gap-3 pt-3 border-t-2 border-beige-dark mt-auto flex-shrink-0">
          {createdTripCode ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-4 rounded-2xl font-bold text-gray-500 bg-white border-2 border-beige-dark hover:bg-gray-50 transition-colors"
              >
                留在原行程
              </button>
              {onOpenCopiedTrip && (
                <button
                  type="button"
                  onClick={() => onOpenCopiedTrip(createdTripCode)}
                  className="flex-1 py-4 rounded-2xl font-bold text-white bg-sage hover:bg-sage-dark shadow-hard-sm border-2 border-sage-dark active:translate-y-1 active:shadow-none transition-all flex items-center justify-center gap-1.5"
                >
                  <span>開啟副本</span>
                  <ArrowRight size={16} strokeWidth={2.5} />
                </button>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={isProcessing}
                onClick={onClose}
                className="flex-1 py-4 rounded-2xl font-bold text-gray-400 bg-white border-2 border-beige-dark hover:bg-gray-50 disabled:opacity-50 transition-colors"
              >
                取消
              </button>
              <button
                type="button"
                disabled={isProcessing}
                onClick={onConfirm}
                className="flex-1 py-4 rounded-2xl font-bold text-white bg-blue-500 hover:bg-blue-600 disabled:opacity-60 shadow-hard-sm border-2 border-blue-600 active:translate-y-1 active:shadow-none transition-all"
              >
                {isProcessing ? '複製中...' : '建立副本'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
