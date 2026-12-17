import { describe, it, expect } from 'vitest';
import {
  DEFAULT_APP_CONFIG,
  INVITE_CODE_ALPHABET,
  canAddTripDay,
  canUserCreateTrip,
  computeDefaultTripLimits,
  extractTripMeta,
  formatTripErrorMessage,
  generateInviteCode,
  getRemainingDaysInfo,
  getTripReadOnlyReason,
  isEightCharInviteCode,
  isTripExpired,
  isTripReadOnly,
  normalizeAppConfig,
  normalizeInviteCode,
  parseTimestampMillis,
} from './tripLimits';
import type { UserProfile } from '../../types';

describe('tripLimits', () => {
  it('normalizes config/app with safe fallbacks', () => {
    expect(normalizeAppConfig(null)).toEqual(DEFAULT_APP_CONFIG);
    expect(DEFAULT_APP_CONFIG.autoApproveGoogle).toBe(false);
    expect(DEFAULT_APP_CONFIG.autoApproveEmail).toBe(false);

    expect(
      normalizeAppConfig({
        defaultMaxDays: 21,
        defaultMaxMembers: 8,
        defaultValidDays: 0,
        defaultTripQuota: 3,
        allowSignup: false,
      })
    ).toEqual({
      defaultMaxDays: 21,
      defaultMaxMembers: 8,
      defaultValidDays: 0,
      defaultTripQuota: 3,
      allowSignup: false,
      autoApproveGoogle: false,
      autoApproveEmail: false,
    });

    // Non-boolean values must fall back to false
    expect(
      normalizeAppConfig({
        autoApproveGoogle: 'true',
        autoApproveEmail: 1,
      })
    ).toEqual({
      ...DEFAULT_APP_CONFIG,
      autoApproveGoogle: false,
      autoApproveEmail: false,
    });

    expect(
      normalizeAppConfig({
        autoApproveGoogle: true,
        autoApproveEmail: true,
      })
    ).toEqual({
      ...DEFAULT_APP_CONFIG,
      autoApproveGoogle: true,
      autoApproveEmail: true,
    });
  });

  it('computes default limits with null expiresAt when defaultValidDays is 0', () => {
    const now = Date.UTC(2026, 0, 1, 0, 0, 0);
    const limited = computeDefaultTripLimits({ ...DEFAULT_APP_CONFIG, defaultValidDays: 30 }, now);
    expect(limited.maxDays).toBe(14);
    expect(limited.maxMembers).toBe(10);
    expect(limited.locked).toBe(false);
    expect(limited.expiresAtDate?.getTime()).toBe(now + 30 * 24 * 60 * 60 * 1000);

    const unlimited = computeDefaultTripLimits({ ...DEFAULT_APP_CONFIG, defaultValidDays: 0 }, now);
    expect(unlimited.expiresAtDate).toBeNull();
  });


  it('parses timestamps and detects expiration / read-only correctly', () => {
    const past = { seconds: 1700000000, nanoseconds: 0 };
    const future = { toMillis: () => Date.UTC(2099, 0, 1) };

    expect(parseTimestampMillis(past)).toBe(1700000000 * 1000);
    expect(isTripExpired({ maxDays: 10, maxMembers: 5, expiresAt: past, locked: false }, 1700000001 * 1000)).toBe(true);
    expect(isTripExpired({ maxDays: 10, maxMembers: 5, expiresAt: future, locked: false }, 1700000001 * 1000)).toBe(false);
    expect(isTripExpired({ maxDays: 10, maxMembers: 5, expiresAt: null, locked: false })).toBe(false);

    expect(isTripReadOnly({ limits: { maxDays: 10, maxMembers: 5, expiresAt: null, locked: true } })).toBe(true);
    expect(isTripReadOnly({ limits: { maxDays: 10, maxMembers: 5, expiresAt: past, locked: false } }, 1700000001 * 1000)).toBe(true);
    expect(isTripReadOnly({ limits: { maxDays: 10, maxMembers: 5, expiresAt: null, locked: false } })).toBe(false);
  });

  it('validates user trip quota and day limits', () => {
    const baseUser: UserProfile = {
      uid: 'u1',
      email: 'a@b.com',
      displayName: 'Test',
      status: 'active',
      tripQuota: 2,
      tripsCreated: 1,
      provider: 'google',
    };
    expect(canUserCreateTrip(baseUser).allowed).toBe(true);
    expect(canUserCreateTrip({ ...baseUser, tripsCreated: 2 }).allowed).toBe(false);
    expect(canUserCreateTrip({ ...baseUser, tripsCreated: 2 }, true).allowed).toBe(true);
    expect(canUserCreateTrip({ ...baseUser, status: 'pending' }).allowed).toBe(false);

    expect(canAddTripDay(5, { maxDays: 5, maxMembers: 8, expiresAt: null, locked: false }).allowed).toBe(false);
    expect(canAddTripDay(4, { maxDays: 5, maxMembers: 8, expiresAt: null, locked: false }).allowed).toBe(true);
    expect(canAddTripDay(1, { maxDays: 5, maxMembers: 8, expiresAt: null, locked: true }).allowed).toBe(false);
  });

  it('extracts TripMeta cleanly from raw trip documents', () => {
    const meta = extractTripMeta({
      ownerUid: 'owner-1',
      memberUids: ['owner-1', 'member-2'],
      memberCount: 2,
      tripDays: [{ date: '2026-10-01' }, { date: '2026-10-02' }],
      limits: { maxDays: 10, maxMembers: 6, expiresAt: null, locked: false },
    });
    expect(meta?.ownerUid).toBe('owner-1');
    expect(meta?.memberUids).toEqual(['owner-1', 'member-2']);
    expect(meta?.memberCount).toBe(2);
    expect(meta?.dayCount).toBe(2);
    expect(meta?.limits?.maxDays).toBe(10);
  });

  it('generates 8-char invite codes excluding 0/O/1/I/L and normalizes input', () => {
    for (const forbidden of ['0', 'O', '1', 'I', 'L']) {
      expect(INVITE_CODE_ALPHABET.includes(forbidden)).toBe(false);
    }
    for (let i = 0; i < 20; i++) {
      const code = generateInviteCode();
      expect(code).toHaveLength(8);
      for (const ch of code) {
        expect(INVITE_CODE_ALPHABET.includes(ch)).toBe(true);
      }
    }
    expect(normalizeInviteCode(' ab-c2 34xy ')).toBe('ABC234XY');
    expect(isEightCharInviteCode(' ab-c2 34xy ')).toBe(true);
    expect(isEightCharInviteCode('TRIP88')).toBe(false);
  });

  it('computes remaining days info and read-only reasons cleanly', () => {
    const now = Date.UTC(2026, 5, 1, 12, 0, 0);
    const dayMs = 24 * 60 * 60 * 1000;

    expect(getRemainingDaysInfo(null, now)).toEqual({
      label: '不限期',
      tone: 'unlimited',
      daysLeft: null,
      isExpired: false,
    });
    expect(getRemainingDaysInfo({ maxDays: 10, maxMembers: 5, expiresAt: now + 10 * dayMs, locked: false }, now).tone).toBe('ok');
    expect(getRemainingDaysInfo({ maxDays: 10, maxMembers: 5, expiresAt: now + 2 * dayMs, locked: false }, now)).toEqual({
      label: '剩 2 天',
      tone: 'warn',
      daysLeft: 2,
      isExpired: false,
    });
    expect(getRemainingDaysInfo({ maxDays: 10, maxMembers: 5, expiresAt: now - 1000, locked: false }, now).tone).toBe('danger');
    expect(getRemainingDaysInfo({ maxDays: 10, maxMembers: 5, expiresAt: now + 10 * dayMs, locked: true }, now).label).toBe('已鎖定唯讀');

    expect(getTripReadOnlyReason({ maxDays: 10, maxMembers: 5, expiresAt: null, locked: true }, now)?.reason).toBe('locked');
    expect(getTripReadOnlyReason({ maxDays: 10, maxMembers: 5, expiresAt: now - 1, locked: false }, now)?.reason).toBe('expired');
    expect(getTripReadOnlyReason({ maxDays: 10, maxMembers: 5, expiresAt: now + dayMs, locked: false }, now)).toBeNull();
  });

  it('formats permission-denied and Firebase errors in Traditional Chinese', () => {
    expect(formatTripErrorMessage({ code: 'permission-denied', message: 'Missing or insufficient permissions.' })).toContain('權限不足');
    expect(formatTripErrorMessage(new Error('Missing or insufficient permissions.'))).not.toContain('insufficient permissions');
    expect(formatTripErrorMessage({ code: 'unavailable' })).toContain('網路連線');
  });
});
