import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Member, ScheduleItem, Currency, Expense } from '../types';
import { User, PenTool, X, Lock, Plus, Info, DollarSign, Navigation, Calendar, ArrowRight, CheckCircle2, Coins, Edit2, Check, Trash2, Sparkles, Smile, KeyRound } from 'lucide-react';
import { AvatarPickerModal } from './AvatarPickerModal';
import { Avatar } from '../src/avatar/Avatar';
import { defaultAvatarId, parseAvatarId } from '../src/avatar/avatarSvg';
import { resolveStayDetails, resolveTransitDetails, formatTicketAmount } from '../src/utils/splitCost';
import { AutoWrapInput } from './AutoWrapInput';
import { TRIP_READONLY_NOTICE } from '../src/utils/tripLimits';
import { convertToTWD, formatMissingRateWarning, formatMissingRatesSummary } from '../utils/currency';
import { resolveParticipantIds, validateMemberName } from '../src/utils/participants';
import { randomId } from '../utils/secureRandom';
import { getCountedItems } from '../src/utils/backupItems';

interface MembersViewProps {
  members: Member[];
  scheduleItems: ScheduleItem[];
  expenses: Expense[];
  currencies: Currency[];
  onAdd: (name: string, avatar?: string | null) => void;
  onUpdate: (member: Member) => void;
  onDelete: (id: string) => void;
  onJumpToSchedule: (date: string, itemId: string) => void;
  onJumpToExpense: (expenseId: string) => void;
  onOpenPotentialModal?: () => void;
  isReadOnly?: boolean;
  onOpenAccessModal?: () => void;
  accessMemberCount?: number;
  accessMaxMembers?: number;
  canManageAccess?: boolean;
}

export const MembersView: React.FC<MembersViewProps> = ({ 
  members, scheduleItems, expenses, currencies, onAdd, onUpdate, onDelete, onJumpToSchedule, onJumpToExpense, onOpenPotentialModal,
  isReadOnly = false,
  onOpenAccessModal,
  accessMemberCount,
  accessMaxMembers,
  canManageAccess = false,
}) => {
  const [showMemberModal, setShowMemberModal] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [showAvatarPicker, setShowAvatarPicker] = useState(false);
  const [avatarPickerContext, setAvatarPickerContext] = useState<'form' | 'direct'>('form');
  const [passwordInput, setPasswordInput] = useState('');
  const [passwordShake, setPasswordShake] = useState(false);
  const [pendingAction, setPendingAction] = useState<{ type: 'add' | 'edit' | 'delete', payload?: any } | null>(null);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [includePotential, setIncludePotential] = useState(false);
  const potentialClickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [form, setForm] = useState<{ id: string; name: string; avatar?: string }>({ id: '', name: '' });
  const [memberNameError, setMemberNameError] = useState<string>('');

  useEffect(() => {
    return () => {
      if (potentialClickTimerRef.current) {
        clearTimeout(potentialClickTimerRef.current);
      }
    };
  }, []);

  const handlePotentialButtonClick = () => {
    if (potentialClickTimerRef.current) {
      clearTimeout(potentialClickTimerRef.current);
      potentialClickTimerRef.current = null;
      if (onOpenPotentialModal) {
        onOpenPotentialModal();
      }
      return;
    }

    potentialClickTimerRef.current = setTimeout(() => {
      potentialClickTimerRef.current = null;
      setIncludePotential(prev => !prev);
    }, 240);
  };

  const calculateMemberCosts = (memberId: string) => {
      const member = members.find(m => m.id === memberId);
      if (!member) {
        return {
          totalConfirmed: 0,
          totalPotentialOnly: 0,
          totalAll: 0,
          missingConfirmedCount: 0,
          missingPotentialCount: 0,
          missingCurrencies: [] as string[],
          confirmedBreakdown: [],
          potentialBreakdown: [],
          allBreakdown: [],
        };
      }
      
      let totalConfirmed = 0;
      let totalPotentialOnly = 0;
      let missingConfirmedCount = 0;
      let missingPotentialCount = 0;
      const missingCurrencySet = new Set<string>();
      const allBreakdown: {
        id: string;
        date: string;
        title: string;
        amount: number;
        origAmount?: number;
        currency?: string;
        missingRate?: boolean;
        type: string;
        isPotential: boolean;
        category: 'schedule' | 'expense';
        detail?: string;
      }[] = [];

      const processItemCost = (
        id: string,
        date: string,
        title: string,
        type: string,
        cost: number,
        currency: string,
        hasFee: boolean,
        feePct: number,
        participants: string[] | undefined,
        isPotential: boolean,
        detail?: string,
        alreadyResolvedParticipants: boolean = false
      ) => {
          const base = Number(cost) || 0;
          if (base <= 0) return;

          let effectiveParticipantIds: string[];
          if (alreadyResolvedParticipants) {
            effectiveParticipantIds = Array.isArray(participants) ? participants : [];
          } else {
            const hasField = Array.isArray(participants) && participants.length > 0;
            effectiveParticipantIds = hasField
              ? resolveParticipantIds(participants, members).participantIds
              : members.map(m => m.id);
          }

          if (effectiveParticipantIds.includes(memberId)) {
              const pct = Number.isFinite(Number(feePct)) ? Number(feePct) : 0;
              const fee = hasFee ? base * pct / 100 : 0;
              const total = base + fee;
              if (total <= 0) return;
              const perPerson = total;
              const twdAmount = convertToTWD(perPerson, currency, currencies);

              if (twdAmount === null) {
                  const code = (currency || '外幣').trim().toUpperCase();
                  missingCurrencySet.add(code);
                  if (isPotential) missingPotentialCount += 1;
                  else missingConfirmedCount += 1;
                  allBreakdown.push({
                    id,
                    date,
                    title,
                    amount: 0,
                    origAmount: perPerson,
                    currency: code,
                    missingRate: true,
                    type,
                    isPotential,
                    category: 'schedule',
                    detail,
                  });
                  return;
              }

              if (isPotential) {
                  totalPotentialOnly += twdAmount;
              } else {
                  totalConfirmed += twdAmount;
              }
              if (twdAmount > 0 && Math.round(twdAmount) > 0) {
                  allBreakdown.push({ id, date, title, amount: Math.round(twdAmount), type, isPotential, category: 'schedule', detail });
              }
          }
      };

      getCountedItems<ScheduleItem>(scheduleItems).forEach(item => {
          if (item.type === 'flight' && item.flightDetails) {
              processItemCost(item.id, item.date, item.title, '機票', Number(item.flightDetails.cost) || 0, item.flightDetails.currency || 'TWD', item.flightDetails.hasServiceFee || false, Number(item.flightDetails.serviceFeePercentage) || 0, item.flightDetails.participants, item.flightDetails.isPotential || false);
          }
          if (item.type === 'stay' && item.stayDetails) {
              const resolvedStay = resolveStayDetails(item.stayDetails, members);
              if (!resolvedStay.isLegacy) {
                  processItemCost(
                      item.id,
                      item.date,
                      item.title,
                      '住宿',
                      resolvedStay.perPerson || 0,
                      resolvedStay.currency,
                      false,
                      0,
                      resolvedStay.participantIds,
                      resolvedStay.isPotential,
                      undefined,
                      true
                  );
              } else {
                  processItemCost(
                      item.id,
                      item.date,
                      item.title,
                      '住宿',
                      Number(item.stayDetails.cost) || 0,
                      item.stayDetails.currency || 'TWD',
                      item.stayDetails.hasServiceFee || false,
                      Number(item.stayDetails.serviceFeePercentage) || 0,
                      resolvedStay.participantIds,
                      item.stayDetails.isPotential || false,
                      undefined,
                      true
                  );
              }
          }
          if (item.type === 'transport') {
              if (item.transitDetails) {
                  const resolvedTransit = resolveTransitDetails(item.transitDetails, members);
                  if (resolvedTransit.split.exactPerPerson !== null && resolvedTransit.split.exactPerPerson > 0) {
                    const detailParts = [
                      `每張 ${resolvedTransit.currency} ${formatTicketAmount(resolvedTransit.unitPrice)} × ${resolvedTransit.ticketCount} 張`,
                    ];
                    if (resolvedTransit.feeEnabled && resolvedTransit.feePercentage !== 0) {
                      detailParts.push(`含${resolvedTransit.feePercentage}%手續費`);
                    }
                    const totalPeople = resolvedTransit.participantIds.length + resolvedTransit.missingParticipantEntries.length;
                    if (totalPeople !== resolvedTransit.ticketCount && totalPeople > 0) {
                      detailParts.push(`÷ ${totalPeople} 人`);
                    }
                    if (resolvedTransit.split.perPerson !== null) {
                      detailParts.push(`每人 ${resolvedTransit.currency} ${formatTicketAmount(resolvedTransit.split.perPerson)}`);
                    }
                    processItemCost(
                      item.id,
                      item.date,
                      `${item.title} (大眾交通)`,
                      '交通',
                      resolvedTransit.split.exactPerPerson,
                      resolvedTransit.currency,
                      false,
                      0,
                      resolvedTransit.participantIds,
                      resolvedTransit.isPotential,
                      detailParts.join(' · '),
                      true
                    );
                  }
                  if (resolvedTransit.extraItems.length > 0) {
                    resolvedTransit.extraItems.forEach((extraItem) => {
                      if (extraItem.amount > 0) {
                        processItemCost(
                          item.id,
                          item.date,
                          `${item.title} (${extraItem.name})`,
                          '交通',
                          extraItem.amount,
                          extraItem.currency,
                          extraItem.hasServiceFee,
                          extraItem.serviceFeePercentage,
                          resolvedTransit.participantIds,
                          resolvedTransit.isPotential,
                          undefined,
                          true
                        );
                      }
                    });
                  }
              } else if (item.carRental && item.carRental.hasRental) {
                  processItemCost(item.id, item.date, `${item.title} (租車)`, '交通', Number(item.carRental.rentalCost) || 0, item.carRental.rentalCurrency || 'TWD', item.carRental.hasServiceFee || false, Number(item.carRental.serviceFeePercentage) || 0, item.carRental.participants, item.carRental.isPotential || false);
                  item.carRental.expenses?.forEach(exp => {
                      processItemCost(item.id, item.date, `${item.title} (${exp.name})`, '交通', Number(exp.amount) || 0, exp.currency || 'TWD', exp.hasServiceFee || false, Number(exp.serviceFeePercentage) || 0, item.carRental?.participants, item.carRental?.isPotential || false);
                  });
                  if (!item.carRental.isPotential && item.carRental.estimatedFuelCost) {
                      processItemCost(item.id, item.date, `${item.title} (油資)`, '油資', Number(item.carRental.estimatedFuelCost) || 0, item.carRental.fuelCurrency || 'TWD', false, 0, item.carRental.participants, true);
                  }
              }
          }
          if ((item.type === 'spot' || item.type === 'food') && item.spotDetails && (item.spotDetails.hasTicket || (item.type === 'food' && Number(item.spotDetails.ticketCost) > 0))) {
               processItemCost(item.id, item.date, item.title, item.type === 'food' ? '餐飲' : '門票', Number(item.spotDetails.ticketCost) || 0, item.spotDetails.currency || 'TWD', item.spotDetails.hasServiceFee || false, Number(item.spotDetails.serviceFeePercentage) || 0, item.spotDetails.participants, item.spotDetails.isPotential || false);
          }
      });

      const confirmedBreakdown = allBreakdown.filter(b => !b.isPotential);
      const potentialBreakdown = allBreakdown.filter(b => b.isPotential);

      return {
          totalConfirmed: Math.round(totalConfirmed),
          totalPotentialOnly: Math.round(totalPotentialOnly),
          totalAll: Math.round(totalConfirmed + totalPotentialOnly),
          missingConfirmedCount,
          missingPotentialCount,
          missingCurrencies: Array.from(missingCurrencySet),
          confirmedBreakdown,
          potentialBreakdown,
          allBreakdown
      };
  };

  const handleEditInit = (member: Member) => {
    if (isReadOnly) return;
    setPendingAction({ type: 'edit', payload: member });
    setPasswordInput('');
    setMemberNameError('');
    setShowPasswordModal(true);
    setSelectedMemberId(null);
  };

  const handlePasswordConfirm = () => {
    if (isReadOnly) return;
    if (passwordInput === '0000') {
      setShowPasswordModal(false);
      if (pendingAction?.type === 'edit') {
        const editMember = pendingAction.payload as Member;
        const parsed = parseAvatarId(editMember.avatar);
        setForm({ 
          id: editMember.id, 
          name: editMember.name, 
          avatar: parsed ? editMember.avatar : defaultAvatarId(editMember.name || editMember.id)
        });
        setMemberNameError('');
        setShowMemberModal(true);
      } else if (pendingAction?.type === 'delete') {
        onDelete(pendingAction.payload);
      }
    } else {
      setPasswordShake(true);
      setTimeout(() => setPasswordShake(false), 500);
      setPasswordInput('');
    }
  };

  const handleSaveMember = () => {
    if (isReadOnly) return;
    const trimmed = form.name.trim();
    const excludeId = pendingAction?.type === 'edit' ? (pendingAction.payload as Member).id : undefined;
    const validationError = validateMemberName(trimmed, members, excludeId);
    if (validationError) {
      setMemberNameError(validationError);
      return;
    }
    setMemberNameError('');
    const parsed = parseAvatarId(form.avatar);
    const finalAvatar = parsed ? form.avatar : defaultAvatarId(trimmed);
    if (pendingAction?.type === 'edit') {
      onUpdate({ ...(pendingAction.payload as Member), name: trimmed, avatar: finalAvatar });
    } else {
      onAdd(trimmed, finalAvatar);
    }
    setShowMemberModal(false);
    setPendingAction(null);
  };

  const handleOpenAvatarPickerForForm = () => {
    if (isReadOnly) return;
    setAvatarPickerContext('form');
    setShowAvatarPicker(true);
  };

  const handleOpenAvatarPickerForSelected = () => {
    if (isReadOnly) return;
    setAvatarPickerContext('direct');
    setShowAvatarPicker(true);
  };

  const handleSelectAvatar = (selectedAvatarId: string) => {
    if (isReadOnly) return;
    if (avatarPickerContext === 'form') {
      setForm(prev => ({ ...prev, avatar: selectedAvatarId }));
    } else if (avatarPickerContext === 'direct' && selectedMemberData) {
      onUpdate({ ...selectedMemberData, avatar: selectedAvatarId });
    }
  };

  const selectedMemberData = selectedMemberId ? members.find(m => m.id === selectedMemberId) : null;
  const modalExcludeMemberId = pendingAction?.type === 'edit' ? (pendingAction.payload as Member).id : undefined;
  const liveFormNameError = form.name.trim()
    ? validateMemberName(form.name, members, modalExcludeMemberId)
    : null;
  const displayedMemberNameError = memberNameError || liveFormNameError || '';
  const isSaveMemberDisabled = Boolean(liveFormNameError);
  const financial = selectedMemberId
    ? calculateMemberCosts(selectedMemberId)
    : {
        totalConfirmed: 0,
        totalPotentialOnly: 0,
        totalAll: 0,
        missingConfirmedCount: 0,
        missingPotentialCount: 0,
        missingCurrencies: [] as string[],
        confirmedBreakdown: [],
        potentialBreakdown: [],
        allBreakdown: [],
      };
  const displayedTotal = includePotential ? financial.totalAll : financial.totalConfirmed;
  const displayedBreakdown = includePotential ? financial.allBreakdown : financial.confirmedBreakdown;
  const displayedMissingCount = includePotential
    ? financial.missingConfirmedCount + financial.missingPotentialCount
    : financial.missingConfirmedCount;

  return (
    <div className="space-y-6 p-4 lg:p-0 pb-24 lg:pb-0 h-full overflow-y-auto custom-scroll animate-fade-in">
        <div className="flex justify-between items-center px-1">
            <div>
              <h2 className="text-xl font-black text-cocoa flex items-center gap-2">
                <span>成員管理</span>
                <span className="text-xs bg-sage-light text-sage px-2.5 py-0.5 rounded-full font-bold border border-sage/30">
                  {members.length} 位夥伴
                </span>
              </h2>
            </div>
            <button 
              type="button"
              disabled={isReadOnly}
              title={isReadOnly ? TRIP_READONLY_NOTICE : '新增成員'}
              onClick={() => { 
                if (isReadOnly) return;
                setPendingAction({type: 'add'}); 
                setForm({ id: '', name: '', avatar: defaultAvatarId(randomId('member')) }); 
                setMemberNameError('');
                setShowMemberModal(true); 
              }} 
              className="text-sm bg-sage text-white px-4 py-2 rounded-full shadow-hard-sage active:shadow-none active:translate-y-[4px] transition-all hover:bg-sage-dark font-black border-2 border-white flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed disabled:shadow-none disabled:active:translate-y-0"
            >
                <Plus size={16} strokeWidth={3}/> 新增成員
            </button>
        </div>

        {isReadOnly && (
          <div className="bg-[#FFF8EA] border border-[#E7D4AF] text-[#6E5322] px-4 py-2.5 rounded-2xl text-xs font-bold flex items-center gap-2">
            <Lock size={14} className="flex-shrink-0 text-[#9E6A03]" />
            <span>{TRIP_READONLY_NOTICE}</span>
          </div>
        )}

        {onOpenAccessModal && (
          <div className="bg-white p-4 rounded-2xl border-2 border-[#D8E2D6] shadow-xs flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-black text-[#2D4A3A] flex items-center gap-1.5">
                <KeyRound size={15} className="text-[#5D7A64] flex-shrink-0" />
                <span>帳號共編權限與 8 碼邀請碼</span>
              </div>
              <p className="text-xs font-bold text-[#7A6B60] mt-0.5 font-sans tabular-nums">
                目前已加入帳號 {accessMemberCount ?? 1} / {accessMaxMembers ?? 10} 位
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenAccessModal}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#2D4A3A] text-white text-xs font-black flex-shrink-0 hover:opacity-90 active:scale-95 transition-all cursor-pointer"
            >
              {canManageAccess ? '管理邀請碼與成員' : '查看共用成員'}
            </button>
          </div>
        )}

        <div className="bg-white p-6 rounded-[2rem] shadow-hard-sm min-h-[50vh] border-2 border-beige-dark">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
                {members.map((member) => {
                    const costs = calculateMemberCosts(member.id);
                    return (
                        <div 
                          key={member.id} 
                          onClick={() => { setSelectedMemberId(member.id); setIncludePotential(false); }} 
                          className="bg-gray-50/70 p-4 rounded-[1.8rem] flex flex-col items-center justify-center relative group hover:bg-beige transition-all border-2 border-beige-dark cursor-pointer hover:-translate-y-1 hover:border-sage shadow-sm"
                        >
                            {/* Avatar Display */}
                            <div aria-hidden="true" className="w-14 h-14 rounded-full bg-white mb-2 p-1 border-2 border-beige-dark group-hover:border-sage shadow-inner transition-colors flex items-center justify-center relative">
                                <Avatar
                                  id={member.avatar}
                                  seed={member.name}
                                  size={40}
                                  className="transition-transform group-hover:scale-105"
                                />
                                <div className="absolute -bottom-1 -right-1 bg-white rounded-full p-1 border border-beige-dark shadow-sm text-xs leading-none">
                                  <Sparkles size={11} className="text-sage" />
                                </div>
                            </div>
                            
                            <span className="font-black text-cocoa text-base truncate w-full text-center mt-1 mb-2 px-1">
                              {member.name}
                            </span>

                            <div className="w-full bg-white rounded-xl p-2 border border-beige-dark text-center shadow-xs">
                                <p className="text-[9px] font-black text-gray-400 uppercase mb-0.5 tracking-wider">預計分攤總額</p>
                                <p className="text-sm font-black font-sans tabular-nums text-sage">NT$ {costs.totalConfirmed.toLocaleString()}</p>
                                {costs.missingConfirmedCount > 0 && (
                                  <p className="text-[10px] font-bold text-amber-700 mt-0.5 leading-tight">
                                    {formatMissingRatesSummary(costs.missingConfirmedCount)}
                                  </p>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>

        {/* Member Details Modal */}
        {selectedMemberId && selectedMemberData && createPortal(
            <div className="fixed inset-0 bg-[#FAF8F2] z-[300] flex flex-col animate-fade-in" onClick={() => setSelectedMemberId(null)}>
                <div 
                  className="bg-[#FAF8F2] w-full h-full pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] flex flex-col overflow-hidden relative" 
                  onClick={e => e.stopPropagation()}
                >
                    <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 flex justify-between items-center pb-3 border-b-2 border-beige-dark flex-shrink-0">
                        <div className="flex items-center gap-2">
                            <span className="text-xs font-black text-sage bg-sage-light/60 px-2.5 py-1 rounded-full">成員詳細資料</span>
                        </div>
                        <button onClick={() => setSelectedMemberId(null)} className="p-2.5 bg-white rounded-full text-gray-400 border border-beige-dark shadow-sm hover:text-red-400 transition-colors active:scale-95 cursor-pointer"><X size={18}/></button>
                    </div>
                    
                    <div className="overflow-y-auto custom-scroll flex-1">
                    <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 py-4 space-y-5">
                        <div className="flex flex-col items-center">
                            <div
                              className={`relative group/avatar ${isReadOnly ? '' : 'cursor-pointer'}`}
                              onClick={isReadOnly ? undefined : handleOpenAvatarPickerForSelected}
                            >
                                <div className="w-20 h-20 rounded-full bg-white border-4 border-beige-dark overflow-hidden shadow-sm p-1 flex items-center justify-center">
                                    <span aria-hidden="true" className="inline-flex items-center justify-center">
                                      <Avatar
                                        id={selectedMemberData.avatar}
                                        seed={selectedMemberData.name}
                                        size={56}
                                      />
                                    </span>
                                </div>
                                  <button 
                                    type="button"
                                    disabled={isReadOnly}
                                    aria-label="更換頭像"
                                    className="absolute -bottom-1 -right-1 bg-sage text-white p-2 rounded-full border-2 border-white shadow-md hover:bg-sage-dark transition-all text-xs flex items-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                                    title={isReadOnly ? TRIP_READONLY_NOTICE : '更換頭像'}
                                  >
                                    <Smile size={16} strokeWidth={2.5} />
                                  </button>
                            </div>
                            
                            <div className="flex items-center gap-2 mt-3">
                               <h3 className="text-2xl font-black text-cocoa flex items-center gap-2">{selectedMemberData.name}</h3>
                               <button
                                 type="button"
                                 disabled={isReadOnly}
                                 onClick={() => handleEditInit(selectedMemberData)}
                                 className="p-2 bg-white rounded-xl border border-beige-dark text-gray-400 hover:text-sage transition-colors shadow-sm cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                                 title={isReadOnly ? TRIP_READONLY_NOTICE : '編輯成員'}
                               >
                                 <Edit2 size={15} />
                               </button>
                            </div>

                            <button 
                              type="button"
                              disabled={isReadOnly}
                              title={isReadOnly ? TRIP_READONLY_NOTICE : '更換頭像'}
                              onClick={handleOpenAvatarPickerForSelected}
                              className="mt-2.5 text-xs font-black text-sage bg-white hover:bg-sage-light/40 px-3.5 py-1.5 rounded-full border border-sage/40 shadow-xs flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed disabled:active:scale-100"
                            >
                              <Sparkles size={14} />
                              <span>更換頭像</span>
                            </button>
                        </div>

                        <div className="bg-white p-4 rounded-2xl border-2 border-beige-dark text-center shadow-xs">
                            <span className="text-[11px] font-black text-gray-400 block mb-1 uppercase tracking-wider">
                              {includePotential ? '預計支出總計 (TWD · 含潛在花費)' : '預計支出總計 (TWD)'}
                            </span>
                            <span className="text-3xl font-black text-sage font-sans tabular-nums tracking-tight">NT$ {displayedTotal.toLocaleString()}</span>
                            {displayedMissingCount > 0 && (
                              <p className="mt-1.5 text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-2.5 py-1 inline-block">
                                {formatMissingRatesSummary(displayedMissingCount)}
                                {financial.missingCurrencies.length > 0 ? `（缺 ${financial.missingCurrencies.join('、')} 匯率）` : ''}
                              </p>
                            )}
                            {includePotential && financial.totalPotentialOnly > 0 && (
                              <div className="mt-1.5 flex items-center justify-center gap-2 text-[11px] font-bold text-gray-500 font-sans tabular-nums flex-wrap">
                                <span>已確認 NT$ {financial.totalConfirmed.toLocaleString()}</span>
                                <span className="text-amber-500">＋</span>
                                <span className="text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                                  潛在花費 NT$ {financial.totalPotentialOnly.toLocaleString()}
                                </span>
                              </div>
                            )}
                        </div>

                        <div className="space-y-3">
                            <div className="flex items-center justify-between gap-2 mb-2">
                              <h4 className="text-sm font-black text-cocoa flex items-center gap-2">
                                <DollarSign size={16} className="text-sage"/> 行程分攤明細
                              </h4>
                              <button
                                type="button"
                                onClick={handlePotentialButtonClick}
                                title="單擊加入或移除潛在花費明細；雙擊開啟潛在花費清單"
                                className={`px-3 py-1.5 rounded-xl border-2 text-xs font-black inline-flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer select-none shadow-xs ${
                                  includePotential
                                    ? 'bg-amber-400 border-amber-500 text-amber-950 shadow-sm'
                                    : 'bg-yellow-50 hover:bg-yellow-100 border-yellow-200 text-yellow-800'
                                }`}
                              >
                                <Coins size={13} className={includePotential ? 'text-amber-950' : 'text-amber-600'} />
                                <span>潛在花費</span>
                                {financial.potentialBreakdown.length > 0 && (
                                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-sans tabular-nums leading-none ${
                                    includePotential
                                      ? 'bg-amber-950/15 text-amber-950'
                                      : 'bg-amber-200/80 text-amber-900'
                                  }`}>
                                    {financial.potentialBreakdown.length}
                                  </span>
                                )}
                              </button>
                            </div>
                            {displayedBreakdown.length === 0 ? (
                                <div className="text-center py-10 text-gray-400 text-xs font-bold bg-white rounded-2xl border border-dashed border-beige-dark">尚未加入任何分攤行程</div>
                            ) : (
                                displayedBreakdown.map((item, idx) => (
                                    <div 
                                      key={idx} 
                                      onClick={() => { setSelectedMemberId(null); onJumpToSchedule(item.date, item.id); }} 
                                      className={`p-3.5 rounded-2xl flex justify-between items-center gap-3 cursor-pointer transition-all active:scale-[0.98] shadow-xs ${
                                        item.isPotential
                                          ? 'bg-amber-50/75 border-2 border-dashed border-amber-300 hover:border-amber-400'
                                          : 'bg-white border border-beige-dark hover:border-sage/40'
                                      }`}
                                    >
                                        <div className="flex flex-col min-w-0 flex-1 gap-1">
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                              <span className="text-sm font-black text-cocoa break-words leading-tight">{item.title}</span>
                                              {item.isPotential && (
                                                <span className="inline-flex items-center gap-0.5 text-[10px] font-black text-amber-800 bg-amber-100 border border-amber-300 px-1.5 py-0.5 rounded-md flex-shrink-0">
                                                  <Coins size={10} className="text-amber-600" />
                                                  潛在花費
                                                </span>
                                              )}
                                            </div>
                                            <span className={`text-[10px] font-bold font-sans tabular-nums ${item.isPotential ? 'text-amber-700/80' : 'text-gray-400'}`}>
                                              {item.type} • {item.date}
                                            </span>
                                            {item.detail && (
                                              <span className="text-[10px] font-bold text-sage font-sans tabular-nums">
                                                {item.detail}
                                              </span>
                                            )}
                                        </div>
                                        <div className="text-right flex items-center gap-2 flex-shrink-0">
                                            {item.missingRate ? (
                                              <div className="text-right">
                                                <span className="text-xs font-black text-cocoa font-sans tabular-nums block">
                                                  {item.currency} {formatTicketAmount(item.origAmount || 0)}
                                                </span>
                                                <span className="text-[10px] font-bold text-amber-700 block">
                                                  {formatMissingRateWarning(item.currency)}
                                                </span>
                                              </div>
                                            ) : (
                                              <span className={`text-sm font-black font-sans tabular-nums tracking-tight ${item.isPotential ? 'text-amber-800' : 'text-cocoa'}`}>
                                                NT$ {Math.round(item.amount).toLocaleString()}
                                              </span>
                                            )}
                                            <ArrowRight size={14} className={item.isPotential ? 'text-amber-400' : 'text-gray-300'}/>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                    </div>
                    
                    <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 pt-3 border-t-2 border-beige-dark mt-auto flex-shrink-0 bg-[#FAF8F2]">
                        <div className="flex items-center justify-between pr-1.5 pb-1.5">
                            <button 
                                type="button"
                                disabled={isReadOnly}
                                title={isReadOnly ? TRIP_READONLY_NOTICE : '刪除成員'}
                                onClick={() => {
                                    if (isReadOnly) return;
                                    setPendingAction({ type: 'delete', payload: selectedMemberData.id });
                                    setPasswordInput('');
                                    setShowPasswordModal(true);
                                }}
                                className="text-xs font-bold text-red-400 hover:text-red-600 transition-colors flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-50 border border-red-200 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                            >
                                <Trash2 size={13} /> 刪除成員
                            </button>
                            <button
                                onClick={() => setSelectedMemberId(null)}
                                className="px-6 py-2.5 bg-sage text-white font-black rounded-xl text-xs shadow-sm hover:bg-sage-dark transition-all cursor-pointer"
                            >
                                關閉
                            </button>
                        </div>
                    </div>
                </div>
            </div>,
            document.body
        )}

        {/* Password Modal */}
        {showPasswordModal && createPortal(
            <div className="fixed inset-0 bg-cocoa/60 z-[400] flex flex-col items-center justify-end sm:justify-center sm:p-4 backdrop-blur-sm animate-fade-in" onClick={() => setShowPasswordModal(false)}>
                <div className={`bg-[#FAF8F2] w-full h-[100dvh] sm:h-auto sm:max-h-[90vh] sm:max-w-sm sm:rounded-[2.5rem] rounded-none p-5 sm:p-6 shadow-2xl border-0 sm:border-4 sm:border-beige-dark flex flex-col justify-between overflow-hidden pt-[max(1.25rem,calc(env(safe-area-inset-top)+0.5rem))] pb-[max(1.25rem,calc(env(safe-area-inset-bottom)+0.5rem))] ${passwordShake ? 'animate-shake' : ''}`} onClick={e => e.stopPropagation()}>
                    <div className="flex justify-between items-center pb-3 border-b-2 border-beige-dark flex-shrink-0 sm:hidden">
                        <h3 className="font-black text-lg text-cocoa">權限確認</h3>
                        <button onClick={() => setShowPasswordModal(false)} className="p-2 bg-white rounded-full text-gray-400 hover:text-red-400 border border-beige-dark shadow-sm transition-colors cursor-pointer">
                            <X size={18}/>
                        </button>
                    </div>
                    <div className="my-auto py-6 text-center">
                        <div className="w-16 h-16 bg-teal-50 text-teal-600 rounded-full flex items-center justify-center mx-auto mb-4 border-2 border-teal-100 shadow-sm"><Lock size={28}/></div>
                        <h3 className="font-black text-xl text-cocoa mb-2">管理員權限確認</h3>
                        <p className="text-gray-400 text-xs font-bold mb-4">請輸入通行密碼進行管理操作</p>
                        <input type="password" value={passwordInput} onChange={e => setPasswordInput(e.target.value)} placeholder="0000" className="w-full max-w-xs mx-auto text-center bg-white border-2 border-beige-dark p-3.5 rounded-2xl outline-none text-xl font-bold shadow-sm" autoFocus />
                    </div>
                    <div className="flex gap-3 pt-3 border-t-2 border-beige-dark mt-auto flex-shrink-0">
                        <button onClick={() => setShowPasswordModal(false)} className="flex-1 py-4 rounded-2xl bg-white text-gray-400 font-bold border-2 border-beige-dark hover:bg-gray-50 transition-colors cursor-pointer">取消</button>
                        <button onClick={handlePasswordConfirm} className="flex-1 py-4 rounded-2xl bg-sage text-white font-bold shadow-hard-sage border-2 border-sage-dark active:translate-y-1 active:shadow-none transition-all cursor-pointer">確認</button>
                    </div>
                </div>
            </div>,
            document.body
        )}

        {/* Add / Edit Member Modal */}
        {showMemberModal && createPortal(
            <div className="fixed inset-0 bg-[#FAF8F2] z-[350] flex flex-col animate-fade-in" onClick={() => setShowMemberModal(false)}>
                <div className="bg-[#FAF8F2] w-full h-full pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
                    <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 flex justify-between items-center pb-3 border-b-2 border-beige-dark flex-shrink-0">
                        <h3 className="font-black text-lg text-cocoa">
                          {pendingAction?.type === 'edit' ? '編輯成員資料' : '新增行程成員'}
                        </h3>
                        <button onClick={() => setShowMemberModal(false)} className="p-2 bg-white rounded-full text-gray-400 hover:text-red-400 border border-beige-dark shadow-sm transition-colors cursor-pointer">
                          <X size={16} />
                        </button>
                    </div>

                    <div className="overflow-y-auto custom-scroll flex-1">
                    <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 py-6 flex flex-col items-center justify-center space-y-6">
                        {/* Avatar Selection preview */}
                        <div className="flex flex-col items-center">
                          <button
                            type="button"
                            onClick={handleOpenAvatarPickerForForm}
                            aria-label="更換頭像"
                            className="w-20 h-20 rounded-full bg-white border-3 border-sage p-1.5 shadow-md cursor-pointer hover:scale-105 transition-all relative group flex items-center justify-center"
                            title="點擊更換頭像"
                          >
                            <span aria-hidden="true" className="inline-flex items-center justify-center">
                              <Avatar
                                id={form.avatar}
                                seed={form.name || '新成員'}
                                size={56}
                              />
                            </span>
                            <div className="absolute inset-0 bg-black/20 rounded-full opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                              <Smile size={24} className="text-white" />
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={handleOpenAvatarPickerForForm}
                            className="mt-3 text-xs font-black text-sage bg-sage-light/70 hover:bg-sage-light px-4 py-1.5 rounded-full border border-sage/40 flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
                          >
                            <Sparkles size={14} />
                            <span>更換頭像</span>
                          </button>
                        </div>

                        <div className="w-full space-y-2 max-w-xs">
                           <label className="text-xs text-gray-400 font-bold ml-1 block">成員姓名</label>
                           <AutoWrapInput 
                               value={form.name} 
                               onChange={e => {
                                 setForm({...form, name: e.target.value});
                                 if (memberNameError) setMemberNameError('');
                               }}
                               onKeyDown={e => {
                                 if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                                   handleSaveMember();
                                 }
                               }}
                               type="text" 
                               className={`w-full bg-white text-cocoa p-3.5 rounded-2xl outline-none border-2 font-black text-center text-lg placeholder-gray-300 shadow-xs ${displayedMemberNameError ? 'border-red-400 focus:border-red-500' : 'border-beige-dark focus:border-sage'}`}
                               placeholder="請輸入成員名稱"
                               autoFocus
                           />
                           {displayedMemberNameError && (
                             <p className="text-xs font-bold text-red-500 text-center" role="alert">
                               {displayedMemberNameError}
                             </p>
                           )}
                        </div>
                    </div>
                    </div>
                    
                    <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 pt-3 border-t-2 border-beige-dark mt-auto flex-shrink-0 bg-[#FAF8F2]">
                      <div className="flex gap-3 pr-1.5 pb-1.5">
                        <button type="button" onClick={() => setShowMemberModal(false)} className="flex-1 py-3 rounded-2xl bg-white text-gray-400 font-black border-2 border-beige-dark hover:bg-gray-50 transition-all text-sm cursor-pointer">
                          取消
                        </button>
                        <button
                          type="button"
                          disabled={isSaveMemberDisabled}
                          onClick={handleSaveMember}
                          className="flex-1 py-3 rounded-2xl bg-sage hover:bg-sage-dark text-white font-black shadow-hard-sage border-2 border-sage-dark active:translate-y-1 active:shadow-none transition-all flex items-center justify-center gap-2 text-sm cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed disabled:shadow-none disabled:active:translate-y-0"
                        >
                          {pendingAction?.type === 'edit' ? (
                            <span>確認修改</span>
                          ) : (
                            <>
                              <Check size={16} strokeWidth={2.5} />
                              <span>儲存</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                </div>
            </div>,
            document.body
        )}

        {/* Avatar Picker Modal */}
        <AvatarPickerModal 
          isOpen={showAvatarPicker}
          onClose={() => setShowAvatarPicker(false)}
          currentAvatar={avatarPickerContext === 'form' ? (form.avatar ?? null) : (selectedMemberData?.avatar || null)}
          memberName={avatarPickerContext === 'form' ? (form.name || '新成員') : (selectedMemberData?.name || '成員')}
          onSelectAvatar={handleSelectAvatar}
        />
    </div>
  );
};

