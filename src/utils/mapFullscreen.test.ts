import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  LANDSCAPE_HINT_MAX_HEIGHT,
  LANDSCAPE_HINT_STORAGE_KEY,
  isLandscapeViewport,
  markLandscapeHintDismissed,
  readLandscapeHintDismissed,
  shouldShowLandscapeHint,
} from './useViewportOrientation';
import {
  INITIAL_MAP_FULLSCREEN_STATE,
  mapFullscreenReducer,
  shouldCloseFullscreenOnEscape,
  shouldPopHistoryOnManualClose,
} from './mapFullscreenState';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('isLandscapeViewport', () => {
  it('returns true only when width is strictly greater than height', () => {
    expect(isLandscapeViewport(844, 390)).toBe(true);
    expect(isLandscapeViewport(390, 844)).toBe(false);
    expect(isLandscapeViewport(600, 600)).toBe(false);
  });

  it('returns false for zero, negative, NaN, or infinite values', () => {
    expect(isLandscapeViewport(0, 0)).toBe(false);
    expect(isLandscapeViewport(500, 0)).toBe(false);
    expect(isLandscapeViewport(-10, -20)).toBe(false);
    expect(isLandscapeViewport(Number.NaN, 300)).toBe(false);
    expect(isLandscapeViewport(Number.POSITIVE_INFINITY, 300)).toBe(false);
  });
});

describe('shouldShowLandscapeHint', () => {
  it('shows only on short landscape viewports when not fullscreen and not dismissed', () => {
    expect(
      shouldShowLandscapeHint({
        isLandscape: true,
        height: LANDSCAPE_HINT_MAX_HEIGHT - 1,
        isFullscreen: false,
        dismissed: false,
      })
    ).toBe(true);

    expect(
      shouldShowLandscapeHint({
        isLandscape: true,
        height: LANDSCAPE_HINT_MAX_HEIGHT,
        isFullscreen: false,
        dismissed: false,
      })
    ).toBe(false);

    expect(
      shouldShowLandscapeHint({
        isLandscape: true,
        height: 800,
        isFullscreen: false,
        dismissed: false,
      })
    ).toBe(false);

    expect(
      shouldShowLandscapeHint({
        isLandscape: false,
        height: 390,
        isFullscreen: false,
        dismissed: false,
      })
    ).toBe(false);

    expect(
      shouldShowLandscapeHint({
        isLandscape: true,
        height: 390,
        isFullscreen: true,
        dismissed: false,
      })
    ).toBe(false);

    expect(
      shouldShowLandscapeHint({
        isLandscape: true,
        height: 390,
        isFullscreen: false,
        dismissed: true,
      })
    ).toBe(false);
  });
});

describe('landscape hint sessionStorage helpers', () => {
  it('reads and writes dismissal flag safely', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', {
      sessionStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
          store.set(key, value);
        },
      },
    });

    expect(readLandscapeHintDismissed()).toBe(false);
    markLandscapeHintDismissed();
    expect(store.get(LANDSCAPE_HINT_STORAGE_KEY)).toBe('1');
    expect(readLandscapeHintDismissed()).toBe(true);
  });

  it('handles missing or throwing sessionStorage without crashing', () => {
    vi.stubGlobal('window', {});
    expect(readLandscapeHintDismissed()).toBe(false);
    expect(() => markLandscapeHintDismissed()).not.toThrow();

    vi.stubGlobal('window', {
      sessionStorage: {
        getItem: () => {
          throw new Error('blocked');
        },
        setItem: () => {
          throw new Error('quota');
        },
      },
    });
    expect(readLandscapeHintDismissed()).toBe(false);
    expect(() => markLandscapeHintDismissed()).not.toThrow();
  });
});

describe('mapFullscreenReducer', () => {
  it('opens a target, resets drawerOpen, and records pushedHistory', () => {
    const opened = mapFullscreenReducer(INITIAL_MAP_FULLSCREEN_STATE, {
      type: 'OPEN',
      target: 'daily',
      didPushHistory: true,
    });
    expect(opened).toEqual({
      active: 'daily',
      pushedHistory: true,
      drawerOpen: false,
    });
  });

  it('is a no-op when opening the already-active target', () => {
    const opened = mapFullscreenReducer(INITIAL_MAP_FULLSCREEN_STATE, {
      type: 'OPEN',
      target: 'overview',
      didPushHistory: true,
    });
    const duplicate = mapFullscreenReducer(opened, {
      type: 'OPEN',
      target: 'overview',
      didPushHistory: true,
    });
    expect(duplicate).toBe(opened);
  });

  it('preserves pushedHistory when switching directly between targets', () => {
    const daily = mapFullscreenReducer(INITIAL_MAP_FULLSCREEN_STATE, {
      type: 'OPEN',
      target: 'daily',
      didPushHistory: true,
    });
    const withDrawer = mapFullscreenReducer(daily, { type: 'SET_DRAWER', open: true });
    const switched = mapFullscreenReducer(withDrawer, {
      type: 'OPEN',
      target: 'overview',
      didPushHistory: false,
    });
    expect(switched).toEqual({
      active: 'overview',
      pushedHistory: true,
      drawerOpen: false,
    });
  });

  it('toggles and sets drawerOpen only when appropriate', () => {
    expect(mapFullscreenReducer(INITIAL_MAP_FULLSCREEN_STATE, { type: 'TOGGLE_DRAWER' })).toBe(
      INITIAL_MAP_FULLSCREEN_STATE
    );

    const opened = mapFullscreenReducer(INITIAL_MAP_FULLSCREEN_STATE, {
      type: 'OPEN',
      target: 'daily',
      didPushHistory: false,
    });
    const toggledOpen = mapFullscreenReducer(opened, { type: 'TOGGLE_DRAWER' });
    expect(toggledOpen.drawerOpen).toBe(true);

    const same = mapFullscreenReducer(toggledOpen, { type: 'SET_DRAWER', open: true });
    expect(same).toBe(toggledOpen);

    const toggledClosed = mapFullscreenReducer(toggledOpen, { type: 'TOGGLE_DRAWER' });
    expect(toggledClosed.drawerOpen).toBe(false);
  });

  it('clears state on CLOSE and POPSTATE', () => {
    const opened = {
      active: 'daily' as const,
      pushedHistory: true,
      drawerOpen: true,
    };
    expect(mapFullscreenReducer(opened, { type: 'CLOSE' })).toEqual(INITIAL_MAP_FULLSCREEN_STATE);
    expect(mapFullscreenReducer(opened, { type: 'POPSTATE' })).toEqual(INITIAL_MAP_FULLSCREEN_STATE);
    expect(mapFullscreenReducer(INITIAL_MAP_FULLSCREEN_STATE, { type: 'CLOSE' })).toBe(
      INITIAL_MAP_FULLSCREEN_STATE
    );
    expect(mapFullscreenReducer(INITIAL_MAP_FULLSCREEN_STATE, { type: 'POPSTATE' })).toBe(
      INITIAL_MAP_FULLSCREEN_STATE
    );
  });
});

describe('shouldCloseFullscreenOnEscape', () => {
  it('closes only when fullscreen is active and neither drawing nor blocked by a modal', () => {
    expect(
      shouldCloseFullscreenOnEscape({ isFullscreen: false, isDrawingActive: false })
    ).toBe(false);
    expect(
      shouldCloseFullscreenOnEscape({ isFullscreen: true, isDrawingActive: true })
    ).toBe(false);
    expect(
      shouldCloseFullscreenOnEscape({
        isFullscreen: true,
        isDrawingActive: false,
        hasBlockingModal: true,
      })
    ).toBe(false);
    expect(
      shouldCloseFullscreenOnEscape({
        isFullscreen: true,
        isDrawingActive: false,
        hasBlockingModal: false,
      })
    ).toBe(true);
  });
});

describe('shouldPopHistoryOnManualClose', () => {
  it('returns true only when pushedHistory is true and current history state carries our marker', () => {
    expect(
      shouldPopHistoryOnManualClose({
        pushedHistory: true,
        currentHistoryState: { tripMochiMapFullscreen: 'daily' },
      })
    ).toBe(true);
    expect(
      shouldPopHistoryOnManualClose({
        pushedHistory: true,
        currentHistoryState: { tripMochiMapFullscreen: 'overview' },
      })
    ).toBe(true);
    expect(
      shouldPopHistoryOnManualClose({
        pushedHistory: false,
        currentHistoryState: { tripMochiMapFullscreen: 'daily' },
      })
    ).toBe(false);
    expect(
      shouldPopHistoryOnManualClose({
        pushedHistory: true,
        currentHistoryState: { tripMochiMapFullscreen: 'other' },
      })
    ).toBe(false);
    expect(
      shouldPopHistoryOnManualClose({
        pushedHistory: true,
        currentHistoryState: null,
      })
    ).toBe(false);
  });
});
