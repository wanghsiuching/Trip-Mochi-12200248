import React from 'react';
import { ArrowDown, Flag, Home, Plane } from 'lucide-react';
import {
  DayChain,
  DayChainNode,
  DayChainSegment,
  getSegmentByFromId,
} from '../../src/utils/dayChain';
import { SegmentActionsRow } from './SegmentActionsRow';

export interface DayChainCompactListProps {
  dayChain: DayChain;
  dayColor: string;
  selectedStationId: string | null;
  isReadOnly: boolean;
  canUpdateDayMapStart: boolean;
  canUpdateItemRoute: boolean;
  drawingSegment: { fromId: string; toId: string } | null;
  isSavingRoute: boolean;
  isRestoringStraight: boolean;
  onSelectNode: (node: DayChainNode) => void;
  onStartDraw: (seg: DayChainSegment) => void;
  onRequestRestoreStraight: (seg: DayChainSegment) => void;
  onGoToFullList: () => void;
}

export const DayChainCompactList: React.FC<DayChainCompactListProps> = ({
  dayChain,
  dayColor,
  selectedStationId,
  isReadOnly,
  canUpdateDayMapStart,
  canUpdateItemRoute,
  drawingSegment,
  isSavingRoute,
  isRestoringStraight,
  onSelectNode,
  onStartDraw,
  onRequestRestoreStraight,
  onGoToFullList,
}) => {
  return (
    <div className="space-y-2.5">
      {dayChain.nodes.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-[#E0E5D5] bg-white/85 p-4 text-center text-xs font-bold text-[#6A5648]">
          目前此日期沒有已定位的站點或交通。
        </div>
      ) : (
        <div className="space-y-1">
          {dayChain.nodes.map((node) => {
            const segAfter = getSegmentByFromId(dayChain, node.id);
            const canDrawSeg =
              segAfter !== null &&
              (segAfter.fromKind === 'start' ? canUpdateDayMapStart : canUpdateItemRoute);
            const isDrawingThisSeg = Boolean(
              segAfter &&
                drawingSegment?.fromId === segAfter.fromId &&
                drawingSegment?.toId === segAfter.toId
            );

            const isStation = node.kind === 'station';
            const isSelected = isStation && String(selectedStationId) === node.id;

            return (
              <React.Fragment key={node.id}>
                <button
                  type="button"
                  onClick={() => onSelectNode(node)}
                  className={`w-full min-h-[44px] px-2.5 py-2 rounded-2xl border-2 text-left flex items-center gap-2.5 cursor-pointer transition-colors ${
                    node.kind === 'start'
                      ? 'bg-[#FFFDF6] border-[#9DB8A3] hover:bg-[#F0F7F4]'
                      : node.kind === 'transport'
                        ? 'bg-[#EEF6FC]/90 border-[#A7D0EC] hover:border-[#3B82A6]'
                        : isSelected
                          ? 'bg-[#FFFDF6] border-[#4A3024] shadow-2xs'
                          : 'bg-white border-[#E0E5D5] hover:border-[#9DB8A3]'
                  }`}
                >
                  {node.kind === 'start' ? (
                    <span
                      className="w-7 h-7 rounded-full bg-white border-2 flex items-center justify-center shrink-0"
                      style={{ borderColor: dayColor, color: dayColor }}
                      aria-hidden="true"
                    >
                      {node.start.source === 'custom' ? (
                        <Flag size={13} strokeWidth={2.5} />
                      ) : (
                        <Home size={13} strokeWidth={2.5} />
                      )}
                    </span>
                  ) : node.kind === 'transport' ? (
                    <span
                      className="w-7 h-7 rounded-xl bg-[#3B82A6] text-white text-xs flex items-center justify-center shrink-0"
                      aria-hidden="true"
                    >
                      {node.item.type === 'flight' ? (
                        <Plane size={13} strokeWidth={2.5} />
                      ) : (
                        node.transitInfo.emoji
                      )}
                    </span>
                  ) : (
                    <span
                      className="w-7 h-7 rounded-full text-white text-xs font-black flex items-center justify-center shrink-0 tabular-nums"
                      style={{ backgroundColor: isSelected ? '#4A3024' : dayColor }}
                    >
                      {node.dayNumber}
                    </span>
                  )}

                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-black text-[#4A3024] truncate">{node.title}</p>
                    {node.kind === 'start' && (
                      <p className="text-[10px] font-bold text-[#6A5648]">出發點</p>
                    )}
                    {node.kind === 'transport' && (node.hasPairedEndpoint || node.endpoint === 'end') && (
                      <p className="text-[10px] font-bold text-[#1E5278]">
                        {node.endpoint === 'start' ? '起點 A' : '終點 B'}
                      </p>
                    )}
                  </div>

                  {node.kind !== 'start' && node.item.time && (
                    <span className="text-[11px] font-black text-[#47634F] tabular-nums shrink-0">
                      {node.item.time}
                    </span>
                  )}
                </button>

                {segAfter && (
                  <SegmentActionsRow
                    seg={segAfter}
                    isReadOnly={isReadOnly}
                    canDraw={canDrawSeg}
                    isDrawingThis={isDrawingThisSeg}
                    isSavingRoute={isSavingRoute}
                    isRestoringStraight={isRestoringStraight}
                    compact
                    onStartDraw={onStartDraw}
                    onRequestRestoreStraight={onRequestRestoreStraight}
                  />
                )}
              </React.Fragment>
            );
          })}
        </div>
      )}

      <button
        type="button"
        onClick={onGoToFullList}
        className="w-full min-h-[44px] px-3 py-2 rounded-2xl border-2 border-[#E0E5D5] bg-white hover:bg-[#E4EDE5] text-xs font-black text-[#47634F] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
      >
        <ArrowDown size={14} strokeWidth={2.5} />
        <span>前往完整清單</span>
      </button>
    </div>
  );
};
