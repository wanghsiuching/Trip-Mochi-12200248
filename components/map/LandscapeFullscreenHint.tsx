import React from 'react';
import { Maximize2, X } from 'lucide-react';

export interface LandscapeFullscreenHintProps {
  visible: boolean;
  onEnterFullscreen: () => void;
  onDismiss: () => void;
}

export const LandscapeFullscreenHint: React.FC<LandscapeFullscreenHintProps> = ({
  visible,
  onEnterFullscreen,
  onDismiss,
}) => {
  if (!visible) return null;

  return (
    <div
      role="status"
      className="absolute bottom-8 right-2 z-[410] flex items-center gap-1 rounded-2xl bg-[#FFFDF6]/96 border-2 border-[#4A3024] shadow-md pl-2 pr-1 py-1"
    >
      <button
        type="button"
        onClick={onEnterFullscreen}
        aria-label="進入全螢幕地圖"
        className="min-h-[36px] px-1.5 inline-flex items-center gap-1.5 text-xs font-black text-[#4A3024] hover:text-[#47634F] cursor-pointer whitespace-nowrap"
      >
        <Maximize2 size={14} strokeWidth={2.5} />
        <span>全螢幕地圖</span>
      </button>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="關閉全螢幕地圖提示"
        className="min-w-[32px] min-h-[32px] rounded-xl text-[#6A5648] hover:bg-[#FAF5EA] flex items-center justify-center cursor-pointer"
      >
        <X size={14} strokeWidth={2.5} />
      </button>
    </div>
  );
};
