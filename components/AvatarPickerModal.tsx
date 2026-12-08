import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Check, Sparkles } from 'lucide-react';
import {
  AVATAR_COUNT,
  AVATAR_STYLES,
  AvatarGroup,
  AvatarStyle,
  avatarGroup,
  avatarHasAccessory,
  avatarId,
  defaultAvatarId,
  parseAvatarId,
} from '../src/avatar/avatarSvg';
import { Avatar } from '../src/avatar/Avatar';

type AvatarFilter = 'all' | AvatarGroup | 'accessory';

const FILTER_OPTIONS: ReadonlyArray<{ id: AvatarFilter; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'short', label: '短髮' },
  { id: 'long', label: '長髮' },
  { id: 'tied', label: '綁髮' },
  { id: 'accessory', label: '有配件' },
];

interface AvatarPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentAvatar?: string | null;
  memberName?: string;
  onSelectAvatar: (avatarId: string) => void;
}

export const AvatarPickerModal: React.FC<AvatarPickerModalProps> = ({
  isOpen,
  onClose,
  currentAvatar,
  memberName = '成員',
  onSelectAvatar,
}) => {
  const initialParsed = useMemo(() => {
    return parseAvatarId(currentAvatar) ?? parseAvatarId(defaultAvatarId(memberName || '成員')) ?? { style: 'mini' as AvatarStyle, index: 0 };
  }, [currentAvatar, memberName]);

  const [selectedStyle, setSelectedStyle] = useState<AvatarStyle>(initialParsed.style);
  const [selectedIndex, setSelectedIndex] = useState<number>(initialParsed.index);
  const [activeFilter, setActiveFilter] = useState<AvatarFilter>('all');

  useEffect(() => {
    if (isOpen) {
      setSelectedStyle(initialParsed.style);
      setSelectedIndex(initialParsed.index);
      setActiveFilter('all');
    }
  }, [isOpen, initialParsed]);

  const filteredIndices = useMemo(() => {
    const indices: number[] = [];
    for (let i = 0; i < AVATAR_COUNT; i++) {
      if (activeFilter === 'all') {
        indices.push(i);
      } else if (activeFilter === 'accessory') {
        if (avatarHasAccessory(i)) indices.push(i);
      } else if (avatarGroup(i) === activeFilter) {
        indices.push(i);
      }
    }
    return indices;
  }, [activeFilter]);

  if (!isOpen) return null;

  const currentSelectedId = avatarId(selectedStyle, selectedIndex);
  const activeStyleInfo = AVATAR_STYLES.find((s) => s.id === selectedStyle);

  const handleConfirm = () => {
    onSelectAvatar(currentSelectedId);
    onClose();
  };

  return createPortal(
    <div
      className="fixed inset-0 bg-[#FBF9F2] z-[500] flex flex-col animate-fade-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="更換成員頭像"
        className="bg-[#FBF9F2] w-full h-full pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] flex flex-col relative overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 flex justify-between items-center pb-3 border-b-2 border-beige-dark flex-shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full bg-sage-light text-sage flex items-center justify-center border border-sage/30 shadow-xs">
              <Sparkles size={18} />
            </div>
            <div>
              <h3 className="font-black text-lg sm:text-xl text-cocoa leading-tight">更換頭像</h3>
              <p className="text-xs font-bold text-gray-400">為 {memberName} 選擇頭像</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉頭像選擇面板"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-white rounded-full text-gray-400 hover:text-red-400 border border-beige-dark shadow-sm transition-colors active:scale-95 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Selected Preview & Controls */}
        <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 flex-shrink-0">
          {/* Selected Preview Banner */}
          <div className="bg-white px-4 py-3 rounded-2xl border-2 border-beige-dark flex items-center gap-3.5 my-3 shadow-sm">
            <div className="rounded-full bg-beige border-2 border-sage/40 p-1 shadow-inner flex-shrink-0 flex items-center justify-center">
              <Avatar id={currentSelectedId} seed={memberName} size={56} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-black text-sage bg-sage-light/70 px-2.5 py-0.5 rounded-full">
                  {activeStyleInfo?.name || '簡約'} · 第 {selectedIndex + 1} 款
                </span>
              </div>
              <h4 className="font-black text-cocoa text-base leading-tight mt-1 truncate">{memberName}</h4>
            </div>
          </div>

          {/* Style Tabs */}
          <div className="flex gap-2 mb-2.5" role="tablist" aria-label="頭像風格">
            {AVATAR_STYLES.map((styleDef) => {
              const isActive = selectedStyle === styleDef.id;
              return (
                <button
                  key={styleDef.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setSelectedStyle(styleDef.id)}
                  className={`flex-1 min-h-[44px] py-2 px-3 rounded-xl text-xs sm:text-sm font-black transition-all border-2 cursor-pointer ${
                    isActive
                      ? 'bg-sage text-white border-sage shadow-hard-sm-sage'
                      : 'bg-white text-cocoa border-beige-dark hover:border-sage/40'
                  }`}
                >
                  {styleDef.name}
                </button>
              );
            })}
          </div>

          {/* Filter Chips */}
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-2 mb-1">
            {FILTER_OPTIONS.map((filterOpt) => {
              const isActive = activeFilter === filterOpt.id;
              return (
                <button
                  key={filterOpt.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setActiveFilter(filterOpt.id)}
                  className={`flex-shrink-0 min-h-[36px] px-3 py-1.5 rounded-full text-xs font-black border-2 transition-all cursor-pointer ${
                    isActive
                      ? 'bg-cocoa text-white border-cocoa shadow-xs'
                      : 'bg-white text-gray-500 border-beige-dark hover:border-sage/40'
                  }`}
                >
                  {filterOpt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Avatar Grid: 4 columns mobile, 6 columns desktop */}
        <div className="flex-1 overflow-y-auto custom-scroll">
          <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 py-1.5 grid grid-cols-4 sm:grid-cols-6 gap-2.5">
            {filteredIndices.map((idx) => {
              const id = avatarId(selectedStyle, idx);
              const isSelected = selectedIndex === idx;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={isSelected}
                  aria-label={`${activeStyleInfo?.name || ''}風格 第 ${idx + 1} 款`}
                  onClick={() => setSelectedIndex(idx)}
                  className={`min-w-[44px] min-h-[44px] p-2 rounded-2xl border-2 flex items-center justify-center transition-all relative cursor-pointer ${
                    isSelected
                      ? 'bg-sage-light/60 border-sage ring-2 ring-sage/35 shadow-sm scale-[1.03]'
                      : 'bg-white border-beige-dark hover:border-sage/50 hover:bg-beige'
                  }`}
                >
                  <span aria-hidden="true" className="inline-flex items-center justify-center">
                    <Avatar id={id} seed={memberName} size={56} />
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Bottom Actions */}
        <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 pt-3 border-t-2 border-beige-dark mt-2 flex-shrink-0 bg-[#FBF9F2]">
          <div className="flex gap-3 pr-1.5 pb-1.5">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[44px] py-3 rounded-2xl bg-white text-gray-500 font-black border-2 border-beige-dark hover:bg-gray-50 active:scale-[0.98] transition-all text-sm cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              className="flex-1 min-h-[44px] py-3 rounded-2xl bg-sage hover:bg-sage-dark text-white font-black shadow-hard-sage border-2 border-sage-dark active:translate-y-1 active:shadow-none transition-all text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Check size={18} strokeWidth={3} />
              <span>確定</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
