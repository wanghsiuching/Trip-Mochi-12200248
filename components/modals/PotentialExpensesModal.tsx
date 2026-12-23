import React from 'react';
import { createPortal } from 'react-dom';
import { X, Coins } from 'lucide-react';
import { ScheduleItem, Currency, Member } from '../../types';
import { Avatar } from '../../src/avatar/Avatar';
import { resolveStayDetails, resolveTransitDetails, formatTicketAmount } from '../../src/utils/splitCost';
import { convertToTWD, formatMissingRateWarning, formatMissingRatesSummary } from '../../utils/currency';
import { DELETED_MEMBER_LABEL, resolveParticipantIds } from '../../src/utils/participants';
import { MochiAvatar } from '../MochiAvatar';
import { getBackupLabel, splitMainAndBackup } from '../../src/utils/backupItems';

export const PotentialExpensesModal = ({ 
    isOpen, onClose, items, currencies, members, onJumpToSchedule 
}: { 
    isOpen: boolean, onClose: () => void, 
    items: ScheduleItem[], currencies: Currency[], members: Member[],
    onJumpToSchedule?: (date: string, itemId: string) => void
}) => {
    if (!isOpen) return null;

    let totalPotentialTWD = 0;
    let missingRateCount = 0;
    const memberTotals: Record<string, number> = {};
    members.forEach(m => memberTotals[m.id] = 0);

    const potentialItems: { 
        id: string;
        date: string;
        title: string; 
        cost: number; 
        fee: number; 
        hasFee: boolean; 
        feePct: number; 
        amount: number; 
        originalCurrency: string; 
        twdAmount: number | null;
        missingRate: boolean;
        type: string; 
        participants: string[];
        missingEntries: string[];
        detail?: string;
    }[] = [];

    const processCost = (id: string, date: string, title: string, type: string, cost: number, currency: string, hasFee: boolean, feePct: number, participants: string[] = [], detail?: string) => {
        const fee = hasFee ? cost * (feePct / 100) : 0;
        const total = cost + fee;
        if (total > 0) {
            const resolvedParticipants = resolveParticipantIds(participants, members);
            const splitCount = resolvedParticipants.totalCount > 0 ? resolvedParticipants.totalCount : 1;
            const twd = convertToTWD(total, currency, currencies);
            const missingRate = twd === null;

            if (missingRate) {
                missingRateCount += 1;
            } else {
                totalPotentialTWD += twd * splitCount;
                resolvedParticipants.participantIds.forEach(pid => {
                    if (memberTotals[pid] !== undefined) {
                        memberTotals[pid] += twd;
                    }
                });
            }

            potentialItems.push({ 
                id,
                date,
                title, 
                cost,
                fee,
                hasFee,
                feePct,
                amount: total, 
                originalCurrency: currency, 
                twdAmount: twd,
                missingRate,
                type,
                participants: resolvedParticipants.participantIds,
                missingEntries: resolvedParticipants.missingEntries,
                detail,
            });
        }
    };

    const { main: mainItems, backup: backupScheduleItems } = splitMainAndBackup(items);

    mainItems.forEach(item => {
        if (item.type === 'flight' && item.flightDetails?.isPotential) {
             processCost(
                 item.id, item.date,
                 item.title, '機票', 
                 Number(item.flightDetails.cost) || 0, 
                 item.flightDetails.currency || 'TWD', 
                 item.flightDetails.hasServiceFee || false, 
                 Number(item.flightDetails.serviceFeePercentage) || 0,
                 item.flightDetails.participants || []
             );
        }
        if (item.type === 'stay' && item.stayDetails) {
             const resolvedStay = resolveStayDetails(item.stayDetails, members);
             if (resolvedStay.isPotential) {
                 if (!resolvedStay.isLegacy) {
                     processCost(
                         item.id, item.date,
                         item.title, '住宿',
                         resolvedStay.perPerson || 0,
                         resolvedStay.currency,
                         false,
                         0,
                         resolvedStay.participantIds
                     );
                 } else {
                     processCost(
                         item.id, item.date,
                         item.title, '住宿',
                         Number(item.stayDetails.cost) || 0,
                         item.stayDetails.currency || 'TWD',
                         item.stayDetails.hasServiceFee || false,
                         Number(item.stayDetails.serviceFeePercentage) || 0,
                         item.stayDetails.participants || []
                     );
                 }
             }
        }
        if ((item.type === 'spot' || item.type === 'food') && item.spotDetails?.isPotential) {
             processCost(
                 item.id, item.date,
                 item.title, item.type === 'food' ? '餐飲' : '門票', 
                 Number(item.spotDetails.ticketCost) || 0, 
                 item.spotDetails.currency || 'TWD', 
                 item.spotDetails.hasServiceFee || false, 
                 Number(item.spotDetails.serviceFeePercentage) || 0,
                 item.spotDetails.participants || []
             );
        }
        if (item.type === 'transport') {
            if (item.transitDetails) {
                const resolvedTransit = resolveTransitDetails(item.transitDetails, members);
                if (resolvedTransit.isPotential) {
                    if (resolvedTransit.split.exactPerPerson !== null && resolvedTransit.split.exactPerPerson > 0) {
                        const detailParts = [
                            `每張 ${resolvedTransit.currency} ${formatTicketAmount(resolvedTransit.unitPrice)} × ${resolvedTransit.ticketCount} 張`,
                        ];
                        if (resolvedTransit.feeEnabled && resolvedTransit.feePercentage !== 0) {
                            detailParts.push(`含${resolvedTransit.feePercentage}%手續費`);
                        }
                        detailParts.push(`總計 ${resolvedTransit.currency} ${formatTicketAmount(resolvedTransit.split.sum)}`);
                        detailParts.push(`${resolvedTransit.participantIds.length + resolvedTransit.missingParticipantEntries.length} 人分攤`);
                        processCost(
                            item.id, item.date,
                            `${item.title} (大眾交通票價)`, '交通',
                            resolvedTransit.split.exactPerPerson,
                            resolvedTransit.currency,
                            false,
                            0,
                            resolvedTransit.participantIds,
                            detailParts.join(' · ')
                        );
                    }
                    resolvedTransit.extraItems.forEach((extraItem) => {
                        if (extraItem.amount > 0) {
                            processCost(
                                item.id, item.date,
                                `${item.title} (${extraItem.name})`, '交通',
                                extraItem.amount,
                                extraItem.currency,
                                extraItem.hasServiceFee,
                                extraItem.serviceFeePercentage,
                                resolvedTransit.participantIds
                            );
                        }
                    });
                }
            }
            if (item.carRental) {
                if (item.carRental.isPotential && item.carRental.hasRental) {
                    const rentalBase = Number(item.carRental.rentalCost) || 0;
                    processCost(
                        item.id, item.date,
                        `${item.title} (租車)`, '交通',
                        rentalBase,
                        item.carRental.rentalCurrency || 'TWD',
                        item.carRental.hasServiceFee || false,
                        Number(item.carRental.serviceFeePercentage) || 0,
                        item.carRental.participants || []
                    );

                    item.carRental.expenses?.forEach(exp => {
                        processCost(
                            item.id, item.date,
                            `${item.title} (${exp.name})`, '交通',
                            Number(exp.amount) || 0,
                            exp.currency || 'TWD',
                            exp.hasServiceFee || false,
                            Number(exp.serviceFeePercentage) || 0,
                            item.carRental?.participants || []
                        );
                    });
                } else if (item.carRental.hasRental) {
                    if (item.carRental.estimatedFuelCost) {
                        processCost(
                            item.id, item.date,
                            `${item.title} (油資)`, '油資',
                            Number(item.carRental.estimatedFuelCost) || 0,
                            item.carRental.fuelCurrency || 'TWD',
                            false, 0,
                            item.carRental.participants || []
                        );
                    }
                }
            }
        }
    });

    interface BackupCostEntry {
        id: string;
        date: string;
        title: string;
        reasonLabel: string;
        type: string;
        currency: string;
        amount: number;
    }

    const backupCostEntries: BackupCostEntry[] = [];
    const backupCurrencySubtotals: Record<string, number> = {};
    const addBackupCost = (
        id: string,
        date: string,
        title: string,
        reasonLabel: string,
        type: string,
        cost: number,
        currency: string,
        hasFee: boolean,
        feePct: number,
        participants: string[] = []
    ) => {
        const fee = hasFee ? cost * (feePct / 100) : 0;
        const perPersonTotal = cost + fee;
        if (perPersonTotal <= 0) return;
        const resolvedParticipants = resolveParticipantIds(participants, members);
        const splitCount = resolvedParticipants.totalCount > 0 ? resolvedParticipants.totalCount : 1;
        const total = perPersonTotal * splitCount;
        const curr = currency || 'TWD';
        backupCurrencySubtotals[curr] = (backupCurrencySubtotals[curr] || 0) + total;
        backupCostEntries.push({
            id,
            date,
            title,
            reasonLabel,
            type,
            currency: curr,
            amount: total,
        });
    };

    backupScheduleItems.forEach(item => {
        const reasonLabel = getBackupLabel(item);
        if (item.type === 'flight' && item.flightDetails) {
            addBackupCost(
                item.id, item.date, item.title, reasonLabel, '機票',
                Number(item.flightDetails.cost) || 0,
                item.flightDetails.currency || 'TWD',
                item.flightDetails.hasServiceFee || false,
                Number(item.flightDetails.serviceFeePercentage) || 0,
                item.flightDetails.participants || []
            );
        }
        if (item.type === 'stay' && item.stayDetails) {
            const resolvedStay = resolveStayDetails(item.stayDetails, members);
            if (!resolvedStay.isLegacy) {
                addBackupCost(
                    item.id, item.date, item.title, reasonLabel, '住宿',
                    resolvedStay.perPerson || 0,
                    resolvedStay.currency,
                    false, 0,
                    resolvedStay.participantIds
                );
            } else {
                addBackupCost(
                    item.id, item.date, item.title, reasonLabel, '住宿',
                    Number(item.stayDetails.cost) || 0,
                    item.stayDetails.currency || 'TWD',
                    item.stayDetails.hasServiceFee || false,
                    Number(item.stayDetails.serviceFeePercentage) || 0,
                    item.stayDetails.participants || []
                );
            }
        }
        if ((item.type === 'spot' || item.type === 'food') && item.spotDetails && (item.spotDetails.hasTicket || (item.type === 'food' && Number(item.spotDetails.ticketCost) > 0))) {
            addBackupCost(
                item.id, item.date, item.title, reasonLabel, item.type === 'food' ? '餐飲' : '門票',
                Number(item.spotDetails.ticketCost) || 0,
                item.spotDetails.currency || 'TWD',
                item.spotDetails.hasServiceFee || false,
                Number(item.spotDetails.serviceFeePercentage) || 0,
                item.spotDetails.participants || []
            );
        }
        if (item.type === 'transport') {
            if (item.transitDetails) {
                const resolvedTransit = resolveTransitDetails(item.transitDetails, members);
                if (resolvedTransit.split.exactPerPerson !== null && resolvedTransit.split.exactPerPerson > 0) {
                    addBackupCost(
                        item.id, item.date, `${item.title} (大眾交通票價)`, reasonLabel, '交通',
                        resolvedTransit.split.exactPerPerson,
                        resolvedTransit.currency,
                        false, 0,
                        resolvedTransit.participantIds
                    );
                }
                resolvedTransit.extraItems.forEach((extraItem) => {
                    if (extraItem.amount > 0) {
                        addBackupCost(
                            item.id, item.date, `${item.title} (${extraItem.name})`, reasonLabel, '交通',
                            extraItem.amount,
                            extraItem.currency,
                            extraItem.hasServiceFee,
                            extraItem.serviceFeePercentage,
                            resolvedTransit.participantIds
                        );
                    }
                });
            }
            if (item.carRental && item.carRental.hasRental) {
                addBackupCost(
                    item.id, item.date, `${item.title} (租車)`, reasonLabel, '交通',
                    Number(item.carRental.rentalCost) || 0,
                    item.carRental.rentalCurrency || 'TWD',
                    item.carRental.hasServiceFee || false,
                    Number(item.carRental.serviceFeePercentage) || 0,
                    item.carRental.participants || []
                );
                item.carRental.expenses?.forEach(exp => {
                    addBackupCost(
                        item.id, item.date, `${item.title} (${exp.name})`, reasonLabel, '交通',
                        Number(exp.amount) || 0,
                        exp.currency || 'TWD',
                        exp.hasServiceFee || false,
                        Number(exp.serviceFeePercentage) || 0,
                        item.carRental?.participants || []
                    );
                });
                if (item.carRental.estimatedFuelCost) {
                    addBackupCost(
                        item.id, item.date, `${item.title} (油資)`, reasonLabel, '油資',
                        Number(item.carRental.estimatedFuelCost) || 0,
                        item.carRental.fuelCurrency || 'TWD',
                        false, 0,
                        item.carRental.participants || []
                    );
                }
            }
        }
    });
    const backupSubtotalEntries = Object.entries(backupCurrencySubtotals);

    return createPortal(
        <div 
          className="fixed inset-0 bg-[#FAF8F2] z-[350] flex flex-col animate-fade-in" 
          onClick={onClose}
        >
            <div className="bg-[#FAF8F2] w-full h-full pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
                <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 flex justify-between items-center pb-3 border-b-2 border-beige-dark flex-shrink-0">
                    <h3 className="text-xl font-black text-cocoa flex items-center gap-2"><Coins size={20} className="text-yellow-500"/> 潛在花費清單</h3>
                    <button onClick={onClose} className="p-2 bg-white rounded-full text-gray-400 hover:text-red-400 border border-beige-dark shadow-sm transition-colors"><X size={18}/></button>
                </div>
                
                <div className="overflow-y-auto custom-scroll flex-1 min-h-0">
                <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 py-4 space-y-6">
                    <div className="bg-yellow-50 p-4 rounded-2xl border-2 border-yellow-200 space-y-1.5 shadow-sm">
                        <div className="flex justify-between items-center">
                            <span className="font-bold text-yellow-800 text-sm">預估總額 (約略 TWD)</span>
                            <span className="font-black text-2xl text-yellow-600">${formatTicketAmount(totalPotentialTWD)}</span>
                        </div>
                        {missingRateCount > 0 && (
                            <p className="text-[11px] font-bold text-amber-700">{formatMissingRatesSummary(missingRateCount)}</p>
                        )}
                    </div>

                    {totalPotentialTWD > 0 && (
                        <div className="space-y-2">
                            <h4 className="text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">每人分攤預估</h4>
                            <div className="grid grid-cols-2 gap-2">
                                {members.map(m => (
                                    <div key={m.id} className="bg-white border border-beige-dark p-2.5 rounded-xl flex justify-between items-center shadow-sm">
                                        <div className="flex items-center gap-2">
                                            <span aria-hidden="true" className="inline-flex flex-none rounded-full overflow-hidden border border-gray-200">
                                              <Avatar id={m.avatar} seed={m.name} size={24} />
                                            </span>
                                            <span className="text-xs font-bold text-cocoa">{m.name}</span>
                                        </div>
                                        <span className="text-xs font-black text-sage font-sans tabular-nums">${formatTicketAmount(memberTotals[m.id])}</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    <div className="space-y-3">
                        <h4 className="text-xs font-bold text-gray-400 uppercase tracking-widest ml-1">項目明細</h4>
                        {potentialItems.length === 0 ? (
                            <div className="text-center text-gray-400 font-bold py-8 flex flex-col items-center gap-2">
                                <MochiAvatar variant="think" interactive={false} size={76} label="思考預算中的 Mochi" />
                                <span>沒有列入潛在花費的項目</span>
                            </div>
                        ) : (
                            potentialItems.map((p, i) => (
                                <div 
                                    key={i} 
                                    onClick={() => {
                                        if (onJumpToSchedule) {
                                            onJumpToSchedule(p.date, p.id);
                                            onClose();
                                        }
                                    }}
                                    className={`bg-white p-3.5 rounded-2xl border border-beige-dark shadow-sm space-y-1.5 transition-all ${
                                        onJumpToSchedule 
                                            ? 'cursor-pointer hover:border-sage hover:shadow-hard-sm active:scale-[0.98]' 
                                            : ''
                                    }`}
                                >
                                    <div className="flex justify-between items-center gap-2">
                                        <div className="flex items-center gap-2 min-w-0">
                                            <span className="text-[10px] bg-gray-100 text-gray-500 px-1.5 py-0.5 rounded font-bold flex-shrink-0">{p.type}</span>
                                            <span className="font-bold text-cocoa text-sm truncate">{p.title}</span>
                                        </div>
                                        {p.missingRate ? (
                                            <span className="text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-lg whitespace-nowrap">
                                                {formatMissingRateWarning(p.originalCurrency)}
                                            </span>
                                        ) : (
                                            <div className="text-sm font-black text-cocoa whitespace-nowrap">
                                                ≈ NT$ {formatTicketAmount(p.twdAmount ?? 0)}
                                            </div>
                                        )}
                                    </div>
                                    <div className="flex justify-between items-center pt-1 border-t border-dashed border-gray-100 gap-2">
                                        <div className="text-[10px] font-bold text-gray-400">
                                            {p.detail ? (
                                                <span>{p.detail}</span>
                                            ) : p.hasFee && p.feePct !== 0 ? (
                                                <span>原幣: {p.originalCurrency} {formatTicketAmount(p.cost)} + {p.feePct}%手續費 = <strong className="text-amber-800 font-sans tabular-nums">{p.originalCurrency} {formatTicketAmount(p.amount)}</strong></span>
                                            ) : (
                                                <span>原幣: {p.originalCurrency} {formatTicketAmount(p.cost)}</span>
                                            )}
                                        </div>
                                        <div className="flex -space-x-1.5 items-center flex-shrink-0">
                                            {p.participants.map(pid => {
                                                const mem = members.find(m => m.id === pid);
                                                if (!mem) return null;
                                                return (
                                                    <div key={pid} className="rounded-full overflow-hidden flex items-center justify-center border border-white bg-white" title={mem.name}>
                                                        <Avatar id={mem.avatar} seed={mem.name} size={24} />
                                                    </div>
                                                )
                                            })}
                                            {p.missingEntries.map((_, mIdx) => (
                                                <span key={`missing-${mIdx}`} className="text-[9px] font-bold text-gray-500 bg-gray-100 border border-white px-1.5 py-0.5 rounded-full">
                                                    {DELETED_MEMBER_LABEL}
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            ))
                        )}
                    </div>

                    {backupCostEntries.length > 0 && (
                        <div className="space-y-3 pt-2 border-t-2 border-dashed border-slate-300 dark:border-slate-600">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                <h4 className="text-xs font-black text-slate-600 dark:text-slate-300 uppercase tracking-widest ml-1">
                                    備案花費（若啟用）
                                </h4>
                                <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                                    未計入上方總額與分攤
                                </span>
                            </div>
                            <div className="bg-slate-100/90 dark:bg-slate-800/70 p-3 rounded-2xl border border-dashed border-slate-400 dark:border-slate-500 flex flex-wrap gap-2">
                                {backupSubtotalEntries.map(([curr, subtotal]) => (
                                    <div key={curr} className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 px-2.5 py-1 rounded-xl text-xs font-black text-slate-700 dark:text-slate-200 tabular-nums">
                                        {curr} {formatTicketAmount(subtotal)}
                                    </div>
                                ))}
                            </div>
                            <div className="space-y-2">
                                {backupCostEntries.map((entry, idx) => (
                                    <div
                                        key={`${entry.id}-${idx}`}
                                        onClick={() => {
                                            if (onJumpToSchedule) {
                                                onJumpToSchedule(entry.date, entry.id);
                                                onClose();
                                            }
                                        }}
                                        className={`bg-slate-50 dark:bg-slate-800/60 p-3 rounded-2xl border border-dashed border-slate-300 dark:border-slate-600 flex items-center justify-between gap-2 ${
                                            onJumpToSchedule ? 'cursor-pointer hover:border-slate-500' : ''
                                        }`}
                                    >
                                        <div className="min-w-0 flex-1 space-y-0.5">
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                <span className="text-[10px] font-black bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-dashed border-slate-400 px-1.5 py-0.5 rounded">
                                                    {entry.reasonLabel}
                                                </span>
                                                <span className="text-[10px] bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300 px-1.5 py-0.5 rounded font-bold">
                                                    {entry.type}
                                                </span>
                                            </div>
                                            <p className="text-sm font-bold text-slate-800 dark:text-slate-100 truncate">
                                                {entry.title}
                                            </p>
                                        </div>
                                        <span className="text-sm font-black text-slate-700 dark:text-slate-200 tabular-nums whitespace-nowrap">
                                            {entry.currency} {formatTicketAmount(entry.amount)}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
                </div>

                <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 pt-3 border-t-2 border-beige-dark mt-auto flex-shrink-0 pr-5.5 pb-1.5">
                    <button onClick={onClose} className="w-full py-3 rounded-2xl font-bold text-cocoa bg-white border-2 border-beige-dark hover:bg-gray-50 transition-colors text-sm">關閉</button>
                </div>
            </div>
        </div>,
        document.body
    );
};
