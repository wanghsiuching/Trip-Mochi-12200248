import React, { useMemo } from 'react';
import { buildColorGroups, ColorGroupState } from '../../src/utils/overviewLayers';

export interface OverviewFilterDay {
  date: string;
  dayNum: number;
  monthDay: string;
  color: string;
  hasNodes: boolean;
}

export interface OverviewLayerFilterProps {
  days: OverviewFilterDay[];
  hiddenDates: ReadonlySet<string>;
  focusDate: string | null;
  selectedDate: string;
  onToggleDate: (date: string) => void;
  onToggleColorGroup: (dates: string[]) => void;
  onShowAll: () => void;
  onHideAll: () => void;
  onShowOnly: (date: string) => void;
  onToggleFocus: (date: string) => void;
  layout?: 'responsive' | 'vertical';
}

function ColorDot({
  color,
  state,
  sizeClass = 'w-2.5 h-2.5',
}: {
  color: string;
  state: ColorGroupState;
  sizeClass?: string;
}) {
  if (state === 'all') {
    return (
      <span
        aria-hidden="true"
        className={`${sizeClass} rounded-full shrink-0 border`}
        style={{ backgroundColor: color, borderColor: color }}
      />
    );
  }
  if (state === 'some') {
    return (
      <span
        aria-hidden="true"
        className={`${sizeClass} rounded-full shrink-0 border-[1.5px]`}
        style={{
          borderColor: color,
          backgroundImage: `linear-gradient(90deg, ${color} 50%, transparent 50%)`,
        }}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`${sizeClass} rounded-full shrink-0 border-[1.5px] bg-transparent`}
      style={{ borderColor: color }}
    />
  );
}

export const OverviewLayerFilter: React.FC<OverviewLayerFilterProps> = ({
  days,
  hiddenDates,
  focusDate,
  selectedDate,
  onToggleDate,
  onToggleColorGroup,
  onShowAll,
  onHideAll,
  onShowOnly,
  onToggleFocus,
  layout = 'responsive',
}) => {
  const isVerticalOnly = layout === 'vertical';
  const colorGroups = useMemo(
    () => buildColorGroups(days, hiddenDates),
    [days, hiddenDates]
  );

  const isSelectedFocused = Boolean(selectedDate && focusDate === selectedDate);
  const selectedDayHasNodes = useMemo(
    () => days.some((d) => d.date === selectedDate && d.hasNodes),
    [days, selectedDate]
  );

  return (
    <aside
      aria-label="總覽地圖圖層控制"
      className={
        isVerticalOnly
          ? 'min-w-0 w-full rounded-2xl border border-[#E0E5D5] bg-[#FFFDF6]'
          : 'min-w-0 max-w-full rounded-2xl border-2 border-[#E0E5D5] bg-[#FFFDF6] shadow-2xs sm:w-[220px] sm:shrink-0 sm:h-[320px] sm:overflow-y-auto'
      }
    >
      {/* Mobile (< sm): single-row horizontal scroll (only in responsive inline mode) */}
      {!isVerticalOnly && (
      <div className="sm:hidden flex items-center gap-1.5 px-2 py-1.5 overflow-x-auto snap-x snap-mandatory max-w-full">
        <button
          type="button"
          onClick={onShowAll}
          className="snap-start shrink-0 min-h-[40px] px-2.5 rounded-xl border border-[#E0E5D5] bg-white hover:bg-[#E4EDE5] text-[11px] font-black text-[#47634F] cursor-pointer whitespace-nowrap transition-colors"
        >
          全部顯示
        </button>
        <button
          type="button"
          onClick={onHideAll}
          className="snap-start shrink-0 min-h-[40px] px-2.5 rounded-xl border border-[#E0E5D5] bg-white hover:bg-[#FAF5EA] text-[11px] font-black text-[#6A5648] cursor-pointer whitespace-nowrap transition-colors"
        >
          全部隱藏
        </button>
        <button
          type="button"
          onClick={() => onShowOnly(selectedDate)}
          disabled={!selectedDate}
          className="snap-start shrink-0 min-h-[40px] px-2.5 rounded-xl border border-[#E0E5D5] bg-white hover:bg-[#F0F7F4] text-[11px] font-black text-[#4A3024] cursor-pointer whitespace-nowrap transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
        >
          只看這天
        </button>
        <button
          type="button"
          onClick={() => onToggleFocus(selectedDate)}
          aria-pressed={isSelectedFocused}
          disabled={!selectedDate || !selectedDayHasNodes}
          className={`snap-start shrink-0 min-h-[40px] px-2.5 rounded-xl border text-[11px] font-black cursor-pointer whitespace-nowrap transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
            isSelectedFocused
              ? 'border-[#47634F] bg-[#47634F] text-white'
              : 'border-[#E0E5D5] bg-white text-[#4A3024] hover:bg-[#F0F7F4]'
          }`}
        >
          聚焦這天
        </button>

        <span aria-hidden="true" className="shrink-0 w-px h-5 bg-[#E0E5D5] mx-0.5" />

        {colorGroups.map((group) => {
          const stateText =
            group.state === 'all' ? '全顯示' : group.state === 'some' ? '部分顯示' : '已隱藏';
          return (
            <button
              key={`m-color-${group.color}`}
              type="button"
              onClick={() => onToggleColorGroup(group.dates)}
              aria-pressed={group.state !== 'none'}
              aria-label={`切換顏色群組（${group.count} 天，目前${stateText}）`}
              className={`snap-start shrink-0 min-h-[40px] px-2.5 rounded-xl border text-[11px] font-black inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                group.state === 'all'
                  ? 'border-[#C9D3BF] bg-white text-[#4A3024]'
                  : group.state === 'some'
                    ? 'border-dashed border-[#9DB8A3] bg-[#F7F4EB] text-[#4A3024]'
                    : 'border-[#E0E5D5] bg-[#FAF5EA]/60 text-[#8F7F70]'
              }`}
            >
              <ColorDot color={group.color} state={group.state} />
              <span className="tabular-nums">{group.count} 天</span>
            </button>
          );
        })}

        <span aria-hidden="true" className="shrink-0 w-px h-5 bg-[#E0E5D5] mx-0.5" />

        {days.map((day) => {
          const isHidden = hiddenDates.has(day.date);
          const isVisible = !isHidden;
          const isFocused = focusDate === day.date;
          if (!day.hasNodes) {
            return (
              <button
                key={`m-day-${day.date}`}
                type="button"
                disabled
                aria-pressed={false}
                className="snap-start shrink-0 min-h-[40px] px-2.5 rounded-xl border border-[#EAE6DA] bg-[#F5F2E9] text-[11px] font-bold text-[#9A8E80] inline-flex items-center gap-1.5 cursor-not-allowed whitespace-nowrap"
              >
                <ColorDot color={day.color} state="none" />
                <span className="tabular-nums">
                  D{day.dayNum} {day.monthDay}
                </span>
                <span className="text-[10px]">無座標</span>
              </button>
            );
          }
          return (
            <button
              key={`m-day-${day.date}`}
              type="button"
              onClick={() => onToggleDate(day.date)}
              aria-pressed={isVisible}
              className={`snap-start shrink-0 min-h-[40px] px-2.5 rounded-xl border text-[11px] font-black inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                isVisible
                  ? isFocused
                    ? 'border-[#47634F] bg-[#E4EDE5] text-[#4A3024]'
                    : 'border-[#C9D3BF] bg-white text-[#4A3024] hover:bg-[#F0F7F4]'
                  : 'border-[#E0E5D5] bg-[#FAF5EA]/50 text-[#8F7F70] hover:bg-[#F0F7F4]'
              }`}
            >
              <ColorDot color={day.color} state={isVisible ? 'all' : 'none'} />
              <span className="tabular-nums">
                D{day.dayNum} {day.monthDay}
              </span>
            </button>
          );
        })}
      </div>
      )}

      {/* Desktop (>= sm) or vertical drawer mode */}
      <div className={isVerticalOnly ? 'flex flex-col p-2 gap-3' : 'hidden sm:flex sm:flex-col p-2.5 gap-3'}>
        {/* Quick actions */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onShowAll}
            className="min-h-[36px] px-2 rounded-xl border border-[#E0E5D5] bg-white hover:bg-[#E4EDE5] text-[11px] font-black text-[#47634F] cursor-pointer transition-colors"
          >
            全部顯示
          </button>
          <button
            type="button"
            onClick={onHideAll}
            className="min-h-[36px] px-2 rounded-xl border border-[#E0E5D5] bg-white hover:bg-[#FAF5EA] text-[11px] font-black text-[#6A5648] cursor-pointer transition-colors"
          >
            全部隱藏
          </button>
          <button
            type="button"
            onClick={() => onShowOnly(selectedDate)}
            disabled={!selectedDate}
            className="min-h-[36px] px-2 rounded-xl border border-[#E0E5D5] bg-white hover:bg-[#F0F7F4] text-[11px] font-black text-[#4A3024] cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
          >
            只看這天
          </button>
          <button
            type="button"
            onClick={() => onToggleFocus(selectedDate)}
            aria-pressed={isSelectedFocused}
            disabled={!selectedDate || !selectedDayHasNodes}
            className={`min-h-[36px] px-2 rounded-xl border text-[11px] font-black cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
              isSelectedFocused
                ? 'border-[#47634F] bg-[#47634F] text-white'
                : 'border-[#E0E5D5] bg-white text-[#4A3024] hover:bg-[#F0F7F4]'
            }`}
          >
            聚焦這天
          </button>
        </div>

        {/* Color shortcuts */}
        {colorGroups.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[10px] font-black text-[#6A5648] px-0.5 tracking-wide">
              依顏色切換
            </p>
            <div className="flex flex-wrap gap-1.5">
              {colorGroups.map((group) => {
                const stateText =
                  group.state === 'all'
                    ? '全顯示'
                    : group.state === 'some'
                      ? '部分顯示'
                      : '已隱藏';
                return (
                  <button
                    key={`d-color-${group.color}`}
                    type="button"
                    onClick={() => onToggleColorGroup(group.dates)}
                    aria-pressed={group.state !== 'none'}
                    aria-label={`切換顏色群組（${group.count} 天，目前${stateText}）`}
                    className={`min-h-[32px] px-2 rounded-lg border text-[11px] font-black inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      group.state === 'all'
                        ? 'border-[#C9D3BF] bg-white text-[#4A3024] hover:bg-[#F0F7F4]'
                        : group.state === 'some'
                          ? 'border-dashed border-[#9DB8A3] bg-[#F7F4EB] text-[#4A3024] hover:bg-[#F0F7F4]'
                          : 'border-[#E0E5D5] bg-[#FAF5EA]/50 text-[#8F7F70] hover:bg-[#F0F7F4]'
                    }`}
                  >
                    <ColorDot color={group.color} state={group.state} />
                    <span className="tabular-nums">{group.count} 天</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Day list */}
        <div className="space-y-1">
          <p className="text-[10px] font-black text-[#6A5648] px-0.5 tracking-wide">
            依日期切換
          </p>
          <div className="flex flex-col gap-1">
            {days.map((day) => {
              const isHidden = hiddenDates.has(day.date);
              const isVisible = !isHidden;
              const isFocused = focusDate === day.date;
              const isSelectedDay = selectedDate === day.date;
              if (!day.hasNodes) {
                return (
                  <button
                    key={`d-day-${day.date}`}
                    type="button"
                    disabled
                    aria-pressed={false}
                    className="w-full min-h-[40px] px-2.5 rounded-xl border border-[#EAE6DA] bg-[#F5F2E9] text-xs font-bold text-[#9A8E80] flex items-center justify-between gap-2 cursor-not-allowed text-left"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <ColorDot color={day.color} state="none" />
                      <span className="tabular-nums truncate">
                        D{day.dayNum} {day.monthDay}
                      </span>
                    </span>
                    <span className="text-[10px] shrink-0">無座標</span>
                  </button>
                );
              }
              return (
                <button
                  key={`d-day-${day.date}`}
                  type="button"
                  onClick={() => onToggleDate(day.date)}
                  aria-pressed={isVisible}
                  className={`w-full min-h-[40px] px-2.5 rounded-xl border text-xs font-black flex items-center justify-between gap-2 cursor-pointer transition-colors text-left ${
                    isVisible
                      ? isFocused
                        ? 'border-[#47634F] bg-[#E4EDE5] text-[#4A3024]'
                        : 'border-[#C9D3BF] bg-white text-[#4A3024] hover:bg-[#F0F7F4]'
                      : 'border-[#E0E5D5] bg-[#FAF5EA]/50 text-[#8F7F70] hover:bg-[#F0F7F4]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <ColorDot color={day.color} state={isVisible ? 'all' : 'none'} />
                    <span className="tabular-nums truncate">
                      D{day.dayNum} {day.monthDay}
                    </span>
                  </span>
                  {isSelectedDay && (
                    <span className="text-[10px] font-bold text-[#47634F] shrink-0">
                      目前
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </aside>
  );
};
