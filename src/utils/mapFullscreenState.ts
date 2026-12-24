export type MapFullscreenTarget = 'overview' | 'daily';

export interface MapFullscreenState {
  active: MapFullscreenTarget | null;
  pushedHistory: boolean;
  drawerOpen: boolean;
}

export type MapFullscreenAction =
  | { type: 'OPEN'; target: MapFullscreenTarget; didPushHistory: boolean }
  | { type: 'CLOSE' }
  | { type: 'POPSTATE' }
  | { type: 'TOGGLE_DRAWER' }
  | { type: 'SET_DRAWER'; open: boolean };

export const INITIAL_MAP_FULLSCREEN_STATE: MapFullscreenState = {
  active: null,
  pushedHistory: false,
  drawerOpen: false,
};

export function mapFullscreenReducer(
  state: MapFullscreenState,
  action: MapFullscreenAction
): MapFullscreenState {
  switch (action.type) {
    case 'OPEN': {
      if (state.active === action.target) {
        return state;
      }
      return {
        active: action.target,
        pushedHistory: state.pushedHistory || action.didPushHistory,
        drawerOpen: false,
      };
    }
    case 'CLOSE': {
      if (state.active === null && !state.pushedHistory && !state.drawerOpen) {
        return state;
      }
      return {
        active: null,
        pushedHistory: false,
        drawerOpen: false,
      };
    }
    case 'POPSTATE': {
      if (state.active === null) {
        return state;
      }
      return {
        active: null,
        pushedHistory: false,
        drawerOpen: false,
      };
    }
    case 'TOGGLE_DRAWER': {
      if (state.active === null) return state;
      return {
        ...state,
        drawerOpen: !state.drawerOpen,
      };
    }
    case 'SET_DRAWER': {
      if (state.drawerOpen === action.open) return state;
      return {
        ...state,
        drawerOpen: action.open,
      };
    }
    default:
      return state;
  }
}

export function shouldCloseFullscreenOnEscape(params: {
  isFullscreen: boolean;
  isDrawingActive: boolean;
  hasBlockingModal?: boolean;
}): boolean {
  if (!params.isFullscreen) return false;
  if (params.isDrawingActive) return false;
  if (params.hasBlockingModal) return false;
  return true;
}

export function shouldPopHistoryOnManualClose(params: {
  pushedHistory: boolean;
  currentHistoryState: unknown;
}): boolean {
  if (!params.pushedHistory) return false;
  if (!params.currentHistoryState || typeof params.currentHistoryState !== 'object') {
    return false;
  }
  const marker = (params.currentHistoryState as Record<string, unknown>).tripMochiMapFullscreen;
  return marker === 'overview' || marker === 'daily';
}
