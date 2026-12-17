import React, { useState } from 'react';
import { BarChart3, Check, ChevronDown, ChevronRight, Copy, RefreshCw } from 'lucide-react';
import type { UserProfile, UserStatus } from '../../../types';
import { parseTimestampMillis } from '../../utils/tripLimits';
import {
  formatLastActiveLabel,
  getLastActiveTone,
  type LastActiveTone,
} from '../../utils/adminUserGroups';
import type { AdminUserUsageStats } from '../../services/adminService';

export const USER_STATUS_LABEL: Record<UserStatus, string> = {
  pending: '待審核',
  active: '已啟用',
  disabled: '已停用',
};

export const USER_STATUS_STYLE: Record<UserStatus, string> = {
  pending: 'bg-[#FFF0C7] text-[#7A4E00] border-[#E7D4AF]',
  active: 'bg-[#DCEFE2] text-[#1E5A38] border-[#BBDDC6]',
  disabled: 'bg-[#F6DEDE] text-[#8A2A2A] border-[#E5B8B8]',
};

const LAST_ACTIVE_DOT_STYLE: Record<LastActiveTone, string> = {
  active: 'bg-[#228B4E]',
  idle_warn: 'bg-[#D99B00]',
  idle_long: 'bg-[#9E9589]',
  none: 'border border-[#9E9589] bg-transparent',
};

function formatUserTime(createdAt: unknown): string | null {
  const ms = parseTimestampMillis(createdAt);
  if (ms === null) return null;
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}:${ss}`;
}

export interface UserUsagePanelState {
  stats: AdminUserUsageStats | null;
  loading: boolean;
  error: string | null;
}

export interface AdminUserCardProps {
  user: UserProfile;
  isSelfAdmin: boolean;
  isSelected: boolean;
  onToggleSelect: (uid: string) => void;
  busy: boolean;
  batchBusy: boolean;
  copiedId: string | null;
  onCopyUid: (uid: string) => void;
  draftQuotaStr: string;
  draftCreatedStr: string;
  draftNote: string;
  onChangeQuotaDraft: (uid: string, val: string) => void;
  onChangeCreatedDraft: (uid: string, val: string) => void;
  onChangeNoteDraft: (uid: string, val: string) => void;
  onQuickStatusChange: (user: UserProfile, status: UserStatus) => void;
  onSaveQuotaAndNote: (user: UserProfile) => void;
  onResetTripsCreated: (user: UserProfile) => void;
  activeDays?: number;
  idleDays?: number;
  usageState?: UserUsagePanelState;
  onFetchUsageStats?: (uid: string, forceRefresh?: boolean) => void;
}

export const AdminUserCard: React.FC<AdminUserCardProps> = ({
  user: u,
  isSelfAdmin,
  isSelected,
  onToggleSelect,
  busy,
  batchBusy,
  copiedId,
  onCopyUid,
  draftQuotaStr,
  draftCreatedStr,
  draftNote,
  onChangeQuotaDraft,
  onChangeCreatedDraft,
  onChangeNoteDraft,
  onQuickStatusChange,
  onSaveQuotaAndNote,
  onResetTripsCreated,
  activeDays = 7,
  idleDays = 30,
  usageState,
  onFetchUsageStats,
}) => {
  const [usageExpanded, setUsageExpanded] = useState(false);

  const draftQuotaNum = Math.max(0, parseInt(draftQuotaStr || '0', 10) || 0);
  const draftCreatedNum = Math.max(0, parseInt(draftCreatedStr || '0', 10) || 0);
  const createdTimeLabel = formatUserTime(u.createdAt);
  const lastActiveTone = getLastActiveTone(u.lastActiveAt, activeDays, idleDays);
  const lastActiveLabel = formatLastActiveLabel(u.lastActiveAt);
  const approvalMethodLabel =
    u.approvedBy === 'auto'
      ? '自動核准'
      : u.status === 'active'
      ? '手動核准'
      : '尚未核准';

  const handleToggleUsage = () => {
    const next = !usageExpanded;
    setUsageExpanded(next);
    if (next && onFetchUsageStats && !usageState?.stats && !usageState?.loading) {
      onFetchUsageStats(u.uid, false);
    }
  };

  return (
    <div
      className={`bg-white border rounded-2xl p-3.5 sm:p-4 shadow-xs space-y-3 transition-colors ${
        isSelected ? 'border-[#2D4A3A] ring-1 ring-[#2D4A3A]/20' : 'border-[#E2D8C4]'
      }`}
    >
      <div className="flex items-start gap-3">
        <div className="pt-0.5 flex-shrink-0">
          <input
            type="checkbox"
            checked={isSelected}
            disabled={isSelfAdmin || batchBusy}
            onChange={() => onToggleSelect(u.uid)}
            aria-label={isSelfAdmin ? '管理員本人不可勾選' : `勾選 ${u.displayName}`}
            title={isSelfAdmin ? '管理員本人不可被勾選或批次操作' : '勾選以進行批次操作'}
            className="w-4 h-4 rounded border-[#C9BC9F] text-[#2D4A3A] focus:ring-[#2D4A3A] cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
          />
        </div>

        <div className="flex-1 min-w-0 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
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
              {u.approvedBy === 'auto' ? (
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#E6F1FA] text-[#1E5278] border border-[#BBD8EE]">
                  自動核准
                </span>
              ) : (
                u.status === 'active' && (
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#FAF5EA] text-[#6E5322] border border-[#E7D4AF]">
                    手動核准
                  </span>
                )
              )}
              {isSelfAdmin && (
                <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-[#2D4A3A] text-white">
                  管理員本人
                </span>
              )}
            </div>
            <p className="text-xs text-[#5E554C] mt-0.5 break-all">{u.email || '無 Email'}</p>
            <div className="flex items-center flex-wrap gap-x-2.5 gap-y-0.5 mt-1">
              <div className="flex items-center gap-1">
                <span className="font-mono text-[11px] text-[#7A6B60] break-all">{u.uid}</span>
                <button
                  type="button"
                  onClick={() => onCopyUid(u.uid)}
                  className="p-1 text-[#5D7A64] hover:bg-[#FAF5EA] rounded cursor-pointer"
                  title="複製 UID"
                >
                  {copiedId === u.uid ? <Check size={12} /> : <Copy size={12} />}
                </button>
              </div>
              {createdTimeLabel && (
                <span className="text-[11px] font-mono tabular-nums text-[#8F8473]">
                  註冊：{createdTimeLabel}
                </span>
              )}
            </div>

            {/* Last Active Status */}
            <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 mt-1">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#4A3B32] tabular-nums">
                <span
                  aria-hidden="true"
                  className={`inline-block w-2 h-2 rounded-full flex-shrink-0 ${LAST_ACTIVE_DOT_STYLE[lastActiveTone]}`}
                />
                <span>最後使用：{lastActiveLabel}</span>
              </span>
              {lastActiveTone === 'none' && (
                <span className="text-[10px] font-medium text-[#8F8473]">
                  舊帳號要等對方下次開啟 App 才會有紀錄
                </span>
              )}
            </div>
          </div>

          <div className="text-right flex-shrink-0">
            <div className="text-[11px] font-bold text-[#7A6B60]">已建立行程</div>
            <div className="text-sm font-black font-mono tabular-nums text-[#2D4A3A]">
              {u.tripsCreated}／{u.tripQuota}
            </div>
          </div>
        </div>
      </div>

      {/* Status Switch Row + Usage Expand Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EFE7D6] pl-7">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy || batchBusy || u.status === 'active'}
            onClick={() => onQuickStatusChange(u, 'active')}
            className="min-h-[38px] px-3 rounded-xl bg-[#DCEFE2] text-[#1E5A38] border border-[#BBDDC6] text-xs font-black disabled:opacity-40 cursor-pointer"
          >
            核准啟用
          </button>
          <button
            type="button"
            disabled={busy || batchBusy || u.status === 'pending' || isSelfAdmin}
            onClick={() => onQuickStatusChange(u, 'pending')}
            className="min-h-[38px] px-3 rounded-xl bg-[#FFF0C7] text-[#7A4E00] border border-[#E7D4AF] text-xs font-black disabled:opacity-40 cursor-pointer"
          >
            設為待審
          </button>
          <button
            type="button"
            disabled={busy || batchBusy || u.status === 'disabled' || isSelfAdmin}
            onClick={() => onQuickStatusChange(u, 'disabled')}
            className="min-h-[38px] px-3 rounded-xl bg-[#F6DEDE] text-[#8A2A2A] border border-[#E5B8B8] text-xs font-black disabled:opacity-40 cursor-pointer"
          >
            停用帳號
          </button>
        </div>

        {onFetchUsageStats && (
          <button
            type="button"
            aria-expanded={usageExpanded}
            onClick={handleToggleUsage}
            className={`min-h-[36px] px-2.5 rounded-xl text-xs font-black border flex items-center gap-1 cursor-pointer transition-colors ${
              usageExpanded
                ? 'bg-[#2D4A3A] text-white border-[#2D4A3A]'
                : 'bg-[#FAF5EA] text-[#2D4A3A] border-[#E2D8C4] hover:border-[#2D4A3A]'
            }`}
          >
            <BarChart3 size={13} />
            <span>使用狀況</span>
            {usageExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          </button>
        )}
      </div>

      {/* Expandable Lazy Usage Panel */}
      {usageExpanded && (
        <div className="ml-7 bg-[#FAF5EA] border border-[#E2D8C4] rounded-xl p-3 space-y-2 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-[#4A3B32]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[#7A6B60]">註冊時間</span>
              <span className="font-mono tabular-nums font-bold">{createdTimeLabel ?? '無紀錄'}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[#7A6B60]">最後使用</span>
              <span className="font-bold tabular-nums">{lastActiveLabel}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[#7A6B60]">登入方式</span>
              <span className="font-bold">{u.provider === 'google' ? 'Google' : 'Email'}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[#7A6B60]">核准方式</span>
              <span className="font-bold">{approvalMethodLabel}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[#7A6B60]">額度（已建／上限）</span>
              <span className="font-mono tabular-nums font-bold">
                {u.tripsCreated} / {u.tripQuota}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[#7A6B60]">備註</span>
              <span className="font-bold truncate max-w-[180px]" title={u.note || ''}>
                {u.note?.trim() || '無'}
              </span>
            </div>
          </div>

          <div className="pt-2 border-t border-[#E2D8C4] flex items-center justify-between gap-2 flex-wrap">
            <div className="font-bold text-[#2D4A3A] tabular-nums">
              {usageState?.loading ? (
                <span className="text-[#7A6B60]">正在計算行程數量...</span>
              ) : usageState?.error ? (
                <span className="text-[#8A2A2A]">{usageState.error}</span>
              ) : usageState?.stats ? (
                <span>
                  行程實況：擁有 {usageState.stats.ownedTripsCount} 個、參與{' '}
                  {usageState.stats.joinedTripsCount} 個
                </span>
              ) : (
                <span className="text-[#7A6B60]">尚未計算行程實況</span>
              )}
            </div>

            {onFetchUsageStats && (
              <button
                type="button"
                disabled={usageState?.loading}
                onClick={() => onFetchUsageStats(u.uid, true)}
                className="min-h-[30px] px-2.5 rounded-lg bg-white border border-[#E2D8C4] text-[11px] font-black text-[#2D4A3A] hover:border-[#2D4A3A] disabled:opacity-50 flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw size={11} className={usageState?.loading ? 'animate-spin' : ''} />
                <span>重新計算</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Quota, TripsCreated Reset & Note Rows */}
      <div className="space-y-2 pt-1 pl-7">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-bold text-[#5E554C] whitespace-nowrap">已建</span>
            <button
              type="button"
              disabled={busy || batchBusy}
              onClick={() =>
                onChangeCreatedDraft(u.uid, String(Math.max(0, draftCreatedNum - 1)))
              }
              className="w-8 h-9 rounded-lg bg-[#FAF5EA] border border-[#E2D8C4] font-black text-sm cursor-pointer disabled:opacity-40"
            >
              -
            </button>
            <input
              type="text"
              inputMode="numeric"
              value={draftCreatedStr}
              placeholder="0"
              disabled={busy || batchBusy}
              onChange={(e) => {
                const cleaned = e.target.value.replace(/[^\d]/g, '');
                onChangeCreatedDraft(u.uid, cleaned);
              }}
              className="w-14 h-9 text-center rounded-lg border border-[#E2D8C4] font-mono tabular-nums font-black text-sm"
            />
            <button
              type="button"
              disabled={busy || batchBusy}
              onClick={() =>
                onChangeCreatedDraft(u.uid, String(draftCreatedNum + 1))
              }
              className="w-8 h-9 rounded-lg bg-[#FAF5EA] border border-[#E2D8C4] font-black text-sm cursor-pointer disabled:opacity-40"
            >
              +
            </button>
            <button
              type="button"
              disabled={busy || batchBusy || (u.tripsCreated === 0 && draftCreatedNum === 0)}
              onClick={() => onResetTripsCreated(u)}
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
              disabled={busy || batchBusy}
              onClick={() =>
                onChangeQuotaDraft(u.uid, String(Math.max(0, draftQuotaNum - 1)))
              }
              className="w-8 h-9 rounded-lg bg-[#FAF5EA] border border-[#E2D8C4] font-black text-sm cursor-pointer disabled:opacity-40"
            >
              -
            </button>
            <input
              type="text"
              inputMode="numeric"
              value={draftQuotaStr}
              placeholder="0"
              disabled={busy || batchBusy}
              onChange={(e) => {
                const cleaned = e.target.value.replace(/[^\d]/g, '');
                onChangeQuotaDraft(u.uid, cleaned);
              }}
              className="w-14 h-9 text-center rounded-lg border border-[#E2D8C4] font-mono tabular-nums font-black text-sm"
            />
            <button
              type="button"
              disabled={busy || batchBusy}
              onClick={() =>
                onChangeQuotaDraft(u.uid, String(draftQuotaNum + 1))
              }
              className="w-8 h-9 rounded-lg bg-[#FAF5EA] border border-[#E2D8C4] font-black text-sm cursor-pointer disabled:opacity-40"
            >
              +
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={draftNote}
            disabled={busy || batchBusy}
            onChange={(e) => onChangeNoteDraft(u.uid, e.target.value)}
            placeholder="管理員備註（選填）"
            className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-[#E2D8C4] text-xs font-medium"
          />

          <button
            type="button"
            disabled={busy || batchBusy}
            onClick={() => onSaveQuotaAndNote(u)}
            className="h-9 px-3.5 rounded-lg bg-[#2D4A3A] text-white text-xs font-black disabled:opacity-50 cursor-pointer flex-shrink-0"
          >
            {busy ? '儲存中...' : '儲存額度'}
          </button>
        </div>
      </div>
    </div>
  );
};
