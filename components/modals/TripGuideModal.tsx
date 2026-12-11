import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { FreePlanGuideContent } from './FreePlanGuideContent';
import { InviteCodeGuideContent } from './InviteCodeGuideContent';

interface MochiGuideIconProps {
  size?: number;
  className?: string;
}

export const MochiGuideIcon: React.FC<MochiGuideIconProps> = ({
  size = 24,
  className = '',
}) => (
  <svg
    viewBox="0 0 96 96"
    width={size}
    height={size}
    aria-hidden="true"
    focusable="false"
    className={`flex-shrink-0 ${className}`}
  >
    <path
      d="M12 62 C12 36 28 22 48 22 C68 22 84 36 84 62 C84 76 70 84 48 84 C26 84 12 76 12 62 Z"
      fill="#FFFFFF"
      stroke="#5B3A29"
      strokeWidth="4"
      strokeLinejoin="round"
    />
    <path
      d="M40 24 C38 12 48 6 58 10 C58 18 52 24 40 24 Z"
      fill="#8EC8A5"
      stroke="#5B3A29"
      strokeWidth="4"
      strokeLinejoin="round"
    />
    <circle cx="36" cy="58" r="4" fill="#3A2A22" />
    <circle cx="60" cy="58" r="4" fill="#3A2A22" />
    <circle cx="28" cy="65" r="4" fill="#FFB8B8" opacity="0.8" />
    <circle cx="68" cy="65" r="4" fill="#FFB8B8" opacity="0.8" />
  </svg>
);

type GuideSectionTab = 'free' | 'codes';

interface TripGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const TripGuideModal: React.FC<TripGuideModalProps> = ({ isOpen, onClose }) => {
  const [activeTab, setActiveTab] = useState<GuideSectionTab>('free');
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveTab('free');
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
      }
    }
  }, [isOpen]);

  const handleSelectTab = (tab: GuideSectionTab) => {
    setActiveTab(tab);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  };

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 bg-[#FAF5EA] dark:bg-[#1D1815] z-[200] flex flex-col animate-fade-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="trip-guide-title"
        className="bg-[#FAF5EA] dark:bg-[#1D1815] w-full h-full pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] flex flex-col overflow-hidden text-[#3F2E24] dark:text-[#F4EBDD]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar + Section Switcher */}
        <div className="w-full max-w-[960px] mx-auto px-4 sm:px-6 pb-3 border-b border-[#E6DCC8] dark:border-[#40362E] flex-shrink-0">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <MochiGuideIcon size={40} />
              <span className="text-[15px] font-bold tracking-[0.04em] leading-snug text-[#2D4A3A] dark:text-[#A6D8BA]">
                Trip Mochi 使用說明
              </span>
              <span className="text-[13px] font-bold bg-[#FFF0C7] dark:bg-[#3A2C12] text-[#7A4E00] dark:text-[#F3CB7E] rounded-full px-3 py-0.5 whitespace-nowrap">
                測試中
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="關閉使用說明"
              className="min-w-[44px] min-h-[44px] rounded-full bg-white dark:bg-[#292220] text-[#6B5C50] dark:text-[#C2B3A2] hover:text-[#3F2E24] dark:hover:text-[#F4EBDD] hover:border-[#2D4A3A] dark:hover:border-[#A6D8BA] border-2 border-[#E6DCC8] dark:border-[#40362E] flex items-center justify-center transition-colors cursor-pointer flex-shrink-0 focus-visible:outline-2 focus-visible:outline-[#2D4A3A] dark:focus-visible:outline-[#A6D8BA] focus-visible:outline-offset-2"
            >
              <X size={18} />
            </button>
          </div>

          <nav
            aria-label="使用說明頁面切換"
            className="mt-3 flex flex-wrap items-center gap-2"
          >
            <button
              type="button"
              onClick={() => handleSelectTab('free')}
              aria-current={activeTab === 'free' ? 'page' : undefined}
              className={`px-3.5 py-1.5 rounded-full text-[13px] sm:text-sm font-bold transition-all cursor-pointer border-2 focus-visible:outline-2 focus-visible:outline-[#2D4A3A] dark:focus-visible:outline-[#A6D8BA] focus-visible:outline-offset-2 ${
                activeTab === 'free'
                  ? 'bg-[#2D4A3A] dark:bg-[#A6D8BA] text-[#FAF5EA] dark:text-[#1D1815] border-[#2D4A3A] dark:border-[#A6D8BA]'
                  : 'bg-white dark:bg-[#292220] text-[#2D4A3A] dark:text-[#A6D8BA] border-[#E6DCC8] dark:border-[#40362E] hover:bg-[#E3EEE6] dark:hover:bg-[#24362C]'
              }`}
            >
              免費版使用說明
            </button>
            <button
              type="button"
              onClick={() => handleSelectTab('codes')}
              aria-current={activeTab === 'codes' ? 'page' : undefined}
              className={`px-3.5 py-1.5 rounded-full text-[13px] sm:text-sm font-bold transition-all cursor-pointer border-2 focus-visible:outline-2 focus-visible:outline-[#2D4A3A] dark:focus-visible:outline-[#A6D8BA] focus-visible:outline-offset-2 ${
                activeTab === 'codes'
                  ? 'bg-[#2D4A3A] dark:bg-[#A6D8BA] text-[#FAF5EA] dark:text-[#1D1815] border-[#2D4A3A] dark:border-[#A6D8BA]'
                  : 'bg-white dark:bg-[#292220] text-[#2D4A3A] dark:text-[#A6D8BA] border-[#E6DCC8] dark:border-[#40362E] hover:bg-[#E3EEE6] dark:hover:bg-[#24362C]'
              }`}
            >
              Trip Mochi 行程碼 邀請碼
            </button>
          </nav>
        </div>

        {/* Scrollable Content */}
        <div ref={scrollContainerRef} className="flex-1 overflow-y-auto custom-scroll">
          <div className="w-full max-w-[960px] mx-auto px-4 sm:px-6 py-6 sm:py-8 text-left">
            {activeTab === 'free' ? <FreePlanGuideContent /> : <InviteCodeGuideContent />}
          </div>
        </div>

        {/* Bottom Close Bar */}
        <div className="w-full max-w-[960px] mx-auto px-4 sm:px-6 pt-3 border-t border-[#E6DCC8] dark:border-[#40362E] flex-shrink-0 pb-1.5">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-3 rounded-2xl bg-[#2D4A3A] dark:bg-[#A6D8BA] hover:opacity-95 text-[#FAF5EA] dark:text-[#1D1815] font-black shadow-[4px_4px_0px_#8EC8A5] dark:shadow-[4px_4px_0px_#24362C] border-2 border-[#2D4A3A] dark:border-[#A6D8BA] active:translate-y-1 active:shadow-none transition-all text-sm cursor-pointer focus-visible:outline-2 focus-visible:outline-[#2D4A3A] dark:focus-visible:outline-[#A6D8BA] focus-visible:outline-offset-2"
          >
            關閉使用說明
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
