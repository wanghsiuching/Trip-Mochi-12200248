import React, { useState, useEffect, useMemo } from 'react';
import { X, Copy, Clock, MapPin, Calendar, Coins, Check, Image as ImageIcon } from 'lucide-react';
import { ScheduleItem, TripDate } from '../../types';
import { ToggleSwitch } from './ToggleSwitch';
import { DayIconDisplay } from '../DayIconDisplay';
import { getScheduleItemCostSummary } from '../../src/utils/copyScheduleItem';

interface CopyItemConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (targetDate: string, includeCost: boolean, sharePhotos: boolean) => void;
  item: ScheduleItem | null;
  dates: TripDate[];
}

export const CopyItemConfirmModal: React.FC<CopyItemConfirmModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  item,
  dates,
}) => {
  const [targetDate, setTargetDate] = useState<string>('');
  const [includeCost, setIncludeCost] = useState<boolean>(false);
  const [sharePhotos, setSharePhotos] = useState<boolean>(true);

  const costSummary = useMemo(() => getScheduleItemCostSummary(item), [item]);
  const ownPhotoCount = useMemo(
    () => (Array.isArray(item?.images) ? item!.images.filter((img) => typeof img === 'string' && img.length > 0).length : 0),
    [item]
  );

  useEffect(() => {
    if (!isOpen || !item) return;
    const currentIndex = dates.findIndex((d) => d.date === item.date);
    const defaultNextDate =
      currentIndex >= 0 && currentIndex + 1 < dates.length
        ? dates[currentIndex + 1].date
        : item.date || dates[0]?.date || '';
    setTargetDate(defaultNextDate);
    setIncludeCost(false);
    setSharePhotos(true);
  }, [isOpen, item, dates]);

  if (!isOpen || !item) return null;

  const sourceDay = dates.find((d) => d.date === item.date);
  const selectedDay = dates.find((d) => d.date === targetDate);

  return (
    <div
      className="fixed inset-0 bg-cocoa/60 backdrop-blur-sm z-[70] flex flex-col items-center justify-end sm:justify-center sm:p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="bg-[#FAF8F2] w-full h-auto max-h-[92vh] sm:max-w-md sm:rounded-[2.5rem] rounded-t-[2.5rem] p-6 shadow-2xl border-0 sm:border-4 sm:border-beige-dark flex flex-col justify-between overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex justify-between items-center pb-3 border-b-2 border-beige-dark flex-shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-sage/20 border border-sage/40 flex items-center justify-center text-sage">
              <Copy size={16} strokeWidth={2.5} />
            </div>
            <h3 className="text-xl font-black text-cocoa">複製行程項目</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 bg-white rounded-full text-gray-400 hover:text-red-400 border border-beige-dark shadow-sm transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content Body */}
        <div className="py-4 space-y-4 overflow-y-auto custom-scroll flex-1 min-h-0 pr-0.5">
          <p className="text-xs text-gray-500 font-bold text-center leading-relaxed">
            選擇要將此行程卡<span className="text-cocoa font-black">複製到哪一個日期</span>？
          </p>

          {/* Source Item Card Preview */}
          <div className="bg-white p-3.5 rounded-2xl border-2 border-sage shadow-hard-sm-sage">
            <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
              <span className="text-[10px] font-black text-sage bg-sage/10 px-2 py-0.5 rounded-md flex items-center gap-1 font-mono">
                <Clock size={10} /> {item.time || '未設定時間'}
              </span>
              {sourceDay && (
                <span className="text-[10px] font-black text-white bg-sage px-2 py-0.5 rounded-full">
                  來源：Day {sourceDay.dayNum} ({sourceDay.monthDay})
                </span>
              )}
            </div>
            <h4 className="text-sm font-black text-cocoa truncate">{item.title}</h4>
            {item.location && item.location !== '未指定地點' && (
              <p className="text-[11px] text-gray-400 font-bold truncate flex items-center gap-1 mt-0.5">
                <MapPin size={10} className="text-sage flex-shrink-0" />
                {item.location}
              </p>
            )}
          </div>

          {/* Target Date Picker */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-black text-cocoa flex items-center gap-1.5">
                <Calendar size={14} className="text-sage" />
                <span>複製到目標日期</span>
              </span>
              {selectedDay && (
                <span className="text-[11px] font-black text-sage">
                  Day {selectedDay.dayNum} · {selectedDay.monthDay} ({selectedDay.weekday})
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 max-h-48 overflow-y-auto custom-scroll p-0.5">
              {dates.map((d) => {
                const isSelected = d.date === targetDate;
                const isSource = d.date === item.date;
                return (
                  <button
                    key={d.date}
                    type="button"
                    onClick={() => setTargetDate(d.date)}
                    className={`p-2.5 rounded-2xl border-2 text-left transition-all flex flex-col gap-0.5 cursor-pointer ${
                      isSelected
                        ? 'bg-sage text-white border-sage shadow-hard-sm-sage'
                        : 'bg-white text-cocoa border-beige-dark hover:border-sage/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                          isSelected ? 'bg-white/20 text-white' : 'bg-sage/10 text-sage'
                        }`}
                      >
                        Day {d.dayNum}
                      </span>
                      <div className="flex items-center gap-1">
                        {isSource && (
                          <span
                            className={`text-[9px] font-black px-1.5 py-0.5 rounded ${
                              isSelected ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-400'
                            }`}
                          >
                            原日期
                          </span>
                        )}
                        {isSelected && <Check size={12} strokeWidth={3} />}
                      </div>
                    </div>
                    <div className="text-xs font-black font-sans tabular-nums mt-0.5">
                      {d.monthDay} <span className="font-bold opacity-85">({d.weekday})</span>
                    </div>
                    {d.location && (
                      <div
                        className={`text-[10px] font-bold truncate flex items-center justify-center gap-1 ${
                          isSelected ? 'text-white/85' : 'text-gray-400'
                        }`}
                      >
                        {d.fruit && <DayIconDisplay value={d.fruit} size={14} staticMotion className="shrink-0" />}
                        <span className="truncate">{d.location}</span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Cost & Calculation Toggle Section (only shown when item contains a fee/cost) */}
          {costSummary.hasCost && (
            <div className="bg-amber-50/80 p-3.5 rounded-2xl border-2 border-amber-200/80 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-black text-amber-900 flex items-center gap-1.5">
                  <Coins size={14} className="text-amber-600" />
                  <span>金額與試算複製設定</span>
                </span>
                {costSummary.amountText && (
                  <span className="text-[11px] font-black text-amber-800 bg-white px-2 py-0.5 rounded-lg border border-amber-200 font-sans tabular-nums">
                    {costSummary.label}：{costSummary.amountText}
                  </span>
                )}
              </div>

              {costSummary.breakdownLines && costSummary.breakdownLines.length > 0 && (
                <div className="bg-white/85 px-3 py-2 rounded-xl border border-amber-200/60 space-y-1">
                  {costSummary.breakdownLines.map((line, idx) => (
                    <div
                      key={idx}
                      className="text-[11px] font-bold text-amber-900/85 leading-snug font-sans tabular-nums"
                    >
                      • {line}
                    </div>
                  ))}
                </div>
              )}

              <div className="bg-white px-3 py-1.5 rounded-xl border border-amber-200/70">
                <ToggleSwitch
                  checked={includeCost}
                  onChange={setIncludeCost}
                  label={includeCost ? '連同金額與試算一併複製' : '不複製金額與試算（僅複製行程資訊）'}
                  colorClass="bg-sage"
                />
              </div>

              <p className="text-[11px] font-bold text-amber-800/85 leading-relaxed">
                {includeCost
                  ? '已開啟：複製後的新卡片會完整保留原金額、手續費、分攤試算與預算設定。'
                  : '已關閉（預設）：新卡片費用與試算將歸零，避免連住多天時在預算與分攤明細中重複計算費用。'}
              </p>
            </div>
          )}
          {/* Shared Photo Option (shown when source card has own photos) */}
          {ownPhotoCount > 0 && (
            <div className="bg-sage/10 p-3.5 rounded-2xl border-2 border-sage/30 space-y-2">
              <label className="flex items-start gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={sharePhotos}
                  onChange={(e) => setSharePhotos(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded accent-[#4A6F52] cursor-pointer flex-shrink-0"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <span className="text-xs font-black text-cocoa flex items-center gap-1.5">
                    <ImageIcon size={13} className="text-sage flex-shrink-0" />
                    <span>照片改為共用原卡（不重複存放）</span>
                  </span>
                  <p className="text-[11px] font-bold text-gray-500 leading-relaxed">
                    {sharePhotos
                      ? `新卡片將引用原卡的 ${ownPhotoCount} 張照片，不重複佔用儲存空間。`
                      : `將把原卡的 ${ownPhotoCount} 張照片複製一份成為新卡片自己的照片。`}
                  </p>
                </div>
              </label>
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex gap-3 pt-3 border-t-2 border-beige-dark flex-shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-3 bg-white text-cocoa font-black rounded-2xl border-2 border-beige-dark hover:bg-gray-50 active:scale-[0.98] transition-all shadow-sm text-sm"
          >
            取消
          </button>
          <button
            type="button"
            disabled={!targetDate}
            onClick={() => {
              if (!targetDate) return;
              onConfirm(targetDate, includeCost, sharePhotos);
            }}
            className="flex-1 py-3 bg-sage hover:bg-sage-dark disabled:opacity-50 text-white font-black rounded-2xl border-2 border-sage-dark active:scale-[0.98] transition-all shadow-hard-sm-sage text-sm flex items-center justify-center gap-1.5"
          >
            <Copy size={15} strokeWidth={2.5} />
            確認複製
          </button>
        </div>
      </div>
    </div>
  );
};
