import React, { useState, useEffect } from 'react';
import { X, Edit3, Shuffle, AlertCircle } from 'lucide-react';
import { DatePickerField } from '../TimePickerComponents';
import { AutoWrapInput } from '../AutoWrapInput';
import {
    DUPLICATE_DATE_MESSAGE,
    INVALID_DATE_MESSAGE,
    isDuplicateTripDate,
    isValidIsoDate
} from '../../src/utils/dateValidation';
import { TRIP_READONLY_NOTICE } from '../../src/utils/tripLimits';
import { randomInt } from '../../utils/secureRandom';

// Extensive fruit/food icon list
const FRUIT_ICONS = [
    '🍎', '🍐', '🍊', '🍋', '🍌', '🍉', '🍇', '🍓', '🫐', '🍈',
    '🍒', '🍑', '🥭', '🍍', '🥥', '🥝', '🍅', '🥑', '🍆', '🥔',
    '🥕', '🌽', '🌶️', '🫑', '🥒', '🥬', '🥦', '🍄', '🥜', '🌰',
    '🍞', '🥐', '🥖', '🥨', '🥯', '🥞', '🧇', '🧀', '🍔', '🍟',
    '🍕', '🌭', '🥪', '🌮', '🌯', '🥚', '🍳', '🥘', '🍲', '🥗',
    '🍿', '🍱', '🍘', '🍙', '🍚', '🍛', '🍜', '🍝', '🍠', '🍢',
    '🍣', '🍤', '🍥', '🥮', '🍡', '🥟', '🥠', '🍦', '🍧', '🍨',
    '🍩', '🍪', '🎂', '🍰', '🧁', '🥧', '🍫', '🍬', '🍭', '🍮',
    '🍯', '🍼', '🥛', '☕', '🍵', '🍶', '🍺', '🍻', '🥂', '🍷'
];

// Helper to get a random fruit
const getRandomFruit = () => FRUIT_ICONS[randomInt(FRUIT_ICONS.length)];

export const EditDayDetailsModal = ({
    isOpen,
    onClose,
    onConfirm,
    initialDate,
    initialLocation,
    initialFruit,
    existingTripDays = [],
    isReadOnly = false
}: {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: (date: string, loc: string, fruit: string) => void;
    initialDate: string;
    initialLocation: string;
    initialFruit: string;
    existingTripDays?: { date: string; location?: string; fruit?: string }[];
    isReadOnly?: boolean;
}) => {
    const [loc, setLoc] = useState(initialLocation);
    const [date, setDate] = useState(initialDate);

    useEffect(() => {
        setLoc(initialLocation);
        setDate(initialDate);
    }, [initialLocation, initialDate, isOpen]);

    const normalizedDate = date.trim();
    const isDateValid = isValidIsoDate(normalizedDate);
    const isDuplicateDate = isDateValid && isDuplicateTripDate(normalizedDate, initialDate, existingTripDays);
    const conflictingDay = isDuplicateDate ? existingTripDays.find(d => d.date === normalizedDate) : undefined;
    const conflictingDayIndex = isDuplicateDate ? existingTripDays.findIndex(d => d.date === normalizedDate) : -1;
    const canSubmit = !isReadOnly && isDateValid && !isDuplicateDate && Boolean(loc.trim());

    const handleConfirm = () => {
        if (!canSubmit) return;
        const randomFruit = getRandomFruit();
        onConfirm(normalizedDate, loc.trim(), randomFruit);
    };

    if (!isOpen) return null;
    return (
        <div
          className="fixed inset-0 bg-[#FAF8F2] z-[70] flex flex-col animate-fade-in"
          onClick={onClose}
        >
            <div className="bg-[#FAF8F2] w-full h-full pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
                <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 flex justify-between items-center pb-3 border-b-2 border-beige-dark flex-shrink-0">
                    <h3 className="text-xl font-black text-cocoa">編輯行程資訊</h3>
                    <button onClick={onClose} className="p-2 bg-white rounded-full text-gray-400 hover:text-red-400 border border-beige-dark shadow-sm transition-colors">
                        <X size={18} />
                    </button>
                </div>

                <div className="overflow-y-auto custom-scroll flex-1 min-h-0">
                <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 py-4 space-y-4">
                    {isReadOnly && (
                        <div className="bg-[#FBF2F2] border border-[#E5B8B8] rounded-2xl px-3.5 py-2.5 text-xs font-black text-[#8A2A2A]">
                            {TRIP_READONLY_NOTICE}
                        </div>
                    )}

                    <div className="w-14 h-14 bg-sage-light rounded-full flex items-center justify-center mx-auto text-sage border-2 border-white shadow-sm">
                        <Edit3 size={24} />
                    </div>
                    <p className="text-gray-400 font-bold text-center text-xs">修改日期與當日地點</p>

                    <div className="space-y-4">
                        <div>
                            <DatePickerField
                                label="日期"
                                value={date}
                                onChange={(val) => {
                                    if (!isReadOnly) setDate(val);
                                }}
                                themeColor="sage"
                            />
                            {!isDateValid && (
                                <div role="alert" className="mt-2 bg-red-50 border-2 border-red-200 rounded-2xl p-3 text-red-700 text-xs font-bold flex items-start gap-2">
                                    <AlertCircle size={16} className="text-red-500 flex-shrink-0 mt-0.5" />
                                    <span>{INVALID_DATE_MESSAGE}</span>
                                </div>
                            )}
                            {isDuplicateDate && (
                                <div role="alert" className="mt-2 bg-amber-50/95 border-2 border-amber-300 rounded-2xl p-3.5 text-amber-900 shadow-sm animate-fade-in flex items-start gap-2.5">
                                    <AlertCircle size={18} className="text-amber-600 flex-shrink-0 mt-0.5" />
                                    <div className="text-xs space-y-1">
                                        <p className="font-black text-amber-800 flex items-center gap-1">
                                            {DUPLICATE_DATE_MESSAGE}
                                        </p>
                                        <p className="text-amber-700 leading-relaxed text-[11px]">
                                            行程中已經有 <strong>{normalizedDate}</strong>（第 {conflictingDayIndex + 1} 天 {conflictingDay?.fruit} {conflictingDay?.location}）的卡片。
                                            請選擇其他尚未使用的日期，或直接在上方切換至該天查看。
                                        </p>
                                    </div>
                                </div>
                            )}
                        </div>

                        <div className="bg-white p-3 rounded-2xl border-2 border-beige-dark flex items-center gap-3 shadow-sm">
                            <div className="w-10 h-10 bg-beige rounded-xl flex items-center justify-center text-xl shadow-sm border border-beige-dark flex-shrink-0 cursor-default select-none relative group">
                                {initialFruit || '🍎'}
                                <div className="absolute inset-0 bg-black/10 rounded-xl flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                                    <Shuffle size={14} className="text-white"/>
                                </div>
                            </div>
                            <div className="flex-1">
                                <label className="text-[10px] font-bold text-gray-400 block mb-1">主要地點</label>
                                <AutoWrapInput
                                    value={loc}
                                    disabled={isReadOnly}
                                    onChange={(e) => setLoc(e.target.value)}
                                    placeholder="例如: 札幌 Sapporo"
                                    className="w-full bg-transparent font-bold text-cocoa outline-none text-sm disabled:opacity-60"
                                    onKeyDown={e => {
                                        if (e.key === 'Enter' && !e.nativeEvent.isComposing && canSubmit) {
                                            handleConfirm();
                                        }
                                    }}
                                />
                            </div>
                        </div>
                        <p className="text-[10px] text-gray-400 font-bold text-center italic">* 確認修改時將會隨機更換水果圖示</p>
                    </div>
                </div>
                </div>

                <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 pt-3 border-t-2 border-beige-dark mt-auto flex-shrink-0">
                    <div className="flex gap-3 pr-1.5 pb-1.5">
                        <button onClick={onClose} className="flex-1 py-3 rounded-2xl font-bold text-gray-400 bg-white border-2 border-beige-dark hover:bg-gray-50 transition-colors text-sm">取消</button>
                        <button
                            type="button"
                            onClick={handleConfirm}
                            disabled={!canSubmit}
                            className="flex-1 py-3 rounded-2xl font-black text-white bg-sage hover:bg-sage-dark shadow-hard-sage border-2 border-sage-dark active:translate-y-1 active:shadow-none transition-all disabled:opacity-40 disabled:shadow-none disabled:cursor-not-allowed flex items-center justify-center gap-2 text-sm"
                        >
                            {isReadOnly
                                ? '唯讀模式'
                                : !isDateValid
                                ? '日期格式無效'
                                : isDuplicateDate
                                ? '該日期已存在（無法修改）'
                                : <span>確認修改</span>}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};
