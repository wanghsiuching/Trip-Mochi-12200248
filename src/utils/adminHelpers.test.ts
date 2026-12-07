import { describe, it, expect } from 'vitest';
import {
  computeAssignedOwnerFields,
  filterAdminTrips,
  formatDateInputValue,
  mapRawTripToAdminSummary,
  parseDateInputToEndOfDay,
} from './adminHelpers';

describe('adminHelpers', () => {
  it('maps raw unowned and owned trip documents accurately', () => {
    const unowned = mapRawTripToAdminSummary('OLD001', {
      name: '未綁定行程',
      tripDays: [{ date: '2026-01-01' }, { date: '2026-01-02' }],
    });
    expect(unowned.ownerUid).toBeNull();
    expect(unowned.dayCount).toBe(2);
    expect(unowned.memberCount).toBe(0);
    expect(unowned.limits.maxDays).toBe(14);
    expect(unowned.limits.locked).toBe(false);

    const owned = mapRawTripToAdminSummary('NEW001', {
      name: '東京行',
      ownerUid: 'u1',
      memberUids: ['u1', 'u2'],
      memberCount: 2,
      dayCount: 5,
      limits: { maxDays: 7, maxMembers: 4, expiresAt: null, locked: true },
    });
    expect(owned.ownerUid).toBe('u1');
    expect(owned.memberCount).toBe(2);
    expect(owned.limits.locked).toBe(true);
  });

  it('filters restricted (locked/expired) trips cleanly', () => {
    const now = Date.UTC(2026, 6, 1);
    const items = [
      mapRawTripToAdminSummary('B2', {
        name: '已鎖定',
        ownerUid: 'u1',
        limits: { maxDays: 10, maxMembers: 5, expiresAt: null, locked: true },
      }),
      mapRawTripToAdminSummary('C3', {
        name: '已到期',
        ownerUid: 'u1',
        limits: { maxDays: 10, maxMembers: 5, expiresAt: now - 1000, locked: false },
      }),
      mapRawTripToAdminSummary('D4', {
        name: '正常',
        ownerUid: 'u1',
        limits: { maxDays: 10, maxMembers: 5, expiresAt: now + 86400_000, locked: false },
      }),
    ];

    expect(filterAdminTrips(items, 'restricted', now).map((i) => i.id)).toEqual(['B2', 'C3']);
    expect(filterAdminTrips(items, 'all', now)).toHaveLength(3);
  });

  it('parses and formats date input values cleanly', () => {
    const endOfDay = parseDateInputToEndOfDay('2026-12-31');
    expect(endOfDay).not.toBeNull();
    expect(formatDateInputValue(endOfDay)).toBe('2026-12-31');
    expect(parseDateInputToEndOfDay('invalid')).toBeNull();
  });

  it('computes owner assignment fields for unowned and transferred trips', () => {
    const fallback = { maxDays: 14, maxMembers: 10, expiresAt: null, locked: false };
    const assigned = computeAssignedOwnerFields(
      { tripDays: [{ date: '2026-05-01' }] },
      'uid-new',
      fallback
    );
    expect(assigned.previousOwnerUid).toBeNull();
    expect(assigned.memberUids).toEqual(['uid-new']);
    expect(assigned.memberCount).toBe(1);
    expect(assigned.dayCount).toBe(1);

    const transferred = computeAssignedOwnerFields(
      {
        ownerUid: 'uid-old',
        memberUids: ['uid-old', 'uid-friend'],
        tripDays: [{ date: '2026-05-01' }, { date: '2026-05-02' }],
        limits: { maxDays: 20, maxMembers: 8, expiresAt: null, locked: false },
      },
      'uid-new',
      fallback,
      true
    );
    expect(transferred.previousOwnerUid).toBe('uid-old');
    expect(transferred.memberUids).toEqual(['uid-old', 'uid-friend', 'uid-new']);
    expect(transferred.memberCount).toBe(3);
  });
});
