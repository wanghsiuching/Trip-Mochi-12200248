import React, { useState } from 'react';
import { 
    MapPin, Utensils, Train, Bed, Camera, Plane, X, Navigation, 
    Clock, Luggage, Briefcase, Coffee, Ticket, AlignLeft, Users, Edit3, Car, Trash2, Fuel, CloudRain, Tag
} from 'lucide-react';
import { ScheduleItem, Currency, Member } from '../../types';
import { TransitLegChainView } from '../TransitComponents';
import { Avatar } from '../../src/avatar/Avatar';
import { Lightbox } from '../Lightbox';
import { TransportCard } from '../transport/TransportCard';
import { scheduleItemToTransport } from '../transport/adapters';
import { getEffectiveImages, ImageSources } from '../../utils/sharedImages';
import { getExchangeRate, isTwdCurrency, formatMissingRateWarning } from '../../utils/currency';
import {
    resolveStayDetails,
    resolveTransitDetails,
    formatTicketAmount,
    formatRateDisplay,
    formatFeePercentDisplay,
    computePerPersonCardBreakdown
} from '../../src/utils/splitCost';
import { DELETED_MEMBER_LABEL, resolveParticipantIds } from '../../src/utils/participants';
import { TRIP_READONLY_NOTICE } from '../../src/utils/tripLimits';
import { getBackupLabel, isBackupItem } from '../../src/utils/backupItems';

export const ScheduleDetailModal = ({
    isOpen, onClose, item, onEdit, onDelete, currencies, members, isReadOnly = false, imageSources
}: {
    isOpen: boolean, 
    onClose: () => void, 
    item: ScheduleItem | null, 
    onEdit: () => void, 
    onDelete?: (item: ScheduleItem) => void,
    currencies: Currency[], 
    members: Member[],
    isReadOnly?: boolean,
    imageSources?: ImageSources
}) => {
    const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

    if (!isOpen || !item) return null;

    const effectiveImages = getEffectiveImages(item, imageSources).images;
    const itemIsBackup = isBackupItem(item);
    const backupLabel = itemIsBackup ? getBackupLabel(item) : '';
    const isBackupLongLabel = itemIsBackup && Array.from(backupLabel).length > 6;
    const BackupIcon = item.backup?.reason === 'rain' ? CloudRain : item.backup?.reason === 'tight' ? Clock : Tag;

    let Icon = MapPin;
    let colorClass = 'bg-gray-100 text-gray-500';
    if (item.type === 'food') { Icon = Utensils; colorClass = 'bg-orange-100 text-orange-500'; }
    if (item.type === 'transport') { Icon = Train; colorClass = 'bg-blue-100 text-blue-500'; }
    if (item.type === 'stay') { Icon = Bed; colorClass = 'bg-purple-100 text-purple-500'; }
    if (item.type === 'spot') { Icon = Camera; colorClass = 'bg-green-100 text-green-600'; }
    if (item.type === 'flight') { Icon = Plane; colorClass = 'bg-cyan-100 text-cyan-600'; }

    const openMap = (location: string) => window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`, '_blank', 'noopener,noreferrer');

    return (
        <div 
          className="fixed inset-0 bg-[#FAF8F2] z-[100] flex flex-col animate-fade-in" 
          onClick={onClose}
        >
            <div className="bg-[#FAF8F2] w-full h-full pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] relative overflow-hidden flex flex-col" onClick={e => e.stopPropagation()}>
                {/* Header */}
                <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 flex justify-between items-start pb-3 border-b-2 border-beige-dark flex-shrink-0 gap-2">
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                        <div className={`p-3 rounded-2xl ${colorClass} border-2 border-white shadow-sm flex-shrink-0`}>
                            <Icon size={24} strokeWidth={2.5} />
                        </div>
                        <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-2">
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                                        <span className="font-sans tabular-nums text-xs font-black text-white bg-sage px-2 py-0.5 rounded-lg shadow-sm">{item.time}</span>
                                        <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">{item.type}</span>
                                    </div>
                                    <h3 className="text-lg sm:text-xl font-black text-cocoa leading-snug break-words">{item.title}</h3>
                                </div>
                                {itemIsBackup && (
                                    <div
                                        aria-label={`備案：${backupLabel}`}
                                        className="tm-backup-stamp tm-backup-stamp--compact flex-shrink-0 max-w-[40%]"
                                    >
                                        <span className="tm-backup-stamp-kicker">PLAN B</span>
                                        <span className={`tm-backup-stamp-label ${isBackupLongLabel ? 'tm-backup-stamp-label--long' : ''}`}>
                                            <BackupIcon size={12} strokeWidth={2.5} />
                                            <span className="tm-backup-stamp-text">{backupLabel}</span>
                                        </span>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                        {onDelete && (
                            <button 
                                type="button" 
                                disabled={isReadOnly}
                                onClick={() => !isReadOnly && onDelete(item)} 
                                className="p-2 bg-red-50 hover:bg-red-100 text-red-500 rounded-full border border-red-200 shadow-xs transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
                                title={isReadOnly ? TRIP_READONLY_NOTICE : '刪除此項目'}
                            >
                                <Trash2 size={16} />
                            </button>
                        )}
                        <button onClick={onClose} className="p-2 bg-white rounded-full text-gray-400 hover:text-red-400 border border-beige-dark shadow-sm transition-colors"><X size={18}/></button>
                    </div>
                </div>

                <div className="overflow-y-auto custom-scroll flex-1 min-h-0">
                <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 py-4 space-y-4">
                    {/* Location */}
                    <div className="bg-white p-3 rounded-2xl border-2 border-beige-dark shadow-sm flex items-center justify-between">
                        <div className="flex items-center gap-2 text-sm font-bold text-gray-500 flex-1 min-w-0">
                            <MapPin size={16} className="text-sage flex-shrink-0" />
                            <span className="break-words flex-1 leading-snug">{item.location}</span>
                        </div>
                        <button onClick={() => openMap(item.location)} className="p-1.5 bg-gray-50 rounded-lg text-cocoa hover:text-white hover:bg-sage shadow-sm border border-gray-200 transition-colors flex-shrink-0 ml-2">
                            <Navigation size={14} strokeWidth={2.5} />
                        </button>
                    </div>

                    {/* Photos */}
                    {effectiveImages.length > 0 && (
                        <div className="space-y-2">
                            <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-wider flex items-center justify-between">
                                <span className="flex items-center gap-1"><Camera size={10} /> 景點相片 ({effectiveImages.length})</span>
                                <span className="text-[9px] text-gray-400 font-bold">點擊可放大查看</span>
                            </h4>
                            <div className="grid grid-cols-2 gap-2">
                                {effectiveImages.map((img, idx) => (
                                    <div 
                                        key={idx} 
                                        onClick={() => setLightboxIndex(idx)}
                                        className="relative aspect-video rounded-xl overflow-hidden border-2 border-beige-dark shadow-sm group cursor-pointer"
                                    >
                                        <img 
                                            src={img} 
                                            alt={`${item.title} 相片 ${idx + 1}`} 
                                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105" 
                                            style={{ objectPosition: idx === 0 ? `center ${item.photoOffsetY ?? 50}%` : 'center center' }}
                                            referrerPolicy="no-referrer" 
                                        />
                                        {idx === 0 && (
                                            <span className="absolute bottom-1 left-1 bg-black/60 backdrop-blur-xs text-white text-[9px] font-bold px-1.5 py-0.5 rounded">
                                                卡片主圖
                                            </span>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Flight Details - Unified Transport System */}
                    {item.type === 'flight' && item.flightDetails && (() => {
                        const transportModel = scheduleItemToTransport(item);
                        const baseFlightCost = Number(item.flightDetails.cost) || 0;
                        const flightCurrency = item.flightDetails.currency || 'TWD';
                        const isFlightTwd = isTwdCurrency(flightCurrency);
                        const flightRate = getExchangeRate(flightCurrency, currencies);
                        const flightFeeEnabled = Boolean(item.flightDetails.hasServiceFee);
                        const flightFeePct = Number(item.flightDetails.serviceFeePercentage) || 0;
                        const resolvedFlightParticipants =
                            item.flightDetails.participants && item.flightDetails.participants.length > 0
                                ? resolveParticipantIds(item.flightDetails.participants, members)
                                : null;
                        const flightPeopleCount = resolvedFlightParticipants
                            ? (resolvedFlightParticipants.totalCount > 0 ? resolvedFlightParticipants.totalCount : 1)
                            : (members.length > 0 ? members.length : 1);
                        const flightBreakdown = computePerPersonCardBreakdown({
                            perPersonAmount: baseFlightCost,
                            feeEnabled: flightFeeEnabled,
                            feePercentage: flightFeePct,
                            peopleCount: flightPeopleCount,
                            exchangeRate: flightRate,
                            isTwd: isFlightTwd,
                        });
                        return transportModel ? (
                            <div className="space-y-2.5">
                                <TransportCard item={transportModel} defaultExpanded={true} />
                                {baseFlightCost > 0 && (
                                    <div className="bg-cyan-50/50 p-3.5 rounded-2xl border border-cyan-100 space-y-1.5 text-xs">
                                        <div className="flex justify-between items-center font-bold text-gray-500">
                                            <span className="flex items-center gap-1.5 flex-wrap">
                                                <Plane size={14} className="text-cyan-600" />
                                                <span className="text-cocoa">機票費用（每人）</span>
                                                {itemIsBackup && (
                                                    <span className="tm-backup-cost-tag">
                                                        備案（未計入總額）
                                                    </span>
                                                )}
                                                {flightFeeEnabled && flightFeePct !== 0 && (
                                                    <span className="text-[10px] font-bold text-sage bg-sage/10 px-1.5 py-0.5 rounded">
                                                        {flightFeePct >= 0
                                                            ? `含手續費 ${formatFeePercentDisplay(flightFeePct)}%`
                                                            : `含折扣 ${formatFeePercentDisplay(flightFeePct)}%`}
                                                    </span>
                                                )}
                                            </span>
                                            <span className="text-sm sm:text-base font-black text-sage font-sans tabular-nums tracking-tight">
                                                {flightCurrency} {formatTicketAmount(flightBreakdown.perPersonTotal)}
                                            </span>
                                        </div>
                                        {!isFlightTwd && flightBreakdown.exchangeRate !== null && (
                                            <div className="flex justify-between items-center text-[11px] font-bold text-gray-500 font-sans tabular-nums">
                                                <span>設定匯率 1 {flightCurrency} = NT$ {formatRateDisplay(flightBreakdown.exchangeRate)}</span>
                                                <span className="text-sage font-black">
                                                    每人約 NT$ {(flightBreakdown.perPersonTWD ?? 0).toLocaleString('en-US')}
                                                </span>
                                            </div>
                                        )}
                                        {flightBreakdown.missingRate && (
                                            <div className="text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-lg">
                                                {formatMissingRateWarning(flightCurrency)}
                                            </div>
                                        )}
                                        {flightPeopleCount > 1 && (
                                            <div className="flex justify-between items-center pt-1 border-t border-cyan-100 text-[11px] font-bold text-cyan-800 font-sans tabular-nums">
                                                <span>{flightPeopleCount} 人合計</span>
                                                <span>
                                                    {flightCurrency} {formatTicketAmount(flightBreakdown.grandTotal)}
                                                    {!isFlightTwd && flightBreakdown.grandTotalTWD !== null && (
                                                        <span className="text-gray-500 ml-1.5">
                                                            (約 NT$ {flightBreakdown.grandTotalTWD.toLocaleString('en-US')})
                                                        </span>
                                                    )}
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        ) : null;
                    })()}

                    {/* Stay Details */}
                    {item.type === 'stay' && item.stayDetails && (() => {
                        const stayResolved = resolveStayDetails(item.stayDetails, members);
                        const stayCurrency = stayResolved.currency || 'TWD';
                        const isStayTwd = isTwdCurrency(stayCurrency);
                        const stayRate = getExchangeRate(stayCurrency, currencies);
                        const stayFeePct = stayResolved.feeRate * 100;
                        const staySumTWD = !isStayTwd && stayRate !== null && stayResolved.split ? Math.round(stayResolved.split.sum * stayRate) : null;
                        const stayPerPersonTWD = !isStayTwd && stayRate !== null && stayResolved.perPerson !== null ? Math.round(stayResolved.perPerson * stayRate) : null;
                        const legacyCostNum = Number(item.stayDetails.cost) || 0;
                        const legacyPerPersonTWD = !isStayTwd && stayRate !== null && stayResolved.perPerson !== null ? Math.round(stayResolved.perPerson * stayRate) : null;
                        return (
                            <div className="bg-purple-50/50 p-4 rounded-2xl border border-purple-100 space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-bold text-gray-500">
                                    <div className="flex flex-wrap gap-4">
                                        <div className="flex items-center gap-1"><Clock size={13} className="text-purple-400"/> 入住時間: <span className="font-sans tabular-nums font-black text-cocoa">{item.checkIn}</span></div>
                                        <div className="flex items-center gap-1"><Clock size={13} className="text-purple-400"/> 退房時間: <span className="font-sans tabular-nums font-black text-cocoa">{item.checkOut}</span></div>
                                    </div>
                                    {stayResolved.nights > 0 && (
                                        <span className="text-xs font-black text-purple-600 bg-white px-2.5 py-0.5 rounded-full border border-purple-200 font-sans tabular-nums">共 {stayResolved.nights} 晚</span>
                                    )}
                                </div>
                                <div className="flex gap-2">
                                    {item.meals?.breakfast && <span className="text-[10px] bg-white px-2 py-1 rounded-lg border border-purple-200 text-purple-500 font-bold flex items-center gap-1"><Coffee size={10}/> 早餐</span>}
                                    {item.meals?.dinner && <span className="text-[10px] bg-white px-2 py-1 rounded-lg border border-purple-200 text-purple-500 font-bold flex items-center gap-1"><Utensils size={10}/> 晚餐</span>}
                                </div>
                                {!stayResolved.isLegacy && stayResolved.totalAmount !== undefined ? (
                                    <div className="pt-2 border-t border-purple-200 space-y-1.5">
                                        <div className="flex justify-between items-center text-xs font-bold text-gray-500">
                                            <span>住宿總價（整筆訂單）</span>
                                            <span className="font-sans tabular-nums font-black text-cocoa">{stayCurrency} {stayResolved.totalAmount.toLocaleString()}</span>
                                        </div>
                                        {stayResolved.feeEnabled && stayResolved.split && (
                                            <div className="flex justify-between items-center text-xs font-bold text-gray-500">
                                                <span>
                                                    {stayFeePct >= 0
                                                        ? `＋ 手續費 ${formatFeePercentDisplay(stayFeePct)}%`
                                                        : `折扣／手續費 ${formatFeePercentDisplay(stayFeePct)}%`}
                                                </span>
                                                <span className="font-sans tabular-nums font-black text-cocoa">{stayCurrency} {stayResolved.split.fee.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                            </div>
                                        )}
                                        {!isStayTwd && stayRate !== null && (
                                            <div className="flex justify-between items-center text-xs font-bold text-purple-700 font-sans tabular-nums">
                                                <span>設定匯率</span>
                                                <span className="font-black">1 {stayCurrency} = NT$ {formatRateDisplay(stayRate)}</span>
                                            </div>
                                        )}
                                        {!isStayTwd && stayRate === null && stayResolved.totalAmount > 0 && (
                                            <div className="text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-lg">
                                                {formatMissingRateWarning(stayCurrency)}
                                            </div>
                                        )}
                                        <div className="flex justify-between items-baseline pt-1 border-t border-purple-100 gap-2">
                                            <span className="text-xs font-bold text-gray-500 flex items-center gap-1.5 flex-wrap">
                                                <span>每人應付</span>
                                                {itemIsBackup && (
                                                    <span className="tm-backup-cost-tag">
                                                        備案（未計入總額）
                                                    </span>
                                                )}
                                            </span>
                                            <div className="text-right font-sans tabular-nums">
                                                <span className="text-sm sm:text-base font-black text-sage tracking-tight block">
                                                    {stayResolved.perPerson !== null ? `${stayCurrency} ${stayResolved.perPerson.toLocaleString()}` : '—'}
                                                </span>
                                                {stayPerPersonTWD !== null && (
                                                    <span className="text-[11px] font-bold text-gray-500 block">
                                                        每人約 NT$ {stayPerPersonTWD.toLocaleString('en-US')}
                                                        {staySumTWD !== null ? `（合計約 NT$ ${staySumTWD.toLocaleString('en-US')}）` : ''}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                ) : legacyCostNum > 0 ? (
                                    <div className="pt-2 border-t border-purple-200 space-y-1">
                                        <div className="flex justify-between items-center gap-2">
                                            <span className="text-xs font-bold text-gray-400 flex items-center gap-1.5 flex-wrap">
                                                <span>每人費用</span>
                                                {itemIsBackup && (
                                                    <span className="tm-backup-cost-tag">
                                                        備案（未計入總額）
                                                    </span>
                                                )}
                                            </span>
                                            <div className="text-right font-sans tabular-nums">
                                                <span className="text-sm sm:text-base font-black text-sage tracking-tight block">{stayCurrency} {legacyCostNum.toLocaleString()}</span>
                                                {legacyPerPersonTWD !== null && stayRate !== null && (
                                                    <span className="text-[11px] font-bold text-gray-500 block">
                                                        約 NT$ {legacyPerPersonTWD.toLocaleString('en-US')}（匯率 {formatRateDisplay(stayRate)}）
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                        <p className="text-[11px] font-bold text-amber-700">這筆是舊格式，重新填寫總價可啟用自動計算</p>
                                    </div>
                                ) : null}
                            </div>
                        );
                    })()}

                    {/* Transport Details - Unified Transport System */}
                    {item.type === 'transport' && item.transitDetails && (() => {
                        const transportModel = scheduleItemToTransport(item, members, currencies);
                        return (
                            <div className="space-y-3">
                                {itemIsBackup && (
                                    <div className="tm-backup-cost-tag !text-[11px] !px-2.5 !py-1 !rounded-xl">
                                        <BackupIcon size={13} strokeWidth={2.5} />
                                        <span>備案（未計入總額）</span>
                                    </div>
                                )}
                                {transportModel ? (
                                    <TransportCard item={transportModel} defaultExpanded={true} />
                                ) : (
                                    <TransitLegChainView legs={item.transitDetails.legs} fare={item.transitDetails.fare} isDetailed={true} currencies={currencies} />
                                )}
                            </div>
                        );
                    })()}
                    {item.type === 'transport' && !item.transitDetails && item.carRental?.hasRental && (() => {
                        const rentalCurrency = item.carRental.rentalCurrency || 'TWD';
                        const rentalRate = getExchangeRate(rentalCurrency, currencies);
                        const baseRental = Number(item.carRental.rentalCost) || 0;
                        const baseFeePct = Number(item.carRental.serviceFeePercentage) || 0;
                        const baseWithFee = baseRental + (item.carRental.hasServiceFee ? (baseRental * baseFeePct / 100) : 0);
                        let extrasTotal = 0;
                        let missingConversionCurrency: string | null = null;
                        item.carRental.expenses?.forEach(exp => {
                            const amt = Number(exp.amount) || 0;
                            const feePct = Number(exp.serviceFeePercentage) || 0;
                            const expWithFee = amt + (exp.hasServiceFee ? (amt * feePct / 100) : 0);
                            const expCurrency = exp.currency || rentalCurrency;
                            if (expCurrency === rentalCurrency) {
                                extrasTotal += expWithFee;
                            } else {
                                const expRate = getExchangeRate(expCurrency, currencies);
                                if (expRate !== null && rentalRate !== null) {
                                    extrasTotal += (expWithFee * expRate) / rentalRate;
                                } else if (expWithFee > 0) {
                                    missingConversionCurrency = expRate === null ? expCurrency : rentalCurrency;
                                }
                            }
                        });
                        const perPersonTotal = baseWithFee + extrasTotal;
                        const resolvedRentalParticipants = (item.carRental.participants && item.carRental.participants.length > 0)
                            ? resolveParticipantIds(item.carRental.participants, members)
                            : null;
                        const participantCount = resolvedRentalParticipants
                            ? (resolvedRentalParticipants.totalCount > 0 ? resolvedRentalParticipants.totalCount : 1)
                            : (members.length > 0 ? members.length : 1);
                        const grandTotal = perPersonTotal * participantCount;
                        const hasAnyFee = Boolean(item.carRental.hasServiceFee && baseFeePct !== 0) || Boolean(item.carRental.expenses?.some(e => e.hasServiceFee && Number(e.serviceFeePercentage) !== 0));
                        const missingWarningCode = missingConversionCurrency || (rentalRate === null && (perPersonTotal > 0 || grandTotal > 0) ? rentalCurrency : null);
                        return (
                            <div className="bg-blue-50/50 p-4 rounded-2xl border border-blue-100 space-y-3">
                                <div className="flex justify-between items-center border-b border-blue-200 pb-2">
                                    <div className="flex items-center gap-2"><Car size={14} className="text-blue-500"/><span className="text-sm font-black text-cocoa">{item.carRental.company}</span></div>
                                    <span className="text-xs font-bold text-gray-400">{item.carRental.carModel}</span>
                                </div>
                                <div className="space-y-1.5 text-sm font-bold text-gray-500">
                                    <div>取車時間: <span className="font-sans tabular-nums font-black text-cocoa">{item.carRental.pickupDate} {item.carRental.pickupTime}</span></div>
                                    <div>還車時間: <span className="font-sans tabular-nums font-black text-cocoa">{item.carRental.returnDate} {item.carRental.returnTime}</span></div>
                                </div>
                                {Number(item.carRental.estimatedFuelCost) > 0 && (() => {
                                    const fuelCurr = item.carRental.fuelCurrency || rentalCurrency;
                                    const fuelRate = getExchangeRate(fuelCurr, currencies);
                                    const fuelNum = Number(item.carRental.estimatedFuelCost);
                                    return (
                                        <div className="bg-orange-50/80 px-3 py-2 rounded-xl border border-orange-100 flex items-center justify-between text-xs sm:text-sm gap-2">
                                            <span className="flex items-center gap-1.5 font-bold text-orange-700"><Fuel size={14} className="text-orange-500"/> 每人預估油資</span>
                                            <span className="font-sans tabular-nums font-black text-orange-700 tracking-tight text-right">
                                                {fuelCurr} {formatTicketAmount(fuelNum)}
                                                {!isTwdCurrency(fuelCurr) && fuelRate !== null && (
                                                    <span className="text-[11px] font-bold text-orange-600/85 ml-1.5">
                                                        (約 NT$ {Math.round(fuelNum * fuelRate).toLocaleString('en-US')})
                                                    </span>
                                                )}
                                            </span>
                                        </div>
                                    );
                                })()}
                                <div className="bg-white p-3 rounded-xl border border-blue-100 text-xs space-y-1.5">
                                    <div className="flex justify-between font-bold text-gray-500">
                                        <span className="flex items-center gap-1 flex-wrap">
                                            <span>基本租金 (每人)</span>
                                            {item.carRental.hasServiceFee && baseFeePct !== 0 && (
                                                <span className="text-[10px] font-bold text-sage bg-sage/10 px-1.5 py-0.5 rounded">
                                                    {baseFeePct >= 0
                                                        ? `含手續費 ${formatFeePercentDisplay(baseFeePct)}%`
                                                        : `含折扣 ${formatFeePercentDisplay(baseFeePct)}%`}
                                                </span>
                                            )}
                                        </span>
                                        <span className="font-sans tabular-nums font-black text-cocoa tracking-tight">{rentalCurrency} {formatTicketAmount(baseWithFee)}</span>
                                    </div>
                                    {item.carRental.expenses?.map((exp, idx) => {
                                        const expAmt = Number(exp.amount) || 0;
                                        const expFeePct = Number(exp.serviceFeePercentage) || 0;
                                        const expTotal = expAmt + (exp.hasServiceFee ? (expAmt * expFeePct / 100) : 0);
                                        return (
                                            <div key={idx} className="flex justify-between font-bold text-gray-500 gap-2">
                                                <span className="flex items-center gap-1 flex-wrap">
                                                    <span>• {exp.name} (每人)</span>
                                                    {exp.hasServiceFee && expFeePct !== 0 && (
                                                        <span className="text-[10px] font-bold text-sage bg-sage/10 px-1.5 py-0.5 rounded">
                                                            {expFeePct >= 0
                                                                ? `含手續費 ${formatFeePercentDisplay(expFeePct)}%`
                                                                : `含折扣 ${formatFeePercentDisplay(expFeePct)}%`}
                                                        </span>
                                                    )}
                                                </span>
                                                <span className="font-sans tabular-nums font-black text-cocoa tracking-tight whitespace-nowrap">{exp.currency || rentalCurrency} {formatTicketAmount(expTotal)}</span>
                                            </div>
                                        );
                                    })}
                                    {!isTwdCurrency(rentalCurrency) && rentalRate !== null && (perPersonTotal > 0 || grandTotal > 0) && (
                                        <div className="flex justify-between items-center text-[11px] font-bold text-blue-700 font-sans tabular-nums">
                                            <span>設定匯率</span>
                                            <span>1 {rentalCurrency} = NT$ {formatRateDisplay(rentalRate)}</span>
                                        </div>
                                    )}
                                    {missingWarningCode && (
                                        <div className="text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-lg">
                                            {formatMissingRateWarning(missingWarningCode)}
                                        </div>
                                    )}
                                    {grandTotal > 0 && (
                                        <div className="flex justify-between items-center pt-1.5 border-t border-blue-100 text-sm font-black text-blue-600 gap-2">
                                            <div className="flex flex-col">
                                                <span className="flex items-center gap-1 flex-wrap">
                                                    <span>租車總計金額</span>
                                                    {hasAnyFee && <span className="text-[10px] font-bold text-blue-500/80">(含手續費)</span>}
                                                    {itemIsBackup && (
                                                        <span className="tm-backup-cost-tag">
                                                            備案（未計入總額）
                                                        </span>
                                                    )}
                                                </span>
                                                {participantCount > 1 && (
                                                    <span className="text-[11px] font-bold text-blue-500/85 font-sans tabular-nums tracking-tight">
                                                        每人 {rentalCurrency} {formatTicketAmount(perPersonTotal)} × {participantCount} 人
                                                    </span>
                                                )}
                                            </div>
                                            <div className="text-right font-sans tabular-nums">
                                                <span className="font-black tracking-tight whitespace-nowrap block">{rentalCurrency} {formatTicketAmount(grandTotal)}</span>
                                                {!isTwdCurrency(rentalCurrency) && rentalRate !== null && (
                                                    <span className="text-[11px] font-bold text-blue-500/85 block">
                                                        約 NT$ {Math.round(grandTotal * rentalRate).toLocaleString('en-US')}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        );
                    })()}

                    {/* Ticket/Cost Info for Spot/Food */}
                    {(item.type === 'spot' || item.type === 'food') && item.spotDetails && (item.spotDetails.hasTicket || (item.type === 'food' && Number(item.spotDetails.ticketCost) > 0)) && (() => {
                        const baseCost = Number(item.spotDetails.ticketCost) || 0;
                        const feePct = Number(item.spotDetails.serviceFeePercentage) || 0;
                        const spotCurrency = item.spotDetails.currency || 'TWD';
                        const isSpotTwd = isTwdCurrency(spotCurrency);
                        const spotRate = getExchangeRate(spotCurrency, currencies);
                        const resolvedSpotParticipants =
                            item.spotDetails.participants && item.spotDetails.participants.length > 0
                                ? resolveParticipantIds(item.spotDetails.participants, members)
                                : null;
                        const spotPeopleCount = resolvedSpotParticipants
                            ? (resolvedSpotParticipants.totalCount > 0 ? resolvedSpotParticipants.totalCount : 1)
                            : (members.length > 0 ? members.length : 1);
                        const breakdown = computePerPersonCardBreakdown({
                            perPersonAmount: baseCost,
                            feeEnabled: Boolean(item.spotDetails.hasServiceFee),
                            feePercentage: feePct,
                            peopleCount: spotPeopleCount,
                            exchangeRate: spotRate,
                            isTwd: isSpotTwd,
                        });
                        return (
                            <div className="bg-white p-3.5 rounded-2xl border border-beige-dark space-y-1.5 shadow-sm">
                                <div className="flex justify-between items-center gap-2">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <Ticket size={16} className="text-sage"/>
                                        <span className="text-xs font-bold text-cocoa">{item.type === 'food' ? '預計餐費（每人）' : '門票費用（每人）'}</span>
                                        {itemIsBackup && (
                                            <span className="tm-backup-cost-tag">
                                                備案（未計入總額）
                                            </span>
                                        )}
                                        {item.spotDetails.hasServiceFee && feePct !== 0 && (
                                            <span className="text-[10px] font-bold text-sage bg-sage/10 px-1.5 py-0.5 rounded">
                                                {feePct >= 0
                                                    ? `含手續費 ${formatFeePercentDisplay(feePct)}%`
                                                    : `含折扣／手續費 ${formatFeePercentDisplay(feePct)}%`}
                                            </span>
                                        )}
                                    </div>
                                    <span className="text-sm font-black text-sage font-sans tabular-nums tracking-tight whitespace-nowrap">
                                        {spotCurrency} {formatTicketAmount(breakdown.perPersonTotal)}
                                    </span>
                                </div>
                                {(!isSpotTwd || spotPeopleCount > 1) && baseCost > 0 && (
                                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-beige-dark/60 text-[11px] font-bold text-gray-500 font-sans tabular-nums">
                                        <span>
                                            {!isSpotTwd && breakdown.exchangeRate !== null
                                                ? `匯率 1 ${spotCurrency} = NT$ ${formatRateDisplay(breakdown.exchangeRate)} · 每人約 NT$ ${(breakdown.perPersonTWD ?? 0).toLocaleString('en-US')}`
                                                : spotPeopleCount > 1
                                                ? `${spotPeopleCount} 人分攤`
                                                : ''}
                                        </span>
                                        {spotPeopleCount > 1 && (
                                            <span className="text-cocoa">
                                                {spotPeopleCount} 人合計 {spotCurrency} {formatTicketAmount(breakdown.grandTotal)}
                                                {!isSpotTwd && breakdown.grandTotalTWD !== null && (
                                                    <span className="text-gray-500 ml-1">(約 NT$ {breakdown.grandTotalTWD.toLocaleString('en-US')})</span>
                                                )}
                                            </span>
                                        )}
                                    </div>
                                )}
                                {baseCost > 0 && breakdown.missingRate && (
                                    <div className="text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-lg">
                                        {formatMissingRateWarning(spotCurrency)}
                                    </div>
                                )}
                            </div>
                        );
                    })()}

                    {/* Notes */}
                    {item.notes && (
                        <div className="bg-yellow-50/50 p-3 rounded-2xl border border-yellow-100 min-w-0 overflow-hidden">
                            <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-wider mb-1 flex items-center gap-1"><AlignLeft size={10}/> 備註</h4>
                            <p className="text-[11pt] font-medium text-cocoa whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">{item.notes}</p>
                        </div>
                    )}

                    {/* Participants */}
                    {(() => {
                        let participantIds: string[] = [];
                        let missingEntries: string[] = [];
                        if (item.type === 'flight') {
                            if (item.flightDetails?.participants) {
                                const resolved = resolveParticipantIds(item.flightDetails.participants, members);
                                participantIds = resolved.participantIds;
                                missingEntries = resolved.missingEntries;
                            } else {
                                participantIds = members.map(m => m.id);
                            }
                        } else if (item.type === 'stay') {
                            if (item.stayDetails?.payers || item.stayDetails?.participants) {
                                const resolved = resolveStayDetails(item.stayDetails, members);
                                participantIds = resolved.participantIds;
                                missingEntries = resolved.missingParticipantEntries;
                            } else {
                                participantIds = members.map(m => m.id);
                            }
                        } else if (item.type === 'transport') {
                            if (item.transitDetails) {
                                const resolved = resolveTransitDetails(item.transitDetails, members);
                                participantIds = resolved.participantIds;
                                missingEntries = resolved.missingParticipantEntries;
                            } else if (item.carRental?.participants) {
                                const resolved = resolveParticipantIds(item.carRental.participants, members);
                                participantIds = resolved.participantIds;
                                missingEntries = resolved.missingEntries;
                            } else if (item.carRental?.hasRental) {
                                participantIds = members.map(m => m.id);
                            }
                        } else if (item.type === 'spot' || item.type === 'food') {
                            if (item.spotDetails?.participants) {
                                const resolved = resolveParticipantIds(item.spotDetails.participants, members);
                                participantIds = resolved.participantIds;
                                missingEntries = resolved.missingEntries;
                            } else {
                                participantIds = members.map(m => m.id);
                            }
                        } else {
                            participantIds = members.map(m => m.id);
                        }
                        const idSet = new Set(participantIds);
                        return (
                            <div className="pt-2 border-t border-dashed border-gray-200">
                                <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-wider mb-2 flex items-center gap-1"><Users size={10}/> 參與成員</h4>
                                <div className="flex flex-wrap gap-2">
                                    {members.filter(m => idSet.has(m.id)).map(m => (
                                        <div key={m.id} className="flex items-center gap-1.5 bg-white pl-1.5 pr-2.5 py-1 rounded-lg border border-beige-dark shadow-sm">
                                            <span aria-hidden="true" className="inline-flex flex-none rounded-full overflow-hidden">
                                                <Avatar id={m.avatar} seed={m.name} size={24} />
                                            </span>
                                            <span className="text-[10px] font-bold text-gray-500">{m.name}</span>
                                        </div>
                                    ))}
                                    {missingEntries.map((entry, idx) => (
                                        <div key={`missing-${idx}`} className="flex items-center gap-1.5 bg-gray-100 pl-2 pr-2.5 py-1 rounded-lg border border-gray-200 shadow-sm">
                                            <span className="text-[10px] font-bold text-gray-500">{DELETED_MEMBER_LABEL}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        );
                    })()}
                </div>
                </div>

                {/* Footer Action */}
                <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 pt-3 border-t-2 border-beige-dark border-dashed flex-shrink-0 space-y-2.5">
                    {isReadOnly && (
                        <div className="bg-[#FBF2F2] border border-[#E5B8B8] rounded-xl px-3 py-2 text-xs font-black text-[#8A2A2A] text-center">
                            {TRIP_READONLY_NOTICE}
                        </div>
                    )}
                    <div className="flex gap-2.5 pr-1.5 pb-1.5">
                        {onDelete && (
                            <button 
                                type="button"
                                disabled={isReadOnly}
                                onClick={() => !isReadOnly && onDelete(item)} 
                                className="px-4 py-3 rounded-2xl font-black bg-red-50 text-red-500 hover:bg-red-100 hover:text-red-600 border-2 border-red-200 transition-all active:translate-y-1 shadow-sm flex items-center justify-center gap-1.5 text-sm flex-shrink-0 disabled:opacity-40 disabled:cursor-not-allowed disabled:active:translate-y-0"
                                title={isReadOnly ? TRIP_READONLY_NOTICE : '刪除此行程項目'}
                            >
                                <Trash2 size={16} strokeWidth={2.5} /> 刪除
                            </button>
                        )}
                        <button
                            type="button"
                            disabled={isReadOnly}
                            onClick={() => !isReadOnly && onEdit()}
                            title={isReadOnly ? TRIP_READONLY_NOTICE : undefined}
                            className="flex-1 bg-sage hover:bg-sage-dark text-white py-3 rounded-2xl font-black shadow-hard-sage active:translate-y-1 active:shadow-none transition-all border-2 border-sage-dark flex items-center justify-center gap-2 text-sm disabled:opacity-45 disabled:shadow-none disabled:cursor-not-allowed"
                        >
                            <Edit3 size={16} strokeWidth={2.5}/> 編輯項目
                        </button>
                    </div>
                </div>
            </div>

            {lightboxIndex !== null && effectiveImages.length > 0 && (
                <Lightbox 
                    images={effectiveImages}
                    initialIndex={lightboxIndex}
                    onClose={() => setLightboxIndex(null)}
                />
            )}
        </div>
    );
};
