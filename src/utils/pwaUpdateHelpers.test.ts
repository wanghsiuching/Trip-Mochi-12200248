import { describe, expect, it } from 'vitest';
import {
  evaluateServerVersion,
  resolveUpdateApplyStrategy,
  shouldAutoCheckOnUserActivity,
  shouldThrottleUpdateCheck,
} from './pwaUpdateHelpers';

describe('shouldThrottleUpdateCheck', () => {
  it('allows checks when no previous check succeeded (e.g. after transient wake-up failure)', () => {
    expect(
      shouldThrottleUpdateCheck({
        force: false,
        now: 10_000,
        lastSuccessCheckAt: 0,
        minCooldownMs: 3_000,
      })
    ).toBe(false);
  });

  it('throttles non-forced checks within cooldown after a successful check', () => {
    expect(
      shouldThrottleUpdateCheck({
        force: false,
        now: 12_000,
        lastSuccessCheckAt: 10_000,
        minCooldownMs: 3_000,
      })
    ).toBe(true);
  });

  it('allows forced checks even inside cooldown and allows checks after cooldown expires', () => {
    expect(
      shouldThrottleUpdateCheck({
        force: true,
        now: 11_000,
        lastSuccessCheckAt: 10_000,
        minCooldownMs: 3_000,
      })
    ).toBe(false);

    expect(
      shouldThrottleUpdateCheck({
        force: false,
        now: 13_000,
        lastSuccessCheckAt: 10_000,
        minCooldownMs: 3_000,
      })
    ).toBe(false);
  });
});

describe('evaluateServerVersion', () => {
  it('reports no update when versions match or inputs are invalid', () => {
    expect(
      evaluateServerVersion({
        serverVersion: '1001',
        currentBuildVersion: '1001',
        dismissedVersion: null,
      })
    ).toEqual({
      isNewVersion: false,
      shouldShowBanner: false,
      normalizedServerVersion: '1001',
    });

    expect(
      evaluateServerVersion({
        serverVersion: null,
        currentBuildVersion: '1001',
        dismissedVersion: null,
      })
    ).toEqual({
      isNewVersion: false,
      shouldShowBanner: false,
      normalizedServerVersion: null,
    });
  });

  it('shows banner when a new server version is deployed', () => {
    expect(
      evaluateServerVersion({
        serverVersion: '1002',
        currentBuildVersion: '1001',
        dismissedVersion: null,
      })
    ).toEqual({
      isNewVersion: true,
      shouldShowBanner: true,
      normalizedServerVersion: '1002',
    });
  });

  it('remembers dismissed version but re-opens banner when an even newer version deploys', () => {
    expect(
      evaluateServerVersion({
        serverVersion: '1002',
        currentBuildVersion: '1001',
        dismissedVersion: '1002',
      })
    ).toEqual({
      isNewVersion: true,
      shouldShowBanner: false,
      normalizedServerVersion: '1002',
    });

    expect(
      evaluateServerVersion({
        serverVersion: '1003',
        currentBuildVersion: '1001',
        dismissedVersion: '1002',
      })
    ).toEqual({
      isNewVersion: true,
      shouldShowBanner: true,
      normalizedServerVersion: '1003',
    });
  });
});

describe('shouldAutoCheckOnUserActivity', () => {
  it('checks only when online, visible, and activity interval elapsed', () => {
    expect(
      shouldAutoCheckOnUserActivity({
        now: 25_000,
        lastAttemptAt: 0,
        activityIntervalMs: 20_000,
        visibilityState: 'visible',
        isOnline: true,
      })
    ).toBe(true);

    expect(
      shouldAutoCheckOnUserActivity({
        now: 25_000,
        lastAttemptAt: 10_000,
        activityIntervalMs: 20_000,
        visibilityState: 'visible',
        isOnline: true,
      })
    ).toBe(false);

    expect(
      shouldAutoCheckOnUserActivity({
        now: 30_000,
        lastAttemptAt: 10_000,
        activityIntervalMs: 20_000,
        visibilityState: 'hidden',
        isOnline: true,
      })
    ).toBe(false);

    expect(
      shouldAutoCheckOnUserActivity({
        now: 30_000,
        lastAttemptAt: 10_000,
        activityIntervalMs: 20_000,
        visibilityState: 'visible',
        isOnline: false,
      })
    ).toBe(false);
  });
});

describe('resolveUpdateApplyStrategy', () => {
  it('forces unregister and cache-busted reload whenever server version.json differs even if a waiting SW exists', () => {
    expect(
      resolveUpdateApplyStrategy({
        hasVersionMismatch: true,
        hasWaitingWorker: true,
        needRefresh: true,
      })
    ).toBe('force-unregister-reload');
  });

  it('activates waiting SW cleanly without wiping its precache when no newer server version mismatch exists', () => {
    expect(
      resolveUpdateApplyStrategy({
        hasVersionMismatch: false,
        hasWaitingWorker: true,
        needRefresh: true,
      })
    ).toBe('activate-waiting-sw');
  });

  it('falls back to force reload when neither waiting SW nor needRefresh is available', () => {
    expect(
      resolveUpdateApplyStrategy({
        hasVersionMismatch: false,
        hasWaitingWorker: false,
        needRefresh: false,
      })
    ).toBe('force-unregister-reload');
  });
});
