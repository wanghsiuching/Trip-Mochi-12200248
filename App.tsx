
import React, { useState, useEffect, useRef, useMemo, useCallback, Suspense } from 'react';
import { 
  MapPin, ArrowRight, Plane, Plus, X, Copy, BookOpen, ChevronLeft, Trash2,
  ChevronUp, ChevronDown, Navigation, StickyNote, Settings, AlertCircle, 
  CalendarCheck, Coins, Edit3, Users, Luggage, Briefcase, Bed, Car, Coffee, Utensils, ShoppingBag, Fuel, Ticket, Clock,
  Train, Camera, Compass, Share2, Loader2, Bookmark, Layers, Lightbulb, Eye, ShieldCheck, KeyRound, Lock, RefreshCw, Map as MapIcon, CloudRain, Tag
} from 'lucide-react';

import { 
  Tab, ViewState, ScheduleItem, SavedTrip, Currency, Member, THEME, TripDay, TripTipItem,
  BookingFlight, BookingAccommodation, BookingCarRental, BookingTicket, Expense, Journal, TodoItem,
  PocketItem, TravelDocument, TripMeta
} from './types';
import { BottomNav } from './components/CommonUI';
import {
  AddScheduleModal, CreateTripModal, DeleteConfirmModal, SearchErrorModal, DeleteItemConfirmModal, TripSettingsModal, PotentialExpensesModal, EditDayDetailsModal, DeleteDayConfirmModal, BackupConfirmModal, ScheduleDetailModal, SwapDaysConfirmModal,
  ShareTripModal, MoveItemConfirmModal, CopyItemConfirmModal, DayTipModal, TripTipsCenterModal, DeleteTipConfirmModal, TripGuideModal, MochiGuideIcon
} from './components/modals';
import { Lightbox } from './components/Lightbox';
import { TripCoverPhotoBanner } from './components/TripCoverPhotoBanner';
import { PocketPlacesModal } from './components/PocketPlacesModal';
import { TransitLegChainView } from './components/TransitComponents';
import { TransportCard } from './components/transport/TransportCard';
import { scheduleItemToTransport } from './components/transport/adapters';
import { BookingsView } from './components/BookingsView';
import { ExpensesView } from './components/ExpensesView';
import { JournalView } from './components/JournalView';
import { PlanningView } from './components/PlanningView';
import { MembersView } from './components/MembersView';
import { createTrip, fetchTripSummaryByCode, subscribeToTrip, addTripItem, updateTripField, duplicateTrip, sortScheduleItems, fetchUserTrips, type TripOwnerContext } from './services/tripService';
import {
  getCachedTrip,
  getCachedTripAsync,
  setCachedTrip,
  clearCachedTrip,
  clearAllTripCaches,
  purgeLegacyTripCaches,
  getCachedSavedTrips,
  setCachedSavedTrips,
} from './utils/tripCache';
import { getExchangeRate, isTwdCurrency, formatMissingRateWarning } from './utils/currency';
import { uploadOrCompressImage } from './utils/imageService';
import { buildImageSources, countReferencesToSource, getEffectiveImages } from './utils/sharedImages';
import {
  resolveStayDetails,
  formatTicketAmount,
  formatRateDisplay,
  formatFeePercentDisplay,
  computePerPersonCardBreakdown,
} from './src/utils/splitCost';
import { formatLocalDate, parseLocalDate } from './utils/dateUtils';
import { resolveParticipantIds } from './src/utils/participants';
import { buildCopiedScheduleItem } from './src/utils/copyScheduleItem';
import { canAddTripDay, canUserCreateTrip, extractTripMeta, formatTripErrorMessage, getRemainingDaysInfo, getTripReadOnlyReason, isEightCharInviteCode, isTripReadOnly, TRIP_READONLY_NOTICE } from './src/utils/tripLimits';
import { getBackupLabel, isBackupItem } from './src/utils/backupItems';
import {
  canOpenTrip,
  deduplicateSavedTrips,
  isNetworkOrOfflineError,
  isPermissionOrNotFoundError,
  NOT_TRIP_MEMBER_MESSAGE,
  OFFLINE_CACHE_READONLY_MESSAGE,
  TRIP_PERMISSION_REVOKED_MESSAGE,
} from './src/utils/tripAccess';
import { 
  useTripData, 
  useBookingsData, 
  useExpensesData, 
  useJournalsData, 
  usePlanningData, 
  usePocketItemsData, 
  useMembersData, 
  type MemberRenameSyncContext,
  useModalState,
  usePWAUpdate
} from './hooks';
import { PWAUpdateBanner } from './components/PWAUpdateBanner';
import { PWAInstallButton } from './components/PWAInstallButton';
import { useAuth } from './src/contexts/AuthContext';
import { clearAllCachedUserProfiles, getInitials } from './src/services/userService';
import {
  AccountSettingsModal,
  AuthErrorScreen,
  AuthLoadingScreen,
  DisabledOrClosedScreen,
  LoginRegisterScreen,
  PendingApprovalScreen,
} from './src/components/auth/AuthScreens';
import { TripAccessModal } from './src/components/trip/TripAccessModal';
import { joinTripWithInviteCode } from './src/services/inviteService';
import { isSuperAdminUid } from './src/constants/admin';
import { MochiAvatar } from './components/MochiAvatar';
import { DayIconDisplay } from './components/DayIconDisplay';
import { getPlainTextDayIcon } from './src/utils/dayIcon';
import { JournalSticker, TornPaperEdge, TripMochiWordmark, WashiTape } from './components/JournalDecorations';
import { MonkeyRunLane } from './components/MonkeyRunLane';
import { getInitialShowPunchPreference, saveShowPunchPreference } from './src/utils/monkeyRun';

import { LazyErrorBoundary, lazyWithRetry } from './src/components/common/LazyChunkBoundary';

const LazyAdminConsoleModal = lazyWithRetry(() => import('./src/components/admin/AdminConsoleModal'));
const LazyMapView = lazyWithRetry(() => import('./components/MapView'));

type PWAUpdateController = ReturnType<typeof usePWAUpdate>;

function AuthenticatedApp({ pwaUpdate }: { pwaUpdate: PWAUpdateController }) {
  const { firebaseUser, userProfile, signOutUser, incrementLocalTripsCreated, recheckUserStatus, isRechecking } = useAuth();
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [isGuideModalOpen, setIsGuideModalOpen] = useState(false);
  const [isAdminConsoleOpen, setIsAdminConsoleOpen] = useState(false);
  const [isAccessModalOpen, setIsAccessModalOpen] = useState(false);
  const [isRefreshingLanding, setIsRefreshingLanding] = useState(false);
  const currentUserUid = userProfile?.uid || firebaseUser?.uid || '';
  const isSuperAdmin = isSuperAdminUid(currentUserUid);
  const [showPunch, setShowPunch] = useState<boolean>(() => getInitialShowPunchPreference());
  const handleToggleShowPunch = useCallback((enabled: boolean) => {
    setShowPunch(enabled);
    saveShowPunchPreference(enabled);
  }, []);
  const [limitNotice, setLimitNotice] = useState<{ message: string; tone: 'error' | 'success' } | null>(null);
  const [currentTripMeta, setCurrentTripMeta] = useState<TripMeta | null>(null);
  const [view, setView] = useState<ViewState>('landing');
  const [activeTab, setActiveTab] = useState<Tab>('schedule');
  const [selectedDate, setSelectedDate] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  
  const [loading, setLoading] = useState(true);
  const [isTripLoading, setIsTripLoading] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState(false);
  const [isShareTripModalOpen, setIsShareTripModalOpen] = useState(false);
  const [isBackingUp, setIsBackingUp] = useState(false);
  const [backupProgress, setBackupProgress] = useState<{ completed: number; total: number } | null>(null);
  const [backupCreatedCode, setBackupCreatedCode] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [pendingMoveItem, setPendingMoveItem] = useState<{
    index: number;
    direction: 'up' | 'down';
    currentItem: ScheduleItem;
    targetItem: ScheduleItem;
  } | null>(null);
  const [pendingCopyItem, setPendingCopyItem] = useState<ScheduleItem | null>(null);
  const [copyItemFeedback, setCopyItemFeedback] = useState<string | null>(null);
  const [lightboxState, setLightboxState] = useState<{ images: string[]; index: number } | null>(null);
  
  const [currentTripId, setCurrentTripId] = useState<string>('');
  const [currentTripName, setCurrentTripName] = useState('');
  const [savedTrips, setSavedTrips] = useState<SavedTrip[]>([]);
  const [isOfflineReadOnly, setIsOfflineReadOnly] = useState(false);

  const showLimitNotice = useCallback((msg: string, tone: 'error' | 'success' = 'error') => {
    setLimitNotice({ message: msg, tone });
    setTimeout(() => {
      setLimitNotice((prev) => (prev?.message === msg ? null : prev));
    }, 3600);
  }, []);

  const ownerContext: TripOwnerContext | null = useMemo(() => {
    const uid = userProfile?.uid || firebaseUser?.uid;
    if (!uid) return null;
    return {
      uid,
      email: userProfile?.email || firebaseUser?.email || '',
      displayName:
        userProfile?.displayName ||
        firebaseUser?.displayName ||
        (firebaseUser?.email ? firebaseUser.email.split('@')[0] : '旅伴'),
    };
  }, [firebaseUser, userProfile]);

  // Domain Hooks
  const {
    pocketItems,
    setPocketItems,
    handleAddPocketItem,
    handleUpdatePocketItem,
    handleDeletePocketItem,
    handleAddToScheduleFromPocket: handleAddPocketToSchedule
  } = usePocketItemsData(currentTripId, currentTripMeta?.limits, showLimitNotice);

  const {
    tripDays,
    setTripDays,
    scheduleItems,
    setScheduleItems,
    handleSaveItem: handleSaveTripItem,
    confirmDeleteItem: confirmDeleteTripItem,
    handleMoveItem: handleMoveTripItem,
    handleAddDay,
    confirmDeleteDay: confirmDeleteTripDay,
    handleUpdateDayDetails: handleUpdateTripDayDetails,
    handleSwapLogic: handleSwapTripDaysLogic,
    handleUpdateItemLocation,
    handleUpdateItemRoute,
    handleUpdateDayMapStart
  } = useTripData(currentTripId, currentTripMeta?.limits, showLimitNotice, pocketItems, setPocketItems);

  const memberRenameSyncRef = useRef<MemberRenameSyncContext | null>(null);

  const {
    members,
    setMembers,
    handleAddMember,
    handleUpdateMember,
    handleDeleteMember,
    getMemberNames
  } = useMembersData(currentTripId, showLimitNotice, currentTripMeta?.limits, memberRenameSyncRef);

  const {
    bookingFlights,
    setBookingFlights,
    bookingAccommodations,
    setBookingAccommodations,
    bookingCarRentals,
    setBookingCarRentals,
    bookingTickets,
    setBookingTickets,
    handleAddFlight,
    handleUpdateFlight,
    handleDeleteFlight,
    handleAddAccommodation,
    handleUpdateAccommodation,
    handleDeleteAccommodation,
    handleAddCar,
    handleUpdateCar,
    handleDeleteCar,
    handleAddTicket,
    handleUpdateTicket,
    handleDeleteTicket
  } = useBookingsData(currentTripId, currentTripMeta?.limits, showLimitNotice);

  const [sourcesLoaded, setSourcesLoaded] = useState(false);

  const imageSources = useMemo(
    () => buildImageSources(scheduleItems, bookingFlights, bookingAccommodations, bookingCarRentals),
    [scheduleItems, bookingFlights, bookingAccommodations, bookingCarRentals]
  );

  const {
    expenses,
    setExpenses,
    currencies,
    setCurrencies,
    handleAddExpense,
    handleUpdateExpense,
    handleDeleteExpense,
    addCurrency,
    removeCurrency
  } = useExpensesData(currentTripId, showLimitNotice, currentTripMeta?.limits);

  const {
    journals,
    setJournals,
    handleAddJournal,
    handleUpdateJournal,
    handleDeleteJournal
  } = useJournalsData(currentTripId, showLimitNotice, currentTripMeta?.limits);

  const {
    planningLists,
    setPlanningLists,
    handleAddPlanning,
    handleTogglePlanning,
    handleUpdatePlanning,
    handleDeletePlanning,
    handleAddDocument,
    handleUpdateDocument,
    handleDeleteDocument
  } = usePlanningData(currentTripId, members, showLimitNotice, currentTripMeta?.limits);

  memberRenameSyncRef.current = {
    scheduleItems,
    setScheduleItems,
    expenses,
    setExpenses,
    bookingFlights,
    setBookingFlights,
    bookingAccommodations,
    setBookingAccommodations,
    bookingCarRentals,
    setBookingCarRentals,
    bookingTickets,
    setBookingTickets,
    planningLists,
    setPlanningLists,
    journals,
    setJournals,
  };

  const {
    isAddModalOpen,
    setIsAddModalOpen,
    editingItem,
    setEditingItem,
    viewingItem,
    setViewingItem,
    isCreateModalOpen,
    setIsCreateModalOpen,
    deleteModalTarget,
    setDeleteModalTarget,
    itemToDelete,
    setItemToDelete,
    isSettingsModalOpen,
    setIsSettingsModalOpen,
    isPotentialModalOpen,
    setIsPotentialModalOpen,
    isPocketModalOpen,
    setIsPocketModalOpen,
    pocketInitialTab,
    setPocketInitialTab,
    isEditDayModalOpen,
    setIsEditDayModalOpen,
    isDeleteDayModalOpen,
    setIsDeleteDayModalOpen,
    isBackupConfirmOpen,
    setIsBackupConfirmOpen,
    isSearching,
    setIsSearching,
    searchError,
    setSearchError,
    highlightExpenseId,
    setHighlightExpenseId,
    highlightScheduleItemId,
    setHighlightScheduleItemId,
    swappingFromIndex,
    setSwappingFromIndex,
    pendingSwapDays,
    setPendingSwapDays,
    handleEditClick,
    handleDeleteItemClick
  } = useModalState();

  const readOnlyReason = useMemo(
    () => getTripReadOnlyReason(currentTripMeta?.limits),
    [currentTripMeta?.limits]
  );
  const isReadOnly = useMemo(
    () => isOfflineReadOnly || isTripReadOnly(currentTripMeta),
    [isOfflineReadOnly, currentTripMeta]
  );
  const remainingDaysInfo = useMemo(
    () => getRemainingDaysInfo(currentTripMeta?.limits),
    [currentTripMeta?.limits]
  );
  const dayLimitCheck = useMemo(
    () => canAddTripDay(tripDays.length, currentTripMeta?.limits),
    [tripDays.length, currentTripMeta?.limits]
  );
  const canManageTripAccess = Boolean(
    isSuperAdmin || (currentTripMeta?.ownerUid && currentTripMeta.ownerUid === currentUserUid)
  );
  const accessMemberCount = currentTripMeta?.memberCount ?? currentTripMeta?.memberUids?.length ?? 1;
  const accessMaxMembers = currentTripMeta?.limits?.maxMembers ?? 10;
  const maxDaysLimit = currentTripMeta?.limits?.maxDays ?? 14;

  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTriggeredAtRef = useRef<number>(0);
  const touchStartPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const dates = useMemo(() => tripDays.map((day, i) => {
    let month = 1;
    let dateNum = 1;
    let weekday = '週一';
    if (day.date) {
      const chineseWeekdays = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];
      const parsedLocal = parseLocalDate(day.date);
      if (!Number.isNaN(parsedLocal.getTime())) {
        month = parsedLocal.getMonth() + 1;
        dateNum = parsedLocal.getDate();
        weekday = chineseWeekdays[parsedLocal.getDay()] || '週一';
      } else {
        const d = new Date(day.date);
        if (!Number.isNaN(d.getTime())) {
          month = d.getMonth() + 1;
          dateNum = d.getDate();
          weekday = chineseWeekdays[d.getDay()] || '週一';
        }
      }
    }
    const monthDay = `${month}/${dateNum}`;
    return { ...day, dayNum: i + 1, month, day: dateNum, monthDay, weekday };
  }), [tripDays]);

  const currentDayObj = tripDays.find(d => d.date === selectedDate);
  const currentLocation = currentDayObj?.location || '旅行地點';
  const currentFruit = currentDayObj?.fruit || '🍎';

  // 旅遊 TIP 系統狀態
  const [isDayTipModalOpen, setIsDayTipModalOpen] = useState(false);
  const [isTipsCenterOpen, setIsTipsCenterOpen] = useState(false);
  const [tipsCenterInitialTab, setTipsCenterInitialTab] = useState<'daily' | 'general' | 'photos'>('daily');
  const [tripTips, setTripTips] = useState<TripTipItem[]>([]);
  const [dayTipToDeleteDate, setDayTipToDeleteDate] = useState<string | null>(null);
  const [coverPhoto, setCoverPhoto] = useState<string>('');
  const [coverPhotoOffsetY, setCoverPhotoOffsetY] = useState<number>(50);
  const [isUploadingCoverPhoto, setIsUploadingCoverPhoto] = useState<boolean>(false);
  const [isEditingCoverOffset, setIsEditingCoverOffset] = useState<boolean>(false);
  const coverPhotoInputRef = useRef<HTMLInputElement>(null);
  const pendingCoverOffsetRef = useRef<number | null>(null);

  const currentDayIndex = tripDays.findIndex(d => d.date === selectedDate);
  const currentDayNumber = currentDayIndex >= 0 ? currentDayIndex + 1 : 1;
  const hasCurrentDayTip = Boolean(
    currentDayObj && (
      (currentDayObj.tip && currentDayObj.tip.trim().length > 0) ||
      (currentDayObj.tipTitle && currentDayObj.tipTitle.trim().length > 0) ||
      (Array.isArray(currentDayObj.tipPhotos) && currentDayObj.tipPhotos.length > 0)
    )
  );

  const handleSaveDayTip = useCallback((date: string, tipTitle: string, tip: string, tipPhotos: string[]) => {
    if (isReadOnly) {
      showLimitNotice(TRIP_READONLY_NOTICE);
      return;
    }
    setTripDays(prev => {
      const updated = prev.map(d => {
        if (d.date === date) {
          return {
            ...d,
            tipTitle: tipTitle.trim(),
            tip: tip.trim(),
            tipPhotos: tipPhotos
          };
        }
        return d;
      });
      if (currentTripId) {
        updateTripField(currentTripId, 'tripDays', updated).catch(err => {
          console.error('Failed to update tripDays tip:', err);
          showLimitNotice(formatTripErrorMessage(err));
        });
      }
      return updated;
    });
  }, [currentTripId, setTripDays, isReadOnly, readOnlyReason?.title, showLimitNotice]);

  const handleUpdateTripTips = useCallback((newTips: TripTipItem[]) => {
    if (isReadOnly) {
      showLimitNotice(TRIP_READONLY_NOTICE);
      return;
    }
    setTripTips(newTips);
    if (currentTripId) {
      updateTripField(currentTripId, 'tripTips', newTips).catch(err => {
        console.error('Failed to update tripTips:', err);
        showLimitNotice(formatTripErrorMessage(err));
      });
    }
  }, [currentTripId, isReadOnly, readOnlyReason?.title, showLimitNotice]);

  const handleUploadCoverPhoto = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isReadOnly) {
      showLimitNotice(TRIP_READONLY_NOTICE);
      return;
    }
    const file = e.target.files?.[0];
    if (!file || !currentTripId) return;
    setIsUploadingCoverPhoto(true);
    try {
      const wasLargeFile = file.size > 1_500_000;
      const urlOrBase64 = await uploadOrCompressImage(file, currentTripId, {
        maxWidth: 1200,
        quality: 0.78,
        maxChars: 280000,
      });
      if (!urlOrBase64 || urlOrBase64.length > 350000) {
        showLimitNotice('這個項目照片已達上限，請改選較小的照片');
        return;
      }
      setCoverPhoto(urlOrBase64);
      pendingCoverOffsetRef.current = 50;
      setCoverPhotoOffsetY(50);
      const cached = getCachedTrip(currentTripId, currentUserUid);
      if (cached) {
        setCachedTrip(currentTripId, { ...cached, coverPhoto: urlOrBase64, coverPhotoOffsetY: 50 }, currentUserUid);
      }
      await Promise.all([
        updateTripField(currentTripId, 'coverPhoto', urlOrBase64),
        updateTripField(currentTripId, 'coverPhotoOffsetY', 50),
      ]);
      if (wasLargeFile) {
        showLimitNotice('封面照片太大，已自動縮小', 'success');
      }
    } catch (err) {
      console.error('Failed to upload cover photo:', err);
      showLimitNotice(formatTripErrorMessage(err, '封面照片上傳失敗'));
    } finally {
      setIsUploadingCoverPhoto(false);
      if (coverPhotoInputRef.current) coverPhotoInputRef.current.value = '';
    }
  }, [currentTripId, currentUserUid, isReadOnly, readOnlyReason?.title, showLimitNotice]);

  const handleChangeCoverPhotoOffsetY = useCallback((val: number) => {
    if (isReadOnly) return;
    pendingCoverOffsetRef.current = val;
    setCoverPhotoOffsetY(val);
    if (!currentTripId) return;
    const cached = getCachedTrip(currentTripId, currentUserUid);
    if (cached) {
      setCachedTrip(currentTripId, { ...cached, coverPhotoOffsetY: val }, currentUserUid);
    }
    updateTripField(currentTripId, 'coverPhotoOffsetY', val).catch(err => {
      console.error('Failed to update coverPhotoOffsetY:', err);
      showLimitNotice(formatTripErrorMessage(err));
    });
  }, [currentTripId, currentUserUid, isReadOnly, showLimitNotice]);

  const handleRemoveCoverPhoto = useCallback(() => {
    if (isReadOnly) return;
    pendingCoverOffsetRef.current = null;
    setCoverPhoto('');
    setIsEditingCoverOffset(false);
    if (!currentTripId) return;
    const cached = getCachedTrip(currentTripId, currentUserUid);
    if (cached) {
      setCachedTrip(currentTripId, { ...cached, coverPhoto: '' }, currentUserUid);
    }
    updateTripField(currentTripId, 'coverPhoto', '').catch(err => {
      console.error('Failed to remove cover photo:', err);
      showLimitNotice(formatTripErrorMessage(err));
    });
  }, [currentTripId, currentUserUid, isReadOnly, showLimitNotice]);

  const handleToggleEditCoverOffset = useCallback((next?: boolean) => {
    setIsEditingCoverOffset((prev) => (typeof next === 'boolean' ? next : !prev));
  }, []);

  const handleOpenCoverLightbox = useCallback(() => {
    if (coverPhoto) {
      setLightboxState({ images: [coverPhoto], index: 0 });
    }
  }, [coverPhoto, setLightboxState]);

  const getACFruit = (str: string) => {
      const fruits = ['🍎', '🍊', '🍐', '🍑', '🍒', '🥥'];
      if (!str) return '✈️';
      let hash = 0;
      for (let i = 0; i < str.length; i++) {
          hash = str.charCodeAt(i) + ((hash << 5) - hash);
      }
      return fruits[Math.abs(hash) % fruits.length];
  };

  const SCHEDULE_ICONS = [
      '🍎', '🍐', '🍊', '🍋', '🍌', '🍉', '🍇', '🍓', '🫐', '🍈',
      '🍒', '🍑', '🥭', '🍍', '🥥', '🥝', '🍅', '🥑', '🍆', '🥕',
      '🌽', '🌶️', '🫑', '🥒', '🥬', '🥦', '🍄', '遷', '🌰', '🍠'
  ];

  const getScheduleIcon = (id: string) => {
      let hash = 0;
      for (let i = 0; i < id.length; i++) {
          hash = id.charCodeAt(i) + ((hash << 5) - hash);
      }
      return SCHEDULE_ICONS[Math.abs(hash) % SCHEDULE_ICONS.length];
  };

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const urlInviteCode = params.get('inviteCode');
      const urlTripCode = params.get('tripCode');
      if (urlInviteCode) handleJoinTrip(urlInviteCode);
      else if (urlTripCode) handleJoinTrip(urlTripCode);
      else setLoading(false);
    } catch (e) {
      setLoading(false);
    }
  }, []);

  const savedTripsRef = useRef<SavedTrip[]>(savedTrips);
  useEffect(() => {
    savedTripsRef.current = savedTrips;
  }, [savedTrips]);

  // Server-authoritative savedTrips sync + complete cache/state cleanup on uid switch
  const lastActiveUidRef = useRef<string>(currentUserUid);
  const lastFetchedTripsUidRef = useRef<string>('');
  useEffect(() => {
    const prevUid = lastActiveUidRef.current;
    if (prevUid !== currentUserUid) {
      if (prevUid) {
        void clearAllTripCaches(savedTripsRef.current.map((t) => t.id));
        clearAllCachedUserProfiles();
        clearTripStates();
        setSavedTrips([]);
        setCurrentTripId('');
        setCurrentTripName('');
        setIsOfflineReadOnly(false);
        setView('landing');
        lastFetchedTripsUidRef.current = '';
        try {
          window.history.replaceState({ path: window.location.pathname }, '', window.location.pathname);
        } catch {}
      }
      lastActiveUidRef.current = currentUserUid;
    }

    if (!currentUserUid) return;

    purgeLegacyTripCaches(currentUserUid);

    if (lastFetchedTripsUidRef.current === currentUserUid) return;

    // Load user-scoped temporary index while fetching authoritative list from server
    const tempSavedTrips = getCachedSavedTrips(currentUserUid);
    if (tempSavedTrips.length > 0) {
      setSavedTrips(tempSavedTrips);
    }

    let active = true;
    fetchUserTrips(currentUserUid).then((result) => {
      if (!active) return;
      if (result.fromServer) {
        lastFetchedTripsUidRef.current = currentUserUid;
        const uniqueServerTrips = deduplicateSavedTrips(result.trips);
        setSavedTrips(uniqueServerTrips);
        setCachedSavedTrips(currentUserUid, uniqueServerTrips);
      }
    });
    return () => {
      active = false;
    };
  }, [currentUserUid]);

  const handleRefreshLanding = useCallback(async () => {
    if (isRefreshingLanding || isRechecking) return;
    setIsRefreshingLanding(true);
    try {
      await Promise.all([
        recheckUserStatus(),
        currentUserUid
          ? fetchUserTrips(currentUserUid).then((result) => {
              if (result.fromServer) {
                lastFetchedTripsUidRef.current = currentUserUid;
                const uniqueServerTrips = deduplicateSavedTrips(result.trips);
                setSavedTrips(uniqueServerTrips);
                setCachedSavedTrips(currentUserUid, uniqueServerTrips);
              }
            })
          : Promise.resolve(),
      ]);
      showLimitNotice('已重新讀取最新資料', 'success');
    } catch {
      showLimitNotice('重新讀取失敗，請稍後再試');
    } finally {
      setIsRefreshingLanding(false);
    }
  }, [currentUserUid, isRechecking, isRefreshingLanding, recheckUserStatus, showLimitNotice]);

  const applyTripData = useCallback((data: any) => {
    if (!data) return;
    if (data.name) setCurrentTripName(data.name);
    if (Array.isArray(data.tripDays)) {
      setTripDays(data.tripDays);
      setSelectedDate(prev => {
        if (!prev && data.tripDays.length > 0) return data.tripDays[0].date;
        if (data.tripDays.length > 0 && !data.tripDays.find((d: TripDay) => d.date === prev)) {
          return data.tripDays[0].date;
        }
        return prev || (data.tripDays[0]?.date || '');
      });
    }
    if (Array.isArray(data.scheduleItems)) setScheduleItems(data.scheduleItems);
    if (Array.isArray(data.flights)) setBookingFlights(data.flights);
    if (Array.isArray(data.accommodations)) setBookingAccommodations(data.accommodations);
    const cars = data.carRentals || (data.carRental && data.carRental.company ? [data.carRental] : []);
    if (cars) setBookingCarRentals(cars);
    if (Array.isArray(data.tickets)) setBookingTickets(data.tickets);
    if (Array.isArray(data.expenses)) setExpenses(data.expenses);
    if (Array.isArray(data.journals)) setJournals(data.journals);
    if (data.planning) {
      setPlanningLists({
        todo: data.planning?.todo || [],
        packing: data.planning?.packing || [],
        wish: data.planning?.wish || [],
        shopping: data.planning?.shopping || [],
        documents: data.planning?.documents || [],
      });
    }
    if (Array.isArray(data.currencies)) setCurrencies(data.currencies);
    if (Array.isArray(data.members)) setMembers(data.members);
    if (Array.isArray(data.pocketItems)) setPocketItems(data.pocketItems);
    if (Array.isArray(data.tripTips)) setTripTips(data.tripTips);
    if (typeof data.coverPhoto === 'string') setCoverPhoto(data.coverPhoto);
    if (typeof data.coverPhotoOffsetY === 'number') {
      if (pendingCoverOffsetRef.current === null || data.coverPhotoOffsetY === pendingCoverOffsetRef.current) {
        pendingCoverOffsetRef.current = null;
        setCoverPhotoOffsetY(data.coverPhotoOffsetY);
      }
    }
    setCurrentTripMeta(extractTripMeta(data));
  }, [
    setTripDays,
    setSelectedDate,
    setScheduleItems,
    setBookingFlights,
    setBookingAccommodations,
    setBookingCarRentals,
    setBookingTickets,
    setExpenses,
    setJournals,
    setPlanningLists,
    setCurrencies,
    setMembers,
    setPocketItems,
    setCurrentTripName
  ]);

  const clearTripStates = useCallback(() => {
    setTripDays([]);
    setSelectedDate('');
    setScheduleItems([]);
    setBookingFlights([]);
    setBookingAccommodations([]);
    setBookingCarRentals([]);
    setBookingTickets([]);
    setExpenses([]);
    setJournals([]);
    setPlanningLists({ todo: [], packing: [], wish: [], shopping: [], documents: [] });
    setCurrencies([]);
    setMembers([]);
    setPocketItems([]);
    setTripTips([]);
    setCoverPhoto('');
    setCoverPhotoOffsetY(50);
    setIsEditingCoverOffset(false);
    pendingCoverOffsetRef.current = null;
    setCurrentTripMeta(null);
    setSourcesLoaded(false);
  }, [
    setTripDays,
    setSelectedDate,
    setScheduleItems,
    setBookingFlights,
    setBookingAccommodations,
    setBookingCarRentals,
    setBookingTickets,
    setExpenses,
    setJournals,
    setPlanningLists,
    setCurrencies,
    setMembers,
    setPocketItems
  ]);

  const exitRevokedTrip = useCallback((revokedTripId: string, message = TRIP_PERMISSION_REVOKED_MESSAGE) => {
    if (revokedTripId && currentUserUid) {
      clearCachedTrip(revokedTripId, currentUserUid);
    }
    setSavedTrips((prev) => prev.filter((t) => t.id !== revokedTripId));
    clearTripStates();
    setIsOfflineReadOnly(false);
    setIsSettingsModalOpen(false);
    setIsAccessModalOpen(false);
    setView('landing');
    setCurrentTripId('');
    setCurrentTripName('');
    setIsTripLoading(false);
    setLoading(false);
    try {
      window.history.pushState({ path: window.location.pathname }, '', window.location.pathname);
    } catch {}
    setSearchError(message);
    showLimitNotice(message);
  }, [currentUserUid, clearTripStates, setIsSettingsModalOpen, setSearchError, showLimitNotice]);

  useEffect(() => {
      if (!currentTripId || !currentUserUid) return;

      const unsubscribe = subscribeToTrip(
        currentTripId,
        (data) => {
          const access = canOpenTrip(data, currentUserUid, isSuperAdmin);
          if (!access.allowed) {
            exitRevokedTrip(currentTripId, TRIP_PERMISSION_REVOKED_MESSAGE);
            return;
          }
          setIsOfflineReadOnly(false);
          applyTripData(data);
          // Persist to user-scoped local cache for instant offline viewing
          setCachedTrip(currentTripId, data, currentUserUid);
          if (data && typeof data === 'object') {
            const ownerUid = typeof data.ownerUid === 'string' && data.ownerUid.trim() ? data.ownerUid.trim() : undefined;
            setSavedTrips(prev => {
              let changed = false;
              const next = prev.map(t => {
                if (t.id !== currentTripId) return t;
                if (t.ownerUid !== ownerUid) {
                  changed = true;
                  return { ...t, ownerUid };
                }
                return t;
              });
              return changed ? next : prev;
            });
          }
          setIsTripLoading(false);
          setLoading(false);
        },
        () => {
          exitRevokedTrip(currentTripId, TRIP_PERMISSION_REVOKED_MESSAGE);
        },
        (loaded) => {
          setSourcesLoaded(loaded);
        }
      );
      return () => unsubscribe();
  }, [currentTripId, currentUserUid, isSuperAdmin, applyTripData, exitRevokedTrip]);

  useEffect(() => {
      if (!currentUserUid) return;
      setCachedSavedTrips(currentUserUid, savedTrips);
  }, [savedTrips, currentUserUid]);

  const handleRenameTrip = useCallback(async (newName: string) => {
      if (isReadOnly) {
          showLimitNotice(TRIP_READONLY_NOTICE);
          return;
      }
      const trimmed = newName.trim();
      if (!trimmed || !currentTripId) return;
      setCurrentTripName(trimmed);
      setSavedTrips(prev => prev.map(t => t.id === currentTripId ? { ...t, name: trimmed } : t));
      const cached = getCachedTrip(currentTripId, currentUserUid);
      if (cached) {
          setCachedTrip(currentTripId, { ...cached, name: trimmed }, currentUserUid);
      }
      try {
          await updateTripField(currentTripId, 'name', trimmed);
      } catch (e) {
          showLimitNotice(formatTripErrorMessage(e, '更新行程名稱失敗'));
      }
  }, [currentTripId, currentUserUid, setCurrentTripName, isReadOnly, readOnlyReason?.title, showLimitNotice]);

  const commitOpenTrip = (
    id: string,
    name: string,
    options?: { offlineReadOnly?: boolean; preloadedCache?: any }
  ) => {
    if (!currentUserUid) return;
    const offlineMode = Boolean(options?.offlineReadOnly);
    setIsOfflineReadOnly(offlineMode);
    setCurrentTripId(id);
    setCurrentTripName(name);

    const syncCache = options?.preloadedCache ?? getCachedTrip(id, currentUserUid);
    if (syncCache) {
      applyTripData(syncCache);
      setIsTripLoading(false);
    } else {
      clearTripStates();
      setIsTripLoading(true);
    }

    if (!options?.preloadedCache) {
      getCachedTripAsync(id, currentUserUid).then((fullData) => {
        if (fullData) {
          applyTripData(fullData);
          setIsTripLoading(false);
        }
      }).catch(() => {});
    }

    try {
      const newUrl = `${window.location.pathname}?tripCode=${id}`;
      window.history.pushState({ path: newUrl }, '', newUrl);
    } catch (e) {}
    setView('app');
    window.scrollTo(0, 0);
  };

  const openTripWithVerification = async (
    id: string,
    fallbackName = '我的行程',
    options?: { throwOnError?: boolean }
  ): Promise<boolean> => {
    const cleanId = id.trim().toUpperCase();
    if (!cleanId) return false;
    if (!currentUserUid) {
      if (options?.throwOnError) throw new Error(NOT_TRIP_MEMBER_MESSAGE);
      setSearchError(NOT_TRIP_MEMBER_MESSAGE);
      return false;
    }

    try {
      const tripSummary = await fetchTripSummaryByCode(cleanId);
      const access = canOpenTrip(tripSummary, currentUserUid, isSuperAdmin);
      if (!access.allowed) {
        clearCachedTrip(cleanId, currentUserUid);
        setSavedTrips((prev) => prev.filter((t) => t.id !== cleanId));
        if (options?.throwOnError) {
          throw new Error(NOT_TRIP_MEMBER_MESSAGE);
        }
        setSearchError(NOT_TRIP_MEMBER_MESSAGE);
        return false;
      }

      const resolvedName =
        typeof tripSummary.name === 'string' && tripSummary.name.trim()
          ? tripSummary.name.trim()
          : fallbackName;
      const firstDate =
        Array.isArray(tripSummary.tripDays) && tripSummary.tripDays[0]?.date
          ? String(tripSummary.tripDays[0].date)
          : formatLocalDate(new Date());

      setSavedTrips((prev) =>
        deduplicateSavedTrips([
          {
            id: cleanId,
            name: resolvedName,
            date: firstDate,
            ownerUid: typeof tripSummary.ownerUid === 'string' ? tripSummary.ownerUid : undefined,
          },
          ...prev.filter((t) => t.id !== cleanId),
        ])
      );
      commitOpenTrip(cleanId, resolvedName, { offlineReadOnly: false });
      return true;
    } catch (err) {
      if (isPermissionOrNotFoundError(err)) {
        clearCachedTrip(cleanId, currentUserUid);
        setSavedTrips((prev) => prev.filter((t) => t.id !== cleanId));
        if (options?.throwOnError) {
          throw new Error(NOT_TRIP_MEMBER_MESSAGE);
        }
        setSearchError(NOT_TRIP_MEMBER_MESSAGE);
        return false;
      }

      if (isNetworkOrOfflineError(err)) {
        const cached =
          getCachedTrip(cleanId, currentUserUid) ||
          (await getCachedTripAsync(cleanId, currentUserUid));
        const hasCachedIdentity = Boolean(
          cached &&
            (typeof cached.ownerUid === 'string' || Array.isArray(cached.memberUids))
        );
        const cacheAllowed =
          Boolean(cached) &&
          (!hasCachedIdentity || canOpenTrip(cached, currentUserUid, isSuperAdmin).allowed);

        if (cached && cacheAllowed) {
          commitOpenTrip(cleanId, cached.name || fallbackName, {
            offlineReadOnly: true,
            preloadedCache: cached,
          });
          showLimitNotice(OFFLINE_CACHE_READONLY_MESSAGE, 'error');
          return true;
        }

        const offlineDeniedMsg =
          '目前離線無法驗證行程權限，且本機沒有您可存取的快取紀錄（若尚未加入請連線後輸入 8 碼邀請碼）。';
        if (options?.throwOnError) {
          throw new Error(offlineDeniedMsg);
        }
        setSearchError(offlineDeniedMsg);
        return false;
      }

      if (options?.throwOnError) throw err;
      setSearchError(formatTripErrorMessage(err, NOT_TRIP_MEMBER_MESSAGE));
      return false;
    }
  };

  const handleCreateTrip = async (customName: string) => {
    const quotaCheck = canUserCreateTrip(userProfile, isSuperAdmin);
    if (!quotaCheck.allowed) {
      setIsCreateModalOpen(false);
      setSearchError(quotaCheck.reason || '已達建立行程上限');
      return;
    }
    setIsCreateModalOpen(false); setLoading(true);
    try {
        const newId = await createTrip(customName, ownerContext || undefined);
        incrementLocalTripsCreated();
        const today = formatLocalDate(new Date());
        setSavedTrips(prev => [
          { id: newId, name: customName, date: today, ownerUid: ownerContext?.uid },
          ...prev.filter(t => t.id !== newId),
        ]);
        await openTripWithVerification(newId, customName, { throwOnError: true });
    } catch (e) {
        setLoading(false);
        setSearchError(formatTripErrorMessage(e, '建立行程失敗，請稍後再試'));
    }
  };

  const handleJoinTrip = async (inputDetail: string) => {
    if (!inputDetail) return;
    setIsSearching(true);
    const cleanId = inputDetail.trim().toUpperCase();
    try {
        let targetTripId = cleanId;
        let joinedViaInvite: { alreadyMember: boolean } | null = null;
        if (isEightCharInviteCode(cleanId)) {
          if (!ownerContext) {
            throw new Error('請先登入帳號後再使用邀請碼加入行程。');
          }
          const joined = await joinTripWithInviteCode(cleanId, ownerContext);
          targetTripId = joined.tripId;
          joinedViaInvite = { alreadyMember: joined.alreadyMember };
        }
        // Must verify membership on the server BEFORE reading/opening any cached trip data
        await openTripWithVerification(targetTripId, '我的行程', { throwOnError: true });
        if (joinedViaInvite) {
          showLimitNotice(
            joinedViaInvite.alreadyMember
              ? '你已經是這個行程的成員了'
              : '成功加入行程！',
            'success'
          );
        }
    } catch (e) {
      if (isPermissionOrNotFoundError(e)) {
        setSearchError(NOT_TRIP_MEMBER_MESSAGE);
      } else {
        setSearchError(formatTripErrorMessage(e, NOT_TRIP_MEMBER_MESSAGE));
      }
    } finally {
      setIsSearching(false);
      setLoading(false);
    }
  };

  const handleOpenSavedTrip = async (id: string, name: string) => {
    if (!id || isSearching) return;
    setIsSearching(true);
    try {
      await openTripWithVerification(id, name);
    } finally {
      setIsSearching(false);
    }
  };

  const handleDeleteTrip = () => {
    if (!deleteModalTarget) return;
    clearCachedTrip(deleteModalTarget, currentUserUid);
    setSavedTrips(prev => prev.filter(t => t.id !== deleteModalTarget));
    setDeleteModalTarget(null);
  };

  const handleBackToHome = () => {
      clearTripStates();
      setIsOfflineReadOnly(false);
      setView('landing');
      setCurrentTripId('');
      setCurrentTripName('');
      try { window.history.pushState({ path: window.location.pathname }, '', window.location.pathname); } catch (e) {}
  };

  const handleShare = () => {
    setIsShareTripModalOpen(true);
  };

  const handleOpenBackupModal = () => {
      setBackupProgress(null);
      setBackupCreatedCode(null);
      setBackupError(null);
      setIsBackupConfirmOpen(true);
  };

  const executeBackupTrip = async () => {
    if (!currentTripId || isBackingUp) return;
    const quotaCheck = canUserCreateTrip(userProfile, isSuperAdmin);
    if (!quotaCheck.allowed) {
      setBackupError(quotaCheck.reason || '已達可建立行程上限');
      return;
    }
    setIsBackingUp(true);
    setBackupProgress(null);
    setBackupError(null);
    try {
        const cached = getCachedTrip(currentTripId, currentUserUid);
        const snapshotData = !isTripLoading
          ? {
              ...(cached && typeof cached === 'object' ? cached : {}),
              id: currentTripId,
              name: currentTripName,
              tripDays,
              scheduleItems,
              pocketItems,
              journals,
              flights: bookingFlights,
              accommodations: bookingAccommodations,
              carRentals: bookingCarRentals,
              tickets: bookingTickets,
              expenses,
              planning: planningLists,
              currencies,
              members,
              tripTips,
              coverPhoto,
              coverPhotoOffsetY,
              scheduleOrder: cached?.scheduleOrder || scheduleItems.map((i) => String(i.id)),
            }
          : null;

        const newId = await duplicateTrip(currentTripId, {
          snapshotData,
          owner: ownerContext || undefined,
          onProgress: (completed, total) => {
            setBackupProgress({ completed, total });
          },
        });
        incrementLocalTripsCreated();
        const newName = `${currentTripName} (副本)`;
        const today = formatLocalDate(new Date());
        if (snapshotData && currentUserUid) {
          setCachedTrip(
            newId,
            {
              ...snapshotData,
              id: newId,
              name: newName,
              ownerUid: ownerContext?.uid,
              memberUids: ownerContext?.uid ? [ownerContext.uid] : [],
            },
            currentUserUid
          );
        }
        setSavedTrips(prev => [{ id: newId, name: newName, date: today, ownerUid: ownerContext?.uid }, ...prev]);
        setIsSettingsModalOpen(false);
        setBackupCreatedCode(newId);
    } catch(e) {
        console.error(e);
        setBackupError(formatTripErrorMessage(e, "建立副本失敗，請檢查網路連線後重試。"));
    } finally {
        setIsBackingUp(false);
    }
  };

  const handleAddToScheduleFromPocket = (item: PocketItem, targetDate: string, time: string) => {
    if (isReadOnly) return;
    handleAddPocketToSchedule(item, targetDate, time, selectedDate, members);
  };

  const handleSaveItem = (itemData: Omit<ScheduleItem, 'id'>) => {
    if (isReadOnly) return;
    handleSaveTripItem(itemData, editingItem, () => setEditingItem(null));
  };

  const handleCreateStationFromMap = useCallback(
    async (itemData: Omit<ScheduleItem, 'id'>) => {
      if (isReadOnly) {
        showLimitNotice(TRIP_READONLY_NOTICE);
        throw new Error(TRIP_READONLY_NOTICE);
      }
      await handleSaveTripItem(itemData, null);
      showLimitNotice(
        itemData.type === 'transport' ? '已新增交通項目！' : '已新增自定義站點！',
        'success'
      );
    },
    [isReadOnly, handleSaveTripItem, showLimitNotice]
  );

  const confirmDeleteItem = () => {
    if (isReadOnly) return;
    confirmDeleteTripItem(itemToDelete, () => setItemToDelete(null));
  };

  const currentDayScheduleItems = useMemo(() => {
    return sortScheduleItems(scheduleItems.filter(item => item.date === selectedDate));
  }, [scheduleItems, selectedDate]);

  const handleRequestMoveItem = (index: number, direction: 'up' | 'down') => {
    if (isReadOnly) return;
    const currentItem = currentDayScheduleItems[index];
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    const targetItem = currentDayScheduleItems[targetIndex];
    if (!currentItem || !targetItem) return;
    setPendingMoveItem({
      index,
      direction,
      currentItem,
      targetItem,
    });
  };

  const handleConfirmMoveItem = () => {
    if (isReadOnly || !pendingMoveItem) return;
    handleMoveTripItem(
      pendingMoveItem.index, 
      pendingMoveItem.direction, 
      selectedDate,
      pendingMoveItem.currentItem.id,
      pendingMoveItem.targetItem.id
    );
    if (window.navigator?.vibrate) {
      try {
        window.navigator.vibrate([30, 40]);
      } catch (e) {}
    }
    setPendingMoveItem(null);
  };

  const handleCancelMoveItem = () => {
    setPendingMoveItem(null);
  };

  const handleRequestCopyItem = (item: ScheduleItem) => {
    if (isReadOnly) return;
    setPendingCopyItem(item);
  };

  const handleConfirmCopyItem = async (
    targetDate: string,
    includeCost: boolean,
    sharePhotos: boolean = true
  ) => {
    if (isReadOnly || !pendingCopyItem) return;
    const itemToCopy = pendingCopyItem;
    const copiedItemData = buildCopiedScheduleItem(itemToCopy, targetDate, includeCost, sharePhotos);
    setPendingCopyItem(null);

    const targetDayInfo = dates.find((d) => d.date === targetDate);
    const targetLabel = targetDayInfo ? `Day ${targetDayInfo.dayNum} (${targetDayInfo.monthDay})` : targetDate;

    try {
      await handleSaveTripItem(copiedItemData, null);
      if (window.navigator?.vibrate) {
        try {
          window.navigator.vibrate([25, 35]);
        } catch (e) {}
      }
      setCopyItemFeedback(`已複製「${itemToCopy.title}」至 ${targetLabel}`);
      setTimeout(() => {
        setCopyItemFeedback((prev) => (prev?.includes(itemToCopy.title) ? null : prev));
      }, 2800);
    } catch (e) {
      console.error('複製行程失敗:', e);
      showLimitNotice(formatTripErrorMessage(e, '複製行程失敗'));
    }
  };

  const handleCancelCopyItem = () => {
    setPendingCopyItem(null);
  };

  const openMap = (location: string) => window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`, '_blank', 'noopener,noreferrer');

  const confirmDeleteDay = () => {
    if (isReadOnly) return;
    confirmDeleteTripDay(selectedDate, (newDate) => {
      setSelectedDate(newDate);
    });
    setIsDeleteDayModalOpen(false);
  };
  
  const handleUpdateDayDetails = (newDate: string, newLoc: string, newFruit: string) => {
    if (isReadOnly) {
      showLimitNotice(TRIP_READONLY_NOTICE);
      return;
    }
    const ok = handleUpdateTripDayDetails(selectedDate, newDate, newLoc, newFruit, (updatedDate) => {
      setSelectedDate(updatedDate || newDate);
      setIsEditDayModalOpen(false);
    });
    if (!ok) return;
  };

  // --- Enhanced Reordering Logic: Long Press -> Released -> Click Target to Swap ---
  const handleSwapLogic = (idx1: number, idx2: number) => {
    if (isReadOnly) return;
    handleSwapTripDaysLogic(idx1, idx2, (newDate) => {
      setSelectedDate(newDate);
    });
  };

  const handleDayTouchStart = (idx: number, e: React.TouchEvent | React.MouseEvent) => {
    if (isReadOnly) return;
    if ('touches' in e && e.touches.length > 0) {
      touchStartPosRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    } else if ('clientX' in e) {
      touchStartPosRef.current = { x: e.clientX, y: e.clientY };
    }

    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    
    longPressTimer.current = setTimeout(() => {
        longPressTriggeredAtRef.current = Date.now();
        setSwappingFromIndex(idx);
        if (window.navigator.vibrate) window.navigator.vibrate(80);
    }, 450); // 450ms long press threshold
  };

  const handleDayTouchEnd = () => {
    if (longPressTimer.current) {
        clearTimeout(longPressTimer.current);
        longPressTimer.current = null;
    }
  };

  const handleDayTouchMove = (e: React.TouchEvent) => {
    if (!longPressTimer.current) return;
    if (e.touches.length > 0) {
      const dx = Math.abs(e.touches[0].clientX - touchStartPosRef.current.x);
      const dy = Math.abs(e.touches[0].clientY - touchStartPosRef.current.y);
      // Cancel long press only if user genuinely scrolled more than 10px
      if (dx > 10 || dy > 10) {
        clearTimeout(longPressTimer.current);
        longPressTimer.current = null;
      }
    }
  };

  const handleDayItemClick = (idx: number, dateStr: string) => {
    // If this click is fired within 600ms of long press triggering (e.g. touch release synthetic click), ignore it!
    const elapsedSinceLongPress = Date.now() - longPressTriggeredAtRef.current;
    if (elapsedSinceLongPress < 600) {
        return;
    }

    if (isReadOnly) {
        if (swappingFromIndex !== null) setSwappingFromIndex(null);
        setSelectedDate(dateStr);
        return;
    }

    if (swappingFromIndex !== null) {
        if (swappingFromIndex === idx) {
            // Cancel mode only if the user deliberately clicks the selected day again AFTER long press
            setSwappingFromIndex(null);
        } else {
            // Open confirmation modal for safety
            setPendingSwapDays({ idx1: swappingFromIndex, idx2: idx });
        }
    } else {
        // Normal behavior: Select date
        setSelectedDate(dateStr);
    }
  };

  const handleConfirmSwapDays = () => {
    if (pendingSwapDays) {
      handleSwapLogic(pendingSwapDays.idx1, pendingSwapDays.idx2);
      setPendingSwapDays(null);
      setSwappingFromIndex(null);
    }
  };

  const handleCancelSwapDays = () => {
    setPendingSwapDays(null);
    setSwappingFromIndex(null);
  };

  // --- Jump to Schedule Logic ---
  const handleJumpToSchedule = (date: string, itemId: string) => {
      // Find matching item ID (handling potential composite ids)
      const matched = scheduleItems.find(i => i.id === itemId) 
        || scheduleItems.find(i => itemId.startsWith(i.id))
        || scheduleItems.find(i => i.id.includes(itemId));
      const targetId = matched ? matched.id : itemId;

      setActiveTab('schedule');
      setSelectedDate(date);
      setHighlightScheduleItemId(targetId);

      const attemptScroll = (retries = 8) => {
        const el = document.getElementById(`schedule-item-${targetId}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
        } else if (retries > 0) {
          setTimeout(() => attemptScroll(retries - 1), 60);
        }
      };

      setTimeout(() => {
        attemptScroll();
      }, 100);

      // Auto clear highlight state after animation
      setTimeout(() => {
        setHighlightScheduleItemId(prev => (prev === targetId ? null : prev));
      }, 4500);
  };

  useEffect(() => {
    if (activeTab === 'schedule' && highlightScheduleItemId) {
      const attemptScroll = (retries = 8) => {
        const el = document.getElementById(`schedule-item-${highlightScheduleItemId}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
        } else if (retries > 0) {
          setTimeout(() => attemptScroll(retries - 1), 60);
        }
      };
      const t = setTimeout(attemptScroll, 120);
      return () => clearTimeout(t);
    }
  }, [activeTab, selectedDate, highlightScheduleItemId]);

  const handleJumpToExpense = (expenseId: string) => {
      setActiveTab('expense');
      setHighlightExpenseId(expenseId);
      // Reset after a delay so subsequent jumps work
      setTimeout(() => setHighlightExpenseId(null), 5000);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[color:var(--mochi-cream,#F7F4EB)] mochi-dot-grid flex flex-col items-center justify-center relative overflow-hidden px-6">
        <div className="relative z-10 flex flex-col items-center">
            <div className="relative bg-[color:var(--mochi-cream-soft,#FAF5EA)] p-6 rounded-[2.5rem] shadow-hard border-4 border-[color:var(--mochi-cream-dark,#E0E5D5)] mb-6">
              <WashiTape tone="sage" className="absolute -top-2 left-1/2 -translate-x-1/2 -rotate-2" />
              <MochiAvatar variant="loading" interactive={false} size={92} ariaLabel="Trip Mochi 載入中" />
            </div>
            <TripMochiWordmark as="h1" size="xl" className="mb-3" />
            <div className="bg-[color:var(--mochi-sage,#88C9A1)] text-white px-6 py-2 rounded-full text-lg font-bold tracking-wider shadow-hard-sm">載入旅程中...</div>
        </div>
      </div>
    );
  }

  const renderLanding = () => (
    <div 
      className="flex flex-col min-h-screen px-6 bg-[color:var(--mochi-cream,#F7F4EB)] mochi-dot-grid relative overflow-hidden items-center text-center pb-12"
      style={{ paddingTop: 'max(3rem, calc(env(safe-area-inset-top) + 1.5rem))' }}
    >
      <div className="mb-8 w-full flex justify-between items-end border-b-2 border-dashed border-[color:var(--mochi-cream-dark,#E0E5D5)] pb-4 gap-3">
         <div className="text-left flex items-center gap-3 min-w-0">
           <MochiAvatar size={46} variant="idle" ariaLabel="Trip Mochi 吉祥物" />
           <div className="min-w-0">
             <div className="inline-flex items-center gap-1.5 mb-1">
               <TripMochiWordmark size="xs" />
               <JournalSticker type="plane" size={18} className="rotate-6" />
             </div>
             <h1 className="text-2xl font-black text-[color:var(--mochi-cocoa,#5A4D41)] tracking-tight leading-tight">我的旅遊手帳</h1>
             <p className="text-[color:var(--mochi-cocoa-light,#7A6D61)] font-bold text-xs mt-0.5">準備好出發了嗎？</p>
           </div>
         </div>
         <div className="flex items-center gap-2">
           <button
             type="button"
             onClick={handleRefreshLanding}
             disabled={isRefreshingLanding || isRechecking}
             aria-label="重新讀取"
             title="重新讀取帳號額度與行程列表"
             className="w-11 h-11 rounded-2xl bg-white text-[#2D4A3A] border-2 border-beige-dark shadow-sm flex items-center justify-center flex-shrink-0 hover:bg-[#FAF5EA] hover:border-sage active:scale-95 transition-all disabled:opacity-60 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#2D4A3A] focus-visible:outline-offset-2"
           >
             <RefreshCw
               size={18}
               strokeWidth={2.5}
               className={isRefreshingLanding || isRechecking ? 'animate-spin' : ''}
             />
           </button>
           {isSuperAdmin && (
             <button
               type="button"
               onClick={() => setIsAdminConsoleOpen(true)}
               className="min-h-[44px] px-3 rounded-2xl bg-[#2D4A3A] text-white font-black text-xs flex items-center gap-1.5 shadow-sm hover:opacity-90 active:scale-95 transition-all cursor-pointer"
             >
               <ShieldCheck size={15} strokeWidth={2.5} />
               <span>管理後台</span>
             </button>
           )}
           <PWAInstallButton />
           <button
             type="button"
             onClick={() => setIsAccountModalOpen(true)}
             aria-label="開啟帳號設定"
             className="w-11 h-11 rounded-full bg-[#2D4A3A] text-white font-bold text-sm border-2 border-white shadow-sm flex items-center justify-center flex-shrink-0 hover:opacity-90 active:scale-95 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-[#2D4A3A] focus-visible:outline-offset-2"
           >
             {getInitials(userProfile?.displayName || firebaseUser?.displayName, userProfile?.email || firebaseUser?.email)}
           </button>
         </div>
      </div>
      <div className="w-full space-y-4 relative z-20 mb-8">
        <button onClick={() => setIsCreateModalOpen(true)} className="w-full bg-sage hover:bg-sage-dark text-white p-4 rounded-[2rem] shadow-hard-sage transition-all flex items-center justify-center gap-3 border-2 border-sage-dark group"><Plus size={24} strokeWidth={3} /><span className="font-bold text-lg tracking-widest">建立新行程</span></button>
        <div className="flex gap-2 relative">
           <input type="text" placeholder="輸入 8 碼邀請碼或 6 碼行程碼..." className="flex-1 bg-white px-4 py-3 rounded-[1.5rem] text-cocoa font-bold outline-none border-2 border-beige-dark shadow-hard-sm uppercase" onKeyDown={(e) => e.key === 'Enter' && handleJoinTrip(e.currentTarget.value)} />
           <button className="bg-cocoa text-white px-5 rounded-[1.5rem] shadow-hard-sm border-2 border-[#333] flex items-center justify-center" onClick={(e) => handleJoinTrip((e.currentTarget.previousElementSibling as HTMLInputElement).value)}><ArrowRight size={24} strokeWidth={3} /></button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <span className="text-[11px] font-bold text-[#7A6B60] tabular-nums whitespace-nowrap">
            可用行程額度：{userProfile?.tripsCreated ?? 0} / {userProfile?.tripQuota ?? 0}
          </span>
          <button
            type="button"
            onClick={() => setIsGuideModalOpen(true)}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-2xl bg-white border-2 border-[#E6DCC8] shadow-sm text-xs font-bold tracking-[0.04em] text-[#2D4A3A] hover:bg-[#FAF5EA] hover:border-[#8EC8A5] active:scale-95 transition-all cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#2D4A3A] focus-visible:outline-offset-2"
          >
            <MochiGuideIcon size={22} />
            <span>Trip Mochi 使用說明</span>
          </button>
        </div>
      </div>
      <div className="w-full flex-1 overflow-y-auto pb-10 no-scrollbar relative z-10">
        <h2 className="text-sm font-bold text-gray-400 tracking-widest mb-4 uppercase text-left pl-2 inline-flex items-center gap-1.5">
          <span>我的收藏</span>
          <JournalSticker type="heart" size={16} className="-rotate-6 opacity-90" />
        </h2>
        <div className="flex flex-col gap-3">
        {savedTrips.length === 0 ? (
          <div className="relative py-10 px-6 mochi-stitch-border rounded-3xl bg-white/80 flex flex-col items-center justify-center text-[color:var(--mochi-cocoa-light,#7A6D61)]">
            <WashiTape tone="amber" className="absolute -top-2 left-1/2 -translate-x-1/2 -rotate-2" />
            <div className="relative mb-2">
              <MochiAvatar size={74} variant="sleepy" interactive={false} ariaLabel="還沒有行程的 Mochi" />
              <JournalSticker type="suitcase" size={22} className="absolute -right-3 bottom-1 rotate-12" />
            </div>
            <p className="font-black text-[color:var(--mochi-cocoa,#5A4D41)]">還沒有行程</p>
            <p className="text-xs font-bold text-[color:var(--mochi-cocoa-light,#7A6D61)] mt-1">點擊上方建立第一本旅遊手帳吧！</p>
          </div>
        ) :
          savedTrips.map(trip => (
            <div key={trip.id} onClick={() => handleOpenSavedTrip(trip.id, trip.name)} className="group relative bg-white p-4 rounded-3xl shadow-hard-sm border-2 border-beige-dark active:scale-[0.98] transition-transform cursor-pointer flex justify-between items-center gap-3 hover:border-sage">
               <div className="flex items-center gap-4 flex-1 min-w-0">
                  <div className="w-12 h-12 flex-shrink-0 bg-sage-light rounded-2xl flex items-center justify-center border-2 border-white shadow-sm p-1.5">
                    <img
                      src="/assets/aistudio/deepseek_svg_20261207_f01809_09b6c9b8.png"
                      alt=""
                      aria-hidden="true"
                      className="w-full h-full object-contain select-none pointer-events-none"
                    />
                  </div>
                  <div className="text-left flex-1 min-w-0">
                    <h3 className="font-bold text-cocoa text-lg leading-snug break-words">{trip.name}</h3>
                    <p className="text-xs text-gray-400 font-sans tabular-nums font-bold bg-gray-100 px-2 py-0.5 rounded-md inline-block mt-1">Code: {trip.id}</p>
                  </div>
               </div>
               <button onClick={(e) => { e.stopPropagation(); setDeleteModalTarget(trip.id); }} className="p-3 flex-shrink-0 text-gray-300 hover:text-red-400 hover:bg-red-50 rounded-xl"><Trash2 size={20} /></button>
            </div>
          ))
        }
        </div>
      </div>
      <DeleteConfirmModal isOpen={!!deleteModalTarget} onClose={() => setDeleteModalTarget(null)} onConfirm={handleDeleteTrip} tripName={savedTrips.find(t => t.id === deleteModalTarget)?.name || 'Trip'} />
      <SearchErrorModal isOpen={!!searchError} onClose={() => setSearchError(null)} message={searchError || ''} />
      <CreateTripModal isOpen={isCreateModalOpen} onClose={() => setIsCreateModalOpen(false)} onConfirm={handleCreateTrip} />
      <AccountSettingsModal
        isOpen={isAccountModalOpen}
        onClose={() => setIsAccountModalOpen(false)}
        onOpenAdminConsole={isSuperAdmin ? () => setIsAdminConsoleOpen(true) : undefined}
      />
      <TripGuideModal
        isOpen={isGuideModalOpen}
        onClose={() => setIsGuideModalOpen(false)}
      />

      {isSuperAdmin && isAdminConsoleOpen && (
        <LazyErrorBoundary title="管理後台暫時無法載入">
          <React.Suspense fallback={null}>
            <LazyAdminConsoleModal
              isOpen={isAdminConsoleOpen}
              onClose={() => setIsAdminConsoleOpen(false)}
              currentUid={currentUserUid}
            />
          </React.Suspense>
        </LazyErrorBoundary>
      )}
      {limitNotice && (
        <div
          role="alert"
          className={`fixed bottom-8 left-1/2 -translate-x-1/2 z-[250] text-white text-xs font-black px-4 py-2.5 rounded-full shadow-lg border-2 border-white flex items-center gap-2 animate-fade-in whitespace-nowrap max-w-[90vw] truncate ${
            limitNotice.tone === 'success' ? 'bg-[#2D4A3A]' : 'bg-[#8A2A2A]'
          }`}
        >
          <AlertCircle size={14} strokeWidth={2.5} className="flex-shrink-0" />
          <span className="truncate">{limitNotice.message}</span>
        </div>
      )}
    </div>
  );

  if (view === 'landing') return renderLanding();

  return (
    <div className={`min-h-screen ${THEME.colors.bg}`}>
      <div className={`${activeTab === 'map' ? 'max-w-md lg:max-w-6xl' : 'max-w-md'} mx-auto min-h-screen relative shadow-2xl bg-beige transition-[max-width] duration-200`}>
        <header 
          className="relative px-5 sm:px-6 pb-7 mochi-torn-header mochi-dot-grid pt-safe"
          style={{ paddingTop: 'max(1.25rem, calc(env(safe-area-inset-top) + 0.75rem))' }}
        >
          {/* Subtle corner washi tape & sticker accent */}
          <WashiTape tone="sage" className="hidden sm:block absolute top-2 left-1/2 -translate-x-1/2 opacity-75" />

          {/* Top navigation row: Back button on left, Animated Mochi + Trip Mochi in center, Settings on right */}
          <div className="flex items-center justify-between gap-2 w-full mb-2.5">
            <button 
              onClick={handleBackToHome} 
              className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[38px] bg-white/90 hover:bg-white rounded-xl border border-beige-dark text-xs font-black text-cocoa shadow-sm transition-all active:scale-95 cursor-pointer shrink-0"
            >
              <ChevronLeft size={16} strokeWidth={3}/> 返回首頁
            </button>

            <div className="inline-flex items-center gap-1.5 min-w-0">
              <MochiAvatar size={32} variant="idle" ariaLabel="Trip Mochi 吉祥物" />
              <TripMochiWordmark size="sm" />
              <JournalSticker type="star" size={16} className="shrink-0 rotate-12 opacity-90" />
            </div>

            {activeTab === 'schedule' ? (
              <button 
                type="button"
                onClick={() => setIsSettingsModalOpen(true)} 
                className="min-w-[38px] min-h-[38px] p-2 bg-white rounded-xl shadow-sm border border-beige-dark text-gray-500 hover:text-sage transition-all active:scale-95 cursor-pointer flex items-center justify-center shrink-0"
                title="行程設定"
              >
                <Settings size={18} strokeWidth={2.5} />
              </button>
            ) : (
              <span aria-hidden="true" className="w-[38px] shrink-0" />
            )}
          </div>

          {/* Full-width Trip Subtitle / Name */}
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-xl sm:text-2xl font-black text-cocoa tracking-tight break-words leading-snug min-w-0">
              {currentTripName}
            </h1>
            <JournalSticker type="plane" size={21} className="shrink-0 opacity-90 rotate-6" />
          </div>

          {/* Limit & Validity Badges Row */}
          {!isTripLoading && currentTripMeta && (
            <div className="flex items-center gap-1.5 mt-2 flex-wrap">
              <span
                className={`inline-flex items-center px-2.5 py-1 rounded-xl border text-[11px] font-black leading-none ${
                  remainingDaysInfo.tone === 'danger'
                    ? 'bg-[#F6DEDE] text-[#8A2A2A] border-[#E7BABA]'
                    : remainingDaysInfo.tone === 'warn'
                    ? 'bg-[#FFF3D6] text-[#7A4E00] border-[#EAD098]'
                    : remainingDaysInfo.tone === 'ok'
                    ? 'bg-[#DCEFE2] text-[#1E5A38] border-[#BBDAC5]'
                    : 'bg-white/90 text-[#5A4D41] border-beige-dark'
                }`}
              >
                {remainingDaysInfo.label}
              </span>
              <button
                type="button"
                onClick={() => setIsAccessModalOpen(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-beige-dark bg-white/90 hover:bg-white text-[11px] font-black text-[#4A3B32] leading-none transition-colors cursor-pointer"
                title="檢視帳號共編成員與邀請碼"
              >
                <Users size={11} strokeWidth={2.5} className="text-sage" />
                <span>成員 {accessMemberCount}/{accessMaxMembers}</span>
              </button>
              <span
                className={`inline-flex items-center px-2.5 py-1 rounded-xl border text-[11px] font-black leading-none ${
                  dayLimitCheck.allowed
                    ? 'bg-white/90 text-[#4A3B32] border-beige-dark'
                    : 'bg-[#FFF3D6] text-[#7A4E00] border-[#EAD098]'
                }`}
              >
                天數 {tripDays.length}/{maxDaysLimit}
              </span>
            </div>
          )}

          {/* Action Row */}
          <div className="flex items-center gap-2 mt-2.5 flex-wrap">
            <button 
              type="button"
              onClick={() => setIsShareTripModalOpen(true)}
              className="text-xs font-black text-sage bg-white hover:bg-sage/10 px-3 py-1.5 rounded-xl border-2 border-beige-dark hover:border-sage flex items-center gap-1.5 shadow-hard-sm transition-all active:scale-95 group cursor-pointer"
              title="分享行程"
            >
              <Share2 size={13} strokeWidth={2.5} className="group-hover:rotate-12 transition-transform"/> 分享行程
            </button>
            <button
              type="button"
              onClick={() => setIsAccessModalOpen(true)}
              className="text-xs font-black text-[#2D4A3A] bg-white hover:bg-[#EDF5EF] px-3 py-1.5 rounded-xl border-2 border-beige-dark hover:border-[#2D4A3A]/50 flex items-center gap-1.5 shadow-hard-sm transition-all active:scale-95 cursor-pointer"
              title="管理 8 碼邀請碼與帳號共編成員"
            >
              <KeyRound size={13} strokeWidth={2.5} />
              <span>{canManageTripAccess ? '邀請碼與成員' : '共編成員'}</span>
            </button>
            <button 
              type="button"
              onClick={() => { setTipsCenterInitialTab('daily'); setIsTipsCenterOpen(true); }}
              className="text-xs font-black text-amber-900 bg-amber-50 hover:bg-amber-100 px-3 py-1.5 rounded-xl border-2 border-amber-200/90 hover:border-amber-400 flex items-center gap-1.5 shadow-hard-sm transition-all active:scale-95 group cursor-pointer"
              title="全旅程 TIP 中心 (每日摘要、通用須知、照片圖庫)"
            >
              <Lightbulb size={13} strokeWidth={2.5} className="text-amber-500 fill-amber-400 group-hover:scale-110 transition-transform"/> 
              <span>旅程 TIP 中心</span>
              {tripTips.length > 0 && (
                <span className="bg-amber-500 text-white text-[9px] px-1.5 py-0.5 rounded-full font-sans tabular-nums leading-none">
                  {tripTips.length}
                </span>
              )}
            </button>
            <input
              ref={coverPhotoInputRef}
              type="file"
              accept="image/*"
              disabled={isReadOnly}
              onChange={handleUploadCoverPhoto}
              className="hidden"
            />
            <button
              type="button"
              disabled={isReadOnly || isUploadingCoverPhoto}
              onClick={() => {
                if (isReadOnly) {
                  showLimitNotice(TRIP_READONLY_NOTICE);
                  return;
                }
                coverPhotoInputRef.current?.click();
              }}
              className="text-xs font-black text-cocoa bg-white hover:bg-sage/10 px-3 py-1.5 rounded-xl border-2 border-beige-dark hover:border-sage flex items-center gap-1.5 shadow-hard-sm transition-all active:scale-95 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              title={isReadOnly ? TRIP_READONLY_NOTICE : (coverPhoto ? '更換行程封面照片' : '上傳行程封面照片')}
            >
              {isUploadingCoverPhoto ? (
                <Loader2 size={13} className="animate-spin text-sage" />
              ) : (
                <Camera size={13} strokeWidth={2.5} className="text-sage" />
              )}
              <span>{coverPhoto ? '更換封面' : '封面照片'}</span>
            </button>
            {isTripLoading && (
              <span className="text-[11px] font-bold text-[color:var(--mochi-sage-dark,#4A6F52)] bg-white/90 border border-sage/40 px-2.5 py-1 rounded-xl flex items-center gap-1.5 shadow-sm">
                <MochiAvatar size={18} variant="loading" interactive={false} ariaLabel="同步中" /> 同步手帳中...
              </span>
            )}
          </div>


          {!isTripLoading && isReadOnly && (
            <div className="mt-3 bg-[#FBF2F2] border-2 border-[#E5B8B8] rounded-2xl px-3.5 py-3 flex items-center gap-2.5 shadow-2xs">
              <MochiAvatar variant="surprised" interactive={false} size={36} label="唯讀提示 Mochi" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-black text-[#8A2A2A] flex items-center gap-1">
                  <Lock size={12} strokeWidth={2.5} className="shrink-0" />
                  <span>{isOfflineReadOnly ? OFFLINE_CACHE_READONLY_MESSAGE : TRIP_READONLY_NOTICE}</span>
                </p>
                {!isOfflineReadOnly && readOnlyReason && (
                  <p className="text-[11px] font-bold text-[#6E4545] leading-snug mt-0.5">
                    {readOnlyReason.title}：{readOnlyReason.description}
                  </p>
                )}
              </div>
            </div>
          )}

          {coverPhoto && (
            <TripCoverPhotoBanner
              coverPhoto={coverPhoto}
              tripName={currentTripName}
              offsetY={coverPhotoOffsetY}
              isEditingOffset={isEditingCoverOffset}
              onToggleEditOffset={handleToggleEditCoverOffset}
              onCommitOffsetY={handleChangeCoverPhotoOffsetY}
              onRemoveCoverPhoto={handleRemoveCoverPhoto}
              onOpenLightbox={handleOpenCoverLightbox}
              isReadOnly={isReadOnly}
            />
          )}
        </header>

        <main className="min-h-[calc(100vh-160px)]">
          {activeTab === 'schedule' && (
            <div className="pb-36 relative">
              <div 
                className="sticky z-30 bg-beige/90 backdrop-blur-md border-b border-[#E0E5D5]/70 px-4 pb-2 pt-2 mb-4"
                style={{ top: 'env(safe-area-inset-top, 0px)' }}
              >
                 <div className="flex items-center justify-between gap-2 mb-0.5 px-1 py-1 flex-nowrap overflow-x-auto no-scrollbar">
                    {/* Left: 行程日期標題與今日 TIP 按鈕 */}
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <button 
                        type="button"
                        disabled={isReadOnly}
                        onClick={() => !isReadOnly && setIsEditDayModalOpen(true)} 
                        className={`text-xs sm:text-sm font-black text-cocoa flex items-center gap-1 transition-colors whitespace-nowrap flex-shrink-0 disabled:opacity-55 disabled:cursor-not-allowed ${isReadOnly ? '' : 'hover:text-sage cursor-pointer'}`}
                        title={isReadOnly ? TRIP_READONLY_NOTICE : '編輯行程日期與地點'}
                      >
                        <CalendarCheck size={14} className="text-sage flex-shrink-0" />
                        <span className="whitespace-nowrap">行程日期</span>
                        <Edit3 size={10} className="text-gray-300 flex-shrink-0" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsDayTipModalOpen(true)}
                        className={`text-xs font-black px-3 py-1.5 rounded-xl border-2 flex items-center gap-1.5 shadow-hard-sm transition-all active:scale-95 whitespace-nowrap cursor-pointer flex-shrink-0 ${
                          hasCurrentDayTip
                            ? 'bg-amber-100 border-amber-300 text-amber-900 hover:bg-amber-200/80 hover:border-amber-400'
                            : 'bg-amber-50 border-amber-200/90 text-amber-900 hover:bg-amber-100 hover:border-amber-400'
                        }`}
                        title={isReadOnly ? `檢視 Day ${currentDayNumber} TIP` : (hasCurrentDayTip ? `編輯 Day ${currentDayNumber} TIP` : `新增 Day ${currentDayNumber} TIP`)}
                      >
                        <Lightbulb
                          size={13}
                          strokeWidth={2.5}
                          className={hasCurrentDayTip ? 'text-amber-500 fill-amber-400 flex-shrink-0' : 'text-amber-500 flex-shrink-0'}
                        />
                        <span>今日 TIP</span>
                      </button>
                    </div>

                    {/* Right: 當日主題/地點標籤（完整顯示，絕無 ... 省略符號）與刪除天按鈕 */}
                    <div className="flex items-center gap-1.5 justify-end flex-shrink-0">
                      <button 
                        type="button"
                        disabled={isReadOnly}
                        onClick={() => !isReadOnly && setIsEditDayModalOpen(true)} 
                        className={`text-xs font-black px-3 py-1.5 rounded-xl border-2 bg-white border-beige-dark text-cocoa flex items-center gap-1.5 shadow-hard-sm transition-all active:scale-95 whitespace-nowrap flex-shrink-0 disabled:opacity-60 disabled:cursor-not-allowed ${isReadOnly ? '' : 'hover:bg-sage/10 hover:border-sage cursor-pointer'}`}
                        title={isReadOnly ? TRIP_READONLY_NOTICE : `${getPlainTextDayIcon(currentFruit)} ${currentLocation || '行程地點'}`}
                      >
                        <DayIconDisplay value={currentFruit} size={22} className="shrink-0" />
                        <span className="whitespace-nowrap">{currentLocation || '行程地點'}</span>
                      </button>
                      {tripDays.length > 1 && (
                        <button 
                          type="button"
                          disabled={isReadOnly}
                          onClick={() => {
                            if (isReadOnly) {
                              showLimitNotice(TRIP_READONLY_NOTICE);
                              return;
                            }
                            setIsDeleteDayModalOpen(true);
                          }} 
                          className="w-6 h-6 rounded-full bg-red-50 hover:bg-red-100 text-red-500 border border-red-200 flex items-center justify-center flex-shrink-0 transition-colors shadow-2xs active:scale-95 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed" 
                          title={isReadOnly ? TRIP_READONLY_NOTICE : '刪除此天'}
                        >
                          <Trash2 size={11} />
                        </button>
                      )}
                    </div>
                 </div>
                 
                 {isTripLoading && dates.length === 0 ? (
                   <div className="flex space-x-2 overflow-x-auto overflow-y-hidden no-scrollbar py-2">
                     {[1, 2, 3, 4].map(d => (
                       <div key={d} className="flex-shrink-0 flex flex-col items-center justify-center w-[3.75rem] min-w-[3.75rem] h-16 rounded-2xl bg-white/70 border-2 border-[#E0E5D5] animate-pulse">
                         <div className="w-8 h-2 bg-gray-200 rounded mb-1.5" />
                         <div className="w-6 h-4 bg-gray-200 rounded" />
                       </div>
                     ))}
                   </div>
                 ) : (
                   <div ref={scrollRef} className="flex space-x-2 overflow-x-auto overflow-y-hidden no-scrollbar py-2 snap-x touch-pan-x">
                     {dates.map((date, idx) => {
                       const isSelected = selectedDate === date.date;
                       const isSwapping = swappingFromIndex === idx;
                       const isPotentialTarget = swappingFromIndex !== null && swappingFromIndex !== idx;

                       return (
                          <div 
                              key={date.date} 
                              data-day-index={idx}
                              data-draggable={!isReadOnly}
                              onTouchStart={isReadOnly ? undefined : (e) => handleDayTouchStart(idx, e)}
                              onTouchMove={isReadOnly ? undefined : handleDayTouchMove}
                              onTouchEnd={isReadOnly ? undefined : handleDayTouchEnd}
                              onTouchCancel={isReadOnly ? undefined : handleDayTouchEnd}
                              onMouseDown={isReadOnly ? undefined : (e) => handleDayTouchStart(idx, e)}
                              onMouseUp={isReadOnly ? undefined : handleDayTouchEnd}
                              onContextMenu={(e) => e.preventDefault()}
                              onClick={() => handleDayItemClick(idx, date.date)}
                              style={{ WebkitTouchCallout: 'none', userSelect: 'none' }}
                              className={`flex-shrink-0 flex flex-col items-center justify-center w-[3.75rem] min-w-[3.75rem] h-16 rounded-2xl transition-all snap-center cursor-pointer relative overflow-hidden select-none px-1
                                  ${isSwapping ? 'animate-pulse bg-orange-100 border-orange-400 scale-110 shadow-lg border-2 z-20' : 
                                    isPotentialTarget ? 'bg-white border-dashed border-orange-200 opacity-90 scale-95' :
                                    isSelected ? `bg-sage shadow-hard-sm-sage border-sage text-white scale-105 border-2` : 
                                    'bg-white border-2 border-[#E0E5D5] text-gray-400 hover:border-sage'}`}
                          >
                              {isSwapping && (
                                  <div className="absolute top-0 left-0 w-full bg-orange-400 text-white text-[7px] font-black text-center py-0.5 uppercase tracking-tighter shadow-sm z-30">
                                      對調中
                                  </div>
                              )}
                              <span className={`text-[9px] font-black uppercase tracking-tight ${isSelected ? 'opacity-90' : 'text-[#B0A590]'}`}>Day {date.dayNum}</span>
                              <span className="text-[15px] font-black leading-tight my-0.5 tracking-tight">{date.monthDay}</span>
                              <span className={`text-[10px] font-bold ${isSelected ? 'opacity-90' : 'opacity-70'}`}>{date.weekday}</span>
                          </div>
                       );
                     })}
                     <button
                       type="button"
                       disabled={isReadOnly || !dayLimitCheck.allowed}
                       onClick={() => {
                         if (isReadOnly) {
                           showLimitNotice(TRIP_READONLY_NOTICE);
                           return;
                         }
                         handleAddDay();
                       }}
                       title={isReadOnly ? TRIP_READONLY_NOTICE : (dayLimitCheck.allowed ? '新增一天' : dayLimitCheck.reason)}
                       className={`flex-shrink-0 flex flex-col items-center justify-center w-[3.75rem] min-w-[3.75rem] h-16 rounded-2xl border-2 border-dashed snap-center transition-colors ${
                         isReadOnly || !dayLimitCheck.allowed
                           ? 'border-gray-200 text-gray-300 bg-gray-50/70 opacity-60 cursor-not-allowed'
                           : 'border-[#E0E5D5] text-gray-300 hover:text-sage bg-white/50 cursor-pointer'
                       }`}
                     >
                       <Plus size={24} strokeWidth={3} />
                     </button>
                   </div>
                 )}
                 <div className="mt-2 flex flex-col sm:flex-row sm:justify-between sm:items-center px-1 gap-2">
                    <div className="flex items-center gap-1.5 text-[10px] font-bold text-gray-400">
                        <span className="w-1.5 h-1.5 rounded-full bg-sage/80 flex-shrink-0"></span>
                        <span>{isReadOnly ? TRIP_READONLY_NOTICE : (swappingFromIndex !== null ? '點擊其他日期來完成對調' : '長按日期方塊後釋放，再點擊目標可對調')}</span>
                    </div>
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                        <button
                            type="button"
                            onClick={() => setActiveTab('map')}
                            className="bg-[#EEF6F0] hover:bg-[#DCEFE2] text-[#2D4A3A] px-2.5 py-1.5 rounded-xl border border-[#BBDAC5] shadow-sm text-xs font-black inline-flex items-center gap-1.5 transition-all active:scale-95 whitespace-nowrap cursor-pointer"
                            title={`在地圖分頁檢視 Day ${currentDayNumber}`}
                        >
                            <MapIcon size={13} className="text-[#47634F]" /> 看這天的地圖
                        </button>
                        <button 
                            onClick={() => { setPocketInitialTab('all'); setIsPocketModalOpen(true); }} 
                            className="bg-stone-100 hover:bg-stone-200 text-cocoa px-2.5 py-1.5 rounded-xl border border-stone-300/80 shadow-sm text-xs font-black inline-flex items-center gap-1.5 transition-all active:scale-95 whitespace-nowrap"
                            title="全部口袋名單筆記"
                        >
                            <Bookmark size={13} className="text-cocoa" /> 全部
                            {pocketItems.length > 0 && (
                                <span className="bg-cocoa text-white text-[9px] px-1.5 py-0.5 rounded-full font-sans tabular-nums leading-none">
                                    {pocketItems.length}
                                </span>
                            )}
                        </button>
                        <button 
                            onClick={() => { setPocketInitialTab('food'); setIsPocketModalOpen(true); }} 
                            className="bg-orange-100 hover:bg-orange-200 text-orange-700 px-2.5 py-1.5 rounded-xl border border-orange-200 shadow-sm text-xs font-bold inline-flex items-center gap-1.5 transition-all active:scale-95 whitespace-nowrap"
                            title="美食口袋名單"
                        >
                            <Utensils size={13} className="text-orange-500" /> 美食
                            {pocketItems.filter(p => p.category === 'food').length > 0 && (
                                <span className="bg-orange-500 text-white text-[9px] px-1.5 py-0.5 rounded-full font-sans tabular-nums leading-none">
                                    {pocketItems.filter(p => p.category === 'food').length}
                                </span>
                            )}
                        </button>
                        <button 
                            onClick={() => { setPocketInitialTab('spot'); setIsPocketModalOpen(true); }} 
                            className="bg-teal-100 hover:bg-teal-200 text-teal-800 px-2.5 py-1.5 rounded-xl border border-teal-200 shadow-sm text-xs font-bold inline-flex items-center gap-1.5 transition-all active:scale-95 whitespace-nowrap"
                            title="探索景點名單"
                        >
                            <Compass size={13} className="text-teal-600" /> 探索
                            {pocketItems.filter(p => p.category === 'spot').length > 0 && (
                                <span className="bg-teal-600 text-white text-[9px] px-1.5 py-0.5 rounded-full font-sans tabular-nums leading-none">
                                    {pocketItems.filter(p => p.category === 'spot').length}
                                </span>
                            )}
                        </button>
                        <button 
                            onClick={() => { setPocketInitialTab('shopping'); setIsPocketModalOpen(true); }} 
                            className="bg-rose-100 hover:bg-rose-200 text-rose-800 px-2.5 py-1.5 rounded-xl border border-rose-200 shadow-sm text-xs font-bold inline-flex items-center gap-1.5 transition-all active:scale-95 whitespace-nowrap"
                            title="購物/伴手禮清單"
                        >
                            <ShoppingBag size={13} className="text-rose-600" /> 購物
                            {pocketItems.filter(p => p.category === 'shopping').length > 0 && (
                                <span className="bg-rose-500 text-white text-[9px] px-1.5 py-0.5 rounded-full font-sans tabular-nums leading-none">
                                    {pocketItems.filter(p => p.category === 'shopping').length}
                                </span>
                            )}
                        </button>
                        <button onClick={() => setIsPotentialModalOpen(true)} className="bg-yellow-100 hover:bg-yellow-200 text-yellow-700 px-2.5 py-1.5 rounded-xl border border-yellow-200 shadow-sm text-xs font-bold inline-flex items-center gap-1 transition-all active:scale-95 whitespace-nowrap"><Coins size={12}/> 潛在花費</button>
                    </div>
                 </div>
               </div>

               <div className="px-2.5 sm:px-4 pt-2">
                  {showPunch && <MonkeyRunLane className="-mt-4 mb-1" />}
                  {/* 今日旅遊 TIP 摘要卡片 (Daily TIP Summary Card) */}
                  {hasCurrentDayTip && currentDayObj && (
                    <div className="mb-4 relative bg-[color:var(--mochi-sky-soft,#EEF6FC)] mochi-dot-grid rounded-2xl border-2 border-dashed border-[color:var(--mochi-sky-border,#A7D0EC)] p-3.5 pt-4 shadow-hard-sm transition-all hover:border-[color:var(--mochi-sky,#7DB9E8)]">
                      <WashiTape tone="sky" className="absolute -top-2 left-6 -rotate-2 z-10" />
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className="w-6 h-6 rounded-lg text-white flex items-center justify-center shadow-xs flex-shrink-0"
                            style={{ backgroundColor: 'var(--mochi-sky, #7DB9E8)' }}
                          >
                            <Lightbulb size={13} className="fill-white" />
                          </div>
                          <div className="flex items-center gap-2 flex-wrap min-w-0">
                            <span
                              className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md border"
                              style={{
                                color: 'var(--mochi-sky-deep, #1E5278)',
                                backgroundColor: '#D8ECFA',
                                borderColor: 'var(--mochi-sky-border, #A7D0EC)',
                              }}
                            >
                              Day {currentDayNumber} TIP 摘要
                            </span>
                            {currentDayObj.tipTitle && (
                              <h4 className="text-xs sm:text-sm font-black text-[color:var(--mochi-sky-deep,#1E5278)] break-words">
                                {currentDayObj.tipTitle}
                              </h4>
                            )}
                          </div>
                        </div>
                        <button 
                          type="button"
                          onClick={() => setIsDayTipModalOpen(true)}
                          className="text-[11px] font-black bg-white hover:bg-[#E1F0FA] border px-2.5 py-1 rounded-lg flex items-center gap-1 shadow-2xs transition-all active:scale-95 cursor-pointer flex-shrink-0"
                          style={{
                            color: 'var(--mochi-sky-deep, #1E5278)',
                            borderColor: 'var(--mochi-sky-border, #A7D0EC)',
                          }}
                          title={isReadOnly ? '檢視今日 TIP' : '編輯今日 TIP'}
                        >
                          {isReadOnly ? <><Eye size={11} /><span>檢視</span></> : <><Edit3 size={11} /><span>編輯</span></>}
                        </button>
                      </div>

                      {(currentDayObj.tip || (currentDayObj.tipPhotos && currentDayObj.tipPhotos.length > 0)) && (
                        <div className="mt-2">
                          <TornPaperEdge
                            fillColor="rgba(255, 255, 255, 0.92)"
                            strokeColor="var(--mochi-sky-border, #A7D0EC)"
                            className="-mb-px"
                          />
                          <div
                            className="rounded-b-xl px-3 py-2.5 border-x border-b"
                            style={{
                              backgroundColor: 'rgba(255, 255, 255, 0.92)',
                              borderColor: 'var(--mochi-sky-border, #A7D0EC)',
                            }}
                          >
                            {currentDayObj.tip && (
                              <p className="text-xs font-bold text-[#2D475D] leading-relaxed whitespace-pre-wrap">
                                {currentDayObj.tip}
                              </p>
                            )}

                            {/* 相片縮圖 (點擊可放大預覽) */}
                            {currentDayObj.tipPhotos && currentDayObj.tipPhotos.length > 0 && (
                              <div className={`${currentDayObj.tip ? 'mt-2.5' : ''} flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5`}>
                                {currentDayObj.tipPhotos.map((photo, pIdx) => (
                                  <div 
                                    key={pIdx}
                                    onClick={() => setLightboxState({ images: currentDayObj.tipPhotos || [], index: pIdx })}
                                    className="w-14 h-14 rounded-xl border border-[#A7D0EC] overflow-hidden flex-shrink-0 cursor-pointer shadow-xs hover:opacity-90 active:scale-95 transition-all bg-white relative group"
                                    title="點擊查看相片"
                                  >
                                    <img src={photo} alt={`Day ${currentDayNumber} Tip Photo ${pIdx + 1}`} className="w-full h-full object-cover" />
                                    <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                      <Eye size={12} className="text-white drop-shadow" />
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {isTripLoading && currentDayScheduleItems.length === 0 ? (
                    <div className="space-y-4 py-3 pl-4 sm:pl-6 animate-pulse">
                      {[1, 2, 3].map(i => (
                        <div key={i} className="bg-white/80 rounded-[1.75rem] border-2 border-beige-dark p-4 shadow-hard-sm flex items-start gap-3">
                          <div className="w-10 h-10 rounded-xl bg-gray-200 flex-shrink-0 animate-pulse" />
                          <div className="flex-1 space-y-2 py-1">
                            <div className="h-4 bg-gray-200 rounded-md w-1/3 animate-pulse" />
                            <div className="h-5 bg-gray-200 rounded-md w-2/3 animate-pulse" />
                          </div>
                        </div>
                      ))}
                      <div className="text-center py-4 text-xs font-bold text-[color:var(--mochi-cocoa-light,#7A6D61)] flex items-center justify-center gap-2">
                        <MochiAvatar size={36} variant="loading" interactive={false} ariaLabel="同步行程手帳資料中" />
                        <span>正在同步行程手帳資料...</span>
                      </div>
                    </div>
                  ) : (
                    <div className="relative border-l-2 border-[#E4DEC9] ml-2.5 sm:ml-3 space-y-4 py-1">
                      {currentDayScheduleItems.length === 0 && (
                        <div className="ml-4 mr-1 my-4 relative mochi-stitch-border rounded-3xl bg-white/85 px-5 py-8 flex flex-col items-center justify-center text-center">
                          <WashiTape tone="blush" className="absolute -top-2 left-1/2 -translate-x-1/2 rotate-1" />
                          <div className="relative mb-2">
                            <MochiAvatar size={64} variant="sleepy" interactive={false} ariaLabel="尚無行程的 Mochi" />
                            <JournalSticker type="star" size={20} className="absolute -right-2 top-0 rotate-12" />
                          </div>
                          <p className="text-sm font-bold text-[color:var(--mochi-cocoa-light,#7A6D61)]">
                            {isReadOnly ? '此日期尚無行程紀錄' : '此日期尚無行程，點擊右下角新增！'}
                          </p>
                        </div>
                      )}
                      {currentDayScheduleItems.map((item, index) => {
                      let icon = MapPin;
                      let catLabel = '行程';
                      let iconColorClass = 'bg-[#F5F2EA] text-[#6E6053] border-[#E6E1D3]';
                      let pillColorClass = 'bg-[#F5F2EA] text-[#6E6053] border-[#E6E1D3]';
                      if (item.type === 'food') {
                        icon = Utensils;
                        catLabel = '美食';
                        iconColorClass = 'bg-orange-50 text-orange-500 border-orange-200/80';
                        pillColorClass = 'bg-orange-50 text-orange-700 border-orange-200/80';
                      }
                      if (item.type === 'transport') {
                        icon = Train;
                        catLabel = '交通';
                        iconColorClass = 'bg-sky-50 text-sky-600 border-sky-200/80';
                        pillColorClass = 'bg-sky-50 text-sky-700 border-sky-200/80';
                      }
                      if (item.type === 'stay') {
                        icon = Bed;
                        catLabel = '住宿';
                        iconColorClass = 'bg-purple-50 text-purple-500 border-purple-200/80';
                        pillColorClass = 'bg-purple-50 text-purple-700 border-purple-200/80';
                      }
                      if (item.type === 'spot') {
                        icon = Camera;
                        catLabel = '景點';
                        iconColorClass = 'bg-[#EAF3EC] text-[#4A6F52] border-[#D3E5D8]';
                        pillColorClass = 'bg-[#EEF6F0] text-[#3F6347] border-[#D3E5D8]';
                      }
                      if (item.type === 'flight') {
                        icon = Plane;
                        catLabel = '航班';
                        iconColorClass = 'bg-[#E5F0E8] text-[#4A6F52] border-[#CBE0D1]';
                        pillColorClass = 'bg-[#EEF6F0] text-[#3F6347] border-[#D3E5D8]';
                      }
                      const IconComp = icon;
                      const stayResolved = item.type === 'stay' ? resolveStayDetails(item.stayDetails, members) : null;
                      const partIds = item.type === 'flight' ? item.flightDetails?.participants : item.type === 'stay' ? stayResolved?.participantIds : item.type === 'transport' ? (item.transitDetails?.participants || item.carRental?.participants) : (item.type === 'spot' || item.type === 'food') ? item.spotDetails?.participants : [];
                      const participantNames = getMemberNames(partIds);
                      const isHighlighted = highlightScheduleItemId === item.id;
                      const effectiveImages = getEffectiveImages(item, imageSources).images;
                      const hasMiddlePhoto = Boolean(effectiveImages.length > 0 && (!item.photoPlacement || item.photoPlacement === 'middle'));
                      const hasBottomPhoto = Boolean(effectiveImages.length > 0 && item.photoPlacement === 'bottom');
                      const hasFlightBlock = item.type === 'flight' && Boolean(item.flightDetails);
                      const hasStayBlock = item.type === 'stay' && Boolean(item.stayDetails);
                      const hasTransitBlock = item.type === 'transport' && Boolean(item.transitDetails);
                      const hasCarBlock = item.type === 'transport' && !item.transitDetails && Boolean(item.carRental?.hasRental);
                      const hasTicketBlock = (item.type === 'spot' || item.type === 'food') && Boolean(item.spotDetails?.hasTicket);
                      const hasLowerContent = hasMiddlePhoto || hasBottomPhoto || hasFlightBlock || hasStayBlock || hasTransitBlock || hasCarBlock || hasTicketBlock || Boolean(item.notes?.trim()) || Boolean(participantNames);
                      const isUnassignedLocation = !item.location || item.location === '未指定地點';
                      const itemIsBackup = isBackupItem(item);
                      const backupLabel = itemIsBackup ? getBackupLabel(item) : '';
                      const isBackupLongLabel = itemIsBackup && Array.from(backupLabel).length > 6;
                      const BackupIcon = item.backup?.reason === 'rain' ? CloudRain : item.backup?.reason === 'tight' ? Clock : Tag;

                      return (
                        <div 
                          key={item.id} 
                          id={`schedule-item-${item.id}`}
                          className={`relative pl-3.5 sm:pl-4 group transition-all duration-500 scroll-mt-24 ${
                            isHighlighted ? 'scale-[1.02] z-20' : ''
                          }`}
                        >
                          <div
                            title={itemIsBackup ? `備案：${backupLabel}` : undefined}
                            aria-label={itemIsBackup ? `備案` : undefined}
                            className={`absolute -left-[7px] top-6 z-10 w-3 h-3 rounded-full border-2 shadow-sm flex items-center justify-center transition-colors ${
                              isHighlighted
                                ? 'bg-white border-sage ring-4 ring-sage/30'
                                : itemIsBackup
                                ? 'bg-[#FAF8F2] border-dashed border-[#4A6F52]'
                                : 'bg-white border-[#4A6F52]'
                            }`}
                          >
                            {itemIsBackup ? (
                              <span className="text-[7px] font-black leading-none text-[#4A6F52] select-none">B</span>
                            ) : (
                              <div className="w-1 h-1 rounded-full bg-[#4A6F52]"></div>
                            )}
                          </div>
                          <div 
                            onClick={() => setViewingItem(item)} 
                            className={`rounded-[26px] shadow-[0_3px_14px_rgba(90,77,65,0.04)] overflow-hidden relative transition-all cursor-pointer group-hover:-translate-y-0.5 ${
                              isHighlighted 
                                ? 'bg-white border border-sage ring-4 ring-sage/50 ring-offset-2 shadow-hard-sage animate-pulse' 
                                : 'bg-white border border-[#E6E0D2] hover:border-sage'
                            }`}
                          >
                            {/* 卡片頂部封面橫幅 (Top Cover Banner) */}
                            {effectiveImages.length > 0 && item.photoPlacement === 'top' && (
                                <div 
                                    className="relative w-full h-[224px] overflow-hidden border-b border-[#EAE4D4] group/photo cursor-pointer bg-gray-100"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setLightboxState({ images: effectiveImages, index: 0 });
                                    }}
                                >
                                    <img 
                                        src={effectiveImages[0]} 
                                        alt={item.title}
                                        className="w-full h-full object-cover transition-transform duration-500 group-hover/photo:scale-105"
                                        style={{ objectPosition: `center ${item.photoOffsetY ?? 50}%` }}
                                        referrerPolicy="no-referrer"
                                    />
                                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover/photo:opacity-100 transition-opacity flex items-end justify-between p-3 text-white">
                                        <span className="text-xs font-black drop-shadow-md">點擊查看大圖</span>
                                        <span className="text-[11px] font-bold bg-black/40 backdrop-blur-md px-2 py-0.5 rounded-full drop-shadow-md flex items-center gap-1">
                                            <Camera size={12} /> {effectiveImages.length > 1 ? `${effectiveImages.length} 張相片` : '相片'}
                                        </span>
                                    </div>
                                    {effectiveImages.length > 1 && (
                                        <div className="absolute bottom-2.5 right-2.5 bg-cocoa/75 backdrop-blur-md text-white text-[10px] font-black px-2.5 py-1 rounded-full shadow-sm flex items-center gap-1 border border-white/20">
                                            <Camera size={11} />
                                            <span>1/{effectiveImages.length}</span>
                                        </div>
                                    )}
                                </div>
                            )}

                            <div className="p-3.5 sm:p-4 relative">
                                {itemIsBackup && (
                                  <div
                                    aria-label={`備案：${backupLabel}`}
                                    className="tm-backup-stamp tm-backup-stamp--rotated absolute top-[46px] sm:top-[50px] right-3 sm:right-3.5 z-10"
                                  >
                                    <span className="tm-backup-stamp-kicker">PLAN B</span>
                                    <span className={`tm-backup-stamp-label ${isBackupLongLabel ? 'tm-backup-stamp-label--long' : ''}`}>
                                      <BackupIcon size={12} strokeWidth={2.5} />
                                      <span className="tm-backup-stamp-text">{backupLabel}</span>
                                    </span>
                                  </div>
                                )}
                                <div className={`flex justify-between items-start gap-2 ${!isUnassignedLocation && !itemIsBackup ? 'mb-2.5' : ''}`}>
                                    <div className="flex items-start gap-3 flex-1 min-w-0">
                                         <div className={`w-10 h-10 sm:w-11 sm:h-11 rounded-2xl ${iconColorClass} border flex items-center justify-center shadow-2xs flex-shrink-0`}>
                                           <IconComp size={19} strokeWidth={2.5} className={item.type === 'flight' ? 'transform rotate-45' : ''} />
                                         </div>
                                         <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                                                <span className="font-sans tabular-nums text-[15px] font-black text-white px-3 py-0.5 rounded-full shadow-2xs leading-tight tracking-tight bg-sage">
                                                  {item.time}
                                                </span>
                                                <span className={`font-sans text-[15px] font-black px-2.5 py-0.5 rounded-full border leading-tight tracking-tight ${pillColorClass}`}>
                                                  {catLabel}
                                                </span>
                                            </div>
                                            {!itemIsBackup && (
                                              <h3 className="font-sans text-lg sm:text-xl font-black leading-snug break-words tracking-tight text-cocoa">
                                                {item.title}
                                              </h3>
                                            )}
                                         </div>
                                    </div>
                                    <div className="flex items-center gap-1 flex-shrink-0 self-start">
                                      <button
                                        type="button"
                                        disabled={isReadOnly}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          if (isReadOnly) {
                                            showLimitNotice(TRIP_READONLY_NOTICE);
                                            return;
                                          }
                                          handleRequestCopyItem(item);
                                        }}
                                        title={isReadOnly ? TRIP_READONLY_NOTICE : '複製此行程到其他日期'}
                                        className="p-1.5 rounded-full border border-[#E6E1D3] bg-[#FAF8F2] text-[#8A7D70] hover:bg-sage hover:text-white active:scale-90 hover:border-sage shadow-2xs transition-all disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-[#FAF8F2] disabled:hover:text-[#8A7D70] disabled:hover:border-[#E6E1D3]"
                                      >
                                        <Copy size={12} strokeWidth={2.5} />
                                      </button>
                                      {index > 0 && (
                                        <button
                                          type="button"
                                          disabled={isReadOnly}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            if (isReadOnly) {
                                              showLimitNotice(TRIP_READONLY_NOTICE);
                                              return;
                                            }
                                            handleRequestMoveItem(index, 'up');
                                          }}
                                          title={isReadOnly ? TRIP_READONLY_NOTICE : '向上調換順序'}
                                          className="p-1.5 rounded-full border border-[#E6E1D3] bg-[#FAF8F2] text-[#8A7D70] hover:bg-sage hover:text-white active:scale-90 hover:border-sage shadow-2xs transition-all disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-[#FAF8F2] disabled:hover:text-[#8A7D70] disabled:hover:border-[#E6E1D3]"
                                        >
                                          <ChevronUp size={12} strokeWidth={2.5} />
                                        </button>
                                      )}
                                      {index < currentDayScheduleItems.length - 1 && (
                                        <button
                                          type="button"
                                          disabled={isReadOnly}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            if (isReadOnly) {
                                              showLimitNotice(TRIP_READONLY_NOTICE);
                                              return;
                                            }
                                            handleRequestMoveItem(index, 'down');
                                          }}
                                          title={isReadOnly ? TRIP_READONLY_NOTICE : '向下調換順序'}
                                          className="p-1.5 rounded-full border border-[#E6E1D3] bg-[#FAF8F2] text-[#8A7D70] hover:bg-sage hover:text-white active:scale-90 hover:border-sage shadow-2xs transition-all disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-[#FAF8F2] disabled:hover:text-[#8A7D70] disabled:hover:border-[#E6E1D3]"
                                        >
                                          <ChevronDown size={12} strokeWidth={2.5} />
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        disabled={isReadOnly}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          if (isReadOnly) {
                                            showLimitNotice(TRIP_READONLY_NOTICE);
                                            return;
                                          }
                                          setItemToDelete(item.id);
                                        }}
                                        title={isReadOnly ? TRIP_READONLY_NOTICE : '刪除此項目'}
                                        className="p-1.5 rounded-full border border-[#E6E1D3] bg-[#FAF8F2] text-[#B3A697] hover:text-red-500 hover:bg-red-50 hover:border-red-200 transition-all active:scale-90 shadow-2xs disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-[#FAF8F2] disabled:hover:text-[#B3A697] disabled:hover:border-[#E6E1D3]"
                                      >
                                        <Trash2 size={12} strokeWidth={2.5} />
                                      </button>
                                    </div>
                                </div>
                                {itemIsBackup && (
                                  <div className={`pl-[52px] sm:pl-[56px] pr-[112px] sm:pr-[126px] min-h-[42px] flex items-start ${!isUnassignedLocation ? 'mb-2.5' : ''}`}>
                                    <h3 className="font-sans text-lg sm:text-xl font-black leading-snug break-words tracking-tight text-cocoa">
                                      {item.title}
                                    </h3>
                                  </div>
                                )}
                                {!isUnassignedLocation && (
                                  <div className="pt-2.5 border-t border-[#F2ECE0] flex items-center justify-between gap-2 w-full">
                                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                      <MapPin size={15} className="text-[#4A6F52] flex-shrink-0" />
                                      <span className="font-sans text-[15px] font-black text-[#5A4D41] break-words leading-snug tracking-tight">
                                        {item.location}
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={(e) => { e.stopPropagation(); openMap(item.location); }}
                                      className="inline-flex items-center gap-1 px-3 py-1 bg-[#EEF6F0] hover:bg-sage text-[#3F6347] hover:text-white rounded-full text-xs sm:text-sm font-black border border-[#D3E5D8] transition-colors flex-shrink-0 shadow-2xs font-sans"
                                      title="開啟地圖導航"
                                    >
                                      <Navigation size={12} strokeWidth={2.5} />
                                      <span>導航</span>
                                    </button>
                                  </div>
                                )}
                            </div>
                            {hasLowerContent && (
                              <>
                                <div className="border-t border-dashed border-[#EAE4D4] mx-4" />
                                <div className="bg-[#FAF8F2]/50 p-3 sm:p-4">
                                <div className="space-y-3">
                                    {/* 景點 / 行程相片大圖圖式（顯示在虛線下方） */}
                                    {effectiveImages.length > 0 && (!item.photoPlacement || item.photoPlacement === 'middle') && (
                                        <div 
                                            className="relative w-full rounded-2xl overflow-hidden border-2 border-beige-dark shadow-sm group/photo cursor-pointer bg-gray-100"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setLightboxState({ images: effectiveImages, index: 0 });
                                            }}
                                        >
                                            <img 
                                                src={effectiveImages[0]} 
                                                alt={item.title}
                                                className="w-full h-[224px] object-cover transition-transform duration-500 group-hover/photo:scale-105"
                                                style={{ objectPosition: `center ${item.photoOffsetY ?? 50}%` }}
                                                referrerPolicy="no-referrer"
                                            />
                                            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover/photo:opacity-100 transition-opacity flex items-end justify-between p-3 text-white">
                                                <span className="text-xs font-black drop-shadow-md">點擊查看大圖</span>
                                                <span className="text-[11px] font-bold bg-black/40 backdrop-blur-md px-2 py-0.5 rounded-full drop-shadow-md flex items-center gap-1">
                                                    <Camera size={12} /> {effectiveImages.length > 1 ? `${effectiveImages.length} 張相片` : '相片'}
                                                </span>
                                            </div>
                                            {effectiveImages.length > 1 && (
                                                <div className="absolute bottom-2.5 right-2.5 bg-cocoa/75 backdrop-blur-md text-white text-[10px] font-black px-2.5 py-1 rounded-full shadow-sm flex items-center gap-1 border border-white/20">
                                                    <Camera size={11} />
                                                    <span>1/{effectiveImages.length}</span>
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {/* Flight Details - Transport Component System */}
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
                                            <div className="pt-1 space-y-2" onClick={e => e.stopPropagation()}>
                                                <TransportCard item={transportModel} defaultExpanded={false} />
                                                {baseFlightCost > 0 && (
                                                    <div className="bg-white p-3 rounded-2xl border border-[#EAE4D4] space-y-1">
                                                        <div className="flex justify-between items-center gap-2">
                                                            <div className="flex items-center gap-2 flex-wrap">
                                                                <Plane size={14} className="text-sage"/>
                                                                <span className="text-xs font-bold text-cocoa font-sans">機票費用（每人）</span>
                                                                {itemIsBackup && (
                                                                    <span className="tm-backup-cost-tag">備案・未計入總額</span>
                                                                )}
                                                                {flightFeeEnabled && flightFeePct !== 0 && (
                                                                    <span className="text-[10px] font-bold text-sage bg-sage/10 px-1.5 py-0.5 rounded">
                                                                        {flightFeePct >= 0
                                                                            ? `含手續費 ${formatFeePercentDisplay(flightFeePct)}%`
                                                                            : `含折扣 ${formatFeePercentDisplay(flightFeePct)}%`}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <span className="text-sm font-black text-sage font-sans tabular-nums whitespace-nowrap">
                                                                {flightCurrency} {formatTicketAmount(flightBreakdown.perPersonTotal)}
                                                            </span>
                                                        </div>
                                                        {(!isFlightTwd || flightPeopleCount > 1) && (
                                                            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-bold text-gray-500 font-sans tabular-nums">
                                                                <span>
                                                                    {!isFlightTwd && flightBreakdown.exchangeRate !== null
                                                                        ? `匯率 1 ${flightCurrency} = NT$ ${formatRateDisplay(flightBreakdown.exchangeRate)} · 每人約 NT$ ${(flightBreakdown.perPersonTWD ?? 0).toLocaleString('en-US')}`
                                                                        : flightPeopleCount > 1
                                                                        ? `${flightPeopleCount} 人分攤`
                                                                        : ''}
                                                                </span>
                                                                {flightPeopleCount > 1 && (
                                                                    <span>
                                                                        合計 {flightCurrency} {formatTicketAmount(flightBreakdown.grandTotal)}
                                                                        {!isFlightTwd && flightBreakdown.grandTotalTWD !== null && (
                                                                            <span className="ml-1">(約 NT$ {flightBreakdown.grandTotalTWD.toLocaleString('en-US')})</span>
                                                                        )}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        )}
                                                        {flightBreakdown.missingRate && (
                                                            <div className="text-[11px] font-bold text-amber-700">
                                                                {formatMissingRateWarning(flightCurrency)}
                                                            </div>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        ) : null;
                                    })()}
                                    {item.type === 'stay' && item.stayDetails && stayResolved && (
                                        <div className="bg-purple-50/30 p-3 rounded-2xl border border-purple-100/50 space-y-2">
                                            <div className="flex justify-between items-center border-b border-purple-100/50 pb-2">
                                                <div className="flex items-center gap-2"><Bed size={14} className="text-purple-600"/><span className="text-sm font-black text-cocoa">住宿詳情</span></div>
                                                {stayResolved.nights > 0 && (
                                                  <span className="text-xs font-black text-purple-600 bg-white px-2.5 py-0.5 rounded-full border border-purple-200 font-sans tabular-nums">共 {stayResolved.nights} 晚</span>
                                                )}
                                            </div>
                                            <div className="flex flex-wrap gap-x-4 gap-y-1.5 font-bold text-gray-500">
                                                <div className="flex items-center gap-1.5">
                                                  <Clock size={15} className="text-purple-400 flex-shrink-0"/>
                                                  <span className="text-sm sm:text-[15px]">入住時間:</span>
                                                  <span className="font-sans tabular-nums text-[15px] sm:text-base font-black text-cocoa tracking-tight">{item.checkIn}</span>
                                                </div>
                                                <div className="flex items-center gap-1.5">
                                                  <Clock size={15} className="text-purple-400 flex-shrink-0"/>
                                                  <span className="text-sm sm:text-[15px]">退房時間:</span>
                                                  <span className="font-sans tabular-nums text-[15px] sm:text-base font-black text-cocoa tracking-tight">{item.checkOut}</span>
                                                </div>
                                            </div>
                                            <div className="flex gap-3 mt-1">
                                                {item.meals?.breakfast && <span className="text-[10px] bg-white px-2 py-0.5 rounded-full border border-purple-200 text-purple-400 flex items-center gap-1"><Coffee size={10}/> 早餐</span>}
                                                {item.meals?.dinner && <span className="text-[10px] bg-white px-2 py-0.5 rounded-full border border-purple-200 text-purple-400 flex items-center gap-1"><Utensils size={10}/> 晚餐</span>}
                                            </div>
                                            {!stayResolved.isLegacy && stayResolved.totalAmount !== undefined ? (() => {
                                              const stayCurrency = stayResolved.currency || 'TWD';
                                              const isStayTwd = isTwdCurrency(stayCurrency);
                                              const stayRate = getExchangeRate(stayCurrency, currencies);
                                              const stayFeePct = stayResolved.feeRate * 100;
                                              const stayPeopleCount = stayResolved.participantIds.length + stayResolved.missingParticipantEntries.length;
                                              const staySum = stayResolved.split ? stayResolved.split.sum : stayResolved.totalAmount;
                                              const stayPerPersonTWD = !isStayTwd && stayRate !== null && stayResolved.perPerson !== null ? Math.round(stayResolved.perPerson * stayRate) : null;
                                              const stayTotalTWD = !isStayTwd && stayRate !== null ? Math.round(staySum * stayRate) : null;
                                              return (
                                                <div className="bg-white p-3 rounded-2xl border border-[#EAE4D4] space-y-1">
                                                  <div className="flex justify-between items-center gap-2">
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                      <Bed size={14} className="text-sage"/>
                                                      <span className="text-xs font-bold text-cocoa font-sans">住宿費用（每人）</span>
                                                      {itemIsBackup && (
                                                        <span className="tm-backup-cost-tag">備案・未計入總額</span>
                                                      )}
                                                      {stayResolved.feeEnabled && stayFeePct !== 0 && (
                                                        <span className="text-[10px] font-bold text-sage bg-sage/10 px-1.5 py-0.5 rounded">
                                                          {stayFeePct >= 0
                                                            ? `含手續費 ${formatFeePercentDisplay(stayFeePct)}%`
                                                            : `含折扣 ${formatFeePercentDisplay(stayFeePct)}%`}
                                                        </span>
                                                      )}
                                                    </div>
                                                    <span className="text-sm font-black text-sage font-sans tabular-nums whitespace-nowrap">
                                                      {stayResolved.perPerson !== null ? `${stayCurrency} ${stayResolved.perPerson.toLocaleString()}` : '—'}
                                                    </span>
                                                  </div>
                                                  {(stayResolved.totalAmount > 0 || !isStayTwd) && (
                                                    <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-bold text-gray-500 font-sans tabular-nums">
                                                      <span>
                                                        {!isStayTwd && stayRate !== null && stayPerPersonTWD !== null
                                                          ? `匯率 1 ${stayCurrency} = NT$ ${formatRateDisplay(stayRate)} · 每人約 NT$ ${stayPerPersonTWD.toLocaleString('en-US')}`
                                                          : stayPeopleCount > 0
                                                          ? `${stayPeopleCount} 人分攤 · 原價 ${stayCurrency} ${stayResolved.totalAmount.toLocaleString()}`
                                                          : `原價 ${stayCurrency} ${stayResolved.totalAmount.toLocaleString()}`}
                                                      </span>
                                                      <span>
                                                        合計 {stayCurrency} {formatTicketAmount(staySum)}
                                                        {!isStayTwd && stayTotalTWD !== null && (
                                                          <span className="ml-1">(約 NT$ {stayTotalTWD.toLocaleString('en-US')})</span>
                                                        )}
                                                      </span>
                                                    </div>
                                                  )}
                                                  {!isStayTwd && stayRate === null && stayResolved.totalAmount > 0 && (
                                                    <div className="text-[11px] font-bold text-amber-700">
                                                      {formatMissingRateWarning(stayCurrency)}
                                                    </div>
                                                  )}
                                                </div>
                                              );
                                            })() : Number(item.stayDetails.cost) > 0 ? (() => {
                                              const legacyCurr = item.stayDetails.currency || 'TWD';
                                              const isLegacyTwd = isTwdCurrency(legacyCurr);
                                              const legacyRate = getExchangeRate(legacyCurr, currencies);
                                              const legacyNum = Number(item.stayDetails.cost);
                                              const legacyFeePct = Number(item.stayDetails.serviceFeePercentage) || 0;
                                              const legacyPerPerson = stayResolved.perPerson ?? legacyNum;
                                              const legacyPerPersonTWD = !isLegacyTwd && legacyRate !== null ? Math.round(legacyPerPerson * legacyRate) : null;
                                              return (
                                                <div className="bg-white p-3 rounded-2xl border border-[#EAE4D4] space-y-1">
                                                  <div className="flex justify-between items-center gap-2">
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                      <Bed size={14} className="text-sage"/>
                                                      <span className="text-xs font-bold text-cocoa font-sans">住宿費用（每人）</span>
                                                      {itemIsBackup && (
                                                        <span className="tm-backup-cost-tag">備案・未計入總額</span>
                                                      )}
                                                      {item.stayDetails.hasServiceFee && legacyFeePct !== 0 && (
                                                        <span className="text-[10px] font-bold text-sage bg-sage/10 px-1.5 py-0.5 rounded">
                                                          {legacyFeePct >= 0
                                                            ? `含手續費 ${formatFeePercentDisplay(legacyFeePct)}%`
                                                            : `含折扣 ${formatFeePercentDisplay(legacyFeePct)}%`}
                                                        </span>
                                                      )}
                                                    </div>
                                                    <span className="text-sm font-black text-sage font-sans tabular-nums whitespace-nowrap">
                                                      {legacyCurr} {formatTicketAmount(legacyPerPerson)}
                                                    </span>
                                                  </div>
                                                  {!isLegacyTwd && legacyRate !== null && legacyPerPersonTWD !== null && (
                                                    <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-bold text-gray-500 font-sans tabular-nums">
                                                      <span>匯率 1 {legacyCurr} = NT$ {formatRateDisplay(legacyRate)} · 每人約 NT$ {legacyPerPersonTWD.toLocaleString('en-US')}</span>
                                                    </div>
                                                  )}
                                                  {!isLegacyTwd && legacyRate === null && (
                                                    <div className="text-[11px] font-bold text-amber-700">
                                                      {formatMissingRateWarning(legacyCurr)}
                                                    </div>
                                                  )}
                                                </div>
                                              );
                                            })() : null}
                                        </div>
                                    )}
                                    {/* Transport Details - Transport Component System */}
                                    {item.type === 'transport' && item.transitDetails && (() => {
                                        const transportModel = scheduleItemToTransport(item, members, currencies);
                                        return (
                                            <div className="pt-1" onClick={e => e.stopPropagation()}>
                                                {transportModel ? (
                                                    <TransportCard item={transportModel} defaultExpanded={false} />
                                                ) : (
                                                    <TransitLegChainView legs={item.transitDetails.legs} fare={item.transitDetails.fare} currencies={currencies} />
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
                                            <div className="bg-blue-50/30 p-3.5 sm:p-4 rounded-2xl border border-blue-100/50 space-y-3">
                                                <div className="flex justify-between items-center border-b border-blue-100/50 pb-2">
                                                    <div className="flex items-center gap-2"><Car size={16} className="text-blue-600"/><span className="text-base font-black text-cocoa">{item.carRental.company} - {item.carRental.carModel}</span></div>
                                                </div>
                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                                    <div className="bg-white/80 rounded-xl px-3 py-2 border border-blue-100/70">
                                                        <div className="flex items-center gap-1 text-xs font-bold text-gray-500 mb-0.5">
                                                            <Clock size={13} className="text-blue-400"/>
                                                            <span>取車時間</span>
                                                        </div>
                                                        <div className="text-[15px] sm:text-base font-black text-cocoa font-sans tabular-nums tracking-tight">
                                                            {item.carRental.pickupDate} {item.carRental.pickupTime}
                                                        </div>
                                                    </div>
                                                    <div className="bg-white/80 rounded-xl px-3 py-2 border border-blue-100/70">
                                                        <div className="flex items-center gap-1 text-xs font-bold text-gray-500 mb-0.5">
                                                            <Clock size={13} className="text-blue-400"/>
                                                            <span>還車時間</span>
                                                        </div>
                                                        <div className="text-[15px] sm:text-base font-black text-cocoa font-sans tabular-nums tracking-tight">
                                                            {item.carRental.returnDate} {item.carRental.returnTime}
                                                        </div>
                                                    </div>
                                                    {Number(item.carRental.estimatedFuelCost) > 0 && (() => {
                                                        const fuelCurr = item.carRental.fuelCurrency || rentalCurrency;
                                                        const fuelRate = getExchangeRate(fuelCurr, currencies);
                                                        const fuelNum = Number(item.carRental.estimatedFuelCost);
                                                        return (
                                                            <div className="sm:col-span-2 bg-orange-50/70 rounded-xl px-3 py-2 border border-orange-100 flex items-center justify-between gap-2">
                                                                <div className="flex items-center gap-1.5 text-sm font-bold text-orange-700">
                                                                    <Fuel size={15} className="text-orange-500 flex-shrink-0"/>
                                                                    <span>每人預估油資</span>
                                                                </div>
                                                                <span className="text-[15px] sm:text-base font-black text-orange-700 font-sans tabular-nums tracking-tight text-right">
                                                                    {fuelCurr} {formatTicketAmount(fuelNum)}
                                                                    {!isTwdCurrency(fuelCurr) && fuelRate !== null && (
                                                                        <span className="text-xs font-bold text-orange-600/85 ml-1.5">
                                                                            (約 NT$ {Math.round(fuelNum * fuelRate).toLocaleString('en-US')})
                                                                        </span>
                                                                    )}
                                                                </span>
                                                            </div>
                                                        );
                                                    })()}
                                                </div>
                                                {(() => {
                                                    const activeFeeRates = new Set<number>();
                                                    if (item.carRental.hasServiceFee && baseRental > 0 && baseFeePct !== 0) {
                                                        activeFeeRates.add(baseFeePct);
                                                    }
                                                    item.carRental.expenses?.forEach(exp => {
                                                        const expAmt = Number(exp.amount) || 0;
                                                        const expPct = Number(exp.serviceFeePercentage) || 0;
                                                        if (exp.hasServiceFee && expAmt > 0 && expPct !== 0) {
                                                            activeFeeRates.add(expPct);
                                                        }
                                                    });
                                                    const singleFeePct = activeFeeRates.size === 1 ? Array.from(activeFeeRates)[0] : null;
                                                    const isRentalTwd = isTwdCurrency(rentalCurrency);
                                                    const perPersonRentalTWD = !isRentalTwd && rentalRate !== null ? Math.round(perPersonTotal * rentalRate) : null;
                                                    const grandRentalTWD = !isRentalTwd && rentalRate !== null ? Math.round(grandTotal * rentalRate) : null;
                                                    return (
                                                        <div className="bg-white p-3 rounded-2xl border border-[#EAE4D4] space-y-1.5">
                                                            {(baseRental > 0 || (item.carRental.expenses && item.carRental.expenses.length > 0)) && (
                                                                <div className="space-y-1 pb-1.5 border-b border-dashed border-[#EAE4D4]">
                                                                    <div className="flex justify-between items-center text-xs font-bold text-gray-500 gap-2">
                                                                        <span className="flex items-center gap-1.5 flex-wrap">
                                                                            <span>基本租金（每人）</span>
                                                                            {item.carRental.hasServiceFee && baseFeePct !== 0 && (
                                                                                <span className="text-[10px] font-bold text-sage bg-sage/10 px-1.5 py-0.5 rounded">
                                                                                    {baseFeePct >= 0
                                                                                        ? `含手續費 ${formatFeePercentDisplay(baseFeePct)}%`
                                                                                        : `含折扣 ${formatFeePercentDisplay(baseFeePct)}%`}
                                                                                </span>
                                                                            )}
                                                                        </span>
                                                                        <span className="text-xs font-black text-cocoa font-sans tabular-nums whitespace-nowrap">{rentalCurrency} {formatTicketAmount(baseWithFee)}</span>
                                                                    </div>
                                                                    {item.carRental.expenses?.map((exp, idx) => {
                                                                        const expAmt = Number(exp.amount) || 0;
                                                                        const expFeePct = Number(exp.serviceFeePercentage) || 0;
                                                                        const expTotal = expAmt + (exp.hasServiceFee ? (expAmt * expFeePct / 100) : 0);
                                                                        return (
                                                                            <div key={idx} className="flex justify-between items-center text-xs font-bold text-gray-500 gap-2">
                                                                                <span className="flex items-center gap-1.5 flex-wrap">
                                                                                    <span>• {exp.name}（每人）</span>
                                                                                    {exp.hasServiceFee && expFeePct !== 0 && (
                                                                                        <span className="text-[10px] font-bold text-sage bg-sage/10 px-1.5 py-0.5 rounded">
                                                                                            {expFeePct >= 0
                                                                                                ? `含手續費 ${formatFeePercentDisplay(expFeePct)}%`
                                                                                                : `含折扣 ${formatFeePercentDisplay(expFeePct)}%`}
                                                                                        </span>
                                                                                    )}
                                                                                </span>
                                                                                <span className="text-xs font-black text-cocoa font-sans tabular-nums whitespace-nowrap">{exp.currency || rentalCurrency} {formatTicketAmount(expTotal)}</span>
                                                                            </div>
                                                                        );
                                                                    })}
                                                                </div>
                                                            )}
                                                            <div className="flex justify-between items-center gap-2">
                                                                <div className="flex items-center gap-2 flex-wrap">
                                                                    <Car size={14} className="text-sage"/>
                                                                    <span className="text-xs font-bold text-cocoa font-sans">租車費用（每人）</span>
                                                                    {itemIsBackup && (
                                                                        <span className="tm-backup-cost-tag">備案・未計入總額</span>
                                                                    )}
                                                                    {hasAnyFee && (
                                                                        <span className="text-[10px] font-bold text-sage bg-sage/10 px-1.5 py-0.5 rounded">
                                                                            {singleFeePct !== null
                                                                                ? singleFeePct >= 0
                                                                                    ? `含手續費 ${formatFeePercentDisplay(singleFeePct)}%`
                                                                                    : `含折扣 ${formatFeePercentDisplay(singleFeePct)}%`
                                                                                : '含手續費'}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                <span className="text-sm font-black text-sage font-sans tabular-nums whitespace-nowrap">
                                                                    {rentalCurrency} {formatTicketAmount(perPersonTotal)}
                                                                </span>
                                                            </div>
                                                            {(!isRentalTwd || participantCount > 1) && (perPersonTotal > 0 || grandTotal > 0) && (
                                                                <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-bold text-gray-500 font-sans tabular-nums">
                                                                    <span>
                                                                        {!isRentalTwd && rentalRate !== null && perPersonRentalTWD !== null
                                                                            ? `匯率 1 ${rentalCurrency} = NT$ ${formatRateDisplay(rentalRate)} · 每人約 NT$ ${perPersonRentalTWD.toLocaleString('en-US')}`
                                                                            : participantCount > 1
                                                                            ? `${participantCount} 人分攤`
                                                                            : ''}
                                                                    </span>
                                                                    {participantCount > 1 && (
                                                                        <span>
                                                                            合計 {rentalCurrency} {formatTicketAmount(grandTotal)}
                                                                            {!isRentalTwd && grandRentalTWD !== null && (
                                                                                <span className="ml-1">(約 NT$ {grandRentalTWD.toLocaleString('en-US')})</span>
                                                                            )}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            )}
                                                            {missingWarningCode && (
                                                                <div className="text-[11px] font-bold text-amber-700">
                                                                    {formatMissingRateWarning(missingWarningCode)}
                                                                </div>
                                                            )}
                                                        </div>
                                                    );
                                                })()}
                                            </div>
                                        );
                                    })()}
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
                                            <div className="bg-white p-3 rounded-2xl border border-[#EAE4D4] space-y-1">
                                                <div className="flex justify-between items-center gap-2">
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <Ticket size={14} className="text-sage"/>
                                                        <span className="text-xs font-bold text-cocoa font-sans">{item.type === 'food' ? '餐飲支出（每人）' : '預訂門票（每人）'}</span>
                                                        {itemIsBackup && (
                                                            <span className="tm-backup-cost-tag">備案・未計入總額</span>
                                                        )}
                                                        {item.spotDetails.hasServiceFee && feePct !== 0 && (
                                                            <span className="text-[10px] font-bold text-sage bg-sage/10 px-1.5 py-0.5 rounded">
                                                                {feePct >= 0
                                                                    ? `含手續費 ${formatFeePercentDisplay(feePct)}%`
                                                                    : `含折扣 ${formatFeePercentDisplay(feePct)}%`}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <span className="text-sm font-black text-sage font-sans tabular-nums whitespace-nowrap">
                                                        {spotCurrency} {formatTicketAmount(breakdown.perPersonTotal)}
                                                    </span>
                                                </div>
                                                {(!isSpotTwd || spotPeopleCount > 1) && baseCost > 0 && (
                                                    <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-bold text-gray-500 font-sans tabular-nums">
                                                        <span>
                                                            {!isSpotTwd && breakdown.exchangeRate !== null
                                                                ? `匯率 1 ${spotCurrency} = NT$ ${formatRateDisplay(breakdown.exchangeRate)} · 每人約 NT$ ${(breakdown.perPersonTWD ?? 0).toLocaleString('en-US')}`
                                                                : spotPeopleCount > 1
                                                                ? `${spotPeopleCount} 人分攤`
                                                                : ''}
                                                        </span>
                                                        {spotPeopleCount > 1 && (
                                                            <span>
                                                                合計 {spotCurrency} {formatTicketAmount(breakdown.grandTotal)}
                                                                {!isSpotTwd && breakdown.grandTotalTWD !== null && (
                                                                    <span className="ml-1">(約 NT$ {breakdown.grandTotalTWD.toLocaleString('en-US')})</span>
                                                                )}
                                                            </span>
                                                        )}
                                                    </div>
                                                )}
                                                {baseCost > 0 && breakdown.missingRate && (
                                                    <div className="text-[11px] font-bold text-amber-700">
                                                        {formatMissingRateWarning(spotCurrency)}
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })()}
                                    {item.notes && (
                                        <div className="flex gap-2 items-start bg-yellow-50/50 p-2.5 rounded-xl border border-yellow-100/50 min-w-0 overflow-hidden"><StickyNote size={15} className="text-yellow-500 mt-0.5 flex-shrink-0" /><p className="flex-1 min-w-0 text-[11pt] font-medium text-cocoa font-sans whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">{item.notes}</p></div>
                                    )}
                                    {participantNames && (
                                        <div className="mt-2 pt-2 border-t border-dashed border-[#EAE4D4] flex items-start gap-2"><Users size={12} className="text-gray-400 mt-0.5" /><div className="flex flex-col"><span className="text-[9px] font-black text-gray-400 uppercase font-sans">分攤成員</span><span className="text-xs font-bold text-cocoa font-sans">{participantNames}</span></div></div>
                                    )}

                                    {/* 景點 / 行程相片大圖圖式（顯示在卡片最底部） */}
                                    {effectiveImages.length > 0 && item.photoPlacement === 'bottom' && (
                                        <div 
                                            className="relative w-full rounded-2xl overflow-hidden border-2 border-beige-dark shadow-sm group/photo cursor-pointer bg-gray-100 mt-2"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setLightboxState({ images: effectiveImages, index: 0 });
                                            }}
                                        >
                                            <img 
                                                src={effectiveImages[0]} 
                                                alt={item.title}
                                                className="w-full h-[224px] object-cover transition-transform duration-500 group-hover/photo:scale-105"
                                                style={{ objectPosition: `center ${item.photoOffsetY ?? 50}%` }}
                                                referrerPolicy="no-referrer"
                                            />
                                            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover/photo:opacity-100 transition-opacity flex items-end justify-between p-3 text-white">
                                                <span className="text-xs font-black drop-shadow-md">點擊查看大圖</span>
                                                <span className="text-[11px] font-bold bg-black/40 backdrop-blur-md px-2 py-0.5 rounded-full drop-shadow-md flex items-center gap-1">
                                                    <Camera size={12} /> {effectiveImages.length > 1 ? `${effectiveImages.length} 張相片` : '相片'}
                                                </span>
                                            </div>
                                            {effectiveImages.length > 1 && (
                                                <div className="absolute bottom-2.5 right-2.5 bg-cocoa/75 backdrop-blur-md text-white text-[10px] font-black px-2.5 py-1 rounded-full shadow-sm flex items-center gap-1 border border-white/20">
                                                    <Camera size={11} />
                                                    <span>1/{effectiveImages.length}</span>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            </div>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  )}
               </div>
               <button
                 type="button"
                 disabled={isReadOnly}
                 onClick={() => {
                   if (isReadOnly) {
                     showLimitNotice(TRIP_READONLY_NOTICE);
                     return;
                   }
                   setEditingItem(null);
                   setIsAddModalOpen(true);
                 }}
                 className="fixed right-5 bg-cocoa text-white shadow-hard-sage hover:bg-cocoa/90 active:translate-y-1 active:shadow-none z-[45] flex items-center gap-2 px-4 py-3 rounded-[2rem] border-2 border-cocoa cursor-pointer transition-transform disabled:opacity-45 disabled:cursor-not-allowed disabled:shadow-none disabled:hover:bg-cocoa"
                 style={{ bottom: 'calc(max(0.5rem, env(safe-area-inset-bottom, 0px)) + 4.75rem)' }}
                 title={isReadOnly ? TRIP_READONLY_NOTICE : '新增行程項目'}
               >
                 <Plus size={20} strokeWidth={3} />
                 <span className="font-bold tracking-widest text-base">新增</span>
               </button>
            </div>
          )}
          {activeTab === 'map' && (
            <LazyErrorBoundary title="地圖暫時無法載入">
              <Suspense
                fallback={
                  <div className="py-16 flex flex-col items-center justify-center gap-2 text-center px-6">
                    <MochiAvatar size={64} variant="loading" interactive={false} ariaLabel="載入地圖中" />
                    <p className="text-xs font-black text-[#47634F]">正在開啟旅程地圖...</p>
                  </div>
                }
              >
                <LazyMapView
                  tripDays={tripDays}
                  dates={dates}
                  scheduleItems={scheduleItems}
                  selectedDate={selectedDate}
                  onSelectDate={setSelectedDate}
                  onOpenDaySchedule={() => setActiveTab('schedule')}
                  onUpdateItemLocation={handleUpdateItemLocation}
                  onUpdateItemRoute={handleUpdateItemRoute}
                  onUpdateDayMapStart={handleUpdateDayMapStart}
                  onCreateStation={handleCreateStationFromMap}
                  isReadOnly={isReadOnly}
                />
              </Suspense>
            </LazyErrorBoundary>
          )}
          {activeTab === 'bookings' && (<BookingsView tripId={currentTripId} isReadOnly={isReadOnly} scheduleItems={scheduleItems} onOpenLightbox={(images, index) => setLightboxState({ images, index })} flights={bookingFlights} accommodations={bookingAccommodations} carRentals={bookingCarRentals} tickets={bookingTickets} currencies={currencies} members={members} onAddFlight={handleAddFlight} onUpdateFlight={handleUpdateFlight} onDeleteFlight={handleDeleteFlight} onAddAccommodation={handleAddAccommodation} onUpdateAccommodation={handleUpdateAccommodation} onDeleteAccommodation={handleDeleteAccommodation} onAddCar={handleAddCar} onUpdateCar={handleUpdateCar} onDeleteCar={handleDeleteCar} onAddTicket={handleAddTicket} onUpdateTicket={handleUpdateTicket} onDeleteTicket={handleDeleteTicket} />)}
          {activeTab === 'expense' && (<ExpensesView tripId={currentTripId} isReadOnly={isReadOnly} onOpenLightbox={(images, index) => setLightboxState({ images, index })} expenses={expenses} members={members} currencies={currencies} onAdd={handleAddExpense} onUpdate={handleUpdateExpense} onDelete={handleDeleteExpense} onShowToast={(m, t) => { if (t === 'error') showLimitNotice(m); }} highlightId={highlightExpenseId} />)}
          {activeTab === 'journal' && (<JournalView journals={journals} members={members} onAdd={handleAddJournal} onUpdate={handleUpdateJournal} onDelete={handleDeleteJournal} tripId={currentTripId} isReadOnly={isReadOnly} />)}
          {activeTab === 'planning' && (
            <PlanningView 
              lists={planningLists} 
              members={members} 
              tripId={currentTripId}
              isReadOnly={isReadOnly}
              onAdd={handleAddPlanning} 
              onToggle={handleTogglePlanning} 
              onUpdate={handleUpdatePlanning} 
              onDelete={handleDeletePlanning}
              onAddDocument={handleAddDocument}
              onUpdateDocument={handleUpdateDocument}
              onDeleteDocument={handleDeleteDocument}
            />
          )}
          {activeTab === 'members' && (
            <MembersView
              members={members}
              scheduleItems={scheduleItems}
              expenses={expenses}
              currencies={currencies}
              isReadOnly={isReadOnly}
              onAdd={handleAddMember}
              onUpdate={handleUpdateMember}
              onDelete={handleDeleteMember}
              onJumpToSchedule={handleJumpToSchedule}
              onJumpToExpense={handleJumpToExpense}
              onOpenPotentialModal={() => setIsPotentialModalOpen(true)}
              onOpenAccessModal={() => setIsAccessModalOpen(true)}
              accessMemberCount={accessMemberCount}
              accessMaxMembers={accessMaxMembers}
              canManageAccess={canManageTripAccess}
            />
          )}
        </main>
        
        {/* Global Trip Modals (Available across all tabs) */}
        <AddScheduleModal 
          isOpen={isAddModalOpen} 
          onClose={() => setIsAddModalOpen(false)} 
          onSave={handleSaveItem} 
          onDelete={(id) => confirmDeleteTripItem(id)}
          initialData={editingItem} 
          currencies={currencies} 
          members={members} 
          currentDate={selectedDate} 
          tripId={currentTripId}
          isReadOnly={isReadOnly}
          imageSources={imageSources}
          sourcesLoaded={sourcesLoaded}
          allScheduleItems={scheduleItems}
        />
        <ScheduleDetailModal 
          isOpen={!!viewingItem} 
          onClose={() => setViewingItem(null)} 
          item={viewingItem} 
          isReadOnly={isReadOnly}
          imageSources={imageSources}
          onEdit={() => { if(viewingItem && !isReadOnly) { setViewingItem(null); handleEditClick(viewingItem); } }} 
          onDelete={(item) => {
            if (isReadOnly) return;
            setViewingItem(null);
            setItemToDelete(item.id);
          }}
          currencies={currencies} 
          members={members} 
        />
        {(() => {
          const deleteRefCount = itemToDelete
            ? countReferencesToSource({
                scheduleItems,
                src: 'schedule',
                fromId: itemToDelete,
              })
            : 0;
          return (
            <DeleteItemConfirmModal
              isOpen={!!itemToDelete}
              onClose={() => setItemToDelete(null)}
              onConfirm={confirmDeleteItem}
              title={scheduleItems.find(i => i.id === itemToDelete)?.title || '此項目'}
              warningMessage={
                deleteRefCount > 0
                  ? `有 ${deleteRefCount} 張行程卡共用了這份資料的照片，刪除後那些卡片會失去這些照片。`
                  : undefined
              }
              confirmLabel={deleteRefCount > 0 ? '仍要刪除' : '刪除'}
            />
          );
        })()}
        <PotentialExpensesModal isOpen={isPotentialModalOpen} onClose={() => setIsPotentialModalOpen(false)} items={scheduleItems} currencies={currencies} members={members} onJumpToSchedule={handleJumpToSchedule} />
        <EditDayDetailsModal 
          isOpen={isEditDayModalOpen} 
          onClose={() => setIsEditDayModalOpen(false)} 
          onConfirm={handleUpdateDayDetails} 
          initialDate={selectedDate} 
          initialLocation={currentLocation} 
          initialFruit={currentFruit} 
          existingTripDays={tripDays}
          isReadOnly={isReadOnly}
        />
        <DeleteDayConfirmModal isOpen={isDeleteDayModalOpen} onClose={() => setIsDeleteDayModalOpen(false)} onConfirm={confirmDeleteDay} date={selectedDate} />
        <TripSettingsModal 
          isOpen={isSettingsModalOpen} 
          onClose={() => setIsSettingsModalOpen(false)} 
          currencies={currencies} 
          onAddCurrency={addCurrency} 
          onRemoveCurrency={removeCurrency} 
          onDuplicate={handleOpenBackupModal}
          tripId={currentTripId}
          tripName={currentTripName}
          onRenameTrip={handleRenameTrip}
          tripDays={tripDays}
          scheduleItems={scheduleItems}
          bookingFlights={bookingFlights}
          bookingAccommodations={bookingAccommodations}
          bookingCarRentals={bookingCarRentals}
          bookingTickets={bookingTickets}
          expenses={expenses}
          members={members}
          pocketItems={pocketItems}
          planningLists={planningLists}
          onCheckAppUpdate={() => pwaUpdate.checkForUpdates(true, { manual: true })}
          hasAppUpdate={pwaUpdate.hasUpdate}
          onApplyAppUpdate={pwaUpdate.applyUpdate}
          currentUserUid={userProfile?.uid || firebaseUser?.uid}
          currentUserEmail={userProfile?.email || firebaseUser?.email || undefined}
          onSignOut={signOutUser}
          isReadOnly={isReadOnly}
          readOnlyReasonTitle={readOnlyReason?.title}
          onOpenAccessModal={() => {
            setIsSettingsModalOpen(false);
            setIsAccessModalOpen(true);
          }}
          canManageAccess={canManageTripAccess}
          showPunch={showPunch}
          onToggleShowPunch={handleToggleShowPunch}
        />
        <ShareTripModal
          isOpen={isShareTripModalOpen}
          onClose={() => setIsShareTripModalOpen(false)}
          tripName={currentTripName}
          dates={dates}
          selectedDate={selectedDate}
          scheduleItems={scheduleItems}
        />
        <BackupConfirmModal
          isOpen={isBackupConfirmOpen}
          onClose={() => {
            if (!isBackingUp) {
              setIsBackupConfirmOpen(false);
              setBackupCreatedCode(null);
              setBackupError(null);
            }
          }}
          onConfirm={executeBackupTrip}
          tripName={currentTripName}
          isProcessing={isBackingUp}
          progress={backupProgress}
          createdTripCode={backupCreatedCode}
          errorMessage={backupError}
          onOpenCopiedTrip={(code) => {
            setIsBackupConfirmOpen(false);
            setBackupCreatedCode(null);
            void openTripWithVerification(code, `${currentTripName} (副本)`);
          }}
        />
        <SwapDaysConfirmModal 
          isOpen={!!pendingSwapDays} 
          onClose={handleCancelSwapDays} 
          onConfirm={handleConfirmSwapDays} 
          fromIndex={pendingSwapDays?.idx1 ?? null} 
          toIndex={pendingSwapDays?.idx2 ?? null} 
          tripDays={tripDays} 
          scheduleItems={scheduleItems} 
          dates={dates} 
        />
        <MoveItemConfirmModal
          isOpen={!!pendingMoveItem}
          onClose={handleCancelMoveItem}
          onConfirm={handleConfirmMoveItem}
          direction={pendingMoveItem?.direction || 'up'}
          currentItem={pendingMoveItem?.currentItem || null}
          targetItem={pendingMoveItem?.targetItem || null}
        />
        <CopyItemConfirmModal
          isOpen={!!pendingCopyItem}
          onClose={handleCancelCopyItem}
          onConfirm={handleConfirmCopyItem}
          item={pendingCopyItem}
          dates={dates}
        />
        {copyItemFeedback && (
          <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[65] bg-sage text-white text-xs font-black px-4 py-2.5 rounded-full shadow-lg border-2 border-white flex items-center gap-2 animate-fade-in whitespace-nowrap max-w-[90vw] truncate">
            <Copy size={14} strokeWidth={2.5} className="flex-shrink-0" />
            <span className="truncate">{copyItemFeedback}</span>
          </div>
        )}
        <PocketPlacesModal 
          isOpen={isPocketModalOpen} 
          onClose={() => setIsPocketModalOpen(false)} 
          initialTab={pocketInitialTab}
          tripId={currentTripId}
          pocketItems={pocketItems}
          tripDays={tripDays}
          onAddItem={handleAddPocketItem}
          onUpdateItem={handleUpdatePocketItem}
          onDeleteItem={handleDeletePocketItem}
          onAddToSchedule={handleAddToScheduleFromPocket}
          isReadOnly={isReadOnly}
        />
        <DayTipModal
          isOpen={isDayTipModalOpen}
          onClose={() => setIsDayTipModalOpen(false)}
          day={currentDayObj || null}
          dayNum={currentDayNumber}
          onSaveDayTip={handleSaveDayTip}
          onOpenTipsCenter={() => {
            setIsDayTipModalOpen(false);
            setTipsCenterInitialTab('daily');
            setIsTipsCenterOpen(true);
          }}
          onOpenLightbox={(images, index) => setLightboxState({ images, index })}
          isReadOnly={isReadOnly}
        />
        <TripTipsCenterModal
          isOpen={isTipsCenterOpen}
          onClose={() => setIsTipsCenterOpen(false)}
          tripDays={tripDays}
          tripTips={tripTips}
          onUpdateTripTips={handleUpdateTripTips}
          onUpdateDayTip={handleSaveDayTip}
          onOpenLightbox={(images, index) => setLightboxState({ images, index })}
          initialTab={tipsCenterInitialTab}
          isReadOnly={isReadOnly}
        />
        <DeleteTipConfirmModal
          isOpen={!!dayTipToDeleteDate}
          onClose={() => setDayTipToDeleteDate(null)}
          onConfirm={() => {
            if (!isReadOnly && dayTipToDeleteDate) {
              handleSaveDayTip(dayTipToDeleteDate, '', '', []);
              setDayTipToDeleteDate(null);
            }
          }}
          title={`Day ${currentDayNumber} (${currentDayObj?.location || '當日'}) 旅遊 TIP`}
          subtitle="確定要清空今天的所有備忘筆記與相片嗎？"
          zIndex="z-[80]"
        />
        {limitNotice && (
          <div
            role="alert"
            className={`fixed bottom-24 left-1/2 -translate-x-1/2 z-[250] text-white text-xs font-black px-4 py-2.5 rounded-full shadow-lg border-2 border-white flex items-center gap-2 animate-fade-in whitespace-nowrap max-w-[90vw] truncate ${
              limitNotice.tone === 'success' ? 'bg-[#2D4A3A]' : 'bg-[#8A2A2A]'
            }`}
          >
            <AlertCircle size={14} strokeWidth={2.5} className="flex-shrink-0" />
            <span className="truncate">{limitNotice.message}</span>
          </div>
        )}
        <TripAccessModal
          isOpen={isAccessModalOpen}
          onClose={() => setIsAccessModalOpen(false)}
          tripId={currentTripId}
          tripName={currentTripName}
          tripMeta={currentTripMeta}
          currentUid={currentUserUid}
          isSuperAdmin={isSuperAdmin}
          isReadOnly={isReadOnly}
          dayCount={tripDays.length}
          onMembershipChanged={() => {
            if (!currentTripId) return;
            fetchTripSummaryByCode(currentTripId)
              .then((freshSummary) => {
                setCurrentTripMeta(extractTripMeta(freshSummary));
              })
              .catch(() => {});
          }}
        />

        <BottomNav activeTab={activeTab} setTab={setActiveTab} />
        {lightboxState && (
          <Lightbox
            images={lightboxState.images}
            initialIndex={lightboxState.index}
            onClose={() => setLightboxState(null)}
          />
        )}
      </div>
    </div>
  );
}

export default function App() {
  const { authGateState } = useAuth();
  const pwaUpdate = usePWAUpdate();

  let screen: React.ReactNode;
  if (authGateState === 'loading') {
    screen = <AuthLoadingScreen />;
  } else if (authGateState === 'unauthenticated') {
    screen = <LoginRegisterScreen />;
  } else if (authGateState === 'pending') {
    screen = <PendingApprovalScreen />;
  } else if (authGateState === 'disabled') {
    screen = <DisabledOrClosedScreen variant="disabled" />;
  } else if (authGateState === 'signup-closed') {
    screen = <DisabledOrClosedScreen variant="signup-closed" />;
  } else if (authGateState === 'error') {
    screen = <AuthErrorScreen />;
  } else {
    screen = <AuthenticatedApp pwaUpdate={pwaUpdate} />;
  }

  return (
    <>
      {screen}
      <PWAUpdateBanner
        visible={pwaUpdate.showBanner}
        isUpdating={pwaUpdate.isUpdating}
        onUpdate={pwaUpdate.applyUpdate}
        onDismiss={pwaUpdate.dismissUpdate}
      />
    </>
  );
}

