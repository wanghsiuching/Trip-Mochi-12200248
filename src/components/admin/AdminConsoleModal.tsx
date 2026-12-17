import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  KeyRound,
  Lock,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Sliders,
  Trash2,
  Unlock,
  UserCheck,
  Users,
  X,
  Briefcase,
} from 'lucide-react';
import type { AppConfig, TripInvite, UserProfile, UserStatus } from '../../../types';
import {
  ADMIN_PAGE_SIZE,
  ADMIN_USERS_PAGE_SIZE,
  assignAdminTripOwner,
  batchDeleteAdminUsers,
  batchUpdateAdminUserStatus,
  deleteAdminInvite,
  fetchAdminAllUsersInTimeRange,
  fetchAdminAppConfig,
  fetchAdminInvitesPage,
  fetchAdminTripById,
  fetchAdminTripsPage,
  fetchAdminUserActivitySummary,
  fetchAdminUserByUid,
  fetchAdminUserContactsByUids,
  fetchAdminUserDaySummaries,
  fetchAdminUserHourSummaries,
  fetchAdminUserUsageStats,
  fetchAdminUsersByLastActivePage,
  fetchAdminUsersByTimeRangePage,
  fetchAdminUsersPage,
  fetchAdminUsersSummary,
  FirestoreIndexRequiredError,
  isFirestoreIndexError,
  saveAdminAppConfig,
  toggleAdminInviteActive,
  updateAdminTripLimits,
  updateAdminUser,
  type AdminInviteFilter,
  type AdminUserActivitySummary,
  type AdminUserContact,
  type AdminUserDaySummary,
  type AdminUserFilter,
  type AdminUserHourSummary,
  type AdminUsersSummary,
  type LastActiveFilter,
  type MissingFirestoreIndex,
} from '../../services/adminService';
import { ADMIN_UID } from '../../constants/admin';
import {
  filterAdminTrips,
  formatDateInputValue,
  parseDateInputToEndOfDay,
  type AdminTripFilter,
  type AdminTripSummary,
} from '../../utils/adminHelpers';
import {
  buildBatchPreview,
  computeBatchTripsSummary,
  formatAdminDateLabel,
  formatAdminDateSubLabel,
  formatBatchResultMessage,
  formatLocalDateKey,
  getLocalDayRange,
  getLocalHourRange,
  getRecentLocalDateKeys,
  getUserLocalDateKey,
  groupUsersByLocalHour,
  HOURLY_SPLIT_THRESHOLD,
  MAX_ADMIN_GROUP_LOAD_ALL,
  sanitizeBatchTargetUids,
  type BatchActionKind,
} from '../../utils/adminUserGroups';
import { DEFAULT_APP_CONFIG, isTripExpired } from '../../utils/tripLimits';
import { AdminBatchConfirmModal } from './AdminBatchConfirmModal';
import { AdminUserCard, USER_STATUS_LABEL, type UserUsagePanelState } from './AdminUserCard';

export const SIGNUP_SPIKE_THRESHOLD = 20;
export const ACTIVE_DAYS = 7;
export const IDLE_DAYS = 30;
const INITIAL_DAYS_LOOKBACK = 14;

type UsersViewMode = 'created' | 'last_active';

export interface AdminConsoleModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUid: string;
}

type AdminTab = 'users' | 'trips' | 'invites' | 'config';

interface UsersBucketState {
  items: UserProfile[];
  cursor: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
  loading: boolean;
  loadingAll: boolean;
  loaded: boolean;
}

const EMPTY_BUCKET: UsersBucketState = {
  items: [],
  cursor: null,
  hasMore: false,
  loading: false,
  loadingAll: false,
  loaded: false,
};

interface IndeterminateCheckboxProps {
  checked: boolean;
  indeterminate: boolean;
  disabled?: boolean;
  ariaLabel: string;
  title?: string;
  onChange: () => void;
}

const IndeterminateCheckbox: React.FC<IndeterminateCheckboxProps> = ({
  checked,
  indeterminate,
  disabled,
  ariaLabel,
  title,
  onChange,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.indeterminate = indeterminate && !checked;
    }
  }, [indeterminate, checked]);
  return (
    <input
      ref={inputRef}
      type="checkbox"
      checked={checked}
      disabled={disabled}
      aria-label={ariaLabel}
      title={title}
      onClick={(e) => e.stopPropagation()}
      onChange={onChange}
      className="w-4 h-4 rounded border-[#C9BC9F] text-[#2D4A3A] focus:ring-[#2D4A3A] cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed flex-shrink-0"
    />
  );
};

export const AdminConsoleModal: React.FC<AdminConsoleModalProps> = ({
  isOpen,
  onClose,
  currentUid,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('users');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [missingIndexes, setMissingIndexes] = useState<MissingFirestoreIndex[]>([]);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Users tab state
  const [usersViewMode, setUsersViewMode] = useState<UsersViewMode>('created');
  const [userFilter, setUserFilter] = useState<AdminUserFilter>('all');
  const [usersSummary, setUsersSummary] = useState<AdminUsersSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [activitySummary, setActivitySummary] = useState<AdminUserActivitySummary | null>(null);
  const [activitySummaryLoading, setActivitySummaryLoading] = useState(false);
  const [daysLookback, setDaysLookback] = useState<number>(INITIAL_DAYS_LOOKBACK);
  const [daySummaries, setDaySummaries] = useState<AdminUserDaySummary[]>([]);
  const [daySummariesLoading, setDaySummariesLoading] = useState(false);
  const [usersLoaded, setUsersLoaded] = useState(false);
  const [expandedDateKeys, setExpandedDateKeys] = useState<Record<string, boolean>>({});
  const [dayBuckets, setDayBuckets] = useState<Record<string, UsersBucketState>>({});
  const [hourlyModeDays, setHourlyModeDays] = useState<Record<string, boolean>>({});
  const [hourSummariesMap, setHourSummariesMap] = useState<Record<string, AdminUserHourSummary[]>>({});
  const [hourSummariesLoading, setHourSummariesLoading] = useState<Record<string, boolean>>({});
  const [expandedHours, setExpandedHours] = useState<Record<string, boolean>>({});
  const [hourBuckets, setHourBuckets] = useState<Record<string, UsersBucketState>>({});

  // Last-active view mode state
  const [lastActiveFilter, setLastActiveFilter] = useState<LastActiveFilter>('recent');
  const [lastActiveBucket, setLastActiveBucket] = useState<UsersBucketState>(EMPTY_BUCKET);
  const lastActiveReqIdRef = useRef(0);

  // Per-user usage stats cache (lazy loaded when clicking 使用狀況)
  const [usageStatsMap, setUsageStatsMap] = useState<Record<string, UserUsagePanelState>>({});
  const usageStatsMapRef = useRef<Record<string, UserUsagePanelState>>({});
  useEffect(() => {
    usageStatsMapRef.current = usageStatsMap;
  }, [usageStatsMap]);

  // Optional UID lookup & on-demand legacy status list (for users missing createdAt)
  const [uidSearchInput, setUidSearchInput] = useState('');
  const [uidSearchLoading, setUidSearchLoading] = useState(false);
  const [uidSearchResult, setUidSearchResult] = useState<UserProfile | null | undefined>(undefined);
  const [legacyShown, setLegacyShown] = useState(false);
  const [legacyUsers, setLegacyUsers] = useState<UserProfile[]>([]);
  const [legacyCursor, setLegacyCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [legacyHasMore, setLegacyHasMore] = useState(false);
  const [legacyLoading, setLegacyLoading] = useState(false);

  // Batch selection & execution
  const [usersByUid, setUsersByUid] = useState<Record<string, UserProfile>>({});
  const [selectedUids, setSelectedUids] = useState<Set<string>>(() => new Set());
  const [batchConfirmState, setBatchConfirmState] = useState<{
    action: BatchActionKind;
    targetUids: string[];
    skippedActiveCount: number;
  } | null>(null);
  const [batchExecuting, setBatchExecuting] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ completed: number; total: number } | null>(null);
  const [batchResultBanner, setBatchResultBanner] = useState<{
    message: string;
    failed: string[];
  } | null>(null);

  const [quotaDrafts, setQuotaDrafts] = useState<Record<string, string>>({});
  const [tripsCreatedDrafts, setTripsCreatedDrafts] = useState<Record<string, string>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [savingUserUid, setSavingUserUid] = useState<string | null>(null);

  const users = useMemo(() => Object.values(usersByUid), [usersByUid]);

  // Trips tab state
  const [tripFilter, setTripFilter] = useState<AdminTripFilter>('all');
  const [trips, setTrips] = useState<AdminTripSummary[]>([]);
  const [tripsCursor, setTripsCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [tripsHasMore, setTripsHasMore] = useState(false);
  const [tripsLoading, setTripsLoading] = useState(false);
  const [tripsLoaded, setTripsLoaded] = useState(false);
  const [ownerContacts, setOwnerContacts] = useState<Record<string, AdminUserContact>>({});
  const [ownerContactsLoading, setOwnerContactsLoading] = useState(false);
  const [tripSearchCode, setTripSearchCode] = useState('');
  const [isTripSearchMode, setIsTripSearchMode] = useState(false);
  const [editingTripId, setEditingTripId] = useState<string | null>(null);
  const [limitMaxDaysInput, setLimitMaxDaysInput] = useState<string>('14');
  const [limitMaxMembersInput, setLimitMaxMembersInput] = useState<string>('10');
  const [limitExpiresDate, setLimitExpiresDate] = useState<string>('');
  const [limitLocked, setLimitLocked] = useState<boolean>(false);
  const [assignOwnerUid, setAssignOwnerUid] = useState<string>('');
  const [keepExistingMembers, setKeepExistingMembers] = useState<boolean>(true);
  const [savingTripId, setSavingTripId] = useState<string | null>(null);

  // Invites tab state
  const [inviteFilter, setInviteFilter] = useState<AdminInviteFilter>('all');
  const [invites, setInvites] = useState<TripInvite[]>([]);
  const [invitesCursor, setInvitesCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [invitesHasMore, setInvitesHasMore] = useState(false);
  const [invitesLoading, setInvitesLoading] = useState(false);
  const [invitesLoaded, setInvitesLoaded] = useState(false);
  const [busyInviteCode, setBusyInviteCode] = useState<string | null>(null);
  const [confirmDeleteInviteCode, setConfirmDeleteInviteCode] = useState<string | null>(null);

  // Config tab state
  const [appConfig, setAppConfig] = useState<AppConfig>({ ...DEFAULT_APP_CONFIG });
  const [configInputs, setConfigInputs] = useState({
    defaultTripQuota: String(DEFAULT_APP_CONFIG.defaultTripQuota),
    defaultMaxDays: String(DEFAULT_APP_CONFIG.defaultMaxDays),
    defaultMaxMembers: String(DEFAULT_APP_CONFIG.defaultMaxMembers),
    defaultValidDays: String(DEFAULT_APP_CONFIG.defaultValidDays),
  });
  const [configLoading, setConfigLoading] = useState(false);
  const [configLoaded, setConfigLoaded] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);

  const isMountedRef = useRef(true);
  const autoTriggeredTabsRef = useRef<Record<AdminTab, boolean>>({
    users: false,
    trips: false,
    invites: false,
    config: false,
  });
  const usersReqIdRef = useRef(0);
  const tripsReqIdRef = useRef(0);
  const invitesReqIdRef = useRef(0);
  const configReqIdRef = useRef(0);
  const resolvedOwnerContactsRef = useRef<Record<string, AdminUserContact>>({});

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Seed owner contacts cache from loaded users (0 extra Firestore reads)
  useEffect(() => {
    if (users.length === 0) return;
    let changed = false;
    for (const u of users) {
      const existing = resolvedOwnerContactsRef.current[u.uid];
      if (!existing || existing.email !== u.email || existing.displayName !== u.displayName) {
        resolvedOwnerContactsRef.current[u.uid] = {
          uid: u.uid,
          email: u.email,
          displayName: u.displayName,
        };
        changed = true;
      }
    }
    if (changed) {
      setOwnerContacts({ ...resolvedOwnerContactsRef.current });
    }
  }, [users]);

  // Resolve missing owner emails for visible trips (1 read per unique unknown owner UID)
  useEffect(() => {
    if (!isOpen || activeTab !== 'trips' || trips.length === 0) return;
    const missingUids = Array.from(
      new Set<string>(
        trips
          .map((t) => t.ownerUid)
          .filter((uid): uid is string => Boolean(uid && !resolvedOwnerContactsRef.current[uid]))
      )
    );
    if (missingUids.length === 0) return;

    let cancelled = false;
    setOwnerContactsLoading(true);
    fetchAdminUserContactsByUids(missingUids)
      .then((fetched) => {
        if (cancelled || !isMountedRef.current) return;
        for (const [uid, contact] of Object.entries(fetched)) {
          resolvedOwnerContactsRef.current[uid] = contact;
        }
        setOwnerContacts({ ...resolvedOwnerContactsRef.current });
      })
      .finally(() => {
        if (!cancelled && isMountedRef.current) {
          setOwnerContactsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, activeTab, trips]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 2800);
  }, []);

  const handleCopy = useCallback((text: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedId(text);
      setTimeout(() => {
        setCopiedId((prev) => (prev === text ? null : prev));
      }, 1800);
    });
  }, []);

  const registerLoadedUsers = useCallback((items: UserProfile[], overwriteExisting = false) => {
    if (items.length === 0) return;
    setUsersByUid((prev) => {
      const next = { ...prev };
      for (const u of items) {
        next[u.uid] = u;
      }
      return next;
    });
    setQuotaDrafts((prev) => {
      const next = { ...prev };
      for (const u of items) {
        if (overwriteExisting || next[u.uid] === undefined) {
          next[u.uid] = String(u.tripQuota);
        }
      }
      return next;
    });
    setTripsCreatedDrafts((prev) => {
      const next = { ...prev };
      for (const u of items) {
        if (overwriteExisting || next[u.uid] === undefined) {
          next[u.uid] = String(u.tripsCreated);
        }
      }
      return next;
    });
    setNoteDrafts((prev) => {
      const next = { ...prev };
      for (const u of items) {
        if (overwriteExisting || next[u.uid] === undefined) {
          next[u.uid] = u.note || '';
        }
      }
      return next;
    });
  }, []);

  const loadDayUsersPage = useCallback(
    async (
      dateKey: string,
      filter: AdminUserFilter,
      append = false,
      cursor: QueryDocumentSnapshot<DocumentData> | null = null
    ) => {
      setDayBuckets((prev) => {
        const cur = prev[dateKey] ?? EMPTY_BUCKET;
        return {
          ...prev,
          [dateKey]: { ...cur, loading: true },
        };
      });
      try {
        const { start, end } = getLocalDayRange(dateKey);
        const res = await fetchAdminUsersByTimeRangePage({
          start,
          end,
          filter,
          cursor: append ? cursor : null,
          pageSize: ADMIN_USERS_PAGE_SIZE,
        });
        if (!isMountedRef.current) return;
        registerLoadedUsers(res.items, !append);
        setDayBuckets((prev) => {
          const cur = prev[dateKey] ?? EMPTY_BUCKET;
          const merged = append ? [...cur.items, ...res.items] : res.items;
          return {
            ...prev,
            [dateKey]: {
              items: merged,
              cursor: res.lastDoc,
              hasMore: res.hasMore,
              loading: false,
              loadingAll: false,
              loaded: true,
            },
          };
        });
      } catch (err) {
        if (!isMountedRef.current) return;
        setErrorMsg(err instanceof Error ? err.message : '讀取該日帳號失敗');
        setDayBuckets((prev) => {
          const cur = prev[dateKey] ?? EMPTY_BUCKET;
          return {
            ...prev,
            [dateKey]: { ...cur, loading: false },
          };
        });
      }
    },
    [registerLoadedUsers]
  );

  const loadHourUsersPage = useCallback(
    async (
      dateKey: string,
      hour: number,
      filter: AdminUserFilter,
      append = false,
      cursor: QueryDocumentSnapshot<DocumentData> | null = null
    ) => {
      const hKey = `${dateKey}_${hour}`;
      setHourBuckets((prev) => {
        const cur = prev[hKey] ?? EMPTY_BUCKET;
        return {
          ...prev,
          [hKey]: { ...cur, loading: true },
        };
      });
      try {
        const { start, end } = getLocalHourRange(dateKey, hour);
        const res = await fetchAdminUsersByTimeRangePage({
          start,
          end,
          filter,
          cursor: append ? cursor : null,
          pageSize: ADMIN_USERS_PAGE_SIZE,
        });
        if (!isMountedRef.current) return;
        registerLoadedUsers(res.items, !append);
        setHourBuckets((prev) => {
          const cur = prev[hKey] ?? EMPTY_BUCKET;
          const merged = append ? [...cur.items, ...res.items] : res.items;
          return {
            ...prev,
            [hKey]: {
              items: merged,
              cursor: res.lastDoc,
              hasMore: res.hasMore,
              loading: false,
              loadingAll: false,
              loaded: true,
            },
          };
        });
      } catch (err) {
        if (!isMountedRef.current) return;
        setErrorMsg(err instanceof Error ? err.message : '讀取該小時帳號失敗');
        setHourBuckets((prev) => {
          const cur = prev[hKey] ?? EMPTY_BUCKET;
          return {
            ...prev,
            [hKey]: { ...cur, loading: false },
          };
        });
      }
    },
    [registerLoadedUsers]
  );

  const mergeMissingIndexes = useCallback((incoming: MissingFirestoreIndex[] | undefined) => {
    if (!incoming || incoming.length === 0) return;
    setMissingIndexes((prev) => {
      const map = new Map<string, MissingFirestoreIndex>();
      for (const item of prev) map.set(item.url || item.label, item);
      for (const item of incoming) map.set(item.url || item.label, item);
      return Array.from(map.values());
    });
  }, []);

  const handleAdminQueryError = useCallback(
    (err: unknown, fallbackLabel: string, fallbackMessage: string) => {
      if (isFirestoreIndexError(err)) {
        const url = err instanceof FirestoreIndexRequiredError ? err.indexUrl : null;
        mergeMissingIndexes([{ label: fallbackLabel, url }]);
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : fallbackMessage);
    },
    [mergeMissingIndexes]
  );

  const loadActivitySummary = useCallback(async () => {
    setActivitySummaryLoading(true);
    try {
      const res = await fetchAdminUserActivitySummary(ACTIVE_DAYS, IDLE_DAYS, new Date());
      if (!isMountedRef.current) return;
      setActivitySummary(res);
      if (res.missingIndexes && res.missingIndexes.length > 0) {
        mergeMissingIndexes(res.missingIndexes);
      } else if (res.indexWarning) {
        mergeMissingIndexes([{ label: '活躍與閒置統計索引', url: null }]);
      }
    } catch (err) {
      if (!isMountedRef.current) return;
      handleAdminQueryError(err, '活躍與閒置統計索引', '讀取活躍與閒置統計失敗');
    } finally {
      if (isMountedRef.current) {
        setActivitySummaryLoading(false);
      }
    }
  }, [handleAdminQueryError, mergeMissingIndexes]);

  const loadLastActiveUsersPage = useCallback(
    async (
      filter: LastActiveFilter,
      append = false,
      cursor: QueryDocumentSnapshot<DocumentData> | null = null
    ) => {
      const reqId = ++lastActiveReqIdRef.current;
      setLastActiveBucket((prev) => ({
        ...(append ? prev : EMPTY_BUCKET),
        loading: true,
      }));
      if (!append) setErrorMsg(null);
      try {
        const res = await fetchAdminUsersByLastActivePage({
          filter,
          activeDays: ACTIVE_DAYS,
          idleDays: IDLE_DAYS,
          cursor: append ? cursor : null,
          pageSize: ADMIN_USERS_PAGE_SIZE,
        });
        if (!isMountedRef.current || reqId !== lastActiveReqIdRef.current) return;
        registerLoadedUsers(res.items, !append);
        setLastActiveBucket((prev) => {
          const merged = append ? [...prev.items, ...res.items] : res.items;
          return {
            items: merged,
            cursor: res.lastDoc,
            hasMore: res.hasMore,
            loading: false,
            loadingAll: false,
            loaded: true,
          };
        });
      } catch (err) {
        if (!isMountedRef.current || reqId !== lastActiveReqIdRef.current) return;
        handleAdminQueryError(
          err,
          filter === 'never_created'
            ? '從未建立行程清單（status + tripsCreated + createdAt）'
            : '最後使用清單（status + lastActiveAt）',
          '讀取最後使用清單失敗'
        );
        setLastActiveBucket((prev) => ({ ...prev, loading: false, loaded: true }));
      }
    },
    [handleAdminQueryError, registerLoadedUsers]
  );

  const handleFetchUsageStats = useCallback(async (uid: string, forceRefresh = false) => {
    const existing = usageStatsMapRef.current[uid];
    if (!forceRefresh && (existing?.stats || existing?.loading)) {
      return;
    }
    setUsageStatsMap((prev) => ({
      ...prev,
      [uid]: {
        stats: prev[uid]?.stats ?? null,
        loading: true,
        error: null,
      },
    }));
    try {
      const stats = await fetchAdminUserUsageStats(uid);
      if (!isMountedRef.current) return;
      setUsageStatsMap((prev) => ({
        ...prev,
        [uid]: { stats, loading: false, error: null },
      }));
    } catch (err) {
      if (!isMountedRef.current) return;
      setUsageStatsMap((prev) => ({
        ...prev,
        [uid]: {
          stats: prev[uid]?.stats ?? null,
          loading: false,
          error: err instanceof Error ? err.message : '計算行程數量失敗',
        },
      }));
    }
  }, []);

  const loadUsersOverview = useCallback(
    async (
      filter: AdminUserFilter,
      lookbackDays: number,
      options?: { expandToday?: boolean; preserveExpandedKeys?: Record<string, boolean> }
    ) => {
      const reqId = ++usersReqIdRef.current;
      setSummaryLoading(true);
      setDaySummariesLoading(true);
      setErrorMsg(null);
      setMissingIndexes([]);
      void loadActivitySummary();
      try {
        const now = new Date();
        const todayKey = formatLocalDateKey(now);
        const dateKeys = getRecentLocalDateKeys(lookbackDays, 0, now);

        const summary = await fetchAdminUsersSummary(now);
        if (!isMountedRef.current || reqId !== usersReqIdRef.current) return;
        setUsersSummary(summary);
        setSummaryLoading(false);

        const dayRes = await fetchAdminUserDaySummaries(dateKeys, filter, {
          knownTodayKey: todayKey,
          knownTodayAllCount: summary.todayCount,
        });
        if (!isMountedRef.current || reqId !== usersReqIdRef.current) return;
        setDaySummaries(dayRes.summaries);
        if (dayRes.missingIndexes && dayRes.missingIndexes.length > 0) {
          mergeMissingIndexes(dayRes.missingIndexes);
        } else if (dayRes.indexWarning) {
          mergeMissingIndexes([{ label: '每日帳號統計索引', url: null }]);
        }

        const nonZeroSet = new Set(
          dayRes.summaries.filter((s) => s.totalCount > 0).map((s) => s.dateKey)
        );
        const keysToExpand: string[] = [];
        const nextExpanded: Record<string, boolean> = {};

        if (options?.preserveExpandedKeys) {
          for (const [k, isExp] of Object.entries(options.preserveExpandedKeys)) {
            if (isExp && nonZeroSet.has(k)) {
              nextExpanded[k] = true;
              keysToExpand.push(k);
            }
          }
        } else if (options?.expandToday !== false && nonZeroSet.has(todayKey)) {
          nextExpanded[todayKey] = true;
          keysToExpand.push(todayKey);
        }

        setExpandedDateKeys(nextExpanded);
        setDayBuckets({});
        setHourBuckets({});
        setHourSummariesMap({});
        setExpandedHours({});

        for (const key of keysToExpand) {
          void loadDayUsersPage(key, filter, false, null);
        }
      } catch (err) {
        if (!isMountedRef.current || reqId !== usersReqIdRef.current) return;
        handleAdminQueryError(err, '每日帳號統計索引（status + createdAt）', '讀取帳號統計失敗');
      } finally {
        if (isMountedRef.current && reqId === usersReqIdRef.current) {
          setSummaryLoading(false);
          setDaySummariesLoading(false);
          setUsersLoaded(true);
        }
      }
    },
    [handleAdminQueryError, loadActivitySummary, loadDayUsersPage, mergeMissingIndexes]
  );

  const loadMorePreviousDays = useCallback(async () => {
    if (daySummariesLoading) return;
    const reqId = usersReqIdRef.current;
    setDaySummariesLoading(true);
    setErrorMsg(null);
    try {
      const now = new Date();
      const newKeys = getRecentLocalDateKeys(INITIAL_DAYS_LOOKBACK, daysLookback, now);
      const res = await fetchAdminUserDaySummaries(newKeys, userFilter);
      if (!isMountedRef.current || reqId !== usersReqIdRef.current) return;
      setDaysLookback((prev) => prev + INITIAL_DAYS_LOOKBACK);
      setDaySummaries((prev) => [...prev, ...res.summaries]);
      if (res.missingIndexes && res.missingIndexes.length > 0) {
        mergeMissingIndexes(res.missingIndexes);
      } else if (res.indexWarning) {
        mergeMissingIndexes([{ label: '每日帳號統計索引', url: null }]);
      }
    } catch (err) {
      if (!isMountedRef.current || reqId !== usersReqIdRef.current) return;
      handleAdminQueryError(err, '每日帳號統計索引（status + createdAt）', '讀取更早日期統計失敗');
    } finally {
      if (isMountedRef.current && reqId === usersReqIdRef.current) {
        setDaySummariesLoading(false);
      }
    }
  }, [daySummariesLoading, daysLookback, handleAdminQueryError, mergeMissingIndexes, userFilter]);

  const loadLegacyStatusUsers = useCallback(
    async (filter: AdminUserFilter, append = false, cursor: QueryDocumentSnapshot<DocumentData> | null = null) => {
      if (filter === 'all') return;
      setLegacyLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetchAdminUsersPage(filter, append ? cursor : null, ADMIN_PAGE_SIZE);
        if (!isMountedRef.current) return;
        registerLoadedUsers(res.items, !append);
        setLegacyUsers((prev) => (append ? [...prev, ...res.items] : res.items));
        setLegacyCursor(res.lastDoc);
        setLegacyHasMore(res.hasMore);
        setLegacyShown(true);
      } catch (err) {
        if (!isMountedRef.current) return;
        setErrorMsg(err instanceof Error ? err.message : '讀取此狀態帳號失敗');
      } finally {
        if (isMountedRef.current) {
          setLegacyLoading(false);
        }
      }
    },
    [registerLoadedUsers]
  );

  // --- Trips Loaders ---
  const loadTrips = useCallback(
    async (append = false, cursor: QueryDocumentSnapshot<DocumentData> | null = null) => {
      const reqId = ++tripsReqIdRef.current;
      setTripsLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetchAdminTripsPage(append ? cursor : null, ADMIN_PAGE_SIZE);
        if (!isMountedRef.current || reqId !== tripsReqIdRef.current) return;
        setTrips((prev) => (append ? [...prev, ...res.items] : res.items));
        setTripsCursor(res.lastDoc);
        setTripsHasMore(res.hasMore);
        if (!append) {
          setIsTripSearchMode(false);
        }
      } catch (err) {
        if (!isMountedRef.current || reqId !== tripsReqIdRef.current) return;
        setErrorMsg(err instanceof Error ? err.message : '讀取行程失敗');
      } finally {
        if (isMountedRef.current && reqId === tripsReqIdRef.current) {
          setTripsLoaded(true);
          setTripsLoading(false);
        }
      }
    },
    []
  );

  // --- Invites Loaders ---
  const loadInvites = useCallback(
    async (filter: AdminInviteFilter, append = false, cursor: QueryDocumentSnapshot<DocumentData> | null = null) => {
      const reqId = ++invitesReqIdRef.current;
      setInvitesLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetchAdminInvitesPage(filter, append ? cursor : null, ADMIN_PAGE_SIZE);
        if (!isMountedRef.current || reqId !== invitesReqIdRef.current) return;
        setInvites((prev) => (append ? [...prev, ...res.items] : res.items));
        setInvitesCursor(res.lastDoc);
        setInvitesHasMore(res.hasMore);
      } catch (err) {
        if (!isMountedRef.current || reqId !== invitesReqIdRef.current) return;
        setErrorMsg(err instanceof Error ? err.message : '讀取邀請碼失敗');
      } finally {
        if (isMountedRef.current && reqId === invitesReqIdRef.current) {
          setInvitesLoaded(true);
          setInvitesLoading(false);
        }
      }
    },
    []
  );

  // --- Config Loader ---
  const loadConfig = useCallback(async () => {
    const reqId = ++configReqIdRef.current;
    setConfigLoading(true);
    setErrorMsg(null);
    try {
      const cfg = await fetchAdminAppConfig();
      if (!isMountedRef.current || reqId !== configReqIdRef.current) return;
      setAppConfig(cfg);
      setConfigInputs({
        defaultTripQuota: String(cfg.defaultTripQuota),
        defaultMaxDays: String(cfg.defaultMaxDays),
        defaultMaxMembers: String(cfg.defaultMaxMembers),
        defaultValidDays: String(cfg.defaultValidDays),
      });
    } catch (err) {
      if (!isMountedRef.current || reqId !== configReqIdRef.current) return;
      setErrorMsg(err instanceof Error ? err.message : '讀取全站設定失敗');
    } finally {
      if (isMountedRef.current && reqId === configReqIdRef.current) {
        setConfigLoaded(true);
        setConfigLoading(false);
      }
    }
  }, []);

  // Lazy fetch per active tab only once per modal mount; manual refresh/filter buttons call loaders directly
  useEffect(() => {
    if (!isOpen) {
      autoTriggeredTabsRef.current = {
        users: false,
        trips: false,
        invites: false,
        config: false,
      };
      return;
    }
    if (activeTab === 'users' && !usersLoaded && !autoTriggeredTabsRef.current.users) {
      autoTriggeredTabsRef.current.users = true;
      void loadUsersOverview(userFilter, daysLookback, { expandToday: true });
    } else if (activeTab === 'trips' && !tripsLoaded && !autoTriggeredTabsRef.current.trips) {
      autoTriggeredTabsRef.current.trips = true;
      void loadTrips(false);
    } else if (activeTab === 'invites' && !invitesLoaded && !autoTriggeredTabsRef.current.invites) {
      autoTriggeredTabsRef.current.invites = true;
      void loadInvites(inviteFilter, false);
    } else if (activeTab === 'config' && !configLoaded && !autoTriggeredTabsRef.current.config) {
      autoTriggeredTabsRef.current.config = true;
      void loadConfig();
    }
  }, [
    isOpen,
    activeTab,
    userFilter,
    daysLookback,
    inviteFilter,
    usersLoaded,
    tripsLoaded,
    invitesLoaded,
    configLoaded,
    loadUsersOverview,
    loadTrips,
    loadInvites,
    loadConfig,
  ]);

  if (!isOpen) return null;

  const handleRefreshActiveTab = () => {
    if (activeTab === 'users') {
      if (usersViewMode === 'last_active') {
        void loadActivitySummary();
        void fetchAdminUsersSummary(new Date())
          .then((s) => {
            if (isMountedRef.current) setUsersSummary(s);
          })
          .catch(() => {});
        void loadLastActiveUsersPage(lastActiveFilter, false, null);
      } else {
        void loadUsersOverview(userFilter, daysLookback, {
          preserveExpandedKeys: expandedDateKeys,
        });
      }
    } else if (activeTab === 'trips') {
      const clean = tripSearchCode.trim().toUpperCase();
      if (clean && isTripSearchMode) {
        void executeSearchTripByCode(clean);
      } else {
        setTripSearchCode('');
        setTripFilter('all');
        setIsTripSearchMode(false);
        void loadTrips(false);
      }
    } else if (activeTab === 'invites') void loadInvites(inviteFilter, false);
    else if (activeTab === 'config') void loadConfig();
  };

  // --- User Actions & Selection ---
  const patchLoadedUserRecords = useCallback(
    (uid: string, patch: Partial<UserProfile>, filterAwareStatus?: UserStatus) => {
      const matchesFilter = (status: UserStatus) =>
        userFilter === 'all' || status === userFilter;

      setUsersByUid((prev) => {
        const cur = prev[uid];
        if (!cur) return prev;
        return { ...prev, [uid]: { ...cur, ...patch } };
      });

      setDayBuckets((prev) => {
        const next: Record<string, UsersBucketState> = {};
        for (const key of Object.keys(prev)) {
          const bucket = prev[key];
          const updatedItems = bucket.items
            .map((u) => (u.uid === uid ? { ...u, ...patch } : u))
            .filter((u) => (filterAwareStatus ? matchesFilter(u.status) : true));
          next[key] = { ...bucket, items: updatedItems };
        }
        return next;
      });

      setHourBuckets((prev) => {
        const next: Record<string, UsersBucketState> = {};
        for (const key of Object.keys(prev)) {
          const bucket = prev[key];
          const updatedItems = bucket.items
            .map((u) => (u.uid === uid ? { ...u, ...patch } : u))
            .filter((u) => (filterAwareStatus ? matchesFilter(u.status) : true));
          next[key] = { ...bucket, items: updatedItems };
        }
        return next;
      });

      setLegacyUsers((prev) =>
        prev
          .map((u) => (u.uid === uid ? { ...u, ...patch } : u))
          .filter((u) => (filterAwareStatus ? matchesFilter(u.status) : true))
      );

      setLastActiveBucket((prev) => ({
        ...prev,
        items: prev.items
          .map((u) => (u.uid === uid ? { ...u, ...patch } : u))
          .filter((u) => (filterAwareStatus ? u.status === 'active' : true)),
      }));

      setUidSearchResult((prev) => (prev && prev.uid === uid ? { ...prev, ...patch } : prev));
    },
    [userFilter]
  );

  const refreshTargetedDatesAndSummary = useCallback(
    async (affectedDateKeys: string[], reloadExpandedOnly = true) => {
      const uniqueKeys = Array.from(new Set(affectedDateKeys));
      try {
        const [summary] = await Promise.all([
          fetchAdminUsersSummary(new Date()),
          loadActivitySummary(),
        ]);
        if (!isMountedRef.current) return;
        setUsersSummary(summary);

        if (uniqueKeys.length > 0) {
          const dayRes = await fetchAdminUserDaySummaries(uniqueKeys, userFilter);
          if (!isMountedRef.current) return;
          const updatedMap = new Map(dayRes.summaries.map((s) => [s.dateKey, s]));
          setDaySummaries((prev) =>
            prev.map((s) => updatedMap.get(s.dateKey) ?? s)
          );
          if (dayRes.missingIndexes && dayRes.missingIndexes.length > 0) {
            mergeMissingIndexes(dayRes.missingIndexes);
          } else if (dayRes.indexWarning) {
            mergeMissingIndexes([{ label: '每日帳號統計索引', url: null }]);
          }

          for (const dateKey of uniqueKeys) {
            const refreshedSummary = updatedMap.get(dateKey);
            const isExpanded = Boolean(expandedDateKeys[dateKey]);
            if (refreshedSummary && refreshedSummary.totalCount === 0) {
              setExpandedDateKeys((prev) => ({ ...prev, [dateKey]: false }));
              setDayBuckets((prev) => {
                const copy = { ...prev };
                delete copy[dateKey];
                return copy;
              });
              continue;
            }
            if (!reloadExpandedOnly || isExpanded) {
              void loadDayUsersPage(dateKey, userFilter, false, null);
            }
            setHourBuckets((prev) => {
              const next: Record<string, UsersBucketState> = {};
              for (const k of Object.keys(prev)) {
                if (!k.startsWith(`${dateKey}_`)) next[k] = prev[k];
              }
              return next;
            });
            if (hourlyModeDays[dateKey]) {
              setHourSummariesMap((prev) => {
                const copy = { ...prev };
                delete copy[dateKey];
                return copy;
              });
              void fetchAdminUserHourSummaries(dateKey, userFilter)
                .then((hours) => {
                  if (!isMountedRef.current) return;
                  setHourSummariesMap((prev) => ({ ...prev, [dateKey]: hours }));
                })
                .catch(() => {});
            }
          }
        }
      } catch (err) {
        if (!isMountedRef.current) return;
        setErrorMsg(err instanceof Error ? err.message : '重新整理摘要失敗');
      }
    },
    [expandedDateKeys, hourlyModeDays, loadActivitySummary, loadDayUsersPage, userFilter]
  );

  const handleQuickStatusChange = async (user: UserProfile, status: UserStatus) => {
    if (savingUserUid || batchExecuting) return;
    setSavingUserUid(user.uid);
    setErrorMsg(null);
    try {
      await updateAdminUser(user.uid, { status });
      patchLoadedUserRecords(user.uid, { status }, status);
      const dateKey = getUserLocalDateKey(user);
      void refreshTargetedDatesAndSummary(dateKey ? [dateKey] : [], true);
      showToast(`已將 ${user.displayName} 設為「${USER_STATUS_LABEL[status]}」`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '更新帳號狀態失敗');
    } finally {
      setSavingUserUid(null);
    }
  };

  const handleSaveQuotaAndNote = async (user: UserProfile) => {
    if (savingUserUid || batchExecuting) return;
    const rawDraft = quotaDrafts[user.uid];
    if (rawDraft !== undefined && rawDraft.trim() === '') {
      setErrorMsg('請輸入有效的建立行程額度（至少為 0）');
      return;
    }
    const parsedQuota = rawDraft !== undefined ? parseInt(rawDraft, 10) : user.tripQuota;
    if (!Number.isFinite(parsedQuota) || parsedQuota < 0) {
      setErrorMsg('請輸入有效的建立行程額度（至少為 0）');
      return;
    }

    const rawCreatedDraft = tripsCreatedDrafts[user.uid];
    if (rawCreatedDraft !== undefined && rawCreatedDraft.trim() === '') {
      setErrorMsg('請輸入有效的已建行程數（至少為 0）');
      return;
    }
    const parsedCreated = rawCreatedDraft !== undefined ? parseInt(rawCreatedDraft, 10) : user.tripsCreated;
    if (!Number.isFinite(parsedCreated) || parsedCreated < 0) {
      setErrorMsg('請輸入有效的已建行程數（至少為 0）');
      return;
    }

    const nextQuota = Math.floor(parsedQuota);
    const nextCreated = Math.floor(parsedCreated);
    const nextNote = (noteDrafts[user.uid] ?? '').trim();
    setSavingUserUid(user.uid);
    setErrorMsg(null);
    try {
      await updateAdminUser(user.uid, {
        tripQuota: nextQuota,
        tripsCreated: nextCreated,
        note: nextNote,
      });
      setQuotaDrafts((prev) => ({ ...prev, [user.uid]: String(nextQuota) }));
      setTripsCreatedDrafts((prev) => ({ ...prev, [user.uid]: String(nextCreated) }));
      patchLoadedUserRecords(user.uid, {
        tripQuota: nextQuota,
        tripsCreated: nextCreated,
        note: nextNote,
      });
      showToast(`已更新 ${user.displayName} 設定（已建 ${nextCreated} / 額度 ${nextQuota}）`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '儲存額度失敗');
    } finally {
      setSavingUserUid(null);
    }
  };

  const handleResetTripsCreated = async (user: UserProfile) => {
    if (savingUserUid || batchExecuting) return;
    setSavingUserUid(user.uid);
    setErrorMsg(null);
    try {
      await updateAdminUser(user.uid, { tripsCreated: 0 });
      setTripsCreatedDrafts((prev) => ({ ...prev, [user.uid]: '0' }));
      patchLoadedUserRecords(user.uid, { tripsCreated: 0 });
      showToast(`已將 ${user.displayName} 的已建行程數重設為 0`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '重設已建額度失敗');
    } finally {
      setSavingUserUid(null);
    }
  };

  const toggleSelectSingleUid = (uid: string) => {
    if (uid === currentUid || uid === ADMIN_UID || batchExecuting) return;
    setSelectedUids((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  };

  const toggleSelectGroupUids = (uids: string[]) => {
    if (batchExecuting) return;
    const eligible = sanitizeBatchTargetUids(uids, currentUid);
    if (eligible.length === 0) return;
    setSelectedUids((prev) => {
      const next = new Set(prev);
      const allSelected = eligible.every((id) => next.has(id));
      if (allSelected) {
        for (const id of eligible) next.delete(id);
      } else {
        for (const id of eligible) next.add(id);
      }
      return next;
    });
  };

  const handleToggleDayExpand = (dateKey: string) => {
    const nextExpanded = !expandedDateKeys[dateKey];
    setExpandedDateKeys((prev) => ({ ...prev, [dateKey]: nextExpanded }));
    if (nextExpanded && !dayBuckets[dateKey]?.loaded && !dayBuckets[dateKey]?.loading) {
      void loadDayUsersPage(dateKey, userFilter, false, null);
    }
  };

  const handleToggleHourlyMode = async (dateKey: string) => {
    const nextMode = !hourlyModeDays[dateKey];
    setHourlyModeDays((prev) => ({ ...prev, [dateKey]: nextMode }));
    if (!nextMode) return;

    const bucket = dayBuckets[dateKey];
    if (bucket?.loaded && !bucket.hasMore) {
      // All users for this day are already in memory: 0 extra Firestore reads!
      return;
    }

    if (!hourSummariesMap[dateKey] && !hourSummariesLoading[dateKey]) {
      setHourSummariesLoading((prev) => ({ ...prev, [dateKey]: true }));
      try {
        const hours = await fetchAdminUserHourSummaries(dateKey, userFilter);
        if (!isMountedRef.current) return;
        setHourSummariesMap((prev) => ({ ...prev, [dateKey]: hours }));
      } catch (err) {
        if (!isMountedRef.current) return;
        setErrorMsg(err instanceof Error ? err.message : '讀取依小時統計失敗');
      } finally {
        if (isMountedRef.current) {
          setHourSummariesLoading((prev) => ({ ...prev, [dateKey]: false }));
        }
      }
    }
  };

  const handleToggleHourExpand = (dateKey: string, hour: number, needRemoteLoad: boolean) => {
    const hKey = `${dateKey}_${hour}`;
    const nextExpanded = !expandedHours[hKey];
    setExpandedHours((prev) => ({ ...prev, [hKey]: nextExpanded }));
    if (
      nextExpanded &&
      needRemoteLoad &&
      !hourBuckets[hKey]?.loaded &&
      !hourBuckets[hKey]?.loading
    ) {
      void loadHourUsersPage(dateKey, hour, userFilter, false, null);
    }
  };

  const handleLoadAllForDayAndSelect = async (day: AdminUserDaySummary) => {
    if (day.totalCount > MAX_ADMIN_GROUP_LOAD_ALL) {
      setErrorMsg(
        `此日期共有 ${day.totalCount} 位帳號，超過單組上限（${MAX_ADMIN_GROUP_LOAD_ALL} 位），請切換「依小時」分組或狀態篩選以縮小範圍。`
      );
      return;
    }
    setErrorMsg(null);
    setDayBuckets((prev) => ({
      ...prev,
      [day.dateKey]: { ...(prev[day.dateKey] ?? EMPTY_BUCKET), loadingAll: true },
    }));
    try {
      const { start, end } = getLocalDayRange(day.dateKey);
      const res = await fetchAdminAllUsersInTimeRange({
        start,
        end,
        filter: userFilter,
        maxLimit: MAX_ADMIN_GROUP_LOAD_ALL,
      });
      if (!isMountedRef.current) return;
      if (res.truncated) {
        setErrorMsg(
          `已載入前 ${MAX_ADMIN_GROUP_LOAD_ALL} 位帳號，仍有未載入資料；請切換「依小時」分組縮小範圍。`
        );
      }
      registerLoadedUsers(res.items, true);
      setDayBuckets((prev) => ({
        ...prev,
        [day.dateKey]: {
          items: res.items,
          cursor: res.lastDoc,
          hasMore: res.truncated,
          loading: false,
          loadingAll: false,
          loaded: true,
        },
      }));
      setExpandedDateKeys((prev) => ({ ...prev, [day.dateKey]: true }));
      const eligible = sanitizeBatchTargetUids(
        res.items.map((u) => u.uid),
        currentUid
      );
      setSelectedUids((prev) => {
        const next = new Set(prev);
        for (const id of eligible) next.add(id);
        return next;
      });
      showToast(`已載入並選取 ${eligible.length} 位帳號`);
    } catch (err) {
      if (!isMountedRef.current) return;
      setErrorMsg(err instanceof Error ? err.message : '載入此組全部失敗');
      setDayBuckets((prev) => ({
        ...prev,
        [day.dateKey]: { ...(prev[day.dateKey] ?? EMPTY_BUCKET), loadingAll: false },
      }));
    }
  };

  const handleLoadAllForHourAndSelect = async (
    dateKey: string,
    hour: number,
    totalCount: number
  ) => {
    if (totalCount > MAX_ADMIN_GROUP_LOAD_ALL) {
      setErrorMsg(
        `此時段共有 ${totalCount} 位帳號，超過單組上限（${MAX_ADMIN_GROUP_LOAD_ALL} 位），請先搭配狀態篩選縮小範圍。`
      );
      return;
    }
    const hKey = `${dateKey}_${hour}`;
    setErrorMsg(null);
    setHourBuckets((prev) => ({
      ...prev,
      [hKey]: { ...(prev[hKey] ?? EMPTY_BUCKET), loadingAll: true },
    }));
    try {
      const { start, end } = getLocalHourRange(dateKey, hour);
      const res = await fetchAdminAllUsersInTimeRange({
        start,
        end,
        filter: userFilter,
        maxLimit: MAX_ADMIN_GROUP_LOAD_ALL,
      });
      if (!isMountedRef.current) return;
      if (res.truncated) {
        setErrorMsg(
          `此時段已達單組上限 ${MAX_ADMIN_GROUP_LOAD_ALL} 位，請搭配狀態篩選縮小範圍。`
        );
      }
      registerLoadedUsers(res.items, true);
      setHourBuckets((prev) => ({
        ...prev,
        [hKey]: {
          items: res.items,
          cursor: res.lastDoc,
          hasMore: res.truncated,
          loading: false,
          loadingAll: false,
          loaded: true,
        },
      }));
      setExpandedHours((prev) => ({ ...prev, [hKey]: true }));
      const eligible = sanitizeBatchTargetUids(
        res.items.map((u) => u.uid),
        currentUid
      );
      setSelectedUids((prev) => {
        const next = new Set(prev);
        for (const id of eligible) next.add(id);
        return next;
      });
      showToast(`已載入並選取 ${eligible.length} 位帳號`);
    } catch (err) {
      if (!isMountedRef.current) return;
      setErrorMsg(err instanceof Error ? err.message : '載入該小時全部帳號失敗');
      setHourBuckets((prev) => ({
        ...prev,
        [hKey]: { ...(prev[hKey] ?? EMPTY_BUCKET), loadingAll: false },
      }));
    }
  };

  const handleSearchUserByUid = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = uidSearchInput.trim();
    if (!clean) {
      setUidSearchResult(undefined);
      return;
    }
    setUidSearchLoading(true);
    setErrorMsg(null);
    try {
      const found = await fetchAdminUserByUid(clean);
      if (!isMountedRef.current) return;
      if (found) {
        registerLoadedUsers([found], true);
      }
      setUidSearchResult(found);
    } catch (err) {
      if (!isMountedRef.current) return;
      setErrorMsg(err instanceof Error ? err.message : '依 UID 查找失敗');
    } finally {
      if (isMountedRef.current) {
        setUidSearchLoading(false);
      }
    }
  };

  const handleOpenBatchConfirm = (action: BatchActionKind) => {
    const cleanSelected = sanitizeBatchTargetUids(Array.from(selectedUids), currentUid);
    if (cleanSelected.length === 0) return;

    if (action === 'approve') {
      const targetUids: string[] = [];
      let skippedActiveCount = 0;
      for (const uid of cleanSelected) {
        if (usersByUid[uid]?.status === 'active') {
          skippedActiveCount++;
        } else {
          targetUids.push(uid);
        }
      }
      if (targetUids.length === 0) {
        const msg = formatBatchResultMessage('approve', {
          succeeded: 0,
          failed: [],
          skipped: skippedActiveCount,
        });
        setBatchResultBanner({ message: msg, failed: [] });
        setSelectedUids(new Set());
        showToast(msg);
        return;
      }
      setBatchConfirmState({ action, targetUids, skippedActiveCount });
      return;
    }

    setBatchConfirmState({
      action,
      targetUids: cleanSelected,
      skippedActiveCount: 0,
    });
  };

  const handleExecuteBatchAction = async () => {
    if (!batchConfirmState || batchExecuting) return;
    const { action, targetUids, skippedActiveCount } = batchConfirmState;
    setBatchExecuting(true);
    setBatchProgress({ completed: 0, total: targetUids.length });
    setErrorMsg(null);

    const affectedDateKeys = new Set<string>();
    for (const uid of targetUids) {
      const u = usersByUid[uid];
      const dk = u ? getUserLocalDateKey(u) : null;
      if (dk) affectedDateKeys.add(dk);
    }

    try {
      const res =
        action === 'approve'
          ? await batchUpdateAdminUserStatus(targetUids, 'active', {
              excludeUid: currentUid,
              onProgress: (completed, total) => setBatchProgress({ completed, total }),
            })
          : action === 'disable'
          ? await batchUpdateAdminUserStatus(targetUids, 'disabled', {
              excludeUid: currentUid,
              onProgress: (completed, total) => setBatchProgress({ completed, total }),
            })
          : await batchDeleteAdminUsers(targetUids, {
              excludeUid: currentUid,
              onProgress: (completed, total) => setBatchProgress({ completed, total }),
            });

      if (!isMountedRef.current) return;

      const failedSet = new Set(res.failed);
      const succeededUids = targetUids.filter((uid) => !failedSet.has(uid));

      if (action === 'delete' && succeededUids.length > 0) {
        const deletedSet = new Set<string>(succeededUids);
        setUsersByUid((prev) => {
          const copy = { ...prev };
          for (const id of deletedSet) delete copy[id];
          return copy;
        });
        setUidSearchResult((prev) =>
          prev && deletedSet.has(prev.uid) ? null : prev
        );
        setLegacyUsers((prev) => prev.filter((u) => !deletedSet.has(u.uid)));
        setLastActiveBucket((prev) => ({
          ...prev,
          items: prev.items.filter((u) => !deletedSet.has(u.uid)),
        }));
      } else if (succeededUids.length > 0) {
        const nextStatus: UserStatus = action === 'approve' ? 'active' : 'disabled';
        for (const id of succeededUids) {
          patchLoadedUserRecords(id, { status: nextStatus }, nextStatus);
        }
      }

      const message = formatBatchResultMessage(action, {
        succeeded: res.succeeded,
        failed: res.failed,
        skipped: skippedActiveCount,
      });
      setBatchResultBanner({ message, failed: res.failed });
      showToast(message);
      setSelectedUids(new Set());
      setBatchConfirmState(null);

      await refreshTargetedDatesAndSummary(Array.from(affectedDateKeys), true);
      if (usersViewMode === 'last_active') {
        void loadLastActiveUsersPage(lastActiveFilter, false, null);
      }
    } catch (err) {
      if (!isMountedRef.current) return;
      setErrorMsg(err instanceof Error ? err.message : '批次操作失敗');
    } finally {
      if (isMountedRef.current) {
        setBatchExecuting(false);
        setBatchProgress(null);
      }
    }
  };

  // --- Trip Actions ---
  const openTripEditor = (trip: AdminTripSummary) => {
    if (editingTripId === trip.id) {
      setEditingTripId(null);
      return;
    }
    setEditingTripId(trip.id);
    setLimitMaxDaysInput(String(trip.limits.maxDays));
    setLimitMaxMembersInput(String(trip.limits.maxMembers));
    setLimitExpiresDate(formatDateInputValue(trip.limits.expiresAt));
    setLimitLocked(Boolean(trip.limits.locked));
    setAssignOwnerUid(trip.ownerUid || '');
    setKeepExistingMembers(true);
  };

  const executeSearchTripByCode = async (cleanCode: string) => {
    const reqId = ++tripsReqIdRef.current;
    setTripsLoading(true);
    setErrorMsg(null);
    try {
      const found = await fetchAdminTripById(cleanCode);
      if (!isMountedRef.current || reqId !== tripsReqIdRef.current) return;
      setIsTripSearchMode(true);
      setTripFilter('all');
      setTrips(found ? [found] : []);
      setTripsHasMore(false);
      setTripsCursor(null);
      if (!found) {
        showToast(`找不到代碼為 ${cleanCode} 的行程`);
      }
    } catch (err) {
      if (!isMountedRef.current || reqId !== tripsReqIdRef.current) return;
      setErrorMsg(err instanceof Error ? err.message : '查詢行程失敗');
    } finally {
      if (isMountedRef.current && reqId === tripsReqIdRef.current) {
        setTripsLoaded(true);
        setTripsLoading(false);
      }
    }
  };

  const handleResetTripSearch = () => {
    setTripSearchCode('');
    setTripFilter('all');
    setIsTripSearchMode(false);
    void loadTrips(false);
  };

  const handleSearchTripByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = tripSearchCode.trim().toUpperCase();
    if (!clean) {
      setTripFilter('all');
      setIsTripSearchMode(false);
      void loadTrips(false);
      return;
    }
    await executeSearchTripByCode(clean);
  };

  const handleSaveTripLimits = async (tripId: string) => {
    if (savingTripId) return;
    const parsedMaxDays = parseInt(limitMaxDaysInput, 10);
    const parsedMaxMembers = parseInt(limitMaxMembersInput, 10);
    if (
      !limitMaxDaysInput.trim() ||
      !limitMaxMembersInput.trim() ||
      !Number.isFinite(parsedMaxDays) ||
      parsedMaxDays < 1 ||
      !Number.isFinite(parsedMaxMembers) ||
      parsedMaxMembers < 1
    ) {
      setErrorMsg('請輸入有效的最大天數與人數上限（至少為 1）');
      return;
    }
    setLimitMaxDaysInput(String(parsedMaxDays));
    setLimitMaxMembersInput(String(parsedMaxMembers));
    setSavingTripId(tripId);
    setErrorMsg(null);
    try {
      const expiresAtDate = limitExpiresDate ? parseDateInputToEndOfDay(limitExpiresDate) : null;
      const updatedLimits = await updateAdminTripLimits(tripId, {
        maxDays: parsedMaxDays,
        maxMembers: parsedMaxMembers,
        expiresAtDate,
        locked: limitLocked,
      });
      setTrips((prev) => prev.map((t) => (t.id === tripId ? { ...t, limits: updatedLimits } : t)));
      showToast(`已更新行程 ${tripId} 限制`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '更新行程限制失敗');
    } finally {
      setSavingTripId(null);
    }
  };

  const handleAssignTripOwner = async (tripId: string) => {
    const uid = assignOwnerUid.trim();
    if (!uid || savingTripId) {
      setErrorMsg('請輸入或選擇目標擁有者 UID');
      return;
    }
    setSavingTripId(tripId);
    setErrorMsg(null);
    try {
      const matchedUser = users.find((u) => u.uid === uid);
      const updated = await assignAdminTripOwner(
        tripId,
        {
          uid,
          email: matchedUser?.email || '',
          displayName: matchedUser?.displayName || uid.slice(0, 8),
        },
        keepExistingMembers
      );
      setTrips((prev) => prev.map((t) => (t.id === tripId ? updated : t)));
      showToast(`已指派行程 ${tripId} 擁有者`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '指派擁有者失敗');
    } finally {
      setSavingTripId(null);
    }
  };

  const handleAddExpiryDays = (days: number) => {
    const baseMs = limitExpiresDate
      ? parseDateInputToEndOfDay(limitExpiresDate)?.getTime() || Date.now()
      : Date.now();
    const target = new Date(Math.max(baseMs, Date.now()) + days * 24 * 60 * 60 * 1000);
    setLimitExpiresDate(formatDateInputValue(target));
  };

  // --- Invite Actions ---
  const handleToggleInvite = async (invite: TripInvite) => {
    if (busyInviteCode) return;
    setBusyInviteCode(invite.code);
    setErrorMsg(null);
    try {
      const nextActive = !invite.active;
      await toggleAdminInviteActive(invite.code, nextActive);
      setInvites((prev) => {
        const updated = prev.map((i) => (i.code === invite.code ? { ...i, active: nextActive } : i));
        if (inviteFilter === 'active') return updated.filter((i) => i.active);
        if (inviteFilter === 'inactive') return updated.filter((i) => !i.active);
        return updated;
      });
      showToast(`邀請碼 ${invite.code} 已${nextActive ? '重新啟用' : '停用'}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '更新邀請碼失敗');
    } finally {
      setBusyInviteCode(null);
    }
  };

  const handleDeleteInvite = async (code: string) => {
    if (busyInviteCode) return;
    setBusyInviteCode(code);
    setErrorMsg(null);
    try {
      await deleteAdminInvite(code);
      setInvites((prev) => prev.filter((i) => i.code !== code));
      setConfirmDeleteInviteCode(null);
      showToast(`已刪除邀請碼 ${code}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '刪除邀請碼失敗');
    } finally {
      setBusyInviteCode(null);
    }
  };

  // --- Config Action ---
  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingConfig) return;
    const quota = parseInt(configInputs.defaultTripQuota, 10);
    const maxDays = parseInt(configInputs.defaultMaxDays, 10);
    const maxMembers = parseInt(configInputs.defaultMaxMembers, 10);
    const validDays = parseInt(configInputs.defaultValidDays, 10);
    if (
      !configInputs.defaultTripQuota.trim() ||
      !configInputs.defaultMaxDays.trim() ||
      !configInputs.defaultMaxMembers.trim() ||
      !configInputs.defaultValidDays.trim() ||
      !Number.isFinite(quota) ||
      quota < 0 ||
      !Number.isFinite(maxDays) ||
      maxDays < 1 ||
      !Number.isFinite(maxMembers) ||
      maxMembers < 1 ||
      !Number.isFinite(validDays) ||
      validDays < 0
    ) {
      setErrorMsg('請完整填寫所有預設數值（最大天數與人數上限至少為 1）');
      return;
    }
    const nextConfig: AppConfig = {
      allowSignup: appConfig.allowSignup,
      autoApproveGoogle: appConfig.autoApproveGoogle,
      autoApproveEmail: appConfig.autoApproveEmail,
      defaultTripQuota: quota,
      defaultMaxDays: maxDays,
      defaultMaxMembers: maxMembers,
      defaultValidDays: validDays,
    };
    setAppConfig(nextConfig);
    setConfigInputs({
      defaultTripQuota: String(nextConfig.defaultTripQuota),
      defaultMaxDays: String(nextConfig.defaultMaxDays),
      defaultMaxMembers: String(nextConfig.defaultMaxMembers),
      defaultValidDays: String(nextConfig.defaultValidDays),
    });
    setSavingConfig(true);
    setErrorMsg(null);
    try {
      const saved = await saveAdminAppConfig(nextConfig);
      setAppConfig(saved);
      setConfigInputs({
        defaultTripQuota: String(saved.defaultTripQuota),
        defaultMaxDays: String(saved.defaultMaxDays),
        defaultMaxMembers: String(saved.defaultMaxMembers),
        defaultValidDays: String(saved.defaultValidDays),
      });
      showToast('全站預設設定已儲存');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '儲存全站設定失敗');
    } finally {
      setSavingConfig(false);
    }
  };

  const visibleTrips = filterAdminTrips(trips, tripFilter);

  return createPortal(
    <div
      className="fixed inset-0 z-[210] bg-[#2B2420]/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-console-title"
        className="w-full sm:max-w-2xl h-[92dvh] sm:h-[86dvh] bg-[#FAF5EA] border-t-2 sm:border-2 border-[#E2D8C4] rounded-t-[24px] sm:rounded-[24px] shadow-2xl flex flex-col overflow-hidden text-[#2B2420]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-white border-b border-[#E2D8C4] px-5 py-3.5 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#2D4A3A] text-white flex items-center justify-center flex-shrink-0">
              <ShieldCheck size={18} strokeWidth={2.5} />
            </div>
            <div className="min-w-0">
              <h2 id="admin-console-title" className="text-base sm:text-lg font-black text-[#2D4A3A] truncate">
                超級管理員後台
              </h2>
              <p className="text-[11px] text-[#5E554C] font-mono truncate">UID: {currentUid}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRefreshActiveTab}
              title="重新讀取目前分頁"
              className="min-w-[44px] min-h-[44px] px-3 rounded-xl bg-[#FAF5EA] border border-[#E2D8C4] text-[#2D4A3A] font-bold text-xs flex items-center gap-1.5 hover:bg-[#EFE7D6] transition-colors cursor-pointer"
            >
              <RefreshCw
                size={15}
                className={
                  summaryLoading || daySummariesLoading || tripsLoading || invitesLoading || configLoading
                    ? 'animate-spin'
                    : ''
                }
              />
              <span className="hidden sm:inline">重新讀取</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="關閉管理員後台"
              className="min-w-[44px] min-h-[44px] rounded-full bg-[#FAF5EA] border border-[#E2D8C4] text-[#5E554C] hover:text-[#8A2A2A] flex items-center justify-center transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="bg-white border-b border-[#E2D8C4] px-3 sm:px-5 py-2 flex gap-1.5 overflow-x-auto no-scrollbar flex-shrink-0">
          {(
            [
              { id: 'users', label: '帳號審核', Icon: Users },
              { id: 'trips', label: '行程管理', Icon: Briefcase },
              { id: 'invites', label: '邀請碼', Icon: KeyRound },
              { id: 'config', label: '全域設定', Icon: Sliders },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setActiveTab(id);
                  setErrorMsg(null);
                }}
                className={`min-h-[44px] px-3.5 rounded-xl font-bold text-xs sm:text-sm flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#2D4A3A] text-white shadow-xs'
                    : 'bg-[#FAF5EA] text-[#5E554C] border border-[#E2D8C4] hover:border-[#2D4A3A]'
                }`}
              >
                <Icon size={15} strokeWidth={2.5} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {/* Banners */}
        {errorMsg && (
          <div className="mx-4 mt-3 bg-[#F6DEDE] border border-[#E5B8B8] text-[#8A2A2A] rounded-2xl px-4 py-2.5 text-xs font-bold flex items-center justify-between gap-2 flex-shrink-0">
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg(null)} className="underline cursor-pointer">
              關閉
            </button>
          </div>
        )}

        {toastMsg && (
          <div className="mx-4 mt-3 bg-[#DCEFE2] border border-[#BBDDC6] text-[#1E5A38] rounded-2xl px-4 py-2.5 text-xs font-bold flex items-center gap-2 flex-shrink-0">
            <Check size={14} strokeWidth={3} />
            <span>{toastMsg}</span>
          </div>
        )}

        {/* Content Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* ================= TAB 1: USERS ================= */}
          {activeTab === 'users' && (
            <div className="space-y-4">
              {/* Summary Row */}
              <div className="bg-white border border-[#E2D8C4] rounded-2xl p-3.5 sm:p-4 shadow-xs space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs sm:text-sm font-bold text-[#2B2420] tabular-nums">
                    <span>
                      最近 24 小時新註冊{' '}
                      <strong className="text-[#2D4A3A] font-black font-mono">
                        {summaryLoading && !usersSummary ? '—' : usersSummary?.last24hCount ?? 0}
                      </strong>{' '}
                      位
                    </span>
                    <span className="text-[#D4C8B2]" aria-hidden="true">·</span>
                    <span>
                      今天{' '}
                      <strong className="text-[#2D4A3A] font-black font-mono">
                        {summaryLoading && !usersSummary ? '—' : usersSummary?.todayCount ?? 0}
                      </strong>{' '}
                      位
                    </span>
                    <span className="text-[#D4C8B2]" aria-hidden="true">·</span>
                    <span>
                      待審核共{' '}
                      <strong className="text-[#7A4E00] font-black font-mono">
                        {summaryLoading && !usersSummary ? '—' : usersSummary?.pendingTotalCount ?? 0}
                      </strong>{' '}
                      位
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={summaryLoading || daySummariesLoading || activitySummaryLoading || lastActiveBucket.loading || batchExecuting}
                    onClick={handleRefreshActiveTab}
                    className="min-h-[36px] px-3 rounded-xl bg-[#FAF5EA] border border-[#E2D8C4] text-[#2D4A3A] text-xs font-black flex items-center gap-1.5 hover:border-[#2D4A3A] disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw size={13} className={summaryLoading || daySummariesLoading || activitySummaryLoading || lastActiveBucket.loading ? 'animate-spin' : ''} />
                    <span>重新整理</span>
                  </button>
                </div>

                {/* Activity & Idle Summary Line */}
                <div className="pt-2.5 border-t border-[#EFE7D6] flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-xs font-bold text-[#4A3B32] tabular-nums">
                  <span>
                    啟用中{' '}
                    <strong className="text-[#2D4A3A] font-black font-mono">
                      {activitySummaryLoading && !activitySummary ? '—' : activitySummary?.activeTotalCount ?? 0}
                    </strong>{' '}
                    位
                  </span>
                  <span className="text-[#D4C8B2]" aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <span className="inline-block w-2 h-2 rounded-full bg-[#228B4E]" aria-hidden="true" />
                    近 {ACTIVE_DAYS} 天有使用{' '}
                    <strong className="text-[#1E5A38] font-black font-mono">
                      {activitySummaryLoading && !activitySummary
                        ? '—'
                        : activitySummary?.recentActiveCount ?? '—'}
                    </strong>{' '}
                    位
                  </span>
                  <span className="text-[#D4C8B2]" aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <span className="inline-block w-2 h-2 rounded-full bg-[#D99B00]" aria-hidden="true" />
                    {ACTIVE_DAYS + 1}–{IDLE_DAYS} 天未使用{' '}
                    <strong className="text-[#7A4E00] font-black font-mono">
                      {activitySummaryLoading && !activitySummary
                        ? '—'
                        : activitySummary?.midIdleCount ?? '—'}
                    </strong>{' '}
                    位
                  </span>
                  <span className="text-[#D4C8B2]" aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <span className="inline-block w-2 h-2 rounded-full bg-[#9E9589]" aria-hidden="true" />
                    {IDLE_DAYS} 天以上未使用{' '}
                    <strong className="text-[#5E554C] font-black font-mono">
                      {activitySummaryLoading && !activitySummary
                        ? '—'
                        : activitySummary?.deepIdleCount ?? '—'}
                    </strong>{' '}
                    位
                  </span>
                  <span className="text-[#D4C8B2]" aria-hidden="true">·</span>
                  <span>
                    啟用但從未建立行程{' '}
                    <strong className="text-[#2D4A3A] font-black font-mono">
                      {activitySummaryLoading && !activitySummary
                        ? '—'
                        : activitySummary?.neverCreatedTripCount ?? '—'}
                    </strong>{' '}
                    位
                  </span>
                  <span className="text-[#D4C8B2]" aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <span className="inline-block w-2 h-2 rounded-full border border-[#9E9589]" aria-hidden="true" />
                    尚無紀錄{' '}
                    <strong className="text-[#7A6B60] font-black font-mono">
                      {activitySummaryLoading && !activitySummary
                        ? '—'
                        : activitySummary?.noRecordCount ?? '—'}
                    </strong>{' '}
                    位
                  </span>
                </div>

                {usersSummary && usersSummary.todayCount >= SIGNUP_SPIKE_THRESHOLD && (
                  <div className="bg-[#FFF0C7] border-2 border-[#E0B75E] text-[#7A4E00] rounded-xl px-3.5 py-2.5 text-xs font-black flex items-center gap-2">
                    <AlertTriangle size={15} className="flex-shrink-0" />
                    <span>今天新註冊較多，建議檢查是否有異常。</span>
                  </div>
                )}
              </div>

              {/* Firestore Composite Index Setup Helper */}
              {missingIndexes.length > 0 && (
                <div className="bg-[#FFF8EA] border border-[#E7D4AF] text-[#6E5322] rounded-2xl p-3.5 space-y-2 shadow-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 text-xs font-bold leading-relaxed">
                      <AlertTriangle size={15} className="flex-shrink-0 mt-0.5 text-[#D99B00]" />
                      <div>
                        <div className="font-black text-[#7A4E00]">需要建立索引，請查看主控台</div>
                        <p className="text-[11px] font-medium text-[#7A6B60] mt-0.5">
                          部分統計與篩選需要 Firestore 複合索引；點擊下方連結並在 Firebase Console 按下「建立（Create Index）」，約 1–2 分鐘生效後按「重新整理」即可。
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMissingIndexes([])}
                      className="text-[11px] font-bold text-[#7A6B60] underline flex-shrink-0 cursor-pointer"
                    >
                      先隱藏
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2 pl-6">
                    {missingIndexes.map((idxItem) =>
                      idxItem.url ? (
                        <a
                          key={idxItem.url}
                          href={idxItem.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white border border-[#E0B75E] text-[11px] font-black text-[#7A4E00] hover:bg-[#FFF0C7] transition-colors"
                        >
                          <span>建立「{idxItem.label}」索引 ↗</span>
                        </a>
                      ) : (
                        <span
                          key={idxItem.label}
                          className="inline-flex items-center px-2.5 py-1 rounded-xl bg-white border border-[#E2D8C4] text-[11px] font-bold text-[#5E554C]"
                        >
                          {idxItem.label}
                        </span>
                      )
                    )}
                  </div>
                </div>
              )}

              {/* Batch Operation Result Banner */}
              {batchResultBanner && (
                <div className="bg-white border border-[#BBDDC6] rounded-2xl p-3.5 space-y-2 shadow-xs">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 text-xs font-black text-[#1E5A38]">
                      <Check size={14} strokeWidth={3} />
                      <span>{batchResultBanner.message}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {batchResultBanner.failed.length > 0 && (
                        <button
                          type="button"
                          onClick={() => handleCopy(batchResultBanner.failed.join('\n'))}
                          className="px-2.5 py-1 rounded-lg bg-[#F6DEDE] border border-[#E5B8B8] text-[#8A2A2A] text-[11px] font-black flex items-center gap-1 cursor-pointer"
                        >
                          <Copy size={12} />
                          <span>
                            {copiedId === batchResultBanner.failed.join('\n')
                              ? '已複製失敗 UID'
                              : '複製失敗 UID'}
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setBatchResultBanner(null)}
                        className="text-[11px] font-bold text-[#7A6B60] underline cursor-pointer"
                      >
                        關閉
                      </button>
                    </div>
                  </div>
                  {batchResultBanner.failed.length > 0 && (
                    <div className="text-[11px] font-mono text-[#8A2A2A] bg-[#FAF5EA] border border-[#E5B8B8] rounded-xl p-2 break-all">
                      失敗 UID：{batchResultBanner.failed.join(', ')}
                    </div>
                  )}
                </div>
              )}

              {/* View Mode Switch + UID Lookup */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="inline-flex bg-[#EFE7D6] p-1 rounded-xl border border-[#E2D8C4] self-start">
                  <button
                    type="button"
                    disabled={batchExecuting}
                    onClick={() => setUsersViewMode('created')}
                    className={`min-h-[34px] px-3.5 rounded-lg text-xs font-black transition-colors cursor-pointer disabled:opacity-50 ${
                      usersViewMode === 'created'
                        ? 'bg-[#2D4A3A] text-white shadow-xs'
                        : 'text-[#5E554C] hover:text-[#2D4A3A]'
                    }`}
                  >
                    依註冊日期
                  </button>
                  <button
                    type="button"
                    disabled={batchExecuting}
                    onClick={() => {
                      setUsersViewMode('last_active');
                      if (!lastActiveBucket.loaded && !lastActiveBucket.loading) {
                        void loadLastActiveUsersPage(lastActiveFilter, false, null);
                      }
                    }}
                    className={`min-h-[34px] px-3.5 rounded-lg text-xs font-black transition-colors cursor-pointer disabled:opacity-50 ${
                      usersViewMode === 'last_active'
                        ? 'bg-[#2D4A3A] text-white shadow-xs'
                        : 'text-[#5E554C] hover:text-[#2D4A3A]'
                    }`}
                  >
                    依最後使用
                  </button>
                </div>

                <form onSubmit={handleSearchUserByUid} className="flex gap-1.5">
                  <div className="relative flex-1 sm:w-52">
                    <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#8F8473]" />
                    <input
                      type="text"
                      value={uidSearchInput}
                      onChange={(e) => {
                        setUidSearchInput(e.target.value);
                        if (!e.target.value.trim()) setUidSearchResult(undefined);
                      }}
                      placeholder="依 UID 查找"
                      className="w-full h-[38px] pl-8 pr-7 rounded-xl bg-white border border-[#E2D8C4] text-xs font-mono font-bold outline-none focus:border-[#2D4A3A]"
                    />
                    {(uidSearchInput || uidSearchResult !== undefined) && (
                      <button
                        type="button"
                        onClick={() => {
                          setUidSearchInput('');
                          setUidSearchResult(undefined);
                        }}
                        aria-label="清除 UID 查找"
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded text-[#8F8473] hover:text-[#2D4A3A] flex items-center justify-center cursor-pointer"
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={uidSearchLoading || !uidSearchInput.trim()}
                    className="h-[38px] px-3 rounded-xl bg-[#2D4A3A] text-white text-xs font-black disabled:opacity-45 cursor-pointer whitespace-nowrap"
                  >
                    {uidSearchLoading ? '查找中' : '查找'}
                  </button>
                </form>
              </div>

              {/* Sub-filters for active View Mode */}
              {usersViewMode === 'created' ? (
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { id: 'all', label: '全部帳號' },
                      { id: 'pending', label: '待審核' },
                      { id: 'active', label: '已啟用' },
                      { id: 'disabled', label: '已停用' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      disabled={batchExecuting}
                      onClick={() => {
                        setUserFilter(item.id);
                        setSelectedUids(new Set());
                        setBatchResultBanner(null);
                        setHourlyModeDays({});
                        setLegacyShown(false);
                        setLegacyUsers([]);
                        setLegacyCursor(null);
                        setLegacyHasMore(false);
                        void loadUsersOverview(item.id, daysLookback, {
                          preserveExpandedKeys: expandedDateKeys,
                        });
                      }}
                      className={`min-h-[38px] px-3 rounded-xl text-xs font-bold border transition-colors cursor-pointer disabled:opacity-50 ${
                        userFilter === item.id
                          ? 'bg-[#5D7A64] text-white border-[#496350]'
                          : 'bg-white text-[#5E554C] border-[#E2D8C4] hover:border-[#5D7A64]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { id: 'recent', label: `近 ${ACTIVE_DAYS} 天` },
                      { id: 'mid_idle', label: `${ACTIVE_DAYS + 1}–${IDLE_DAYS} 天` },
                      { id: 'deep_idle', label: `${IDLE_DAYS} 天以上未使用` },
                      { id: 'never_created', label: '從未建立行程' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      disabled={batchExecuting}
                      onClick={() => {
                        setLastActiveFilter(item.id);
                        setBatchResultBanner(null);
                        void loadLastActiveUsersPage(item.id, false, null);
                      }}
                      className={`min-h-[38px] px-3 rounded-xl text-xs font-bold border transition-colors cursor-pointer disabled:opacity-50 ${
                        lastActiveFilter === item.id
                          ? 'bg-[#5D7A64] text-white border-[#496350]'
                          : 'bg-white text-[#5E554C] border-[#E2D8C4] hover:border-[#5D7A64]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}

              {/* UID Lookup Result */}
              {uidSearchResult !== undefined && (
                <div className="bg-[#FFFDF8] border border-[#C9BC9F] rounded-2xl p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-[#2D4A3A]">UID 查詢結果</span>
                    <button
                      type="button"
                      onClick={() => {
                        setUidSearchInput('');
                        setUidSearchResult(undefined);
                      }}
                      className="text-[11px] font-bold text-[#7A6B60] underline cursor-pointer"
                    >
                      收起
                    </button>
                  </div>
                  {uidSearchResult === null ? (
                    <p className="text-xs font-bold text-[#8F8473] py-2 text-center">
                      找不到該 UID 對應的帳號資料
                    </p>
                  ) : (
                    <AdminUserCard
                      user={uidSearchResult}
                      isSelfAdmin={uidSearchResult.uid === currentUid || uidSearchResult.uid === ADMIN_UID}
                      isSelected={selectedUids.has(uidSearchResult.uid)}
                      onToggleSelect={toggleSelectSingleUid}
                      busy={savingUserUid === uidSearchResult.uid}
                      batchBusy={batchExecuting}
                      copiedId={copiedId}
                      onCopyUid={handleCopy}
                      draftQuotaStr={quotaDrafts[uidSearchResult.uid] ?? String(uidSearchResult.tripQuota)}
                      draftCreatedStr={
                        tripsCreatedDrafts[uidSearchResult.uid] ?? String(uidSearchResult.tripsCreated)
                      }
                      draftNote={noteDrafts[uidSearchResult.uid] ?? ''}
                      onChangeQuotaDraft={(uid, val) =>
                        setQuotaDrafts((prev) => ({ ...prev, [uid]: val }))
                      }
                      onChangeCreatedDraft={(uid, val) =>
                        setTripsCreatedDrafts((prev) => ({ ...prev, [uid]: val }))
                      }
                      onChangeNoteDraft={(uid, val) =>
                        setNoteDrafts((prev) => ({ ...prev, [uid]: val }))
                      }
                      onQuickStatusChange={handleQuickStatusChange}
                      onSaveQuotaAndNote={handleSaveQuotaAndNote}
                      onResetTripsCreated={handleResetTripsCreated}
                      activeDays={ACTIVE_DAYS}
                      idleDays={IDLE_DAYS}
                      usageState={usageStatsMap[uidSearchResult.uid]}
                      onFetchUsageStats={handleFetchUsageStats}
                    />
                  )}
                </div>
              )}

              {usersViewMode === 'created' ? (
              <>
              {/* Date-grouped list (non-zero days only) */}
              {(() => {
                const visibleDays = daySummaries.filter((d) => d.totalCount > 0);
                if (visibleDays.length === 0 && !daySummariesLoading) {
                  return (
                    <div className="bg-white border border-dashed border-[#E2D8C4] rounded-2xl p-8 text-center text-sm font-bold text-[#8F8473]">
                      最近 {daysLookback} 天內沒有符合條件的新註冊帳號
                    </div>
                  );
                }

                return (
                  <div className="space-y-3">
                    {visibleDays.map((day) => {
                      const isExpanded = Boolean(expandedDateKeys[day.dateKey]);
                      const bucket = dayBuckets[day.dateKey] ?? EMPTY_BUCKET;
                      const isHourlyOn = Boolean(hourlyModeDays[day.dateKey]);
                      const dateLabel = formatAdminDateLabel(day.dateKey);
                      const showSubDate = dateLabel === '今天' || dateLabel === '昨天';

                      // Collect loaded items for this day (either day bucket or hour buckets if in remote hourly mode)
                      const hourPrefix = `${day.dateKey}_`;
                      const loadedFromHours = Object.keys(hourBuckets)
                        .filter((k) => k.startsWith(hourPrefix))
                        .flatMap((k) => hourBuckets[k].items);
                      const allDayLoadedMap = new Map<string, UserProfile>();
                      for (const u of bucket.items) allDayLoadedMap.set(u.uid, u);
                      for (const u of loadedFromHours) allDayLoadedMap.set(u.uid, u);
                      const dayLoadedItems = Array.from(allDayLoadedMap.values());

                      const dayEligibleLoadedUids = sanitizeBatchTargetUids(
                        dayLoadedItems.map((u) => u.uid),
                        currentUid
                      );
                      const daySelectedCount = dayEligibleLoadedUids.filter((id) =>
                        selectedUids.has(id)
                      ).length;
                      const dayAllLoadedSelected =
                        dayEligibleLoadedUids.length > 0 &&
                        daySelectedCount === dayEligibleLoadedUids.length;
                      const daySomeSelected =
                        daySelectedCount > 0 && daySelectedCount < dayEligibleLoadedUids.length;
                      const hasUnloadedInDay = dayLoadedItems.length < day.totalCount;

                      return (
                        <div
                          key={day.dateKey}
                          className="bg-white border border-[#E2D8C4] rounded-2xl shadow-xs overflow-hidden"
                        >
                          {/* Day Group Header */}
                          <div
                            role="button"
                            tabIndex={0}
                            onClick={() => handleToggleDayExpand(day.dateKey)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handleToggleDayExpand(day.dateKey);
                              }
                            }}
                            className="px-3.5 sm:px-4 py-3 flex items-center justify-between gap-2 hover:bg-[#FAF5EA]/70 transition-colors cursor-pointer"
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <IndeterminateCheckbox
                                checked={dayAllLoadedSelected}
                                indeterminate={daySomeSelected}
                                disabled={dayEligibleLoadedUids.length === 0 || batchExecuting}
                                ariaLabel={`選取 ${dateLabel} 已載入的全部帳號`}
                                title={
                                  dayEligibleLoadedUids.length === 0
                                    ? '請先展開此日或按右側「載入此組全部」'
                                    : `選取已載入的 ${dayEligibleLoadedUids.length} 位帳號`
                                }
                                onChange={() => toggleSelectGroupUids(dayEligibleLoadedUids)}
                              />

                              <span className="text-[#5E554C] flex-shrink-0">
                                {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                              </span>

                              <div className="min-w-0 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                <span className="font-black text-sm text-[#2D4A3A]">
                                  {dateLabel}
                                </span>
                                {showSubDate && (
                                  <span className="text-[11px] font-bold text-[#8F8473]">
                                    {formatAdminDateSubLabel(day.dateKey)}
                                  </span>
                                )}
                                <span className="text-xs font-bold text-[#2B2420] tabular-nums">
                                  · {day.totalCount} 位
                                </span>
                                {day.pendingCount !== null && day.pendingCount > 0 && (
                                  <span className="text-xs font-bold text-[#7A4E00] tabular-nums">
                                    · 待審核 {day.pendingCount}
                                  </span>
                                )}
                                {day.autoApprovedCount !== null && day.autoApprovedCount > 0 && (
                                  <span className="text-xs font-bold text-[#1E5278] tabular-nums">
                                    · 自動核准 {day.autoApprovedCount}
                                  </span>
                                )}
                              </div>
                            </div>

                            {hasUnloadedInDay && (
                              <button
                                type="button"
                                disabled={bucket.loadingAll || batchExecuting}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleLoadAllForDayAndSelect(day);
                                }}
                                className="min-h-[32px] px-2.5 py-1 rounded-xl bg-[#FAF5EA] border border-[#E2D8C4] text-[11px] font-black text-[#2D4A3A] hover:border-[#2D4A3A] disabled:opacity-50 whitespace-nowrap flex-shrink-0 cursor-pointer"
                              >
                                {bucket.loadingAll
                                  ? '載入中...'
                                  : `載入此組全部（共 ${day.totalCount} 位）`}
                              </button>
                            )}
                          </div>

                          {/* Expanded Day Content */}
                          {isExpanded && (
                            <div className="border-t border-[#EFE7D6] bg-[#FAF5EA]/55 p-3 sm:p-3.5 space-y-3">
                              {day.totalCount > HOURLY_SPLIT_THRESHOLD && (
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-bold text-[#7A6B60] tabular-nums">
                                    該日共有 {day.totalCount} 位，可切換時段檢視
                                  </span>
                                  <button
                                    type="button"
                                    aria-pressed={isHourlyOn}
                                    onClick={() => void handleToggleHourlyMode(day.dateKey)}
                                    className={`min-h-[32px] px-3 rounded-xl text-xs font-black border flex items-center gap-1.5 cursor-pointer ${
                                      isHourlyOn
                                        ? 'bg-[#2D4A3A] text-white border-[#2D4A3A]'
                                        : 'bg-white text-[#2D4A3A] border-[#E2D8C4] hover:border-[#2D4A3A]'
                                    }`}
                                  >
                                    <Clock size={13} />
                                    <span>依小時</span>
                                  </button>
                                </div>
                              )}

                              {!isHourlyOn ? (
                                /* Flat Day User List */
                                <>
                                  {bucket.loading && !bucket.loaded ? (
                                    <div className="py-6 text-center text-xs font-bold text-[#8F8473]">
                                      讀取該日帳號中...
                                    </div>
                                  ) : bucket.items.length === 0 ? (
                                    <div className="py-5 text-center text-xs font-bold text-[#8F8473]">
                                      此日期目前無符合條件之帳號
                                    </div>
                                  ) : (
                                    <div className="space-y-2.5">
                                      {bucket.items.map((u) => (
                                        <AdminUserCard
                                          key={u.uid}
                                          user={u}
                                          isSelfAdmin={u.uid === currentUid || u.uid === ADMIN_UID}
                                          isSelected={selectedUids.has(u.uid)}
                                          onToggleSelect={toggleSelectSingleUid}
                                          busy={savingUserUid === u.uid}
                                          batchBusy={batchExecuting}
                                          copiedId={copiedId}
                                          onCopyUid={handleCopy}
                                          draftQuotaStr={quotaDrafts[u.uid] ?? String(u.tripQuota)}
                                          draftCreatedStr={
                                            tripsCreatedDrafts[u.uid] ?? String(u.tripsCreated)
                                          }
                                          draftNote={noteDrafts[u.uid] ?? ''}
                                          onChangeQuotaDraft={(uid, val) =>
                                            setQuotaDrafts((prev) => ({ ...prev, [uid]: val }))
                                          }
                                          onChangeCreatedDraft={(uid, val) =>
                                            setTripsCreatedDrafts((prev) => ({ ...prev, [uid]: val }))
                                          }
                                          onChangeNoteDraft={(uid, val) =>
                                            setNoteDrafts((prev) => ({ ...prev, [uid]: val }))
                                          }
                                          onQuickStatusChange={handleQuickStatusChange}
                                          onSaveQuotaAndNote={handleSaveQuotaAndNote}
                                          onResetTripsCreated={handleResetTripsCreated}
                                          activeDays={ACTIVE_DAYS}
                                          idleDays={IDLE_DAYS}
                                          usageState={usageStatsMap[u.uid]}
                                          onFetchUsageStats={handleFetchUsageStats}
                                        />
                                      ))}
                                    </div>
                                  )}

                                  {bucket.hasMore && (
                                    <button
                                      type="button"
                                      disabled={bucket.loading || bucket.loadingAll}
                                      onClick={() =>
                                        void loadDayUsersPage(
                                          day.dateKey,
                                          userFilter,
                                          true,
                                          bucket.cursor
                                        )
                                      }
                                      className="w-full min-h-[40px] py-2 rounded-xl bg-white border border-[#E2D8C4] text-xs font-black text-[#2D4A3A] hover:border-[#2D4A3A] disabled:opacity-50 cursor-pointer"
                                    >
                                      {bucket.loading
                                        ? '載入中...'
                                        : `載入更多（每批 ${ADMIN_USERS_PAGE_SIZE} 筆）`}
                                    </button>
                                  )}
                                </>
                              ) : (
                                /* Hourly Grouped View */
                                (() => {
                                  const canUseInMemoryHours = bucket.loaded && !bucket.hasMore;
                                  if (canUseInMemoryHours) {
                                    const localBuckets = groupUsersByLocalHour(bucket.items);
                                    return (
                                      <div className="space-y-2">
                                        {localBuckets.map((hb) => {
                                          const hKey = `${day.dateKey}_${hb.hour}`;
                                          const isHourExp = Boolean(expandedHours[hKey]);
                                          const hourEligible = sanitizeBatchTargetUids(
                                            hb.users.map((u) => u.uid),
                                            currentUid
                                          );
                                          const hSelCount = hourEligible.filter((id) =>
                                            selectedUids.has(id)
                                          ).length;
                                          return (
                                            <div
                                              key={hKey}
                                              className="bg-white border border-[#E2D8C4] rounded-xl overflow-hidden"
                                            >
                                              <div
                                                role="button"
                                                tabIndex={0}
                                                onClick={() =>
                                                  handleToggleHourExpand(day.dateKey, hb.hour, false)
                                                }
                                                onKeyDown={(e) => {
                                                  if (e.key === 'Enter' || e.key === ' ') {
                                                    e.preventDefault();
                                                    handleToggleHourExpand(day.dateKey, hb.hour, false);
                                                  }
                                                }}
                                                className="px-3 py-2.5 flex items-center gap-2.5 hover:bg-[#FAF5EA]/60 cursor-pointer"
                                              >
                                                <IndeterminateCheckbox
                                                  checked={
                                                    hourEligible.length > 0 &&
                                                    hSelCount === hourEligible.length
                                                  }
                                                  indeterminate={
                                                    hSelCount > 0 && hSelCount < hourEligible.length
                                                  }
                                                  disabled={hourEligible.length === 0 || batchExecuting}
                                                  ariaLabel={`選取 ${hb.label} 全部帳號`}
                                                  onChange={() => toggleSelectGroupUids(hourEligible)}
                                                />
                                                <span className="text-[#5E554C]">
                                                  {isHourExp ? (
                                                    <ChevronDown size={15} />
                                                  ) : (
                                                    <ChevronRight size={15} />
                                                  )}
                                                </span>
                                                <span className="text-xs font-black font-mono tabular-nums text-[#2B2420]">
                                                  {hb.label}（{hb.users.length} 位）
                                                </span>
                                              </div>
                                              {isHourExp && (
                                                <div className="border-t border-[#EFE7D6] p-2.5 space-y-2 bg-[#FAF5EA]/40">
                                                  {hb.users.map((u) => (
                                                    <AdminUserCard
                                                      key={u.uid}
                                                      user={u}
                                                      isSelfAdmin={
                                                        u.uid === currentUid || u.uid === ADMIN_UID
                                                      }
                                                      isSelected={selectedUids.has(u.uid)}
                                                      onToggleSelect={toggleSelectSingleUid}
                                                      busy={savingUserUid === u.uid}
                                                      batchBusy={batchExecuting}
                                                      copiedId={copiedId}
                                                      onCopyUid={handleCopy}
                                                      draftQuotaStr={
                                                        quotaDrafts[u.uid] ?? String(u.tripQuota)
                                                      }
                                                      draftCreatedStr={
                                                        tripsCreatedDrafts[u.uid] ??
                                                        String(u.tripsCreated)
                                                      }
                                                      draftNote={noteDrafts[u.uid] ?? ''}
                                                      onChangeQuotaDraft={(uid, val) =>
                                                        setQuotaDrafts((prev) => ({
                                                          ...prev,
                                                          [uid]: val,
                                                        }))
                                                      }
                                                      onChangeCreatedDraft={(uid, val) =>
                                                        setTripsCreatedDrafts((prev) => ({
                                                          ...prev,
                                                          [uid]: val,
                                                        }))
                                                      }
                                                      onChangeNoteDraft={(uid, val) =>
                                                        setNoteDrafts((prev) => ({
                                                          ...prev,
                                                          [uid]: val,
                                                        }))
                                                      }
                                                      onQuickStatusChange={handleQuickStatusChange}
                                                      onSaveQuotaAndNote={handleSaveQuotaAndNote}
                                                      onResetTripsCreated={handleResetTripsCreated}
                                                      activeDays={ACTIVE_DAYS}
                                                      idleDays={IDLE_DAYS}
                                                      usageState={usageStatsMap[u.uid]}
                                                      onFetchUsageStats={handleFetchUsageStats}
                                                    />
                                                  ))}
                                                </div>
                                              )}
                                            </div>
                                          );
                                        })}
                                      </div>
                                    );
                                  }

                                  if (hourSummariesLoading[day.dateKey]) {
                                    return (
                                      <div className="py-5 text-center text-xs font-bold text-[#8F8473]">
                                        讀取各小時統計中...
                                      </div>
                                    );
                                  }

                                  const remoteHours = hourSummariesMap[day.dateKey] ?? [];
                                  if (remoteHours.length === 0) {
                                    return (
                                      <div className="py-5 text-center text-xs font-bold text-[#8F8473]">
                                        此日期無依小時分組資料
                                      </div>
                                    );
                                  }

                                  return (
                                    <div className="space-y-2">
                                      {remoteHours.map((rh) => {
                                        const hKey = `${day.dateKey}_${rh.hour}`;
                                        const hBucket = hourBuckets[hKey] ?? EMPTY_BUCKET;
                                        const isHourExp = Boolean(expandedHours[hKey]);
                                        const hEligible = sanitizeBatchTargetUids(
                                          hBucket.items.map((u) => u.uid),
                                          currentUid
                                        );
                                        const hSelCount = hEligible.filter((id) =>
                                          selectedUids.has(id)
                                        ).length;
                                        const hasUnloadedHour = hBucket.items.length < rh.totalCount;

                                        return (
                                          <div
                                            key={hKey}
                                            className="bg-white border border-[#E2D8C4] rounded-xl overflow-hidden"
                                          >
                                            <div
                                              role="button"
                                              tabIndex={0}
                                              onClick={() =>
                                                handleToggleHourExpand(day.dateKey, rh.hour, true)
                                              }
                                              onKeyDown={(e) => {
                                                if (e.key === 'Enter' || e.key === ' ') {
                                                  e.preventDefault();
                                                  handleToggleHourExpand(day.dateKey, rh.hour, true);
                                                }
                                              }}
                                              className="px-3 py-2.5 flex items-center justify-between gap-2 hover:bg-[#FAF5EA]/60 cursor-pointer"
                                            >
                                              <div className="flex items-center gap-2.5 min-w-0">
                                                <IndeterminateCheckbox
                                                  checked={
                                                    hEligible.length > 0 &&
                                                    hSelCount === hEligible.length
                                                  }
                                                  indeterminate={
                                                    hSelCount > 0 && hSelCount < hEligible.length
                                                  }
                                                  disabled={hEligible.length === 0 || batchExecuting}
                                                  ariaLabel={`選取 ${rh.label} 已載入帳號`}
                                                  title={
                                                    hEligible.length === 0
                                                      ? '請先展開此時段或點「載入此組全部」'
                                                      : undefined
                                                  }
                                                  onChange={() => toggleSelectGroupUids(hEligible)}
                                                />
                                                <span className="text-[#5E554C]">
                                                  {isHourExp ? (
                                                    <ChevronDown size={15} />
                                                  ) : (
                                                    <ChevronRight size={15} />
                                                  )}
                                                </span>
                                                <span className="text-xs font-black font-mono tabular-nums text-[#2B2420]">
                                                  {rh.label}（{rh.totalCount} 位）
                                                </span>
                                              </div>

                                              {hasUnloadedHour && (
                                                <button
                                                  type="button"
                                                  disabled={hBucket.loadingAll || batchExecuting}
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    void handleLoadAllForHourAndSelect(
                                                      day.dateKey,
                                                      rh.hour,
                                                      rh.totalCount
                                                    );
                                                  }}
                                                  className="min-h-[30px] px-2.5 py-1 rounded-lg bg-[#FAF5EA] border border-[#E2D8C4] text-[11px] font-black text-[#2D4A3A] hover:border-[#2D4A3A] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                                                >
                                                  {hBucket.loadingAll
                                                    ? '載入中...'
                                                    : `載入此組全部（共 ${rh.totalCount} 位）`}
                                                </button>
                                              )}
                                            </div>

                                            {isHourExp && (
                                              <div className="border-t border-[#EFE7D6] p-2.5 space-y-2 bg-[#FAF5EA]/40">
                                                {hBucket.loading && !hBucket.loaded ? (
                                                  <div className="py-4 text-center text-xs font-bold text-[#8F8473]">
                                                    讀取該時段帳號中...
                                                  </div>
                                                ) : (
                                                  hBucket.items.map((u) => (
                                                    <AdminUserCard
                                                      key={u.uid}
                                                      user={u}
                                                      isSelfAdmin={
                                                        u.uid === currentUid || u.uid === ADMIN_UID
                                                      }
                                                      isSelected={selectedUids.has(u.uid)}
                                                      onToggleSelect={toggleSelectSingleUid}
                                                      busy={savingUserUid === u.uid}
                                                      batchBusy={batchExecuting}
                                                      copiedId={copiedId}
                                                      onCopyUid={handleCopy}
                                                      draftQuotaStr={
                                                        quotaDrafts[u.uid] ?? String(u.tripQuota)
                                                      }
                                                      draftCreatedStr={
                                                        tripsCreatedDrafts[u.uid] ??
                                                        String(u.tripsCreated)
                                                      }
                                                      draftNote={noteDrafts[u.uid] ?? ''}
                                                      onChangeQuotaDraft={(uid, val) =>
                                                        setQuotaDrafts((prev) => ({
                                                          ...prev,
                                                          [uid]: val,
                                                        }))
                                                      }
                                                      onChangeCreatedDraft={(uid, val) =>
                                                        setTripsCreatedDrafts((prev) => ({
                                                          ...prev,
                                                          [uid]: val,
                                                        }))
                                                      }
                                                      onChangeNoteDraft={(uid, val) =>
                                                        setNoteDrafts((prev) => ({
                                                          ...prev,
                                                          [uid]: val,
                                                        }))
                                                      }
                                                      onQuickStatusChange={handleQuickStatusChange}
                                                      onSaveQuotaAndNote={handleSaveQuotaAndNote}
                                                      onResetTripsCreated={handleResetTripsCreated}
                                                      activeDays={ACTIVE_DAYS}
                                                      idleDays={IDLE_DAYS}
                                                      usageState={usageStatsMap[u.uid]}
                                                      onFetchUsageStats={handleFetchUsageStats}
                                                    />
                                                  ))
                                                )}

                                                {hBucket.hasMore && (
                                                  <button
                                                    type="button"
                                                    disabled={hBucket.loading || hBucket.loadingAll}
                                                    onClick={() =>
                                                      void loadHourUsersPage(
                                                        day.dateKey,
                                                        rh.hour,
                                                        userFilter,
                                                        true,
                                                        hBucket.cursor
                                                      )
                                                    }
                                                    className="w-full min-h-[38px] py-1.5 rounded-xl bg-white border border-[#E2D8C4] text-xs font-black text-[#2D4A3A] hover:border-[#2D4A3A] disabled:opacity-50 cursor-pointer"
                                                  >
                                                    {hBucket.loading
                                                      ? '載入中...'
                                                      : `載入更多（每批 ${ADMIN_USERS_PAGE_SIZE} 筆）`}
                                                  </button>
                                                )}
                                              </div>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  );
                                })()
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}

              {/* Load previous 14 days button */}
              <button
                type="button"
                disabled={daySummariesLoading || batchExecuting}
                onClick={() => void loadMorePreviousDays()}
                className="w-full min-h-[44px] py-2.5 rounded-2xl bg-white border border-[#E2D8C4] text-xs font-black text-[#2D4A3A] hover:border-[#2D4A3A] disabled:opacity-50 cursor-pointer"
              >
                {daySummariesLoading ? '載入統計中...' : '再往前 14 天'}
              </button>

              {/* On-demand status-filtered legacy list (only when non-all filter is selected & explicitly clicked) */}
              {userFilter !== 'all' && (
                <div className="space-y-2.5">
                  {!legacyShown ? (
                    <div className="flex justify-center">
                      <button
                        type="button"
                        disabled={legacyLoading}
                        onClick={() => void loadLegacyStatusUsers(userFilter, false, null)}
                        className="px-3.5 py-2 rounded-xl bg-[#FAF5EA] border border-[#E2D8C4] text-[11px] font-black text-[#5E554C] hover:border-[#2D4A3A] disabled:opacity-50 cursor-pointer"
                      >
                        {legacyLoading
                          ? '載入中...'
                          : `載入此狀態全部清單（含無註冊日期舊帳號）`}
                      </button>
                    </div>
                  ) : (
                    <div className="bg-white border border-[#E2D8C4] rounded-2xl p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black text-[#2D4A3A]">
                          依「{USER_STATUS_LABEL[userFilter]}」狀態清單（含無註冊日期舊帳號）
                        </span>
                        <button
                          type="button"
                          onClick={() => setLegacyShown(false)}
                          className="text-[11px] font-bold text-[#7A6B60] underline cursor-pointer"
                        >
                          收起
                        </button>
                      </div>
                      {legacyUsers.length === 0 ? (
                        <p className="text-xs font-bold text-[#8F8473] text-center py-4">
                          沒有符合此狀態的帳號
                        </p>
                      ) : (
                        <div className="space-y-2.5">
                          {legacyUsers.map((u) => (
                            <AdminUserCard
                              key={u.uid}
                              user={u}
                              isSelfAdmin={u.uid === currentUid || u.uid === ADMIN_UID}
                              isSelected={selectedUids.has(u.uid)}
                              onToggleSelect={toggleSelectSingleUid}
                              busy={savingUserUid === u.uid}
                              batchBusy={batchExecuting}
                              copiedId={copiedId}
                              onCopyUid={handleCopy}
                              draftQuotaStr={quotaDrafts[u.uid] ?? String(u.tripQuota)}
                              draftCreatedStr={
                                tripsCreatedDrafts[u.uid] ?? String(u.tripsCreated)
                              }
                              draftNote={noteDrafts[u.uid] ?? ''}
                              onChangeQuotaDraft={(uid, val) =>
                                setQuotaDrafts((prev) => ({ ...prev, [uid]: val }))
                              }
                              onChangeCreatedDraft={(uid, val) =>
                                setTripsCreatedDrafts((prev) => ({ ...prev, [uid]: val }))
                              }
                              onChangeNoteDraft={(uid, val) =>
                                setNoteDrafts((prev) => ({ ...prev, [uid]: val }))
                              }
                              onQuickStatusChange={handleQuickStatusChange}
                              onSaveQuotaAndNote={handleSaveQuotaAndNote}
                              onResetTripsCreated={handleResetTripsCreated}
                              activeDays={ACTIVE_DAYS}
                              idleDays={IDLE_DAYS}
                              usageState={usageStatsMap[u.uid]}
                              onFetchUsageStats={handleFetchUsageStats}
                            />
                          ))}
                        </div>
                      )}
                      {legacyHasMore && (
                        <button
                          type="button"
                          disabled={legacyLoading}
                          onClick={() => void loadLegacyStatusUsers(userFilter, true, legacyCursor)}
                          className="w-full min-h-[40px] py-2 rounded-xl bg-[#FAF5EA] border border-[#E2D8C4] text-xs font-black text-[#2D4A3A] cursor-pointer"
                        >
                          {legacyLoading ? '載入中...' : '載入更多'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Legacy accounts without createdAt notice */}
              <p className="text-[11px] font-bold text-[#8F8473] text-center pt-1 pb-2">
                部分舊帳號沒有註冊日期，請從『全部帳號』外的狀態篩選或使用 UID 查找。
              </p>
              </>
              ) : (
              /* Last-active / Idle view mode */
              <div className="space-y-3">
                {(() => {
                  const eligibleLastActiveUids = sanitizeBatchTargetUids(
                    lastActiveBucket.items.map((u) => u.uid),
                    currentUid
                  );
                  const laSelectedCount = eligibleLastActiveUids.filter((id) =>
                    selectedUids.has(id)
                  ).length;
                  const laAllSelected =
                    eligibleLastActiveUids.length > 0 &&
                    laSelectedCount === eligibleLastActiveUids.length;
                  const laSomeSelected =
                    laSelectedCount > 0 && laSelectedCount < eligibleLastActiveUids.length;

                  return (
                    <>
                      {eligibleLastActiveUids.length > 0 && (
                        <div className="bg-white border border-[#E2D8C4] rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2">
                          <label className="flex items-center gap-2.5 text-xs font-black text-[#2D4A3A] cursor-pointer">
                            <IndeterminateCheckbox
                              checked={laAllSelected}
                              indeterminate={laSomeSelected}
                              disabled={batchExecuting}
                              ariaLabel="選取目前已載入的全部帳號"
                              onChange={() => toggleSelectGroupUids(eligibleLastActiveUids)}
                            />
                            <span>全選目前已載入（{eligibleLastActiveUids.length} 位）</span>
                          </label>
                          <span className="text-[11px] font-bold text-[#7A6B60] tabular-nums">
                            已載入 {lastActiveBucket.items.length} 位
                          </span>
                        </div>
                      )}

                      {lastActiveBucket.loading && !lastActiveBucket.loaded ? (
                        <div className="bg-white border border-[#E2D8C4] rounded-2xl p-8 text-center text-xs font-bold text-[#8F8473]">
                          讀取帳號清單中...
                        </div>
                      ) : lastActiveBucket.items.length === 0 ? (
                        <div className="bg-white border border-dashed border-[#E2D8C4] rounded-2xl p-8 text-center text-sm font-bold text-[#8F8473]">
                          目前沒有符合此條件的已啟用帳號
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {lastActiveBucket.items.map((u) => (
                            <AdminUserCard
                              key={u.uid}
                              user={u}
                              isSelfAdmin={u.uid === currentUid || u.uid === ADMIN_UID}
                              isSelected={selectedUids.has(u.uid)}
                              onToggleSelect={toggleSelectSingleUid}
                              busy={savingUserUid === u.uid}
                              batchBusy={batchExecuting}
                              copiedId={copiedId}
                              onCopyUid={handleCopy}
                              draftQuotaStr={quotaDrafts[u.uid] ?? String(u.tripQuota)}
                              draftCreatedStr={
                                tripsCreatedDrafts[u.uid] ?? String(u.tripsCreated)
                              }
                              draftNote={noteDrafts[u.uid] ?? ''}
                              onChangeQuotaDraft={(uid, val) =>
                                setQuotaDrafts((prev) => ({ ...prev, [uid]: val }))
                              }
                              onChangeCreatedDraft={(uid, val) =>
                                setTripsCreatedDrafts((prev) => ({ ...prev, [uid]: val }))
                              }
                              onChangeNoteDraft={(uid, val) =>
                                setNoteDrafts((prev) => ({ ...prev, [uid]: val }))
                              }
                              onQuickStatusChange={handleQuickStatusChange}
                              onSaveQuotaAndNote={handleSaveQuotaAndNote}
                              onResetTripsCreated={handleResetTripsCreated}
                              activeDays={ACTIVE_DAYS}
                              idleDays={IDLE_DAYS}
                              usageState={usageStatsMap[u.uid]}
                              onFetchUsageStats={handleFetchUsageStats}
                            />
                          ))}
                        </div>
                      )}

                      {lastActiveBucket.hasMore && (
                        <button
                          type="button"
                          disabled={lastActiveBucket.loading}
                          onClick={() =>
                            void loadLastActiveUsersPage(
                              lastActiveFilter,
                              true,
                              lastActiveBucket.cursor
                            )
                          }
                          className="w-full min-h-[42px] py-2 rounded-2xl bg-white border border-[#E2D8C4] text-xs font-black text-[#2D4A3A] hover:border-[#2D4A3A] disabled:opacity-50 cursor-pointer"
                        >
                          {lastActiveBucket.loading
                            ? '載入中...'
                            : `載入更多（每批 ${ADMIN_USERS_PAGE_SIZE} 筆）`}
                        </button>
                      )}

                      <p className="text-[11px] font-bold text-[#8F8473] text-center pt-1 pb-2 leading-relaxed">
                        部分舊帳號沒有「最後使用」紀錄，因 Firestore 排序查詢限制不會出現在『近 {ACTIVE_DAYS} 天／{ACTIVE_DAYS + 1}–{IDLE_DAYS} 天／{IDLE_DAYS} 天以上』清單中，但仍可在『依註冊日期』或『從未建立行程』中找到。
                      </p>
                    </>
                  );
                })()}
              </div>
              )}
            </div>
          )}

          {/* ================= TAB 2: TRIPS ================= */}
          {activeTab === 'trips' && (
            <div className="space-y-4">
              <form onSubmit={handleSearchTripByCode} className="flex gap-2">
                <div className="relative flex-1">
                  <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8F8473]" />
                  <input
                    type="text"
                    value={tripSearchCode}
                    onChange={(e) => {
                      const nextVal = e.target.value.toUpperCase();
                      setTripSearchCode(nextVal);
                      if (nextVal.trim() === '' && isTripSearchMode) {
                        setTripFilter('all');
                        setIsTripSearchMode(false);
                        void loadTrips(false);
                      }
                    }}
                    placeholder="依 6 碼行程代碼精準查詢（留空顯示全部）"
                    className="w-full min-h-[44px] pl-9 pr-9 rounded-xl bg-white border border-[#E2D8C4] text-xs sm:text-sm font-mono font-bold uppercase outline-none focus:border-[#2D4A3A]"
                  />
                  {(tripSearchCode || isTripSearchMode) && (
                    <button
                      type="button"
                      onClick={handleResetTripSearch}
                      aria-label="清除搜尋並顯示全部行程"
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg text-[#8F8473] hover:text-[#2D4A3A] hover:bg-[#FAF5EA] flex items-center justify-center cursor-pointer"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  className="min-h-[44px] px-4 rounded-xl bg-[#2D4A3A] text-white text-xs font-black whitespace-nowrap cursor-pointer"
                >
                  {tripSearchCode.trim() ? '查詢' : '顯示全部'}
                </button>
              </form>

              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'all', label: '全部行程' },
                    { id: 'restricted', label: '已鎖定 / 已到期' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTripFilter(item.id)}
                    className={`min-h-[38px] px-3 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      tripFilter === item.id
                        ? 'bg-[#5D7A64] text-white border-[#496350]'
                        : 'bg-white text-[#5E554C] border-[#E2D8C4] hover:border-[#5D7A64]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {visibleTrips.length === 0 && !tripsLoading ? (
                <div className="bg-white border border-dashed border-[#E2D8C4] rounded-2xl p-8 text-center text-sm font-bold text-[#8F8473] space-y-3">
                  <p>目前列表沒有符合條件的行程（可用上方代碼查詢或點顯示全部）</p>
                  {(isTripSearchMode || tripFilter !== 'all') && (
                    <button
                      type="button"
                      onClick={handleResetTripSearch}
                      className="px-4 py-2 rounded-xl bg-[#FAF5EA] border border-[#E2D8C4] text-xs font-black text-[#2D4A3A] hover:border-[#2D4A3A] cursor-pointer"
                    >
                      顯示全部行程
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  {visibleTrips.map((trip) => {
                    const expired = isTripExpired(trip.limits);
                    const isEditing = editingTripId === trip.id;
                    const busy = savingTripId === trip.id;
                    const expLabel = trip.limits.expiresAt
                      ? formatDateInputValue(trip.limits.expiresAt) || '已設定'
                      : '無期限';

                    return (
                      <div
                        key={trip.id}
                        className="bg-white border border-[#E2D8C4] rounded-2xl p-4 shadow-xs space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-black text-sm text-[#2B2420] truncate">
                                {trip.name}
                              </span>
                              <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-black bg-[#FAF5EA] border border-[#E2D8C4] text-[#4A3B32]">
                                {trip.id}
                              </span>
                              {trip.limits.locked && (
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#F6DEDE] text-[#8A2A2A] border border-[#E5B8B8]">
                                  已鎖定唯讀
                                </span>
                              )}
                              {expired && (
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#F6DEDE] text-[#8A2A2A] border border-[#E5B8B8]">
                                  已到期
                                </span>
                              )}
                            </div>

                            {(() => {
                              const ownerContact = trip.ownerUid ? ownerContacts[trip.ownerUid] : undefined;
                              return (
                                <div className="mt-1.5 space-y-1 text-[11px] text-[#5E554C] font-bold">
                                  <div>
                                    <span>
                                      擁有者：{trip.ownerUid ? <code className="font-mono break-all">{trip.ownerUid}</code> : '尚未綁定'}
                                    </span>
                                    {trip.ownerUid && (
                                      <div className="text-[11px] font-bold text-[#2D4A3A] mt-0.5 break-all">
                                        帳號 Email：
                                        {ownerContact?.email
                                          ? ownerContact.displayName &&
                                            ownerContact.displayName !== ownerContact.email.split('@')[0]
                                            ? `${ownerContact.email}（${ownerContact.displayName}）`
                                            : ownerContact.email
                                          : ownerContactsLoading
                                          ? '讀取中...'
                                          : '查無帳號資料'}
                                      </div>
                                    )}
                                  </div>
                                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                                    <span>
                                      天數：{trip.dayCount} / {trip.limits.maxDays}
                                    </span>
                                    <span>
                                      人數：{trip.memberCount} / {trip.limits.maxMembers}
                                    </span>
                                    <span>到期：{expLabel}</span>
                                  </div>
                                </div>
                              );
                            })()}
                          </div>

                          <button
                            type="button"
                            onClick={() => openTripEditor(trip)}
                            className="min-h-[38px] px-3 rounded-xl bg-[#FAF5EA] border border-[#E2D8C4] text-[#2D4A3A] text-xs font-black flex items-center gap-1 hover:border-[#2D4A3A] flex-shrink-0 cursor-pointer"
                          >
                            <Settings2 size={14} />
                            <span>{isEditing ? '收合' : '設定 / 指派'}</span>
                          </button>
                        </div>

                        {isEditing && (
                          <div className="pt-3 border-t border-[#EFE7D6] space-y-4">
                            {/* Limits Section */}
                            <div className="bg-[#FAF5EA] border border-[#E2D8C4] rounded-xl p-3.5 space-y-3">
                              <h4 className="text-xs font-black text-[#2D4A3A]">限制設定（上限與唯讀鎖定）</h4>
                              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                                <div>
                                  <label className="block text-[11px] font-bold text-[#5E554C] mb-1">
                                    最大天數
                                  </label>
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    value={limitMaxDaysInput}
                                    placeholder="14"
                                    onChange={(e) => setLimitMaxDaysInput(e.target.value.replace(/[^\d]/g, ''))}
                                    className="w-full h-10 px-2.5 rounded-lg bg-white border border-[#E2D8C4] font-mono font-bold text-sm"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[11px] font-bold text-[#5E554C] mb-1">
                                    人數上限
                                  </label>
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    value={limitMaxMembersInput}
                                    placeholder="10"
                                    onChange={(e) => setLimitMaxMembersInput(e.target.value.replace(/[^\d]/g, ''))}
                                    className="w-full h-10 px-2.5 rounded-lg bg-white border border-[#E2D8C4] font-mono font-bold text-sm"
                                  />
                                </div>
                                <div className="col-span-2 sm:col-span-1">
                                  <label className="block text-[11px] font-bold text-[#5E554C] mb-1">
                                    到期日（空＝無期限）
                                  </label>
                                  <input
                                    type="date"
                                    value={limitExpiresDate}
                                    onChange={(e) => setLimitExpiresDate(e.target.value)}
                                    className="w-full h-10 px-2.5 rounded-lg bg-white border border-[#E2D8C4] font-mono font-bold text-xs"
                                  />
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleAddExpiryDays(30)}
                                    className="px-2.5 py-1 rounded-lg bg-white border border-[#E2D8C4] text-[11px] font-bold hover:border-[#5D7A64] cursor-pointer"
                                  >
                                    +30 天
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleAddExpiryDays(90)}
                                    className="px-2.5 py-1 rounded-lg bg-white border border-[#E2D8C4] text-[11px] font-bold hover:border-[#5D7A64] cursor-pointer"
                                  >
                                    +90 天
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setLimitExpiresDate('')}
                                    className="px-2.5 py-1 rounded-lg bg-white border border-[#E2D8C4] text-[11px] font-bold hover:border-[#5D7A64] cursor-pointer"
                                  >
                                    設為無期限
                                  </button>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => setLimitLocked((v) => !v)}
                                  className={`min-h-[36px] px-3 rounded-xl text-xs font-black border flex items-center gap-1.5 cursor-pointer ${
                                    limitLocked
                                      ? 'bg-[#F6DEDE] text-[#8A2A2A] border-[#E5B8B8]'
                                      : 'bg-white text-[#2D4A3A] border-[#E2D8C4]'
                                  }`}
                                >
                                  {limitLocked ? <Lock size={13} /> : <Unlock size={13} />}
                                  <span>{limitLocked ? '已鎖定（點擊解鎖）' : '未鎖定（點擊鎖定）'}</span>
                                </button>
                              </div>

                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleSaveTripLimits(trip.id)}
                                className="w-full min-h-[42px] rounded-xl bg-[#5D7A64] hover:bg-[#496350] text-white text-xs font-black disabled:opacity-50 cursor-pointer"
                              >
                                {busy ? '儲存中...' : '儲存行程限制'}
                              </button>
                            </div>

                            {/* Owner Assignment Section */}
                            <div className="bg-[#FAF5EA] border border-[#E2D8C4] rounded-xl p-3.5 space-y-2.5">
                              <h4 className="text-xs font-black text-[#2D4A3A] flex items-center gap-1.5">
                                <UserCheck size={14} />
                                <span>轉移／重設擁有者</span>
                              </h4>
                              <input
                                type="text"
                                value={assignOwnerUid}
                                onChange={(e) => setAssignOwnerUid(e.target.value)}
                                placeholder="輸入目標使用者的 UID"
                                className="w-full h-10 px-3 rounded-lg bg-white border border-[#E2D8C4] font-mono text-xs font-bold outline-none focus:border-[#2D4A3A]"
                              />

                              {users.length > 0 && (
                                <select
                                  value=""
                                  onChange={(e) => {
                                    if (e.target.value) setAssignOwnerUid(e.target.value);
                                  }}
                                  className="w-full h-9 px-2.5 rounded-lg bg-white border border-[#E2D8C4] text-xs font-bold text-[#4A3B32]"
                                >
                                  <option value="">從已載入帳號中快速挑選...</option>
                                  {users
                                    .filter((u) => u.status === 'active')
                                    .map((u) => (
                                      <option key={u.uid} value={u.uid}>
                                        {u.displayName} ({u.email})
                                      </option>
                                    ))}
                                </select>
                              )}

                              <div className="flex items-center justify-between gap-2 pt-1">
                                <label className="flex items-center gap-2 text-xs font-bold text-[#5E554C] cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={keepExistingMembers}
                                    onChange={(e) => setKeepExistingMembers(e.target.checked)}
                                    className="rounded"
                                  />
                                  <span>保留原有成員存取權限</span>
                                </label>
                                <button
                                  type="button"
                                  disabled={busy || !assignOwnerUid.trim()}
                                  onClick={() => handleAssignTripOwner(trip.id)}
                                  className="min-h-[38px] px-4 rounded-xl bg-[#2D4A3A] text-white text-xs font-black disabled:opacity-50 cursor-pointer"
                                >
                                  確認指派
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {tripsHasMore && !tripSearchCode.trim() && (
                <button
                  type="button"
                  disabled={tripsLoading}
                  onClick={() => loadTrips(true, tripsCursor)}
                  className="w-full min-h-[44px] py-2.5 rounded-2xl bg-white border border-[#E2D8C4] text-xs font-black text-[#2D4A3A] hover:border-[#2D4A3A] disabled:opacity-50 cursor-pointer"
                >
                  {tripsLoading ? '載入中...' : `載入更多行程（每次最多 ${ADMIN_PAGE_SIZE} 筆）`}
                </button>
              )}
            </div>
          )}

          {/* ================= TAB 3: INVITES ================= */}
          {activeTab === 'invites' && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'all', label: '全部邀請碼' },
                    { id: 'active', label: '啟用中' },
                    { id: 'inactive', label: '已停用' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setInviteFilter(item.id);
                      loadInvites(item.id, false);
                    }}
                    className={`min-h-[38px] px-3 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      inviteFilter === item.id
                        ? 'bg-[#5D7A64] text-white border-[#496350]'
                        : 'bg-white text-[#5E554C] border-[#E2D8C4] hover:border-[#5D7A64]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {invites.length === 0 && !invitesLoading ? (
                <div className="bg-white border border-dashed border-[#E2D8C4] rounded-2xl p-8 text-center text-sm font-bold text-[#8F8473]">
                  目前沒有符合條件的 8 碼邀請碼
                </div>
              ) : (
                <div className="space-y-3">
                  {invites.map((inv) => {
                    const busy = busyInviteCode === inv.code;
                    const confirmingDelete = confirmDeleteInviteCode === inv.code;
                    return (
                      <div
                        key={inv.code}
                        className="bg-white border border-[#E2D8C4] rounded-2xl p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-black text-base text-[#2D4A3A] tracking-wider">
                              {inv.code}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                                inv.active
                                  ? 'bg-[#DCEFE2] text-[#1E5A38] border-[#BBDDC6]'
                                  : 'bg-[#F6DEDE] text-[#8A2A2A] border-[#E5B8B8]'
                              }`}
                            >
                              {inv.active ? '啟用中' : '已停用'}
                            </span>
                            <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-bold bg-[#FAF5EA] border border-[#E2D8C4]">
                              行程 {inv.tripId}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#5E554C] font-bold flex flex-wrap gap-x-3">
                            <span>
                              已使用：{inv.usedCount} / {inv.maxUses}
                            </span>
                            <span>到期：{inv.expiresAt ? formatDateInputValue(inv.expiresAt) : '無期限'}</span>
                            <span className="truncate">建立者：{inv.createdBy}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 flex-shrink-0">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleToggleInvite(inv)}
                            className={`min-h-[38px] px-3 rounded-xl text-xs font-black border cursor-pointer disabled:opacity-50 ${
                              inv.active
                                ? 'bg-[#FFF0C7] text-[#7A4E00] border-[#E7D4AF]'
                                : 'bg-[#DCEFE2] text-[#1E5A38] border-[#BBDDC6]'
                            }`}
                          >
                            {inv.active ? '停用' : '啟用'}
                          </button>
                          {confirmingDelete ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleDeleteInvite(inv.code)}
                                className="min-h-[38px] px-3 rounded-xl bg-[#8A2A2A] text-white text-xs font-black cursor-pointer"
                              >
                                確定刪除
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteInviteCode(null)}
                                className="min-h-[38px] px-2.5 rounded-xl bg-white border border-[#E2D8C4] text-xs font-bold cursor-pointer"
                              >
                                取消
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setConfirmDeleteInviteCode(inv.code)}
                              aria-label={`刪除邀請碼 ${inv.code}`}
                              className="min-w-[38px] min-h-[38px] rounded-xl bg-white border border-[#E2D8C4] text-[#8A2A2A] hover:bg-[#F6DEDE]/40 flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {invitesHasMore && (
                <button
                  type="button"
                  disabled={invitesLoading}
                  onClick={() => loadInvites(inviteFilter, true, invitesCursor)}
                  className="w-full min-h-[44px] py-2.5 rounded-2xl bg-white border border-[#E2D8C4] text-xs font-black text-[#2D4A3A] hover:border-[#2D4A3A] disabled:opacity-50 cursor-pointer"
                >
                  {invitesLoading ? '載入中...' : `載入更多邀請碼（每次最多 ${ADMIN_PAGE_SIZE} 筆）`}
                </button>
              )}
            </div>
          )}

          {/* ================= TAB 4: CONFIG ================= */}
          {activeTab === 'config' && (
            <form onSubmit={handleSaveConfig} className="space-y-4">
              <div className="bg-white border border-[#E2D8C4] rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs">
                <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#EFE7D6]">
                  <div>
                    <h3 className="text-sm font-black text-[#2D4A3A]">開放新帳號註冊</h3>
                    <p className="text-xs text-[#5E554C] mt-0.5">
                      關閉後，尚未建立過檔案的新使用者登入時將看到「目前暫停註冊」
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={appConfig.allowSignup}
                    onClick={() =>
                      setAppConfig((prev) => ({ ...prev, allowSignup: !prev.allowSignup }))
                    }
                    className={`min-h-[38px] px-3.5 rounded-xl text-xs font-black border whitespace-nowrap flex-shrink-0 transition-colors cursor-pointer ${
                      appConfig.allowSignup
                        ? 'bg-[#DCEFE2] text-[#1E5A38] border-[#BBDDC6]'
                        : 'bg-[#F6DEDE] text-[#8A2A2A] border-[#E5B8B8]'
                    }`}
                  >
                    {appConfig.allowSignup ? '已開放' : '已暫停'}
                  </button>
                </div>

                {/* 自動核准獨立開關（Google / Email） */}
                <div className="space-y-3 pb-3 border-b border-[#EFE7D6]">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-black text-[#2D4A3A]">Google 帳號自動核准</h3>
                        {!appConfig.allowSignup && (
                          <span className="text-[11px] font-bold text-[#8F8473]">
                            目前已暫停註冊
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#5E554C] mt-0.5">
                        開啟後，用 Google 登入的新使用者會直接啟用並取得預設額度。
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={appConfig.autoApproveGoogle}
                      onClick={() =>
                        setAppConfig((prev) => ({
                          ...prev,
                          autoApproveGoogle: !prev.autoApproveGoogle,
                        }))
                      }
                      className={`min-h-[38px] px-3.5 rounded-xl text-xs font-black border whitespace-nowrap flex-shrink-0 transition-colors cursor-pointer ${
                        appConfig.autoApproveGoogle
                          ? 'bg-[#DCEFE2] text-[#1E5A38] border-[#BBDDC6]'
                          : 'bg-[#FAF5EA] text-[#5E554C] border-[#E2D8C4]'
                      }`}
                    >
                      {appConfig.autoApproveGoogle ? '已開啟' : '已關閉'}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-black text-[#2D4A3A]">Email 帳號自動核准</h3>
                        {!appConfig.allowSignup && (
                          <span className="text-[11px] font-bold text-[#8F8473]">
                            目前已暫停註冊
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#5E554C] mt-0.5">
                        開啟後，用 Email 註冊的新使用者會直接啟用並取得預設額度。Email 不需要驗證，較容易被大量註冊濫用，請留意。
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={appConfig.autoApproveEmail}
                      onClick={() =>
                        setAppConfig((prev) => ({
                          ...prev,
                          autoApproveEmail: !prev.autoApproveEmail,
                        }))
                      }
                      className={`min-h-[38px] px-3.5 rounded-xl text-xs font-black border whitespace-nowrap flex-shrink-0 transition-colors cursor-pointer ${
                        appConfig.autoApproveEmail
                          ? 'bg-[#DCEFE2] text-[#1E5A38] border-[#BBDDC6]'
                          : 'bg-[#FAF5EA] text-[#5E554C] border-[#E2D8C4]'
                      }`}
                    >
                      {appConfig.autoApproveEmail ? '已開啟' : '已關閉'}
                    </button>
                  </div>

                  <p className="text-[11px] font-bold text-[#7A6B60] leading-relaxed">
                    開啟期間任何人都能註冊並使用，請留意免費額度，並定期到使用者列表檢查新註冊。
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-black text-[#2B2420] mb-1">
                      新帳號預設建立行程額度
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={configInputs.defaultTripQuota}
                      placeholder="1"
                      onChange={(e) => {
                        const cleaned = e.target.value.replace(/[^\d]/g, '');
                        setConfigInputs((prev) => ({ ...prev, defaultTripQuota: cleaned }));
                      }}
                      className="w-full h-11 px-3 rounded-xl border border-[#E2D8C4] font-mono font-bold text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-black text-[#2B2420] mb-1">
                      新行程預設最大天數
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={configInputs.defaultMaxDays}
                      placeholder="14"
                      onChange={(e) => {
                        const cleaned = e.target.value.replace(/[^\d]/g, '');
                        setConfigInputs((prev) => ({ ...prev, defaultMaxDays: cleaned }));
                      }}
                      className="w-full h-11 px-3 rounded-xl border border-[#E2D8C4] font-mono font-bold text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-black text-[#2B2420] mb-1">
                      新行程預設人數上限
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={configInputs.defaultMaxMembers}
                      placeholder="10"
                      onChange={(e) => {
                        const cleaned = e.target.value.replace(/[^\d]/g, '');
                        setConfigInputs((prev) => ({ ...prev, defaultMaxMembers: cleaned }));
                      }}
                      className="w-full h-11 px-3 rounded-xl border border-[#E2D8C4] font-mono font-bold text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-black text-[#2B2420] mb-1">
                      新行程預設有效天數（0＝無期限）
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={configInputs.defaultValidDays}
                      placeholder="90"
                      onChange={(e) => {
                        const cleaned = e.target.value.replace(/[^\d]/g, '');
                        setConfigInputs((prev) => ({ ...prev, defaultValidDays: cleaned }));
                      }}
                      className="w-full h-11 px-3 rounded-xl border border-[#E2D8C4] font-mono font-bold text-sm"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={savingConfig || configLoading}
                  className="w-full min-h-[46px] rounded-xl bg-[#2D4A3A] text-white text-sm font-black hover:opacity-95 disabled:opacity-50 cursor-pointer"
                >
                  {savingConfig ? '儲存設定中...' : '儲存全站預設設定'}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Sticky Bottom Batch Action Bar */}
        {activeTab === 'users' && (selectedUids.size > 0 || batchExecuting) && (
          <div className="bg-white border-t-2 border-[#E2D8C4] px-4 py-2.5 flex items-center justify-between gap-2 flex-wrap flex-shrink-0 shadow-lg">
            <div className="text-xs sm:text-sm font-black text-[#2D4A3A] tabular-nums">
              {batchExecuting && batchProgress
                ? `已完成 ${batchProgress.completed} / 共 ${batchProgress.total}`
                : `已選取 ${selectedUids.size} 位`}
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
              <button
                type="button"
                disabled={batchExecuting}
                onClick={() => handleOpenBatchConfirm('approve')}
                className="min-h-[36px] px-3 rounded-xl bg-[#DCEFE2] text-[#1E5A38] border border-[#BBDDC6] text-xs font-black disabled:opacity-45 cursor-pointer"
              >
                核准
              </button>
              <button
                type="button"
                disabled={batchExecuting}
                onClick={() => handleOpenBatchConfirm('disable')}
                className="min-h-[36px] px-3 rounded-xl bg-[#FFF0C7] text-[#7A4E00] border border-[#E7D4AF] text-xs font-black disabled:opacity-45 cursor-pointer"
              >
                停用
              </button>
              <button
                type="button"
                disabled={batchExecuting}
                onClick={() => handleOpenBatchConfirm('delete')}
                className="min-h-[36px] px-3 rounded-xl bg-[#F6DEDE] text-[#8A2A2A] border border-[#E5B8B8] text-xs font-black disabled:opacity-45 cursor-pointer"
              >
                刪除
              </button>
              <button
                type="button"
                disabled={batchExecuting}
                onClick={() => setSelectedUids(new Set())}
                className="min-h-[36px] px-3 rounded-xl bg-[#FAF5EA] text-[#5E554C] border border-[#E2D8C4] text-xs font-bold disabled:opacity-45 cursor-pointer"
              >
                取消選取
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Batch Confirmation Modal */}
      {batchConfirmState && (
        <AdminBatchConfirmModal
          isOpen={true}
          action={batchConfirmState.action}
          preview={buildBatchPreview(batchConfirmState.targetUids, usersByUid)}
          tripsSummary={computeBatchTripsSummary(batchConfirmState.targetUids, usersByUid)}
          skippedActiveCount={batchConfirmState.skippedActiveCount}
          isExecuting={batchExecuting}
          progress={batchProgress}
          onClose={() => {
            if (!batchExecuting) setBatchConfirmState(null);
          }}
          onConfirm={() => void handleExecuteBatchAction()}
        />
      )}
    </div>,
    document.body
  );
};

export default AdminConsoleModal;
