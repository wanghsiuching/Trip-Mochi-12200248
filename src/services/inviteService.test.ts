import { describe, it, expect } from 'vitest';
import {
  isFirestorePermissionError,
  validateInviteStatus,
  validateTripJoinLimits,
} from './inviteService';

describe('inviteService helpers', () => {
  it('detects Firestore permission-denied errors accurately', () => {
    expect(isFirestorePermissionError({ code: 'permission-denied' })).toBe(true);
    expect(isFirestorePermissionError({ code: 'firestore/permission-denied' })).toBe(true);
    expect(isFirestorePermissionError(new Error('Missing or insufficient permissions.'))).toBe(true);
    expect(isFirestorePermissionError(new Error('找不到此 8 碼邀請碼'))).toBe(false);
  });

  it('distinguishes inactive, expired, and full invite statuses cleanly', () => {
    const now = Date.UTC(2026, 6, 1, 12, 0, 0);

    expect(
      validateInviteStatus({ tripId: 'TRIP01', active: false, maxUses: 10, usedCount: 0 }, now)
    ).toContain('已停用');

    expect(
      validateInviteStatus(
        { tripId: 'TRIP01', active: true, expiresAt: now - 1000, maxUses: 10, usedCount: 0 },
        now
      )
    ).toContain('已過期');

    expect(
      validateInviteStatus({ tripId: 'TRIP01', active: true, maxUses: 5, usedCount: 5 }, now)
    ).toContain('已額滿');

    expect(
      validateInviteStatus(
        { tripId: 'TRIP01', active: true, expiresAt: now + 60_000, maxUses: 5, usedCount: 2 },
        now
      )
    ).toBeNull();
  });

  it('detects alreadyMember and trip locked/expired/full limits cleanly', () => {
    const now = Date.UTC(2026, 6, 1, 12, 0, 0);

    expect(
      validateTripJoinLimits(
        {
          memberUids: ['u1', 'u2'],
          memberCount: 2,
          limits: { maxMembers: 2, locked: true },
        },
        'u2',
        now
      )
    ).toEqual({ alreadyMember: true, errorMessage: null });

    expect(
      validateTripJoinLimits(
        {
          memberUids: ['u1'],
          memberCount: 1,
          limits: { maxMembers: 10, locked: true },
        },
        'u3',
        now
      ).errorMessage
    ).toContain('已鎖定');

    expect(
      validateTripJoinLimits(
        {
          memberUids: ['u1'],
          memberCount: 1,
          limits: { maxMembers: 10, expiresAt: now - 1, locked: false },
        },
        'u3',
        now
      ).errorMessage
    ).toContain('已到期');

    expect(
      validateTripJoinLimits(
        {
          memberUids: ['u1', 'u2'],
          memberCount: 2,
          limits: { maxMembers: 2, locked: false },
        },
        'u3',
        now
      ).errorMessage
    ).toContain('人數已達上限');
  });
});
