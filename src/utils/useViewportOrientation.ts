import { useEffect, useState } from 'react';

export const LANDSCAPE_HINT_STORAGE_KEY = 'trip-mochi:landscape-fs-hint-dismissed';
export const LANDSCAPE_HINT_MAX_HEIGHT = 520;

export function isLandscapeViewport(width: number, height: number): boolean {
  if (!Number.isFinite(width) || !Number.isFinite(height)) return false;
  if (width <= 0 || height <= 0) return false;
  return width > height;
}

export function shouldShowLandscapeHint(params: {
  isLandscape: boolean;
  height: number;
  isFullscreen: boolean;
  dismissed: boolean;
}): boolean {
  if (params.isFullscreen || params.dismissed) return false;
  if (!params.isLandscape) return false;
  return Number.isFinite(params.height) && params.height > 0 && params.height < LANDSCAPE_HINT_MAX_HEIGHT;
}

export function readLandscapeHintDismissed(): boolean {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return false;
    return window.sessionStorage.getItem(LANDSCAPE_HINT_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function markLandscapeHintDismissed(): void {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    window.sessionStorage.setItem(LANDSCAPE_HINT_STORAGE_KEY, '1');
  } catch {
    // Ignore storage failures (private mode / quota / sandbox)
  }
}

export interface ViewportOrientationState {
  isLandscape: boolean;
  width: number;
  height: number;
}

function readViewportSize(): ViewportOrientationState {
  if (typeof window === 'undefined') {
    return { isLandscape: false, width: 0, height: 0 };
  }
  const width = window.visualViewport?.width ?? window.innerWidth ?? document.documentElement.clientWidth ?? 0;
  const height = window.visualViewport?.height ?? window.innerHeight ?? document.documentElement.clientHeight ?? 0;
  const mediaMatches =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(orientation: landscape)').matches
      : false;
  return {
    isLandscape: width > 0 && height > 0 ? isLandscapeViewport(width, height) : mediaMatches,
    width: Math.round(width),
    height: Math.round(height),
  };
}

export function useViewportOrientation(): ViewportOrientationState {
  const [state, setState] = useState<ViewportOrientationState>(() => readViewportSize());

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const update = () => {
      const next = readViewportSize();
      setState((prev) =>
        prev.isLandscape === next.isLandscape &&
        prev.width === next.width &&
        prev.height === next.height
          ? prev
          : next
      );
    };

    const mql =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(orientation: landscape)')
        : null;

    const handleMqlChange = () => update();

    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    window.visualViewport?.addEventListener('resize', update);
    if (mql) {
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', handleMqlChange);
      } else if (typeof mql.addListener === 'function') {
        mql.addListener(handleMqlChange);
      }
    }

    update();

    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      window.visualViewport?.removeEventListener('resize', update);
      if (mql) {
        if (typeof mql.removeEventListener === 'function') {
          mql.removeEventListener('change', handleMqlChange);
        } else if (typeof mql.removeListener === 'function') {
          mql.removeListener(handleMqlChange);
        }
      }
    };
  }, []);

  return state;
}
