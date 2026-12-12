
import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { 
  PenTool, List, Wallet, Coins, User, MapPin, Trash2, 
  Receipt, CreditCard, Clock, Check, ArrowLeft, Send, MessageCircle, X,
  ArrowUpRight, ArrowDownLeft, Scale, CheckCircle2, Circle, AlertCircle, HelpCircle,
  Percent, Landmark, PiggyBank, Edit3, Calendar as CalendarIcon, Tag, Users,
  PlusCircle, MinusCircle, ReceiptText, Heart, ShoppingBag, Sparkles, HandCoins,
  Car, Bed, Utensils, Ticket, PieChart as PieChartIcon, Camera, Loader2, Image as ImageIcon
} from 'lucide-react';
import { Expense, Member, Currency, Comment } from '../types';
import { ToggleSwitch, DeleteItemConfirmModal } from './modals';
import { DatePickerField, TimePickerField, DateTimePickerField } from './TimePickerComponents';
import { AutoWrapInput } from './AutoWrapInput';
import { Avatar } from '../src/avatar/Avatar';
import { computeExpenseSplit, computeMemberExpenseSplit, formatExpenseAmount, formatFeeAmount } from '../src/utils/expenseSplit';
import { ExpenseDistributionChart, detectExpenseCategory, ExpenseCategoryKey } from './ExpenseDistributionChart';
import { balanceImagesForDocument, processImageFilesWithCapacity } from '../utils/imageService';
import { Lightbox } from './Lightbox';
import { TRIP_READONLY_NOTICE } from '../src/utils/tripLimits';
import {
  getExchangeRate,
  getAllowedCurrencyCodes,
  isTwdCurrency,
  formatMissingRateWarning,
  formatMissingRatesSummary,
} from '../utils/currency';
import {
  resolveParticipantIds,
  resolveSingleMember,
  parseStrictNumber,
  DELETED_MEMBER_LABEL,
} from '../src/utils/participants';
import { formatLocalDate, formatLocalTime } from '../utils/dateUtils';

interface ExpensesViewProps {
  expenses: Expense[];
  members: Member[];
  currencies: Currency[];
  onAdd: (expense: Omit<Expense, 'id'>) => void;
  onUpdate: (expense: Expense) => void;
  onDelete: (id: string | number) => void;
  onShowToast: (message: string, type: 'success' | 'error') => void;
  highlightId?: string | null;
  tripId?: string;
  onOpenLightbox?: (images: string[], index: number) => void;
  isReadOnly?: boolean;
}

const CATEGORY_OPTIONS: { key: ExpenseCategoryKey; label: string; icon: React.ComponentType<{ size?: number; className?: string }>; color: string }[] = [
  { key: 'transport', label: '交通', icon: Car, color: 'text-sky-600 bg-sky-50 border-sky-200' },
  { key: 'accommodation', label: '住宿', icon: Bed, color: 'text-purple-600 bg-purple-50 border-purple-200' },
  { key: 'dining', label: '餐飲', icon: Utensils, color: 'text-orange-600 bg-orange-50 border-orange-200' },
  { key: 'spot', label: '景點', icon: Ticket, color: 'text-rose-600 bg-rose-50 border-rose-200' },
  { key: 'other', label: '其他', icon: ShoppingBag, color: 'text-stone-600 bg-stone-50 border-stone-200' },
];

export const ExpensesView: React.FC<ExpensesViewProps> = ({ 
  expenses, members, currencies, onAdd, onUpdate, onDelete, onShowToast, highlightId, tripId, onOpenLightbox,
  isReadOnly = false,
}) => {
  const allowedCurrencyCodes = getAllowedCurrencyCodes(currencies);

  const [viewMode, setViewMode] = useState<'general' | 'fund'>('general');
  const [mobileTab, setMobileTab] = useState<'input' | 'list'>(highlightId || isReadOnly ? 'list' : 'input');
  
  // General Form State (store canonical member IDs)
  const [form, setForm] = useState({ 
      amount: '', title: '', currency: 'TWD', payer: members[0]?.id || '', involvedMembers: [] as string[],
      paymentMethod: '現金', location: '', 
      isCreditCard: false, hasServiceFee: false, serviceFeePercentage: '1.5',
      expenseType: 'dining' as ExpenseCategoryKey,
      date: formatLocalDate(new Date()), time: formatLocalTime(new Date())
  });

  // Public Fund Form State (store canonical member IDs)
  const [fundForm, setFundForm] = useState({
      type: 'expense' as 'deposit' | 'expense',
      amount: '', 
      title: '', 
      currency: 'TWD', 
      expenseType: 'dining' as ExpenseCategoryKey,
      payers: [] as string[], // For Batch Deposit
      involvedMembers: [] as string[], // For Expense participants
      date: formatLocalDate(new Date()), 
      time: formatLocalTime(new Date())
  });
  
  const [filter, setFilter] = useState('all');
  
  // Edit State
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [editForm, setEditForm] = useState<any>(null);

  const [settleConfirm, setSettleConfirm] = useState<{ exp: Expense, memberId: string, memberName: string, amount: number | null, origAmount: number, currency: string } | null>(null);
  const [showFundInputModal, setShowFundInputModal] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<string | number | null>(null);

  // Split Expense Image Upload State
  const [formImages, setFormImages] = useState<string[]>([]);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [uploadProgressText, setUploadProgressText] = useState('');
  const [isUploadingEditImage, setIsUploadingEditImage] = useState(false);
  const [editUploadProgressText, setEditUploadProgressText] = useState('');
  const [localLightbox, setLocalLightbox] = useState<{ images: string[]; index: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const editFileInputRef = useRef<HTMLInputElement>(null);

  const listContainerRef = useRef<HTMLDivElement>(null);

  const openPhotoLightbox = (images: string[], index: number) => {
    if (onOpenLightbox) {
      onOpenLightbox(images, index);
    } else {
      setLocalLightbox({ images, index });
    }
  };

  const FUND_SHORTCUTS = ['早餐', '中餐', '晚餐', '加油', '門票', '交通'];

  useEffect(() => {
    if (isReadOnly && mobileTab === 'input') {
      setMobileTab('list');
    }
  }, [isReadOnly, mobileTab]);

  useEffect(() => {
    if (members.length === 0) return;
    setForm(prev => {
      const resolvedPayer = prev.payer ? resolveSingleMember(prev.payer, members) : null;
      const nextPayer =
        resolvedPayer && !resolvedPayer.isMissing && resolvedPayer.id
          ? resolvedPayer.id
          : String(members[0].id);
      const nextInvolved =
        prev.involvedMembers.length === 0
          ? members.map(m => String(m.id))
          : resolveParticipantIds(prev.involvedMembers, members).participantIds;
      const sameInvolved =
        nextInvolved.length === prev.involvedMembers.length &&
        nextInvolved.every((id, i) => id === prev.involvedMembers[i]);
      if (nextPayer === prev.payer && sameInvolved) return prev;
      return { ...prev, payer: nextPayer, involvedMembers: nextInvolved };
    });
  }, [members]);

  useEffect(() => {
    if (highlightId) {
      const targetExp = expenses.find(e => e.id.toString() === highlightId);
      if (targetExp) {
          if (targetExp.category === 'public_fund') setViewMode('fund');
          else setViewMode('general');
          setMobileTab('list');
      }

      setTimeout(() => {
        const element = document.getElementById(`expense-${highlightId}`);
        if (element) {
          element.scrollIntoView({ behavior: 'smooth', block: 'center' });
          element.classList.add('ring-4', 'ring-sage', 'ring-offset-2', 'animate-pulse');
          setTimeout(() => element.classList.remove('ring-4', 'ring-sage', 'ring-offset-2', 'animate-pulse'), 3000);
        }
      }, 300);
    }
  }, [highlightId, expenses]);

  // Helpers
  const calculateTotalWithFee = (amount: number, hasFee: boolean, feePct: number): number => {
      return computeExpenseSplit({
        amount,
        currency: 'TWD',
        exchangeRate: 1,
        hasServiceFee: hasFee,
        serviceFeePercentage: feePct,
        participantCount: 1,
      }).totalWithFee;
  };

  /* Returns null when currency exchange rate is missing from Trip Settings */
  const calculateTWD = (amount: number, currency: string, hasFee: boolean = false, feePct: number = 0): number | null => {
      const rate = getExchangeRate(currency, currencies);
      if (rate === null) return null;
      return computeExpenseSplit({
        amount,
        currency,
        exchangeRate: rate,
        hasServiceFee: hasFee,
        serviceFeePercentage: feePct,
        participantCount: 1,
      }).totalTWD;
  };

  // Filter Expenses by Category
  const generalExpenses = expenses.filter(e => !e.category || e.category === 'general');
  const fundExpenses = expenses.filter(e => e.category === 'public_fund');

  const resolvedActiveFilter = filter === 'all' ? null : resolveSingleMember(filter, members);
  const activeFilterId = filter === 'all' ? 'all' : (resolvedActiveFilter?.id || filter);
  const activeFilterDisplayName =
    filter === 'all' ? '全部' : (resolvedActiveFilter?.member?.name || filter);

  // General Filter (supports both legacy name and canonical member id, no double counting)
  const filteredGeneralExpenses = activeFilterId === 'all' 
    ? generalExpenses 
    : generalExpenses.filter(e => {
        const resolvedPayer = resolveSingleMember(e.payer, members);
        const resolvedInvolved = resolveParticipantIds(e.involvedMembers, members);
        return resolvedPayer.id === activeFilterId || resolvedInvolved.participantIds.includes(activeFilterId);
      });

  let missingGeneralRateCount = 0;
  const totalGeneralTWD = filteredGeneralExpenses.reduce((acc, curr) => {
    const twd = calculateTWD(Number(curr.amount) || 0, curr.currency, curr.hasServiceFee || false, Number(curr.serviceFeePercentage) || 0);
    if (twd === null) {
      missingGeneralRateCount += 1;
      return acc;
    }
    return acc + twd;
  }, 0);

  // Fund Calculations (TWD Total Balance, excluding missing FX records)
  let missingFundRateCount = 0;
  const totalDepositTWD = fundExpenses.filter(e => e.fundType === 'deposit').reduce((acc, curr) => {
    const twd = calculateTWD(Number(curr.amount) || 0, curr.currency);
    if (twd === null) {
      missingFundRateCount += 1;
      return acc;
    }
    return acc + twd;
  }, 0);
  const totalFundExpenseTWD = fundExpenses.filter(e => e.fundType === 'expense').reduce((acc, curr) => {
    const twd = calculateTWD(Number(curr.amount) || 0, curr.currency);
    if (twd === null) {
      missingFundRateCount += 1;
      return acc;
    }
    return acc + twd;
  }, 0);
  const fundBalanceTWD = totalDepositTWD - totalFundExpenseTWD;

  // Currency-wise Balance for Fund
  const fundBalancesByCurrency = fundExpenses.reduce((acc, exp) => {
      const curr = exp.currency || 'TWD';
      if (!acc[curr]) acc[curr] = 0;
      const amount = Number(exp.amount) || 0;
      if (exp.fundType === 'deposit') acc[curr] += amount;
      else acc[curr] -= amount;
      return acc;
  }, {} as Record<string, number>);

  // Split Expense Image Handlers
  const handleFormImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setIsUploadingImage(true);
    setUploadProgressText(`1/${files.length}`);
    try {
      const result = await processImageFilesWithCapacity(formImages, files, {
        tripId,
        onProgress: (current, total) => setUploadProgressText(`${current}/${total}`),
      });
      setFormImages(result.images);
      if (result.notice) {
        onShowToast(
          result.notice,
          result.limitReached || result.notice.includes('無法讀取') ? 'error' : 'success'
        );
      }
    } catch (err) {
      console.error('圖片上傳失敗', err);
      onShowToast('圖片處理失敗，請重試', 'error');
    } finally {
      setIsUploadingImage(false);
      setUploadProgressText('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleEditImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0 || !editForm) return;
    const currentImgs: string[] = editForm.images || [];
    setIsUploadingEditImage(true);
    setEditUploadProgressText(`1/${files.length}`);
    try {
      const result = await processImageFilesWithCapacity(currentImgs, files, {
        tripId,
        onProgress: (current, total) => setEditUploadProgressText(`${current}/${total}`),
      });
      setEditForm((prev: any) => prev ? { ...prev, images: result.images } : prev);
      if (result.notice) {
        onShowToast(
          result.notice,
          result.limitReached || result.notice.includes('無法讀取') ? 'error' : 'success'
        );
      }
    } catch (err) {
      console.error('圖片上傳失敗', err);
      onShowToast('圖片處理失敗，請重試', 'error');
    } finally {
      setIsUploadingEditImage(false);
      setEditUploadProgressText('');
      if (editFileInputRef.current) editFileInputRef.current.value = '';
    }
  };

  // Handlers
  const handleAddGeneral = async () => {
    if (isReadOnly) return;
    if (!form.title.trim()) {
        onShowToast("請填寫金額與項目", "error");
        return;
    }
    const parsedAmount = parseStrictNumber(form.amount);
    if (!parsedAmount.ok) {
        onShowToast("請輸入有效的金額", "error");
        return;
    }
    let feePct = 0;
    if (form.hasServiceFee) {
      const parsedFee = parseStrictNumber(form.serviceFeePercentage);
      if (!parsedFee.ok) {
        onShowToast("請輸入有效的手續費百分比", "error");
        return;
      }
      feePct = parsedFee.value;
    }
    const resolvedInvolved = resolveParticipantIds(form.involvedMembers, members);
    if (resolvedInvolved.participantIds.length === 0) {
      onShowToast("請至少選一位分攤的人", "error");
      return;
    }
    const resolvedPayer = resolveSingleMember(form.payer, members);
    const payerId = (!resolvedPayer.isMissing && resolvedPayer.id) ? resolvedPayer.id : (members[0]?.id || form.payer);

    const finalImages = formImages.length > 0 ? await balanceImagesForDocument(formImages) : [];
    onAdd({
        category: 'general',
        expenseType: form.expenseType,
        amount: parsedAmount.value,
        title: form.title.trim(),
        currency: form.currency,
        payer: payerId,
        involvedMembers: resolvedInvolved.participantIds,
        settledMembers: payerId ? [payerId] : [],
        paymentMethod: form.isCreditCard ? '信用卡' : '現金',
        isCreditCard: form.isCreditCard,
        hasServiceFee: form.hasServiceFee,
        serviceFeePercentage: form.hasServiceFee ? feePct : 0,
        location: form.location,
        image: finalImages[0] || null, images: finalImages, date: form.date, time: form.time, comments: []
    });
    setForm({ ...form, amount: '', title: '' });
    setFormImages([]);
    onShowToast("已新增", "success");
    setMobileTab('list');
  };

  const handleAddFund = () => {
      if (isReadOnly) return;
      if (!fundForm.title.trim()) {
          onShowToast("請填寫金額與項目", "error");
          return;
      }
      const parsedAmount = parseStrictNumber(fundForm.amount);
      if (!parsedAmount.ok) {
          onShowToast("請輸入有效的金額", "error");
          return;
      }

      if (fundForm.type === 'deposit') {
          const resolvedPayers = resolveParticipantIds(fundForm.payers, members);
          if (resolvedPayers.participantIds.length === 0) {
              onShowToast("請至少選一位繳款人", "error");
              return;
          }
          resolvedPayers.participantIds.forEach(payerId => {
              onAdd({
                  category: 'public_fund',
                  fundType: 'deposit',
                  amount: parsedAmount.value,
                  title: fundForm.title.trim(),
                  currency: fundForm.currency,
                  payer: payerId,
                  involvedMembers: [], 
                  paymentMethod: '現金',
                  location: '',
                  image: null, images: [], date: fundForm.date, time: fundForm.time, comments: []
              });
          });
          onShowToast(`已新增 ${resolvedPayers.participantIds.length} 筆入金紀錄`, "success");
      } else {
          const resolvedInvolved = resolveParticipantIds(fundForm.involvedMembers, members);
          if (resolvedInvolved.participantIds.length === 0) {
              onShowToast("請至少選一位分攤的人", "error");
              return;
          }
          onAdd({
              category: 'public_fund',
              fundType: 'expense',
              expenseType: fundForm.expenseType,
              amount: parsedAmount.value,
              title: fundForm.title.trim(),
              currency: fundForm.currency,
              payer: '公費',
              involvedMembers: resolvedInvolved.participantIds,
              paymentMethod: '現金',
              location: '',
              image: null, images: [], date: fundForm.date, time: fundForm.time, comments: []
          });
          onShowToast("已記錄支出", "success");
      }
      
      setFundForm({ ...fundForm, amount: '', title: '' });
      setShowFundInputModal(false);
  };

  const handleEditClick = (exp: Expense) => {
      if (isReadOnly) return;
      const existingImages = exp.images && exp.images.length > 0 ? exp.images : (exp.image ? [exp.image] : []);
      const resolvedPayer = resolveSingleMember(exp.payer, members);
      const resolvedInvolved = resolveParticipantIds(exp.involvedMembers, members);
      setEditingExpense(exp);
      setEditForm({
          amount: String(exp.amount ?? ''),
          title: exp.title,
          currency: exp.currency,
          payer: resolvedPayer.isPublicFund ? '公費' : (resolvedPayer.id || exp.payer),
          involvedMembers: [...resolvedInvolved.participantIds, ...resolvedInvolved.missingEntries],
          paymentMethod: exp.paymentMethod,
          isCreditCard: exp.isCreditCard,
          hasServiceFee: Boolean(exp.hasServiceFee),
          serviceFeePercentage:
            exp.serviceFeePercentage !== undefined && exp.serviceFeePercentage !== null
              ? String(exp.serviceFeePercentage)
              : '1.5',
          expenseType: exp.expenseType || detectExpenseCategory(exp),
          date: exp.date, time: exp.time,
          fundType: exp.fundType,
          category: exp.category,
          images: existingImages
      });
      setShowEditModal(true);
  };

  const handleSaveEdit = async () => {
      if (isReadOnly) return;
      if (!editingExpense || !editForm) return;

      const parsedAmount = parseStrictNumber(editForm.amount);
      if (!parsedAmount.ok) {
          onShowToast("請輸入有效的金額", "error");
          return;
      }

      if (editForm.fundType !== 'deposit' && !String(editForm.title || '').trim()) {
          onShowToast("請填寫項目名稱", "error");
          return;
      }

      let feePct = 0;
      if (!editForm.fundType && editForm.hasServiceFee) {
          const parsedFee = parseStrictNumber(editForm.serviceFeePercentage);
          if (!parsedFee.ok) {
              onShowToast("請輸入有效的手續費百分比", "error");
              return;
          }
          feePct = parsedFee.value;
      }

      let nextInvolvedMembers: string[] = [];
      if (!editForm.fundType || editForm.fundType === 'expense') {
          const resolvedInvolved = resolveParticipantIds(editForm.involvedMembers, members);
          nextInvolvedMembers = [...resolvedInvolved.participantIds, ...resolvedInvolved.missingEntries];
          if (nextInvolvedMembers.length === 0) {
              onShowToast("請至少選一位分攤的人", "error");
              return;
          }
      }

      const resolvedPayer = resolveSingleMember(editForm.payer, members);
      const nextPayer = resolvedPayer.isPublicFund
          ? '公費'
          : (resolvedPayer.id || editForm.payer);

      const resolvedSettled = resolveParticipantIds(editingExpense.settledMembers, members);
      const retainedMissingSettled = resolvedSettled.missingEntries.filter(
        entry => nextInvolvedMembers.includes(entry) || entry === nextPayer
      );
      const nextSettled = Array.from(
        new Set([
          ...resolvedSettled.participantIds,
          ...retainedMissingSettled,
          ...(!editForm.fundType && nextPayer ? [nextPayer] : []),
        ])
      );

      const finalImages = !editForm.fundType
          ? (editForm.images && editForm.images.length > 0 ? await balanceImagesForDocument(editForm.images) : [])
          : (editingExpense.images || []);
      onUpdate({
          ...editingExpense,
          amount: parsedAmount.value,
          title: String(editForm.title || '').trim(),
          currency: editForm.currency,
          payer: nextPayer,
          involvedMembers: nextInvolvedMembers,
          settledMembers: !editForm.fundType ? nextSettled : editingExpense.settledMembers,
          paymentMethod: editForm.isCreditCard ? '信用卡' : '現金',
          isCreditCard: editForm.isCreditCard,
          hasServiceFee: editForm.hasServiceFee,
          serviceFeePercentage: editForm.hasServiceFee ? feePct : 0,
          expenseType: editForm.expenseType,
          date: editForm.date,
          time: editForm.time,
          ...(!editForm.fundType ? { images: finalImages, image: finalImages[0] || null } : {})
      });
      setShowEditModal(false);
      setEditingExpense(null);
      onShowToast("修改成功", "success");
  };

  const handleDeleteClick = (id: string | number) => {
      if (isReadOnly) return;
      setItemToDelete(id);
  };

  const confirmDelete = () => {
    if (isReadOnly) return;
    if (itemToDelete !== null) {
        onDelete(itemToDelete);
        setItemToDelete(null);
        setShowEditModal(false);
        onShowToast("已刪除", "success");
    }
  };

  const performToggle = (exp: Expense, targetMemberId: string, targetDisplayName?: string) => {
      if (isReadOnly) return;
      const targetMember = members.find(m => m.id === targetMemberId || m.name === targetMemberId);
      const canonicalId = targetMember?.id || targetMemberId;
      const displayName = targetDisplayName || targetMember?.name || targetMemberId;

      if (settleConfirm) {
          const resolvedSettled = resolveParticipantIds(exp.settledMembers, members);
          const updatedSettled = Array.from(
            new Set([...resolvedSettled.participantIds, ...resolvedSettled.missingEntries, canonicalId])
          );
          onUpdate({ ...exp, settledMembers: updatedSettled });
          setSettleConfirm(null);
          onShowToast("已標記為已繳款", "success");
      } else {
          const resolvedPayer = resolveSingleMember(exp.payer, members);
          if (resolvedPayer.id === canonicalId) return;

          const resolvedSettled = resolveParticipantIds(exp.settledMembers, members);
          const isSettled = resolvedSettled.participantIds.includes(canonicalId) || resolvedSettled.missingEntries.includes(canonicalId);
          if (isSettled) {
              if (window.confirm(`確定要將 ${displayName} 標記為未繳款嗎？`)) {
                  const updatedSettled = [
                    ...resolvedSettled.participantIds.filter(id => id !== canonicalId),
                    ...resolvedSettled.missingEntries.filter(entry => entry !== canonicalId),
                  ];
                  onUpdate({ ...exp, settledMembers: updatedSettled });
              }
          } else {
              const split = computeMemberExpenseSplit({
                amount: Number(exp.amount) || 0,
                currency: exp.currency || 'TWD',
                currencies,
                hasServiceFee: Boolean(exp.hasServiceFee),
                serviceFeePercentage: Number(exp.serviceFeePercentage) || 0,
                participants: exp.involvedMembers || [],
                members,
              });
              setSettleConfirm({
                exp,
                memberId: canonicalId,
                memberName: displayName,
                amount: split.missingRate ? null : split.perPersonTWD,
                origAmount: split.perPersonOrig,
                currency: exp.currency || 'TWD',
              });
          }
      }
  };

  const toggleGeneralInvolved = (memberId: string) => {
      setForm(prev => {
          const current = prev.involvedMembers;
          if (current.includes(memberId)) return { ...prev, involvedMembers: current.filter(m => m !== memberId) };
          return { ...prev, involvedMembers: [...current, memberId] };
      });
  };

  const toggleFundPayer = (memberId: string) => {
      setFundForm(prev => {
          const current = prev.payers;
          if (current.includes(memberId)) return { ...prev, payers: current.filter(m => m !== memberId) };
          return { ...prev, payers: [...current, memberId] };
      });
  };

  const toggleFundInvolved = (memberId: string) => {
      setFundForm(prev => {
          const current = prev.involvedMembers;
          if (current.includes(memberId)) return { ...prev, involvedMembers: current.filter(m => m !== memberId) };
          return { ...prev, involvedMembers: [...current, memberId] };
      });
  };

  // Grouping & Sorting Logic
  const groupedGeneralExpenses = filteredGeneralExpenses.reduce((acc, exp) => {
    const date = exp.date;
    if (!acc[date]) acc[date] = [];
    acc[date].push(exp);
    return acc;
  }, {} as Record<string, Expense[]>);
  const sortedGeneralDates = Object.keys(groupedGeneralExpenses).sort((a, b) => b.localeCompare(a));

  const groupedFundExpenses = fundExpenses.reduce((acc, exp) => {
    const date = exp.date;
    if (!acc[date]) acc[date] = [];
    acc[date].push(exp);
    return acc;
  }, {} as Record<string, Expense[]>);
  const sortedFundDates = Object.keys(groupedFundExpenses).sort((a, b) => b.localeCompare(a));

  // --- Sub-Components ---

  const MemberStats = () => {
      if (filter === 'all') return null;
      const filterMember = members.find(m => m.id === filter || m.name === filter);
      const filterId = filterMember?.id || filter;
      const filterDisplayName = filterMember?.name || filter;
      
      let paidUpfrontTWD = 0;
      let myOwnShareTWD = 0;
      let waitingFromOthers = 0;
      let pendingToOthers = 0;
      let missingStatsCount = 0;

      generalExpenses.forEach(exp => {
        const split = computeMemberExpenseSplit({
          amount: Number(exp.amount) || 0,
          currency: exp.currency || 'TWD',
          currencies,
          hasServiceFee: Boolean(exp.hasServiceFee),
          serviceFeePercentage: Number(exp.serviceFeePercentage) || 0,
          participants: exp.involvedMembers || [],
          members,
        });
        if (split.missingRate) {
          const resolvedPayer = resolveSingleMember(exp.payer, members);
          if (resolvedPayer.id === filterId || split.participantIds.includes(filterId)) {
            missingStatsCount += 1;
          }
          return;
        }

        const expTWD = split.totalTWD;
        const splitCount = split.participantCount;
        const perPersonShare = splitCount > 0 ? expTWD / splitCount : 0;

        const resolvedPayer = resolveSingleMember(exp.payer, members);
        const resolvedSettled = resolveParticipantIds(exp.settledMembers, members);

        if (resolvedPayer.id === filterId) {
            paidUpfrontTWD += expTWD;
            split.participantIds.forEach(mId => {
                if (mId === filterId) myOwnShareTWD += perPersonShare;
                else {
                    const isSettled = resolvedSettled.participantIds.includes(mId);
                    if (!isSettled) waitingFromOthers += perPersonShare;
                }
            });
            split.missingEntries.forEach(entry => {
                const isSettled = resolvedSettled.missingEntries.includes(entry);
                if (!isSettled) waitingFromOthers += perPersonShare;
            });
        } else if (split.participantIds.includes(filterId)) {
            myOwnShareTWD += perPersonShare;
            const isSettled = resolvedSettled.participantIds.includes(filterId);
            if (!isSettled) pendingToOthers += perPersonShare;
        }
      });

      return (
        <div className="mb-8 bg-white p-6 rounded-[2.5rem] border-2 border-sage shadow-hard-sm animate-scale-in relative overflow-hidden">
            <div className="absolute top-0 right-0 p-4 opacity-5"><HelpCircle size={80}/></div>
            <div className="flex justify-between items-center mb-6">
                <div className="flex items-center gap-3">
                    <div aria-hidden="true" className="bg-beige p-1.5 rounded-2xl border border-beige-dark flex items-center justify-center">
                      <Avatar id={filterMember?.avatar} seed={filterDisplayName} size={40} />
                    </div>
                    <div>
                        <h4 className="font-black text-cocoa text-xl">{filterDisplayName} 的分帳結報</h4>
                        {missingStatsCount > 0 && (
                          <p className="text-xs font-bold text-amber-700 mt-0.5 flex items-center gap-1">
                            <AlertCircle size={12} className="flex-shrink-0" />
                            <span>{formatMissingRatesSummary(missingStatsCount)}</span>
                          </p>
                        )}
                    </div>
                </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
                <div className={`p-4 rounded-3xl border-2 transition-all ${waitingFromOthers > 0 ? 'bg-blue-50 border-blue-200 ring-4 ring-blue-50' : 'bg-gray-50 border-beige-dark opacity-50'}`}>
                    <div className="text-[10px] font-black text-blue-500 uppercase tracking-widest mb-1 flex items-center gap-1.5"><Coins size={12}/> 尚須收回 (待收)</div>
                    <div className={`text-2xl font-black font-mono ${waitingFromOthers > 0 ? 'text-blue-600' : 'text-gray-400'}`}>NT$ {Math.round(waitingFromOthers).toLocaleString()}</div>
                </div>
                <div className={`p-4 rounded-3xl border-2 transition-all ${pendingToOthers > 0 ? 'bg-red-50 border-red-200 ring-4 ring-red-50' : 'bg-gray-50 border-beige-dark opacity-50'}`}>
                    <div className="text-[10px] font-black text-red-500 uppercase tracking-widest mb-1 flex items-center gap-1.5"><Scale size={12}/> 尚須補繳 (欠款)</div>
                    <div className={`text-2xl font-black font-mono ${pendingToOthers > 0 ? 'text-red-600' : 'text-gray-400'}`}>NT$ {Math.round(pendingToOthers).toLocaleString()}</div>
                </div>
            </div>
        </div>
      );
  };

  const renderFormSplitSummaryCard = (
    rawAmount: number | string,
    currency: string,
    hasServiceFee: boolean,
    rawFeePct: number | string,
    participantsInput: string[]
  ) => {
    const parsedAmt = parseStrictNumber(rawAmount);
    const amountNum = parsedAmt.ok ? parsedAmt.value : 0;
    const hasAmountInput = parsedAmt.ok && amountNum > 0;
    const parsedFee = parseStrictNumber(rawFeePct);
    const feePctNum = parsedFee.ok ? parsedFee.value : 0;
    const targetCurrency = currency || 'TWD';
    const split = computeMemberExpenseSplit({
      amount: amountNum,
      currency: targetCurrency,
      currencies,
      hasServiceFee,
      serviceFeePercentage: feePctNum,
      participants: participantsInput,
      members,
    });

    return (
      <div
        aria-live="polite"
        className="bg-[#2D5037] text-white p-4 rounded-2xl shadow-sm space-y-2 border border-[#23402B]"
      >
        <div className="flex justify-between items-center text-xs font-bold text-white/85">
          <span>總價</span>
          <span className="font-sans tabular-nums font-black text-white">
            {hasAmountInput ? `${targetCurrency} ${formatExpenseAmount(split.baseAmount, 6)}` : '—'}
          </span>
        </div>

        {split.feeEnabled && (
          <div className="flex justify-between items-center text-xs font-bold text-white/85">
            <span>{split.feePercentage >= 0 ? `＋ 手續費 ${split.feePercentage}%` : `折扣／手續費 ${split.feePercentage}%`}</span>
            <span className="font-sans tabular-nums font-black text-white">
              {hasAmountInput ? `${targetCurrency} ${formatFeeAmount(split.feeAmount)}` : '—'}
            </span>
          </div>
        )}

        <div className="flex justify-between items-center text-xs font-bold text-white/85">
          <span>{split.feeEnabled ? '合計 (含手續費)' : '合計'}</span>
          <span className="font-sans tabular-nums font-black text-white">
            {hasAmountInput ? (
              <>
                {targetCurrency} {formatExpenseAmount(split.totalWithFee, 6)}
                {!isTwdCurrency(targetCurrency) && !split.missingRate && (
                  <span className="text-emerald-100/80 font-bold ml-1.5">
                    (≈ NT$ {Math.round(split.totalTWD).toLocaleString('en-US')})
                  </span>
                )}
              </>
            ) : (
              '—'
            )}
          </span>
        </div>

        {split.missingRate && !isTwdCurrency(targetCurrency) && (
          <div className="text-[11px] font-bold text-amber-200 bg-amber-900/40 border border-amber-400/40 rounded-lg px-2.5 py-1 flex items-center gap-1.5">
            <AlertCircle size={12} className="flex-shrink-0" />
            <span>{formatMissingRateWarning(targetCurrency)}</span>
          </div>
        )}

        <div className="flex justify-between items-center text-xs font-bold text-white/85">
          <span>÷ 人數</span>
          <span className="font-sans tabular-nums font-black text-white">
            {split.participantCount} 人
          </span>
        </div>

        <div className="pt-2.5 mt-1 border-t border-white/20">
          <div className="flex justify-between items-baseline gap-2">
            <span className="text-sm font-black text-white">每人應付</span>
            <span className="text-2xl font-black text-white font-sans tabular-nums tracking-tight">
              {hasAmountInput && split.participantCount > 0
                ? isTwdCurrency(targetCurrency)
                  ? `NT$ ${Math.round(split.perPersonTWD).toLocaleString('en-US')}`
                  : `${targetCurrency} ${formatExpenseAmount(split.perPersonOrig)}`
                : '—'}
            </span>
          </div>
          <p className="text-[11px] font-bold text-emerald-100/90 mt-1 text-right font-sans tabular-nums">
            {hasAmountInput && split.participantCount > 0
              ? !isTwdCurrency(targetCurrency)
                ? split.missingRate
                  ? `${formatMissingRateWarning(targetCurrency)} · ${split.feeEnabled ? '已含手續費' : '未加計手續費'}`
                  : `≈ NT$ ${Math.round(split.perPersonTWD).toLocaleString('en-US')} · ${split.feeEnabled ? '已含手續費' : '未加計手續費'}`
                : split.feeEnabled
                  ? '已含手續費'
                  : '未加計手續費'
              : split.participantCount === 0 && hasAmountInput
                ? '請至少選一位分攤的人'
                : '輸入金額後自動計算'}
          </p>
        </div>
      </div>
    );
  };

  return (
    <div className="w-full mx-auto lg:p-0 pb-48 lg:pb-0" ref={listContainerRef}>
       {/* Mode Switcher */}
       <div className="sticky top-0 z-40 bg-beige/95 backdrop-blur-md px-4 pt-3 pb-2 border-b border-beige-dark/50 mb-4">
            <div className="bg-white p-1.5 rounded-full flex text-sm font-bold text-gray-400 border-2 border-beige-dark shadow-sm w-full mb-3">
                <button onClick={() => setViewMode('general')} className={`flex-1 py-2.5 rounded-full transition-all flex items-center justify-center gap-1.5 ${viewMode === 'general' ? 'bg-cocoa text-white shadow-md' : 'text-gray-400'}`}><Receipt size={16} /> 分帳記帳</button>
                <button onClick={() => setViewMode('fund')} className={`flex-1 py-2.5 rounded-full transition-all flex items-center justify-center gap-1.5 ${viewMode === 'fund' ? 'bg-teal-600 text-white shadow-md' : 'text-gray-400'}`}><PiggyBank size={16} /> 公費管理</button>
            </div>
            
            {/* Tab Switcher */}
            {viewMode === 'general' && (
                <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={isReadOnly}
                      onClick={() => !isReadOnly && setMobileTab('input')}
                      title={isReadOnly ? TRIP_READONLY_NOTICE : undefined}
                      className={`flex-1 py-2.5 rounded-xl text-xs font-black transition-all border-2 disabled:opacity-45 disabled:cursor-not-allowed ${mobileTab === 'input' ? 'bg-sage border-sage text-white shadow-sm' : 'bg-white border-beige-dark text-gray-400 hover:bg-gray-50'}`}
                    >
                      新增支出
                    </button>
                    <button type="button" onClick={() => setMobileTab('list')} className={`flex-1 py-2.5 rounded-xl text-xs font-black transition-all border-2 ${mobileTab === 'list' ? 'bg-sage border-sage text-white shadow-sm' : 'bg-white border-beige-dark text-gray-400 hover:bg-gray-50'}`}>查看明細</button>
                </div>
            )}
       </div>

       {/* === GENERAL (SPLIT) MODE === */}
       {viewMode === 'general' && (
         <div className="px-4 w-full max-w-md mx-auto">
            {isReadOnly && (
              <div className="mb-4 bg-[#FFF8EA] border border-[#E7D4AF] text-[#6E5322] px-4 py-2.5 rounded-2xl text-xs font-bold flex items-center gap-2">
                <AlertCircle size={15} className="flex-shrink-0 text-[#9E6A03]" />
                <span>{TRIP_READONLY_NOTICE}</span>
              </div>
            )}
            {mobileTab === 'input' && (
              <div className="flex flex-col gap-6 animate-fade-in">
                <div className="bg-white p-5 rounded-[2rem] shadow-hard-sm border-2 border-beige-dark mb-10">
                    <h3 className="font-black text-cocoa mb-4 flex items-center gap-2 text-lg"><Wallet className="text-sage" size={24}/> 新增分帳支出</h3>
                    <div className="space-y-3">
                        <div className="grid grid-cols-2 gap-2">
                            <DatePickerField
                                label="日期"
                                value={form.date}
                                onChange={val => setForm({...form, date: val})}
                                themeColor="sage"
                            />
                            <TimePickerField
                                label="時間"
                                value={form.time}
                                onChange={val => setForm({...form, time: val})}
                                themeColor="sage"
                            />
                        </div>
                        
                        <div className="flex bg-beige/30 p-1 rounded-2xl border-2 border-beige-dark mb-1">
                            <button onClick={() => setForm({...form, isCreditCard: false})} className={`flex-1 py-2 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1 ${!form.isCreditCard ? 'bg-white text-orange-400 shadow-sm border border-beige-dark' : 'text-gray-400'}`}><Coins size={14}/> 現金支付</button>
                            <button onClick={() => setForm({...form, isCreditCard: true})} className={`flex-1 py-2 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1 ${form.isCreditCard ? 'bg-white text-blue-500 shadow-sm border border-beige-dark' : 'text-gray-400'}`}><CreditCard size={14}/> 信用卡</button>
                        </div>

                        <div className="grid grid-cols-4 gap-2">
                            <div className="col-span-3 bg-white p-3 rounded-xl border-2 border-beige-dark shadow-sm">
                                <label className="text-[10px] text-gray-400 block mb-1 font-bold">金額</label>
                                <input type="number" step="any" value={form.amount} onChange={e => setForm({...form, amount: e.target.value})} className="w-full bg-transparent text-cocoa outline-none font-black text-xl" placeholder="0" />
                            </div>
                            <div className="bg-white p-3 rounded-xl border-2 border-beige-dark shadow-sm overflow-hidden">
                                <label className="text-[10px] text-gray-400 block mb-1 font-bold">幣別</label>
                                <select value={form.currency} onChange={e => setForm({...form, currency: e.target.value})} className="w-full bg-transparent text-cocoa outline-none font-bold text-xs">
                                    {allowedCurrencyCodes.map(code => (<option key={code} value={code}>{code}</option>))}
                                </select>
                            </div>
                        </div>

                        <div className="flex items-center justify-between mt-2 mb-1 px-1">
                            <ToggleSwitch checked={form.hasServiceFee} onChange={(checked) => setForm({...form, hasServiceFee: checked})} label="額外手續費/稅金" colorClass="bg-blue-400" />
                            {form.hasServiceFee && (
                                <div className="flex items-center gap-1 bg-white px-2 py-1 rounded-lg border border-beige-dark shadow-sm">
                                    <input type="number" step="any" value={form.serviceFeePercentage} onChange={e => setForm({...form, serviceFeePercentage: e.target.value})} className="w-14 bg-transparent text-xs font-bold text-center outline-none text-cocoa border-b border-gray-200" placeholder="1.5"/>
                                    <span className="text-xs font-bold text-gray-400">%</span>
                                </div>
                            )}
                        </div>

                        <div className="bg-white p-3 rounded-xl border-2 border-beige-dark shadow-sm">
                            <label className="text-[10px] text-gray-400 block mb-1.5 font-bold">支出類別</label>
                            <div className="grid grid-cols-5 gap-1.5">
                                {CATEGORY_OPTIONS.map(cat => {
                                    const Icon = cat.icon;
                                    const isSelected = form.expenseType === cat.key;
                                    return (
                                        <button
                                            key={cat.key}
                                            type="button"
                                            onClick={() => setForm({ ...form, expenseType: cat.key })}
                                            className={`py-2 px-1 rounded-xl flex flex-col items-center justify-center gap-1 border-2 transition-all text-xs font-black ${
                                                isSelected 
                                                    ? `${cat.color} shadow-sm scale-105` 
                                                    : 'bg-beige/20 text-gray-400 border-beige-dark hover:bg-beige/40'
                                            }`}
                                        >
                                            <Icon size={16} />
                                            <span className="text-[10px]">{cat.label}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        <div className="bg-white p-3 rounded-xl border-2 border-beige-dark shadow-sm">
                            <label className="text-[10px] text-gray-400 block mb-1 font-bold">項目名稱</label>
                            <AutoWrapInput value={form.title} onChange={e => setForm({...form, title: e.target.value})} className="w-full bg-transparent text-cocoa outline-none font-bold" placeholder="例如：藥妝店購物"/>
                        </div>

                        {renderFormSplitSummaryCard(
                            form.amount,
                            form.currency,
                            form.hasServiceFee,
                            form.serviceFeePercentage,
                            form.involvedMembers
                        )}

                        <div>
                            <label className="text-[10px] text-gray-400 block mb-2 font-bold ml-1 flex items-center gap-1"><User size={12}/> 付款人 (誰墊付?)</label>
                            <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">{members.map(m => (<button key={m.id} type="button" onClick={() => setForm({...form, payer: m.id})} className={`flex items-center gap-1.5 pl-2 pr-3.5 py-1.5 rounded-full text-xs border-2 whitespace-nowrap font-bold transition-all ${form.payer === m.id ? 'bg-sage text-white border-sage shadow-md' : 'bg-white text-gray-500 border-beige-dark'}`}><span aria-hidden="true" className="inline-flex flex-none rounded-full overflow-hidden bg-white"><Avatar id={m.avatar} seed={m.name} size={24} /></span><span>{m.name}</span></button>))}</div>
                        </div>

                        <div className="bg-white p-3 rounded-xl border-2 border-beige-dark shadow-sm">
                            <div className="flex justify-between items-center mb-2">
                                <label className="text-[10px] text-gray-400 font-bold block flex items-center gap-1"><Users size={12}/> 參與分攤成員</label>
                                <div className="flex gap-2">
                                    <button type="button" onClick={() => setForm({...form, involvedMembers: members.map(m => m.id)})} className="text-[10px] bg-white border-2 border-beige-dark text-cocoa font-bold px-3 py-1.5 rounded-lg shadow-sm hover:bg-beige active:scale-95 transition-all">全選</button>
                                    <button type="button" onClick={() => setForm({...form, involvedMembers: []})} className="text-[10px] bg-white border-2 border-beige-dark text-gray-400 font-bold px-3 py-1.5 rounded-lg shadow-sm hover:bg-gray-50 active:scale-95 transition-all">清除</button>
                                </div>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                {members.map(m => (
                                    <button key={m.id} type="button" onClick={() => toggleGeneralInvolved(m.id)} className={`flex items-center gap-1.5 pl-2 pr-3 py-1.5 rounded-lg text-xs font-bold border-2 transition-all ${form.involvedMembers.includes(m.id) ? 'bg-orange-50 text-orange-500 border-orange-200' : 'bg-white text-gray-400 border-beige-dark'}`}>
                                        <span aria-hidden="true" className="inline-flex flex-none rounded-full overflow-hidden"><Avatar id={m.avatar} seed={m.name} size={24} /></span>
                                        <span>{m.name}</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                        <div className="bg-white p-3 rounded-xl border-2 border-beige-dark shadow-sm">
                            <div className="flex justify-between items-center mb-2">
                                <label className="text-[10px] text-gray-400 font-bold block flex items-center gap-1"><Camera size={12}/> 收據 / 支出照片</label>
                                <button
                                    type="button"
                                    onClick={() => fileInputRef.current?.click()}
                                    disabled={isUploadingImage}
                                    className="text-[10px] bg-sage-light text-sage-dark border border-sage/30 font-bold px-3 py-1.5 rounded-lg shadow-sm hover:bg-sage hover:text-white active:scale-95 transition-all flex items-center gap-1 disabled:opacity-50"
                                >
                                    {isUploadingImage ? <Loader2 size={12} className="animate-spin"/> : <ImageIcon size={12}/>}
                                    <span>{isUploadingImage ? `處理中 ${uploadProgressText}` : '上傳照片'}</span>
                                </button>
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    accept="image/*"
                                    multiple
                                    className="hidden"
                                    onChange={handleFormImageUpload}
                                />
                            </div>
                            {formImages.length > 0 ? (
                                <div className="grid grid-cols-4 gap-2 pt-1">
                                    {formImages.map((imgUrl, idx) => (
                                        <div key={idx} className="relative aspect-square rounded-xl overflow-hidden border border-beige-dark bg-gray-100 group/thumb">
                                            <img
                                                src={imgUrl}
                                                alt={`支出照片 ${idx + 1}`}
                                                onClick={() => openPhotoLightbox(formImages, idx)}
                                                className="w-full h-full object-cover cursor-pointer"
                                            />
                                            <button
                                                type="button"
                                                onClick={() => setFormImages(prev => prev.filter((_, i) => i !== idx))}
                                                className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-red-500 transition-colors"
                                                title="移除照片"
                                            >
                                                <X size={11} />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <button
                                    type="button"
                                    onClick={() => fileInputRef.current?.click()}
                                    disabled={isUploadingImage}
                                    className="w-full py-3 rounded-xl border-2 border-dashed border-beige-dark text-xs font-bold text-gray-400 hover:border-sage hover:text-sage transition-colors flex items-center justify-center gap-1.5"
                                >
                                    <Camera size={14} /> 點擊選擇收據或照片 (支援多張)
                                </button>
                            )}
                        </div>
                    </div>
                    <button onClick={handleAddGeneral} disabled={isUploadingImage || isReadOnly} title={isReadOnly ? TRIP_READONLY_NOTICE : undefined} className="w-full mt-6 bg-sage text-white py-4 rounded-2xl font-black shadow-hard-sage border-2 border-sage-dark flex items-center justify-center gap-2 text-lg active:translate-y-1 active:shadow-none transition-all disabled:opacity-45 disabled:cursor-not-allowed"><Check size={24}/> 確認記帳</button>
                </div>
              </div>
            )}

            {mobileTab === 'list' && (
              <div className="pb-32 w-full animate-fade-in">
                <div className="mb-4 overflow-x-auto no-scrollbar py-2 flex gap-2.5 items-center">
                    <button onClick={() => setFilter('all')} className={`flex-shrink-0 px-5 py-2.5 rounded-full border-2 font-black text-sm transition-all ${filter === 'all' ? 'bg-cocoa text-white border-cocoa shadow-md' : 'bg-white text-gray-400 border-beige-dark'}`}>全部</button>
                    {members.map(m => (
                        <button key={m.id} onClick={() => setFilter(m.id)} className={`flex-shrink-0 flex items-center gap-2 pl-2.5 pr-4 py-1.5 rounded-full border-2 transition-all ${filter === m.id ? 'bg-sage text-white border-sage shadow-md scale-105' : 'bg-white text-gray-500 border-beige-dark'}`}>
                            <span aria-hidden="true" className="inline-flex flex-none rounded-full overflow-hidden bg-white border border-white/50">
                              <Avatar id={m.avatar} seed={m.name} size={24} />
                            </span>
                            <span className="text-sm font-bold">{m.name}</span>
                        </button>
                    ))}
                </div>

                <MemberStats />

                {/* Expense Distribution Pie Chart (D3) */}
                <ExpenseDistributionChart 
                    expenses={filteredGeneralExpenses} 
                    currencies={currencies}
                    members={members}
                    filterMember={filter} 
                    title="分帳費用分佈"
                />

                <div className="bg-sage text-white p-6 rounded-[2rem] shadow-hard-sm relative overflow-hidden border-2 border-sage-dark mb-6">
                    <div className="absolute -right-6 -top-6 w-32 h-32 bg-white rounded-full opacity-10 blur-2xl"></div>
                    <p className="opacity-80 text-xs mb-1 font-bold">
                      {activeFilterId === 'all' ? '分帳總支出' : `${activeFilterDisplayName} 的分帳相關`} (TWD)
                    </p>
                    <h2 className="text-4xl font-black tracking-tight truncate font-mono">NT$ {Math.round(totalGeneralTWD).toLocaleString()}</h2>
                    {missingGeneralRateCount > 0 && (
                      <p className="mt-2 text-xs font-bold text-amber-100 bg-amber-900/35 border border-amber-200/40 rounded-xl px-3 py-1 inline-flex items-center gap-1.5">
                        <AlertCircle size={13} className="flex-shrink-0" />
                        <span>{formatMissingRatesSummary(missingGeneralRateCount)}</span>
                      </p>
                    )}
                </div>

                <div className="space-y-6">
                    {sortedGeneralDates.map(date => (
                        <div key={date}>
                            <div className="sticky top-0 z-10 bg-beige/95 backdrop-blur-md py-2 mb-3 border-b border-beige-dark border-dashed flex justify-between items-center">
                                <span className="bg-white text-cocoa px-4 py-1 rounded-full text-xs font-black shadow-sm border border-beige-dark">{date}</span>
                            </div>
                            <div className="space-y-4">
                                {groupedGeneralExpenses[date].map(exp => {
                                    const resolvedPayer = resolveSingleMember(exp.payer, members);
                                    const isPayer = activeFilterId !== 'all' && resolvedPayer.id === activeFilterId;
                                    const split = computeMemberExpenseSplit({
                                        amount: Number(exp.amount) || 0,
                                        currency: exp.currency || 'TWD',
                                        currencies,
                                        hasServiceFee: Boolean(exp.hasServiceFee),
                                        serviceFeePercentage: Number(exp.serviceFeePercentage) || 0,
                                        participants: exp.involvedMembers || [],
                                        members,
                                    });
                                    const resolvedSettled = resolveParticipantIds(exp.settledMembers, members);
                                    const payerMember = resolvedPayer.member;
                                    const payerDisplayName = resolvedPayer.isMissing ? DELETED_MEMBER_LABEL : resolvedPayer.name;
                                    const categoryKey = detectExpenseCategory(exp);
                                    const categoryOpt = CATEGORY_OPTIONS.find(c => c.key === categoryKey) || CATEGORY_OPTIONS[4];
                                    const CatIcon = categoryOpt.icon;
                                    const isTwd = isTwdCurrency(exp.currency);

                                    return (
                                        <div 
                                            key={exp.id} 
                                            id={`expense-${exp.id}`} 
                                            onClick={isReadOnly ? undefined : () => handleEditClick(exp)}
                                            className={`bg-white p-5 rounded-[2rem] shadow-hard-sm border-2 transition-all border-beige-dark relative group ${isReadOnly ? '' : 'hover:border-sage cursor-pointer'}`}
                                        >
                                              <button 
                                                  type="button"
                                                  disabled={isReadOnly}
                                                  onClick={(e) => { e.stopPropagation(); if (!isReadOnly) handleEditClick(exp); }}
                                                  className="absolute top-4 right-4 p-2 bg-gray-50 text-gray-400 rounded-full border border-beige-dark opacity-100 sm:opacity-80 sm:group-hover:opacity-100 transition-all hover:bg-sage hover:text-white z-20 disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:bg-gray-50 disabled:hover:text-gray-400"
                                                  title={isReadOnly ? TRIP_READONLY_NOTICE : '編輯此支出'}
                                              >
                                                  <Edit3 size={16} />
                                              </button>

                                            <div className="flex items-center gap-3.5 mb-3.5 pr-10">
                                                <div aria-hidden="true" className="w-12 h-12 rounded-full bg-beige border-2 border-beige-dark flex-shrink-0 flex items-center justify-center relative overflow-hidden shadow-inner">
                                                    <Avatar
                                                      id={payerMember?.avatar}
                                                      seed={payerDisplayName}
                                                      size={40}
                                                    />
                                                    {isPayer && <div className="absolute bottom-0 w-full bg-sage/90 text-white text-[8px] font-black py-0.5 text-center">付款人</div>}
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                                                        <h4 className="font-black text-cocoa text-lg break-words leading-tight">{exp.title}</h4>
                                                        <span className={`inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-full border ${categoryOpt.color}`}>
                                                            <CatIcon size={11} />
                                                            {categoryOpt.label}
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center gap-2 text-xs font-bold text-gray-400">
                                                        <span className={`px-2 py-0.5 rounded border ${exp.isCreditCard ? 'bg-blue-50 text-blue-500 border-blue-100' : 'bg-orange-50 text-orange-500 border-orange-100'}`}>{exp.isCreditCard ? '信用卡' : '現金'}</span>
                                                        <span className="flex items-center gap-1"><Clock size={12}/>{exp.time}</span>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* 住宿卡片風格：總價 / 手續費 / 合計 / 每人應付大字 */}
                                            <div className="bg-[#F6F3EB]/85 rounded-2xl border border-[#E8E0D1] p-3.5 mb-4 space-y-1.5">
                                                <div className="flex justify-between items-center text-xs font-bold text-gray-500">
                                                    <span>總價</span>
                                                    <span className="font-sans tabular-nums font-black text-cocoa">
                                                        {exp.currency} {formatExpenseAmount(split.baseAmount, 6)}
                                                        {!split.feeEnabled && !isTwd && !split.missingRate && (
                                                            <span className="text-[11px] font-bold text-gray-400 ml-1.5">
                                                                (≈ NT$ {Math.round(split.totalTWD).toLocaleString('en-US')})
                                                            </span>
                                                        )}
                                                    </span>
                                                </div>

                                                {split.feeEnabled && (
                                                    <>
                                                        <div className="flex justify-between items-center text-xs font-bold text-gray-500">
                                                            <span>{split.feePercentage >= 0 ? `＋ 手續費 ${split.feePercentage}%` : `折扣／手續費 ${split.feePercentage}%`}</span>
                                                            <span className="font-sans tabular-nums font-black text-cocoa">
                                                                {exp.currency} {formatFeeAmount(split.feeAmount)}
                                                            </span>
                                                        </div>
                                                        <div className="flex justify-between items-center text-xs font-bold text-gray-500">
                                                            <span>合計 (含手續費)</span>
                                                            <span className="font-sans tabular-nums font-black text-cocoa">
                                                                {exp.currency} {formatExpenseAmount(split.totalWithFee, 6)}
                                                                {!isTwd && !split.missingRate && (
                                                                    <span className="text-[11px] font-bold text-gray-400 ml-1.5">
                                                                        (≈ NT$ {Math.round(split.totalTWD).toLocaleString('en-US')})
                                                                    </span>
                                                                )}
                                                            </span>
                                                        </div>
                                                    </>
                                                )}

                                                {split.missingRate && !isTwd && (
                                                  <div className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1 flex items-center gap-1.5">
                                                    <AlertCircle size={12} className="flex-shrink-0 text-amber-600" />
                                                    <span>{formatMissingRateWarning(exp.currency)}</span>
                                                  </div>
                                                )}

                                                <div className="flex justify-between items-end gap-3 pt-2 border-t border-[#E8E0D1]">
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        <span className="text-xs sm:text-sm font-black text-cocoa">每人應付</span>
                                                        <span className="text-[11px] font-bold text-gray-400 font-sans tabular-nums">
                                                            ({split.participantCount} 人分攤)
                                                        </span>
                                                        {split.feeEnabled && (
                                                            <span className="text-[10px] font-black text-blue-700 bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded-md">
                                                                含手續費
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="text-right flex-shrink-0">
                                                        <span className="text-2xl font-black text-[#2D5037] font-sans tabular-nums tracking-tight leading-none block">
                                                            {isTwd
                                                                ? `NT$ ${Math.round(split.perPersonTWD).toLocaleString('en-US')}`
                                                                : `${exp.currency} ${formatExpenseAmount(split.perPersonOrig)}`}
                                                        </span>
                                                        {!isTwd && !split.missingRate && (
                                                            <span className="text-[11px] font-bold text-sage font-sans tabular-nums mt-1 block">
                                                                ≈ NT$ {Math.round(split.perPersonTWD).toLocaleString('en-US')}
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="pt-3 border-t-2 border-dashed border-gray-100">
                                                <div className="flex justify-between items-center mb-3 gap-2 flex-wrap">
                                                    <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">分攤成員及繳費狀態</span>
                                                    <span className={`inline-flex items-center gap-1.5 text-[11px] font-black pl-1.5 pr-2.5 py-0.5 rounded-lg border ${resolvedPayer.isMissing ? 'bg-gray-100 text-gray-500 border-gray-200' : 'text-cocoa bg-beige/70 border-beige-dark'}`}>
                                                        <span aria-hidden="true" className="inline-flex flex-none rounded-full overflow-hidden"><Avatar id={payerMember?.avatar} seed={payerDisplayName} size={24} /></span>
                                                        <span>付款人：{payerDisplayName}</span>
                                                    </span>
                                                </div>
                                                <div className="flex flex-wrap gap-2 items-center">
                                                    {split.participantIds.map(mId => {
                                                        const involvedMember = members.find(m => m.id === mId);
                                                        const mName = involvedMember?.name || mId;
                                                        const isSettled = resolvedPayer.id === mId || resolvedSettled.participantIds.includes(mId);
                                                        return (
                                                            <button 
                                                                key={mId} 
                                                                type="button"
                                                                disabled={isReadOnly}
                                                                title={isReadOnly ? TRIP_READONLY_NOTICE : undefined}
                                                                onClick={isReadOnly ? undefined : (e) => { e.stopPropagation(); performToggle(exp, mId, mName); }} 
                                                                className={`flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-xl border-2 transition-all ${isReadOnly ? 'opacity-65 cursor-not-allowed' : 'active:scale-95'} ${isSettled ? 'bg-sage-light/50 border-sage/30 text-sage' : 'bg-orange-50 border-orange-100 text-orange-400 shadow-sm'}`}
                                                            >
                                                                <span aria-hidden="true" className="inline-flex flex-none rounded-full overflow-hidden"><Avatar id={involvedMember?.avatar} seed={mName} size={24} /></span>
                                                                <div className="flex flex-col items-start leading-tight">
                                                                    <span className="text-xs font-black">{mName}</span>
                                                                    {!isSettled && <span className="text-[10px] font-black text-orange-500">未繳款</span>}
                                                                </div>
                                                                {isSettled ? <CheckCircle2 size={14} strokeWidth={3}/> : <Circle size={14} strokeWidth={2} className="opacity-30"/>}
                                                            </button>
                                                        );
                                                    })}
                                                    {split.missingEntries.map((entry, idx) => (
                                                        <span
                                                          key={`missing-${idx}-${entry}`}
                                                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-gray-200 bg-gray-100 text-gray-500 text-xs font-bold"
                                                        >
                                                          <span>{DELETED_MEMBER_LABEL}</span>
                                                        </span>
                                                    ))}
                                                </div>
                                            </div>
                                            {(() => {
                                                const expImages = exp.images && exp.images.length > 0 ? exp.images : (exp.image ? [exp.image] : []);
                                                if (expImages.length === 0) return null;
                                                return (
                                                    <div className="mt-3 pt-3 border-t border-dashed border-gray-100" onClick={e => e.stopPropagation()}>
                                                        <div className="flex items-center gap-1.5 text-[10px] font-bold text-gray-400 mb-2">
                                                            <ImageIcon size={12} className="text-sage" />
                                                            <span>支出照片 ({expImages.length})</span>
                                                        </div>
                                                        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                                                            {expImages.map((imgUrl, idx) => (
                                                                <button
                                                                    key={idx}
                                                                    type="button"
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        openPhotoLightbox(expImages, idx);
                                                                    }}
                                                                    className="relative w-16 h-16 rounded-xl overflow-hidden border-2 border-beige-dark flex-shrink-0 hover:border-sage transition-colors bg-gray-100"
                                                                >
                                                                    <img src={imgUrl} alt={`${exp.title} 照片 ${idx + 1}`} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                                                                </button>
                                                            ))}
                                                        </div>
                                                    </div>
                                                );
                                            })()}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    ))}
                </div>
              </div>
            )}
          </div>
        )}

       {/* === PUBLIC FUND MODE === */}
       {viewMode === 'fund' && (
           <div className="px-4 pb-32 animate-scale-in">
               <div className="max-w-2xl mx-auto">
                   {/* Fund Balance Card */}
                   <div className="bg-teal-600 text-white p-8 rounded-[2.5rem] shadow-hard-sm relative overflow-hidden border-4 border-teal-700 mb-8">
                        <div className="absolute -right-10 -top-10 w-48 h-48 bg-teal-500 rounded-full opacity-30 blur-3xl"></div>
                        <div className="absolute -left-10 -bottom-10 w-40 h-40 bg-teal-400 rounded-full opacity-20 blur-3xl"></div>
                        <div className="relative z-10 text-center">
                            <p className="font-bold text-teal-200 uppercase tracking-widest text-sm mb-2 flex items-center justify-center gap-2"><PiggyBank size={18}/> 公費總額概算 (TWD)</p>
                            <h2 className="text-5xl font-black font-mono tracking-tight mb-4">NT$ {fundBalanceTWD.toLocaleString()}</h2>
                            {missingFundRateCount > 0 && (
                              <p className="mb-4 text-xs font-bold text-amber-100 bg-amber-900/40 border border-amber-200/40 rounded-xl px-3 py-1 inline-flex items-center gap-1.5">
                                <AlertCircle size={13} className="flex-shrink-0" />
                                <span>{formatMissingRatesSummary(missingFundRateCount)}</span>
                              </p>
                            )}
                            
                            <div className="flex flex-wrap gap-4 justify-center bg-teal-700/30 p-4 rounded-3xl border border-teal-500/50">
                                {Object.entries(fundBalancesByCurrency).map(([curr, balance]) => {
                                    if (balance === 0 && isTwdCurrency(curr)) return null;
                                    const rate = getExchangeRate(curr, currencies);
                                    const twdVal = isTwdCurrency(curr) ? null : (rate === null ? null : Math.round(Number(balance) * rate));
                                    return (
                                        <div key={curr} className="text-center px-4 border-r last:border-none border-teal-500/50">
                                            <div className="text-xs font-bold text-teal-200 uppercase mb-1">{curr} 剩餘</div>
                                            <div className="text-3xl font-black font-mono">{balance.toLocaleString()}</div>
                                            {!isTwdCurrency(curr) && (
                                              twdVal !== null
                                                ? <div className="text-xs font-bold text-teal-300/80 mt-1">≈ NT$ {twdVal.toLocaleString()}</div>
                                                : <div className="text-[11px] font-bold text-amber-200 mt-1">{formatMissingRateWarning(curr)}</div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                   </div>

                   {isReadOnly && (
                     <div className="mb-4 bg-[#FFF8EA] border border-[#E7D4AF] text-[#6E5322] px-4 py-2.5 rounded-2xl text-xs font-bold flex items-center gap-2">
                       <AlertCircle size={15} className="flex-shrink-0 text-[#9E6A03]" />
                       <span>{TRIP_READONLY_NOTICE}</span>
                     </div>
                   )}

                   {/* Action Buttons - Spend is now larger */}
                     <div className="flex gap-4 mb-8 items-stretch">
                         <button type="button" disabled={isReadOnly} title={isReadOnly ? TRIP_READONLY_NOTICE : '入金'} onClick={() => { if (isReadOnly) return; setFundForm({...fundForm, type: 'deposit', payers: [], title: '', amount: ''}); setShowFundInputModal(true); }} className="flex-1 bg-white border-2 border-beige-dark p-4 rounded-2xl shadow-hard-sm active:translate-y-1 active:shadow-none transition-all flex flex-col items-center justify-center gap-1 group hover:border-teal-300 disabled:opacity-45 disabled:cursor-not-allowed disabled:active:translate-y-0">
                             <div className="w-10 h-10 bg-green-50 text-green-500 rounded-full flex items-center justify-center border-2 border-green-100 group-hover:scale-110 transition-transform"><PiggyBank size={20} className="opacity-80"/><PlusCircle size={14} className="absolute -top-1 -right-1"/></div>
                             <span className="font-bold text-cocoa text-xs">入金</span>
                         </button>
                         <button type="button" disabled={isReadOnly} title={isReadOnly ? TRIP_READONLY_NOTICE : '公費支出'} onClick={() => { if (isReadOnly) return; setFundForm({...fundForm, type: 'expense', involvedMembers: members.map(m=>m.id), title: '', amount: ''}); setShowFundInputModal(true); }} className="flex-[2.5] bg-white border-2 border-beige-dark p-5 rounded-2xl shadow-hard-sm active:translate-y-1 active:shadow-none transition-all flex items-center justify-center gap-4 group hover:border-red-300 disabled:opacity-45 disabled:cursor-not-allowed disabled:active:translate-y-0">
                             <div className="w-14 h-14 bg-red-50 text-red-500 rounded-full flex items-center justify-center border-2 border-red-200 group-hover:scale-110 transition-transform shadow-inner"><HandCoins size={28} strokeWidth={2.5}/></div>
                             <div className="text-left">
                                 <span className="font-black text-cocoa text-xl block">公費支出</span>
                                 <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Record Spend</span>
                             </div>
                         </button>
                     </div>

                   {/* Public Fund Expense Category Distribution Chart (D3) */}
                   <ExpenseDistributionChart 
                       expenses={fundExpenses} 
                       currencies={currencies}
                       members={members}
                       title="公費支出類別分佈"
                   />

                   {/* Fund History List */}
                   <div className="space-y-6">
                       <h3 className="font-black text-cocoa text-lg ml-2 flex items-center gap-2"><List size={20}/> 公費明細</h3>
                       {sortedFundDates.map(date => (
                           <div key={date}>
                               <div className="sticky top-20 z-10 bg-beige/95 backdrop-blur-md py-2 mb-3 border-b border-beige-dark border-dashed flex justify-between items-center">
                                   <span className="bg-white text-cocoa px-4 py-1 rounded-full text-xs font-black shadow-sm border border-beige-dark">{date}</span>
                               </div>
                               <div className="space-y-3">
                                   {/* Sort items within the date descending (newest on top) */}
                                   {groupedFundExpenses[date].slice().reverse().map(exp => {
                                       const isDeposit = exp.fundType === 'deposit';
                                       const resolvedPayer = resolveSingleMember(exp.payer, members);
                                       const resolvedInvolved = resolveParticipantIds(exp.involvedMembers, members);
                                       const fundTwd = calculateTWD(Number(exp.amount) || 0, exp.currency);
                                       return (
                                           <div key={exp.id} className="bg-white p-4 rounded-2xl border-2 border-beige-dark flex items-center justify-between shadow-sm relative group">
                                               <div className="flex items-center gap-4 flex-1 min-w-0">
                                                   <div className={`w-12 h-12 rounded-xl flex-shrink-0 flex items-center justify-center border-2 ${isDeposit ? 'bg-green-50 border-green-100 text-green-500' : 'bg-red-50 border-red-100 text-red-500'}`}>
                                                       {isDeposit ? <PiggyBank size={24} className="opacity-80"/> : <HandCoins size={24}/>}
                                                   </div>
                                                   <div className="min-w-0 flex-1">
                                                       <div className="flex items-center gap-2 flex-wrap">
                                                           <h4 className="font-black text-cocoa text-lg leading-tight whitespace-pre-wrap">{exp.title || (isDeposit ? '公費入金' : '公費支出')}</h4>
                                                           {isDeposit && (
                                                             <span className="text-[10px] bg-beige px-2 py-0.5 rounded-full font-bold text-gray-500 whitespace-nowrap">
                                                               From: {resolvedPayer.isMissing ? DELETED_MEMBER_LABEL : resolvedPayer.name}
                                                             </span>
                                                           )}
                                                       </div>
                                                       <div className="flex items-center gap-2 mt-1">
                                                            <span className="text-xs font-bold text-gray-400">{exp.time}</span>
                                                            {!isDeposit && resolvedInvolved.participantNames.length > 0 && (
                                                                <div className="flex flex-wrap gap-1">
                                                                    {resolvedInvolved.participantNames.map((mName, i) => (
                                                                        <span key={i} className="text-[9px] bg-gray-100 text-gray-500 px-1.5 py-0.5 rounded border border-gray-200 font-bold">{mName}</span>
                                                                    ))}
                                                                </div>
                                                            )}
                                                       </div>
                                                   </div>
                                               </div>
                                               <div className="text-right flex-shrink-0 ml-2">
                                                   <div className={`text-lg font-black font-mono ${isDeposit ? 'text-green-600' : 'text-red-500'}`}>
                                                       {isDeposit ? '+' : '-'} {exp.currency} {exp.amount.toLocaleString()}
                                                   </div>
                                                   {!isTwdCurrency(exp.currency) && (
                                                     fundTwd !== null
                                                       ? <div className="text-[10px] font-bold text-gray-300">≈ NT$ {fundTwd.toLocaleString()}</div>
                                                       : <div className="text-[10px] font-bold text-amber-600">{formatMissingRateWarning(exp.currency)}</div>
                                                   )}
                                               </div>
                                               
                                               {!isReadOnly && (
                                                 <div className="absolute -top-2 -right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                                     <button onClick={() => handleEditClick(exp)} className="bg-white text-gray-400 p-1.5 rounded-full border border-beige-dark shadow-sm hover:text-sage"><Edit3 size={12}/></button>
                                                     <button onClick={() => handleDeleteClick(exp.id)} className="bg-red-100 text-red-400 p-1.5 rounded-full border border-red-200 shadow-sm hover:bg-red-200"><Trash2 size={12}/></button>
                                                 </div>
                                               )}
                                           </div>
                                       );
                                   })}
                               </div>
                           </div>
                       ))}
                   </div>
               </div>
           </div>
       )}

       {/* Edit Public/Split Modal */}
       {showEditModal && editForm && typeof document !== 'undefined' && createPortal(
           <div className="fixed inset-0 bg-[#FAF8F2] z-[150] flex flex-col animate-fade-in" onClick={() => setShowEditModal(false)}>
               <div className="bg-[#FAF8F2] w-full h-full pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] flex flex-col justify-between overflow-hidden" onClick={e => e.stopPropagation()}>
                   <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 flex justify-between items-center pb-3 border-b-2 border-beige-dark flex-shrink-0">
                       <h3 className="font-black text-xl text-cocoa flex items-center gap-2">
                           <Wallet className="text-sage" size={22}/>
                           {editForm.fundType ? (editForm.fundType === 'deposit' ? '編輯公費入金' : '編輯公費支出') : '編輯分帳支出'}
                       </h3>
                       <button onClick={() => setShowEditModal(false)} className="p-2 bg-white rounded-full text-gray-400 hover:text-red-400 border border-beige-dark shadow-sm transition-colors">
                           <X size={18} />
                       </button>
                   </div>
                   
                   <div className="overflow-y-auto custom-scroll flex-1">
                   <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 py-4 space-y-3">
                       {!editForm.fundType && (
                           <>
                               <div className="grid grid-cols-2 gap-2">
                                   <DatePickerField
                                       label="日期"
                                       value={editForm.date}
                                       onChange={val => setEditForm({...editForm, date: val})}
                                       themeColor="sage"
                                   />
                                   <TimePickerField
                                       label="時間"
                                       value={editForm.time}
                                       onChange={val => setEditForm({...editForm, time: val})}
                                       themeColor="sage"
                                   />
                               </div>

                               <div className="flex bg-beige/30 p-1 rounded-2xl border-2 border-beige-dark mb-1">
                                   <button 
                                       type="button" 
                                       onClick={() => setEditForm({...editForm, isCreditCard: false})} 
                                       className={`flex-1 py-2 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1 ${!editForm.isCreditCard ? 'bg-white text-orange-400 shadow-sm border border-beige-dark' : 'text-gray-400'}`}
                                   >
                                       <Coins size={14}/> 現金支付
                                   </button>
                                   <button 
                                       type="button" 
                                       onClick={() => setEditForm({...editForm, isCreditCard: true})} 
                                       className={`flex-1 py-2 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1 ${editForm.isCreditCard ? 'bg-white text-blue-500 shadow-sm border border-beige-dark' : 'text-gray-400'}`}
                                   >
                                       <CreditCard size={14}/> 信用卡
                                   </button>
                               </div>

                               <div className="grid grid-cols-4 gap-2">
                                   <div className="col-span-3 bg-white p-3 rounded-xl border-2 border-beige-dark shadow-sm">
                                       <label className="text-[10px] text-gray-400 block mb-1 font-bold">金額</label>
                                       <input 
                                           type="number"
                                           step="any"
                                           value={editForm.amount} 
                                           onChange={e => setEditForm({...editForm, amount: e.target.value})} 
                                           className="w-full bg-transparent text-cocoa outline-none font-black text-xl" 
                                           placeholder="0" 
                                       />
                                   </div>
                                   <div className="bg-white p-3 rounded-xl border-2 border-beige-dark shadow-sm overflow-hidden">
                                       <label className="text-[10px] text-gray-400 block mb-1 font-bold">幣別</label>
                                       <select 
                                           value={editForm.currency} 
                                           onChange={e => setEditForm({...editForm, currency: e.target.value})} 
                                           className="w-full bg-transparent text-cocoa outline-none font-bold text-xs"
                                       >
                                           {allowedCurrencyCodes.map(code => (<option key={code} value={code}>{code}</option>))}
                                       </select>
                                   </div>
                               </div>

                               <div className="flex items-center justify-between mt-2 mb-1 px-1">
                                   <ToggleSwitch 
                                       checked={editForm.hasServiceFee || false} 
                                       onChange={(checked) => setEditForm({
                                           ...editForm,
                                           hasServiceFee: checked,
                                           serviceFeePercentage:
                                             checked && (editForm.serviceFeePercentage === undefined || editForm.serviceFeePercentage === null || String(editForm.serviceFeePercentage).trim() === '')
                                               ? '1.5'
                                               : editForm.serviceFeePercentage
                                       })} 
                                       label="額外手續費/稅金" 
                                       colorClass="bg-blue-400" 
                                   />
                                   {editForm.hasServiceFee && (
                                       <div className="flex items-center gap-1 bg-white px-2 py-1 rounded-lg border border-beige-dark shadow-sm">
                                           <input 
                                               type="number"
                                               step="any"
                                               value={editForm.serviceFeePercentage ?? ''} 
                                               onChange={e => setEditForm({...editForm, serviceFeePercentage: e.target.value})} 
                                               className="w-14 bg-transparent text-xs font-bold text-center outline-none text-cocoa border-b border-gray-200" 
                                               placeholder="1.5"
                                           />
                                           <span className="text-xs font-bold text-gray-400">%</span>
                                       </div>
                                   )}
                               </div>

                               <div className="bg-white p-3 rounded-xl border-2 border-beige-dark shadow-sm">
                                   <label className="text-[10px] text-gray-400 block mb-1.5 font-bold">支出類別</label>
                                   <div className="grid grid-cols-5 gap-1.5">
                                       {CATEGORY_OPTIONS.map(cat => {
                                           const Icon = cat.icon;
                                           const isSelected = editForm.expenseType === cat.key;
                                           return (
                                               <button
                                                   key={cat.key}
                                                   type="button"
                                                   onClick={() => setEditForm({ ...editForm, expenseType: cat.key })}
                                                   className={`py-2 px-1 rounded-xl flex flex-col items-center justify-center gap-1 border-2 transition-all text-xs font-black ${
                                                       isSelected 
                                                           ? `${cat.color} shadow-sm scale-105` 
                                                           : 'bg-beige/20 text-gray-400 border-beige-dark hover:bg-beige/40'
                                                   }`}
                                               >
                                                   <Icon size={16} />
                                                   <span className="text-[10px]">{cat.label}</span>
                                               </button>
                                           );
                                       })}
                                   </div>
                               </div>

                               <div className="bg-white p-3 rounded-xl border-2 border-beige-dark shadow-sm">
                                   <label className="text-[10px] text-gray-400 block mb-1 font-bold">項目名稱</label>
                                   <AutoWrapInput 
                                       value={editForm.title} 
                                       onChange={e => setEditForm({...editForm, title: e.target.value})} 
                                       className="w-full bg-transparent text-cocoa outline-none font-bold" 
                                       placeholder="例如：藥妝店購物"
                                   />
                               </div>

                               {renderFormSplitSummaryCard(
                                   editForm.amount,
                                   editForm.currency,
                                   Boolean(editForm.hasServiceFee),
                                   editForm.serviceFeePercentage,
                                   editForm.involvedMembers || []
                               )}

                               {(() => {
                                   const resolvedEditPayer = resolveSingleMember(editForm.payer, members);
                                   return (
                                     <div>
                                         <label className="text-[10px] text-gray-400 block mb-2 font-bold ml-1 flex items-center gap-1"><User size={12}/> 付款人 (誰墊付?)</label>
                                         {resolvedEditPayer.isMissing && (
                                             <p className="text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-2.5 py-1.5 mb-2 flex items-center gap-1.5">
                                                 <AlertCircle size={13} className="flex-shrink-0 text-amber-600" />
                                                 <span>原付款人為「{DELETED_MEMBER_LABEL}」，請在下方重新選擇</span>
                                             </p>
                                         )}
                                         <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                                             {members.map(m => (
                                                 <button 
                                                     key={m.id} 
                                                     type="button" 
                                                     onClick={() => setEditForm({...editForm, payer: m.id})} 
                                                     className={`flex items-center gap-1.5 pl-2 pr-3.5 py-1.5 rounded-full text-xs border-2 whitespace-nowrap font-bold transition-all ${!resolvedEditPayer.isMissing && resolvedEditPayer.id === String(m.id) ? 'bg-sage text-white border-sage shadow-md' : 'bg-white text-gray-500 border-beige-dark'}`}
                                                 >
                                                     <span aria-hidden="true" className="inline-flex flex-none rounded-full overflow-hidden bg-white"><Avatar id={m.avatar} seed={m.name} size={24} /></span>
                                                     <span>{m.name}</span>
                                                 </button>
                                             ))}
                                         </div>
                                     </div>
                                   );
                               })()}

                               {(() => {
                                   const currentInvolved = resolveParticipantIds(editForm.involvedMembers, members);
                                   return (
                                     <div className="bg-white p-3 rounded-xl border-2 border-beige-dark shadow-sm">
                                         <div className="flex justify-between items-center mb-2">
                                             <label className="text-[10px] text-gray-400 font-bold block flex items-center gap-1"><Users size={12}/> 參與分攤成員</label>
                                             <div className="flex gap-2">
                                                 <button 
                                                     type="button" 
                                                     onClick={() => setEditForm({...editForm, involvedMembers: members.map(m => m.id)})} 
                                                     className="text-[10px] bg-white border-2 border-beige-dark text-cocoa font-bold px-3 py-1.5 rounded-lg shadow-sm hover:bg-beige active:scale-95 transition-all"
                                                 >
                                                     全選
                                                 </button>
                                                 <button 
                                                     type="button" 
                                                     onClick={() => setEditForm({...editForm, involvedMembers: []})} 
                                                     className="text-[10px] bg-white border-2 border-beige-dark text-gray-400 font-bold px-3 py-1.5 rounded-lg shadow-sm hover:bg-gray-50 active:scale-95 transition-all"
                                                 >
                                                     清除
                                                 </button>
                                             </div>
                                         </div>
                                         <div className="flex flex-wrap gap-2">
                                             {members.map(m => {
                                                 const isChecked = currentInvolved.participantIds.includes(String(m.id));
                                                 return (
                                                   <button 
                                                       key={m.id} 
                                                       type="button" 
                                                       onClick={() => {
                                                           const nextIds = isChecked
                                                             ? currentInvolved.participantIds.filter(id => id !== String(m.id))
                                                             : [...currentInvolved.participantIds, String(m.id)];
                                                           setEditForm({...editForm, involvedMembers: [...nextIds, ...currentInvolved.missingEntries]});
                                                       }} 
                                                       className={`flex items-center gap-1.5 pl-2 pr-3 py-1.5 rounded-lg text-xs font-bold border-2 transition-all ${isChecked ? 'bg-orange-50 text-orange-500 border-orange-200' : 'bg-white text-gray-400 border-beige-dark'}`}
                                                   >
                                                       <span aria-hidden="true" className="inline-flex flex-none rounded-full overflow-hidden"><Avatar id={m.avatar} seed={m.name} size={24} /></span>
                                                       <span>{m.name}</span>
                                                   </button>
                                                 );
                                             })}
                                             {currentInvolved.missingEntries.map((entry, idx) => (
                                                 <button
                                                     key={`edit-missing-${idx}-${entry}`}
                                                     type="button"
                                                     onClick={() => {
                                                         const nextMissing = currentInvolved.missingEntries.filter(item => item !== entry);
                                                         setEditForm({...editForm, involvedMembers: [...currentInvolved.participantIds, ...nextMissing]});
                                                     }}
                                                     title="點擊移除此筆已離開的成員"
                                                     className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border-2 border-gray-300 bg-gray-100 text-gray-500 hover:bg-red-50 hover:text-red-500 hover:border-red-200 transition-all"
                                                 >
                                                     <span>{DELETED_MEMBER_LABEL}</span>
                                                     <X size={12} />
                                                 </button>
                                             ))}
                                         </div>
                                     </div>
                                   );
                               })()}

                               <div className="bg-white p-3 rounded-xl border-2 border-beige-dark shadow-sm">
                                   <div className="flex justify-between items-center mb-2">
                                       <label className="text-[10px] text-gray-400 font-bold block flex items-center gap-1"><Camera size={12}/> 收據 / 支出照片</label>
                                       <button
                                           type="button"
                                           onClick={() => editFileInputRef.current?.click()}
                                           disabled={isUploadingEditImage}
                                           className="text-[10px] bg-sage-light text-sage-dark border border-sage/30 font-bold px-3 py-1.5 rounded-lg shadow-sm hover:bg-sage hover:text-white active:scale-95 transition-all flex items-center gap-1 disabled:opacity-50"
                                       >
                                           {isUploadingEditImage ? <Loader2 size={12} className="animate-spin"/> : <ImageIcon size={12}/>}
                                           <span>{isUploadingEditImage ? `處理中 ${editUploadProgressText}` : '上傳照片'}</span>
                                       </button>
                                       <input
                                           ref={editFileInputRef}
                                           type="file"
                                           accept="image/*"
                                           multiple
                                           className="hidden"
                                           onChange={handleEditImageUpload}
                                       />
                                   </div>
                                   {editForm.images && editForm.images.length > 0 ? (
                                       <div className="grid grid-cols-4 gap-2 pt-1">
                                           {editForm.images.map((imgUrl: string, idx: number) => (
                                               <div key={idx} className="relative aspect-square rounded-xl overflow-hidden border border-beige-dark bg-gray-100">
                                                   <img
                                                       src={imgUrl}
                                                       alt={`支出照片 ${idx + 1}`}
                                                       onClick={() => openPhotoLightbox(editForm.images, idx)}
                                                       className="w-full h-full object-cover cursor-pointer"
                                                   />
                                                   <button
                                                       type="button"
                                                       onClick={() => setEditForm((prev: any) => prev ? { ...prev, images: prev.images.filter((_: string, i: number) => i !== idx) } : prev)}
                                                       className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-red-500 transition-colors"
                                                       title="移除照片"
                                                   >
                                                       <X size={11} />
                                                   </button>
                                               </div>
                                           ))}
                                       </div>
                                   ) : (
                                       <button
                                           type="button"
                                           onClick={() => editFileInputRef.current?.click()}
                                           disabled={isUploadingEditImage}
                                           className="w-full py-3 rounded-xl border-2 border-dashed border-beige-dark text-xs font-bold text-gray-400 hover:border-sage hover:text-sage transition-colors flex items-center justify-center gap-1.5"
                                       >
                                           <Camera size={14} /> 點擊新增收據或照片 (支援多張)
                                       </button>
                                   )}
                               </div>
                           </>
                       )}

                       {editForm.fundType === 'deposit' && (
                           <div className="space-y-3">
                               <div className="grid grid-cols-2 gap-2">
                                   <DatePickerField
                                       label="日期"
                                       value={editForm.date}
                                       onChange={val => setEditForm({...editForm, date: val})}
                                       themeColor="sage"
                                   />
                                   <TimePickerField
                                       label="時間"
                                       value={editForm.time}
                                       onChange={val => setEditForm({...editForm, time: val})}
                                       themeColor="sage"
                                   />
                               </div>
                               <div className="grid grid-cols-4 gap-2">
                                   <div className="col-span-3 bg-white p-3 rounded-xl border-2 border-beige-dark shadow-sm">
                                       <label className="text-[10px] text-gray-400 block mb-1 font-bold">金額</label>
                                       <input type="number" step="any" value={editForm.amount} onChange={e => setEditForm({...editForm, amount: e.target.value})} className="w-full bg-transparent text-cocoa outline-none font-black text-xl" placeholder="0" />
                                   </div>
                                   <div className="bg-white p-3 rounded-xl border-2 border-beige-dark shadow-sm overflow-hidden">
                                       <label className="text-[10px] text-gray-400 block mb-1 font-bold">幣別</label>
                                       <select value={editForm.currency} onChange={e => setEditForm({...editForm, currency: e.target.value})} className="w-full bg-transparent text-cocoa outline-none font-bold text-xs">
                                           {allowedCurrencyCodes.map(code => (<option key={code} value={code}>{code}</option>))}
                                       </select>
                                   </div>
                               </div>
                               {(() => {
                                   const resolvedDepositPayer = resolveSingleMember(editForm.payer, members);
                                   return (
                                     <div className="bg-white p-3.5 rounded-2xl border-2 border-beige-dark shadow-sm">
                                         <label className="text-[10px] text-gray-400 block mb-2 font-bold">繳款人 (修正)</label>
                                         {resolvedDepositPayer.isMissing && (
                                             <p className="text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-2.5 py-1.5 mb-2 flex items-center gap-1.5">
                                                 <AlertCircle size={13} className="flex-shrink-0 text-amber-600" />
                                                 <span>原繳款人為「{DELETED_MEMBER_LABEL}」，請在下方重新選擇</span>
                                             </p>
                                         )}
                                         <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                                             {members.map(m => (
                                                 <button key={m.id} type="button" onClick={() => setEditForm({...editForm, payer: m.id})} className={`flex items-center gap-1.5 pl-2 pr-3 py-1.5 rounded-xl text-xs border-2 whitespace-nowrap font-bold transition-all ${!resolvedDepositPayer.isMissing && resolvedDepositPayer.id === String(m.id) ? 'bg-teal-500 text-white border-teal-600 shadow-sm' : 'bg-beige/40 text-gray-500 border-beige-dark'}`}><span aria-hidden="true" className="inline-flex flex-none rounded-full overflow-hidden bg-white"><Avatar id={m.avatar} seed={m.name} size={24} /></span><span>{m.name}</span></button>
                                             ))}
                                         </div>
                                     </div>
                                   );
                               })()}
                           </div>
                       )}

                       {editForm.fundType === 'expense' && (
                           <div className="space-y-3">
                               <div className="grid grid-cols-2 gap-2">
                                   <DatePickerField
                                       label="日期"
                                       value={editForm.date}
                                       onChange={val => setEditForm({...editForm, date: val})}
                                       themeColor="orange"
                                   />
                                   <TimePickerField
                                       label="時間"
                                       value={editForm.time}
                                       onChange={val => setEditForm({...editForm, time: val})}
                                       themeColor="orange"
                                   />
                               </div>
                               <div className="grid grid-cols-4 gap-2">
                                   <div className="col-span-3 bg-white p-3 rounded-xl border-2 border-beige-dark shadow-sm">
                                       <label className="text-[10px] text-gray-400 block mb-1 font-bold">金額</label>
                                       <input type="number" step="any" value={editForm.amount} onChange={e => setEditForm({...editForm, amount: e.target.value})} className="w-full bg-transparent text-cocoa outline-none font-black text-xl" placeholder="0" />
                                   </div>
                                   <div className="bg-white p-3 rounded-xl border-2 border-beige-dark shadow-sm overflow-hidden">
                                       <label className="text-[10px] text-gray-400 block mb-1 font-bold">幣別</label>
                                       <select value={editForm.currency} onChange={e => setEditForm({...editForm, currency: e.target.value})} className="w-full bg-transparent text-cocoa outline-none font-bold text-xs">
                                           {allowedCurrencyCodes.map(code => (<option key={code} value={code}>{code}</option>))}
                                       </select>
                                   </div>
                               </div>
                               <div className="bg-white p-3 rounded-xl border-2 border-beige-dark shadow-sm">
                                   <label className="text-[10px] text-gray-400 block mb-1 font-bold">項目名稱</label>
                                   <AutoWrapInput value={editForm.title} onChange={e => setEditForm({...editForm, title: e.target.value})} className="w-full bg-transparent text-cocoa outline-none font-bold" placeholder="項目名稱" />
                               </div>
                               {(() => {
                                   const currentInvolved = resolveParticipantIds(editForm.involvedMembers, members);
                                   return (
                                     <div className="bg-white p-3.5 rounded-2xl border-2 border-beige-dark shadow-sm">
                                         <div className="flex justify-between items-center mb-2">
                                             <label className="text-[10px] text-gray-400 block font-bold">參與分攤成員</label>
                                             <div className="flex gap-2">
                                                 <button
                                                     type="button"
                                                     onClick={() => setEditForm({...editForm, involvedMembers: members.map(m => m.id)})}
                                                     className="text-[10px] bg-white border-2 border-beige-dark text-cocoa font-bold px-3 py-1 rounded-lg shadow-sm hover:bg-beige active:scale-95 transition-all"
                                                 >
                                                     全選
                                                 </button>
                                                 <button
                                                     type="button"
                                                     onClick={() => setEditForm({...editForm, involvedMembers: []})}
                                                     className="text-[10px] bg-white border-2 border-beige-dark text-gray-400 font-bold px-3 py-1 rounded-lg shadow-sm hover:bg-gray-50 active:scale-95 transition-all"
                                                 >
                                                     清除
                                                 </button>
                                             </div>
                                         </div>
                                         <div className="flex flex-wrap gap-2">
                                             {members.map(m => {
                                                 const isChecked = currentInvolved.participantIds.includes(String(m.id));
                                                 return (
                                                   <button key={m.id} type="button" onClick={() => {
                                                       const nextIds = isChecked
                                                         ? currentInvolved.participantIds.filter(id => id !== String(m.id))
                                                         : [...currentInvolved.participantIds, String(m.id)];
                                                       setEditForm({...editForm, involvedMembers: [...nextIds, ...currentInvolved.missingEntries]});
                                                   }} className={`flex items-center gap-1.5 pl-2 pr-3 py-1.5 rounded-lg text-xs font-bold border-2 whitespace-nowrap transition-all ${isChecked ? 'bg-red-400 text-white border-red-500 shadow-sm' : 'bg-beige/40 text-gray-500 border-beige-dark'}`}><span aria-hidden="true" className="inline-flex flex-none rounded-full overflow-hidden bg-white"><Avatar id={m.avatar} seed={m.name} size={24} /></span><span>{m.name}</span></button>
                                                 );
                                             })}
                                             {currentInvolved.missingEntries.map((entry, idx) => (
                                                 <button
                                                     key={`fund-edit-missing-${idx}-${entry}`}
                                                     type="button"
                                                     onClick={() => {
                                                         const nextMissing = currentInvolved.missingEntries.filter(item => item !== entry);
                                                         setEditForm({...editForm, involvedMembers: [...currentInvolved.participantIds, ...nextMissing]});
                                                     }}
                                                     title="點擊移除此筆已離開的成員"
                                                     className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border-2 border-gray-300 bg-gray-100 text-gray-500 hover:bg-red-50 hover:text-red-500 hover:border-red-200 transition-all"
                                                 >
                                                     <span>{DELETED_MEMBER_LABEL}</span>
                                                     <X size={12} />
                                                 </button>
                                             ))}
                                         </div>
                                     </div>
                                   );
                               })()}
                           </div>
                       )}
                   </div>
                   </div>
                   
                   <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 pt-3 border-t-2 border-beige-dark mt-auto flex-shrink-0">
                       <div className="flex gap-3 pr-1.5 pb-1.5">
                           <button 
                               type="button" 
                               onClick={() => {
                                   setShowEditModal(false);
                                   handleDeleteClick(editingExpense!.id);
                               }} 
                               className="px-4 py-3 rounded-2xl bg-red-50 text-red-500 border-2 border-red-200 hover:bg-red-100 transition-colors flex items-center justify-center flex-shrink-0"
                               title="刪除此項目"
                           >
                               <Trash2 size={18}/>
                           </button>
                           <button 
                               type="button" 
                               onClick={() => setShowEditModal(false)} 
                               className="flex-1 py-3 rounded-2xl bg-white text-gray-400 font-bold border-2 border-beige-dark hover:bg-gray-50 transition-colors text-sm"
                           >
                               取消
                           </button>
                           <button 
                               type="button" 
                               onClick={handleSaveEdit} 
                               className="flex-1 py-3 rounded-2xl bg-sage hover:bg-sage-dark text-white font-black shadow-hard-sage border-2 border-sage-dark active:translate-y-1 active:shadow-none transition-all flex items-center justify-center gap-2 text-sm"
                           >
                               <span>確認修改</span>
                           </button>
                       </div>
                   </div>
               </div>
           </div>,
           document.body
       )}

       {/* Fund Input Modal - Full-Screen Responsive */}
       {showFundInputModal && typeof document !== 'undefined' && createPortal(
           <div className="fixed inset-0 bg-[#FAF8F2] z-[150] flex flex-col animate-fade-in" onClick={() => setShowFundInputModal(false)}>
               <div className="bg-[#FAF8F2] w-full h-full pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] flex flex-col justify-between overflow-hidden" onClick={e => e.stopPropagation()}>
                   <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 flex justify-between items-center pb-3 border-b-2 border-beige-dark flex-shrink-0">
                       <h3 className="font-black text-xl text-cocoa flex items-center gap-2">
                           {fundForm.type === 'deposit' ? <PiggyBank className="text-teal-600" /> : <HandCoins className="text-orange-500" />}
                           {fundForm.type === 'deposit' ? '公費入金' : '公費支出'}
                       </h3>
                       <button onClick={() => setShowFundInputModal(false)} className="p-2 bg-white rounded-full text-gray-400 hover:text-red-400 border border-beige-dark shadow-sm transition-colors">
                           <X size={18} />
                       </button>
                   </div>

                   <div className="overflow-y-auto custom-scroll flex-1">
                   <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 py-4 space-y-4">
                        <div className="bg-white p-3.5 rounded-2xl border-2 border-beige-dark shadow-sm">
                            <label className="text-[10px] font-bold text-gray-400 ml-1 block mb-1">金額 {fundForm.type === 'deposit' ? '(每人)' : ''}</label>
                            <div className="grid grid-cols-4 gap-2">
                                <div className="col-span-3">
                                    <input type="number" step="any" autoFocus value={fundForm.amount} onChange={e => setFundForm({...fundForm, amount: e.target.value})} className="w-full bg-teal-50/50 p-3 rounded-xl border-2 border-teal-100 outline-none font-black text-xl text-teal-800 placeholder-teal-200" placeholder="0"/>
                                </div>
                                <div className="col-span-1">
                                    <select value={fundForm.currency} onChange={e => setFundForm({...fundForm, currency: e.target.value})} className="w-full h-full bg-teal-50/50 p-2 rounded-xl border-2 border-teal-100 outline-none font-bold text-teal-800 text-xs">
                                         {allowedCurrencyCodes.map(code => (<option key={code} value={code}>{code}</option>))}
                                    </select>
                                </div>
                            </div>
                        </div>

                        {fundForm.type === 'expense' && (
                            <div className="flex flex-wrap gap-2">
                                {FUND_SHORTCUTS.map(s => (
                                    <button key={s} onClick={() => setFundForm({...fundForm, title: s})} className="text-xs bg-white text-gray-600 border border-beige-dark px-3 py-1.5 rounded-xl font-bold hover:bg-teal-50 hover:text-teal-600 transition-colors shadow-sm">{s}</button>
                                ))}
                            </div>
                        )}

                        <div className="bg-white p-3.5 rounded-2xl border-2 border-beige-dark shadow-sm">
                            <label className="text-[10px] font-bold text-gray-400 ml-1 block mb-1">項目說明</label>
                            <textarea 
                                value={fundForm.title} 
                                onChange={e => setFundForm({...fundForm, title: e.target.value})} 
                                className="w-full bg-beige/30 p-3 rounded-xl border border-beige-dark outline-none font-bold text-cocoa resize-none h-20 leading-tight" 
                                placeholder={fundForm.type === 'deposit' ? "例如: 公費" : "例如: 晚餐\n(詳細內容...)"}
                            />
                        </div>
                        
                        {fundForm.type === 'deposit' && (
                            <div className="bg-white p-3.5 rounded-2xl border-2 border-beige-dark shadow-sm">
                                <label className="text-[10px] font-bold text-gray-400 ml-1 mb-2 block">繳款人 (可多選，每人金額皆為上方輸入金額)</label>
                                <div className="flex flex-wrap gap-2">
                                    {members.map(m => (
                                        <button key={m.id} type="button" onClick={() => toggleFundPayer(m.id)} className={`flex items-center gap-1.5 pl-2 pr-3.5 py-1.5 rounded-xl text-xs border-2 whitespace-nowrap font-bold transition-all ${fundForm.payers.includes(m.id) ? 'bg-teal-500 text-white border-teal-600 shadow-md' : 'bg-beige/40 text-gray-500 border-beige-dark'}`}><span aria-hidden="true" className="inline-flex flex-none rounded-full overflow-hidden bg-white"><Avatar id={m.avatar} seed={m.name} size={24} /></span><span>{m.name}</span></button>
                                    ))}
                                </div>
                            </div>
                        )}

                        {fundForm.type === 'expense' && (
                            <div className="bg-white p-3.5 rounded-2xl border-2 border-beige-dark shadow-sm">
                                <label className="text-[10px] font-bold text-gray-400 ml-1 mb-2 block">參與分攤 (誰使用了公費?)</label>
                                <div className="flex flex-wrap gap-2">
                                    {members.map(m => (
                                        <button key={m.id} type="button" onClick={() => toggleFundInvolved(m.id)} className={`flex items-center gap-1.5 pl-2 pr-3.5 py-1.5 rounded-xl text-xs border-2 whitespace-nowrap font-bold transition-all ${fundForm.involvedMembers.includes(m.id) ? 'bg-red-400 text-white border-red-500 shadow-md' : 'bg-beige/40 text-gray-500 border-beige-dark'}`}><span aria-hidden="true" className="inline-flex flex-none rounded-full overflow-hidden bg-white"><Avatar id={m.avatar} seed={m.name} size={24} /></span><span>{m.name}</span></button>
                                    ))}
                                </div>
                            </div>
                        )}

                        <div className="grid grid-cols-2 gap-2">
                            <DatePickerField
                                label="日期"
                                value={fundForm.date}
                                onChange={val => setFundForm({...fundForm, date: val})}
                                themeColor={fundForm.type === 'deposit' ? 'sage' : 'orange'}
                            />
                            <TimePickerField
                                label="時間"
                                value={fundForm.time}
                                onChange={val => setFundForm({...fundForm, time: val})}
                                themeColor={fundForm.type === 'deposit' ? 'sage' : 'orange'}
                            />
                        </div>
                   </div>
                   </div>

                   <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 pt-3 border-t-2 border-beige-dark mt-auto flex-shrink-0">
                       <div className="flex gap-3 pr-1.5 pb-1.5">
                           <button onClick={() => setShowFundInputModal(false)} className="flex-1 py-3 rounded-2xl bg-white text-gray-400 font-bold border-2 border-beige-dark hover:bg-gray-50 transition-colors text-sm">取消</button>
                           <button onClick={handleAddFund} className={`flex-1 py-3 rounded-2xl text-white font-black shadow-md border-2 active:translate-y-1 transition-all text-sm ${fundForm.type === 'deposit' ? 'bg-teal-500 border-teal-600 shadow-hard-teal' : 'bg-red-400 border-red-500'}`}>確認</button>
                       </div>
                   </div>
               </div>
           </div>,
           document.body
       )}

       {/* Delete Confirm Modal (Replacing window.confirm) */}
       <DeleteItemConfirmModal 
            isOpen={itemToDelete !== null} 
            onClose={() => setItemToDelete(null)} 
            onConfirm={confirmDelete}
            title="此筆支出項目"
       />

       {/* Settle Confirm Modal (Only for General) */}
       {settleConfirm && typeof document !== 'undefined' && createPortal(
           <div className="fixed inset-0 bg-cocoa/60 z-[1000] flex flex-col items-center justify-end sm:justify-center sm:p-4 backdrop-blur-md animate-fade-in" onClick={() => setSettleConfirm(null)}>
               <div className="bg-[#FAF8F2] w-full h-full sm:h-auto sm:max-h-[90vh] sm:max-w-xs sm:rounded-[2.5rem] rounded-none p-6 shadow-2xl border-0 sm:border-4 sm:border-sage-dark text-center flex flex-col justify-between overflow-hidden sm:my-auto" onClick={e => e.stopPropagation()}>
                   <div className="flex justify-between items-center pb-3 border-b-2 border-beige-dark flex-shrink-0 sm:hidden">
                       <h3 className="font-black text-lg text-cocoa">結算確認</h3>
                       <button onClick={() => setSettleConfirm(null)} className="p-2 bg-white rounded-full text-gray-400 hover:text-red-400 border border-beige-dark shadow-sm transition-colors">
                           <X size={18} />
                       </button>
                   </div>
                   <div className="my-auto py-6">
                       <div className="w-20 h-20 bg-sage-light rounded-full flex items-center justify-center mx-auto mb-6 border-4 border-white shadow-md text-sage animate-bounce">
                           <CheckCircle2 size={40} />
                       </div>
                       <h3 className="text-xl font-black text-cocoa mb-2">確認收款？</h3>
                       <p className="text-sm font-bold text-gray-400 mb-2 leading-relaxed">
                           您確定 <span className="text-sage-dark font-black">[{settleConfirm.memberName}]</span><br/>已經將{' '}
                           <span className="text-cocoa font-black">
                             {settleConfirm.amount !== null
                               ? `NT$ ${settleConfirm.amount.toLocaleString()}`
                               : `${settleConfirm.currency} ${settleConfirm.origAmount.toLocaleString()}`}
                           </span>
                           <br/>繳清給代墊人嗎？
                       </p>
                       {settleConfirm.amount === null && (
                         <p className="text-[11px] font-bold text-amber-600 mb-2">
                           {formatMissingRateWarning(settleConfirm.currency)}
                         </p>
                       )}
                   </div>
                   <div className="flex gap-3 pt-3 border-t-2 border-beige-dark mt-auto flex-shrink-0">
                       <button onClick={() => setSettleConfirm(null)} className="flex-1 py-3.5 rounded-2xl bg-white text-gray-400 font-bold border-2 border-beige-dark hover:bg-gray-50 transition-colors">取消</button>
                       <button onClick={() => performToggle(settleConfirm.exp, settleConfirm.memberId, settleConfirm.memberName)} className="flex-1 py-3.5 rounded-2xl bg-sage text-white font-bold shadow-hard-sage border-2 border-sage-dark active:translate-y-1 active:shadow-none transition-all">確定繳清</button>
                   </div>
               </div>
           </div>,
           document.body
       )}

       {localLightbox && (
           <Lightbox
               images={localLightbox.images}
               initialIndex={localLightbox.index}
               onClose={() => setLocalLightbox(null)}
           />
       )}
    </div>
  );
};
