import React, { useState, useEffect } from 'react';
import { X, Edit3, Shuffle, AlertCircle, Check, Sparkles } from 'lucide-react';
import { DatePickerField } from '../TimePickerComponents';
import { AutoWrapInput } from '../AutoWrapInput';
import { MochiAvatar, type MochiVariant } from '../MochiAvatar';
import { DayIconDisplay } from '../DayIconDisplay';
import {
    DUPLICATE_DATE_MESSAGE,
    INVALID_DATE_MESSAGE,
    isDuplicateTripDate,
    isValidIsoDate
} from '../../src/utils/dateValidation';
import { TRIP_READONLY_NOTICE } from '../../src/utils/tripLimits';
import { randomInt } from '../../utils/secureRandom';
import {
    MOCHI_VARIANTS,
    formatMochiDayIcon,
    parseMochiDayIcon,
    getMochiVariantLabel
} from '../../src/utils/dayIcon';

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
    const [selectedIcon, setSelectedIcon] = useState(initialFruit || formatMochiDayIcon('idle'));
    const [isAvatarPickerOpen, setIsAvatarPickerOpen] = useState(false);

    useEffect(() => {
        setLoc(initialLocation);
        setDate(initialDate);
        setSelectedIcon(initialFruit || formatMochiDayIcon('idle'));
        setIsAvatarPickerOpen(false);
    }, [initialLocation, initialDate, initialFruit, isOpen]);

    useEffect(() => {
        if (!isAvatarPickerOpen) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                e.stopPropagation();
                setIsAvatarPickerOpen(false);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [isAvatarPickerOpen]);

    const normalizedDate = date.trim();
    const isDateValid = isValidIsoDate(normalizedDate);
    const isDuplicateDate = isDateValid && isDuplicateTripDate(normalizedDate, initialDate, existingTripDays);
    const conflictingDay = isDuplicateDate ? existingTripDays.find(d => d.date === normalizedDate) : undefined;
    const conflictingDayIndex = isDuplicateDate ? existingTripDays.findIndex(d => d.date === normalizedDate) : -1;
    const canSubmit = !isReadOnly && isDateValid && !isDuplicateDate && Boolean(loc.trim());

    const activeMochiVariant = parseMochiDayIcon(selectedIcon);

    const handleConfirm = () => {
        if (!canSubmit) return;
        onConfirm(normalizedDate, loc.trim(), selectedIcon || formatMochiDayIcon('idle'));
    };

    const handleSelectMochi = (variant: MochiVariant) => {
        setSelectedIcon(formatMochiDayIcon(variant));
        setIsAvatarPickerOpen(false);
    };

    const handlePickRandomMochi = () => {
        const picked = MOCHI_VARIANTS[randomInt(MOCHI_VARIANTS.length)];
        setSelectedIcon(formatMochiDayIcon(picked.variant));
        setIsAvatarPickerOpen(false);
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
                                        <p className="text-amber-700 leading-relaxed text-[11px] flex flex-wrap items-center gap-1">
                                            <span>行程中已經有 <strong>{normalizedDate}</strong>（第 {conflictingDayIndex + 1} 天</span>
                                            <DayIconDisplay value={conflictingDay?.fruit} size={18} staticMotion />
                                            <span>{conflictingDay?.location}）的卡片。請選擇其他尚未使用的日期，或直接在上方切換至該天查看。</span>
                                        </p>
                                    </div>
                                </div>
                            )}
                        </div>

                        <div className="bg-white p-3 rounded-2xl border-2 border-beige-dark flex items-center gap-3 shadow-sm">
                            <button
                                type="button"
                                disabled={isReadOnly}
                                onClick={() => !isReadOnly && setIsAvatarPickerOpen(true)}
                                aria-label="點選選擇 12 種會動 Mochi 頭像"
                                title={isReadOnly ? TRIP_READONLY_NOTICE : '點選選擇 12 種會動 Mochi 頭像'}
                                className="w-12 h-12 min-w-[48px] min-h-[48px] bg-beige hover:bg-sage-light/70 rounded-xl flex items-center justify-center text-xl shadow-sm border-2 border-beige-dark hover:border-sage flex-shrink-0 cursor-pointer select-none relative group transition-all active:scale-95 disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-[color:var(--tm-sage-d,#47634F)] focus-visible:outline-offset-2"
                            >
                                <DayIconDisplay value={selectedIcon} size={34} fallback="🍎" />
                                <span
                                    aria-hidden="true"
                                    className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-white border border-beige-dark shadow-xs flex items-center justify-center text-[color:var(--tm-sage-d,#47634F)]"
                                >
                                    <Sparkles size={9} strokeWidth={2.5} />
                                </span>
                            </button>
                            <div className="flex-1 min-w-0">
                                <div className="flex items-center justify-between gap-2 mb-1">
                                    <label className="text-[10px] font-bold text-gray-400 block">主要地點</label>
                                    <button
                                        type="button"
                                        disabled={isReadOnly}
                                        onClick={() => !isReadOnly && setIsAvatarPickerOpen(true)}
                                        className="text-[10px] font-black text-[color:var(--tm-sage-d,#47634F)] hover:underline cursor-pointer disabled:opacity-50"
                                    >
                                        {activeMochiVariant ? `Mochi：${getMochiVariantLabel(activeMochiVariant)}` : '更換 Mochi 頭像'}
                                    </button>
                                </div>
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
                        <p className="text-[10px] text-gray-400 font-bold text-center italic">
                            * 點擊左側圖示可開啟小視窗，選擇 12 種會動 Mochi 頭像
                        </p>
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

            {/* 12 Animated Mochi Avatar Selector Popover Window */}
            {isAvatarPickerOpen && (
                <div
                    className="fixed inset-0 bg-cocoa/50 backdrop-blur-xs z-[90] flex items-center justify-center p-4 animate-fade-in"
                    onClick={() => setIsAvatarPickerOpen(false)}
                >
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-label="選擇當日會動 Mochi 頭像"
                        className="w-full max-w-sm bg-[color:var(--tm-paper,#FFFDF6)] rounded-3xl border-4 border-[color:var(--tm-line,#E4DCC8)] shadow-2xl p-4 sm:p-5 space-y-3.5 max-h-[85vh] flex flex-col"
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between gap-2 pb-2.5 border-b-2 border-dashed border-[color:var(--tm-line,#E4DCC8)]">
                            <div>
                                <h4 className="text-base font-black text-[color:var(--tm-brown,#4A3024)]">
                                    選擇當日 Mochi 頭像
                                </h4>
                                <p className="text-[11px] font-bold text-[color:var(--tm-brown-m,#6A5648)]">
                                    12 種會動動作，點選立即套用
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsAvatarPickerOpen(false)}
                                aria-label="關閉頭像選擇視窗"
                                className="w-9 h-9 rounded-full bg-white border border-beige-dark text-gray-400 hover:text-red-400 flex items-center justify-center transition-colors cursor-pointer"
                            >
                                <X size={16} />
                            </button>
                        </div>

                        <div className="grid grid-cols-3 gap-2.5 overflow-y-auto custom-scroll py-1 px-0.5">
                            {MOCHI_VARIANTS.map((item) => {
                                const isSelected = activeMochiVariant === item.variant;
                                return (
                                    <button
                                        key={item.variant}
                                        type="button"
                                        onClick={() => handleSelectMochi(item.variant)}
                                        className={`relative flex flex-col items-center justify-center gap-1 p-2.5 min-h-[86px] rounded-2xl border-2 transition-all cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-[color:var(--tm-sage-d,#47634F)] focus-visible:outline-offset-2 ${
                                            isSelected
                                                ? 'bg-[color:var(--tm-sage-l,#E4EDE5)] border-[color:var(--tm-sage-d,#47634F)] shadow-sm'
                                                : 'bg-white border-[color:var(--tm-line,#E4DCC8)] hover:border-[color:var(--tm-sage,#9DB8A3)] hover:bg-[color:var(--tm-cream,#F7F4EB)]'
                                        }`}
                                    >
                                        {isSelected && (
                                            <span
                                                aria-hidden="true"
                                                className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-[color:var(--tm-sage-d,#47634F)] text-white flex items-center justify-center"
                                            >
                                                <Check size={10} strokeWidth={3} />
                                            </span>
                                        )}
                                        <MochiAvatar
                                            variant={item.variant}
                                            size={44}
                                            interactive={false}
                                            label={item.label}
                                        />
                                        <span className="text-[11px] font-black text-[color:var(--tm-brown,#4A3024)] leading-none mt-0.5 whitespace-nowrap">
                                            {item.label}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2 border-t-2 border-dashed border-[color:var(--tm-line,#E4DCC8)]">
                            <button
                                type="button"
                                onClick={handlePickRandomMochi}
                                className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-[color:var(--tm-sage-l,#E4EDE5)] hover:bg-[color:var(--tm-sage,#9DB8A3)]/40 text-[color:var(--tm-sage-d,#47634F)] font-black text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                            >
                                <Shuffle size={13} strokeWidth={2.5} />
                                <span>隨機選 Mochi</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setSelectedIcon(getRandomFruit());
                                    setIsAvatarPickerOpen(false);
                                }}
                                className="min-h-[40px] px-3 py-2 rounded-xl bg-white hover:bg-gray-50 border border-beige-dark text-[color:var(--tm-brown-m,#6A5648)] font-bold text-xs transition-colors cursor-pointer"
                            >
                                改用隨機水果
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
