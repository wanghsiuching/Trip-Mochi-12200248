import React from 'react';
import { Check } from 'lucide-react';
import { ScheduleItem } from '../../types';
import { MAX_ROUTE_POINTS } from '../../utils/routePath';
import { ValidCoords } from '../../utils/geo';

export interface DrawInstructionBarProps {
  fromLabel: string;
  toLabel: string;
  dayColor: string;
  isTransport: boolean;
  draftPointCount: number;
  drawLimitWarning: boolean;
  compact?: boolean;
}

export const DrawInstructionBar: React.FC<DrawInstructionBarProps> = ({
  fromLabel,
  toLabel,
  dayColor,
  isTransport,
  draftPointCount,
  drawLimitWarning,
  compact = false,
}) => {
  if (compact) {
    return (
      <div
        role="region"
        aria-label="手繪路線說明"
        className="rounded-2xl bg-[#FFFDF6]/96 border-2 px-3 py-1.5 shadow-md text-center space-y-0.5 max-w-full"
        style={{ borderColor: dayColor }}
      >
        <p className="text-[11px] font-black text-[#4A3024] truncate">
          手繪：{fromLabel} → {toLabel}
          <span className="ml-1.5 text-[#6A5648] tabular-nums">
            {draftPointCount}/{MAX_ROUTE_POINTS}
          </span>
        </p>
        {drawLimitWarning ? (
          <p role="status" className="text-[10px] font-black text-[#8A2A2A]">
            節點已達上限（{MAX_ROUTE_POINTS} 個）
          </p>
        ) : (
          <p className="text-[10px] font-bold text-[#6A5648]">
            {isTransport && draftPointCount === 0
              ? '點地圖加節點，直接完成保留直線'
              : '點地圖加節點，拖曳可調整'}
          </p>
        )}
      </div>
    );
  }

  return (
    <div
      role="region"
      aria-label="手繪路線說明"
      className="rounded-2xl bg-[#FFFDF6] border-2 px-3 py-2.5 shadow-hard-sm space-y-1.5"
      style={{ borderColor: dayColor }}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="text-xs font-black text-[#4A3024] break-words">
          {fromLabel} → {toLabel}
          <span className="text-[#6A5648] font-bold ml-1.5 tabular-nums">
            （{draftPointCount} / {MAX_ROUTE_POINTS} 節點）
          </span>
        </p>
      </div>
      <p className="text-[11px] font-bold text-[#6A5648] leading-snug">
        手繪路線：點地圖加節點，拖曳節點調整，完成後按儲存
      </p>
      {isTransport && draftPointCount === 0 && (
        <p
          role="status"
          className="text-[11px] font-bold text-[#2D4A3A] bg-[#E4EDE5] border border-[#9DB8A3] rounded-xl px-2.5 py-1.5 leading-snug"
        >
          直接按儲存會保留直線連線；若想彎折請點地圖加節點。
        </p>
      )}
      {drawLimitWarning && (
        <p
          role="status"
          className="text-[11px] font-black text-[#8A2A2A] bg-[#FBF2F2] border border-[#E5B8B8] rounded-xl px-2.5 py-1.5"
        >
          節點已達上限（{MAX_ROUTE_POINTS} 個），請減少一些節點
        </p>
      )}
    </div>
  );
};

export interface DrawToolbarProps {
  draftPointCount: number;
  undoCount: number;
  selectedNodeIndex: number | null;
  isSavingRoute: boolean;
  drawSaveError: string | null;
  compact?: boolean;
  onUndo: () => void;
  onDeleteSelected: () => void;
  onClearAll: () => void;
  onCancel: () => void;
  onSave: () => void;
}

export const DrawToolbar: React.FC<DrawToolbarProps> = ({
  draftPointCount,
  undoCount,
  selectedNodeIndex,
  isSavingRoute,
  drawSaveError,
  compact = false,
  onUndo,
  onDeleteSelected,
  onClearAll,
  onCancel,
  onSave,
}) => (
  <div
    role="toolbar"
    aria-label="手繪路線工具列"
    className={`rounded-2xl bg-[#FFFDF6]/96 border-2 border-[#4A3024]/80 ${
      compact ? 'shadow-lg p-2 space-y-1.5' : 'border-[#E0E5D5] shadow-hard-sm p-2.5 space-y-2'
    } max-w-full overflow-hidden`}
  >
    <div className="flex items-center gap-1.5 flex-wrap">
      <button
        type="button"
        disabled={undoCount === 0 || isSavingRoute}
        onClick={onUndo}
        aria-label="復原上一步節點"
        className="min-h-[44px] px-3 py-2 rounded-xl border border-[#E0E5D5] bg-white hover:bg-[#FAF5EA] text-xs font-black text-[#4A3024] inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
      >
        <svg
          viewBox="0 0 16 16"
          className="w-3.5 h-3.5 shrink-0"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M5 4L2 7l3 3" />
          <path d="M2 7h7a4 4 0 1 1 0 8H7" />
        </svg>
        <span>復原</span>
      </button>

      {selectedNodeIndex !== null && (
        <button
          type="button"
          disabled={isSavingRoute}
          onClick={onDeleteSelected}
          aria-label="刪除此節點"
          className="min-h-[44px] px-2.5 py-2 rounded-xl border border-[#E5B8B8] bg-[#FBF2F2] hover:bg-[#F7E3E3] text-xs font-black text-[#8A2A2A] inline-flex items-center gap-1 disabled:opacity-45 cursor-pointer"
        >
          <span>刪除節點</span>
        </button>
      )}

      {!compact && (
        <button
          type="button"
          disabled={draftPointCount === 0 || isSavingRoute}
          onClick={onClearAll}
          className="min-h-[44px] px-3 py-2 rounded-xl border border-[#E0E5D5] bg-white hover:bg-[#FAF5EA] text-xs font-black text-[#6A5648] inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
        >
          <span>清除全部節點</span>
        </button>
      )}

      <span className="text-[11px] font-black text-[#6A5648] tabular-nums px-1 sm:hidden">
        {compact ? `${draftPointCount}/${MAX_ROUTE_POINTS}` : ''}
      </span>

      <div className="flex items-center gap-1.5 ml-auto">
        {compact && (
          <span className="text-[11px] font-black text-[#6A5648] tabular-nums px-1 hidden sm:inline">
            {draftPointCount}/{MAX_ROUTE_POINTS}
          </span>
        )}
        <button
          type="button"
          disabled={isSavingRoute}
          onClick={onCancel}
          aria-label="取消手繪路線"
          className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#E0E5D5] bg-white hover:bg-[#FAF5EA] text-xs font-black text-[#6A5648] disabled:opacity-45 cursor-pointer"
        >
          取消
        </button>
        <button
          type="button"
          disabled={isSavingRoute}
          onClick={onSave}
          aria-label={compact ? '完成並儲存路線' : '儲存路線'}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#47634F] hover:bg-[#3A5241] text-white text-xs font-black inline-flex items-center gap-1.5 shadow-xs disabled:opacity-50 cursor-pointer"
        >
          <Check size={14} strokeWidth={3} />
          <span>{isSavingRoute ? '儲存中...' : compact ? '完成' : '儲存'}</span>
        </button>
      </div>
    </div>

    {drawSaveError && (
      <p
        role="alert"
        className="text-[11px] font-bold text-[#8A2A2A] bg-[#FBF2F2] border border-[#E5B8B8] rounded-xl px-2.5 py-1.5"
      >
        {drawSaveError}
      </p>
    )}
  </div>
);

export interface PickModeBarProps {
  isPickingForStart: boolean;
  isPickingForNewStation: boolean;
  pickingItem: ScheduleItem | null;
  pickingItemField: 'gps' | 'gpsEnd';
  pickedCoords: ValidCoords | null;
  snappedInfo: {
    label: string;
    rawCoords: ValidCoords;
    snappedCoords: ValidCoords;
  } | null;
  snapToPinEnabled: boolean;
  isConfirmingPick: boolean;
  pickSaveError: string | null;
  compact?: boolean;
  onUseRawCoords: (raw: ValidCoords) => void;
  onToggleSnap: () => void;
  onConfirm: () => void;
  onCancel: () => void;
}

export const PickModeBar: React.FC<PickModeBarProps> = ({
  isPickingForStart,
  isPickingForNewStation,
  pickingItem,
  pickingItemField,
  pickedCoords,
  snappedInfo,
  snapToPinEnabled,
  isConfirmingPick,
  pickSaveError,
  compact = false,
  onUseRawCoords,
  onToggleSnap,
  onConfirm,
  onCancel,
}) => {
  const promptTitle = isPickingForStart
    ? '點地圖設定「當日出發點」'
    : isPickingForNewStation
      ? '點地圖設定「新自定義站」'
      : pickingItem && (pickingItem.type === 'transport' || pickingItem.type === 'flight')
        ? `點地圖設定「${pickingItem.title || ''}」${pickingItemField === 'gpsEnd' ? '終點 B' : '起點 A'}`
        : `點地圖設定「${pickingItem?.title || ''}」`;

  return (
    <div
      role="region"
      aria-label="地圖選點模式"
      className={`rounded-2xl bg-[#FFFDF6]/96 border-2 border-[#D97757] ${
        compact ? 'p-2.5 shadow-lg space-y-1.5' : 'p-3 shadow-hard-sm space-y-2'
      }`}
    >
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-black text-[#4A3024] break-words">{promptTitle}</p>
          {!compact && (
            <p className="text-[11px] font-bold text-[#6A5648] tabular-nums mt-0.5">
              {pickedCoords
                ? `已選預覽位置：${pickedCoords.lat}, ${pickedCoords.lng}`
                : '請直接點擊下方地圖上的目標地點，將出現預覽圖釘'}
            </p>
          )}
          {snappedInfo && (
            <p className="text-[11px] font-black text-[#C84B31] mt-0.5 flex items-center gap-2 flex-wrap">
              <span>已吸附到：{snappedInfo.label}</span>
              {(snappedInfo.rawCoords.lat !== snappedInfo.snappedCoords.lat ||
                snappedInfo.rawCoords.lng !== snappedInfo.snappedCoords.lng) && (
                <button
                  type="button"
                  onClick={() => onUseRawCoords(snappedInfo.rawCoords)}
                  className="underline text-[#4A3024] hover:text-[#47634F] font-bold cursor-pointer"
                >
                  改用點擊位置
                </button>
              )}
            </p>
          )}
        </div>
        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
          <button
            type="button"
            aria-pressed={snapToPinEnabled}
            onClick={onToggleSnap}
            className={`${
              compact ? 'min-h-[44px]' : 'min-h-[36px]'
            } px-2.5 py-1.5 rounded-xl border text-xs font-black cursor-pointer transition-colors ${
              snapToPinEnabled
                ? 'border-[#D97757] bg-[#FDF1EC] text-[#9A3412]'
                : 'border-[#E0E5D5] bg-white text-[#6A5648] hover:bg-[#FAF5EA]'
            }`}
          >
            {compact ? `吸附：${snapToPinEnabled ? '開' : '關'}` : `吸附到站點：${snapToPinEnabled ? '開' : '關'}`}
          </button>
          {pickedCoords && (
            <button
              type="button"
              disabled={isConfirmingPick}
              onClick={onConfirm}
              className={`${
                compact ? 'min-h-[44px]' : 'min-h-[36px]'
              } px-3 py-1.5 rounded-xl bg-[#47634F] text-white text-xs font-black hover:bg-[#3A5241] inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer`}
            >
              <Check size={14} strokeWidth={3} />
              <span>
                {isConfirmingPick
                  ? '儲存中...'
                  : compact
                    ? '確認'
                    : isPickingForNewStation || isPickingForStart
                      ? '套用此座標'
                      : '設定為這裡'}
              </span>
            </button>
          )}
          <button
            type="button"
            disabled={isConfirmingPick}
            onClick={onCancel}
            className={`${
              compact ? 'min-h-[44px]' : 'min-h-[36px]'
            } px-3 py-1.5 rounded-xl bg-white border border-[#E0E5D5] text-[#4A3024] text-xs font-black hover:bg-[#FAF5EA] cursor-pointer`}
          >
            取消
          </button>
        </div>
      </div>
      {pickSaveError && (
        <p role="alert" className="text-[11px] font-bold text-[#8A2A2A]">
          {pickSaveError}
        </p>
      )}
    </div>
  );
};
