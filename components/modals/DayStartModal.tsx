import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bed, Check, Crosshair, Flag, Home, MapPin, Sparkles, X, Ban } from 'lucide-react';
import type { DayMapStart, ScheduleItem } from '../../types';
import {
  parseGpsInput,
  SWAPPED_COORDS_PROMPT,
  validateLatLng,
} from '../../utils/geo';
import { getLocatedStayOptions, pickCoveringStay } from '../../src/utils/dayStart';

export type DayStartDraftMode = 'auto' | 'stay' | 'custom' | 'none';

export interface DayStartModalDraft {
  mode: DayStartDraftMode;
  stayItemId: string;
  customName: string;
  customLat: string;
  customLng: string;
  gpsPasteText: string;
  applyToDates: string[];
}

export interface DayStartModalProps {
  isOpen: boolean;
  date: string;
  dayLabel: string;
  currentMapStart?: DayMapStart;
  allDates: Array<{ date: string; dayNum: number; monthDay: string; location: string }>;
  scheduleItems: ScheduleItem[];
  isReadOnly?: boolean;
  draft: DayStartModalDraft;
  onChangeDraft: React.Dispatch<React.SetStateAction<DayStartModalDraft>>;
  onRequestPickOnMap: () => void;
  onSave: (next: DayMapStart | null, applyToDates: string[]) => Promise<void>;
  onClose: () => void;
}

export function createInitialDayStartDraft(
  date: string,
  currentMapStart: DayMapStart | undefined,
  scheduleItems: ScheduleItem[]
): DayStartModalDraft {
  const stayOptions = getLocatedStayOptions(scheduleItems, date);
  const suggestedId = stayOptions.find((o) => o.isSuggested)?.item.id
    ? String(stayOptions.find((o) => o.isSuggested)!.item.id)
    : stayOptions[0]?.item.id
    ? String(stayOptions[0].item.id)
    : '';

  if (!currentMapStart) {
    return {
      mode: 'auto',
      stayItemId: suggestedId,
      customName: '',
      customLat: '',
      customLng: '',
      gpsPasteText: '',
      applyToDates: [],
    };
  }

  if (currentMapStart.mode === 'none') {
    return {
      mode: 'none',
      stayItemId: suggestedId,
      customName: '',
      customLat: '',
      customLng: '',
      gpsPasteText: '',
      applyToDates: [],
    };
  }

  if (currentMapStart.mode === 'stay') {
    return {
      mode: 'stay',
      stayItemId: currentMapStart.stayItemId || suggestedId,
      customName: '',
      customLat: '',
      customLng: '',
      gpsPasteText: '',
      applyToDates: [],
    };
  }

  return {
    mode: 'custom',
    stayItemId: suggestedId,
    customName: currentMapStart.name || '',
    customLat: currentMapStart.gps?.lat || '',
    customLng: currentMapStart.gps?.lng || '',
    gpsPasteText: '',
    applyToDates: [],
  };
}

export const DayStartModal: React.FC<DayStartModalProps> = ({
  isOpen,
  date,
  dayLabel,
  currentMapStart,
  allDates,
  scheduleItems,
  isReadOnly = false,
  draft,
  onChangeDraft,
  onRequestPickOnMap,
  onSave,
  onClose,
}) => {
  const [parseError, setParseError] = useState<string | null>(null);
  const [swappedSuggestion, setSwappedSuggestion] = useState<{ lat: string; lng: string } | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setParseError(null);
    setSwappedSuggestion(null);
    setSaveError(null);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isSaving, onClose]);

  const stayOptions = useMemo(
    () => getLocatedStayOptions(scheduleItems, date),
    [scheduleItems, date]
  );

  const autoSuggestedStay = useMemo(
    () => pickCoveringStay(date, scheduleItems),
    [date, scheduleItems]
  );

  const otherDates = useMemo(
    () => allDates.filter((d) => d.date !== date),
    [allDates, date]
  );

  if (!isOpen) return null;

  const handleParsePaste = (raw: string) => {
    onChangeDraft((prev) => ({ ...prev, gpsPasteText: raw }));
    setParseError(null);
    setSwappedSuggestion(null);
    if (!raw.trim()) return;

    const result = parseGpsInput(raw);
    if (result.ok) {
      onChangeDraft((prev) => ({
        ...prev,
        gpsPasteText: raw,
        customLat: result.lat,
        customLng: result.lng,
      }));
    } else {
      setParseError(result.reason);
      if (result.swappedSuggestion) {
        setSwappedSuggestion({
          lat: result.swappedSuggestion.lat,
          lng: result.swappedSuggestion.lng,
        });
      }
    }
  };

  const handleApplySwapped = () => {
    if (!swappedSuggestion) return;
    onChangeDraft((prev) => ({
      ...prev,
      customLat: swappedSuggestion.lat,
      customLng: swappedSuggestion.lng,
    }));
    setSwappedSuggestion(null);
    setParseError(null);
  };

  const toggleApplyDate = (targetDate: string) => {
    onChangeDraft((prev) => {
      const exists = prev.applyToDates.includes(targetDate);
      return {
        ...prev,
        applyToDates: exists
          ? prev.applyToDates.filter((d) => d !== targetDate)
          : [...prev.applyToDates, targetDate],
      };
    });
  };

  const handleToggleAllOtherDates = () => {
    onChangeDraft((prev) => {
      const allSelected =
        otherDates.length > 0 && otherDates.every((d) => prev.applyToDates.includes(d.date));
      return {
        ...prev,
        applyToDates: allSelected ? [] : otherDates.map((d) => d.date),
      };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || isSaving) return;
    setSaveError(null);

    let next: DayMapStart | null = null;

    if (draft.mode === 'auto') {
      next = null;
    } else if (draft.mode === 'none') {
      next = { mode: 'none' };
    } else if (draft.mode === 'stay') {
      const chosen = stayOptions.find((o) => String(o.item.id) === String(draft.stayItemId));
      if (!chosen) {
        setSaveError('請選擇一張有座標的住宿卡');
        return;
      }
      const chosenId = String(chosen.item.id);
      next = { mode: 'stay', stayItemId: chosenId };
      if (
        currentMapStart?.mode === 'stay' &&
        String(currentMapStart.stayItemId) === chosenId &&
        currentMapStart.routeToFirst
      ) {
        next.routeToFirst = currentMapStart.routeToFirst;
      }
    } else if (draft.mode === 'custom') {
      const latTrim = draft.customLat.trim();
      const lngTrim = draft.customLng.trim();
      if (!latTrim || !lngTrim) {
        setSaveError('請貼上座標／Google Maps 連結，或點選地圖設定位置');
        return;
      }
      const check = validateLatLng(Number(latTrim), Number(lngTrim));
      if (!check.ok) {
        setSaveError(check.reason);
        return;
      }
      const latStr = check.lat;
      const lngStr = check.lng;
      const trimmedName = draft.customName.trim();
      next = {
        mode: 'custom',
        name: trimmedName || '自訂起點',
        gps: { lat: latStr, lng: lngStr },
      };
      if (
        currentMapStart?.mode === 'custom' &&
        currentMapStart.gps?.lat === latStr &&
        currentMapStart.gps?.lng === lngStr &&
        currentMapStart.routeToFirst
      ) {
        next.routeToFirst = currentMapStart.routeToFirst;
      }
    }

    setIsSaving(true);
    try {
      await onSave(next, draft.applyToDates);
      onClose();
    } catch (err: any) {
      setSaveError(err?.message || '儲存出發點失敗，請稍後再試');
    } finally {
      setIsSaving(false);
    }
  };

  const validCustomPreview = (() => {
    const latTrim = draft.customLat.trim();
    const lngTrim = draft.customLng.trim();
    if (!latTrim || !lngTrim) return null;
    const check = validateLatLng(Number(latTrim), Number(lngTrim));
    if (!check.ok) return null;
    return { latStr: check.lat, lngStr: check.lng };
  })();

  const modeCards: Array<{
    key: DayStartDraftMode;
    title: string;
    desc: string;
    icon: React.ReactNode;
  }> = [
    {
      key: 'auto',
      title: '自動（當晚住宿）',
      desc: autoSuggestedStay
        ? `目前對應：${autoSuggestedStay.title}`
        : '目前沒有涵蓋這晚的已定位住宿',
      icon: <Sparkles size={15} strokeWidth={2.5} />,
    },
    {
      key: 'stay',
      title: '指定住宿',
      desc: '從行程中的已定位住宿卡擇一',
      icon: <Home size={15} strokeWidth={2.5} />,
    },
    {
      key: 'custom',
      title: '自訂地點',
      desc: '輸入名稱並貼上座標或點選地圖',
      icon: <Flag size={15} strokeWidth={2.5} />,
    },
    {
      key: 'none',
      title: '這天不要出發點',
      desc: '地圖直接從第 1 站開始顯示',
      icon: <Ban size={15} strokeWidth={2.5} />,
    },
  ];

  const modalNode = (
    <div
      className="fixed inset-0 bg-cocoa/60 backdrop-blur-sm z-[70] flex items-center justify-center p-4 animate-fade-in"
      onClick={() => {
        if (!isSaving) onClose();
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="day-start-modal-title"
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="bg-[#FAF8F2] w-full max-w-md max-h-[90vh] rounded-[2.5rem] p-5 sm:p-6 shadow-2xl border-4 border-beige-dark flex flex-col overflow-hidden animate-scale-in my-auto"
      >
        {/* Header */}
        <div className="flex justify-between items-center pb-3 border-b-2 border-beige-dark flex-shrink-0 gap-2">
          <div className="min-w-0">
            <h3 id="day-start-modal-title" className="text-lg sm:text-xl font-black text-cocoa truncate">
              設定當日出發點
            </h3>
            <p className="text-xs font-bold text-[#6A5648] mt-0.5 truncate">
              {dayLabel}（僅顯示於地圖，不會新增行程卡）
            </p>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            aria-label="關閉設定視窗"
            className="p-2 bg-white rounded-full text-gray-400 hover:text-cocoa border border-beige-dark shadow-sm transition-colors cursor-pointer shrink-0 disabled:opacity-50"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="overflow-y-auto py-4 space-y-4 flex-1 min-h-0 pr-1">
          {/* Mode selector */}
          <div className="space-y-2">
            {modeCards.map((card) => {
              const selected = draft.mode === card.key;
              return (
                <button
                  key={card.key}
                  type="button"
                  disabled={isReadOnly || isSaving}
                  onClick={() => {
                    setSaveError(null);
                    onChangeDraft((prev) => ({ ...prev, mode: card.key }));
                  }}
                  className={`w-full text-left rounded-2xl border-2 px-3 py-2.5 flex items-start gap-2.5 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                    selected
                      ? 'bg-[#E4EDE5] border-[#47634F] shadow-2xs'
                      : 'bg-white border-[#E0E5D5] hover:border-[#9DB8A3]'
                  }`}
                >
                  <span
                    className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                      selected
                        ? 'bg-[#47634F] text-white'
                        : 'bg-[#FAF5EA] text-[#6A5648] border border-[#E0E5D5]'
                    }`}
                  >
                    {card.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-black text-cocoa leading-tight">{card.title}</p>
                    <p className="text-[11px] font-bold text-[#6A5648] mt-0.5 break-words">
                      {card.desc}
                    </p>
                  </div>
                  <span
                    className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-1 ${
                      selected
                        ? 'border-[#47634F] bg-[#47634F] text-white'
                        : 'border-[#C8D0BE] bg-white'
                    }`}
                  >
                    {selected && <Check size={11} strokeWidth={3} />}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Stay picker */}
          {draft.mode === 'stay' && (
            <div className="rounded-2xl border-2 border-[#E0E5D5] bg-white p-3 space-y-2">
              <p className="text-xs font-black text-cocoa flex items-center gap-1.5">
                <Bed size={14} className="text-[#47634F]" />
                <span>選擇已定位的住宿卡</span>
              </p>
              {stayOptions.length === 0 ? (
                <p className="text-xs font-bold text-[#6A5648] bg-[#FAF5EA] rounded-xl px-3 py-2.5 leading-relaxed">
                  目前整趟行程還沒有已填寫座標的住宿卡，請先到住宿卡補上座標，或改用「自訂地點」。
                </p>
              ) : (
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                  {stayOptions.map((opt) => {
                    const id = String(opt.item.id);
                    const isSelected = String(draft.stayItemId) === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        disabled={isReadOnly || isSaving}
                        onClick={() =>
                          onChangeDraft((prev) => ({ ...prev, stayItemId: id }))
                        }
                        className={`w-full text-left rounded-xl border-2 px-3 py-2 transition-colors cursor-pointer disabled:opacity-60 ${
                          isSelected
                            ? 'bg-[#FFFDF6] border-[#47634F]'
                            : 'bg-[#FAF8F2] border-[#E0E5D5] hover:border-[#9DB8A3]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-black text-cocoa break-words">
                            {opt.item.title || '未命名住宿'}
                          </span>
                          {opt.isSuggested && (
                            <span className="text-[10px] font-black px-1.5 py-0.5 rounded-full bg-[#E4EDE5] text-[#47634F] border border-[#9DB8A3] shrink-0">
                              這晚建議
                            </span>
                          )}
                        </div>
                        {(opt.checkInDate || opt.checkOutDate) && (
                          <p className="text-[10px] font-bold text-[#6A5648] mt-0.5 tabular-nums">
                            {opt.checkInDate || '?'} → {opt.checkOutDate || '?'}
                          </p>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Custom location inputs */}
          {draft.mode === 'custom' && (
            <div className="rounded-2xl border-2 border-[#E0E5D5] bg-white p-3 space-y-2.5">
              <div>
                <label
                  htmlFor="day-start-custom-name"
                  className="block text-[11px] font-black text-[#6A5648] mb-1"
                >
                  出發點名稱（選填）
                </label>
                <input
                  id="day-start-custom-name"
                  type="text"
                  disabled={isReadOnly || isSaving}
                  value={draft.customName}
                  onChange={(e) =>
                    onChangeDraft((prev) => ({ ...prev, customName: e.target.value }))
                  }
                  placeholder="例如：新宿飯店、台北車站（留白顯示「自訂起點」）"
                  className="w-full rounded-xl border-2 border-[#E0E5D5] bg-[#FAF8F2] px-3 py-2 text-xs font-bold text-cocoa focus:outline-none focus:border-[#47634F] disabled:opacity-60"
                />
              </div>

              <div>
                <label
                  htmlFor="day-start-gps-paste"
                  className="block text-[11px] font-black text-[#6A5648] mb-1"
                >
                  貼上座標或 Google Maps 連結
                </label>
                <input
                  id="day-start-gps-paste"
                  type="text"
                  disabled={isReadOnly || isSaving}
                  value={draft.gpsPasteText}
                  onChange={(e) => handleParsePaste(e.target.value)}
                  placeholder="例如：35.6895, 139.6917 或 Google Maps 網址"
                  className="w-full rounded-xl border-2 border-[#E0E5D5] bg-[#FAF8F2] px-3 py-2 text-xs font-bold text-cocoa focus:outline-none focus:border-[#47634F] disabled:opacity-60"
                />
              </div>

              {parseError && (
                <p className="text-[11px] font-bold text-[#8A2A2A] bg-[#FBF2F2] border border-[#E5B8B8] rounded-xl px-2.5 py-1.5 leading-snug">
                  {parseError}
                </p>
              )}

              {swappedSuggestion && (
                <div className="rounded-xl bg-[#FFF3D6] border border-[#EAD098] px-2.5 py-2 space-y-1.5">
                  <p className="text-[11px] font-bold text-[#7A4E00]">
                    {SWAPPED_COORDS_PROMPT}
                  </p>
                  <button
                    type="button"
                    disabled={isReadOnly || isSaving}
                    onClick={handleApplySwapped}
                    className="px-2.5 py-1 rounded-lg bg-white border border-[#D8B979] text-[11px] font-black text-[#7A4E00] hover:bg-[#FAF5EA] cursor-pointer"
                  >
                    對調為 {swappedSuggestion.lat}, {swappedSuggestion.lng}
                  </button>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
                {validCustomPreview ? (
                  <span className="text-[11px] font-bold text-[#47634F] inline-flex items-center gap-1 tabular-nums">
                    <MapPin size={12} />
                    <span>
                      {validCustomPreview.latStr}, {validCustomPreview.lngStr}
                    </span>
                  </span>
                ) : (
                  <span className="text-[11px] font-bold text-[#6A5648]">尚未設定座標</span>
                )}

                {!isReadOnly && (
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={onRequestPickOnMap}
                    className="min-h-[34px] px-3 py-1.5 rounded-xl bg-[#FFFDF6] border-2 border-[#D97757] text-[#B85738] text-xs font-black hover:bg-[#FDF1EC] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Crosshair size={13} strokeWidth={2.5} />
                    <span>在地圖上點選</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Apply to other days */}
          {!isReadOnly && otherDates.length > 0 && (
            <div className="rounded-2xl border-2 border-[#E0E5D5] bg-white p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-black text-cocoa">套用到其他天（選填）</p>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleToggleAllOtherDates}
                  className="text-[11px] font-black text-[#47634F] hover:underline cursor-pointer"
                >
                  {otherDates.every((d) => draft.applyToDates.includes(d.date))
                    ? '取消全選'
                    : '全選其他天'}
                </button>
              </div>
              <p className="text-[10px] font-bold text-[#6A5648]">
                僅複製出發點設定，不會複製各天已手繪的路線。
              </p>
              <div className="flex flex-wrap gap-1.5">
                {otherDates.map((d) => {
                  const checked = draft.applyToDates.includes(d.date);
                  return (
                    <button
                      key={d.date}
                      type="button"
                      disabled={isSaving}
                      onClick={() => toggleApplyDate(d.date)}
                      className={`px-2.5 py-1 rounded-xl border text-[11px] font-black transition-colors cursor-pointer tabular-nums ${
                        checked
                          ? 'bg-[#47634F] text-white border-[#47634F]'
                          : 'bg-[#FAF8F2] text-[#6A5648] border-[#E0E5D5] hover:border-[#9DB8A3]'
                      }`}
                    >
                      Day {d.dayNum} ({d.monthDay})
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {saveError && (
            <p
              role="alert"
              className="text-xs font-bold text-[#8A2A2A] bg-[#FBF2F2] border border-[#E5B8B8] rounded-xl px-3 py-2"
            >
              {saveError}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="flex gap-3 pt-3 border-t-2 border-beige-dark mt-auto flex-shrink-0">
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            className="flex-1 min-h-[44px] py-3 rounded-2xl font-bold text-gray-500 bg-white border-2 border-beige-dark hover:bg-gray-50 transition-colors cursor-pointer disabled:opacity-50"
          >
            {isReadOnly ? '關閉' : '取消'}
          </button>
          {!isReadOnly && (
            <button
              type="submit"
              disabled={isSaving}
              className="flex-1 min-h-[44px] py-3 rounded-2xl font-black text-white bg-[#47634F] hover:bg-[#3A5241] shadow-hard-sm border-2 border-[#3A5241] active:translate-y-1 active:shadow-none transition-all cursor-pointer disabled:opacity-50"
            >
              {isSaving ? '儲存中...' : '儲存出發點'}
            </button>
          )}
        </div>
      </form>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
};
