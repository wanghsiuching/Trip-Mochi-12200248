import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from 'firebase/auth';

const mockGetDoc = vi.fn();
const mockSetDoc = vi.fn();
const mockUpdateDoc = vi.fn();

vi.mock('../../firebase', () => ({
  db: {},
}));

vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, col: string, id: string) => ({ col, id }),
  getDoc: (...args: unknown[]) => mockGetDoc(...args),
  setDoc: (...args: unknown[]) => mockSetDoc(...args),
  updateDoc: (...args: unknown[]) => mockUpdateDoc(...args),
  serverTimestamp: () => 'SERVER_TS',
  Timestamp: { now: () => 'NOW_TS' },
}));

import {
  ensureUserProfileOnLogin,
  fetchAppSignupConfig,
  LAST_ACTIVE_THROTTLE_MS,
  touchLastActive,
  tryAutoApprovePendingUser,
} from './userService';

function makeAuthUser(opts: {
  uid?: string;
  email?: string;
  providerId?: string;
  isAnonymous?: boolean;
}): User {
  return {
    uid: opts.uid ?? 'uid-1',
    email: opts.email ?? 'test@example.com',
    displayName: 'Test User',
    isAnonymous: Boolean(opts.isAnonymous),
    providerData: opts.providerId ? [{ providerId: opts.providerId }] : [],
  } as unknown as User;
}

describe('userService auto-approve signup & login flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('fetchAppSignupConfig exposes autoApproveGoogle & autoApproveEmail defaulting to false', async () => {
    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({ allowSignup: true, defaultTripQuota: 2 }),
    });

    const cfg = await fetchAppSignupConfig(true);
    expect(cfg).toEqual({
      allowSignup: true,
      autoApproveGoogle: false,
      autoApproveEmail: false,
      defaultTripQuota: 2,
    });
  });

  it('creates active profile with approvedBy=auto when Google switch is ON', async () => {
    // 1. fetchUserProfile -> not found
    mockGetDoc.mockResolvedValueOnce({ exists: () => false });
    // 2. fetchAppConfig -> google auto-approve ON
    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({
        allowSignup: true,
        autoApproveGoogle: true,
        autoApproveEmail: false,
        defaultTripQuota: 3,
      }),
    });
    mockSetDoc.mockResolvedValueOnce(undefined);

    const res = await ensureUserProfileOnLogin(
      makeAuthUser({ uid: 'g-1', providerId: 'google.com' })
    );

    expect(mockSetDoc).toHaveBeenCalledTimes(1);
    expect(mockSetDoc.mock.calls[0][1]).toMatchObject({
      uid: 'g-1',
      status: 'active',
      approvedBy: 'auto',
      tripQuota: 3,
      tripsCreated: 0,
      provider: 'google',
    });
    expect(res).toMatchObject({
      kind: 'profile',
      profile: {
        uid: 'g-1',
        status: 'active',
        approvedBy: 'auto',
        tripQuota: 3,
        tripsCreated: 0,
      },
    });
  });

  it('creates pending profile for Email when only Google switch is ON', async () => {
    mockGetDoc.mockResolvedValueOnce({ exists: () => false });
    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({
        allowSignup: true,
        autoApproveGoogle: true,
        autoApproveEmail: false,
        defaultTripQuota: 2,
      }),
    });
    mockSetDoc.mockResolvedValueOnce(undefined);

    const res = await ensureUserProfileOnLogin(
      makeAuthUser({ uid: 'e-1', providerId: 'password' })
    );

    expect(mockSetDoc).toHaveBeenCalledTimes(1);
    expect(mockSetDoc.mock.calls[0][1]).not.toHaveProperty('approvedBy');
    expect(mockSetDoc.mock.calls[0][1]).toMatchObject({
      uid: 'e-1',
      status: 'pending',
      tripQuota: 2,
      tripsCreated: 0,
      provider: 'password',
    });
    expect(res).toMatchObject({
      kind: 'profile',
      profile: { uid: 'e-1', status: 'pending' },
    });
  });

  it('creates pending profile for anonymous/other provider even when both switches are ON', async () => {
    mockGetDoc.mockResolvedValueOnce({ exists: () => false });
    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({
        allowSignup: true,
        autoApproveGoogle: true,
        autoApproveEmail: true,
        defaultTripQuota: 1,
      }),
    });
    mockSetDoc.mockResolvedValueOnce(undefined);

    const res = await ensureUserProfileOnLogin(
      makeAuthUser({ uid: 'anon-1', isAnonymous: true })
    );

    expect(mockSetDoc.mock.calls[0][1]).toMatchObject({
      uid: 'anon-1',
      status: 'pending',
    });
    expect(res).toMatchObject({
      kind: 'profile',
      profile: { uid: 'anon-1', status: 'pending' },
    });
  });

  it('falls back silently to pending doc when active setDoc is rejected with permission-denied', async () => {
    mockGetDoc.mockResolvedValueOnce({ exists: () => false });
    // Initial config says auto-approve ON
    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({
        allowSignup: true,
        autoApproveGoogle: true,
        autoApproveEmail: false,
        defaultTripQuota: 2,
      }),
    });
    // First setDoc (active) rejected
    mockSetDoc.mockRejectedValueOnce({ code: 'permission-denied' });
    // Fallback re-fetches latest config
    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({
        allowSignup: true,
        autoApproveGoogle: false,
        autoApproveEmail: false,
        defaultTripQuota: 2,
      }),
    });
    // Second setDoc (pending) succeeds
    mockSetDoc.mockResolvedValueOnce(undefined);

    const res = await ensureUserProfileOnLogin(
      makeAuthUser({ uid: 'g-race', providerId: 'google.com' })
    );

    expect(mockSetDoc).toHaveBeenCalledTimes(2);
    expect(mockSetDoc.mock.calls[1][1]).toMatchObject({
      uid: 'g-race',
      status: 'pending',
      tripQuota: 2,
      tripsCreated: 0,
    });
    expect(res).toMatchObject({
      kind: 'profile',
      profile: { uid: 'g-race', status: 'pending' },
    });
  });

  it('promotes existing pending user to active with only status and approvedBy when switch turns ON', async () => {
    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({
        allowSignup: true,
        autoApproveGoogle: false,
        autoApproveEmail: true,
        defaultTripQuota: 1,
      }),
    });
    mockUpdateDoc.mockResolvedValueOnce(undefined);

    const updated = await tryAutoApprovePendingUser(
      makeAuthUser({ uid: 'p-1', providerId: 'password' }),
      {
        uid: 'p-1',
        email: 'p1@example.com',
        displayName: 'P1',
        status: 'pending',
        tripQuota: 1,
        tripsCreated: 0,
        provider: 'password',
      }
    );

    expect(mockUpdateDoc).toHaveBeenCalledTimes(1);
    expect(mockUpdateDoc.mock.calls[0][1]).toEqual({
      status: 'active',
      approvedBy: 'auto',
    });
    expect(updated.status).toBe('active');
    expect(updated.approvedBy).toBe('auto');
  });

  it('keeps pending user unchanged without error when updateDoc is rejected', async () => {
    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({
        allowSignup: true,
        autoApproveGoogle: true,
        autoApproveEmail: true,
      }),
    });
    mockUpdateDoc.mockRejectedValueOnce({ code: 'permission-denied' });

    const res = await tryAutoApprovePendingUser(
      makeAuthUser({ uid: 'p-2', providerId: 'google.com' }),
      {
        uid: 'p-2',
        email: 'p2@example.com',
        displayName: 'P2',
        status: 'pending',
        tripQuota: 1,
        tripsCreated: 0,
        provider: 'google',
      }
    );

    expect(res.status).toBe('pending');
    expect(res.approvedBy).toBeUndefined();
  });

  it('never promotes disabled user even when both auto-approve switches are ON', async () => {
    const res = await tryAutoApprovePendingUser(
      makeAuthUser({ uid: 'd-1', providerId: 'google.com' }),
      {
        uid: 'd-1',
        email: 'd1@example.com',
        displayName: 'D1',
        status: 'disabled',
        tripQuota: 1,
        tripsCreated: 0,
        provider: 'google',
      }
    );

    expect(mockGetDoc).not.toHaveBeenCalled();
    expect(mockUpdateDoc).not.toHaveBeenCalled();
    expect(res.status).toBe('disabled');
  });
});

describe('touchLastActive throttling & error safety', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const baseProfile = {
    uid: 'u-active',
    email: 'a@example.com',
    displayName: 'User A',
    status: 'active' as const,
    tripQuota: 1,
    tripsCreated: 0,
    provider: 'google' as const,
  };

  it('writes ONLY lastActiveAt when profile has no previous lastActiveAt (active & pending)', async () => {
    mockUpdateDoc.mockResolvedValueOnce(undefined);
    const updatedActive = await touchLastActive(baseProfile, 1_700_000_000_000);
    expect(mockUpdateDoc).toHaveBeenCalledTimes(1);
    expect(mockUpdateDoc.mock.calls[0][1]).toEqual({ lastActiveAt: 'SERVER_TS' });
    expect(updatedActive?.lastActiveAt).toBe('NOW_TS');

    mockUpdateDoc.mockResolvedValueOnce(undefined);
    const updatedPending = await touchLastActive(
      { ...baseProfile, uid: 'u-pending', status: 'pending' },
      1_700_000_000_000
    );
    expect(mockUpdateDoc).toHaveBeenCalledTimes(2);
    expect(mockUpdateDoc.mock.calls[1][1]).toEqual({ lastActiveAt: 'SERVER_TS' });
    expect(updatedPending?.lastActiveAt).toBe('NOW_TS');
  });

  it('skips disabled accounts and skips writes within 12-hour client throttle', async () => {
    const resDisabled = await touchLastActive({ ...baseProfile, status: 'disabled' });
    expect(resDisabled).toBeNull();
    expect(mockUpdateDoc).not.toHaveBeenCalled();

    const nowMs = 1_700_000_000_000;
    const within12h = await touchLastActive(
      { ...baseProfile, lastActiveAt: nowMs - (LAST_ACTIVE_THROTTLE_MS - 60_000) },
      nowMs
    );
    expect(within12h).toBeNull();
    expect(mockUpdateDoc).not.toHaveBeenCalled();

    mockUpdateDoc.mockResolvedValueOnce(undefined);
    const after12h = await touchLastActive(
      { ...baseProfile, lastActiveAt: nowMs - (LAST_ACTIVE_THROTTLE_MS + 1_000) },
      nowMs
    );
    expect(mockUpdateDoc).toHaveBeenCalledTimes(1);
    expect(after12h?.lastActiveAt).toBe('NOW_TS');
  });

  it('warns via console.warn and returns null without throwing on permission-denied or offline error', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mockUpdateDoc.mockRejectedValueOnce({ code: 'permission-denied' });

    const res = await touchLastActive(baseProfile, 1_700_000_000_000);
    expect(res).toBeNull();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    warnSpy.mockRestore();
  });
});
