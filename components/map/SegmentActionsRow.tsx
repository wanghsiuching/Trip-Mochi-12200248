import React from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  buildGoogleMapsDirectionsUrl,
  formatStraightDistanceLabel,
  formatTravelDuration,
} from '../../utils/geo';
import { DayChainSegment, isTransportSegment } from '../../src/utils/dayChain';

export interface SegmentActionsRowProps {
  seg: DayChainSegment;
  isReadOnly: boolean;
  canDraw: boolean;
  isDrawingThis: boolean;
  isSavingRoute: boolean;
  isRestoringStraight: boolean;
  compact?: boolean;
  onStartDraw: (seg: DayChainSegment) => void;
  onRequestRestoreStraight: (seg: DayChainSegment) => void;
}

export const SegmentActionsRow: React.FC<SegmentActionsRowProps> = ({
  seg,
  isReadOnly,
  canDraw,
  isDrawingThis,
  isSavingRoute,
  isRestoringStraight,
  compact = false,
  onStartDraw,
  onRequestRestoreStraight,
}) => {
  const isTransportSeg = isTransportSegment(seg);
  const isConnected = seg.hasCustomRoute || seg.isExplicitlyConnected;
  const isUnlinkedTransport = isTransportSeg && !isConnected;
  const minBtnClass = compact ? 'min-h-[36px] px-2.5 py-1' : 'px-2 py-1';

  return (
    <div
      className={`${
        compact ? 'pl-4 pr-1 py-1' : 'pl-6 pr-2 py-1.5'
      } space-y-1.5 text-[11px] font-bold text-[#6A5648]`}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span
            aria-hidden="true"
            className={`h-5 w-0 border-l-2 shrink-0 ${
              isUnlinkedTransport
                ? 'border-dashed border-[#C7B8A5]'
                : seg.estimate.lineStyle === 'dashed'
                  ? 'border-dashed border-[#3B82A6]'
                  : 'border-solid border-[#47634F]'
            }`}
          />
          <span className="leading-snug break-words">
            {seg.estimate.emoji} {seg.estimate.label} ·{' '}
            {seg.hasCustomRoute
              ? `約 ${seg.distanceKm.toFixed(1)} km（依手繪路線）`
              : formatStraightDistanceLabel(seg.distanceKm)}{' '}
            ·{' '}
            {formatTravelDuration(seg.estimate.minutes, seg.estimate.isEstimated)}
            {isUnlinkedTransport && (
              <span className="ml-1 text-[#9A8B7E] font-bold">· 尚未連線</span>
            )}
          </span>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
          {!isReadOnly && canDraw && (
            <>
              <button
                type="button"
                disabled={isSavingRoute}
                onClick={() => onStartDraw(seg)}
                className={`${minBtnClass} rounded-lg border text-[11px] font-black inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50 ${
                  isDrawingThis
                    ? 'bg-[#47634F] text-white border-[#47634F]'
                    : 'bg-[#FFFDF6] text-[#47634F] border-[#9DB8A3] hover:bg-[#E4EDE5]'
                }`}
              >
                <svg
                  viewBox="0 0 16 16"
                  className="w-3 h-3 shrink-0"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="3.5" cy="12" r="1.5" />
                  <circle cx="12.5" cy="4" r="1.5" />
                  <path d="M5 11.2C7.5 10 6 5.5 11 4.5" />
                </svg>
                <span>
                  {isConnected ? '編輯路線' : isTransportSeg ? '畫出路線' : '手繪路線'}
                </span>
              </button>
              {isConnected && (
                <button
                  type="button"
                  disabled={isSavingRoute || isRestoringStraight}
                  onClick={() => onRequestRestoreStraight(seg)}
                  className={`${minBtnClass} rounded-lg border border-[#E0E5D5] bg-white hover:bg-[#FAF5EA] text-[11px] font-black text-[#6A5648] cursor-pointer transition-colors disabled:opacity-50`}
                >
                  {isTransportSeg ? '清除路線' : '恢復直線'}
                </button>
              )}
            </>
          )}
          <a
            href={buildGoogleMapsDirectionsUrl(
              seg.from.coords,
              seg.to.coords,
              seg.estimate.googleMode
            )}
            target="_blank"
            rel="noopener noreferrer"
            className={`${
              compact ? 'min-h-[36px] inline-flex items-center px-2' : 'px-1.5 py-1'
            } text-[11px] font-black text-[#47634F] hover:underline shrink-0`}
          >
            導航
          </a>
        </div>
      </div>

      {seg.hasStaleRoute && (
        <p
          role="status"
          className="ml-2 text-[10px] font-bold text-[#7A4E00] bg-[#FFF3D6] border border-[#EAD098] rounded-xl px-2.5 py-1 leading-snug"
        >
          {seg.staleRouteReason === 'transport-inserted'
            ? '這段原本有手繪路線，因為中間加入了交通節點需重新畫'
            : '這段原本有手繪路線，因節點順序變更需重新畫'}
        </p>
      )}

      {seg.isAbnormalDistance && (
        <p
          role="status"
          className="ml-2 text-[10px] font-bold text-[#8A2A2A] bg-[#FBF2F2] border border-[#E5B8B8] rounded-xl px-2.5 py-1 leading-snug flex items-start gap-1"
        >
          <AlertTriangle size={12} className="shrink-0 mt-0.5" />
          <span>
            此段直線約 {Math.round(seg.straightDistanceKm)} km，與前後站相距異常遠，請確認「
            {seg.toLabel}」的座標
          </span>
        </p>
      )}
    </div>
  );
};
