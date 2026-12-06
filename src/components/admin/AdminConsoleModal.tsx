import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import {
  Check,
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
  assignAdminTripOwner,
  deleteAdminInvite,
  fetchAdminAppConfig,
  fetchAdminInvitesPage,
  fetchAdminTripById,
  fetchAdminTripsPage,
  fetchAdminUserContactsByUids,
  fetchAdminUsersPage,
  saveAdminAppConfig,
  toggleAdminInviteActive,
  updateAdminTripLimits,
  updateAdminUser,
  type AdminInviteFilter,
  type AdminUserContact,
  type AdminUserFilter,
} from '../../services/adminService';
import {
  filterAdminTrips,
  formatDateInputValue,
  parseDateInputToEndOfDay,
  type AdminTripFilter,
  type AdminTripSummary,
} from '../../utils/adminHelpers';
import { DEFAULT_APP_CONFIG, isTripExpired } from '../../utils/tripLimits';

export interface AdminConsoleModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUid: string;
}

type AdminTab = 'users' | 'trips' | 'invites' | 'config';

const USER_STATUS_LABEL: Record<UserStatus, string> = {
  pending: '待審核',
  active: '已啟用',
  disabled: '已停用',
};

const USER_STATUS_STYLE: Record<UserStatus, string> = {
  pending: 'bg-[#FFF0C7] text-[#7A4E00] border-[#E7D4AF]',
  active: 'bg-[#DCEFE2] text-[#1E5A38] border-[#BBDDC6]',
  disabled: 'bg-[#F6DEDE] text-[#8A2A2A] border-[#E5B8B8]',
};

export const AdminConsoleModal: React.FC<AdminConsoleModalProps> = ({
  isOpen,
  onClose,
  currentUid,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('users');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Users tab state
  const [userFilter, setUserFilter] = useState<AdminUserFilter>('all');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [usersCursor, setUsersCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [usersHasMore, setUsersHasMore] = useState(false);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersLoaded, setUsersLoaded] = useState(false);
  const [quotaDrafts, setQuotaDrafts] = useState<Record<string, string>>({});
  const [tripsCreatedDrafts, setTripsCreatedDrafts] = useState<Record<string, string>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [savingUserUid, setSavingUserUid] = useState<string | null>(null);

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

  // --- Users Loaders ---
  const loadUsers = useCallback(
    async (filter: AdminUserFilter, append = false, cursor: QueryDocumentSnapshot<DocumentData> | null = null) => {
      const reqId = ++usersReqIdRef.current;
      setUsersLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetchAdminUsersPage(filter, append ? cursor : null, ADMIN_PAGE_SIZE);
        if (!isMountedRef.current || reqId !== usersReqIdRef.current) return;
        setUsers((prev) => (append ? [...prev, ...res.items] : res.items));
        setUsersCursor(res.lastDoc);
        setUsersHasMore(res.hasMore);
        setQuotaDrafts((prev) => {
          const next = append ? { ...prev } : {};
          for (const u of res.items) next[u.uid] = String(u.tripQuota);
          return next;
        });
        setTripsCreatedDrafts((prev) => {
          const next = append ? { ...prev } : {};
          for (const u of res.items) next[u.uid] = String(u.tripsCreated);
          return next;
        });
        setNoteDrafts((prev) => {
          const next = append ? { ...prev } : {};
          for (const u of res.items) next[u.uid] = u.note || '';
          return next;
        });
      } catch (err) {
        if (!isMountedRef.current || reqId !== usersReqIdRef.current) return;
        setErrorMsg(err instanceof Error ? err.message : '讀取使用者失敗');
      } finally {
        if (isMountedRef.current && reqId === usersReqIdRef.current) {
          setUsersLoaded(true);
          setUsersLoading(false);
        }
      }
    },
    []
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
      loadUsers(userFilter, false);
    } else if (activeTab === 'trips' && !tripsLoaded && !autoTriggeredTabsRef.current.trips) {
      autoTriggeredTabsRef.current.trips = true;
      loadTrips(false);
    } else if (activeTab === 'invites' && !invitesLoaded && !autoTriggeredTabsRef.current.invites) {
      autoTriggeredTabsRef.current.invites = true;
      loadInvites(inviteFilter, false);
    } else if (activeTab === 'config' && !configLoaded && !autoTriggeredTabsRef.current.config) {
      autoTriggeredTabsRef.current.config = true;
      loadConfig();
    }
  }, [
    isOpen,
    activeTab,
    userFilter,
    inviteFilter,
    usersLoaded,
    tripsLoaded,
    invitesLoaded,
    configLoaded,
    loadUsers,
    loadTrips,
    loadInvites,
    loadConfig,
  ]);

  if (!isOpen) return null;

  const handleRefreshActiveTab = () => {
    if (activeTab === 'users') loadUsers(userFilter, false);
    else if (activeTab === 'trips') {
      const clean = tripSearchCode.trim().toUpperCase();
      if (clean && isTripSearchMode) {
        void executeSearchTripByCode(clean);
      } else {
        setTripSearchCode('');
        setTripFilter('all');
        setIsTripSearchMode(false);
        void loadTrips(false);
      }
    } else if (activeTab === 'invites') loadInvites(inviteFilter, false);
    else if (activeTab === 'config') loadConfig();
  };

  // --- User Actions ---
  const handleQuickStatusChange = async (user: UserProfile, status: UserStatus) => {
    if (savingUserUid) return;
    setSavingUserUid(user.uid);
    setErrorMsg(null);
    try {
      await updateAdminUser(user.uid, { status });
      setUsers((prev) => {
        const updated = prev.map((u) => (u.uid === user.uid ? { ...u, status } : u));
        return userFilter === 'all' ? updated : updated.filter((u) => u.status === userFilter);
      });
      showToast(`已將 ${user.displayName} 設為「${USER_STATUS_LABEL[status]}」`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '更新帳號狀態失敗');
    } finally {
      setSavingUserUid(null);
    }
  };

  const handleSaveQuotaAndNote = async (user: UserProfile) => {
    if (savingUserUid) return;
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
      setUsers((prev) =>
        prev.map((u) =>
          u.uid === user.uid
            ? { ...u, tripQuota: nextQuota, tripsCreated: nextCreated, note: nextNote }
            : u
        )
      );
      showToast(`已更新 ${user.displayName} 設定（已建 ${nextCreated} / 額度 ${nextQuota}）`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '儲存額度失敗');
    } finally {
      setSavingUserUid(null);
    }
  };

  const handleResetTripsCreated = async (user: UserProfile) => {
    if (savingUserUid) return;
    setSavingUserUid(user.uid);
    setErrorMsg(null);
    try {
      await updateAdminUser(user.uid, { tripsCreated: 0 });
      setTripsCreatedDrafts((prev) => ({ ...prev, [user.uid]: '0' }));
      setUsers((prev) =>
        prev.map((u) => (u.uid === user.uid ? { ...u, tripsCreated: 0 } : u))
      );
      showToast(`已將 ${user.displayName} 的已建行程數重設為 0`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '重設已建額度失敗');
    } finally {
      setSavingUserUid(null);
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
                className={usersLoading || tripsLoading || invitesLoading || configLoading ? 'animate-spin' : ''}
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
                    onClick={() => {
                      setUserFilter(item.id);
                      loadUsers(item.id, false);
                    }}
                    className={`min-h-[38px] px-3 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      userFilter === item.id
                        ? 'bg-[#5D7A64] text-white border-[#496350]'
                        : 'bg-white text-[#5E554C] border-[#E2D8C4] hover:border-[#5D7A64]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {users.length === 0 && !usersLoading ? (
                <div className="bg-white border border-dashed border-[#E2D8C4] rounded-2xl p-8 text-center text-sm font-bold text-[#8F8473]">
                  目前沒有符合條件的帳號紀錄
                </div>
              ) : (
                <div className="space-y-3">
                  {users.map((u) => {
                    const isSelfAdmin = u.uid === currentUid;
                    const busy = savingUserUid === u.uid;
                    const draftQuotaStr = quotaDrafts[u.uid] ?? String(u.tripQuota);
                    const draftQuotaNum = Math.max(0, parseInt(draftQuotaStr || '0', 10) || 0);
                    const draftCreatedStr = tripsCreatedDrafts[u.uid] ?? String(u.tripsCreated);
                    const draftCreatedNum = Math.max(0, parseInt(draftCreatedStr || '0', 10) || 0);
                    const draftNote = noteDrafts[u.uid] ?? '';
                    return (
                      <div
                        key={u.uid}
                        className="bg-white border border-[#E2D8C4] rounded-2xl p-4 shadow-xs space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-black text-sm text-[#2B2420] truncate">
                                {u.displayName}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${USER_STATUS_STYLE[u.status]}`}
                              >
                                {USER_STATUS_LABEL[u.status]}
                              </span>
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#FAF5EA] text-[#5E554C] border border-[#E2D8C4]">
                                {u.provider === 'google' ? 'Google' : 'Email'}
                              </span>
                              {isSelfAdmin && (
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-[#2D4A3A] text-white">
                                  管理員本人
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-[#5E554C] mt-0.5 break-all">{u.email || '無 Email'}</p>
                            <div className="flex items-center gap-1.5 mt-1">
                              <span className="font-mono text-[11px] text-[#7A6B60] break-all">{u.uid}</span>
                              <button
                                type="button"
                                onClick={() => handleCopy(u.uid)}
                                className="p-1 text-[#5D7A64] hover:bg-[#FAF5EA] rounded cursor-pointer"
                                title="複製 UID"
                              >
                                {copiedId === u.uid ? <Check size={12} /> : <Copy size={12} />}
                              </button>
                            </div>
                          </div>

                          <div className="text-right flex-shrink-0">
                            <div className="text-[11px] font-bold text-[#7A6B60]">已建 / 額度</div>
                            <div className="text-sm font-black font-mono text-[#2D4A3A]">
                              {u.tripsCreated} / {u.tripQuota}
                            </div>
                          </div>
                        </div>

                        {/* Status Switch Row */}
                        <div className="flex flex-wrap gap-2 pt-2 border-t border-[#EFE7D6]">
                          <button
                            type="button"
                            disabled={busy || u.status === 'active'}
                            onClick={() => handleQuickStatusChange(u, 'active')}
                            className="min-h-[38px] px-3 rounded-xl bg-[#DCEFE2] text-[#1E5A38] border border-[#BBDDC6] text-xs font-black disabled:opacity-40 cursor-pointer"
                          >
                            核准啟用
                          </button>
                          <button
                            type="button"
                            disabled={busy || u.status === 'pending' || isSelfAdmin}
                            onClick={() => handleQuickStatusChange(u, 'pending')}
                            className="min-h-[38px] px-3 rounded-xl bg-[#FFF0C7] text-[#7A4E00] border border-[#E7D4AF] text-xs font-black disabled:opacity-40 cursor-pointer"
                          >
                            設為待審
                          </button>
                          <button
                            type="button"
                            disabled={busy || u.status === 'disabled' || isSelfAdmin}
                            onClick={() => handleQuickStatusChange(u, 'disabled')}
                            className="min-h-[38px] px-3 rounded-xl bg-[#F6DEDE] text-[#8A2A2A] border border-[#E5B8B8] text-xs font-black disabled:opacity-40 cursor-pointer"
                          >
                            停用帳號
                          </button>
                        </div>

                        {/* Quota, TripsCreated Reset & Note Rows */}
                        <div className="space-y-2 pt-1">
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-bold text-[#5E554C] whitespace-nowrap">已建</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setTripsCreatedDrafts((prev) => ({
                                    ...prev,
                                    [u.uid]: String(Math.max(0, draftCreatedNum - 1)),
                                  }))
                                }
                                className="w-8 h-9 rounded-lg bg-[#FAF5EA] border border-[#E2D8C4] font-black text-sm cursor-pointer"
                              >
                                -
                              </button>
                              <input
                                type="text"
                                inputMode="numeric"
                                value={draftCreatedStr}
                                placeholder="0"
                                onChange={(e) => {
                                  const cleaned = e.target.value.replace(/[^\d]/g, '');
                                  setTripsCreatedDrafts((prev) => ({ ...prev, [u.uid]: cleaned }));
                                }}
                                className="w-14 h-9 text-center rounded-lg border border-[#E2D8C4] font-mono font-black text-sm"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setTripsCreatedDrafts((prev) => ({
                                    ...prev,
                                    [u.uid]: String(draftCreatedNum + 1),
                                  }))
                                }
                                className="w-8 h-9 rounded-lg bg-[#FAF5EA] border border-[#E2D8C4] font-black text-sm cursor-pointer"
                              >
                                +
                              </button>
                              <button
                                type="button"
                                disabled={busy || (u.tripsCreated === 0 && draftCreatedNum === 0)}
                                onClick={() => handleResetTripsCreated(u)}
                                title="若從資料庫直接刪除行程，可一鍵將已建數量重設為 0"
                                className="h-9 px-2.5 rounded-lg bg-[#FFF8EA] border border-[#E7D4AF] text-[#6E5322] text-[11px] font-black hover:bg-[#FFF0C7] disabled:opacity-40 cursor-pointer whitespace-nowrap"
                              >
                                重設為 0
                              </button>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-bold text-[#5E554C] whitespace-nowrap">額度</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setQuotaDrafts((prev) => ({
                                    ...prev,
                                    [u.uid]: String(Math.max(0, draftQuotaNum - 1)),
                                  }))
                                }
                                className="w-8 h-9 rounded-lg bg-[#FAF5EA] border border-[#E2D8C4] font-black text-sm cursor-pointer"
                              >
                                -
                              </button>
                              <input
                                type="text"
                                inputMode="numeric"
                                value={draftQuotaStr}
                                placeholder="0"
                                onChange={(e) => {
                                  const cleaned = e.target.value.replace(/[^\d]/g, '');
                                  setQuotaDrafts((prev) => ({ ...prev, [u.uid]: cleaned }));
                                }}
                                className="w-14 h-9 text-center rounded-lg border border-[#E2D8C4] font-mono font-black text-sm"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setQuotaDrafts((prev) => ({
                                    ...prev,
                                    [u.uid]: String(draftQuotaNum + 1),
                                  }))
                                }
                                className="w-8 h-9 rounded-lg bg-[#FAF5EA] border border-[#E2D8C4] font-black text-sm cursor-pointer"
                              >
                                +
                              </button>
                            </div>
                          </div>

                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              value={draftNote}
                              onChange={(e) =>
                                setNoteDrafts((prev) => ({ ...prev, [u.uid]: e.target.value }))
                              }
                              placeholder="管理員備註（選填）"
                              className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-[#E2D8C4] text-xs font-medium"
                            />

                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleSaveQuotaAndNote(u)}
                              className="h-9 px-3.5 rounded-lg bg-[#2D4A3A] text-white text-xs font-black disabled:opacity-50 cursor-pointer flex-shrink-0"
                            >
                              {busy ? '儲存中...' : '儲存額度'}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {usersHasMore && (
                <button
                  type="button"
                  disabled={usersLoading}
                  onClick={() => loadUsers(userFilter, true, usersCursor)}
                  className="w-full min-h-[44px] py-2.5 rounded-2xl bg-white border border-[#E2D8C4] text-xs font-black text-[#2D4A3A] hover:border-[#2D4A3A] disabled:opacity-50 cursor-pointer"
                >
                  {usersLoading ? '載入中...' : `載入更多帳號（每次最多 ${ADMIN_PAGE_SIZE} 筆）`}
                </button>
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
                    { id: 'legacy', label: '待認領舊行程' },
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
                              {!trip.ownerUid ? (
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#FFF0C7] text-[#7A4E00] border border-[#E7D4AF]">
                                  舊行程（未認領）
                                </span>
                              ) : null}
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

                            {/* Owner Assignment / Legacy Claim Section */}
                            <div className="bg-[#FAF5EA] border border-[#E2D8C4] rounded-xl p-3.5 space-y-2.5">
                              <h4 className="text-xs font-black text-[#2D4A3A] flex items-center gap-1.5">
                                <UserCheck size={14} />
                                <span>{trip.ownerUid ? '轉移／重設擁有者' : '指派舊行程擁有者'}</span>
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
      </div>
    </div>,
    document.body
  );
};

export default AdminConsoleModal;
