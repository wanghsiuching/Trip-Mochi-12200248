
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
import { computeExpenseSplit, formatExpenseAmount, formatFeeAmount } from '../src/utils/expenseSplit';
import { ExpenseDistributionChart, detectExpenseCategory, ExpenseCategoryKey } from './ExpenseDistributionChart';
import { uploadOrCompressImage, calculateImageBudget, balanceImagesForDocument } from '../utils/imageService';
import { Lightbox } from './Lightbox';

interface ExpensesViewProps {
  expenses: Expense[];
  members: Member[];
  currencies: Currency[];
  onAdd: (expense: Omit<Expense, 'id'>) => void;
  onUpdate: (expense: Expense) => void;
  onDelete: (id: number) => void;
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
  // Helper: Defined getExchangeRate helper inside the component
  const getExchangeRate = (code: string): number => currencies.find(c => c.code === code)?.rate || 1;

  const [viewMode, setViewMode] = useState<'general' | 'fund'>('general');
  const [mobileTab, setMobileTab] = useState<'input' | 'list'>(highlightId || isReadOnly ? 'list' : 'input');
  
  // General Form State
  const [form, setForm] = useState({ 
      amount: '', title: '', currency: 'TWD', payer: members[0]?.name || '我', involvedMembers: [] as string[],
      paymentMethod: '現金', location: '', 
      isCreditCard: false, hasServiceFee: false, serviceFeePercentage: '1.5',
      expenseType: 'dining' as ExpenseCategoryKey,
      date: new Date().toISOString().split('T')[0], time: new Date().toTimeString().slice(0, 5)
  });

  // Public Fund Form State
  const [fundForm, setFundForm] = useState({
      type: 'expense' as 'deposit' | 'expense',
      amount: '', 
      title: '', 
      currency: 'TWD', 
      expenseType: 'dining' as ExpenseCategoryKey,
      payers: [] as string[], // For Batch Deposit
      involvedMembers: [] as string[], // For Expense participants
      date: new Date().toISOString().split('T')[0], 
      time: new Date().toTimeString().slice(0, 5)
  });
  
  const [filter, setFilter] = useState('all');
  
  // Edit State
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [editForm, setEditForm] = useState<any>(null);

  const [settleConfirm, setSettleConfirm] = useState<{ exp: Expense, memberName: string, amount: number } | null>(null);
  const [showFundInputModal, setShowFundInputModal] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<number | null>(null);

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
    // Default involved members to all for general expenses initially
    if (form.involvedMembers.length === 0 && members.length > 0) {
        setForm(prev => ({ ...prev, involvedMembers: members.map(m => m.name) }));
    }
  }, [members.length]);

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
  /* Explicitly cast result to number to avoid TS errors in arithmetic operations */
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

  /* Ensure return type is strictly number */
  const calculateTWD = (amount: number, currency: string, hasFee: boolean = false, feePct: number = 0): number => {
      return computeExpenseSplit({
        amount,
        currency,
        exchangeRate: getExchangeRate(currency),
        hasServiceFee: hasFee,
        serviceFeePercentage: feePct,
        participantCount: 1,
      }).totalTWD;
  };

  // Filter Expenses by Category
  const generalExpenses = expenses.filter(e => !e.category || e.category === 'general');
  const fundExpenses = expenses.filter(e => e.category === 'public_fund');

  // General Filter
  const filteredGeneralExpenses = filter === 'all' 
    ? generalExpenses 
    : generalExpenses.filter(e => e.payer === filter || e.involvedMembers?.includes(filter));

  const totalGeneralTWD = filteredGeneralExpenses.reduce((acc, curr) => 
    acc + calculateTWD(curr.amount, curr.currency, curr.hasServiceFee || false, curr.serviceFeePercentage || 0), 0);

  // Fund Calculations (TWD Total Balance)
  const totalDepositTWD = fundExpenses.filter(e => e.fundType === 'deposit').reduce((acc, curr) => acc + calculateTWD(curr.amount, curr.currency), 0);
  const totalFundExpenseTWD = fundExpenses.filter(e => e.fundType === 'expense').reduce((acc, curr) => acc + calculateTWD(curr.amount, curr.currency), 0);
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
      const budget = calculateImageBudget(formImages.length + files.length);
      const uploaded: string[] = [];
      for (let i = 0; i < files.length; i++) {
        setUploadProgressText(`${i + 1}/${files.length}`);
        const urlOrBase64 = await uploadOrCompressImage(files[i], tripId, budget);
        if (urlOrBase64) uploaded.push(urlOrBase64);
      }
      if (uploaded.length > 0) {
        const balanced = await balanceImagesForDocument([...formImages, ...uploaded]);
        setFormImages(balanced);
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
      const budget = calculateImageBudget(currentImgs.length + files.length);
      const uploaded: string[] = [];
      for (let i = 0; i < files.length; i++) {
        setEditUploadProgressText(`${i + 1}/${files.length}`);
        const urlOrBase64 = await uploadOrCompressImage(files[i], tripId, budget);
        if (urlOrBase64) uploaded.push(urlOrBase64);
      }
      if (uploaded.length > 0) {
        const balanced = await balanceImagesForDocument([...currentImgs, ...uploaded]);
        setEditForm((prev: any) => prev ? { ...prev, images: balanced } : prev);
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
    if (!form.amount || !form.title) {
        onShowToast("請填寫金額與項目", "error");
        return;
    }
    const finalImages = formImages.length > 0 ? await balanceImagesForDocument(formImages) : [];
    onAdd({
        category: 'general',
        expenseType: form.expenseType,
        amount: Number(form.amount), title: form.title, currency: form.currency, payer: form.payer,
        involvedMembers: form.involvedMembers.length > 0 ? form.involvedMembers : [form.payer], 
        settledMembers: [form.payer], 
        paymentMethod: form.isCreditCard ? '信用卡' : '現金', 
        isCreditCard: form.isCreditCard,
        hasServiceFee: form.hasServiceFee,
        serviceFeePercentage: form.hasServiceFee ? Number(form.serviceFeePercentage) : 0,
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
      if (!fundForm.amount || !fundForm.title) {
          onShowToast("請填寫金額與項目", "error");
          return;
      }

      if (fundForm.type === 'deposit') {
          const payers = fundForm.payers.length > 0 ? fundForm.payers : [members[0].name];
          payers.forEach(payer => {
              onAdd({
                  category: 'public_fund',
                  fundType: 'deposit',
                  amount: Number(fundForm.amount),
                  title: fundForm.title,
                  currency: fundForm.currency,
                  payer: payer,
                  involvedMembers: [], 
                  paymentMethod: '現金',
                  location: '',
                  image: null, images: [], date: fundForm.date, time: fundForm.time, comments: []
              });
          });
          onShowToast(`已新增 ${payers.length} 筆入金紀錄`, "success");
      } else {
          onAdd({
              category: 'public_fund',
              fundType: 'expense',
              expenseType: fundForm.expenseType,
              amount: Number(fundForm.amount),
              title: fundForm.title,
              currency: fundForm.currency,
              payer: '公費',
              involvedMembers: fundForm.involvedMembers.length > 0 ? fundForm.involvedMembers : members.map(m => m.name),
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
      setEditingExpense(exp);
      setEditForm({
          amount: exp.amount, title: exp.title, currency: exp.currency, payer: exp.payer,
          involvedMembers: exp.involvedMembers || [],
          paymentMethod: exp.paymentMethod,
          isCreditCard: exp.isCreditCard,
          hasServiceFee: exp.hasServiceFee,
          serviceFeePercentage: exp.serviceFeePercentage,
          expenseType: exp.expenseType || detectExpenseCategory(exp),
          date: exp.date, time: exp.time,
          fundType: exp.fundType,
          category: exp.category,
          images: existingImages
      });
      setShowEditModal(true);
  };

  const handleSaveEdit = async () => {
      if (!editingExpense || !editForm) return;
      const finalImages = !editForm.fundType
          ? (editForm.images && editForm.images.length > 0 ? await balanceImagesForDocument(editForm.images) : [])
          : (editingExpense.images || []);
      onUpdate({
          ...editingExpense,
          amount: Number(editForm.amount),
          title: editForm.title,
          currency: editForm.currency,
          payer: editForm.payer,
          involvedMembers: editForm.involvedMembers,
          paymentMethod: editForm.isCreditCard ? '信用卡' : '現金',
          isCreditCard: editForm.isCreditCard,
          hasServiceFee: editForm.hasServiceFee,
          serviceFeePercentage: editForm.hasServiceFee ? Number(editForm.serviceFeePercentage) : 0,
          expenseType: editForm.expenseType,
          date: editForm.date,
          time: editForm.time,
          ...(!editForm.fundType ? { images: finalImages, image: finalImages[0] || null } : {})
      });
      setShowEditModal(false);
      setEditingExpense(null);
      onShowToast("修改成功", "success");
  };

  const handleDeleteClick = (id: number) => {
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

  const performToggle = (exp: Expense, memberName: string) => {
      if (isReadOnly) return;
      if (settleConfirm) {
          const updatedSettled = [...(exp.settledMembers || []), memberName];
          onUpdate({ ...exp, settledMembers: updatedSettled });
          setSettleConfirm(null);
          onShowToast("已標記為已繳款", "success");
      } else {
          const isSettled = exp.settledMembers?.includes(memberName);
          if (isSettled) {
              if (exp.payer === memberName) return;
              if (window.confirm(`確定要將 ${memberName} 標記為未繳款嗎？`)) {
                  const updatedSettled = exp.settledMembers?.filter(m => m !== memberName);
                  onUpdate({ ...exp, settledMembers: updatedSettled });
              }
          } else {
              const totalAmount = calculateTWD(exp.amount, exp.currency, exp.hasServiceFee || false, exp.serviceFeePercentage || 0);
              const perPerson = totalAmount / (exp.involvedMembers?.length || 1);
              setSettleConfirm({ exp, memberName, amount: Math.round(perPerson) });
          }
      }
  };

  const toggleGeneralInvolved = (name: string) => {
      setForm(prev => {
          const current = prev.involvedMembers;
          if (current.includes(name)) return { ...prev, involvedMembers: current.filter(m => m !== name) };
          return { ...prev, involvedMembers: [...current, name] };
      });
  };

  const toggleFundPayer = (name: string) => {
      setFundForm(prev => {
          const current = prev.payers;
          if (current.includes(name)) return { ...prev, payers: current.filter(m => m !== name) };
          return { ...prev, payers: [...current, name] };
      });
  };

  const toggleFundInvolved = (name: string) => {
      setFundForm(prev => {
          const current = prev.involvedMembers;
          if (current.includes(name)) return { ...prev, involvedMembers: current.filter(m => m !== name) };
          return { ...prev, involvedMembers: [...current, name] };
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
      
      let paidUpfrontTWD = 0;
      let myOwnShareTWD = 0;
      let waitingFromOthers = 0;
      let pendingToOthers = 0;

      generalExpenses.forEach(exp => {
        const expTWD = calculateTWD(exp.amount, exp.currency, exp.hasServiceFee || false, exp.serviceFeePercentage || 0);
        const involved = exp.involvedMembers || [];
        const splitCount = involved.length || 1;
        const perPersonShare = expTWD / splitCount;

        if (exp.payer === filter) {
            paidUpfrontTWD += expTWD;
            involved.forEach(m => {
                if (m === filter) myOwnShareTWD += perPersonShare;
                else {
                    const isSettled = exp.settledMembers?.includes(m);
                    if (!isSettled) waitingFromOthers += perPersonShare;
                }
            });
        } else if (involved.includes(filter)) {
            myOwnShareTWD += perPersonShare;
            const isSettled = exp.settledMembers?.includes(filter);
            if (!isSettled) pendingToOthers += perPersonShare;
        }
      });

      return (
        <div className="mb-8 bg-white p-6 rounded-[2.5rem] border-2 border-sage shadow-hard-sm animate-scale-in relative overflow-hidden">
            <div className="absolute top-0 right-0 p-4 opacity-5"><HelpCircle size={80}/></div>
            <div className="flex justify-between items-center mb-6">
                <div className="flex items-center gap-3">
                    {(() => {
                      const filterMember = members.find(m => m.name === filter);
                      return (
                        <div aria-hidden="true" className="bg-beige p-1.5 rounded-2xl border border-beige-dark flex items-center justify-center">
                          <Avatar id={filterMember?.avatar} seed={filter} size={40} />
                        </div>
                      );
                    })()}
                    <div>
                        <h4 className="font-black text-cocoa text-xl">{filter} 的分帳結報</h4>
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
    participantCount: number
  ) => {
    const amountNum = Number(rawAmount) || 0;
    const hasAmountInput = String(rawAmount ?? '').trim() !== '' && amountNum > 0;
    const split = computeExpenseSplit({
      amount: amountNum,
      currency: currency || 'TWD',
      exchangeRate: getExchangeRate(currency || 'TWD'),
      hasServiceFee,
      serviceFeePercentage: Number(rawFeePct) || 0,
      participantCount,
    });

    return (
      <div
        aria-live="polite"
        className="bg-[#2D5037] text-white p-4 rounded-2xl shadow-sm space-y-2 border border-[#23402B]"
      >
        <div className="flex justify-between items-center text-xs font-bold text-white/85">
          <span>總價</span>
          <span className="font-sans tabular-nums font-black text-white">
            {hasAmountInput ? `${currency} ${formatExpenseAmount(split.baseAmount, 6)}` : '—'}
          </span>
        </div>

        {split.feeEnabled && (
          <div className="flex justify-between items-center text-xs font-bold text-white/85">
            <span>＋ 手續費 {split.feePercentage}%</span>
            <span className="font-sans tabular-nums font-black text-white">
              {hasAmountInput ? `${currency} ${formatFeeAmount(split.feeAmount)}` : '—'}
            </span>
          </div>
        )}

        <div className="flex justify-between items-center text-xs font-bold text-white/85">
          <span>{split.feeEnabled ? '合計 (含手續費)' : '合計'}</span>
          <span className="font-sans tabular-nums font-black text-white">
            {hasAmountInput ? (
              <>
                {currency} {formatExpenseAmount(split.totalWithFee)}
                {currency !== 'TWD' && (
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
              {hasAmountInput && split.perPersonOrig !== null
                ? currency === 'TWD'
                  ? `NT$ ${(split.perPersonTWD ?? 0).toLocaleString('en-US')}`
                  : `${currency} ${formatExpenseAmount(split.perPersonOrig)}`
                : '—'}
            </span>
          </div>
          <p className="text-[11px] font-bold text-emerald-100/90 mt-1 text-right font-sans tabular-nums">
            {hasAmountInput && split.perPersonOrig !== null
              ? currency !== 'TWD'
                ? `≈ NT$ ${(split.perPersonTWD ?? 0).toLocaleString('en-US')} · ${split.feeEnabled ? '已含手續費' : '未加計手續費'}`
                : split.feeEnabled
                  ? '已含手續費'
                  : '未加計手續費'
              : split.participantCount === 0 && hasAmountInput
                ? '請至少選 1 人'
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
            {viewMode === 'general' && !isReadOnly && (
                <div className="flex gap-2">
                    <button onClick={() => setMobileTab('input')} className={`flex-1 py-2.5 rounded-xl text-xs font-black transition-all border-2 ${mobileTab === 'input' ? 'bg-sage border-sage text-white shadow-sm' : 'bg-white border-beige-dark text-gray-400 hover:bg-gray-50'}`}>新增支出</button>
                    <button onClick={() => setMobileTab('list')} className={`flex-1 py-2.5 rounded-xl text-xs font-black transition-all border-2 ${mobileTab === 'list' ? 'bg-sage border-sage text-white shadow-sm' : 'bg-white border-beige-dark text-gray-400 hover:bg-gray-50'}`}>查看明細</button>
                </div>
            )}
       </div>

       {/* === GENERAL (SPLIT) MODE === */}
       {viewMode === 'general' && (
         <div className="px-4 w-full max-w-md mx-auto">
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
                                <input type="number" value={form.amount} onChange={e => setForm({...form, amount: e.target.value})} className="w-full bg-transparent text-cocoa outline-none font-black text-xl" placeholder="0" />
                            </div>
                            <div className="bg-white p-3 rounded-xl border-2 border-beige-dark shadow-sm overflow-hidden">
                                <label className="text-[10px] text-gray-400 block mb-1 font-bold">幣別</label>
                                <select value={form.currency} onChange={e => setForm({...form, currency: e.target.value})} className="w-full bg-transparent text-cocoa outline-none font-bold text-xs">
                                    <option value="TWD">TWD</option>
                                    {currencies.map(c => (<option key={c.code} value={c.code}>{c.code}</option>))}
                                </select>
                            </div>
                        </div>

                        <div className="flex items-center justify-between mt-2 mb-1 px-1">
                            <ToggleSwitch checked={form.hasServiceFee} onChange={(checked) => setForm({...form, hasServiceFee: checked})} label="額外手續費/稅金" colorClass="bg-blue-400" />
                            {form.hasServiceFee && (
                                <div className="flex items-center gap-1 bg-white px-2 py-1 rounded-lg border border-beige-dark shadow-sm">
                                    <input type="number" value={form.serviceFeePercentage} onChange={e => setForm({...form, serviceFeePercentage: e.target.value})} className="w-10 bg-transparent text-xs font-bold text-center outline-none text-cocoa border-b border-gray-200" placeholder="1.5"/>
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
                            form.involvedMembers.length
                        )}

                        <div>
                            <label className="text-[10px] text-gray-400 block mb-2 font-bold ml-1 flex items-center gap-1"><User size={12}/> 付款人 (誰墊付?)</label>
                            <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">{members.map(m => (<button key={m.id} type="button" onClick={() => setForm({...form, payer: m.name})} className={`flex items-center gap-1.5 pl-2 pr-3.5 py-1.5 rounded-full text-xs border-2 whitespace-nowrap font-bold transition-all ${form.payer === m.name ? 'bg-sage text-white border-sage shadow-md' : 'bg-white text-gray-500 border-beige-dark'}`}><span aria-hidden="true" className="inline-flex flex-none rounded-full overflow-hidden bg-white"><Avatar id={m.avatar} seed={m.name} size={24} /></span><span>{m.name}</span></button>))}</div>
                        </div>

                        <div className="bg-white p-3 rounded-xl border-2 border-beige-dark shadow-sm">
                            <div className="flex justify-between items-center mb-2">
                                <label className="text-[10px] text-gray-400 font-bold block flex items-center gap-1"><Users size={12}/> 參與分攤成員</label>
                                <div className="flex gap-2">
                                    <button type="button" onClick={() => setForm({...form, involvedMembers: members.map(m => m.name)})} className="text-[10px] bg-white border-2 border-beige-dark text-cocoa font-bold px-3 py-1.5 rounded-lg shadow-sm hover:bg-beige active:scale-95 transition-all">全選</button>
                                    <button type="button" onClick={() => setForm({...form, involvedMembers: []})} className="text-[10px] bg-white border-2 border-beige-dark text-gray-400 font-bold px-3 py-1.5 rounded-lg shadow-sm hover:bg-gray-50 active:scale-95 transition-all">清除</button>
                                </div>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                {members.map(m => (
                                    <button key={m.id} type="button" onClick={() => toggleGeneralInvolved(m.name)} className={`flex items-center gap-1.5 pl-2 pr-3 py-1.5 rounded-lg text-xs font-bold border-2 transition-all ${form.involvedMembers.includes(m.name) ? 'bg-orange-50 text-orange-500 border-orange-200' : 'bg-white text-gray-400 border-beige-dark'}`}>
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
                    <button onClick={handleAddGeneral} disabled={isUploadingImage} className="w-full mt-6 bg-sage text-white py-4 rounded-2xl font-black shadow-hard-sage border-2 border-sage-dark flex items-center justify-center gap-2 text-lg active:translate-y-1 active:shadow-none transition-all disabled:opacity-60"><Check size={24}/> 確認記帳</button>
                </div>
              </div>
            )}

            {mobileTab === 'list' && (
              <div className="pb-32 w-full animate-fade-in">
                <div className="mb-4 overflow-x-auto no-scrollbar py-2 flex gap-2.5 items-center">
                    <button onClick={() => setFilter('all')} className={`flex-shrink-0 px-5 py-2.5 rounded-full border-2 font-black text-sm transition-all ${filter === 'all' ? 'bg-cocoa text-white border-cocoa shadow-md' : 'bg-white text-gray-400 border-beige-dark'}`}>全部</button>
                    {members.map(m => (
                        <button key={m.id} onClick={() => setFilter(m.name)} className={`flex-shrink-0 flex items-center gap-2 pl-2.5 pr-4 py-1.5 rounded-full border-2 transition-all ${filter === m.name ? 'bg-sage text-white border-sage shadow-md scale-105' : 'bg-white text-gray-500 border-beige-dark'}`}>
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
                    filterMember={filter} 
                    title="分帳費用分佈"
                />

                <div className="bg-sage text-white p-6 rounded-[2rem] shadow-hard-sm relative overflow-hidden border-2 border-sage-dark mb-6">
                    <div className="absolute -right-6 -top-6 w-32 h-32 bg-white rounded-full opacity-10 blur-2xl"></div>
                    <p className="opacity-80 text-xs mb-1 font-bold">{filter === 'all' ? '分帳總支出' : filter + ' 的分帳相關'} (TWD)</p>
                    <h2 className="text-4xl font-black tracking-tight truncate font-mono">NT$ {Math.round(totalGeneralTWD).toLocaleString()}</h2>
                </div>

                <div className="space-y-6">
                    {sortedGeneralDates.map(date => (
                        <div key={date}>
                            <div className="sticky top-0 z-10 bg-beige/95 backdrop-blur-md py-2 mb-3 border-b border-beige-dark border-dashed flex justify-between items-center">
                                <span className="bg-white text-cocoa px-4 py-1 rounded-full text-xs font-black shadow-sm border border-beige-dark">{date}</span>
                            </div>
                            <div className="space-y-4">
                                {groupedGeneralExpenses[date].map(exp => {
                                    const isPayer = filter !== 'all' && exp.payer === filter;
                                    const split = computeExpenseSplit({
                                        amount: Number(exp.amount) || 0,
                                        currency: exp.currency || 'TWD',
                                        exchangeRate: getExchangeRate(exp.currency || 'TWD'),
                                        hasServiceFee: Boolean(exp.hasServiceFee),
                                        serviceFeePercentage: Number(exp.serviceFeePercentage) || 0,
                                        participantCount: exp.involvedMembers?.length || 1,
                                    });
                                    const payerMember = members.find(m => m.name === exp.payer);
                                    const categoryKey = detectExpenseCategory(exp);
                                    const categoryOpt = CATEGORY_OPTIONS.find(c => c.key === categoryKey) || CATEGORY_OPTIONS[4];
                                    const CatIcon = categoryOpt.icon;

                                    return (
                                        <div 
                                            key={exp.id} 
                                            id={`expense-${exp.id}`} 
                                            onClick={isReadOnly ? undefined : () => handleEditClick(exp)}
                                            className={`bg-white p-5 rounded-[2rem] shadow-hard-sm border-2 transition-all border-beige-dark relative group ${isReadOnly ? '' : 'hover:border-sage cursor-pointer'}`}
                                        >
                                            {!isReadOnly && (
                                              <button 
                                                  type="button"
                                                  onClick={(e) => { e.stopPropagation(); handleEditClick(exp); }}
                                                  className="absolute top-4 right-4 p-2 bg-gray-50 text-gray-400 rounded-full border border-beige-dark opacity-100 sm:opacity-80 sm:group-hover:opacity-100 transition-all hover:bg-sage hover:text-white z-20"
                                                  title="編輯此支出"
                                              >
                                                  <Edit3 size={16} />
                                              </button>
                                            )}

                                            <div className="flex items-center gap-3.5 mb-3.5 pr-10">
                                                <div aria-hidden="true" className="w-12 h-12 rounded-full bg-beige border-2 border-beige-dark flex-shrink-0 flex items-center justify-center relative overflow-hidden shadow-inner">
                                                    <Avatar
                                                      id={payerMember?.avatar}
                                                      seed={exp.payer}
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
                                                        {exp.currency} {formatExpenseAmount(split.baseAmount)}
                                                        {!split.feeEnabled && exp.currency !== 'TWD' && (
                                                            <span className="text-[11px] font-bold text-gray-400 ml-1.5">
                                                                (≈ NT$ {Math.round(split.totalTWD).toLocaleString('en-US')})
                                                            </span>
                                                        )}
                                                    </span>
                                                </div>

                                                {split.feeEnabled && (
                                                    <>
                                                        <div className="flex justify-between items-center text-xs font-bold text-gray-500">
                                                            <span>＋ 手續費 {split.feePercentage}%</span>
                                                            <span className="font-sans tabular-nums font-black text-cocoa">
                                                                {exp.currency} {formatFeeAmount(split.feeAmount)}
                                                            </span>
                                                        </div>
                                                        <div className="flex justify-between items-center text-xs font-bold text-gray-500">
                                                            <span>合計 (含手續費)</span>
                                                            <span className="font-sans tabular-nums font-black text-cocoa">
                                                                {exp.currency} {formatExpenseAmount(split.totalWithFee)}
                                                                {exp.currency !== 'TWD' && (
                                                                    <span className="text-[11px] font-bold text-gray-400 ml-1.5">
                                                                        (≈ NT$ {Math.round(split.totalTWD).toLocaleString('en-US')})
                                                                    </span>
                                                                )}
                                                            </span>
                                                        </div>
                                                    </>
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
                                                            {exp.currency === 'TWD'
                                                                ? `NT$ ${(split.perPersonTWD ?? 0).toLocaleString('en-US')}`
                                                                : `${exp.currency} ${formatExpenseAmount(split.perPersonOrig ?? 0)}`}
                                                        </span>
                                                        {exp.currency !== 'TWD' && (
                                                            <span className="text-[11px] font-bold text-sage font-sans tabular-nums mt-1 block">
                                                                ≈ NT$ {(split.perPersonTWD ?? 0).toLocaleString('en-US')}
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="pt-3 border-t-2 border-dashed border-gray-100">
                                                <div className="flex justify-between items-center mb-3 gap-2 flex-wrap">
                                                    <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">分攤成員及繳費狀態</span>
                                                    <span className="inline-flex items-center gap-1.5 text-[11px] font-black text-cocoa bg-beige/70 pl-1.5 pr-2.5 py-0.5 rounded-lg border border-beige-dark">
                                                        <span aria-hidden="true" className="inline-flex flex-none rounded-full overflow-hidden"><Avatar id={payerMember?.avatar} seed={exp.payer} size={24} /></span>
                                                        <span>付款人：{exp.payer}</span>
                                                    </span>
                                                </div>
                                                <div className="flex flex-wrap gap-2 items-center">
                                                    {exp.involvedMembers?.map(mName => {
                                                        const isSettled = exp.payer === mName || (exp.settledMembers || []).includes(mName);
                                                        const involvedMember = members.find(m => m.name === mName);
                                                        return (
                                                            <button 
                                                                key={mName} 
                                                                type="button"
                                                                disabled={isReadOnly}
                                                                onClick={isReadOnly ? undefined : (e) => { e.stopPropagation(); performToggle(exp, mName); }} 
                                                                className={`flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-xl border-2 transition-all ${isReadOnly ? 'cursor-default' : 'active:scale-95'} ${isSettled ? 'bg-sage-light/50 border-sage/30 text-sage' : 'bg-orange-50 border-orange-100 text-orange-400 shadow-sm'}`}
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
                            <h2 className="text-5xl font-black font-mono tracking-tight mb-6">NT$ {fundBalanceTWD.toLocaleString()}</h2>
                            
                            <div className="flex flex-wrap gap-4 justify-center bg-teal-700/30 p-4 rounded-3xl border border-teal-500/50">
                                {Object.entries(fundBalancesByCurrency).map(([curr, balance]) => {
                                    if (balance === 0 && curr === 'TWD') return null;
                                    /* Explicitly cast balance to number to ensure arithmetic safety */
                                    const twdVal = curr === 'TWD' ? 0 : Math.round(Number(balance) * getExchangeRate(curr));
                                    return (
                                        <div key={curr} className="text-center px-4 border-r last:border-none border-teal-500/50">
                                            <div className="text-xs font-bold text-teal-200 uppercase mb-1">{curr} 剩餘</div>
                                            <div className="text-3xl font-black font-mono">{balance.toLocaleString()}</div>
                                            {curr !== 'TWD' && <div className="text-xs font-bold text-teal-300/80 mt-1">≈ NT$ {twdVal.toLocaleString()}</div>}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                   </div>

                   {/* Action Buttons - Spend is now larger */}
                   {!isReadOnly && (
                     <div className="flex gap-4 mb-8 items-stretch">
                         <button onClick={() => { setFundForm({...fundForm, type: 'deposit', payers: [], title: '', amount: ''}); setShowFundInputModal(true); }} className="flex-1 bg-white border-2 border-beige-dark p-4 rounded-2xl shadow-hard-sm active:translate-y-1 active:shadow-none transition-all flex flex-col items-center justify-center gap-1 group hover:border-teal-300">
                             <div className="w-10 h-10 bg-green-50 text-green-500 rounded-full flex items-center justify-center border-2 border-green-100 group-hover:scale-110 transition-transform"><PiggyBank size={20} className="opacity-80"/><PlusCircle size={14} className="absolute -top-1 -right-1"/></div>
                             <span className="font-bold text-cocoa text-xs">入金</span>
                         </button>
                         <button onClick={() => { setFundForm({...fundForm, type: 'expense', involvedMembers: members.map(m=>m.name), title: '', amount: ''}); setShowFundInputModal(true); }} className="flex-[2.5] bg-white border-2 border-beige-dark p-5 rounded-2xl shadow-hard-sm active:translate-y-1 active:shadow-none transition-all flex items-center justify-center gap-4 group hover:border-red-300">
                             <div className="w-14 h-14 bg-red-50 text-red-500 rounded-full flex items-center justify-center border-2 border-red-200 group-hover:scale-110 transition-transform shadow-inner"><HandCoins size={28} strokeWidth={2.5}/></div>
                             <div className="text-left">
                                 <span className="font-black text-cocoa text-xl block">公費支出</span>
                                 <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Record Spend</span>
                             </div>
                         </button>
                     </div>
                   )}

                   {/* Public Fund Expense Category Distribution Chart (D3) */}
                   <ExpenseDistributionChart 
                       expenses={fundExpenses} 
                       currencies={currencies} 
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
                                       return (
                                           <div key={exp.id} className="bg-white p-4 rounded-2xl border-2 border-beige-dark flex items-center justify-between shadow-sm relative group">
                                               <div className="flex items-center gap-4 flex-1 min-w-0">
                                                   <div className={`w-12 h-12 rounded-xl flex-shrink-0 flex items-center justify-center border-2 ${isDeposit ? 'bg-green-50 border-green-100 text-green-500' : 'bg-red-50 border-red-100 text-red-500'}`}>
                                                       {isDeposit ? <PiggyBank size={24} className="opacity-80"/> : <HandCoins size={24}/>}
                                                   </div>
                                                   <div className="min-w-0 flex-1">
                                                       <div className="flex items-center gap-2 flex-wrap">
                                                           <h4 className="font-black text-cocoa text-lg leading-tight whitespace-pre-wrap">{exp.title || (isDeposit ? '公費入金' : '公費支出')}</h4>
                                                           {isDeposit && <span className="text-[10px] bg-beige px-2 py-0.5 rounded-full font-bold text-gray-500 whitespace-nowrap">From: {exp.payer}</span>}
                                                       </div>
                                                       <div className="flex items-center gap-2 mt-1">
                                                            <span className="text-xs font-bold text-gray-400">{exp.time}</span>
                                                            {!isDeposit && exp.involvedMembers && (
                                                                <div className="flex flex-wrap gap-1">
                                                                    {exp.involvedMembers.map((mName, i) => (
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
                                                   {exp.currency !== 'TWD' && <div className="text-[10px] font-bold text-gray-300">≈ NT$ {calculateTWD(exp.amount, exp.currency).toLocaleString()}</div>}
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
           <div className="fixed inset-0 bg-cocoa/60 backdrop-blur-sm z-[150] flex items-center justify-center p-4 animate-fade-in" onClick={() => setShowEditModal(false)}>
               <div className="bg-[#FAF8F2] w-full max-h-[92vh] max-w-md rounded-[2.5rem] p-5 sm:p-6 shadow-2xl border-4 border-beige-dark flex flex-col justify-between overflow-hidden animate-scale-in my-auto" onClick={e => e.stopPropagation()}>
                   <div className="flex justify-between items-center pb-3 border-b-2 border-beige-dark flex-shrink-0">
                       <h3 className="font-black text-xl text-cocoa flex items-center gap-2">
                           <Wallet className="text-sage" size={22}/>
                           {editForm.fundType ? (editForm.fundType === 'deposit' ? '編輯公費入金' : '編輯公費支出') : '編輯分帳支出'}
                       </h3>
                       <button onClick={() => setShowEditModal(false)} className="p-2 bg-white rounded-full text-gray-400 hover:text-red-400 border border-beige-dark shadow-sm transition-colors">
                           <X size={18} />
                       </button>
                   </div>
                   
                   <div className="overflow-y-auto custom-scroll flex-1 py-4 pr-1 space-y-3">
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
                                           <option value="TWD">TWD</option>
                                           {currencies.map(c => (<option key={c.code} value={c.code}>{c.code}</option>))}
                                       </select>
                                   </div>
                               </div>

                               <div className="flex items-center justify-between mt-2 mb-1 px-1">
                                   <ToggleSwitch 
                                       checked={editForm.hasServiceFee || false} 
                                       onChange={(checked) => setEditForm({
                                           ...editForm,
                                           hasServiceFee: checked,
                                           serviceFeePercentage: checked && !editForm.serviceFeePercentage ? '1.5' : editForm.serviceFeePercentage
                                       })} 
                                       label="額外手續費/稅金" 
                                       colorClass="bg-blue-400" 
                                   />
                                   {editForm.hasServiceFee && (
                                       <div className="flex items-center gap-1 bg-white px-2 py-1 rounded-lg border border-beige-dark shadow-sm">
                                           <input 
                                               type="number" 
                                               value={editForm.serviceFeePercentage || ''} 
                                               onChange={e => setEditForm({...editForm, serviceFeePercentage: e.target.value})} 
                                               className="w-10 bg-transparent text-xs font-bold text-center outline-none text-cocoa border-b border-gray-200" 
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
                                   (editForm.involvedMembers || []).length
                               )}

                               <div>
                                   <label className="text-[10px] text-gray-400 block mb-2 font-bold ml-1 flex items-center gap-1"><User size={12}/> 付款人 (誰墊付?)</label>
                                   <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                                       {members.map(m => (
                                           <button 
                                               key={m.id} 
                                               type="button" 
                                               onClick={() => setEditForm({...editForm, payer: m.name})} 
                                               className={`flex items-center gap-1.5 pl-2 pr-3.5 py-1.5 rounded-full text-xs border-2 whitespace-nowrap font-bold transition-all ${editForm.payer === m.name ? 'bg-sage text-white border-sage shadow-md' : 'bg-white text-gray-500 border-beige-dark'}`}
                                           >
                                               <span aria-hidden="true" className="inline-flex flex-none rounded-full overflow-hidden bg-white"><Avatar id={m.avatar} seed={m.name} size={24} /></span>
                                               <span>{m.name}</span>
                                           </button>
                                       ))}
                                   </div>
                               </div>

                               <div className="bg-white p-3 rounded-xl border-2 border-beige-dark shadow-sm">
                                   <div className="flex justify-between items-center mb-2">
                                       <label className="text-[10px] text-gray-400 font-bold block flex items-center gap-1"><Users size={12}/> 參與分攤成員</label>
                                       <div className="flex gap-2">
                                           <button 
                                               type="button" 
                                               onClick={() => setEditForm({...editForm, involvedMembers: members.map(m => m.name)})} 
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
                                       {members.map(m => (
                                           <button 
                                               key={m.id} 
                                               type="button" 
                                               onClick={() => {
                                                   const current = editForm.involvedMembers || [];
                                                   const updated = current.includes(m.name) ? current.filter((n: string) => n !== m.name) : [...current, m.name];
                                                   setEditForm({...editForm, involvedMembers: updated});
                                               }} 
                                               className={`flex items-center gap-1.5 pl-2 pr-3 py-1.5 rounded-lg text-xs font-bold border-2 transition-all ${editForm.involvedMembers?.includes(m.name) ? 'bg-orange-50 text-orange-500 border-orange-200' : 'bg-white text-gray-400 border-beige-dark'}`}
                                           >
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
                                       <input type="number" value={editForm.amount} onChange={e => setEditForm({...editForm, amount: e.target.value})} className="w-full bg-transparent text-cocoa outline-none font-black text-xl" placeholder="0" />
                                   </div>
                                   <div className="bg-white p-3 rounded-xl border-2 border-beige-dark shadow-sm overflow-hidden">
                                       <label className="text-[10px] text-gray-400 block mb-1 font-bold">幣別</label>
                                       <select value={editForm.currency} onChange={e => setEditForm({...editForm, currency: e.target.value})} className="w-full bg-transparent text-cocoa outline-none font-bold text-xs">
                                           <option value="TWD">TWD</option>
                                           {currencies.map(c => (<option key={c.code} value={c.code}>{c.code}</option>))}
                                       </select>
                                   </div>
                               </div>
                               <div className="bg-white p-3.5 rounded-2xl border-2 border-beige-dark shadow-sm">
                                   <label className="text-[10px] text-gray-400 block mb-2 font-bold">繳款人 (修正)</label>
                                   <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                                       {members.map(m => (
                                           <button key={m.id} type="button" onClick={() => setEditForm({...editForm, payer: m.name})} className={`flex items-center gap-1.5 pl-2 pr-3 py-1.5 rounded-xl text-xs border-2 whitespace-nowrap font-bold transition-all ${editForm.payer === m.name ? 'bg-teal-500 text-white border-teal-600 shadow-sm' : 'bg-beige/40 text-gray-500 border-beige-dark'}`}><span aria-hidden="true" className="inline-flex flex-none rounded-full overflow-hidden bg-white"><Avatar id={m.avatar} seed={m.name} size={24} /></span><span>{m.name}</span></button>
                                       ))}
                                   </div>
                               </div>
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
                                       <input type="number" value={editForm.amount} onChange={e => setEditForm({...editForm, amount: e.target.value})} className="w-full bg-transparent text-cocoa outline-none font-black text-xl" placeholder="0" />
                                   </div>
                                   <div className="bg-white p-3 rounded-xl border-2 border-beige-dark shadow-sm overflow-hidden">
                                       <label className="text-[10px] text-gray-400 block mb-1 font-bold">幣別</label>
                                       <select value={editForm.currency} onChange={e => setEditForm({...editForm, currency: e.target.value})} className="w-full bg-transparent text-cocoa outline-none font-bold text-xs">
                                           <option value="TWD">TWD</option>
                                           {currencies.map(c => (<option key={c.code} value={c.code}>{c.code}</option>))}
                                       </select>
                                   </div>
                               </div>
                               <div className="bg-white p-3 rounded-xl border-2 border-beige-dark shadow-sm">
                                   <label className="text-[10px] text-gray-400 block mb-1 font-bold">項目名稱</label>
                                   <AutoWrapInput value={editForm.title} onChange={e => setEditForm({...editForm, title: e.target.value})} className="w-full bg-transparent text-cocoa outline-none font-bold" placeholder="項目名稱" />
                               </div>
                               <div className="bg-white p-3.5 rounded-2xl border-2 border-beige-dark shadow-sm">
                                   <label className="text-[10px] text-gray-400 block mb-2 font-bold">參與分攤成員</label>
                                   <div className="flex flex-wrap gap-2">
                                       {members.map(m => (
                                           <button key={m.id} type="button" onClick={() => {
                                               const current = editForm.involvedMembers || [];
                                               const updated = current.includes(m.name) ? current.filter((n: string) => n !== m.name) : [...current, m.name];
                                               setEditForm({...editForm, involvedMembers: updated});
                                           }} className={`flex items-center gap-1.5 pl-2 pr-3 py-1.5 rounded-lg text-xs font-bold border-2 whitespace-nowrap transition-all ${editForm.involvedMembers?.includes(m.name) ? 'bg-red-400 text-white border-red-500 shadow-sm' : 'bg-beige/40 text-gray-500 border-beige-dark'}`}><span aria-hidden="true" className="inline-flex flex-none rounded-full overflow-hidden bg-white"><Avatar id={m.avatar} seed={m.name} size={24} /></span><span>{m.name}</span></button>
                                       ))}
                                   </div>
                               </div>
                           </div>
                       )}
                   </div>
                   
                   <div className="flex gap-3 pt-3 border-t-2 border-beige-dark mt-auto flex-shrink-0">
                       <button 
                           type="button" 
                           onClick={() => {
                               setShowEditModal(false);
                               handleDeleteClick(editingExpense!.id);
                           }} 
                           className="px-4 py-3.5 rounded-2xl bg-red-50 text-red-500 border-2 border-red-200 hover:bg-red-100 transition-colors flex items-center justify-center flex-shrink-0"
                           title="刪除此項目"
                       >
                           <Trash2 size={20}/>
                       </button>
                       <button 
                           type="button" 
                           onClick={() => setShowEditModal(false)} 
                           className="flex-1 py-3.5 rounded-2xl bg-white text-gray-400 font-bold border-2 border-beige-dark hover:bg-gray-50 transition-colors"
                       >
                           取消
                       </button>
                       <button 
                           type="button" 
                           onClick={handleSaveEdit} 
                           className="flex-1 py-3.5 rounded-2xl bg-sage text-white font-bold shadow-hard-sage border-2 border-sage-dark active:translate-y-1 active:shadow-none transition-all"
                       >
                           保存修改
                       </button>
                   </div>
               </div>
           </div>,
           document.body
       )}

       {/* Fund Input Modal - Full-Screen Responsive */}
       {showFundInputModal && typeof document !== 'undefined' && createPortal(
           <div className="fixed inset-0 bg-cocoa/60 backdrop-blur-sm z-[150] flex flex-col items-center justify-end sm:justify-center sm:p-4 animate-fade-in" onClick={() => setShowFundInputModal(false)}>
               <div className="bg-[#FAF8F2] w-full h-full sm:h-auto sm:max-h-[92vh] sm:max-w-md sm:rounded-[2.5rem] rounded-none p-5 sm:p-6 shadow-2xl border-0 sm:border-4 sm:border-beige-dark flex flex-col justify-between overflow-hidden sm:my-auto" onClick={e => e.stopPropagation()}>
                   <div className="flex justify-between items-center pb-3 border-b-2 border-beige-dark flex-shrink-0">
                       <h3 className="font-black text-xl text-cocoa flex items-center gap-2">
                           {fundForm.type === 'deposit' ? <PiggyBank className="text-teal-600" /> : <HandCoins className="text-orange-500" />}
                           {fundForm.type === 'deposit' ? '公費入金' : '公費支出'}
                       </h3>
                       <button onClick={() => setShowFundInputModal(false)} className="p-2 bg-white rounded-full text-gray-400 hover:text-red-400 border border-beige-dark shadow-sm transition-colors">
                           <X size={18} />
                       </button>
                   </div>

                   <div className="overflow-y-auto custom-scroll flex-1 py-4 pr-1 space-y-4">
                        <div className="bg-white p-3.5 rounded-2xl border-2 border-beige-dark shadow-sm">
                            <label className="text-[10px] font-bold text-gray-400 ml-1 block mb-1">金額 {fundForm.type === 'deposit' ? '(每人)' : ''}</label>
                            <div className="grid grid-cols-4 gap-2">
                                <div className="col-span-3">
                                    <input type="number" autoFocus value={fundForm.amount} onChange={e => setFundForm({...fundForm, amount: e.target.value})} className="w-full bg-teal-50/50 p-3 rounded-xl border-2 border-teal-100 outline-none font-black text-xl text-teal-800 placeholder-teal-200" placeholder="0"/>
                                </div>
                                <div className="col-span-1">
                                    <select value={fundForm.currency} onChange={e => setFundForm({...fundForm, currency: e.target.value})} className="w-full h-full bg-teal-50/50 p-2 rounded-xl border-2 border-teal-100 outline-none font-bold text-teal-800 text-xs">
                                         <option value="TWD">TWD</option>{currencies.map(c => (<option key={c.code} value={c.code}>{c.code}</option>))}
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
                                        <button key={m.id} type="button" onClick={() => toggleFundPayer(m.name)} className={`flex items-center gap-1.5 pl-2 pr-3.5 py-1.5 rounded-xl text-xs border-2 whitespace-nowrap font-bold transition-all ${fundForm.payers.includes(m.name) ? 'bg-teal-500 text-white border-teal-600 shadow-md' : 'bg-beige/40 text-gray-500 border-beige-dark'}`}><span aria-hidden="true" className="inline-flex flex-none rounded-full overflow-hidden bg-white"><Avatar id={m.avatar} seed={m.name} size={24} /></span><span>{m.name}</span></button>
                                    ))}
                                </div>
                            </div>
                        )}

                        {fundForm.type === 'expense' && (
                            <div className="bg-white p-3.5 rounded-2xl border-2 border-beige-dark shadow-sm">
                                <label className="text-[10px] font-bold text-gray-400 ml-1 mb-2 block">參與分攤 (誰使用了公費?)</label>
                                <div className="flex flex-wrap gap-2">
                                    {members.map(m => (
                                        <button key={m.id} type="button" onClick={() => toggleFundInvolved(m.name)} className={`flex items-center gap-1.5 pl-2 pr-3.5 py-1.5 rounded-xl text-xs border-2 whitespace-nowrap font-bold transition-all ${fundForm.involvedMembers.includes(m.name) ? 'bg-red-400 text-white border-red-500 shadow-md' : 'bg-beige/40 text-gray-500 border-beige-dark'}`}><span aria-hidden="true" className="inline-flex flex-none rounded-full overflow-hidden bg-white"><Avatar id={m.avatar} seed={m.name} size={24} /></span><span>{m.name}</span></button>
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

                   <div className="flex gap-3 pt-3 border-t-2 border-beige-dark mt-auto flex-shrink-0">
                       <button onClick={() => setShowFundInputModal(false)} className="flex-1 py-3.5 rounded-2xl bg-white text-gray-400 font-bold border-2 border-beige-dark hover:bg-gray-50 transition-colors">取消</button>
                       <button onClick={handleAddFund} className={`flex-1 py-3.5 rounded-2xl text-white font-bold shadow-md border-2 active:translate-y-1 transition-all ${fundForm.type === 'deposit' ? 'bg-teal-500 border-teal-600 shadow-hard-teal' : 'bg-red-400 border-red-500'}`}>確認</button>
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
                           您確定 <span className="text-sage-dark font-black">[{settleConfirm.memberName}]</span><br/>已經將 <span className="text-cocoa font-black">NT$ {settleConfirm.amount.toLocaleString()}</span><br/>繳清給代墊人嗎？
                       </p>
                   </div>
                   <div className="flex gap-3 pt-3 border-t-2 border-beige-dark mt-auto flex-shrink-0">
                       <button onClick={() => setSettleConfirm(null)} className="flex-1 py-3.5 rounded-2xl bg-white text-gray-400 font-bold border-2 border-beige-dark hover:bg-gray-50 transition-colors">取消</button>
                       <button onClick={() => performToggle(settleConfirm.exp, settleConfirm.memberName)} className="flex-1 py-3.5 rounded-2xl bg-sage text-white font-bold shadow-hard-sage border-2 border-sage-dark active:translate-y-1 active:shadow-none transition-all">確定繳清</button>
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
