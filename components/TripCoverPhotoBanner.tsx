import React, { memo, useEffect, useRef, useState } from 'react';
import { Move, Trash2 } from 'lucide-react';
import { DeleteItemConfirmModal } from './modals/DeleteItemConfirmModal';

interface TripCoverPhotoBannerProps {
  coverPhoto: string;
  tripName: string;
  offsetY: number;
  isEditingOffset: boolean;
  onToggleEditOffset: (next?: boolean) => void;
  onCommitOffsetY: (val: number) => void;
  onRemoveCoverPhoto: () => void;
  onOpenLightbox: () => void;
  isReadOnly?: boolean;
}

export const TripCoverPhotoBanner: React.FC<TripCoverPhotoBannerProps> = memo(({
  coverPhoto,
  tripName,
  offsetY,
  isEditingOffset,
  onToggleEditOffset,
  onCommitOffsetY,
  onRemoveCoverPhoto,
  onOpenLightbox,
  isReadOnly = false,
}) => {
  const [localOffsetY, setLocalOffsetY] = useState<number>(offsetY);
  const [isConfirmRemoveOpen, setIsConfirmRemoveOpen] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  const isDraggingRef = useRef<boolean>(false);
  const latestValueRef = useRef<number>(offsetY);
  const lastCommittedRef = useRef<number>(offsetY);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafIdRef = useRef<number | null>(null);

  const cleanupGlobalListenersRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    isDraggingRef.current = false;
    setIsConfirmRemoveOpen(false);
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (cleanupGlobalListenersRef.current) {
      cleanupGlobalListenersRef.current();
      cleanupGlobalListenersRef.current = null;
    }
  }, [coverPhoto, isReadOnly]);

  useEffect(() => {
    lastCommittedRef.current = offsetY;
    if (!isDraggingRef.current && !debounceTimerRef.current) {
      latestValueRef.current = offsetY;
      setLocalOffsetY(offsetY);
    }
  }, [offsetY]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      if (rafIdRef.current !== null) cancelAnimationFrame(rafIdRef.current);
      if (cleanupGlobalListenersRef.current) cleanupGlobalListenersRef.current();
    };
  }, []);

  const clearPendingTimer = () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  };

  const commitIfChanged = () => {
    clearPendingTimer();
    const val = latestValueRef.current;
    if (val !== lastCommittedRef.current) {
      lastCommittedRef.current = val;
      onCommitOffsetY(val);
    }
  };

  const handleSliderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    latestValueRef.current = val;

    if (imgRef.current) {
      imgRef.current.style.objectPosition = `center ${val}%`;
    }
    if (labelRef.current) {
      labelRef.current.textContent = `上下視野 ${val}%`;
    }

    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
    }
    rafIdRef.current = requestAnimationFrame(() => {
      rafIdRef.current = null;
      setLocalOffsetY(latestValueRef.current);
    });

    clearPendingTimer();
    if (!isDraggingRef.current) {
      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        commitIfChanged();
      }, 350);
    }
  };

  const handleDragEnd = () => {
    if (cleanupGlobalListenersRef.current) {
      cleanupGlobalListenersRef.current();
      cleanupGlobalListenersRef.current = null;
    }
    if (isDraggingRef.current) {
      isDraggingRef.current = false;
    }
    commitIfChanged();
  };

  const handleDragStart = () => {
    isDraggingRef.current = true;
    clearPendingTimer();
    if (typeof window !== 'undefined' && !cleanupGlobalListenersRef.current) {
      const onGlobalEnd = () => handleDragEnd();
      window.addEventListener('pointerup', onGlobalEnd);
      window.addEventListener('pointercancel', onGlobalEnd);
      window.addEventListener('touchend', onGlobalEnd);
      window.addEventListener('mouseup', onGlobalEnd);
      cleanupGlobalListenersRef.current = () => {
        window.removeEventListener('pointerup', onGlobalEnd);
        window.removeEventListener('pointercancel', onGlobalEnd);
        window.removeEventListener('touchend', onGlobalEnd);
        window.removeEventListener('mouseup', onGlobalEnd);
      };
    }
  };

  const handleDoneClick = () => {
    handleDragEnd();
    onToggleEditOffset(false);
  };

  return (
    <div className="mt-3 space-y-2">
      <div
        onClick={onOpenLightbox}
        className="relative w-full h-[224px] rounded-2xl overflow-hidden border-2 border-beige-dark shadow-sm group/cover cursor-pointer bg-gray-100"
      >
        <img
          ref={imgRef}
          src={coverPhoto}
          alt={tripName}
          decoding="async"
          className={`w-full h-full object-cover ${
            isEditingOffset ? '' : 'transition-transform duration-500 group-hover/cover:scale-105'
          }`}
          style={{ objectPosition: `center ${localOffsetY}%` }}
          referrerPolicy="no-referrer"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent opacity-0 group-hover/cover:opacity-100 transition-opacity pointer-events-none" />
        <div
          className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            disabled={isReadOnly}
            onClick={() => {
              if (isReadOnly) return;
              if (isEditingOffset) {
                commitIfChanged();
              }
              onToggleEditOffset();
            }}
            className="px-2.5 py-1 rounded-full bg-black/55 hover:bg-black/75 backdrop-blur-md text-white text-[10px] font-black flex items-center gap-1 border border-white/20 shadow-sm cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            title={isReadOnly ? '此行程已到期／已鎖定，僅可檢視與匯出' : '調整封面照片上下顯示位置'}
          >
            <Move size={11} /> 位置
          </button>
          <button
            type="button"
            disabled={isReadOnly}
            onClick={() => {
              if (isReadOnly) return;
              setIsConfirmRemoveOpen(true);
            }}
            className="p-1.5 rounded-full bg-black/55 hover:bg-red-500 backdrop-blur-md text-white border border-white/20 shadow-sm cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-black/55"
            title={isReadOnly ? '此行程已到期／已鎖定，僅可檢視與匯出' : '移除封面照片'}
            aria-label={isReadOnly ? '此行程已到期／已鎖定，僅可檢視與匯出' : '移除封面照片'}
          >
            <Trash2 size={11} />
          </button>
        </div>
      </div>

      {!isReadOnly && isEditingOffset && (
        <div className="bg-white/95 px-3 py-2 rounded-xl border border-beige-dark shadow-sm flex items-center gap-3">
          <span ref={labelRef} className="text-[10px] font-black text-cocoa whitespace-nowrap tabular-nums">
            上下視野 {localOffsetY}%
          </span>
          <input
            type="range"
            min="0"
            max="100"
            step="1"
            value={localOffsetY}
            onPointerDown={handleDragStart}
            onTouchStart={handleDragStart}
            onMouseDown={handleDragStart}
            onChange={handleSliderChange}
            onPointerUp={handleDragEnd}
            onPointerCancel={handleDragEnd}
            onTouchEnd={handleDragEnd}
            onTouchCancel={handleDragEnd}
            onMouseUp={handleDragEnd}
            onBlur={handleDragEnd}
            className="flex-1 h-1.5 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-sage"
          />
          <button
            type="button"
            onClick={handleDoneClick}
            className="text-[10px] font-black text-sage px-2 py-0.5 rounded bg-sage/10 cursor-pointer"
          >
            完成
          </button>
        </div>
      )}

      <DeleteItemConfirmModal
        isOpen={isConfirmRemoveOpen}
        onClose={() => setIsConfirmRemoveOpen(false)}
        onConfirm={() => {
          setIsConfirmRemoveOpen(false);
          if (isReadOnly) return;
          clearPendingTimer();
          onRemoveCoverPhoto();
        }}
        title="行程封面照片"
      />
    </div>
  );
});

TripCoverPhotoBanner.displayName = 'TripCoverPhotoBanner';
