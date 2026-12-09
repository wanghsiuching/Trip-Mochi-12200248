import { useCallback, useEffect, useRef, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import {
  evaluateServerVersion,
  shouldAutoCheckOnUserActivity,
  shouldThrottleUpdateCheck,
} from '../src/utils/pwaUpdateHelpers';

const CHECK_INTERVAL_MS = 30 * 1000; // Check every 30s while open & visible
const ACTIVITY_CHECK_INTERVAL_MS = 20 * 1000; // Check on user interaction after 20s (iOS PWA wake fallback)
const MIN_CHECK_COOLDOWN_MS = 3 * 1000; // Debounce rapid focus/visibility/pageshow double-fires
const WAKE_RETRY_DELAY_MS = 1500; // Retry once shortly after a transient wake-up network error

export type UpdateCheckResult = 'update-available' | 'up-to-date' | 'error';

export interface UpdateCheckOptions {
  manual?: boolean;
  retryOnFail?: boolean;
}

export function usePWAUpdate() {
  const [hasVersionMismatch, setHasVersionMismatch] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const watchedRegistrationsRef = useRef<WeakSet<ServiceWorkerRegistration>>(new WeakSet());
  const lastSuccessCheckAtRef = useRef<number>(0);
  const lastAttemptAtRef = useRef<number>(0);
  const inFlightCheckRef = useRef<Promise<UpdateCheckResult> | null>(null);
  const wakeRetryTimerRef = useRef<number | null>(null);
  const reloadingRef = useRef<boolean>(false);
  const userTriggeredReloadRef = useRef<boolean>(false);

  const needRefreshRef = useRef<boolean>(false);
  const hasVersionMismatchRef = useRef<boolean>(false);
  const latestServerVersionRef = useRef<string | null>(null);
  const dismissedVersionRef = useRef<string | null>(null);

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      registrationRef.current = registration;
      attachRegistrationListeners(registration);

      if (registration.waiting) {
        needRefreshRef.current = true;
        setNeedRefresh(true);
        if (dismissedVersionRef.current !== '__sw_waiting__') {
          setDismissed(false);
        }
      }

      registration.update().catch(() => undefined);
    },
    onNeedRefresh() {
      needRefreshRef.current = true;
      if (dismissedVersionRef.current === '__sw_waiting__') {
        dismissedVersionRef.current = null;
      }
      setDismissed(false);
    },
  });

  needRefreshRef.current = needRefresh;
  hasVersionMismatchRef.current = hasVersionMismatch;

  const attachRegistrationListeners = useCallback(
    (registration: ServiceWorkerRegistration) => {
      if (watchedRegistrationsRef.current.has(registration)) return;
      watchedRegistrationsRef.current.add(registration);

      registration.addEventListener('updatefound', () => {
        const installingWorker = registration.installing;
        if (!installingWorker) return;

        installingWorker.addEventListener('statechange', () => {
          if (
            installingWorker.state === 'installed' &&
            typeof navigator !== 'undefined' &&
            navigator.serviceWorker?.controller
          ) {
            needRefreshRef.current = true;
            setNeedRefresh(true);
            dismissedVersionRef.current = null;
            setDismissed(false);
          }
        });
      });
    },
    [setNeedRefresh]
  );

  const currentBuildVersion =
    typeof __APP_BUILD_VERSION__ !== 'undefined' ? __APP_BUILD_VERSION__ : '';

  const checkServerVersion = useCallback(
    async (isManual: boolean): Promise<UpdateCheckResult> => {
      if (!currentBuildVersion || import.meta.env.DEV) {
        return needRefreshRef.current || hasVersionMismatchRef.current
          ? 'update-available'
          : 'up-to-date';
      }

      try {
        const response = await fetch(`/version.json?t=${Date.now()}`, {
          cache: 'no-store',
          headers: {
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            Pragma: 'no-cache',
          },
        });
        if (!response.ok) return 'error';

        const data = (await response.json()) as { version?: unknown };
        const evaluated = evaluateServerVersion({
          serverVersion: data?.version,
          currentBuildVersion,
          dismissedVersion: dismissedVersionRef.current,
        });

        if (evaluated.isNewVersion) {
          latestServerVersionRef.current = evaluated.normalizedServerVersion;
          hasVersionMismatchRef.current = true;
          setHasVersionMismatch(true);
          if (isManual) {
            dismissedVersionRef.current = null;
            setDismissed(false);
          } else if (evaluated.shouldShowBanner) {
            setDismissed(false);
          }
          return 'update-available';
        }

        return needRefreshRef.current || hasVersionMismatchRef.current
          ? 'update-available'
          : 'up-to-date';
      } catch {
        return 'error';
      }
    },
    [currentBuildVersion]
  );

  const checkForUpdatesRef = useRef<
    (force?: boolean, options?: UpdateCheckOptions) => Promise<UpdateCheckResult>
  >(async () => 'error');

  const checkForUpdates = useCallback(
    async (
      force = false,
      options?: UpdateCheckOptions
    ): Promise<UpdateCheckResult> => {
      if (typeof window === 'undefined') {
        return 'error';
      }

      const scheduleWakeRetry = () => {
        if (!options?.retryOnFail || wakeRetryTimerRef.current !== null) return;
        wakeRetryTimerRef.current = window.setTimeout(() => {
          wakeRetryTimerRef.current = null;
          if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
            void checkForUpdatesRef.current(true, {
              manual: options?.manual,
              retryOnFail: false,
            });
          }
        }, WAKE_RETRY_DELAY_MS);
      };

      if (!navigator.onLine) {
        scheduleWakeRetry();
        return 'error';
      }

      const isManual = Boolean(options?.manual);
      const now = Date.now();
      if (
        shouldThrottleUpdateCheck({
          force: force || isManual,
          now,
          lastSuccessCheckAt: lastSuccessCheckAtRef.current,
          minCooldownMs: MIN_CHECK_COOLDOWN_MS,
        })
      ) {
        return needRefreshRef.current || hasVersionMismatchRef.current
          ? 'update-available'
          : 'up-to-date';
      }

      if (inFlightCheckRef.current) {
        return inFlightCheckRef.current;
      }

      lastAttemptAtRef.current = now;
      setIsChecking(true);

      const runPromise = (async (): Promise<UpdateCheckResult> => {
        try {
          const swUpdatePromise = registrationRef.current
            ? registrationRef.current.update().catch(() => undefined)
            : 'serviceWorker' in navigator
              ? navigator.serviceWorker
                  .getRegistration()
                  .then((reg) => {
                    if (reg) {
                      registrationRef.current = reg;
                      attachRegistrationListeners(reg);
                      if (reg.waiting) {
                        needRefreshRef.current = true;
                        setNeedRefresh(true);
                        if (dismissedVersionRef.current !== '__sw_waiting__') {
                          setDismissed(false);
                        }
                      }
                      return reg.update();
                    }
                    return undefined;
                  })
                  .catch(() => undefined)
              : Promise.resolve(undefined);

          const [serverStatus] = await Promise.all([
            checkServerVersion(isManual),
            swUpdatePromise,
          ]);

          if (serverStatus === 'error') {
            if (needRefreshRef.current || hasVersionMismatchRef.current) {
              return 'update-available';
            }
            scheduleWakeRetry();
            return 'error';
          }

          if (wakeRetryTimerRef.current !== null) {
            window.clearTimeout(wakeRetryTimerRef.current);
            wakeRetryTimerRef.current = null;
          }
          lastSuccessCheckAtRef.current = Date.now();

          if (
            serverStatus === 'update-available' ||
            needRefreshRef.current ||
            hasVersionMismatchRef.current
          ) {
            return 'update-available';
          }
          return 'up-to-date';
        } catch {
          scheduleWakeRetry();
          return 'error';
        } finally {
          inFlightCheckRef.current = null;
          setIsChecking(false);
        }
      })();

      inFlightCheckRef.current = runPromise;
      return runPromise;
    },
    [attachRegistrationListeners, checkServerVersion, setNeedRefresh]
  );

  checkForUpdatesRef.current = checkForUpdates;

  // Check on mount, foreground return, BFCache pageshow, network reconnect, user activity, and 30s polling
  useEffect(() => {
    void checkForUpdates(true, { retryOnFail: true });

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void checkForUpdates(false, { retryOnFail: true });
      }
    };

    const handlePageShow = () => {
      void checkForUpdates(false, { retryOnFail: true });
    };

    const handleFocus = () => {
      void checkForUpdates(false, { retryOnFail: true });
    };

    const handleOnline = () => {
      void checkForUpdates(true, { retryOnFail: true });
    };

    const handleUserActivity = () => {
      if (
        shouldAutoCheckOnUserActivity({
          now: Date.now(),
          lastAttemptAt: lastAttemptAtRef.current,
          activityIntervalMs: ACTIVITY_CHECK_INTERVAL_MS,
          visibilityState: document.visibilityState,
          isOnline: navigator.onLine,
        })
      ) {
        void checkForUpdates(false, { retryOnFail: true });
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pageshow', handlePageShow);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);
    document.addEventListener('pointerdown', handleUserActivity, { passive: true, capture: true });
    document.addEventListener('keydown', handleUserActivity, { passive: true, capture: true });

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void checkForUpdates(true, { retryOnFail: true });
      }
    }, CHECK_INTERVAL_MS);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pageshow', handlePageShow);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('pointerdown', handleUserActivity, { capture: true });
      document.removeEventListener('keydown', handleUserActivity, { capture: true });
      window.clearInterval(intervalId);
      if (wakeRetryTimerRef.current !== null) {
        window.clearTimeout(wakeRetryTimerRef.current);
        wakeRetryTimerRef.current = null;
      }
    };
  }, [checkForUpdates]);

  // Reload cleanly when a new Service Worker takes control after user-requested update
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

    const handleControllerChange = () => {
      if (!userTriggeredReloadRef.current || reloadingRef.current) return;
      reloadingRef.current = true;
      window.location.reload();
    };

    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);
    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
    };
  }, []);

  const applyUpdate = useCallback(async () => {
    if (isUpdating || reloadingRef.current) return;
    setIsUpdating(true);
    userTriggeredReloadRef.current = true;

    try {
      if (!registrationRef.current && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        registrationRef.current = (await navigator.serviceWorker.getRegistration().catch(() => undefined)) || null;
      }

      const registration = registrationRef.current;
      if (registration) {
        await registration.update().catch(() => undefined);

        // If a new SW just started installing after version.json detection, wait briefly for install
        const installingWorker = registration.installing;
        if (installingWorker && installingWorker.state !== 'installed') {
          await new Promise<void>((resolve) => {
            const timeoutId = window.setTimeout(resolve, 1500);
            const handleState = () => {
              if (installingWorker.state === 'installed' || installingWorker.state === 'redundant') {
                window.clearTimeout(timeoutId);
                installingWorker.removeEventListener('statechange', handleState);
                resolve();
              }
            };
            installingWorker.addEventListener('statechange', handleState);
          });
        }
      }

      if (needRefreshRef.current || registration?.waiting) {
        if ('caches' in window) {
          const cacheNames = await caches.keys().catch(() => [] as string[]);
          await Promise.all(cacheNames.map((name) => caches.delete(name)));
        }

        if (needRefreshRef.current) {
          await updateServiceWorker(true);
        } else if (registration?.waiting) {
          registration.waiting.postMessage({ type: 'SKIP_WAITING' });
        }

        // Fallback reload in case iOS standalone WebKit doesn't fire controllerchange quickly
        window.setTimeout(() => {
          if (!reloadingRef.current) {
            reloadingRef.current = true;
            window.location.reload();
          }
        }, 1200);
        return;
      }

      // If version.json mismatch occurred before SW swapped, purge stale CacheStorage and reload
      if ('caches' in window) {
        const cacheNames = await caches.keys().catch(() => [] as string[]);
        await Promise.all(cacheNames.map((name) => caches.delete(name)));
      }

      reloadingRef.current = true;
      window.location.reload();
    } catch {
      reloadingRef.current = true;
      window.location.reload();
    }
  }, [isUpdating, updateServiceWorker]);

  const dismissUpdate = useCallback(() => {
    dismissedVersionRef.current = latestServerVersionRef.current || '__sw_waiting__';
    setDismissed(true);
  }, []);

  const hasUpdate = needRefresh || hasVersionMismatch;

  return {
    hasUpdate,
    showBanner: hasUpdate && !dismissed,
    isUpdating,
    isChecking,
    buildVersion: currentBuildVersion,
    applyUpdate,
    dismissUpdate,
    checkForUpdates,
  };
}

