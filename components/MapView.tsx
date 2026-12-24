import React, { Component, ErrorInfo, ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  AlertTriangle,
  Bed,
  CalendarCheck,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Compass,
  Crosshair,
  Edit3,
  ExternalLink,
  Flag,
  Home,
  Layers,
  Link2,
  MapPin,
  Maximize2,
  Navigation,
  Plane,
  Plus,
  RotateCcw,
  Train,
  Utensils,
  X,
} from 'lucide-react';
import { DayMapStart, ScheduleItem, TripDay, UniversalTransportType } from '../types';
import {
  buildGoogleMapsDirectionsUrl,
  buildGoogleMapsPlaceUrl,
  buildRouteNavigationSegments,
  DayStationEntry,
  estimateSegmentTravel,
  extractDayStations,
  extractShortMapsUrl,
  findBetweenScheduleItems,
  formatCoord6,
  formatStraightDistanceLabel,
  formatTravelDuration,
  getValidItemCoords,
  getValidItemEndCoords,
  haversineDistanceKm,
  isStationItem,
  parseGpsInput,
  resolveSegmentTransit,
  sanitizeGoogleMapUrl,
  SegmentTravelEstimate,
  validateLatLng,
  ValidCoords,
} from '../utils/geo';
import {
  insertPoint,
  MAX_ROUTE_POINTS,
  movePoint,
  removePoint,
  resolveRouteForSegment,
  roundCoord6Number,
  routeLengthKm,
  RouteLatLng,
} from '../utils/routePath';
import {
  buildUpdatedDayMapStartRoute,
  resolveDayStart,
  ResolvedDayStart,
} from '../src/utils/dayStart';
import {
  buildDayChain,
  DayChain,
  DayChainNode,
  DayChainNodeKind,
  DayChainSegment,
  getChainNodeById,
  getIncomingSegmentByToId,
  getSegmentByFromId,
  isTransportSegment,
  shouldRenderSegmentLine,
} from '../src/utils/dayChain';
import {
  buildCoordSuggestions,
  CoordSuggestionOption,
  isAbnormalSuggestionDistance,
  ReverseTripSuggestion,
} from '../src/utils/coordSuggestions';
import {
  DEFAULT_SNAP_THRESHOLD_PX,
  findSnapTarget,
  SnapCandidate,
} from '../src/utils/snapToPin';
import {
  clusterPins,
  ClusterPinKind,
  computeSpiderfyOffsets,
  DEFAULT_CLUSTER_RADIUS_PX,
} from '../src/utils/mapCluster';
import {
  hideAll as hideAllDates,
  showAll as showAllDates,
  showOnly as showOnlyDate,
  toggleColorGroup as toggleDatesColorGroup,
  toggleDate as toggleSingleDate,
} from '../src/utils/overviewLayers';
import { OverviewFilterDay, OverviewLayerFilter } from './map/OverviewLayerFilter';
import { MapFullscreenShell } from './map/MapFullscreenShell';
import { SegmentActionsRow } from './map/SegmentActionsRow';
import { DayChainCompactList } from './map/DayChainCompactList';
import { DrawInstructionBar, DrawToolbar, PickModeBar } from './map/MapActionBars';
import { LandscapeFullscreenHint } from './map/LandscapeFullscreenHint';
import {
  createInitialDayStartDraft,
  DayStartModal,
  DayStartModalDraft,
} from './modals/DayStartModal';
import { MochiAvatar } from './MochiAvatar';
import { getBackupLabel, getCountedItems, isBackupItem } from '../src/utils/backupItems';
import {
  INITIAL_MAP_FULLSCREEN_STATE,
  mapFullscreenReducer,
  MapFullscreenTarget,
  shouldPopHistoryOnManualClose,
} from '../src/utils/mapFullscreenState';
import {
  markLandscapeHintDismissed,
  readLandscapeHintDismissed,
  shouldShowLandscapeHint,
  useViewportOrientation,
} from '../src/utils/useViewportOrientation';

export interface MapDateEntry extends TripDay {
  dayNum: number;
  month: number;
  day: number;
  monthDay: string;
  weekday: string;
}

export interface MapViewProps {
  tripDays: TripDay[];
  dates: MapDateEntry[];
  scheduleItems: ScheduleItem[];
  selectedDate: string;
  onSelectDate: (date: string) => void;
  onOpenDaySchedule: () => void;
  onUpdateItemLocation: (
    itemId: string,
    coords: { lat: string; lng: string },
    field?: 'gps' | 'gpsEnd'
  ) => Promise<void>;
  onUpdateItemRoute?: (
    itemId: string,
    route: { toId: string; pts: Array<{ lat: number; lng: number }> } | null,
    field?: 'routeToNext' | 'routeToNextFromEnd'
  ) => Promise<void>;
  onUpdateDayMapStart?: (
    date: string,
    next: DayMapStart | null,
    applyToDates?: string[]
  ) => Promise<void>;
  onCreateStation?: (itemData: Omit<ScheduleItem, 'id'>) => Promise<void>;
  isReadOnly?: boolean;
}

const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright';
const DAY_COLORS = ['#47634F', '#D97757', '#3B82A6', '#B5659B', '#C28A2E', '#5B7C5E'] as const;
const DEFAULT_CENTER: [number, number] = [25.033964, 121.564468];

type LocatedDayStation = DayStationEntry & { coords: ValidCoords };

interface DrawingSegmentTarget {
  fromKind: DayChainNodeKind;
  fromId: string;
  toId: string;
  sourceItemId?: string | null;
  routeField?: 'routeToNext' | 'routeToNextFromEnd' | null;
  fromLabel: string;
  toLabel: string;
  fromCoords: ValidCoords;
  toCoords: ValidCoords;
  dayColor: string;
  isTransport?: boolean;
}

interface OverviewStation extends LocatedDayStation {
  dayIndex: number;
  dayNum: number;
  monthDay: string;
  dayColor: string;
}

interface OverviewClusterPin {
  key: string;
  lat: number;
  lng: number;
  date: string;
  kind: ClusterPinKind;
  dayNum: number;
  monthDay: string;
  dayColor: string;
  node: DayChainNode;
}

/**
 * Shared day chain builder used by BOTH the Overview Map and the Daily Map
 * so both views apply identical node/segment ordering and route resolution rules.
 */
function buildChainForDate(params: {
  date: string;
  dayObj: TripDay | undefined | null;
  scheduleItems: ScheduleItem[];
  daySummary: ReturnType<typeof extractDayStations>;
}): DayChain {
  const stationDayNumberById = new Map<string, number>();
  for (const s of params.daySummary.stations) {
    stationDayNumberById.set(String(s.item.id), s.dayNumber);
  }
  const start = resolveDayStart(params.dayObj, params.date, params.scheduleItems);
  return buildDayChain({
    date: params.date,
    start,
    allDaySorted: getCountedItems(params.daySummary.allDaySorted),
    stationDayNumberById,
  });
}

interface MapErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
}

interface MapErrorBoundaryState {
  hasError: boolean;
}

class MapErrorBoundary extends Component<MapErrorBoundaryProps, MapErrorBoundaryState> {
  declare readonly props: Readonly<MapErrorBoundaryProps>;
  state: MapErrorBoundaryState = { hasError: false };

  constructor(props: MapErrorBoundaryProps) {
    super(props);
  }

  static getDerivedStateFromError(): MapErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('MapView boundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-3xl border-2 border-dashed border-[#E0E5D5] bg-[#FFFDF6] p-6 flex flex-col items-center justify-center text-center gap-2 min-h-[240px]">
          <MochiAvatar variant="sad" interactive={false} size={56} ariaLabel="地圖無法顯示" />
          <p className="text-sm font-black text-[#4A3024]">
            {this.props.fallbackTitle || '地圖圖層暫時無法顯示'}
          </p>
          <p className="text-xs font-bold text-[#6A5648]">
            清單、Google Maps 導航連結與座標編輯仍可正常使用。
          </p>
        </div>
      );
    }
    return this.props.children;
  }
}

function getPrefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function useIsCoarsePointer(): boolean {
  const [isCoarse, setIsCoarse] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(pointer: coarse)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(pointer: coarse)');
    const handler = (e: MediaQueryListEvent) => setIsCoarse(e.matches);
    setIsCoarse(mq.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handler);
      return () => mq.removeEventListener('change', handler);
    }
    mq.addListener(handler);
    return () => mq.removeListener(handler);
  }, []);

  return isCoarse;
}

function createPinElement(options: {
  numberText: string;
  bgColor: string;
  isSelected: boolean;
  ariaLabel: string;
  onSelect: () => void;
}): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'mochi-map-pin-btn';
  btn.setAttribute('aria-label', options.ariaLabel);
  btn.title = options.ariaLabel;

  btn.style.width = '36px';
  btn.style.height = '36px';
  btn.style.borderRadius = '9999px';
  btn.style.display = 'flex';
  btn.style.alignItems = 'center';
  btn.style.justifyContent = 'center';
  btn.style.border = options.isSelected ? '3px solid #FFFDF6' : '2.5px solid #FFFFFF';
  btn.style.backgroundColor = options.bgColor;
  btn.style.color = '#FFFFFF';
  btn.style.fontWeight = '900';
  btn.style.fontSize = options.numberText.length >= 2 ? '12px' : '13px';
  btn.style.fontFamily = "'Zen Maru Gothic', sans-serif";
  btn.style.lineHeight = '1';
  btn.style.cursor = 'pointer';
  btn.style.padding = '0';
  btn.style.boxShadow = options.isSelected
    ? '0 0 0 3px #4A3024, 0 6px 14px rgba(74, 48, 36, 0.35)'
    : '0 3px 8px rgba(74, 48, 36, 0.28)';
  btn.style.transform = options.isSelected ? 'scale(1.16)' : 'scale(1)';
  btn.style.transition = getPrefersReducedMotion() ? 'none' : 'transform 140ms ease, box-shadow 140ms ease';

  const span = document.createElement('span');
  span.textContent = options.numberText;
  btn.appendChild(span);

  // Prevent browser focus-scrolling when clicking map marker buttons inside overflow-hidden Leaflet containers
  btn.addEventListener('mousedown', (ev) => {
    ev.preventDefault();
  });

  btn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    options.onSelect();
  });

  btn.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      ev.stopPropagation();
      options.onSelect();
    }
  });

  return btn;
}

function createPickPreviewElement(): HTMLDivElement {
  const wrap = document.createElement('div');
  wrap.setAttribute('aria-hidden', 'true');
  wrap.style.width = '36px';
  wrap.style.height = '36px';
  wrap.style.borderRadius = '9999px';
  wrap.style.backgroundColor = '#D97757';
  wrap.style.border = '3px solid #FFFFFF';
  wrap.style.boxShadow = '0 0 0 3px #4A3024, 0 6px 14px rgba(74, 48, 36, 0.35)';
  wrap.style.display = 'flex';
  wrap.style.alignItems = 'center';
  wrap.style.justifyContent = 'center';
  wrap.style.color = '#FFFFFF';
  wrap.style.fontWeight = '900';
  wrap.style.fontSize = '14px';
  wrap.textContent = '+';
  return wrap;
}

function createStartPinElement(options: {
  source: 'auto-stay' | 'stay' | 'custom';
  borderColor: string;
  ariaLabel: string;
  compact?: boolean;
  onSelect: () => void;
}): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'mochi-map-start-pin-btn';
  btn.setAttribute('aria-label', options.ariaLabel);
  btn.title = options.ariaLabel;

  if (options.compact) {
    btn.style.width = '36px';
    btn.style.height = '36px';
    btn.style.padding = '0';
    btn.style.borderRadius = '9999px';
    btn.style.display = 'flex';
    btn.style.alignItems = 'center';
    btn.style.justifyContent = 'center';
    btn.style.border = 'none';
    btn.style.backgroundColor = 'transparent';
    btn.style.cursor = 'pointer';

    const circle = document.createElement('span');
    circle.style.width = '26px';
    circle.style.height = '26px';
    circle.style.borderRadius = '9999px';
    circle.style.display = 'flex';
    circle.style.alignItems = 'center';
    circle.style.justifyContent = 'center';
    circle.style.border = `2px solid ${options.borderColor}`;
    circle.style.backgroundColor = '#FFFDF6';
    circle.style.boxShadow = '0 2px 6px rgba(74, 48, 36, 0.28)';

    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '13');
    svg.setAttribute('height', '13');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', options.borderColor);
    svg.setAttribute('stroke-width', '2.5');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');

    if (options.source === 'custom') {
      const p1 = document.createElementNS(svgNS, 'path');
      p1.setAttribute('d', 'M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z');
      const l1 = document.createElementNS(svgNS, 'line');
      l1.setAttribute('x1', '4');
      l1.setAttribute('x2', '4');
      l1.setAttribute('y1', '22');
      l1.setAttribute('y2', '15');
      svg.appendChild(p1);
      svg.appendChild(l1);
    } else {
      const p1 = document.createElementNS(svgNS, 'path');
      p1.setAttribute('d', 'M3 10.5 12 3l9 7.5');
      const p2 = document.createElementNS(svgNS, 'path');
      p2.setAttribute('d', 'M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5');
      const p3 = document.createElementNS(svgNS, 'path');
      p3.setAttribute('d', 'M9.5 21v-6h5v6');
      svg.appendChild(p1);
      svg.appendChild(p2);
      svg.appendChild(p3);
    }

    circle.appendChild(svg);
    btn.appendChild(circle);

    btn.addEventListener('mousedown', (ev) => {
      ev.preventDefault();
    });
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      options.onSelect();
    });
    btn.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        ev.stopPropagation();
        options.onSelect();
      }
    });
    return btn;
  }

  btn.style.height = '34px';
  btn.style.padding = '0 10px 0 8px';
  btn.style.borderRadius = '9999px';
  btn.style.display = 'inline-flex';
  btn.style.alignItems = 'center';
  btn.style.justifyContent = 'center';
  btn.style.gap = '4px';
  btn.style.whiteSpace = 'nowrap';
  btn.style.border = `2.5px solid ${options.borderColor}`;
  btn.style.backgroundColor = '#FFFDF6';
  btn.style.color = '#4A3024';
  btn.style.fontWeight = '900';
  btn.style.fontSize = '11px';
  btn.style.fontFamily = "'Zen Maru Gothic', sans-serif";
  btn.style.lineHeight = '1';
  btn.style.cursor = 'pointer';
  btn.style.boxShadow = '0 3px 10px rgba(74, 48, 36, 0.28)';
  btn.style.transition = getPrefersReducedMotion() ? 'none' : 'transform 140ms ease, box-shadow 140ms ease';

  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', options.borderColor);
  svg.setAttribute('stroke-width', '2.5');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');

  if (options.source === 'custom') {
    const p1 = document.createElementNS(svgNS, 'path');
    p1.setAttribute('d', 'M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z');
    const l1 = document.createElementNS(svgNS, 'line');
    l1.setAttribute('x1', '4');
    l1.setAttribute('x2', '4');
    l1.setAttribute('y1', '22');
    l1.setAttribute('y2', '15');
    svg.appendChild(p1);
    svg.appendChild(l1);
  } else {
    const p1 = document.createElementNS(svgNS, 'path');
    p1.setAttribute('d', 'M3 10.5 12 3l9 7.5');
    const p2 = document.createElementNS(svgNS, 'path');
    p2.setAttribute('d', 'M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5');
    const p3 = document.createElementNS(svgNS, 'path');
    p3.setAttribute('d', 'M9.5 21v-6h5v6');
    svg.appendChild(p1);
    svg.appendChild(p2);
    svg.appendChild(p3);
  }

  const label = document.createElement('span');
  label.textContent = '出發';

  btn.appendChild(svg);
  btn.appendChild(label);

  btn.addEventListener('mousedown', (ev) => {
    ev.preventDefault();
  });

  btn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    options.onSelect();
  });

  btn.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      ev.stopPropagation();
      options.onSelect();
    }
  });

  return btn;
}

function createTransitPinElement(options: {
  emoji: string;
  label?: string;
  ariaLabel: string;
  compact?: boolean;
  onSelect: () => void;
}): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'mochi-map-transit-pin-btn';
  btn.setAttribute('aria-label', options.ariaLabel);
  btn.title = options.ariaLabel;

  if (options.compact) {
    btn.style.width = '36px';
    btn.style.height = '36px';
    btn.style.padding = '0';
    btn.style.borderRadius = '9999px';
    btn.style.display = 'flex';
    btn.style.alignItems = 'center';
    btn.style.justifyContent = 'center';
    btn.style.border = 'none';
    btn.style.backgroundColor = 'transparent';
    btn.style.cursor = 'pointer';

    const circle = document.createElement('span');
    circle.style.width = '26px';
    circle.style.height = '26px';
    circle.style.borderRadius = '9999px';
    circle.style.display = 'flex';
    circle.style.alignItems = 'center';
    circle.style.justifyContent = 'center';
    circle.style.border = '2px solid #FFFFFF';
    circle.style.backgroundColor = '#3B82A6';
    circle.style.color = '#FFFFFF';
    circle.style.fontSize = '12px';
    circle.style.lineHeight = '1';
    circle.style.boxShadow = '0 2px 6px rgba(30, 82, 120, 0.32)';
    circle.textContent = options.emoji;
    btn.appendChild(circle);

    btn.addEventListener('mousedown', (ev) => {
      ev.preventDefault();
    });
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      options.onSelect();
    });
    btn.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        ev.stopPropagation();
        options.onSelect();
      }
    });
    return btn;
  }

  btn.style.height = '30px';
  btn.style.padding = options.label ? '0 8px 0 6px' : '0';
  btn.style.minWidth = '30px';
  btn.style.maxWidth = '112px';
  btn.style.borderRadius = '9999px';
  btn.style.display = 'inline-flex';
  btn.style.alignItems = 'center';
  btn.style.justifyContent = 'center';
  btn.style.gap = '3px';
  btn.style.border = '2px solid #FFFFFF';
  btn.style.backgroundColor = '#3B82A6';
  btn.style.color = '#FFFFFF';
  btn.style.fontSize = '11px';
  btn.style.fontWeight = '800';
  btn.style.fontFamily = "'Zen Maru Gothic', sans-serif";
  btn.style.lineHeight = '1';
  btn.style.cursor = 'pointer';
  btn.style.whiteSpace = 'nowrap';
  btn.style.overflow = 'hidden';
  btn.style.boxShadow = '0 3px 8px rgba(30, 82, 120, 0.3)';
  btn.style.transition = getPrefersReducedMotion() ? 'none' : 'transform 140ms ease';

  const iconSpan = document.createElement('span');
  iconSpan.style.fontSize = '13px';
  iconSpan.style.flexShrink = '0';
  iconSpan.textContent = options.emoji;
  btn.appendChild(iconSpan);

  if (options.label) {
    const labelSpan = document.createElement('span');
    labelSpan.style.overflow = 'hidden';
    labelSpan.style.textOverflow = 'ellipsis';
    labelSpan.textContent = options.label;
    btn.appendChild(labelSpan);
  }

  btn.addEventListener('mousedown', (ev) => {
    ev.preventDefault();
  });

  btn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    options.onSelect();
  });

  btn.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      ev.stopPropagation();
      options.onSelect();
    }
  });

  return btn;
}

function createClusterBubbleElement(options: {
  count: number;
  bgColor: string;
  ariaLabel: string;
  onSelect: () => void;
}): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'mochi-map-cluster-btn';
  btn.setAttribute('aria-label', options.ariaLabel);
  btn.title = options.ariaLabel;

  btn.style.width = '36px';
  btn.style.height = '36px';
  btn.style.padding = '0';
  btn.style.borderRadius = '9999px';
  btn.style.display = 'flex';
  btn.style.alignItems = 'center';
  btn.style.justifyContent = 'center';
  btn.style.border = 'none';
  btn.style.backgroundColor = 'transparent';
  btn.style.cursor = 'pointer';

  const circle = document.createElement('span');
  circle.style.width = '34px';
  circle.style.height = '34px';
  circle.style.borderRadius = '9999px';
  circle.style.display = 'flex';
  circle.style.alignItems = 'center';
  circle.style.justifyContent = 'center';
  circle.style.backgroundColor = options.bgColor;
  circle.style.border = '2.5px solid #FFFFFF';
  circle.style.color = '#FFFFFF';
  circle.style.fontWeight = '900';
  circle.style.fontSize = options.count >= 100 ? '11px' : '12px';
  circle.style.fontFamily = "'Zen Maru Gothic', sans-serif";
  circle.style.lineHeight = '1';
  circle.style.boxShadow = '0 3px 10px rgba(74, 48, 36, 0.34)';
  circle.textContent = String(options.count);
  btn.appendChild(circle);

  btn.addEventListener('mousedown', (ev) => {
    ev.preventDefault();
  });
  btn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    options.onSelect();
  });
  btn.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      ev.stopPropagation();
      options.onSelect();
    }
  });

  return btn;
}

function createDimmedDotElement(options: {
  bgColor: string;
  ariaLabel: string;
  onSelect: () => void;
}): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'mochi-map-dimmed-dot-btn';
  btn.setAttribute('aria-label', options.ariaLabel);
  btn.title = options.ariaLabel;

  btn.style.width = '24px';
  btn.style.height = '24px';
  btn.style.padding = '0';
  btn.style.borderRadius = '9999px';
  btn.style.display = 'flex';
  btn.style.alignItems = 'center';
  btn.style.justifyContent = 'center';
  btn.style.border = 'none';
  btn.style.backgroundColor = 'transparent';
  btn.style.cursor = 'pointer';

  const dot = document.createElement('span');
  dot.style.width = '10px';
  dot.style.height = '10px';
  dot.style.borderRadius = '9999px';
  dot.style.backgroundColor = options.bgColor;
  dot.style.border = '1.5px solid #FFFFFF';
  dot.style.opacity = '0.85';
  dot.style.boxShadow = '0 1px 3px rgba(74, 48, 36, 0.25)';
  btn.appendChild(dot);

  btn.addEventListener('mousedown', (ev) => {
    ev.preventDefault();
  });
  btn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    options.onSelect();
  });
  btn.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      ev.stopPropagation();
      options.onSelect();
    }
  });

  return btn;
}

function createOverviewPopupNode(text: string): HTMLDivElement {
  const el = document.createElement('div');
  el.style.fontFamily = "'Zen Maru Gothic', sans-serif";
  el.style.fontSize = '12px';
  el.style.fontWeight = '800';
  el.style.color = '#4A3024';
  el.style.whiteSpace = 'nowrap';
  el.textContent = text;
  return el;
}

function createBackupPinElement(options: {
  type: ScheduleItem['type'];
  ariaLabel: string;
  onSelect: () => void;
}): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'mochi-map-backup-pin-btn';
  btn.setAttribute('aria-label', options.ariaLabel);
  btn.title = options.ariaLabel;

  btn.style.width = '26px';
  btn.style.height = '26px';
  btn.style.borderRadius = '9999px';
  btn.style.display = 'flex';
  btn.style.alignItems = 'center';
  btn.style.justifyContent = 'center';
  btn.style.border = '2px dashed #A23A52';
  btn.style.backgroundColor = 'rgba(255, 253, 246, 0.94)';
  btn.style.color = '#A23A52';
  btn.style.padding = '0';
  btn.style.cursor = 'pointer';
  btn.style.boxShadow = '0 2px 6px rgba(162, 58, 82, 0.22)';

  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '13');
  svg.setAttribute('height', '13');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2.2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');

  if (options.type === 'food') {
    const p1 = document.createElementNS(svgNS, 'path');
    p1.setAttribute('d', 'M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2');
    const p2 = document.createElementNS(svgNS, 'path');
    p2.setAttribute('d', 'M7 2v20');
    const p3 = document.createElementNS(svgNS, 'path');
    p3.setAttribute('d', 'M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7');
    svg.appendChild(p1);
    svg.appendChild(p2);
    svg.appendChild(p3);
  } else if (options.type === 'stay') {
    const p1 = document.createElementNS(svgNS, 'path');
    p1.setAttribute('d', 'M2 4v16');
    const p2 = document.createElementNS(svgNS, 'path');
    p2.setAttribute('d', 'M2 8h18a2 2 0 0 1 2 2v10');
    const p3 = document.createElementNS(svgNS, 'path');
    p3.setAttribute('d', 'M2 17h20');
    const p4 = document.createElementNS(svgNS, 'path');
    p4.setAttribute('d', 'M6 8v9');
    svg.appendChild(p1);
    svg.appendChild(p2);
    svg.appendChild(p3);
    svg.appendChild(p4);
  } else if (options.type === 'transport' || options.type === 'flight') {
    const p1 = document.createElementNS(svgNS, 'rect');
    p1.setAttribute('width', '16');
    p1.setAttribute('height', '16');
    p1.setAttribute('x', '4');
    p1.setAttribute('y', '3');
    p1.setAttribute('rx', '2');
    const p2 = document.createElementNS(svgNS, 'path');
    p2.setAttribute('d', 'M4 11h16');
    const p3 = document.createElementNS(svgNS, 'path');
    p3.setAttribute('d', 'm8 19-2 3');
    const p4 = document.createElementNS(svgNS, 'path');
    p4.setAttribute('d', 'm18 22-2-3');
    svg.appendChild(p1);
    svg.appendChild(p2);
    svg.appendChild(p3);
    svg.appendChild(p4);
  } else {
    const p1 = document.createElementNS(svgNS, 'path');
    p1.setAttribute('d', 'M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z');
    const c1 = document.createElementNS(svgNS, 'circle');
    c1.setAttribute('cx', '12');
    c1.setAttribute('cy', '13');
    c1.setAttribute('r', '3');
    svg.appendChild(p1);
    svg.appendChild(c1);
  }

  btn.appendChild(svg);
  btn.addEventListener('mousedown', (ev) => {
    ev.preventDefault();
  });
  btn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    options.onSelect();
  });
  btn.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      ev.stopPropagation();
      options.onSelect();
    }
  });
  return btn;
}

// Segment actions row is shared via ./map/SegmentActionsRow (used by both inline list and fullscreen compact list)

function createDrawNodeElement(dayColor: string, isSelected: boolean): HTMLDivElement {
  const hitArea = document.createElement('div');
  hitArea.setAttribute('role', 'button');
  hitArea.setAttribute(
    'aria-label',
    isSelected ? '已選取路線節點，可拖曳調整或刪除' : '路線節點，可拖曳調整或點擊選取'
  );
  hitArea.style.width = '44px';
  hitArea.style.height = '44px';
  hitArea.style.display = 'flex';
  hitArea.style.alignItems = 'center';
  hitArea.style.justifyContent = 'center';
  hitArea.style.cursor = 'grab';
  hitArea.style.touchAction = 'none';
  hitArea.style.backgroundColor = 'transparent';

  const dot = document.createElement('div');
  dot.style.width = '22px';
  dot.style.height = '22px';
  dot.style.borderRadius = '9999px';
  dot.style.pointerEvents = 'none';
  if (isSelected) {
    dot.style.backgroundColor = '#D97757';
    dot.style.border = '3px solid #FFFFFF';
    dot.style.boxShadow = '0 0 0 3px #4A3024, 0 4px 10px rgba(74, 48, 36, 0.42)';
    dot.style.transform = 'scale(1.12)';
  } else {
    dot.style.backgroundColor = '#FFFFFF';
    dot.style.border = `3px solid ${dayColor}`;
    dot.style.boxShadow = '0 2px 6px rgba(74, 48, 36, 0.34)';
  }
  hitArea.appendChild(dot);
  return hitArea;
}

function createDrawMidpointElement(dayColor: string): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.setAttribute('aria-label', '在線段中點插入節點');
  btn.style.width = '34px';
  btn.style.height = '34px';
  btn.style.display = 'flex';
  btn.style.alignItems = 'center';
  btn.style.justifyContent = 'center';
  btn.style.backgroundColor = 'transparent';
  btn.style.border = '0';
  btn.style.padding = '0';
  btn.style.cursor = 'pointer';

  const dot = document.createElement('span');
  dot.setAttribute('aria-hidden', 'true');
  dot.style.width = '14px';
  dot.style.height = '14px';
  dot.style.borderRadius = '9999px';
  dot.style.backgroundColor = 'rgba(255, 255, 255, 0.85)';
  dot.style.border = `2px solid ${dayColor}`;
  dot.style.opacity = '0.85';
  dot.style.boxShadow = '0 1px 4px rgba(74, 48, 36, 0.28)';
  dot.style.pointerEvents = 'none';
  btn.appendChild(dot);

  L.DomEvent.disableClickPropagation(btn);
  return btn;
}

function getCategoryBadgeMeta(type: ScheduleItem['type']): {
  label: string;
  bgClass: string;
  Icon: typeof Camera;
} {
  if (type === 'food') {
    return {
      label: '美食',
      bgClass: 'bg-orange-50 text-orange-700 border-orange-200',
      Icon: Utensils,
    };
  }
  if (type === 'stay') {
    return {
      label: '住宿',
      bgClass: 'bg-purple-50 text-purple-700 border-purple-200',
      Icon: Bed,
    };
  }
  return {
    label: '景點',
    bgClass: 'bg-[#EEF6F0] text-[#3F6347] border-[#CBE0D1]',
    Icon: Camera,
  };
}

interface CoordinateEditorPanelProps {
  item: ScheduleItem;
  field?: 'gps' | 'gpsEnd';
  initialCoords?: { lat: string; lng: string } | null;
  heading?: string;
  isPicking: boolean;
  disabledPick?: boolean;
  allDaySorted: ScheduleItem[];
  dayChain: DayChain;
  dayStart: ResolvedDayStart | null;
  otherDaysItems: ScheduleItem[];
  onStartPickOnMap: () => void;
  onSaveCoords: (coords: { lat: string; lng: string }) => Promise<void>;
  onSaveFieldCoords?: (
    field: 'gps' | 'gpsEnd',
    coords: { lat: string; lng: string }
  ) => Promise<void>;
  onClose?: () => void;
}

function looksLikeCombinedCoordText(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  return /[,，\s]|https?:|geo:/i.test(trimmed);
}

const CoordinateEditorPanel: React.FC<CoordinateEditorPanelProps> = ({
  item,
  field = 'gps',
  initialCoords,
  heading,
  isPicking,
  disabledPick = false,
  allDaySorted,
  dayChain,
  dayStart,
  otherDaysItems,
  onStartPickOnMap,
  onSaveCoords,
  onSaveFieldCoords,
  onClose,
}) => {
  const resolvedInitial = initialCoords !== undefined ? initialCoords : item.gps;
  const [pasteInput, setPasteInput] = useState('');
  const [latInput, setLatInput] = useState(resolvedInitial?.lat || '');
  const [lngInput, setLngInput] = useState(resolvedInitial?.lng || '');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [swappedSuggestion, setSwappedSuggestion] = useState<{ lat: string; lng: string } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [selectedSuggestionId, setSelectedSuggestionId] = useState<string | null>(null);
  const [isApplyingReverse, setIsApplyingReverse] = useState(false);

  useEffect(() => {
    setLatInput(resolvedInitial?.lat || '');
    setLngInput(resolvedInitial?.lng || '');
    setErrorMsg(null);
    setSwappedSuggestion(null);
    setSelectedSuggestionId(null);
  }, [item.id, field, resolvedInitial?.lat, resolvedInitial?.lng, heading]);

  const suggestions = useMemo(
    () =>
      buildCoordSuggestions({
        item,
        field: field === 'gpsEnd' ? 'gpsEnd' : 'gps',
        allDaySorted,
        dayChain,
        start: dayStart,
        otherDaysItems,
      }),
    [item, field, allDaySorted, dayChain, dayStart, otherDaysItems]
  );

  const otherDaysGrouped = useMemo(() => {
    const groups: Array<{ date: string; options: CoordSuggestionOption[] }> = [];
    const byDate = new Map<string, CoordSuggestionOption[]>();
    for (const opt of suggestions.otherDays) {
      const dateKey = opt.date || '其他日期';
      let list = byDate.get(dateKey);
      if (!list) {
        list = [];
        byDate.set(dateKey, list);
        groups.push({ date: dateKey, options: list });
      }
      list.push(opt);
    }
    return groups;
  }, [suggestions.otherDays]);

  const hasAnySuggestion =
    suggestions.recommended.length > 0 ||
    Boolean(suggestions.reverseTrip && onSaveFieldCoords) ||
    suggestions.dayNodes.length > 0 ||
    suggestions.otherDays.length > 0;

  const handleSelectSuggestion = (opt: CoordSuggestionOption) => {
    setLatInput(opt.lat);
    setLngInput(opt.lng);
    setSelectedSuggestionId(opt.id);
    setErrorMsg(null);
    setSwappedSuggestion(null);
  };

  const handleApplyReverseTrip = async (rev: ReverseTripSuggestion) => {
    if (!onSaveFieldCoords || isApplyingReverse || isSaving) return;
    setIsApplyingReverse(true);
    setErrorMsg(null);
    setSwappedSuggestion(null);
    try {
      await onSaveFieldCoords('gps', rev.targetStartCoords);
    } catch (err: any) {
      setErrorMsg(err?.message || '起點 A 儲存失敗，請稍後再試');
      setIsApplyingReverse(false);
      return;
    }
    try {
      await onSaveFieldCoords('gpsEnd', rev.targetEndCoords);
      setIsApplyingReverse(false);
      onClose?.();
    } catch (err: any) {
      const detail = err?.message ? `（${err.message}）` : '';
      setErrorMsg(`A 已儲存，B 儲存失敗${detail}`);
      setIsApplyingReverse(false);
    }
  };

  const inlineShortAlert = useMemo(() => {
    if (!pasteInput.trim()) return null;
    const shortUrl = extractShortMapsUrl(pasteInput);
    if (!shortUrl) return null;
    const parsed = parseGpsInput(pasteInput);
    if (parsed.ok) return null;
    return { reason: parsed.reason, shortUrl };
  }, [pasteInput]);

  const displayedErrorMsg = errorMsg || inlineShortAlert?.reason || null;
  const displayedShortUrl =
    inlineShortAlert?.shortUrl || (errorMsg ? extractShortMapsUrl(pasteInput) : null);

  const commitCoords = async (lat: string, lng: string) => {
    setIsSaving(true);
    setErrorMsg(null);
    try {
      await onSaveCoords({ lat, lng });
      setSwappedSuggestion(null);
      setPasteInput('');
      onClose?.();
    } catch (err: any) {
      setErrorMsg(err?.message || '儲存座標失敗，請稍後再試');
    } finally {
      setIsSaving(false);
    }
  };

  const handleApplyPaste = async () => {
    const parsed = parseGpsInput(pasteInput);
    if (parsed.ok) {
      setLatInput(parsed.lat);
      setLngInput(parsed.lng);
      await commitCoords(parsed.lat, parsed.lng);
      return;
    }
    setErrorMsg(parsed.reason);
    setSwappedSuggestion(parsed.swappedSuggestion || null);
  };

  const handleCoordPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData?.getData('text') || '';
    if (!looksLikeCombinedCoordText(pasted)) return;
    const parsed = parseGpsInput(pasted);
    if (parsed.ok) {
      e.preventDefault();
      setLatInput(parsed.lat);
      setLngInput(parsed.lng);
      setErrorMsg(null);
      setSwappedSuggestion(null);
      return;
    }
    if (parsed.swappedSuggestion) {
      e.preventDefault();
      setErrorMsg(parsed.reason);
      setSwappedSuggestion(parsed.swappedSuggestion);
    }
  };

  const handleCoordFieldChange = (field: 'lat' | 'lng', value: string) => {
    setErrorMsg(null);
    setSwappedSuggestion(null);
    if (looksLikeCombinedCoordText(value)) {
      const parsed = parseGpsInput(value);
      if (parsed.ok) {
        setLatInput(parsed.lat);
        setLngInput(parsed.lng);
        return;
      }
    }
    if (field === 'lat') setLatInput(value);
    else setLngInput(value);
  };

  const handleSaveManual = async () => {
    const latTrim = latInput.trim();
    const lngTrim = lngInput.trim();
    // Fallback: if user typed/pasted a combined "lat, lng" pair into a single box
    if (looksLikeCombinedCoordText(latTrim) || looksLikeCombinedCoordText(lngTrim)) {
      const combined = looksLikeCombinedCoordText(latTrim) ? latTrim : lngTrim;
      const parsed = parseGpsInput(combined);
      if (parsed.ok) {
        setLatInput(parsed.lat);
        setLngInput(parsed.lng);
        await commitCoords(parsed.lat, parsed.lng);
        return;
      }
    }
    const rawLat = Number(latTrim);
    const rawLng = Number(lngTrim);
    if (!latTrim || !lngTrim) {
      setErrorMsg('請同時輸入緯度與經度');
      setSwappedSuggestion(null);
      return;
    }
    const check = validateLatLng(rawLat, rawLng);
    if (check.ok) {
      await commitCoords(check.lat, check.lng);
      return;
    }
    setErrorMsg(check.reason);
    setSwappedSuggestion(check.swappedSuggestion || null);
  };

  return (
    <div className="mt-2.5 pt-2.5 border-t border-dashed border-[#E4DCC8] space-y-2.5">
      {heading && (
        <p className="text-[11px] font-black text-[#1E5278]">{heading}</p>
      )}

      {/* Existing location quick picker (copies numeric coords only; manual Save required for single-point) */}
      {hasAnySuggestion && (
        <div className="rounded-2xl border border-[#E0E5D5] bg-[#FAF5EA]/70 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-black text-[#4A3024]">
              使用已有的位置
            </span>
            <span className="text-[10px] font-bold text-[#6A5648]">
              點選填入下方欄位，按「儲存」寫入
            </span>
          </div>

          <div className="max-h-[240px] overflow-y-auto space-y-2 pr-0.5">
            {/* Smart recommendations */}
            {(suggestions.recommended.length > 0 ||
              (suggestions.reverseTrip && onSaveFieldCoords)) && (
              <div className="space-y-1.5">
                {suggestions.recommended.map((opt) => {
                  const isSel = selectedSuggestionId === opt.id;
                  const isFar = isAbnormalSuggestionDistance(opt.distanceKm);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectSuggestion(opt)}
                      aria-pressed={isSel}
                      className={`w-full min-h-[44px] px-2.5 py-2 rounded-xl border text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                        isSel
                          ? 'border-[#47634F] bg-[#E4EDE5]'
                          : 'border-[#A7D0EC] bg-[#EEF6FC] hover:bg-[#E1F0FA]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10px] font-black px-1.5 py-0.5 rounded-md bg-[#3B82A6] text-white shrink-0">
                            智慧推薦
                          </span>
                          <span className="text-xs font-black text-[#1E5278] break-words">
                            {opt.label}
                          </span>
                        </div>
                        {(opt.subLabel || isFar) && (
                          <p className="text-[11px] font-bold text-[#4A6880] mt-0.5 tabular-nums flex items-center gap-1.5 flex-wrap">
                            {opt.subLabel && <span>{opt.subLabel}</span>}
                            {isFar && (
                              <span className="text-[#9A3412]">⚠ 距離很遠</span>
                            )}
                          </p>
                        )}
                      </div>
                      {isSel && (
                        <Check size={14} className="text-[#47634F] shrink-0" strokeWidth={3} />
                      )}
                    </button>
                  );
                })}

                {suggestions.reverseTrip && onSaveFieldCoords && (
                  <div className="rounded-xl border border-[#A7D0EC] bg-[#EEF6FC] px-2.5 py-2 flex items-center justify-between gap-2 flex-wrap">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[10px] font-black px-1.5 py-0.5 rounded-md bg-[#3B82A6] text-white shrink-0">
                          智慧推薦
                        </span>
                        <span className="text-xs font-black text-[#1E5278]">
                          {suggestions.reverseTrip.label}（{suggestions.reverseTrip.sourceTitle}）
                        </span>
                      </div>
                      <p className="text-[11px] font-bold text-[#4A6880] mt-0.5 break-words">
                        {suggestions.reverseTrip.previewText}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isApplyingReverse || isSaving}
                      onClick={() => handleApplyReverseTrip(suggestions.reverseTrip!)}
                      className="min-h-[36px] px-3 rounded-lg bg-[#3B82A6] text-white text-xs font-black hover:bg-[#2F6A88] disabled:opacity-50 cursor-pointer shrink-0 transition-colors"
                    >
                      {isApplyingReverse ? '套用中...' : '套用'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Same-day positions */}
            {suggestions.dayNodes.length > 0 && (
              <div className="space-y-1">
                <p className="text-[10px] font-black text-[#6A5648] px-0.5">
                  當日位置
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {suggestions.dayNodes.map((opt) => {
                    const isSel = selectedSuggestionId === opt.id;
                    const isFar = isAbnormalSuggestionDistance(opt.distanceKm);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleSelectSuggestion(opt)}
                        aria-pressed={isSel}
                        className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-left transition-colors cursor-pointer flex items-center justify-between gap-1.5 ${
                          isSel
                            ? 'border-[#47634F] bg-[#E4EDE5]'
                            : 'border-[#E0E5D5] bg-white hover:bg-[#F0F7F4]'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-[11px] font-black text-[#4A3024] break-words leading-snug">
                            {opt.label}
                          </p>
                          {(opt.subLabel || isFar) && (
                            <p className="text-[10px] font-bold text-[#6A5648] mt-0.5 tabular-nums flex items-center gap-1 flex-wrap">
                              {opt.subLabel && <span>{opt.subLabel}</span>}
                              {isFar && (
                                <span className="text-[#9A3412]">⚠ 距離很遠</span>
                              )}
                            </p>
                          )}
                        </div>
                        {isSel && (
                          <Check size={13} className="text-[#47634F] shrink-0" strokeWidth={3} />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Other days items (collapsed by default) */}
            {suggestions.otherDays.length > 0 && (
              <details className="rounded-xl border border-[#E0E5D5] bg-white/80">
                <summary className="min-h-[40px] px-2.5 py-1.5 text-[11px] font-black text-[#6A5648] cursor-pointer flex items-center justify-between select-none hover:text-[#4A3024]">
                  <span>其他天的站點（{suggestions.otherDays.length}）</span>
                </summary>
                <div className="px-2 pb-2 space-y-2 border-t border-dashed border-[#E0E5D5] pt-2">
                  {otherDaysGrouped.map((grp) => (
                    <div key={grp.date} className="space-y-1">
                      <p className="text-[10px] font-black text-[#6A5648] tabular-nums px-0.5">
                        {grp.date}
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {grp.options.map((opt) => {
                          const isSel = selectedSuggestionId === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => handleSelectSuggestion(opt)}
                              aria-pressed={isSel}
                              className={`min-h-[44px] px-2.5 py-1.5 rounded-xl border text-left transition-colors cursor-pointer flex items-center justify-between gap-1.5 ${
                                isSel
                                  ? 'border-[#47634F] bg-[#E4EDE5]'
                                  : 'border-[#E0E5D5] bg-white hover:bg-[#F0F7F4]'
                              }`}
                            >
                              <span className="text-[11px] font-black text-[#4A3024] break-words leading-snug min-w-0 flex-1">
                                {opt.label}
                              </span>
                              {isSel && (
                                <Check size={13} className="text-[#47634F] shrink-0" strokeWidth={3} />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </div>
        </div>
      )}

      {/* Method 1: Paste Google Maps URL, app share text, or coordinates */}
      <div>
        <label className="block text-[11px] font-black text-[#6A5648] mb-1">
          方法一：貼上 Google Maps 網址、分享內容或座標
        </label>
        <div className="flex items-stretch gap-1.5">
          <input
            type="text"
            value={pasteInput}
            onChange={(e) => {
              const val = e.target.value;
              setPasteInput(val);
              setErrorMsg(null);
              setSwappedSuggestion(null);
              if (looksLikeCombinedCoordText(val)) {
                const parsed = parseGpsInput(val);
                if (parsed.ok) {
                  setLatInput(parsed.lat);
                  setLngInput(parsed.lng);
                }
              }
            }}
            placeholder="貼上分享網址、長網址或 22.672280, 120.279348"
            className="flex-1 min-w-0 min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#E0E5D5] bg-white text-xs font-bold text-[#4A3024] placeholder:text-[#9A8D7F] outline-none focus:border-[#47634F]"
          />
          <button
            type="button"
            disabled={isSaving || !pasteInput.trim()}
            onClick={handleApplyPaste}
            className="min-h-[40px] px-3 rounded-xl bg-[#47634F] text-white text-xs font-black hover:bg-[#3A5241] disabled:opacity-45 cursor-pointer shrink-0 transition-colors"
          >
            套用
          </button>
        </div>
      </div>

      {/* Method 2: Manual lat/lng */}
      <div>
        <label className="block text-[11px] font-black text-[#6A5648] mb-1">
          方法二：手動輸入或直接貼上「緯度, 經度」（會自動拆成兩格）
        </label>
        <div className="flex items-stretch gap-1.5 flex-wrap sm:flex-nowrap">
          <input
            type="text"
            inputMode="decimal"
            value={latInput}
            onPaste={handleCoordPaste}
            onChange={(e) => handleCoordFieldChange('lat', e.target.value)}
            placeholder="緯度 Lat（可直接貼上 緯度, 經度）"
            aria-label="緯度"
            className="flex-1 min-w-[96px] min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#E0E5D5] bg-white text-xs font-bold tabular-nums text-[#4A3024] placeholder:text-[#9A8D7F] outline-none focus:border-[#47634F]"
          />
          <input
            type="text"
            inputMode="decimal"
            value={lngInput}
            onPaste={handleCoordPaste}
            onChange={(e) => handleCoordFieldChange('lng', e.target.value)}
            placeholder="經度 Lng"
            aria-label="經度"
            className="flex-1 min-w-[96px] min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#E0E5D5] bg-white text-xs font-bold tabular-nums text-[#4A3024] placeholder:text-[#9A8D7F] outline-none focus:border-[#47634F]"
          />
          <button
            type="button"
            disabled={isSaving}
            onClick={handleSaveManual}
            className="min-h-[40px] px-3 rounded-xl bg-[#FFFDF6] border-2 border-[#47634F] text-[#47634F] text-xs font-black hover:bg-[#E4EDE5] disabled:opacity-45 cursor-pointer shrink-0 transition-colors"
          >
            儲存
          </button>
        </div>
      </div>

      {/* Method 3: Pick on map */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <button
          type="button"
          disabled={disabledPick}
          onClick={onStartPickOnMap}
          className={`min-h-[40px] px-3 py-1.5 rounded-xl border-2 text-xs font-black inline-flex items-center gap-1.5 transition-all ${
            disabledPick
              ? 'bg-[#FAF5EA] text-[#9A8D7F] border-[#E0E5D5] opacity-60 cursor-not-allowed'
              : isPicking
                ? 'bg-[#D97757] text-white border-[#D97757] shadow-xs cursor-pointer'
                : 'bg-[#E4EDE5] text-[#47634F] border-[#9DB8A3] hover:bg-[#D5E3D7] cursor-pointer'
          }`}
        >
          <Crosshair size={14} strokeWidth={2.5} />
          <span>
            {disabledPick
              ? '手繪路線中不可選點'
              : isPicking
                ? '正在地圖選點中（請點選地圖）'
                : '方法三：在地圖上點選位置'}
          </span>
        </button>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] px-2.5 text-xs font-bold text-[#6A5648] hover:text-[#4A3024] cursor-pointer"
          >
            收合
          </button>
        )}
      </div>

      {displayedErrorMsg && (
        <div
          role="alert"
          className="rounded-xl bg-[#FBF2F2] border border-[#E5B8B8] px-3 py-2 text-[11px] font-bold text-[#8A2A2A] flex items-center justify-between gap-2 flex-wrap"
        >
          <span className="min-w-0 flex-1 leading-relaxed">{displayedErrorMsg}</span>
          {displayedShortUrl && (
            <a
              href={displayedShortUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 py-1 rounded-lg bg-[#47634F] text-white text-[11px] font-black inline-flex items-center gap-1 hover:bg-[#3A5241] shrink-0"
            >
              <ExternalLink size={12} strokeWidth={2.5} />
              <span>開啟連結</span>
            </a>
          )}
          {swappedSuggestion && (
            <button
              type="button"
              disabled={isSaving}
              onClick={() => {
                setLatInput(swappedSuggestion.lat);
                setLngInput(swappedSuggestion.lng);
                void commitCoords(swappedSuggestion.lat, swappedSuggestion.lng);
              }}
              className="px-2.5 py-1 rounded-lg bg-[#8A2A2A] text-white text-[11px] font-black hover:opacity-90 cursor-pointer shrink-0"
            >
              對調並儲存
            </button>
          )}
        </div>
      )}
    </div>
  );
};

type MapCreateItemType = 'spot' | 'food' | 'stay' | 'transport';
type TransportCreateMode = Exclude<UniversalTransportType, 'flight'> | 'car';

const TRANSPORT_MODE_OPTIONS: ReadonlyArray<{
  id: TransportCreateMode;
  label: string;
  shortLabel: string;
  emoji: string;
}> = [
  { id: 'train', label: '火車 / 地鐵', shortLabel: '火車', emoji: '🚆' },
  { id: 'high_speed', label: '高鐵', shortLabel: '高鐵', emoji: '🚄' },
  { id: 'bus', label: '公車 / 巴士', shortLabel: '巴士', emoji: '🚌' },
  { id: 'walk', label: '步行', shortLabel: '步行', emoji: '🚶' },
  { id: 'car', label: '開車 / 自駕', shortLabel: '自駕', emoji: '🚗' },
  { id: 'cable_car', label: '纜車', shortLabel: '纜車', emoji: '🚡' },
  { id: 'boat', label: '渡輪 / 船', shortLabel: '渡輪', emoji: '⛴️' },
];

interface NewCustomStationPanelProps {
  dayNum: number;
  monthDay: string;
  activeDate: string;
  initialType?: MapCreateItemType;
  latInput: string;
  lngInput: string;
  onChangeLat: (val: string) => void;
  onChangeLng: (val: string) => void;
  isPicking: boolean;
  disabledPick?: boolean;
  onStartPickOnMap: () => void;
  onCreateStation: (itemData: Omit<ScheduleItem, 'id'>) => Promise<void>;
  onClose: () => void;
}

const NewCustomStationPanel: React.FC<NewCustomStationPanelProps> = ({
  dayNum,
  monthDay,
  activeDate,
  initialType = 'spot',
  latInput,
  lngInput,
  onChangeLat,
  onChangeLng,
  isPicking,
  disabledPick = false,
  onStartPickOnMap,
  onCreateStation,
  onClose,
}) => {
  const [stationType, setStationType] = useState<MapCreateItemType>(initialType);
  const [title, setTitle] = useState('');
  const [time, setTime] = useState('10:00');
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [pasteInput, setPasteInput] = useState('');
  const [transportMode, setTransportMode] = useState<TransportCreateMode>('train');
  const [fromStation, setFromStation] = useState('');
  const [toStation, setToStation] = useState('');
  const [duration, setDuration] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [swappedSuggestion, setSwappedSuggestion] = useState<{ lat: string; lng: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    setStationType(initialType);
    setErrorMsg(null);
    setSwappedSuggestion(null);
  }, [initialType]);

  const isTransport = stationType === 'transport';

  const inlineShortAlert = useMemo(() => {
    if (!pasteInput.trim()) return null;
    const shortUrl = extractShortMapsUrl(pasteInput);
    if (!shortUrl) return null;
    const parsed = parseGpsInput(pasteInput);
    if (parsed.ok) return null;
    return { reason: parsed.reason, shortUrl };
  }, [pasteInput]);

  const displayedErrorMsg = errorMsg || inlineShortAlert?.reason || null;
  const displayedShortUrl =
    inlineShortAlert?.shortUrl || (errorMsg ? extractShortMapsUrl(pasteInput) : null);

  const handleApplyPaste = () => {
    const parsed = parseGpsInput(pasteInput);
    if (parsed.ok) {
      onChangeLat(parsed.lat);
      onChangeLng(parsed.lng);
      setPasteInput('');
      setErrorMsg(null);
      setSwappedSuggestion(null);
      return;
    }
    setErrorMsg(parsed.reason);
    setSwappedSuggestion(parsed.swappedSuggestion || null);
  };

  const handleCoordPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData?.getData('text') || '';
    if (!looksLikeCombinedCoordText(pasted)) return;
    const parsed = parseGpsInput(pasted);
    if (parsed.ok) {
      e.preventDefault();
      onChangeLat(parsed.lat);
      onChangeLng(parsed.lng);
      setPasteInput('');
      setErrorMsg(null);
      setSwappedSuggestion(null);
      return;
    }
    if (parsed.swappedSuggestion) {
      e.preventDefault();
      setErrorMsg(parsed.reason);
      setSwappedSuggestion(parsed.swappedSuggestion);
    }
  };

  const handleCoordFieldChange = (field: 'lat' | 'lng', value: string) => {
    setErrorMsg(null);
    setSwappedSuggestion(null);
    if (looksLikeCombinedCoordText(value)) {
      const parsed = parseGpsInput(value);
      if (parsed.ok) {
        onChangeLat(parsed.lat);
        onChangeLng(parsed.lng);
        setPasteInput('');
        return;
      }
    }
    if (field === 'lat') onChangeLat(value);
    else onChangeLng(value);
  };

  const resolveOptionalGps = ():
    | { ok: true; gps?: { lat: string; lng: string } }
    | { ok: false } => {
    const latTrim = latInput.trim();
    const lngTrim = lngInput.trim();
    const hasLat = latTrim !== '';
    const hasLng = lngTrim !== '';

    if (hasLat || hasLng) {
      if (looksLikeCombinedCoordText(latTrim) || looksLikeCombinedCoordText(lngTrim)) {
        const combined = looksLikeCombinedCoordText(latTrim) ? latTrim : lngTrim;
        const parsed = parseGpsInput(combined);
        if (parsed.ok) {
          onChangeLat(parsed.lat);
          onChangeLng(parsed.lng);
          return { ok: true, gps: { lat: parsed.lat, lng: parsed.lng } };
        }
      }
      if (!hasLat || !hasLng) {
        setErrorMsg('若要設定座標，請同時填寫緯度與經度');
        setSwappedSuggestion(null);
        return { ok: false };
      }
      const check = validateLatLng(Number(latTrim), Number(lngTrim));
      if (!check.ok) {
        setErrorMsg(check.reason);
        setSwappedSuggestion(check.swappedSuggestion || null);
        return { ok: false };
      }
      return { ok: true, gps: { lat: check.lat, lng: check.lng } };
    }

    if (pasteInput.trim()) {
      const parsed = parseGpsInput(pasteInput);
      if (!parsed.ok) {
        setErrorMsg(parsed.reason);
        setSwappedSuggestion(parsed.swappedSuggestion || null);
        return { ok: false };
      }
      onChangeLat(parsed.lat);
      onChangeLng(parsed.lng);
      return { ok: true, gps: { lat: parsed.lat, lng: parsed.lng } };
    }

    return { ok: true };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (isTransport) {
      const gpsResult = resolveOptionalGps();
      if (!gpsResult.ok) return;
      const finalGps = gpsResult.gps;

      const trimmedTitle = title.trim();
      const trimmedFrom = fromStation.trim();
      const trimmedTo = toStation.trim();
      const trimmedDuration = duration.trim();
      const modeMeta =
        TRANSPORT_MODE_OPTIONS.find((m) => m.id === transportMode) || TRANSPORT_MODE_OPTIONS[0];

      const resolvedTitle =
        trimmedTitle ||
        (trimmedFrom && trimmedTo
          ? `${trimmedFrom} → ${trimmedTo}`
          : trimmedFrom
            ? `${trimmedFrom} ${modeMeta.shortLabel}`
            : trimmedTo
              ? `前往 ${trimmedTo}（${modeMeta.shortLabel}）`
              : modeMeta.shortLabel);

      setIsSubmitting(true);
      setErrorMsg(null);
      setSwappedSuggestion(null);
      try {
        if (transportMode === 'car') {
          await onCreateStation({
            date: activeDate,
            time: time || '10:00',
            title: resolvedTitle,
            type: 'transport',
            location: trimmedFrom || trimmedTo || '未指定地點',
            notes: [trimmedDuration ? `預估車程：${trimmedDuration}` : '', notes.trim()]
              .filter(Boolean)
              .join('\n'),
            ...(finalGps ? { gps: finalGps } : {}),
            carRental: {
              hasRental: true,
              company: trimmedFrom || resolvedTitle,
              carModel: trimmedTo || '',
            },
          });
        } else {
          await onCreateStation({
            date: activeDate,
            time: time || '10:00',
            title: resolvedTitle,
            type: 'transport',
            location: trimmedFrom || trimmedTo || '未指定地點',
            notes: notes.trim(),
            ...(finalGps ? { gps: finalGps } : {}),
            transitDetails: {
              legs: [
                {
                  id: `leg-${Date.now()}`,
                  fromStation: trimmedFrom,
                  toStation: trimmedTo,
                  departureTime: time || '10:00',
                  arrivalTime: '',
                  transportType: transportMode,
                  duration: trimmedDuration,
                },
              ],
              fare: { currency: 'TWD' },
            },
          });
        }
        onClose();
      } catch (err: any) {
        setErrorMsg(err?.message || '新增交通失敗，請稍後再試');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setErrorMsg('請輸入自定義站點名稱');
      setSwappedSuggestion(null);
      return;
    }

    const gpsResult = resolveOptionalGps();
    if (!gpsResult.ok) return;
    const finalGps = gpsResult.gps;

    setIsSubmitting(true);
    setErrorMsg(null);
    setSwappedSuggestion(null);
    try {
      await onCreateStation({
        date: activeDate,
        time: time || '10:00',
        title: trimmedTitle,
        type: stationType,
        location: location.trim() || '未指定地點',
        notes: notes.trim(),
        ...(finalGps ? { gps: finalGps } : {}),
      });
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || '新增站點失敗，請稍後再試');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={`rounded-3xl border-2 bg-[#FFFDF6] shadow-hard-sm p-4 space-y-3 ${
        isTransport ? 'border-[#3B82A6]' : 'border-[#47634F]'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-7 h-7 rounded-xl text-white flex items-center justify-center shrink-0 ${
              isTransport ? 'bg-[#3B82A6]' : 'bg-[#47634F]'
            }`}
          >
            {isTransport ? <Train size={15} strokeWidth={2.5} /> : <Plus size={15} strokeWidth={3} />}
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-black text-[#4A3024] leading-tight">
              {isTransport ? '新增交通' : '新增自定義站'}
            </h3>
            <p className="text-[11px] font-bold text-[#6A5648]">
              Day {dayNum} ({monthDay}) · 會同步加入行程表
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={isTransport ? '關閉新增交通表單' : '關閉新增自定義站表單'}
          className="min-w-[36px] min-h-[36px] rounded-xl bg-white border border-[#E0E5D5] text-[#6A5648] flex items-center justify-center hover:bg-[#FAF5EA] cursor-pointer"
        >
          <X size={15} />
        </button>
      </div>

      {/* Type selector */}
      <div className="grid grid-cols-4 gap-1.5">
        {(
          [
            { id: 'spot', label: '景點', Icon: Camera },
            { id: 'food', label: '美食', Icon: Utensils },
            { id: 'stay', label: '住宿', Icon: Bed },
            { id: 'transport', label: '交通', Icon: Train },
          ] as const
        ).map(({ id, label, Icon }) => {
          const active = stationType === id;
          const activeStyle =
            id === 'transport'
              ? 'bg-[#3B82A6] text-white border-[#3B82A6] shadow-2xs'
              : 'bg-[#47634F] text-white border-[#47634F] shadow-2xs';
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                setStationType(id);
                setErrorMsg(null);
                setSwappedSuggestion(null);
              }}
              className={`min-h-[38px] px-2 py-1.5 rounded-xl border-2 text-xs font-black inline-flex items-center justify-center gap-1 cursor-pointer transition-all ${
                active
                  ? activeStyle
                  : 'bg-white text-[#6A5648] border-[#E0E5D5] hover:border-[#9DB8A3]'
              }`}
            >
              <Icon size={13} />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {isTransport ? (
        <>
          {/* Transport mode selector */}
          <div>
            <span className="block text-[11px] font-black text-[#6A5648] mb-1.5">
              交通方式
            </span>
            <div className="flex items-center gap-1.5 flex-wrap">
              {TRANSPORT_MODE_OPTIONS.map((mode) => {
                const active = transportMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setTransportMode(mode.id)}
                    className={`min-h-[34px] px-2.5 py-1 rounded-xl border text-xs font-black inline-flex items-center gap-1 cursor-pointer transition-all ${
                      active
                        ? 'bg-[#EEF6FC] text-[#1E5278] border-[#3B82A6] shadow-2xs'
                        : 'bg-white text-[#6A5648] border-[#E0E5D5] hover:border-[#A7D0EC]'
                    }`}
                  >
                    <span aria-hidden="true">{mode.emoji}</span>
                    <span>{mode.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Time & Duration */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="new-transport-time"
                className="block text-[11px] font-black text-[#6A5648] mb-1"
              >
                出發時間
              </label>
              <input
                id="new-transport-time"
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#E0E5D5] bg-white text-xs font-bold tabular-nums text-[#4A3024] outline-none focus:border-[#3B82A6]"
              />
            </div>
            <div>
              <label
                htmlFor="new-transport-duration"
                className="block text-[11px] font-black text-[#6A5648] mb-1"
              >
                預估車程（選填）
              </label>
              <input
                id="new-transport-duration"
                type="text"
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                placeholder="例如：25分 或 1h 15m"
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E0E5D5] bg-white text-xs font-bold text-[#4A3024] placeholder:text-[#9A8D7F] outline-none focus:border-[#3B82A6]"
              />
            </div>
          </div>

          {/* From & To */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="new-transport-from"
                className="block text-[11px] font-black text-[#6A5648] mb-1"
              >
                出發地／起點（選填）
              </label>
              <input
                id="new-transport-from"
                type="text"
                value={fromStation}
                onChange={(e) => setFromStation(e.target.value)}
                placeholder="例如：京都車站"
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E0E5D5] bg-white text-xs font-bold text-[#4A3024] placeholder:text-[#9A8D7F] outline-none focus:border-[#3B82A6]"
              />
            </div>
            <div>
              <label
                htmlFor="new-transport-to"
                className="block text-[11px] font-black text-[#6A5648] mb-1"
              >
                抵達地／終點（選填）
              </label>
              <input
                id="new-transport-to"
                type="text"
                value={toStation}
                onChange={(e) => setToStation(e.target.value)}
                placeholder="例如：清水道"
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E0E5D5] bg-white text-xs font-bold text-[#4A3024] placeholder:text-[#9A8D7F] outline-none focus:border-[#3B82A6]"
              />
            </div>
          </div>

          {/* Optional custom title & Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="new-transport-title"
                className="block text-[11px] font-black text-[#6A5648] mb-1"
              >
                交通名稱（選填，留白自動命名）
              </label>
              <input
                id="new-transport-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="例如：搭乘市巴士 206 號"
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E0E5D5] bg-white text-xs font-bold text-[#4A3024] placeholder:text-[#9A8D7F] outline-none focus:border-[#3B82A6]"
              />
            </div>
            <div>
              <label
                htmlFor="new-transport-notes"
                className="block text-[11px] font-black text-[#6A5648] mb-1"
              >
                備註（選填）
              </label>
              <input
                id="new-transport-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="月台、車次或轉乘提醒"
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E0E5D5] bg-white text-xs font-bold text-[#4A3024] placeholder:text-[#9A8D7F] outline-none focus:border-[#3B82A6]"
              />
            </div>
          </div>
        </>
      ) : (
        <>
          {/* Title & Time */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="sm:col-span-2">
              <label
                htmlFor="new-custom-station-title"
                className="block text-[11px] font-black text-[#6A5648] mb-1"
              >
                站點名稱（必填）
              </label>
              <input
                id="new-custom-station-title"
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder="例如：私房觀景台、晚餐燒肉店"
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E0E5D5] bg-white text-xs font-bold text-[#4A3024] placeholder:text-[#9A8D7F] outline-none focus:border-[#47634F]"
              />
            </div>
            <div>
              <label
                htmlFor="new-custom-station-time"
                className="block text-[11px] font-black text-[#6A5648] mb-1"
              >
                預計時間
              </label>
              <input
                id="new-custom-station-time"
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#E0E5D5] bg-white text-xs font-bold tabular-nums text-[#4A3024] outline-none focus:border-[#47634F]"
              />
            </div>
          </div>

          {/* Location & Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="new-custom-station-location"
                className="block text-[11px] font-black text-[#6A5648] mb-1"
              >
                地點／地址（選填）
              </label>
              <input
                id="new-custom-station-location"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="輸入地址或地標名稱"
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E0E5D5] bg-white text-xs font-bold text-[#4A3024] placeholder:text-[#9A8D7F] outline-none focus:border-[#47634F]"
              />
            </div>
            <div>
              <label
                htmlFor="new-custom-station-notes"
                className="block text-[11px] font-black text-[#6A5648] mb-1"
              >
                備註（選填）
              </label>
              <input
                id="new-custom-station-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="門票、必點餐點或小提醒"
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E0E5D5] bg-white text-xs font-bold text-[#4A3024] placeholder:text-[#9A8D7F] outline-none focus:border-[#47634F]"
              />
            </div>
          </div>
        </>
      )}

      {/* Coordinates (optional — URL, manual, or pick on map; shared across all tabs) */}
      <div className="pt-2 border-t border-dashed border-[#E4DCC8] space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-[11px] font-black text-[#6A5648]">
            站點座標（選填，設好可直接顯示於地圖）
          </span>
          <button
            type="button"
            disabled={disabledPick}
            onClick={onStartPickOnMap}
            className={`min-h-[36px] px-3 py-1 rounded-xl border-2 text-xs font-black inline-flex items-center gap-1.5 transition-all ${
              disabledPick
                ? 'bg-[#FAF5EA] text-[#9A8D7F] border-[#E0E5D5] opacity-60 cursor-not-allowed'
                : isPicking
                  ? 'bg-[#D97757] text-white border-[#D97757] shadow-xs cursor-pointer'
                  : 'bg-[#E4EDE5] text-[#47634F] border-[#9DB8A3] hover:bg-[#D5E3D7] cursor-pointer'
            }`}
          >
            <Crosshair size={13} strokeWidth={2.5} />
            <span>
              {disabledPick
                ? '手繪路線中不可選點'
                : isPicking
                  ? '正在地圖選點中...'
                  : '在地圖上點選位置'}
            </span>
          </button>
        </div>

        <div className="flex items-stretch gap-1.5">
          <input
            type="text"
            value={pasteInput}
            onPaste={handleCoordPaste}
            onChange={(e) => {
              const val = e.target.value;
              setPasteInput(val);
              setErrorMsg(null);
              setSwappedSuggestion(null);
              if (looksLikeCombinedCoordText(val)) {
                const parsed = parseGpsInput(val);
                if (parsed.ok) {
                  onChangeLat(parsed.lat);
                  onChangeLng(parsed.lng);
                  setPasteInput('');
                }
              }
            }}
            placeholder="貼上分享網址、長網址或 22.672280, 120.279348"
            className="flex-1 min-w-0 min-h-[38px] px-2.5 py-1.5 rounded-xl border border-[#E0E5D5] bg-white text-xs font-bold text-[#4A3024] placeholder:text-[#9A8D7F] outline-none focus:border-[#47634F]"
          />
          <button
            type="button"
            disabled={!pasteInput.trim()}
            onClick={handleApplyPaste}
            className="min-h-[38px] px-3 rounded-xl bg-[#FAF5EA] border border-[#E0E5D5] hover:border-[#47634F] text-[#47634F] text-xs font-black disabled:opacity-45 cursor-pointer shrink-0"
          >
            填入
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <input
            type="text"
            inputMode="decimal"
            value={latInput}
            onPaste={handleCoordPaste}
            onChange={(e) => handleCoordFieldChange('lat', e.target.value)}
            placeholder="緯度 Lat（可直接貼上 緯度, 經度）"
            aria-label="新站點緯度"
            className="min-w-0 min-h-[38px] px-2.5 py-1.5 rounded-xl border border-[#E0E5D5] bg-white text-xs font-bold tabular-nums text-[#4A3024] placeholder:text-[#9A8D7F] outline-none focus:border-[#47634F]"
          />
          <input
            type="text"
            inputMode="decimal"
            value={lngInput}
            onPaste={handleCoordPaste}
            onChange={(e) => handleCoordFieldChange('lng', e.target.value)}
            placeholder="經度 Lng（選填）"
            aria-label="新站點經度"
            className="min-w-0 min-h-[38px] px-2.5 py-1.5 rounded-xl border border-[#E0E5D5] bg-white text-xs font-bold tabular-nums text-[#4A3024] placeholder:text-[#9A8D7F] outline-none focus:border-[#47634F]"
          />
        </div>
      </div>

      {displayedErrorMsg && (
        <div
          role="alert"
          className="rounded-xl bg-[#FBF2F2] border border-[#E5B8B8] px-3 py-2 text-[11px] font-bold text-[#8A2A2A] flex items-center justify-between gap-2 flex-wrap"
        >
          <span className="min-w-0 flex-1 leading-relaxed">{displayedErrorMsg}</span>
          {displayedShortUrl && (
            <a
              href={displayedShortUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 py-1 rounded-lg bg-[#47634F] text-white text-[11px] font-black inline-flex items-center gap-1 hover:bg-[#3A5241] shrink-0"
            >
              <ExternalLink size={12} strokeWidth={2.5} />
              <span>開啟連結</span>
            </a>
          )}
          {swappedSuggestion && (
            <button
              type="button"
              onClick={() => {
                onChangeLat(swappedSuggestion.lat);
                onChangeLng(swappedSuggestion.lng);
                setErrorMsg(null);
                setSwappedSuggestion(null);
              }}
              className="px-2.5 py-1 rounded-lg bg-[#8A2A2A] text-white text-[11px] font-black hover:opacity-90 cursor-pointer shrink-0"
            >
              對調座標
            </button>
          )}
        </div>
      )}

      <div className="flex items-center justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={onClose}
          className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-white border border-[#E0E5D5] text-xs font-black text-[#6A5648] hover:bg-[#FAF5EA] cursor-pointer"
        >
          取消
        </button>
        <button
          type="submit"
          disabled={isSubmitting}
          className={`min-h-[40px] px-4 py-1.5 rounded-xl text-white text-xs font-black inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shadow-xs ${
            isTransport ? 'bg-[#3B82A6] hover:bg-[#2F6D8D]' : 'bg-[#47634F] hover:bg-[#3A5241]'
          }`}
        >
          <Check size={14} strokeWidth={3} />
          <span>
            {isSubmitting
              ? '新增中...'
              : isTransport
                ? '儲存並新增交通'
                : '儲存並新增站點'}
          </span>
        </button>
      </div>
    </form>
  );
};

export const MapView: React.FC<MapViewProps> = ({
  tripDays,
  dates,
  scheduleItems,
  selectedDate,
  onSelectDate,
  onOpenDaySchedule,
  onUpdateItemLocation,
  onUpdateItemRoute,
  onUpdateDayMapStart,
  onCreateStation,
  isReadOnly = false,
}) => {
  const isCoarsePointer = useIsCoarsePointer();

  // Overview state (layer toggles, focus, zoom & spiderfy are transient React state only)
  const [isOverviewExpanded, setIsOverviewExpanded] = useState(true);
  const [overviewSelected, setOverviewSelected] = useState<{
    date: string;
    itemId: string;
  } | null>(null);
  const [overviewTileWarning, setOverviewTileWarning] = useState(false);
  const [hiddenDates, setHiddenDates] = useState<Set<string>>(() => new Set());
  const [focusDate, setFocusDate] = useState<string | null>(null);
  const [overviewZoom, setOverviewZoom] = useState<number>(12);
  const [spiderfiedClusterKey, setSpiderfiedClusterKey] = useState<string | null>(null);

  // Daily map & selection state
  const [selectedStationId, setSelectedStationId] = useState<string | null>(null);
  const [editingCoordsItemId, setEditingCoordsItemId] = useState<string | null>(null);
  const [editingCoordsField, setEditingCoordsField] = useState<'gps' | 'gpsEnd'>('gps');
  const [expandedUnlocatedId, setExpandedUnlocatedId] = useState<string | null>(null);
  const [pickingItemId, setPickingItemId] = useState<string | null>(null);
  const [pickingItemField, setPickingItemField] = useState<'gps' | 'gpsEnd'>('gps');
  const [isPickingForNewStation, setIsPickingForNewStation] = useState(false);
  const [isPickingForStart, setIsPickingForStart] = useState(false);
  const [isDayStartModalOpen, setIsDayStartModalOpen] = useState(false);
  const [dayStartDraft, setDayStartDraft] = useState<DayStartModalDraft>(() =>
    createInitialDayStartDraft(selectedDate, undefined, [])
  );
  const [isAddStationOpen, setIsAddStationOpen] = useState(false);
  const [createInitialType, setCreateInitialType] = useState<MapCreateItemType>('spot');
  const [newStationLat, setNewStationLat] = useState('');
  const [newStationLng, setNewStationLng] = useState('');
  const [pickedCoords, setPickedCoords] = useState<{ lat: string; lng: string } | null>(null);
  const [snapToPinEnabled, setSnapToPinEnabled] = useState(true);
  const [snappedInfo, setSnappedInfo] = useState<{
    label: string;
    rawCoords: { lat: string; lng: string };
    snappedCoords: { lat: string; lng: string };
  } | null>(null);
  const [isConfirmingPick, setIsConfirmingPick] = useState(false);
  const [pickSaveError, setPickSaveError] = useState<string | null>(null);
  const [dailyTileWarning, setDailyTileWarning] = useState(false);
  const [showBackupPins, setShowBackupPins] = useState(true);
  const [expandedBackupCoordsId, setExpandedBackupCoordsId] = useState<string | null>(null);
  const newStationCardRef = useRef<HTMLDivElement | null>(null);
  const dailyBackupMarkerByIdRef = useRef<Map<string, L.Marker>>(new Map());
  const pendingSelectCreatedRef = useRef<{ date: string; title: string; time: string } | null>(null);

  // Fullscreen & viewport orientation state
  const [fullscreenState, dispatchFullscreen] = useReducer(
    mapFullscreenReducer,
    INITIAL_MAP_FULLSCREEN_STATE
  );
  const fullscreenStateRef = useRef(fullscreenState);
  fullscreenStateRef.current = fullscreenState;
  const isOverviewFullscreen = fullscreenState.active === 'overview';
  const isDailyFullscreen = fullscreenState.active === 'daily';
  const viewportOrientation = useViewportOrientation();
  const [landscapeHintDismissed, setLandscapeHintDismissed] = useState<boolean>(() =>
    readLandscapeHintDismissed()
  );

  // Refs for DOM & Leaflet instances
  const overviewMapSlotRef = useRef<HTMLDivElement | null>(null);
  const overviewMapContainerRef = useRef<HTMLDivElement | null>(null);
  const overviewFullscreenBtnRef = useRef<HTMLButtonElement | null>(null);
  const overviewMapRef = useRef<L.Map | null>(null);
  const overviewLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const overviewTileErrorCountRef = useRef(0);
  const overviewUserMovedRef = useRef(false);
  const overviewProgrammaticMoveRef = useRef(false);
  const overviewProgrammaticTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevOverviewSigRef = useRef<string | null>(null);

  const dailyWorkspaceRef = useRef<HTMLDivElement | null>(null);
  const dailyStationListRef = useRef<HTMLElement | null>(null);
  const dailyMapSlotRef = useRef<HTMLDivElement | null>(null);
  const dailyMapContainerRef = useRef<HTMLDivElement | null>(null);
  const dailyFullscreenBtnRef = useRef<HTMLButtonElement | null>(null);
  const dailyMapRef = useRef<L.Map | null>(null);
  const dailyLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const dailyPreviewLayerRef = useRef<L.LayerGroup | null>(null);
  const dailyDrawLayerRef = useRef<L.LayerGroup | null>(null);
  const dailyTileErrorCountRef = useRef(0);
  const dailyUserMovedRef = useRef(false);
  const dailyProgrammaticMoveRef = useRef(false);
  const dailyProgrammaticTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevDailyDateRef = useRef<string | null>(null);
  const prevDailySigRef = useRef<string | null>(null);
  const prevPickModeActiveRef = useRef(false);
  const dailyPinElByKeyRef = useRef<Map<string, HTMLElement>>(new Map());
  const hoveredSnapKeyRef = useRef<string | null>(null);
  const dayChipRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // Manual route drawing mode state & imperative refs (avoids re-rendering MapView during drag)
  const [drawingSegment, setDrawingSegment] = useState<DrawingSegmentTarget | null>(null);
  const [draftPointCount, setDraftPointCount] = useState(0);
  const [undoCount, setUndoCount] = useState(0);
  const [selectedNodeIndex, setSelectedNodeIndex] = useState<number | null>(null);
  const [drawLimitWarning, setDrawLimitWarning] = useState(false);
  const [drawSaveError, setDrawSaveError] = useState<string | null>(null);
  const [isSavingRoute, setIsSavingRoute] = useState(false);
  const [pendingRestoreStraight, setPendingRestoreStraight] = useState<{
    kind: DayChainNodeKind;
    itemId: string;
    sourceItemId?: string | null;
    routeField?: 'routeToNext' | 'routeToNextFromEnd' | null;
    label: string;
    isTransport?: boolean;
  } | null>(null);
  const [isRestoringStraight, setIsRestoringStraight] = useState(false);
  const [restoreStraightError, setRestoreStraightError] = useState<string | null>(null);

  const drawingSegmentRef = useRef<DrawingSegmentTarget | null>(null);
  drawingSegmentRef.current = drawingSegment;
  const isDrawingActiveRef = useRef(false);
  isDrawingActiveRef.current = Boolean(drawingSegment) && !isReadOnly;
  const isSavingRouteRef = useRef(false);
  isSavingRouteRef.current = isSavingRoute;
  const draftPointsRef = useRef<RouteLatLng[]>([]);
  const undoStackRef = useRef<RouteLatLng[][]>([]);
  const selectedNodeIndexRef = useRef<number | null>(null);
  const drawPolylineRefs = useRef<{ outline: L.Polyline | null; inner: L.Polyline | null }>({
    outline: null,
    inner: null,
  });
  const midpointMarkersRef = useRef<L.Marker[]>([]);
  const isDraggingNodeRef = useRef(false);
  const rebuildDrawLayerRef = useRef<() => void>(() => {});
  const lastStationTapRef = useRef<{ id: string; ts: number } | null>(null);
  const lastStationJumpAtRef = useRef(0);
  const listScrollAnchorRef = useRef<{ id: string; prevTop: number } | null>(null);

  // Build per-day station summaries strictly from already-loaded scheduleItems
  const perDaySummaries = useMemo(() => {
    return dates.map((d, idx) => {
      const dayItems = scheduleItems.filter((item) => item.date === d.date);
      const summary = extractDayStations(dayItems);
      return {
        dateEntry: d,
        dayIndex: idx,
        dayColor: DAY_COLORS[idx % DAY_COLORS.length],
        summary,
      };
    });
  }, [dates, scheduleItems]);

  const overviewStations = useMemo<OverviewStation[]>(() => {
    const all: OverviewStation[] = [];
    for (const dayBlock of perDaySummaries) {
      for (const st of dayBlock.summary.locatedStations) {
        all.push({
          ...st,
          dayIndex: dayBlock.dayIndex,
          dayNum: dayBlock.dateEntry.dayNum,
          monthDay: dayBlock.dateEntry.monthDay,
          dayColor: dayBlock.dayColor,
        });
      }
    }
    return all;
  }, [perDaySummaries]);

  const activeDayBlock = useMemo(() => {
    return (
      perDaySummaries.find((d) => d.dateEntry.date === selectedDate) ||
      perDaySummaries[0] ||
      null
    );
  }, [perDaySummaries, selectedDate]);

  const activeDateStr = activeDayBlock?.dateEntry.date || selectedDate;
  const activeDayColor = activeDayBlock?.dayColor || DAY_COLORS[0];
  const dayStations = activeDayBlock?.summary.stations || [];
  const locatedStations = activeDayBlock?.summary.locatedStations || [];
  const unlocatedStations = activeDayBlock?.summary.unlocatedStations || [];
  const allDaySorted = activeDayBlock?.summary.allDaySorted || [];
  const locatedBackupItems = activeDayBlock?.summary.backupItems || [];
  const allDayBackupItems = useMemo(
    () => allDaySorted.filter((item) => isBackupItem(item)),
    [allDaySorted]
  );
  const dayTransitItems = useMemo(
    () => getCountedItems<ScheduleItem>(allDaySorted).filter((item) => item.type === 'transport' || item.type === 'flight'),
    [allDaySorted]
  );
  const locatedTransitItems = useMemo(
    () =>
      dayTransitItems
        .map((item) => ({
          item,
          coords: getValidItemCoords(item),
          transitInfo: resolveSegmentTransit([item]),
        }))
        .filter(
          (
            entry
          ): entry is {
            item: ScheduleItem;
            coords: ValidCoords;
            transitInfo: ReturnType<typeof resolveSegmentTransit>;
          } => entry.coords !== null
        ),
    [dayTransitItems]
  );

  const stationDayNumberById = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of dayStations) {
      map.set(String(s.item.id), s.dayNumber);
    }
    return map;
  }, [dayStations]);

  const activeDayObj = useMemo<TripDay | null>(() => {
    return (
      activeDayBlock?.dateEntry ||
      tripDays.find((d) => d.date === activeDateStr) ||
      null
    );
  }, [activeDayBlock, tripDays, activeDateStr]);

  const activeDayStart = useMemo(
    () => resolveDayStart(activeDayObj, activeDateStr, scheduleItems),
    [activeDayObj, activeDateStr, scheduleItems]
  );

  // Precompute unified day chains for Overview (same buildChainForDate helper as Daily Map)
  const overviewDayChains = useMemo(() => {
    return perDaySummaries.map((dayBlock) => ({
      dateEntry: dayBlock.dateEntry,
      dayIndex: dayBlock.dayIndex,
      dayColor: dayBlock.dayColor,
      chain: buildChainForDate({
        date: dayBlock.dateEntry.date,
        dayObj: dayBlock.dateEntry,
        scheduleItems,
        daySummary: dayBlock.summary,
      }),
    }));
  }, [perDaySummaries, scheduleItems]);

  const overviewFilterDays = useMemo<OverviewFilterDay[]>(() => {
    return overviewDayChains.map((d) => ({
      date: d.dateEntry.date,
      dayNum: d.dateEntry.dayNum,
      monthDay: d.dateEntry.monthDay,
      color: d.dayColor,
      hasNodes: d.chain.nodes.length > 0,
    }));
  }, [overviewDayChains]);

  const overviewHasAnyNodes = useMemo(
    () => overviewDayChains.some((d) => d.chain.nodes.length > 0),
    [overviewDayChains]
  );

  const overviewVisibleDayChains = useMemo(
    () => overviewDayChains.filter((d) => !hiddenDates.has(d.dateEntry.date)),
    [overviewDayChains, hiddenDates]
  );

  const overviewVisibleStations = useMemo(
    () => overviewStations.filter((s) => !hiddenDates.has(s.item.date)),
    [overviewStations, hiddenDates]
  );

  const overviewAllNodesHidden =
    overviewHasAnyNodes &&
    !overviewVisibleDayChains.some((d) => d.chain.nodes.length > 0);

  const overviewVisibleDayCount = useMemo(
    () => overviewVisibleDayChains.filter((d) => d.chain.nodes.length > 0).length,
    [overviewVisibleDayChains]
  );

  const overviewVisibleStationCount = overviewVisibleStations.length;

  const dayChain = useMemo(() => {
    if (!activeDayBlock) {
      return buildDayChain({
        date: activeDateStr,
        start: activeDayStart,
        allDaySorted: getCountedItems(allDaySorted),
        stationDayNumberById,
      });
    }
    return buildChainForDate({
      date: activeDateStr,
      dayObj: activeDayObj,
      scheduleItems,
      daySummary: activeDayBlock.summary,
    });
  }, [
    activeDayBlock,
    activeDateStr,
    activeDayObj,
    activeDayStart,
    allDaySorted,
    stationDayNumberById,
    scheduleItems,
  ]);

  const hasAnyCustomRoute = dayChain.hasAnyCustomRoute;
  const totalDistanceKm = dayChain.totalDistanceKm;

  // Dominant travel mode for full-day route navigation
  const fullDayTravelMode = useMemo<'walking' | 'driving' | 'transit'>(() => {
    if (dayChain.segments.some((s) => s.estimate.googleMode === 'driving')) return 'driving';
    if (dayChain.segments.every((s) => s.estimate.googleMode === 'walking')) return 'walking';
    return 'walking';
  }, [dayChain.segments]);

  const fullDayNavSegments = useMemo(() => {
    return buildRouteNavigationSegments(
      locatedStations.map((s) => ({
        lat: s.coords.lat,
        lng: s.coords.lng,
        dayNumber: s.dayNumber,
        title: s.item.title,
      })),
      isCoarsePointer,
      fullDayTravelMode
    );
  }, [locatedStations, isCoarsePointer, fullDayTravelMode]);

  const clearDrawingRefsAndLayers = useCallback(() => {
    draftPointsRef.current = [];
    undoStackRef.current = [];
    selectedNodeIndexRef.current = null;
    drawPolylineRefs.current = { outline: null, inner: null };
    midpointMarkersRef.current = [];
    isDraggingNodeRef.current = false;
    dailyDrawLayerRef.current?.clearLayers();
  }, []);

  const cancelDrawingMode = useCallback(() => {
    clearDrawingRefsAndLayers();
    setDrawingSegment(null);
    setDraftPointCount(0);
    setUndoCount(0);
    setSelectedNodeIndex(null);
    setDrawLimitWarning(false);
    setDrawSaveError(null);
    setIsSavingRoute(false);
  }, [clearDrawingRefsAndLayers]);

  // Keep selectedStationId valid and cancel pick/draw modes when day changes
  useEffect(() => {
    setPickingItemId(null);
    setIsPickingForNewStation(false);
    setIsPickingForStart(false);
    setIsDayStartModalOpen(false);
    setIsAddStationOpen(false);
    setNewStationLat('');
    setNewStationLng('');
    setPickedCoords(null);
    setPickSaveError(null);
    setEditingCoordsItemId(null);
    setExpandedUnlocatedId(null);
    setExpandedBackupCoordsId(null);
    cancelDrawingMode();
  }, [activeDateStr, cancelDrawingMode]);

  useEffect(() => {
    const pending = pendingSelectCreatedRef.current;
    if (pending && pending.date === activeDateStr) {
      const created = [...dayStations]
        .reverse()
        .find((s) => s.item.title === pending.title && s.item.time === pending.time);
      if (created) {
        pendingSelectCreatedRef.current = null;
        setSelectedStationId(String(created.item.id));
        return;
      }
    }
    if (
      selectedStationId &&
      dayStations.some((s) => String(s.item.id) === String(selectedStationId))
    ) {
      return;
    }
    if (locatedStations.length > 0) {
      setSelectedStationId(String(locatedStations[0].item.id));
    } else if (dayStations.length > 0) {
      setSelectedStationId(String(dayStations[0].item.id));
    } else {
      setSelectedStationId(null);
    }
  }, [activeDateStr, dayStations, locatedStations, selectedStationId]);

  const selectedStation = useMemo(() => {
    if (!selectedStationId) return null;
    return dayStations.find((s) => String(s.item.id) === String(selectedStationId)) || null;
  }, [dayStations, selectedStationId]);

  const selectedLocatedIndex = useMemo(() => {
    if (!selectedStation) return -1;
    return locatedStations.findIndex(
      (s) => String(s.item.id) === String(selectedStation.item.id)
    );
  }, [locatedStations, selectedStation]);

  const pickingItem = useMemo(() => {
    if (!pickingItemId || isReadOnly) return null;
    return allDaySorted.find((item) => String(item.id) === String(pickingItemId)) || null;
  }, [pickingItemId, isReadOnly, allDaySorted]);

  const isDrawingActive = !isReadOnly && Boolean(drawingSegment);
  const isPickModeActive =
    !isReadOnly &&
    !isDrawingActive &&
    (Boolean(pickingItem) || isPickingForNewStation || isPickingForStart);

  const otherDaysScheduleItems = useMemo(
    () => scheduleItems.filter((item) => item.date !== activeDateStr),
    [scheduleItems, activeDateStr]
  );

  // Build snap candidates from currently visible dayChain pins, excluding the field being edited
  const snapCandidates = useMemo<SnapCandidate[]>(() => {
    const excludeKey = isPickingForStart
      ? `__map_start__:${activeDateStr}`
      : pickingItem
        ? `${String(pickingItem.id)}:${pickingItemField}`
        : null;
    const list: SnapCandidate[] = [];
    for (const node of dayChain.nodes) {
      let key: string;
      let label: string;
      if (node.kind === 'start') {
        key = node.id;
        label = `出發點 ${node.title}`;
      } else if (node.kind === 'station') {
        key = `${node.id}:gps`;
        label = `第 ${node.dayNumber} 站 ${node.title}`;
      } else {
        const fieldKey = node.endpoint === 'end' ? 'gpsEnd' : 'gps';
        key = `${node.itemId}:${fieldKey}`;
        const tag = node.hasPairedEndpoint
          ? node.endpoint === 'end'
            ? '終點 B'
            : '起點 A'
          : node.endpoint === 'end'
            ? '終點 B'
            : '起點 A';
        label = `${node.title}（${tag}）`;
      }
      if (excludeKey && key === excludeKey) continue;
      list.push({
        key,
        label,
        lat: node.coords.lat,
        lng: node.coords.lng,
      });
    }
    return list;
  }, [dayChain.nodes, isPickingForStart, activeDateStr, pickingItem, pickingItemField]);

  const snapCandidateKeySet = useMemo(
    () => new Set(snapCandidates.map((c) => c.key)),
    [snapCandidates]
  );

  const isPickModeActiveRef = useRef(isPickModeActive);
  isPickModeActiveRef.current = isPickModeActive;
  const snapToPinEnabledRef = useRef(snapToPinEnabled);
  snapToPinEnabledRef.current = snapToPinEnabled;
  const snapCandidatesRef = useRef(snapCandidates);
  snapCandidatesRef.current = snapCandidates;

  const overviewStationDetail = useMemo(() => {
    if (!overviewSelected) return null;
    return (
      overviewStations.find(
        (s) =>
          s.item.date === overviewSelected.date &&
          String(s.item.id) === String(overviewSelected.itemId)
      ) || null
    );
  }, [overviewSelected, overviewStations]);

  // Fallback center for empty days (reuse trip centroid if available)
  const fallbackMapCenter = useMemo<[number, number]>(() => {
    if (overviewStations.length > 0) {
      return [overviewStations[0].coords.lat, overviewStations[0].coords.lng];
    }
    return DEFAULT_CENTER;
  }, [overviewStations]);

  // Scroll selected station card in list into view when clicked from map
  const scrollToStationCard = useCallback((itemId: string) => {
    const el = document.getElementById(`map-station-card-${itemId}`);
    if (!el) return;
    el.scrollIntoView({
      behavior: getPrefersReducedMotion() ? 'auto' : 'smooth',
      block: 'nearest',
    });
  }, []);

  const runOverviewProgrammaticMove = useCallback((map: L.Map, fn: () => void) => {
    overviewProgrammaticMoveRef.current = true;
    if (overviewProgrammaticTimerRef.current) {
      clearTimeout(overviewProgrammaticTimerRef.current);
    }
    const clearFlag = () => {
      overviewProgrammaticMoveRef.current = false;
      if (overviewProgrammaticTimerRef.current) {
        clearTimeout(overviewProgrammaticTimerRef.current);
        overviewProgrammaticTimerRef.current = null;
      }
    };
    map.once('moveend', clearFlag);
    overviewProgrammaticTimerRef.current = setTimeout(clearFlag, 450);
    fn();
  }, []);

  const runDailyProgrammaticMove = useCallback((map: L.Map, fn: () => void) => {
    dailyProgrammaticMoveRef.current = true;
    if (dailyProgrammaticTimerRef.current) {
      clearTimeout(dailyProgrammaticTimerRef.current);
    }
    const clearFlag = () => {
      dailyProgrammaticMoveRef.current = false;
      if (dailyProgrammaticTimerRef.current) {
        clearTimeout(dailyProgrammaticTimerRef.current);
        dailyProgrammaticTimerRef.current = null;
      }
    };
    map.once('moveend', clearFlag);
    dailyProgrammaticTimerRef.current = setTimeout(clearFlag, 450);
    fn();
  }, []);

  const fitOverviewBounds = useCallback(
    (map: L.Map) => {
      const animate = !getPrefersReducedMotion();
      runOverviewProgrammaticMove(map, () => {
        // Fit ONLY visible station nodes (spot/food/stay); exclude start & transport nodes
        if (overviewVisibleStations.length === 0) {
          if (overviewStations.length === 0) {
            map.setView(DEFAULT_CENTER, 3, { animate });
          }
          return;
        }
        if (overviewVisibleStations.length === 1) {
          map.setView(
            [overviewVisibleStations[0].coords.lat, overviewVisibleStations[0].coords.lng],
            14,
            { animate }
          );
          return;
        }
        const bounds = L.latLngBounds(
          overviewVisibleStations.map((s) => [s.coords.lat, s.coords.lng] as [number, number])
        );
        map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15, animate });
      });
    },
    [overviewVisibleStations, overviewStations.length, runOverviewProgrammaticMove]
  );

  const fitDailyBounds = useCallback(
    (map: L.Map) => {
      const animate = !getPrefersReducedMotion();
      const targetCoords: ValidCoords[] = dayChain.nodes.map((n) => n.coords);

      runDailyProgrammaticMove(map, () => {
        if (targetCoords.length === 0) {
          map.setView(
            fallbackMapCenter,
            overviewStations.length > 0 ? 11 : 4,
            { animate }
          );
          return;
        }
        if (targetCoords.length === 1) {
          map.setView([targetCoords[0].lat, targetCoords[0].lng], 15, { animate });
          return;
        }
        const bounds = L.latLngBounds(
          targetCoords.map((c) => [c.lat, c.lng] as [number, number])
        );
        map.fitBounds(bounds, { padding: [40, 40], maxZoom: 16, animate });
      });
    },
    [
      dayChain.nodes,
      fallbackMapCenter,
      overviewStations.length,
      runDailyProgrammaticMove,
    ]
  );

  const fitOverviewBoundsRef = useRef(fitOverviewBounds);
  fitOverviewBoundsRef.current = fitOverviewBounds;
  const fitDailyBoundsRef = useRef(fitDailyBounds);
  fitDailyBoundsRef.current = fitDailyBounds;

  const overviewCoordSignature = useMemo(
    () =>
      overviewVisibleStations
        .map((s) => `${s.item.date}:${s.item.id}:${s.coords.latStr},${s.coords.lngStr}`)
        .join('|'),
    [overviewVisibleStations]
  );
  const overviewCoordSignatureRef = useRef(overviewCoordSignature);
  overviewCoordSignatureRef.current = overviewCoordSignature;

  const dailyCoordSignature = useMemo(
    () =>
      `${activeDateStr}|${
        activeDayStart ? `S:${activeDayStart.coords.latStr},${activeDayStart.coords.lngStr}` : ''
      }|${locatedStations
        .map((s) => `${s.item.id}:${s.coords.latStr},${s.coords.lngStr}`)
        .join('|')}|${dayTransitItems
        .map((t) => {
          const s = getValidItemCoords(t);
          const e = getValidItemEndCoords(t);
          if (!s && !e) return '';
          return `${t.id}:${s ? `${s.latStr},${s.lngStr}` : ''}>${e ? `${e.latStr},${e.lngStr}` : ''}`;
        })
        .filter(Boolean)
        .join('|')}`,
    [activeDateStr, activeDayStart, locatedStations, dayTransitItems]
  );
  const dailyCoordSignatureRef = useRef(dailyCoordSignature);
  dailyCoordSignatureRef.current = dailyCoordSignature;
  const activeDateStrRef = useRef(activeDateStr);
  activeDateStrRef.current = activeDateStr;

  // Clear overviewSelected / focusDate if their date becomes hidden
  useEffect(() => {
    if (overviewSelected && hiddenDates.has(overviewSelected.date)) {
      setOverviewSelected(null);
    }
    if (focusDate && hiddenDates.has(focusDate)) {
      setFocusDate(null);
    }
  }, [hiddenDates, overviewSelected, focusDate]);

  // Overview layer control handlers
  const handleToggleOverviewDate = useCallback((date: string) => {
    setSpiderfiedClusterKey(null);
    setHiddenDates((prev) => toggleSingleDate(prev, date));
  }, []);

  const handleToggleOverviewColorGroup = useCallback((groupDates: string[]) => {
    setSpiderfiedClusterKey(null);
    setHiddenDates((prev) => toggleDatesColorGroup(prev, groupDates));
  }, []);

  const handleShowAllOverview = useCallback(() => {
    setSpiderfiedClusterKey(null);
    const reset = showAllDates();
    setHiddenDates(reset.hiddenDates);
    setFocusDate(reset.focusDate);
  }, []);

  const handleHideAllOverview = useCallback(() => {
    setSpiderfiedClusterKey(null);
    setOverviewSelected(null);
    setFocusDate(null);
    setHiddenDates(hideAllDates(overviewDayChains.map((d) => d.dateEntry.date)));
  }, [overviewDayChains]);

  const handleShowOnlyOverview = useCallback(
    (date: string) => {
      if (!date) return;
      setSpiderfiedClusterKey(null);
      setFocusDate(null);
      setHiddenDates(showOnlyDate(overviewDayChains.map((d) => d.dateEntry.date), date));
    },
    [overviewDayChains]
  );

  const handleToggleFocusOverview = useCallback((date: string) => {
    if (!date) return;
    setSpiderfiedClusterKey(null);
    setHiddenDates((prev) => {
      if (!prev.has(date)) return prev;
      const next = new Set(prev);
      next.delete(date);
      return next;
    });
    setFocusDate((prev) => (prev === date ? null : date));
  }, []);

  // Initialize Overview Leaflet map
  useEffect(() => {
    if (!isOverviewExpanded) return;
    const container = overviewMapContainerRef.current;
    if (!container) return;

    let map: L.Map | null = null;
    try {
      map = L.map(container, {
        attributionControl: false,
        zoomControl: true,
        scrollWheelZoom: true,
      });

      map.on('dragstart', () => {
        overviewUserMovedRef.current = true;
        setSpiderfiedClusterKey(null);
      });
      map.on('zoomstart', () => {
        setSpiderfiedClusterKey(null);
        if (!overviewProgrammaticMoveRef.current) {
          overviewUserMovedRef.current = true;
        }
      });
      // Recompute clusters only on zoomend (never on move/pan)
      map.on('zoomend', () => {
        if (map) {
          setOverviewZoom(map.getZoom());
        }
      });
      map.on('click', () => {
        setSpiderfiedClusterKey(null);
      });

      const tileLayer = L.tileLayer(OSM_TILE_URL, {
        maxZoom: 19,
        attribution: '© OpenStreetMap contributors',
      });

      tileLayer.on('tileload', () => {
        overviewTileErrorCountRef.current = 0;
        setOverviewTileWarning(false);
      });
      tileLayer.on('tileerror', () => {
        overviewTileErrorCountRef.current += 1;
        if (overviewTileErrorCountRef.current > 8) {
          setOverviewTileWarning(true);
        }
      });

      tileLayer.addTo(map);
      const layerGroup = L.layerGroup().addTo(map);

      overviewMapRef.current = map;
      overviewLayerGroupRef.current = layerGroup;
      overviewUserMovedRef.current = false;
      prevOverviewSigRef.current = overviewCoordSignatureRef.current;
      fitOverviewBoundsRef.current(map);
      setOverviewZoom(map.getZoom());

      let ro: ResizeObserver | null = null;
      if (typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver(() => {
          map?.invalidateSize({ animate: false, pan: false });
        });
        ro.observe(container);
      }

      return () => {
        if (overviewProgrammaticTimerRef.current) {
          clearTimeout(overviewProgrammaticTimerRef.current);
          overviewProgrammaticTimerRef.current = null;
        }
        ro?.disconnect();
        overviewLayerGroupRef.current = null;
        overviewMapRef.current = null;
        map?.remove();
      };
    } catch (err) {
      console.error('Failed to initialize overview map:', err);
      map?.remove();
    }
  }, [isOverviewExpanded]);

  // Sync Overview polylines, dimmed focus dots, clusters, spiderfy & markers
  useEffect(() => {
    const map = overviewMapRef.current;
    const group = overviewLayerGroupRef.current;
    if (!map || !group || !isOverviewExpanded) return;

    group.clearLayers();

    const currentZoom = map.getZoom();
    const isMaxZoom = currentZoom >= map.getMaxZoom();

    const renderFullPin = (
      pin: OverviewClusterPin,
      lat: number,
      lng: number,
      options: { isSelected?: boolean; zIndexOffset?: number } = {}
    ) => {
      const { node, dayNum, dayColor, date } = pin;
      const isSelected = Boolean(options.isSelected);

      if (node.kind === 'station') {
        const pinEl = createPinElement({
          numberText: String(node.dayNumber),
          bgColor: dayColor,
          isSelected,
          ariaLabel: `Day ${dayNum} 第 ${node.dayNumber} 站：${node.title}`,
          onSelect: () => {
            setOverviewSelected({
              date,
              itemId: String(node.id),
            });
          },
        });
        const icon = L.divIcon({
          html: pinEl,
          className: 'bg-transparent border-0',
          iconSize: [36, 36],
          iconAnchor: [18, 18],
        });
        L.marker([lat, lng], {
          icon,
          zIndexOffset: options.zIndexOffset ?? (isSelected ? 400 : 100),
        }).addTo(group);
        return;
      }

      if (node.kind === 'start') {
        const tooltipText = `Day ${dayNum} · ${node.title}`;
        let markerRef: L.Marker | null = null;
        const pinEl = createStartPinElement({
          source: node.start.source,
          borderColor: dayColor,
          ariaLabel: `Day ${dayNum} 出發點：${node.title}`,
          compact: true,
          onSelect: () => {
            markerRef?.openPopup();
          },
        });
        const icon = L.divIcon({
          html: pinEl,
          className: 'bg-transparent border-0',
          iconSize: [36, 36],
          iconAnchor: [18, 18],
        });
        markerRef = L.marker([lat, lng], {
          icon,
          zIndexOffset: options.zIndexOffset ?? 100,
        })
          .bindPopup(createOverviewPopupNode(tooltipText), {
            closeButton: false,
            autoPan: false,
            offset: [0, -12],
          })
          .addTo(group);
        return;
      }

      // Transport pin (A and/or B endpoint)
      const emoji = node.item.type === 'flight' ? '✈️' : node.transitInfo.emoji;
      const endpointSuffix = node.hasPairedEndpoint
        ? node.endpoint === 'start'
          ? '（A）'
          : '（B）'
        : node.endpoint === 'end'
          ? '（終點 B）'
          : '';
      const tooltipText = `Day ${dayNum} · ${node.title}${endpointSuffix}`;
      let markerRef: L.Marker | null = null;
      const pinEl = createTransitPinElement({
        emoji,
        ariaLabel: `Day ${dayNum} 交通：${node.title}${endpointSuffix}`,
        compact: true,
        onSelect: () => {
          markerRef?.openPopup();
        },
      });
      const icon = L.divIcon({
        html: pinEl,
        className: 'bg-transparent border-0',
        iconSize: [36, 36],
        iconAnchor: [18, 18],
      });
      markerRef = L.marker([lat, lng], {
        icon,
        zIndexOffset: options.zIndexOffset ?? 100,
      })
        .bindPopup(createOverviewPopupNode(tooltipText), {
          closeButton: false,
          autoPan: false,
          offset: [0, -12],
        })
        .addTo(group);
    };

    const dimmedPins: OverviewClusterPin[] = [];
    const selectedPins: OverviewClusterPin[] = [];
    const clusterablePins: OverviewClusterPin[] = [];

    // 1. Draw polylines from the shared DayChain (strictly by fromId/toId via seg.from/seg.to)
    for (const dayBlock of overviewVisibleDayChains) {
      const date = dayBlock.dateEntry.date;
      const isDimmed = focusDate !== null && date !== focusDate;

      for (const seg of dayBlock.chain.segments) {
        if (!shouldRenderSegmentLine(seg)) continue;
        const latlngs: [number, number][] = seg.customRoute
          ? [
              [seg.from.coords.lat, seg.from.coords.lng],
              ...seg.customRoute.map((p) => [p.lat, p.lng] as [number, number]),
              [seg.to.coords.lat, seg.to.coords.lng],
            ]
          : [
              [seg.from.coords.lat, seg.from.coords.lng],
              [seg.to.coords.lat, seg.to.coords.lng],
            ];
        L.polyline(latlngs, {
          color: dayBlock.dayColor,
          weight: isDimmed ? 2 : 3.5,
          opacity: isDimmed ? 0.25 : 0.85,
          dashArray: seg.estimate.lineStyle === 'dashed' ? '7 6' : undefined,
          interactive: false,
        }).addTo(group);
      }

      // 2. Partition nodes in deterministic order (by day, then chain node order)
      for (const node of dayBlock.chain.nodes) {
        const entry: OverviewClusterPin = {
          key: `${date}:${node.kind}:${node.id}`,
          lat: node.coords.lat,
          lng: node.coords.lng,
          date,
          kind: node.kind,
          dayNum: dayBlock.dateEntry.dayNum,
          monthDay: dayBlock.dateEntry.monthDay,
          dayColor: dayBlock.dayColor,
          node,
        };

        if (isDimmed) {
          dimmedPins.push(entry);
        } else if (
          node.kind === 'station' &&
          overviewSelected?.date === date &&
          String(overviewSelected.itemId) === String(node.id)
        ) {
          selectedPins.push(entry);
        } else {
          clusterablePins.push(entry);
        }
      }
    }

    // 3. Draw dimmed focus dots (never clustered, low z-index, clickable to switch focus)
    for (const dp of dimmedPins) {
      const dotEl = createDimmedDotElement({
        bgColor: dp.dayColor,
        ariaLabel: `聚焦 Day ${dp.dayNum}（${dp.monthDay}）：${dp.node.title}`,
        onSelect: () => {
          setSpiderfiedClusterKey(null);
          setFocusDate(dp.date);
        },
      });
      const icon = L.divIcon({
        html: dotEl,
        className: 'bg-transparent border-0',
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      });
      L.marker([dp.lat, dp.lng], {
        icon,
        zIndexOffset: 20,
      }).addTo(group);
    }

    // 4. Cluster full pins using world-pixel coordinates at current zoom
    const clusters = clusterPins(
      clusterablePins,
      (lat, lng) => {
        const pt = map.project([lat, lng], currentZoom);
        return { x: pt.x, y: pt.y };
      },
      DEFAULT_CLUSTER_RADIUS_PX,
      { isMaxZoom }
    );

    const dayColorByDate = new Map<string, string>();
    for (const d of overviewVisibleDayChains) {
      dayColorByDate.set(d.dateEntry.date, d.dayColor);
    }

    // 5. Render singleton pins, cluster bubbles, and spiderfied group
    for (const cluster of clusters) {
      if (cluster.members.length === 1) {
        const m = cluster.members[0];
        renderFullPin(m, m.lat, m.lng);
        continue;
      }

      if (spiderfiedClusterKey === cluster.key) {
        const offsets = computeSpiderfyOffsets(cluster.members.length, 40);
        const centerPt = map.project([cluster.lat, cluster.lng], currentZoom);

        cluster.members.forEach((member, idx) => {
          const offset = offsets[idx];
          const fanned = map.unproject(
            L.point(centerPt.x + offset.dx, centerPt.y + offset.dy),
            currentZoom
          );
          L.polyline(
            [
              [cluster.lat, cluster.lng],
              [fanned.lat, fanned.lng],
            ],
            {
              color: '#6A5648',
              weight: 1.5,
              opacity: 0.55,
              interactive: false,
            }
          ).addTo(group);
          renderFullPin(member, fanned.lat, fanned.lng, { zIndexOffset: 350 });
        });

        // Subtle center anchor button to collapse spiderfy
        const anchorBtn = createDimmedDotElement({
          bgColor: cluster.isSameDay
            ? dayColorByDate.get(cluster.dayDates[0]) || '#4A3024'
            : '#4A3024',
          ariaLabel: '收合展開的圖釘',
          onSelect: () => setSpiderfiedClusterKey(null),
        });
        L.marker([cluster.lat, cluster.lng], {
          icon: L.divIcon({
            html: anchorBtn,
            className: 'bg-transparent border-0',
            iconSize: [24, 24],
            iconAnchor: [12, 12],
          }),
          zIndexOffset: 320,
        }).addTo(group);
        continue;
      }

      const bubbleBg = cluster.isSameDay
        ? dayColorByDate.get(cluster.dayDates[0]) || '#4A3024'
        : '#4A3024';
      const bubbleEl = createClusterBubbleElement({
        count: cluster.members.length,
        bgColor: bubbleBg,
        ariaLabel: `群組內有 ${cluster.members.length} 個圖釘，點擊展開`,
        onSelect: () => {
          map.closePopup();
          if (cluster.isIdentical || isMaxZoom) {
            setSpiderfiedClusterKey((prev) =>
              prev === cluster.key ? null : cluster.key
            );
            return;
          }
          const bounds = L.latLngBounds(
            cluster.members.map((m) => [m.lat, m.lng] as [number, number])
          );
          runOverviewProgrammaticMove(map, () => {
            map.fitBounds(bounds, {
              padding: [60, 60],
              maxZoom: 18,
              animate: !getPrefersReducedMotion(),
            });
          });
        },
      });
      L.marker([cluster.lat, cluster.lng], {
        icon: L.divIcon({
          html: bubbleEl,
          className: 'bg-transparent border-0',
          iconSize: [36, 36],
          iconAnchor: [18, 18],
        }),
        zIndexOffset: 200,
      }).addTo(group);
    }

    // 6. Render currently selected pin standalone (never absorbed into a cluster)
    for (const sp of selectedPins) {
      renderFullPin(sp, sp.lat, sp.lng, { isSelected: true, zIndexOffset: 400 });
    }
  }, [
    isOverviewExpanded,
    overviewVisibleDayChains,
    focusDate,
    overviewSelected,
    spiderfiedClusterKey,
    overviewZoom,
    runOverviewProgrammaticMove,
  ]);

  // Refit Overview map ONLY when visible station signature changes AND user hasn't manually moved the map
  useEffect(() => {
    const map = overviewMapRef.current;
    if (!map || !isOverviewExpanded) return;
    if (prevOverviewSigRef.current === overviewCoordSignature) return;
    prevOverviewSigRef.current = overviewCoordSignature;
    if (overviewUserMovedRef.current) return;
    fitOverviewBoundsRef.current(map);
  }, [overviewCoordSignature, isOverviewExpanded]);

  // Initialize Daily Leaflet map
  useEffect(() => {
    const container = dailyMapContainerRef.current;
    if (!container) return;

    let map: L.Map | null = null;
    try {
      map = L.map(container, {
        attributionControl: false,
        zoomControl: true,
        scrollWheelZoom: true,
      });

      map.on('dragstart', () => {
        dailyUserMovedRef.current = true;
      });
      map.on('zoomstart', () => {
        if (!dailyProgrammaticMoveRef.current) {
          dailyUserMovedRef.current = true;
        }
      });

      const tileLayer = L.tileLayer(OSM_TILE_URL, {
        maxZoom: 19,
        attribution: '© OpenStreetMap contributors',
      });

      tileLayer.on('tileload', () => {
        dailyTileErrorCountRef.current = 0;
        setDailyTileWarning(false);
      });
      tileLayer.on('tileerror', () => {
        dailyTileErrorCountRef.current += 1;
        if (dailyTileErrorCountRef.current > 8) {
          setDailyTileWarning(true);
        }
      });

      tileLayer.addTo(map);
      const layerGroup = L.layerGroup().addTo(map);
      const previewGroup = L.layerGroup().addTo(map);
      const drawGroup = L.layerGroup().addTo(map);

      dailyMapRef.current = map;
      dailyLayerGroupRef.current = layerGroup;
      dailyPreviewLayerRef.current = previewGroup;
      dailyDrawLayerRef.current = drawGroup;
      dailyUserMovedRef.current = false;
      prevDailyDateRef.current = activeDateStrRef.current;
      prevDailySigRef.current = dailyCoordSignatureRef.current;
      fitDailyBoundsRef.current(map);

      let ro: ResizeObserver | null = null;
      if (typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver(() => {
          map?.invalidateSize({ animate: false, pan: false });
        });
        ro.observe(container);
      }

      return () => {
        if (dailyProgrammaticTimerRef.current) {
          clearTimeout(dailyProgrammaticTimerRef.current);
          dailyProgrammaticTimerRef.current = null;
        }
        ro?.disconnect();
        dailyDrawLayerRef.current = null;
        dailyPreviewLayerRef.current = null;
        dailyLayerGroupRef.current = null;
        dailyMapRef.current = null;
        map?.remove();
      };
    } catch (err) {
      console.error('Failed to initialize daily map:', err);
      map?.remove();
    }
  }, []);

  // Refit Daily map ONLY when switching day or when day's coords genuinely change while user hasn't manually panned/zoomed
  useEffect(() => {
    const map = dailyMapRef.current;
    if (!map) return;

    const dayChanged = prevDailyDateRef.current !== activeDateStr;
    const sigChanged = prevDailySigRef.current !== dailyCoordSignature;
    if (!dayChanged && !sigChanged) return;

    prevDailyDateRef.current = activeDateStr;
    prevDailySigRef.current = dailyCoordSignature;

    if (dayChanged) {
      dailyUserMovedRef.current = false;
      fitDailyBoundsRef.current(map);
      return;
    }

    if (!dailyUserMovedRef.current) {
      fitDailyBoundsRef.current(map);
    }
  }, [activeDateStr, dailyCoordSignature]);

  const handleResetOverviewView = useCallback(() => {
    const map = overviewMapRef.current;
    if (!map) return;
    overviewUserMovedRef.current = false;
    fitOverviewBoundsRef.current(map);
  }, []);

  const handleResetDailyView = useCallback(() => {
    const map = dailyMapRef.current;
    if (!map) return;
    dailyUserMovedRef.current = false;
    fitDailyBoundsRef.current(map);
  }, []);

  // Keep crosshair cursor during either coordinate picking or manual route drawing
  useEffect(() => {
    const map = dailyMapRef.current;
    if (!map) return;
    const container = map.getContainer();
    container.style.cursor = isPickModeActive || isDrawingActive ? 'crosshair' : '';
    return () => {
      container.style.cursor = '';
    };
  }, [isPickModeActive, isDrawingActive]);

  // One-shot fitBounds to all located nodes when entering pick mode (never repeats while picking)
  useEffect(() => {
    const wasActive = prevPickModeActiveRef.current;
    prevPickModeActiveRef.current = isPickModeActive;
    if (!isPickModeActive || wasActive) return;

    const map = dailyMapRef.current;
    if (!map) return;
    const coords = dayChain.nodes.map((n) => n.coords);
    if (coords.length === 0) return;

    const animate = !getPrefersReducedMotion();
    runDailyProgrammaticMove(map, () => {
      if (coords.length === 1) {
        map.setView([coords[0].lat, coords[0].lng], 16, { animate });
        return;
      }
      const bounds = L.latLngBounds(
        coords.map((c) => [c.lat, c.lng] as [number, number])
      );
      map.fitBounds(bounds, { padding: [48, 48], maxZoom: 17, animate });
    });
  }, [isPickModeActive, dayChain.nodes, runDailyProgrammaticMove]);

  // Bind click & throttled desktop mousemove handlers when in pick-on-map mode
  useEffect(() => {
    const map = dailyMapRef.current;
    if (!map || !isPickModeActive) return;

    const clearHoverHighlight = () => {
      if (hoveredSnapKeyRef.current) {
        const prevEl = dailyPinElByKeyRef.current.get(hoveredSnapKeyRef.current);
        prevEl?.classList.remove('mochi-snap-ring--hover');
        hoveredSnapKeyRef.current = null;
      }
    };

    const handleMapClick = (e: L.LeafletMouseEvent) => {
      const rawCoords = {
        lat: formatCoord6(e.latlng.lat),
        lng: formatCoord6(e.latlng.lng),
      };
      if (snapToPinEnabledRef.current) {
        const hit = findSnapTarget(
          e.containerPoint,
          snapCandidatesRef.current,
          (lat, lng) => map.latLngToContainerPoint([lat, lng]),
          DEFAULT_SNAP_THRESHOLD_PX
        );
        if (hit) {
          const snappedCoords = {
            lat: formatCoord6(hit.candidate.lat),
            lng: formatCoord6(hit.candidate.lng),
          };
          setPickedCoords(snappedCoords);
          setSnappedInfo({
            label: hit.candidate.label,
            rawCoords,
            snappedCoords,
          });
          setPickSaveError(null);
          return;
        }
      }
      setPickedCoords(rawCoords);
      setSnappedInfo(null);
      setPickSaveError(null);
    };

    let rafId: number | null = null;
    let latestMouseEvent: L.LeafletMouseEvent | null = null;

    const handleMouseMove = (e: L.LeafletMouseEvent) => {
      if (!snapToPinEnabledRef.current) {
        clearHoverHighlight();
        return;
      }
      latestMouseEvent = e;
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        if (!latestMouseEvent) return;
        const hit = findSnapTarget(
          latestMouseEvent.containerPoint,
          snapCandidatesRef.current,
          (lat, lng) => map.latLngToContainerPoint([lat, lng]),
          DEFAULT_SNAP_THRESHOLD_PX
        );
        const nextKey = hit ? hit.candidate.key : null;
        if (nextKey === hoveredSnapKeyRef.current) return;
        clearHoverHighlight();
        if (nextKey) {
          const nextEl = dailyPinElByKeyRef.current.get(nextKey);
          nextEl?.classList.add('mochi-snap-ring--hover');
          hoveredSnapKeyRef.current = nextKey;
        }
      });
    };

    map.on('click', handleMapClick);
    if (!isCoarsePointer) {
      map.on('mousemove', handleMouseMove);
      map.on('mouseout', clearHoverHighlight);
    }

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      clearHoverHighlight();
      map.off('click', handleMapClick);
      if (!isCoarsePointer) {
        map.off('mousemove', handleMouseMove);
        map.off('mouseout', clearHoverHighlight);
      }
    };
  }, [isPickModeActive, isCoarsePointer]);

  const pushDrawUndoSnapshot = useCallback((snapshot: RouteLatLng[]) => {
    const copy = snapshot.map((p) => ({ ...p }));
    const next = [...undoStackRef.current, copy];
    if (next.length > 20) next.shift();
    undoStackRef.current = next;
    setUndoCount(next.length);
  }, []);

  const syncDraftPolylineOnly = useCallback(() => {
    const seg = drawingSegmentRef.current;
    if (!seg) return;
    const pts = draftPointsRef.current;
    const fullChain = [
      { lat: seg.fromCoords.lat, lng: seg.fromCoords.lng },
      ...pts,
      { lat: seg.toCoords.lat, lng: seg.toCoords.lng },
    ];
    const latlngs = fullChain.map((p) => [p.lat, p.lng] as [number, number]);
    drawPolylineRefs.current.outline?.setLatLngs(latlngs);
    drawPolylineRefs.current.inner?.setLatLngs(latlngs);

    for (let i = 0; i < fullChain.length - 1; i++) {
      const midMarker = midpointMarkersRef.current[i];
      if (midMarker) {
        midMarker.setLatLng([
          (fullChain[i].lat + fullChain[i + 1].lat) / 2,
          (fullChain[i].lng + fullChain[i + 1].lng) / 2,
        ]);
      }
    }
  }, []);

  const handleInsertPointAt = useCallback(
    (insertIdx: number, lat: number, lng: number) => {
      if (isSavingRouteRef.current || !drawingSegmentRef.current) return;
      const check = validateLatLng(lat, lng);
      if (!check.ok) return;
      if (draftPointsRef.current.length >= MAX_ROUTE_POINTS) {
        setDrawLimitWarning(true);
        return;
      }
      pushDrawUndoSnapshot(draftPointsRef.current);
      const nextPts = insertPoint(draftPointsRef.current, insertIdx, { lat, lng });
      draftPointsRef.current = nextPts;
      selectedNodeIndexRef.current = insertIdx;
      setSelectedNodeIndex(insertIdx);
      setDraftPointCount(nextPts.length);
      setDrawLimitWarning(false);
      setDrawSaveError(null);
      rebuildDrawLayerRef.current();
    },
    [pushDrawUndoSnapshot]
  );

  const rebuildDrawLayer = useCallback(() => {
    const group = dailyDrawLayerRef.current;
    const seg = drawingSegmentRef.current;
    if (!group) return;
    group.clearLayers();
    drawPolylineRefs.current = { outline: null, inner: null };
    midpointMarkersRef.current = [];
    if (!seg) return;

    const pts = draftPointsRef.current;
    const fullChain = [
      { lat: seg.fromCoords.lat, lng: seg.fromCoords.lng },
      ...pts,
      { lat: seg.toCoords.lat, lng: seg.toCoords.lng },
    ];
    const latlngs = fullChain.map((p) => [p.lat, p.lng] as [number, number]);

    // High-contrast draft polyline (white outline + day-colored core)
    const outline = L.polyline(latlngs, {
      color: '#FFFFFF',
      weight: 8,
      opacity: 0.95,
      interactive: false,
    }).addTo(group);
    const inner = L.polyline(latlngs, {
      color: seg.dayColor,
      weight: 4.5,
      opacity: 0.95,
      interactive: false,
    }).addTo(group);
    drawPolylineRefs.current = { outline, inner };

    // Midpoint semi-transparent handles for bending straight segments
    for (let i = 0; i < fullChain.length - 1; i++) {
      const midLat = roundCoord6Number((fullChain[i].lat + fullChain[i + 1].lat) / 2);
      const midLng = roundCoord6Number((fullChain[i].lng + fullChain[i + 1].lng) / 2);
      const midBtn = createDrawMidpointElement(seg.dayColor);
      midBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        handleInsertPointAt(i, midLat, midLng);
      });
      const midMarker = L.marker([midLat, midLng], {
        icon: L.divIcon({
          html: midBtn,
          className: 'bg-transparent border-0',
          iconSize: [34, 34],
          iconAnchor: [17, 17],
        }),
        zIndexOffset: 600,
      }).addTo(group);
      midpointMarkersRef.current.push(midMarker);
    }

    // Draggable node markers (44px hit target, 22px visible dot)
    pts.forEach((pt, idx) => {
      const isSelected = selectedNodeIndexRef.current === idx;
      const nodeEl = createDrawNodeElement(seg.dayColor, isSelected);
      const nodeMarker = L.marker([pt.lat, pt.lng], {
        icon: L.divIcon({
          html: nodeEl,
          className: 'bg-transparent border-0',
          iconSize: [44, 44],
          iconAnchor: [22, 22],
        }),
        draggable: true,
        zIndexOffset: isSelected ? 680 : 630,
      }).addTo(group);

      let preDragPts: RouteLatLng[] | null = null;

      nodeMarker.on('click', (ev: L.LeafletMouseEvent) => {
        L.DomEvent.stopPropagation(ev);
        if (isDraggingNodeRef.current || isSavingRouteRef.current) return;
        selectedNodeIndexRef.current = idx;
        setSelectedNodeIndex(idx);
        rebuildDrawLayerRef.current();
      });

      nodeMarker.on('dragstart', () => {
        isDraggingNodeRef.current = true;
        preDragPts = draftPointsRef.current.map((p) => ({ ...p }));
      });

      nodeMarker.on('drag', () => {
        const pos = nodeMarker.getLatLng();
        if (!Number.isFinite(pos.lat) || !Number.isFinite(pos.lng)) return;
        const nextPts = [...draftPointsRef.current];
        if (idx >= 0 && idx < nextPts.length) {
          nextPts[idx] = {
            lat: roundCoord6Number(pos.lat),
            lng: roundCoord6Number(pos.lng),
          };
          draftPointsRef.current = nextPts;
          syncDraftPolylineOnly();
        }
      });

      nodeMarker.on('dragend', () => {
        const pos = nodeMarker.getLatLng();
        const baseline = preDragPts || draftPointsRef.current;
        preDragPts = null;
        const check = validateLatLng(pos.lat, pos.lng);
        if (!check.ok) {
          draftPointsRef.current = baseline;
        } else {
          pushDrawUndoSnapshot(baseline);
          draftPointsRef.current = movePoint(baseline, idx, {
            lat: pos.lat,
            lng: pos.lng,
          });
          selectedNodeIndexRef.current = idx;
          setSelectedNodeIndex(idx);
          setDrawSaveError(null);
        }
        setTimeout(() => {
          isDraggingNodeRef.current = false;
          rebuildDrawLayerRef.current();
        }, 0);
      });
    });
  }, [handleInsertPointAt, pushDrawUndoSnapshot, syncDraftPolylineOnly]);

  rebuildDrawLayerRef.current = rebuildDrawLayer;

  // Bind empty-map click listener during manual drawing mode (Leaflet click does not fire on drag/pan)
  useEffect(() => {
    const map = dailyMapRef.current;
    if (!map || !isDrawingActive) return;

    rebuildDrawLayerRef.current();

    const handleDrawMapClick = (e: L.LeafletMouseEvent) => {
      if (isDraggingNodeRef.current || isSavingRouteRef.current) return;
      handleInsertPointAt(draftPointsRef.current.length, e.latlng.lat, e.latlng.lng);
    };

    map.on('click', handleDrawMapClick);
    return () => {
      map.off('click', handleDrawMapClick);
      dailyDrawLayerRef.current?.clearLayers();
      drawPolylineRefs.current = { outline: null, inner: null };
      midpointMarkersRef.current = [];
    };
  }, [isDrawingActive, drawingSegment?.fromId, drawingSegment?.toId, handleInsertPointAt]);

  // Cancel drawing automatically if target segment disappears or next node changes due to external update
  useEffect(() => {
    if (!drawingSegment) return;
    const currentSeg = getSegmentByFromId(dayChain, drawingSegment.fromId);
    const stillValid = Boolean(currentSeg && currentSeg.toId === drawingSegment.toId);
    if (!stillValid || isReadOnly) {
      cancelDrawingMode();
    }
  }, [drawingSegment, dayChain, isReadOnly, cancelDrawingMode]);

  // Esc cancels manual drawing mode (when not saving or inside straight-restore confirm modal)
  useEffect(() => {
    if (!isDrawingActive) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSavingRouteRef.current && !pendingRestoreStraight) {
        cancelDrawingMode();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isDrawingActive, pendingRestoreStraight, cancelDrawingMode]);

  // Sync Daily pick preview marker
  useEffect(() => {
    const previewGroup = dailyPreviewLayerRef.current;
    if (!previewGroup) return;
    previewGroup.clearLayers();
    if (!isPickModeActive || !pickedCoords) return;

    const lat = Number(pickedCoords.lat);
    const lng = Number(pickedCoords.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

    const icon = L.divIcon({
      html: createPickPreviewElement(),
      className: 'bg-transparent border-0',
      iconSize: [36, 36],
      iconAnchor: [18, 18],
    });
    L.marker([lat, lng], { icon, zIndexOffset: 700 }).addTo(previewGroup);
  }, [isPickModeActive, pickedCoords]);

  // Sync Daily markers & polylines
  useEffect(() => {
    const map = dailyMapRef.current;
    const group = dailyLayerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    // Draw strictly adjacent chain segments (keyed by fromId/toId; never draws past last node)
    for (const seg of dayChain.segments) {
      const isEditingThisSeg =
        drawingSegment &&
        drawingSegment.fromId === seg.fromId &&
        drawingSegment.toId === seg.toId;
      if (isEditingThisSeg) continue;
      // Do not auto-draw transport/dashed segments unless the user explicitly connected them
      if (!shouldRenderSegmentLine(seg)) continue;

      const latlngs: [number, number][] = seg.customRoute
        ? [
            [seg.from.coords.lat, seg.from.coords.lng],
            ...seg.customRoute.map((p) => [p.lat, p.lng] as [number, number]),
            [seg.to.coords.lat, seg.to.coords.lng],
          ]
        : [
            [seg.from.coords.lat, seg.from.coords.lng],
            [seg.to.coords.lat, seg.to.coords.lng],
          ];

      L.polyline(latlngs, {
        color: seg.estimate.lineStyle === 'dashed' ? '#3B82A6' : activeDayColor,
        weight: 4,
        opacity: 0.9,
        dashArray: seg.estimate.lineStyle === 'dashed' ? '8 7' : undefined,
      }).addTo(group);
    }

    dailyPinElByKeyRef.current.clear();
    hoveredSnapKeyRef.current = null;

    const handlePickFromPin = (key: string, label: string, coords: ValidCoords) => {
      if (!snapCandidateKeySet.has(key)) return;
      const exact = { lat: coords.latStr, lng: coords.lngStr };
      setPickedCoords(exact);
      setSnappedInfo(
        snapToPinEnabledRef.current
          ? { label, rawCoords: exact, snappedCoords: exact }
          : null
      );
      setPickSaveError(null);
    };

    // Draw markers for every node in the unified daily chain
    for (const node of dayChain.nodes) {
      if (node.kind === 'start') {
        const snapKey = node.id;
        const canSnap = isPickModeActive && snapToPinEnabled && snapCandidateKeySet.has(snapKey);
        const startLabel = `出發點 ${node.title}`;
        const startPinEl = createStartPinElement({
          source: node.start.source,
          borderColor: activeDayColor,
          ariaLabel: `出發點：${node.title}`,
          onSelect: () => {
            if (isDrawingActiveRef.current) return;
            if (isPickModeActiveRef.current) {
              handlePickFromPin(snapKey, startLabel, node.coords);
              return;
            }
            const cardEl = document.getElementById('map-start-card');
            cardEl?.scrollIntoView({
              behavior: getPrefersReducedMotion() ? 'auto' : 'smooth',
              block: 'nearest',
            });
          },
        });
        if (canSnap) {
          startPinEl.classList.add('mochi-snap-ring');
          dailyPinElByKeyRef.current.set(snapKey, startPinEl);
        }
        const startIcon = L.divIcon({
          html: startPinEl,
          className: 'bg-transparent border-0',
          iconSize: [74, 34],
          iconAnchor: [37, 17],
        });
        L.marker([node.coords.lat, node.coords.lng], {
          icon: startIcon,
          zIndexOffset: 160,
        }).addTo(group);
        continue;
      }

      if (node.kind === 'station') {
        const isSelected = node.id === String(selectedStationId);
        const snapKey = `${node.id}:gps`;
        const canSnap = isPickModeActive && snapToPinEnabled && snapCandidateKeySet.has(snapKey);
        const stationLabel = `第 ${node.dayNumber} 站 ${node.title}`;
        const pinEl = createPinElement({
          numberText: String(node.dayNumber),
          bgColor: isSelected ? '#4A3024' : activeDayColor,
          isSelected,
          ariaLabel: `第 ${node.dayNumber} 站：${node.title}`,
          onSelect: () => {
            if (isDrawingActiveRef.current) return;
            if (isPickModeActiveRef.current) {
              handlePickFromPin(snapKey, stationLabel, node.coords);
              return;
            }
            setSelectedStationId(node.id);
            scrollToStationCard(node.id);
          },
        });
        if (canSnap) {
          pinEl.classList.add('mochi-snap-ring');
          dailyPinElByKeyRef.current.set(snapKey, pinEl);
        }
        const icon = L.divIcon({
          html: pinEl,
          className: 'bg-transparent border-0',
          iconSize: [38, 38],
          iconAnchor: [19, 19],
        });
        L.marker([node.coords.lat, node.coords.lng], {
          icon,
          zIndexOffset: isSelected ? 500 : 120,
        }).addTo(group);
        continue;
      }

      // Located transport node (non-numbered pill pin with icon + short label + A/B tag when paired)
      const baseShort = node.title.trim().length > 6 ? `${node.title.trim().slice(0, 6)}…` : node.title.trim();
      const shortLabel = node.hasPairedEndpoint
        ? `${node.endpoint === 'start' ? 'A' : 'B'} ${baseShort}`
        : node.endpoint === 'end'
          ? `B ${baseShort}`
          : baseShort;
      const snapKey = `${node.itemId}:${node.endpoint === 'end' ? 'gpsEnd' : 'gps'}`;
      const canSnap = isPickModeActive && snapToPinEnabled && snapCandidateKeySet.has(snapKey);
      const transitSnapLabel = `${node.title}（${node.endpoint === 'end' ? '終點 B' : '起點 A'}）`;
      const pinEl = createTransitPinElement({
        emoji: node.item.type === 'flight' ? '✈️' : node.transitInfo.emoji,
        label: shortLabel,
        ariaLabel: `${node.transitInfo.label}${node.hasPairedEndpoint ? (node.endpoint === 'start' ? ' 起點A' : ' 終點B') : ''}：${node.title}`,
        onSelect: () => {
          if (isDrawingActiveRef.current) return;
          if (isPickModeActiveRef.current) {
            handlePickFromPin(snapKey, transitSnapLabel, node.coords);
            return;
          }
          const cardEl =
            document.getElementById(`map-chain-card-${node.id}`) ||
            document.getElementById(`map-transit-card-${node.itemId}`);
          cardEl?.scrollIntoView({
            behavior: getPrefersReducedMotion() ? 'auto' : 'smooth',
            block: 'nearest',
          });
        },
      });
      if (canSnap) {
        pinEl.classList.add('mochi-snap-ring');
        dailyPinElByKeyRef.current.set(snapKey, pinEl);
      }
      const icon = L.divIcon({
        html: pinEl,
        className: 'bg-transparent border-0',
        iconSize: [84, 30],
        iconAnchor: [42, 15],
      });
      L.marker([node.coords.lat, node.coords.lng], {
        icon,
        zIndexOffset: 110,
      }).addTo(group);
    }

    // Optional backup pins (rose-red hollow dashed 26px pin matching the Plan B stamp; excluded from route, draw, snap, and selection)
    dailyBackupMarkerByIdRef.current.clear();
    if (showBackupPins && locatedBackupItems.length > 0) {
      for (const entry of locatedBackupItems) {
        const tooltipText = `備案：${entry.item.title}`;
        let backupMarker: L.Marker | null = null;
        const backupPinEl = createBackupPinElement({
          type: entry.item.type,
          ariaLabel: tooltipText,
          onSelect: () => {
            if (isDrawingActiveRef.current || isPickModeActiveRef.current) return;
            backupMarker?.openPopup();
          },
        });
        const icon = L.divIcon({
          html: backupPinEl,
          className: 'bg-transparent border-0',
          iconSize: [26, 26],
          iconAnchor: [13, 13],
        });
        backupMarker = L.marker([entry.coords.lat, entry.coords.lng], {
          icon,
          zIndexOffset: 40,
        })
          .bindPopup(createOverviewPopupNode(tooltipText), {
            closeButton: false,
            autoPan: false,
            offset: [0, -10],
          })
          .addTo(group);
        dailyBackupMarkerByIdRef.current.set(String(entry.item.id), backupMarker);
      }
    }
  }, [
    dayChain,
    drawingSegment,
    selectedStationId,
    activeDayColor,
    scrollToStationCard,
    isPickModeActive,
    snapToPinEnabled,
    snapCandidateKeySet,
    showBackupPins,
    locatedBackupItems,
  ]);

  useLayoutEffect(() => {
    const anchor = listScrollAnchorRef.current;
    if (!anchor) return;
    listScrollAnchorRef.current = null;
    const el = document.getElementById(`map-station-card-${anchor.id}`);
    if (!el) return;
    const newTop = el.getBoundingClientRect().top;
    const delta = newTop - anchor.prevTop;
    if (Math.abs(delta) > 1) {
      window.scrollBy(0, delta);
    }
  }, [selectedStationId]);

  const handleSelectStationFromList = useCallback((entry: DayStationEntry) => {
    const id = String(entry.item.id);
    setSelectedStationId(id);
    if (entry.coords && dailyMapRef.current) {
      const map = dailyMapRef.current;
      const animate = !getPrefersReducedMotion();
      dailyUserMovedRef.current = true;
      const targetZoom = Math.max(map.getZoom(), 15);
      map.setView([entry.coords.lat, entry.coords.lng], targetZoom, { animate });
    }
  }, []);

  const openMapFullscreen = useCallback((target: MapFullscreenTarget) => {
    if (fullscreenStateRef.current.active === target) return;
    let didPushHistory = false;
    try {
      if (typeof window !== 'undefined' && window.history && typeof window.history.pushState === 'function') {
        window.history.pushState({ tripMochiMapFullscreen: target }, '');
        didPushHistory = true;
      }
    } catch {
      didPushHistory = false;
    }
    dispatchFullscreen({ type: 'OPEN', target, didPushHistory });
  }, []);

  const closeMapFullscreen = useCallback(() => {
    const prev = fullscreenStateRef.current;
    if (prev.active === null) return;
    const shouldPop =
      typeof window !== 'undefined' &&
      shouldPopHistoryOnManualClose({
        pushedHistory: prev.pushedHistory,
        currentHistoryState: window.history.state,
      });
    dispatchFullscreen({ type: 'CLOSE' });
    if (shouldPop) {
      try {
        window.history.back();
      } catch {
        // ignore history errors
      }
    }
  }, []);

  // Android back button closes fullscreen before leaving page
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      if (fullscreenStateRef.current.active !== null) {
        dispatchFullscreen({ type: 'POPSTATE' });
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Close overview fullscreen cleanly if user collapses overview
  useEffect(() => {
    if (!isOverviewExpanded && fullscreenStateRef.current.active === 'overview') {
      closeMapFullscreen();
    }
  }, [isOverviewExpanded, closeMapFullscreen]);

  const handleDismissLandscapeHint = useCallback(() => {
    markLandscapeHintDismissed();
    setLandscapeHintDismissed(true);
  }, []);

  const showLandscapeHint = shouldShowLandscapeHint({
    isLandscape: viewportOrientation.isLandscape,
    height: viewportOrientation.height,
    isFullscreen: fullscreenState.active !== null,
    dismissed: landscapeHintDismissed,
  });

  const scrollDailyMapIntoViewIfNeeded = useCallback(() => {
    if (fullscreenStateRef.current.active === 'daily') return;
    const mapEl = dailyMapContainerRef.current;
    if (!mapEl) return;
    const rect = mapEl.getBoundingClientRect();
    const vh = window.innerHeight || document.documentElement.clientHeight || 0;
    if (vh <= 0) return;
    const visibleTop = Math.max(rect.top, 0);
    const visibleBottom = Math.min(rect.bottom, vh);
    const visibleHeight = Math.max(0, visibleBottom - visibleTop);
    if (visibleHeight >= Math.min(rect.height * 0.6, 220)) {
      return;
    }
    dailyWorkspaceRef.current?.scrollIntoView({
      behavior: getPrefersReducedMotion() ? 'auto' : 'smooth',
      block: 'start',
    });
  }, []);

  const jumpToDailyMap = useCallback(
    (coords: ValidCoords, stationId?: string) => {
      if (stationId) {
        setSelectedStationId(stationId);
      }
      const animate = !getPrefersReducedMotion();
      const map = dailyMapRef.current;
      if (map) {
        dailyUserMovedRef.current = true;
        map.setView([coords.lat, coords.lng], Math.max(map.getZoom(), 15), { animate });
      }
      scrollDailyMapIntoViewIfNeeded();
    },
    [scrollDailyMapIntoViewIfNeeded]
  );

  const handleStationCardClick = useCallback(
    (entry: DayStationEntry & { coords: ValidCoords }, e: React.MouseEvent<HTMLButtonElement>) => {
      const id = String(entry.item.id);
      const now = Date.now();
      const prevTap = lastStationTapRef.current;
      if (prevTap && prevTap.id === id && now - prevTap.ts <= 420) {
        lastStationTapRef.current = null;
        listScrollAnchorRef.current = null;
        lastStationJumpAtRef.current = now;
        jumpToDailyMap(entry.coords, id);
        return;
      }
      lastStationTapRef.current = { id, ts: now };
      listScrollAnchorRef.current = {
        id,
        prevTop: e.currentTarget.getBoundingClientRect().top,
      };
      handleSelectStationFromList(entry);
    },
    [handleSelectStationFromList, jumpToDailyMap]
  );

  const handleStationCardDoubleClick = useCallback(
    (entry: DayStationEntry & { coords: ValidCoords }) => {
      const now = Date.now();
      if (now - lastStationJumpAtRef.current < 500) return;
      lastStationTapRef.current = null;
      listScrollAnchorRef.current = null;
      lastStationJumpAtRef.current = now;
      jumpToDailyMap(entry.coords, String(entry.item.id));
    },
    [jumpToDailyMap]
  );

  const handleOpenDayStartModal = useCallback(() => {
    if (isReadOnly) return;
    setDayStartDraft(
      createInitialDayStartDraft(activeDateStr, activeDayObj?.mapStart, scheduleItems)
    );
    setIsDayStartModalOpen(true);
  }, [isReadOnly, activeDateStr, activeDayObj?.mapStart, scheduleItems]);

  const handleRequestPickForStart = useCallback(() => {
    if (isReadOnly || isDrawingActiveRef.current) return;
    setIsDayStartModalOpen(false);
    setPickingItemId(null);
    setIsPickingForNewStation(false);
    setIsPickingForStart(true);
    setPickedCoords(null);
    setSnappedInfo(null);
    setPickSaveError(null);
    scrollDailyMapIntoViewIfNeeded();
  }, [isReadOnly, scrollDailyMapIntoViewIfNeeded]);

  const handleStartPickOnMap = useCallback(
    (item: ScheduleItem, field: 'gps' | 'gpsEnd' = 'gps') => {
      if (isReadOnly || isDrawingActiveRef.current) return;
      setIsPickingForNewStation(false);
      setIsPickingForStart(false);
      setPickingItemId(String(item.id));
      setPickingItemField(field);
      setPickedCoords(null);
      setSnappedInfo(null);
      setPickSaveError(null);
      scrollDailyMapIntoViewIfNeeded();
    },
    [isReadOnly, scrollDailyMapIntoViewIfNeeded]
  );

  const handleStartPickForNewStation = useCallback(() => {
    if (isReadOnly || isDrawingActiveRef.current) return;
    setPickingItemId(null);
    setIsPickingForStart(false);
    setIsPickingForNewStation(true);
    setPickedCoords(null);
    setSnappedInfo(null);
    setPickSaveError(null);
    scrollDailyMapIntoViewIfNeeded();
  }, [isReadOnly, scrollDailyMapIntoViewIfNeeded]);

  const handleStartDrawingChainSegment = useCallback(
    (seg: DayChainSegment) => {
      if (isReadOnly) return;
      if (seg.fromKind === 'start' && !onUpdateDayMapStart) return;
      if (seg.fromKind !== 'start' && !onUpdateItemRoute) return;

      // End coordinate pick mode before entering manual route drawing mode
      setPickingItemId(null);
      setIsPickingForNewStation(false);
      setIsPickingForStart(false);
      setPickedCoords(null);
      setPickSaveError(null);

      const initialPts = seg.customRoute ? seg.customRoute.map((p) => ({ ...p })) : [];
      draftPointsRef.current = initialPts;
      undoStackRef.current = [];
      selectedNodeIndexRef.current = null;
      isDraggingNodeRef.current = false;

      setDraftPointCount(initialPts.length);
      setUndoCount(0);
      setSelectedNodeIndex(null);
      setDrawLimitWarning(false);
      setDrawSaveError(null);
      setIsSavingRoute(false);

      setDrawingSegment({
        fromKind: seg.fromKind,
        fromId: seg.fromId,
        toId: seg.toId,
        sourceItemId: seg.sourceItemId,
        routeField: seg.routeField,
        fromLabel: seg.fromLabel,
        toLabel: seg.toLabel,
        fromCoords: seg.from.coords,
        toCoords: seg.to.coords,
        dayColor: activeDayColor,
        isTransport: isTransportSegment(seg),
      });

      if (fullscreenStateRef.current.active === 'daily') {
        dispatchFullscreen({ type: 'SET_DRAWER', open: false });
      } else {
        scrollDailyMapIntoViewIfNeeded();
      }
    },
    [
      isReadOnly,
      onUpdateItemRoute,
      onUpdateDayMapStart,
      activeDayColor,
      scrollDailyMapIntoViewIfNeeded,
    ]
  );

  const handleRequestRestoreStraight = useCallback((seg: DayChainSegment) => {
    setRestoreStraightError(null);
    setPendingRestoreStraight({
      kind: seg.fromKind,
      itemId: seg.fromId,
      sourceItemId: seg.sourceItemId,
      routeField: seg.routeField,
      label: seg.segmentLabel,
      isTransport: isTransportSegment(seg),
    });
  }, []);

  const handleDrawUndo = useCallback(() => {
    if (isSavingRouteRef.current) return;
    const stack = undoStackRef.current;
    if (stack.length === 0) return;
    const prev = stack[stack.length - 1];
    undoStackRef.current = stack.slice(0, -1);
    setUndoCount(undoStackRef.current.length);

    draftPointsRef.current = prev.map((p) => ({ ...p }));
    if (selectedNodeIndexRef.current !== null && selectedNodeIndexRef.current >= prev.length) {
      selectedNodeIndexRef.current = null;
      setSelectedNodeIndex(null);
    }
    setDraftPointCount(prev.length);
    setDrawLimitWarning(false);
    setDrawSaveError(null);
    rebuildDrawLayerRef.current();
  }, []);

  const handleDrawDeleteSelected = useCallback(() => {
    if (isSavingRouteRef.current) return;
    const idx = selectedNodeIndexRef.current;
    if (idx === null || idx < 0 || idx >= draftPointsRef.current.length) return;
    pushDrawUndoSnapshot(draftPointsRef.current);
    const nextPts = removePoint(draftPointsRef.current, idx);
    draftPointsRef.current = nextPts;
    selectedNodeIndexRef.current = null;
    setSelectedNodeIndex(null);
    setDraftPointCount(nextPts.length);
    setDrawLimitWarning(false);
    setDrawSaveError(null);
    rebuildDrawLayerRef.current();
  }, [pushDrawUndoSnapshot]);

  const handleDrawClearAll = useCallback(() => {
    if (isSavingRouteRef.current || draftPointsRef.current.length === 0) return;
    pushDrawUndoSnapshot(draftPointsRef.current);
    draftPointsRef.current = [];
    selectedNodeIndexRef.current = null;
    setSelectedNodeIndex(null);
    setDraftPointCount(0);
    setDrawLimitWarning(false);
    setDrawSaveError(null);
    rebuildDrawLayerRef.current();
  }, [pushDrawUndoSnapshot]);

  const handleDrawSave = useCallback(async () => {
    const seg = drawingSegmentRef.current;
    if (!seg || isSavingRouteRef.current) return;
    if (seg.fromKind === 'start') {
      if (!onUpdateDayMapStart || !activeDayStart) return;
    } else if (!onUpdateItemRoute) {
      return;
    }

    const pts = draftPointsRef.current;
    const payload =
      pts.length === 0 && !seg.isTransport
        ? null
        : {
            toId: seg.toId,
            pts: pts.map((p) => ({
              lat: roundCoord6Number(p.lat),
              lng: roundCoord6Number(p.lng),
            })),
          };

    setIsSavingRoute(true);
    setDrawSaveError(null);
    try {
      if (seg.fromKind === 'start' && onUpdateDayMapStart && activeDayStart) {
        const nextMapStart = buildUpdatedDayMapStartRoute(
          activeDayObj?.mapStart,
          activeDayStart,
          payload
        );
        if (nextMapStart) {
          await onUpdateDayMapStart(activeDateStr, nextMapStart);
        }
      } else if (onUpdateItemRoute) {
        const targetItemId = seg.sourceItemId || seg.fromId;
        const targetField = seg.routeField || 'routeToNext';
        await onUpdateItemRoute(targetItemId, payload, targetField);
      }
      cancelDrawingMode();
    } catch (err: any) {
      setDrawSaveError(err?.message || '儲存路線失敗，請稍後再試');
    } finally {
      setIsSavingRoute(false);
    }
  }, [
    onUpdateItemRoute,
    onUpdateDayMapStart,
    activeDayStart,
    activeDayObj?.mapStart,
    activeDateStr,
    cancelDrawingMode,
  ]);

  const handleConfirmRestoreStraight = useCallback(async () => {
    if (!pendingRestoreStraight || isRestoringStraight) return;
    const { kind, itemId: targetId } = pendingRestoreStraight;
    if (kind === 'start') {
      if (!onUpdateDayMapStart || !activeDayStart) return;
    } else if (!onUpdateItemRoute) {
      return;
    }

    setIsRestoringStraight(true);
    setRestoreStraightError(null);
    try {
      if (kind === 'start' && onUpdateDayMapStart && activeDayStart) {
        const nextMapStart = buildUpdatedDayMapStartRoute(
          activeDayObj?.mapStart,
          activeDayStart,
          null
        );
        if (nextMapStart) {
          await onUpdateDayMapStart(activeDateStr, nextMapStart);
        }
      } else if (onUpdateItemRoute) {
        const targetItemId = pendingRestoreStraight.sourceItemId || targetId;
        const targetField = pendingRestoreStraight.routeField || 'routeToNext';
        await onUpdateItemRoute(targetItemId, null, targetField);
      }
      if (drawingSegmentRef.current?.fromId === targetId) {
        cancelDrawingMode();
      }
      setPendingRestoreStraight(null);
    } catch (err: any) {
      setRestoreStraightError(err?.message || '恢復直線失敗，請稍後再試');
    } finally {
      setIsRestoringStraight(false);
    }
  }, [
    pendingRestoreStraight,
    onUpdateItemRoute,
    onUpdateDayMapStart,
    activeDayStart,
    activeDayObj?.mapStart,
    activeDateStr,
    isRestoringStraight,
    cancelDrawingMode,
  ]);

  const handleOpenCreatePanel = useCallback(
    (targetType: MapCreateItemType = 'spot') => {
      if (isReadOnly || !onCreateStation) return;
      setCreateInitialType(targetType);
      if (targetType === 'transport') {
        setIsPickingForNewStation(false);
        setPickedCoords(null);
      }
      setIsAddStationOpen(true);
      setTimeout(() => {
        newStationCardRef.current?.scrollIntoView({
          behavior: getPrefersReducedMotion() ? 'auto' : 'smooth',
          block: 'nearest',
        });
      }, 60);
    },
    [isReadOnly, onCreateStation]
  );

  const handleConfirmPickedCoords = async () => {
    if (!pickedCoords || isReadOnly) return;

    if (isPickingForStart) {
      setDayStartDraft((prev) => ({
        ...prev,
        mode: 'custom',
        customLat: pickedCoords.lat,
        customLng: pickedCoords.lng,
      }));
      setIsPickingForStart(false);
      setPickedCoords(null);
      setSnappedInfo(null);
      setPickSaveError(null);
      if (fullscreenStateRef.current.active === 'daily') {
        closeMapFullscreen();
      }
      setIsDayStartModalOpen(true);
      return;
    }

    if (isPickingForNewStation) {
      setNewStationLat(pickedCoords.lat);
      setNewStationLng(pickedCoords.lng);
      setIsPickingForNewStation(false);
      setPickedCoords(null);
      setSnappedInfo(null);
      setPickSaveError(null);
      if (fullscreenStateRef.current.active === 'daily') {
        closeMapFullscreen();
      }
      setIsAddStationOpen(true);
      setTimeout(() => {
        newStationCardRef.current?.scrollIntoView({
          behavior: getPrefersReducedMotion() ? 'auto' : 'smooth',
          block: 'nearest',
        });
      }, 120);
      return;
    }

    if (!pickingItem) return;
    setIsConfirmingPick(true);
    setPickSaveError(null);
    try {
      await onUpdateItemLocation(String(pickingItem.id), pickedCoords, pickingItemField);
      const savedId = String(pickingItem.id);
      const wasStation = isStationItem(pickingItem);
      setPickingItemId(null);
      setPickingItemField('gps');
      setPickedCoords(null);
      setSnappedInfo(null);
      setEditingCoordsItemId(null);
      setExpandedUnlocatedId(null);
      if (wasStation) {
        setSelectedStationId(savedId);
      }
    } catch (err: any) {
      setPickSaveError(err?.message || '儲存座標失敗，請重試');
    } finally {
      setIsConfirmingPick(false);
    }
  };

  const handleJumpFromOverview = () => {
    if (!overviewStationDetail) return;
    if (fullscreenStateRef.current.active === 'overview') {
      closeMapFullscreen();
    }
    onSelectDate(overviewStationDetail.item.date);
    setSelectedStationId(String(overviewStationDetail.item.id));
    setTimeout(() => {
      dailyWorkspaceRef.current?.scrollIntoView({
        behavior: getPrefersReducedMotion() ? 'auto' : 'smooth',
        block: 'start',
      });
    }, 100);
  };

  const handleDayKeyDown = (idx: number, e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (dates.length === 0) return;
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % dates.length;
    if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + dates.length) % dates.length;
    if (nextIdx === null) return;
    e.preventDefault();
    const target = dates[nextIdx];
    if (!target) return;
    onSelectDate(target.date);
    dayChipRefs.current[target.date]?.focus();
  };

  const handleStepSelectedStation = (delta: -1 | 1) => {
    if (locatedStations.length === 0) return;
    const baseIdx = selectedLocatedIndex >= 0 ? selectedLocatedIndex : 0;
    const nextIdx = (baseIdx + delta + locatedStations.length) % locatedStations.length;
    const nextEntry = locatedStations[nextIdx];
    if (!nextEntry) return;
    handleSelectStationFromList(nextEntry);
    scrollToStationCard(String(nextEntry.item.id));
  };

  const nextSegmentForSelected = selectedStation
    ? getSegmentByFromId(dayChain, String(selectedStation.item.id))
    : null;

  return (
    <div className="px-3 sm:px-5 pt-2 pb-28 space-y-5">
      {/* 1. 全程總覽地圖 (Trip Overview Map) */}
      <section aria-label="全程總覽地圖" className="space-y-2">
        <div
          className={`flex items-center justify-between gap-2 ${
            isOverviewExpanded
              ? 'px-1'
              : 'rounded-2xl border-2 border-[#E0E5D5] bg-[#FFFDF6] px-3 py-2 shadow-2xs'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-xl bg-[#E4EDE5] border border-[#9DB8A3] text-[#47634F] flex items-center justify-center shrink-0">
              <Compass size={15} strokeWidth={2.5} />
            </div>
            <h2 className="text-sm sm:text-base font-black text-[#4A3024] leading-tight truncate">
              全程總覽地圖
            </h2>
            {isOverviewExpanded && overviewHasAnyNodes && (
              <span className="text-[11px] font-bold text-[#6A5648] tabular-nums shrink-0 hidden sm:inline">
                {overviewAllNodesHidden
                  ? '0 天 · 0 站'
                  : `${overviewVisibleDayCount} 天 · ${overviewVisibleStationCount} 站`}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {isOverviewExpanded && (
              <>
                <button
                  ref={overviewFullscreenBtnRef}
                  type="button"
                  onClick={() => openMapFullscreen('overview')}
                  aria-label="全螢幕檢視全程總覽地圖"
                  title="全螢幕地圖"
                  className="min-h-[34px] px-2.5 py-1 rounded-xl border border-[#E0E5D5] bg-white hover:bg-[#E4EDE5] text-xs font-black text-[#4A3024] shadow-2xs inline-flex items-center gap-1 cursor-pointer transition-colors shrink-0"
                >
                  <Maximize2 size={13} strokeWidth={2.5} />
                  <span>全螢幕</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetOverviewView}
                  className="min-h-[34px] px-2.5 py-1 rounded-xl border border-[#E0E5D5] bg-white hover:bg-[#E4EDE5] text-xs font-black text-[#4A3024] shadow-2xs inline-flex items-center gap-1 cursor-pointer transition-colors shrink-0"
                  title="重設總覽地圖視野"
                >
                  <RotateCcw size={13} strokeWidth={2.5} />
                  <span>重設視野</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setIsOverviewExpanded((prev) => !prev)}
              className="min-h-[34px] px-2.5 sm:px-3 py-1 rounded-xl border border-[#E0E5D5] bg-[#FAF5EA] hover:bg-[#F0F7F4] text-xs font-black text-[#4A3024] shadow-2xs inline-flex items-center gap-1 cursor-pointer transition-colors shrink-0"
            >
              {isOverviewExpanded ? (
                <>
                  <ChevronUp size={14} />
                  <span>收合總覽</span>
                </>
              ) : (
                <>
                  <ChevronDown size={14} />
                  <span>展開總覽</span>
                </>
              )}
            </button>
          </div>
        </div>

        {isOverviewExpanded && (
          <div className="space-y-2.5">
            <div className="flex flex-col-reverse sm:flex-row gap-2 min-w-0">
              <div className="flex-1 min-w-0">
                <MapErrorBoundary fallbackTitle="全程總覽地圖暫時無法顯示">
                  <div className="relative h-[270px] sm:h-[320px] rounded-3xl border-2 border-[#E0E5D5] shadow-hard-sm overflow-hidden bg-[#F7F4EB] isolate z-0">
                    <div ref={overviewMapSlotRef} className="w-full h-full">
                      <div ref={overviewMapContainerRef} className="w-full h-full z-0" />
                    </div>
                    <LandscapeFullscreenHint
                      visible={showLandscapeHint}
                      onEnterFullscreen={() => openMapFullscreen('overview')}
                      onDismiss={handleDismissLandscapeHint}
                    />

                    {/* Tile error warning banner */}
                    {overviewTileWarning && (
                      <div
                        role="status"
                        className="absolute top-2.5 left-2.5 right-3 z-[400] rounded-xl bg-[#FFF3D6]/95 border border-[#EAD098] px-2.5 py-1.5 text-[11px] font-bold text-[#7A4E00] flex items-center gap-1.5 shadow-sm"
                      >
                        <AlertTriangle size={13} className="shrink-0" />
                        <span>底圖暫時無法載入，清單與座標仍可使用。</span>
                      </div>
                    )}

                    {/* Empty trip state overlay */}
                    {!overviewHasAnyNodes && (
                      <div className="absolute inset-0 z-[350] bg-[#FAF5EA]/88 backdrop-blur-[1px] flex flex-col items-center justify-center text-center px-5">
                        <MochiAvatar
                          variant="search"
                          interactive={false}
                          size={52}
                          ariaLabel="尚無已定位景點的 Mochi"
                        />
                        <p className="text-xs sm:text-sm font-black text-[#4A3024] mt-1">
                          尚未標記任何景點座標
                        </p>
                        <p className="text-[11px] font-bold text-[#6A5648] mt-0.5 max-w-xs">
                          往下切換日期並從「尚未定位」補上座標後，這裡就會呈現整趟旅程的路線分佈。
                        </p>
                      </div>
                    )}

                    {/* All layers hidden overlay */}
                    {overviewAllNodesHidden && (
                      <div className="absolute inset-0 z-[350] bg-[#FAF5EA]/88 backdrop-blur-[1px] flex flex-col items-center justify-center text-center px-5">
                        <p className="text-xs sm:text-sm font-black text-[#4A3024]">
                          目前沒有顯示任何日期，請在圖層選單中開啟
                        </p>
                      </div>
                    )}

                    {/* Permanent clickable OSM Attribution */}
                    <div className="absolute bottom-1.5 right-1.5 z-[400] bg-white/90 px-2 py-0.5 rounded-md border border-[#E0E5D5] text-[10px] font-bold text-[#4A3024] shadow-2xs">
                      <a
                        href={OSM_COPYRIGHT_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hover:underline"
                      >
                        © OpenStreetMap contributors
                      </a>
                    </div>
                  </div>
                </MapErrorBoundary>
              </div>

              <OverviewLayerFilter
                days={overviewFilterDays}
                hiddenDates={hiddenDates}
                focusDate={focusDate}
                selectedDate={selectedDate}
                onToggleDate={handleToggleOverviewDate}
                onToggleColorGroup={handleToggleOverviewColorGroup}
                onShowAll={handleShowAllOverview}
                onHideAll={handleHideAllOverview}
                onShowOnly={handleShowOnlyOverview}
                onToggleFocus={handleToggleFocusOverview}
              />
            </div>

            {/* Overview Clicked Station Info Card */}
            {overviewStationDetail && (
              <div className="rounded-2xl border-2 border-[#9DB8A3] bg-[#F0F7F4] p-3 flex items-center justify-between gap-3 flex-wrap">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap mb-1">
                    <span
                      className="text-[10px] font-black text-white px-2 py-0.5 rounded-full"
                      style={{ backgroundColor: overviewStationDetail.dayColor }}
                    >
                      Day {overviewStationDetail.dayNum} ({overviewStationDetail.monthDay}) · 第{' '}
                      {overviewStationDetail.dayNumber} 站
                    </span>
                    {overviewStationDetail.item.time && (
                      <span className="text-[11px] font-black text-[#47634F] tabular-nums">
                        {overviewStationDetail.item.time}
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-black text-[#4A3024] break-words">
                    {overviewStationDetail.item.title}
                  </p>
                  {overviewStationDetail.item.location &&
                    overviewStationDetail.item.location !== '未指定地點' && (
                      <p className="text-[11px] font-bold text-[#6A5648] break-words">
                        {overviewStationDetail.item.location}
                      </p>
                    )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleJumpFromOverview}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#47634F] text-white text-xs font-black hover:bg-[#3A5241] cursor-pointer transition-colors"
                  >
                    看當日地圖
                  </button>
                  <button
                    type="button"
                    onClick={() => setOverviewSelected(null)}
                    aria-label="關閉總覽資訊"
                    className="min-w-[36px] min-h-[36px] rounded-xl bg-white border border-[#E0E5D5] text-[#6A5648] flex items-center justify-center hover:bg-[#FAF5EA] cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 2. 日期切換器 (Day Switcher + 看這天行程) */}
      <section aria-label="地圖日期切換" className="space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap px-0.5">
          <div className="flex items-center gap-1.5">
            <CalendarCheck size={15} className="text-[#47634F]" />
            <span className="text-xs sm:text-sm font-black text-[#4A3024]">選擇查看日期</span>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {!isReadOnly && onCreateStation && (
              <button
                type="button"
                onClick={() => {
                  if (isAddStationOpen) {
                    setIsAddStationOpen(false);
                    setIsPickingForNewStation(false);
                  } else {
                    handleOpenCreatePanel('spot');
                  }
                }}
                className="min-h-[36px] px-3 py-1 rounded-xl border-2 border-[#47634F] bg-[#47634F] hover:bg-[#3A5241] text-xs font-black text-white inline-flex items-center gap-1.5 shadow-hard-sm cursor-pointer transition-all active:scale-95"
              >
                <Plus size={14} strokeWidth={3} />
                <span>{isAddStationOpen ? '收合新增' : '新增自定義站'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenDaySchedule}
              className="min-h-[36px] px-3 py-1 rounded-xl border-2 border-[#E0E5D5] bg-white hover:border-[#9DB8A3] hover:bg-[#F0F7F4] text-xs font-black text-[#47634F] inline-flex items-center gap-1.5 shadow-2xs cursor-pointer transition-all active:scale-95"
            >
              <CalendarCheck size={13} strokeWidth={2.5} />
              <span>看這天行程</span>
            </button>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="行程日期列表"
          className="flex space-x-2 overflow-x-auto no-scrollbar pb-1 snap-x touch-pan-x"
        >
          {perDaySummaries.map((d, idx) => {
            const isSelected = d.dateEntry.date === activeDateStr;
            const totalSt = d.summary.stations.length;
            const locSt = d.summary.locatedStations.length;
            return (
              <button
                key={d.dateEntry.date}
                ref={(el) => {
                  dayChipRefs.current[d.dateEntry.date] = el;
                }}
                role="tab"
                aria-selected={isSelected}
                type="button"
                onClick={() => onSelectDate(d.dateEntry.date)}
                onKeyDown={(e) => handleDayKeyDown(idx, e)}
                className={`flex-shrink-0 flex flex-col items-center justify-center min-w-[4.5rem] px-2.5 py-2 rounded-2xl border-2 snap-center cursor-pointer transition-all select-none focus-visible:outline-2 focus-visible:outline-[#47634F] focus-visible:outline-offset-2 ${
                  isSelected
                    ? 'bg-[#47634F] border-[#47634F] text-white shadow-hard-sm scale-[1.02]'
                    : 'bg-white border-[#E0E5D5] text-[#6A5648] hover:border-[#9DB8A3]'
                }`}
              >
                <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-tight">
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-full border border-white/80"
                    style={{ backgroundColor: d.dayColor }}
                  />
                  Day {d.dateEntry.dayNum}
                </span>
                <span className="text-[14px] font-black leading-tight my-0.5 tabular-nums">
                  {d.dateEntry.monthDay}
                </span>
                <span className="text-[10px] font-bold opacity-85">
                  {d.dateEntry.weekday} · {locSt}/{totalSt}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. 當日地圖 + 右側清單與工具 (Mobile stacked / Desktop 2-column fixed map) */}
      <div
        ref={dailyWorkspaceRef}
        id="daily-map-workspace"
        className="lg:grid lg:grid-cols-12 lg:gap-5 lg:items-start space-y-4 lg:space-y-0 scroll-mt-4"
      >
        {/* Left: 當日地圖 */}
        <div className="lg:col-span-7 lg:sticky lg:top-4 space-y-2">
          {/* Daily map toolbar above the map so 重設視野 never blocks or triggers accidentally on map */}
          <div className="flex items-center justify-between gap-2 px-1">
            <span className="text-xs font-black text-[#4A3024] inline-flex items-center gap-1.5 min-w-0">
              <MapPin size={14} className="text-[#47634F] shrink-0" />
              <span className="truncate">
                Day {activeDayBlock?.dateEntry.dayNum || 1} 當日地圖
              </span>
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {allDayBackupItems.length > 0 && (
                <button
                  type="button"
                  aria-pressed={showBackupPins}
                  onClick={() => setShowBackupPins((prev) => !prev)}
                  className={`min-h-[34px] px-2.5 py-1 rounded-xl border text-xs font-black shadow-2xs inline-flex items-center gap-1 cursor-pointer transition-colors ${
                    showBackupPins
                      ? 'bg-[#A23A52] text-white border-[#A23A52]'
                      : 'bg-white text-[#A23A52] border-dashed border-[#A23A52]/65 hover:bg-[#FDF4F6]'
                  }`}
                >
                  <span>顯示備案</span>
                </button>
              )}
              <button
                ref={dailyFullscreenBtnRef}
                type="button"
                onClick={() => openMapFullscreen('daily')}
                aria-label="全螢幕檢視當日地圖"
                title="全螢幕地圖"
                className="min-h-[34px] px-2.5 py-1 rounded-xl bg-white border border-[#E0E5D5] text-[#4A3024] text-xs font-black shadow-2xs hover:bg-[#E4EDE5] inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
              >
                <Maximize2 size={13} strokeWidth={2.5} />
                <span>全螢幕</span>
              </button>
              <button
                type="button"
                onClick={handleResetDailyView}
                className="min-h-[34px] px-2.5 py-1 rounded-xl bg-white border border-[#E0E5D5] text-[#4A3024] text-xs font-black shadow-2xs hover:bg-[#E4EDE5] inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                title="重設當日地圖視野"
              >
                <RotateCcw size={13} strokeWidth={2.5} />
                <span>重設視野</span>
              </button>
            </div>
          </div>

          {/* Manual route drawing mode instruction bar (hidden inline when daily fullscreen shows it) */}
          {!isDailyFullscreen && isDrawingActive && drawingSegment && (
            <DrawInstructionBar
              fromLabel={drawingSegment.fromLabel}
              toLabel={drawingSegment.toLabel}
              dayColor={drawingSegment.dayColor}
              isTransport={drawingSegment.isTransport}
              draftPointCount={draftPointCount}
              drawLimitWarning={drawLimitWarning}
            />
          )}

          {/* Pick-on-map bar (hidden inline when daily fullscreen shows it in bottomBar) */}
          {!isDailyFullscreen && isPickModeActive && (
            <PickModeBar
              isPickingForStart={isPickingForStart}
              isPickingForNewStation={isPickingForNewStation}
              pickingItem={pickingItem}
              pickingItemField={pickingItemField}
              pickedCoords={pickedCoords}
              snappedInfo={snappedInfo}
              snapToPinEnabled={snapToPinEnabled}
              isConfirmingPick={isConfirmingPick}
              pickSaveError={pickSaveError}
              onUseRawCoords={(raw) => {
                setPickedCoords(raw);
                setSnappedInfo(null);
              }}
              onToggleSnap={() => {
                setSnapToPinEnabled((prev) => {
                  const next = !prev;
                  if (!next) setSnappedInfo(null);
                  return next;
                });
              }}
              onConfirm={handleConfirmPickedCoords}
              onCancel={() => {
                const reopenStart = isPickingForStart;
                setPickingItemId(null);
                setIsPickingForNewStation(false);
                setIsPickingForStart(false);
                setPickedCoords(null);
                setSnappedInfo(null);
                setPickSaveError(null);
                if (reopenStart) {
                  setIsDayStartModalOpen(true);
                }
              }}
            />
          )}

          <MapErrorBoundary fallbackTitle="當日地圖暫時無法顯示">
            <div className="relative h-[320px] sm:h-[380px] lg:h-[calc(100vh-11.5rem)] lg:min-h-[460px] lg:max-h-[680px] rounded-3xl border-2 border-[#E0E5D5] bg-[#F7F4EB] shadow-hard-sm overflow-hidden isolate z-0">
              <div ref={dailyMapSlotRef} className="w-full h-full">
                <div ref={dailyMapContainerRef} className="w-full h-full z-0" />
              </div>
              <LandscapeFullscreenHint
                visible={showLandscapeHint}
                onEnterFullscreen={() => openMapFullscreen('daily')}
                onDismiss={handleDismissLandscapeHint}
              />

              {/* Tile error warning banner */}
              {dailyTileWarning && (
                <div
                  role="status"
                  className="absolute top-3 left-3 right-3 z-[400] rounded-xl bg-[#FFF3D6]/95 border border-[#EAD098] px-3 py-2 text-xs font-bold text-[#7A4E00] flex items-center gap-1.5 shadow-sm"
                >
                  <AlertTriangle size={14} className="shrink-0" />
                  <span>底圖暫時無法載入，清單與座標仍可使用。</span>
                </div>
              )}

              {/* Daily Empty State Overlay (dismisses when pick-on-map is active!) */}
              {dayChain.nodes.length === 0 &&
                !isPickModeActive && (
                <div className="absolute inset-0 z-[350] bg-[#FAF5EA]/88 backdrop-blur-[1px] flex flex-col items-center justify-center text-center px-6">
                  <MochiAvatar
                    variant="sleepy"
                    interactive={false}
                    size={64}
                    ariaLabel="當日尚無座標的 Mochi"
                  />
                  <p className="text-sm font-black text-[#4A3024] mt-1">
                    Day {activeDayBlock?.dateEntry.dayNum || 1} 還沒有已定位的景點
                  </p>
                  <p className="text-xs font-bold text-[#6A5648] mt-1 max-w-xs leading-relaxed">
                    {isReadOnly
                      ? '此日期目前沒有座標資料。'
                      : '可點下方按鈕新增自定義站，或在右側「尚未定位」區補上座標建立路線。'}
                  </p>
                  {!isReadOnly && onCreateStation && (
                    <button
                      type="button"
                      onClick={() => handleOpenCreatePanel('spot')}
                      className="mt-3 min-h-[38px] px-4 py-1.5 rounded-xl bg-[#47634F] text-white text-xs font-black hover:bg-[#3A5241] inline-flex items-center gap-1.5 shadow-hard-sm cursor-pointer transition-all active:scale-95"
                    >
                      <Plus size={14} strokeWidth={3} />
                      <span>新增自定義站</span>
                    </button>
                  )}
                </div>
              )}

              {/* Permanent clickable OSM Attribution */}
              <div className="absolute bottom-2 right-2 z-[400] bg-white/92 px-2 py-0.5 rounded-md border border-[#E0E5D5] text-[10px] font-bold text-[#4A3024] shadow-2xs">
                <a
                  href={OSM_COPYRIGHT_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:underline"
                >
                  © OpenStreetMap contributors
                </a>
              </div>
            </div>
          </MapErrorBoundary>

          {/* Manual route drawing toolbar fixed below Daily Map (hidden inline when daily fullscreen shows it in bottomBar) */}
          {!isDailyFullscreen && isDrawingActive && drawingSegment && (
            <DrawToolbar
              draftPointCount={draftPointCount}
              undoCount={undoCount}
              selectedNodeIndex={selectedNodeIndex}
              isSavingRoute={isSavingRoute}
              drawSaveError={drawSaveError}
              onUndo={handleDrawUndo}
              onDeleteSelected={handleDrawDeleteSelected}
              onClearAll={handleDrawClearAll}
              onCancel={cancelDrawingMode}
              onSave={handleDrawSave}
            />
          )}
        </div>

        {/* Right: 新增自定義站表單、當日摘要、導航、選站詳情、清單、尚未定位 */}
        <div className="lg:col-span-5 space-y-4">
          {!isReadOnly && isAddStationOpen && onCreateStation && (
            <div ref={newStationCardRef}>
              <NewCustomStationPanel
                dayNum={activeDayBlock?.dateEntry.dayNum || 1}
                monthDay={activeDayBlock?.dateEntry.monthDay || ''}
                activeDate={activeDateStr}
                initialType={createInitialType}
                latInput={newStationLat}
                lngInput={newStationLng}
                onChangeLat={setNewStationLat}
                onChangeLng={setNewStationLng}
                isPicking={isPickingForNewStation}
                disabledPick={isDrawingActive}
                onStartPickOnMap={handleStartPickForNewStation}
                onCreateStation={async (itemData) => {
                  if (itemData.type !== 'transport') {
                    pendingSelectCreatedRef.current = {
                      date: itemData.date,
                      title: itemData.title,
                      time: itemData.time,
                    };
                  }
                  await onCreateStation(itemData);
                }}
                onClose={() => {
                  setIsAddStationOpen(false);
                  setIsPickingForNewStation(false);
                  setPickedCoords(null);
                }}
              />
            </div>
          )}
          {/* 4. 當日摘要列 */}
          <section
            aria-label="當日地圖摘要"
            className="rounded-3xl border-2 border-[#E0E5D5] bg-[#FFFDF6] shadow-hard-sm p-3.5 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span
                    className="text-[11px] font-black text-white px-2.5 py-0.5 rounded-full"
                    style={{ backgroundColor: activeDayColor }}
                  >
                    Day {activeDayBlock?.dateEntry.dayNum || 1} · {activeDayBlock?.dateEntry.monthDay}
                  </span>
                  <span className="text-xs font-black text-[#4A3024] break-words">
                    {activeDayBlock?.dateEntry.location || '旅遊地點'}
                  </span>
                </div>
              </div>
              <span className="text-xs font-black text-[#47634F] bg-[#E4EDE5] px-2.5 py-1 rounded-xl border border-[#9DB8A3]/60 tabular-nums shrink-0">
                已定位 {locatedStations.length} / 共 {dayStations.length} 站
              </span>
            </div>

            {dayChain.segments.length >= 1 && (
              <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#6A5648] pt-2 border-t border-dashed border-[#E4DCC8] flex-wrap">
                <span>{hasAnyCustomRoute ? '全日總距離（含手繪路線）' : '各節點直線總距離'}</span>
                <span className="font-black text-[#4A3024] tabular-nums">
                  {hasAnyCustomRoute
                    ? `約 ${totalDistanceKm.toFixed(1)} km`
                    : formatStraightDistanceLabel(totalDistanceKm)}
                </span>
              </div>
            )}
          </section>

          {/* 7. 整天路線導航 (2+ located stations) */}
          {fullDayNavSegments.length > 0 && (
            <section
              aria-label="整天路線導航"
              className="rounded-3xl border-2 border-[#9DB8A3] bg-[#F0F7F4] p-3.5 shadow-hard-sm space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black text-[#2D4A3A] flex items-center gap-1.5">
                  <Navigation size={14} strokeWidth={2.5} />
                  <span>Google Maps 整天路線導航</span>
                </span>
                {fullDayNavSegments.length > 1 && (
                  <span className="text-[10px] font-bold text-[#47634F]">
                    共 {fullDayNavSegments.length} 段（站點自動銜接）
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {fullDayNavSegments.map((seg) => (
                  <a
                    key={seg.segmentIndex}
                    href={seg.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#47634F] text-white text-xs font-black hover:bg-[#3A5241] inline-flex items-center gap-1.5 shadow-xs transition-all active:scale-95"
                  >
                    <Navigation size={13} strokeWidth={2.5} />
                    <span>{seg.label}</span>
                    <ExternalLink size={12} />
                  </a>
                ))}
              </div>
            </section>
          )}

          {/* 6. 選站詳情卡 (React JSX only — zero innerHTML) */}
          {selectedStation && (
            <section
              aria-label="選站詳情"
              className="rounded-3xl border-2 border-[#47634F]/50 bg-[#FFFDF6] shadow-hard-sm p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span
                    className="text-[11px] font-black text-white px-2.5 py-0.5 rounded-full tabular-nums"
                    style={{ backgroundColor: activeDayColor }}
                  >
                    第 {selectedStation.dayNumber} 站／共 {dayStations.length} 站
                  </span>
                  {(() => {
                    const meta = getCategoryBadgeMeta(selectedStation.item.type);
                    const CatIcon = meta.Icon;
                    return (
                      <span
                        className={`text-[11px] font-black px-2 py-0.5 rounded-full border inline-flex items-center gap-1 ${meta.bgClass}`}
                      >
                        <CatIcon size={11} />
                        <span>{meta.label}</span>
                      </span>
                    );
                  })()}
                  {selectedStation.item.time && (
                    <span className="text-xs font-black text-[#47634F] tabular-nums inline-flex items-center gap-1">
                      <Clock size={12} />
                      <span>{selectedStation.item.time}</span>
                    </span>
                  )}
                </div>

                {locatedStations.length > 1 && selectedStation.coords && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleStepSelectedStation(-1)}
                      aria-label="上一站"
                      title="上一站"
                      className="min-w-[36px] min-h-[36px] rounded-xl border border-[#E0E5D5] bg-white hover:bg-[#FAF5EA] text-[#4A3024] flex items-center justify-center cursor-pointer"
                    >
                      <ChevronLeft size={16} strokeWidth={2.5} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStepSelectedStation(1)}
                      aria-label="下一站"
                      title="下一站"
                      className="min-w-[36px] min-h-[36px] rounded-xl border border-[#E0E5D5] bg-white hover:bg-[#FAF5EA] text-[#4A3024] flex items-center justify-center cursor-pointer"
                    >
                      <ChevronRight size={16} strokeWidth={2.5} />
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <h3 className="text-base font-black text-[#4A3024] break-words leading-snug">
                  {selectedStation.item.title}
                </h3>
                {selectedStation.item.location &&
                  selectedStation.item.location !== '未指定地點' && (
                    <p className="text-xs font-bold text-[#6A5648] flex items-start gap-1.5 break-words">
                      <MapPin size={13} className="text-[#47634F] mt-0.5 shrink-0" />
                      <span>{selectedStation.item.location}</span>
                    </p>
                  )}
                {selectedStation.coords && (
                  <p className="text-[11px] font-bold text-[#6A5648] tabular-nums">
                    座標：{selectedStation.coords.latStr}, {selectedStation.coords.lngStr}
                  </p>
                )}
              </div>

              {selectedStation.item.notes && selectedStation.item.notes.trim() && (
                <div className="rounded-2xl bg-[#FAF5EA] border border-[#E4DCC8] px-3 py-2 text-xs font-bold text-[#4A3024] whitespace-pre-wrap break-words">
                  {selectedStation.item.notes}
                </div>
              )}

              {/* Actions */}
              <div className="flex items-center gap-2 flex-wrap pt-0.5">
                {selectedStation.coords && (
                  <a
                    href={buildGoogleMapsPlaceUrl(
                      selectedStation.coords.latStr,
                      selectedStation.coords.lngStr
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white border-2 border-[#E0E5D5] hover:border-[#9DB8A3] text-xs font-black text-[#4A3024] inline-flex items-center gap-1.5 transition-colors"
                  >
                    <ExternalLink size={13} />
                    <span>在 Google Maps 開啟</span>
                  </a>
                )}

                {selectedStation.coords && nextSegmentForSelected && (
                  <a
                    href={buildGoogleMapsDirectionsUrl(
                      selectedStation.coords,
                      nextSegmentForSelected.to.coords,
                      nextSegmentForSelected.estimate.googleMode
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#47634F] text-white hover:bg-[#3A5241] text-xs font-black inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Navigation size={13} />
                    <span>導航到下一站</span>
                  </a>
                )}

                {(() => {
                  const safeLink = sanitizeGoogleMapUrl(selectedStation.item.googleMapUrl);
                  if (!safeLink) return null;
                  return (
                    <a
                      href={safeLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#EEF6FC] border border-[#A7D0EC] text-[#1E5278] text-xs font-black inline-flex items-center gap-1.5 hover:bg-[#DFEFFB]"
                    >
                      <Link2 size={13} />
                      <span>原地圖連結</span>
                    </a>
                  );
                })()}

                {!isReadOnly && (
                  <button
                    type="button"
                    onClick={() =>
                      setEditingCoordsItemId((prev) =>
                        prev === String(selectedStation.item.id)
                          ? null
                          : String(selectedStation.item.id)
                      )
                    }
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#FAF5EA] border border-[#E0E5D5] hover:border-[#9DB8A3] text-xs font-black text-[#6A5648] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Edit3 size={13} />
                    <span>{selectedStation.coords ? '調整座標' : '補上座標'}</span>
                  </button>
                )}
              </div>

              {!isReadOnly && editingCoordsItemId === String(selectedStation.item.id) && (
                <CoordinateEditorPanel
                  item={selectedStation.item}
                  field="gps"
                  isPicking={pickingItemId === String(selectedStation.item.id)}
                  disabledPick={isDrawingActive}
                  allDaySorted={allDaySorted}
                  dayChain={dayChain}
                  dayStart={activeDayStart}
                  otherDaysItems={otherDaysScheduleItems}
                  onStartPickOnMap={() => handleStartPickOnMap(selectedStation.item)}
                  onSaveCoords={(coords) =>
                    onUpdateItemLocation(String(selectedStation.item.id), coords)
                  }
                  onClose={() => setEditingCoordsItemId(null)}
                />
              )}
            </section>
          )}

          {/* 5. 當日已定位路線清單（出發點／各站／已定位交通卡統一節點鏈） */}
          <section ref={dailyStationListRef} aria-label="當日景點清單" className="space-y-2.5 scroll-mt-4">
            <h3 className="text-xs font-black text-[#6A5648] px-1">
              當日已定位路線（{dayChain.stationCount} 站＋{dayChain.transportCount} 項交通）
            </h3>

            {!activeDayStart && !isReadOnly && onUpdateDayMapStart && (
              <button
                type="button"
                onClick={handleOpenDayStartModal}
                className="w-full rounded-2xl border-2 border-dashed border-[#E0E5D5] hover:border-[#9DB8A3] bg-white/75 hover:bg-[#FFFDF6] px-3 py-2 flex items-center justify-between gap-2 text-xs font-bold text-[#6A5648] cursor-pointer transition-colors"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Home size={13} className="text-[#47634F]" />
                  <span>
                    {activeDayObj?.mapStart?.mode === 'none'
                      ? '已關閉當日出發點（僅地圖）'
                      : '設定當日出發點（僅地圖）'}
                  </span>
                </span>
                <span className="text-[11px] font-black text-[#47634F]">設定</span>
              </button>
            )}

            {dayChain.nodes.length === 0 ? (
              <div className="rounded-3xl border-2 border-dashed border-[#E0E5D5] bg-white/80 p-5 text-center text-xs font-bold text-[#6A5648]">
                目前此日期沒有已定位的站點或交通。
              </div>
            ) : (
              <div className="space-y-1">
                {dayChain.nodes.map((node) => {
                  const segAfter = getSegmentByFromId(dayChain, node.id);
                  const canDrawSeg =
                    segAfter !== null &&
                    (segAfter.fromKind === 'start'
                      ? Boolean(onUpdateDayMapStart)
                      : Boolean(onUpdateItemRoute));
                  const isDrawingThisSeg = Boolean(
                    segAfter &&
                      drawingSegment?.fromId === segAfter.fromId &&
                      drawingSegment?.toId === segAfter.toId
                  );

                  if (node.kind === 'start') {
                    return (
                      <React.Fragment key={node.id}>
                        <div
                          id="map-start-card"
                          className="rounded-2xl border-2 bg-[#FFFDF6] p-3 scroll-mt-6"
                          style={{ borderColor: activeDayColor }}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => jumpToDailyMap(node.coords)}
                              className="flex items-start gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                              title="跳轉到地圖上的出發點"
                            >
                              <span
                                className="w-7 h-7 rounded-full bg-white border-2 flex items-center justify-center shrink-0 mt-0.5"
                                style={{ borderColor: activeDayColor, color: activeDayColor }}
                              >
                                {node.start.source === 'custom' ? (
                                  <Flag size={13} strokeWidth={2.5} />
                                ) : (
                                  <Home size={13} strokeWidth={2.5} />
                                )}
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                                  <span
                                    className="text-[10px] font-black px-2 py-0.5 rounded-full border text-white"
                                    style={{ backgroundColor: activeDayColor, borderColor: activeDayColor }}
                                  >
                                    出發
                                  </span>
                                  <span className="text-[10px] font-black px-2 py-0.5 rounded-full border bg-[#FAF5EA] text-[#6A5648] border-[#E0E5D5]">
                                    {node.start.source === 'auto-stay'
                                      ? '自動住宿'
                                      : node.start.source === 'stay'
                                      ? '指定住宿'
                                      : '自訂地點'}
                                  </span>
                                  <span className="text-[10px] font-bold text-[#6A5648]">僅地圖</span>
                                </div>
                                <p className="text-sm font-black text-[#4A3024] break-words">
                                  {node.title}
                                </p>
                                {node.subtitle && (
                                  <p className="text-[11px] font-bold text-[#6A5648] break-words mt-0.5">
                                    {node.subtitle}
                                  </p>
                                )}
                              </div>
                            </button>
                            {!isReadOnly && onUpdateDayMapStart && (
                              <button
                                type="button"
                                onClick={handleOpenDayStartModal}
                                className="min-h-[30px] px-2.5 py-1 rounded-xl bg-white border border-[#E0E5D5] hover:border-[#9DB8A3] text-[11px] font-black text-[#4A3024] shrink-0 cursor-pointer transition-colors"
                              >
                                變更
                              </button>
                            )}
                          </div>
                        </div>

                        {segAfter && (
                          <SegmentActionsRow
                            seg={segAfter}
                            isReadOnly={isReadOnly}
                            canDraw={canDrawSeg}
                            isDrawingThis={isDrawingThisSeg}
                            isSavingRoute={isSavingRoute}
                            isRestoringStraight={isRestoringStraight}
                            onStartDraw={handleStartDrawingChainSegment}
                            onRequestRestoreStraight={handleRequestRestoreStraight}
                          />
                        )}
                      </React.Fragment>
                    );
                  }

                  if (node.kind === 'transport') {
                    const firstLeg = node.item.transitDetails?.legs?.[0];
                    const routeLabel =
                      node.item.type === 'flight'
                        ? [node.item.flightDetails?.departureAirport, node.item.flightDetails?.arrivalAirport]
                            .filter(Boolean)
                            .join(' → ')
                        : firstLeg && (firstLeg.fromStation || firstLeg.toStation)
                          ? [firstLeg.fromStation, firstLeg.toStation].filter(Boolean).join(' → ')
                          : '';
                    return (
                      <React.Fragment key={node.id}>
                        <button
                          id={`map-chain-card-${node.id}`}
                          type="button"
                          onClick={() => jumpToDailyMap(node.coords)}
                          title="跳轉到地圖上的交通節點"
                          className="w-full text-left rounded-2xl border-2 border-[#C6E0F4] hover:border-[#3B82A6] bg-[#EEF6FC]/85 px-3 py-2 transition-colors cursor-pointer scroll-mt-6"
                        >
                          <div className="flex items-start gap-2.5">
                            <span
                              className="w-7 h-7 rounded-xl bg-[#3B82A6] text-white text-xs flex items-center justify-center shrink-0 mt-0.5"
                              aria-hidden="true"
                            >
                              {node.item.type === 'flight' ? (
                                <Plane size={13} strokeWidth={2.5} />
                              ) : (
                                node.transitInfo.emoji
                              )}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                                {node.item.time && (
                                  <span className="text-[11px] font-black text-[#1E5278] tabular-nums">
                                    {node.item.time}
                                  </span>
                                )}
                                <span className="text-[10px] font-black px-2 py-0.5 rounded-full border border-[#A7D0EC] bg-white text-[#1E5278]">
                                  {node.transitInfo.label}
                                </span>
                                {(node.hasPairedEndpoint || node.endpoint === 'end') && (
                                  <span className="text-[10px] font-black px-1.5 py-0.5 rounded-full bg-[#1E5278] text-white">
                                    {node.endpoint === 'start' ? '起點 A' : '終點 B'}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs font-black text-[#4A3024] break-words">
                                {node.title}
                              </p>
                              {routeLabel && (
                                <p className="text-[10px] font-bold text-[#1E5278] break-words mt-0.5">
                                  {routeLabel}
                                </p>
                              )}
                            </div>
                          </div>
                        </button>

                        {segAfter && (
                          <SegmentActionsRow
                            seg={segAfter}
                            isReadOnly={isReadOnly}
                            canDraw={canDrawSeg}
                            isDrawingThis={isDrawingThisSeg}
                            isSavingRoute={isSavingRoute}
                            isRestoringStraight={isRestoringStraight}
                            onStartDraw={handleStartDrawingChainSegment}
                            onRequestRestoreStraight={handleRequestRestoreStraight}
                          />
                        )}
                      </React.Fragment>
                    );
                  }

                  // Station node (spot / food / stay)
                  const stationEntry: LocatedDayStation = {
                    item: node.item,
                    dayNumber: node.dayNumber,
                    coords: node.coords,
                  };
                  const isSelected = String(selectedStationId) === node.id;
                  const meta = getCategoryBadgeMeta(node.item.type);
                  return (
                    <React.Fragment key={node.id}>
                      <button
                        id={`map-station-card-${node.id}`}
                        type="button"
                        onClick={(e) => handleStationCardClick(stationEntry, e)}
                        onDoubleClick={() => handleStationCardDoubleClick(stationEntry)}
                        title="點選兩下可跳轉至地圖查看"
                        className={`w-full text-left rounded-2xl border-2 p-3 transition-all cursor-pointer scroll-mt-6 touch-manipulation ${
                          isSelected
                            ? 'bg-[#FFFDF6] border-[#4A3024] shadow-hard-sm'
                            : 'bg-white border-[#E0E5D5] hover:border-[#9DB8A3]'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <span
                            className="w-7 h-7 rounded-full text-white text-xs font-black flex items-center justify-center shrink-0 mt-0.5 tabular-nums"
                            style={{
                              backgroundColor: isSelected ? '#4A3024' : activeDayColor,
                            }}
                          >
                            {node.dayNumber}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                              {node.item.time && (
                                <span className="text-[11px] font-black text-[#47634F] tabular-nums">
                                  {node.item.time}
                                </span>
                              )}
                              <span
                                className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${meta.bgClass}`}
                              >
                                {meta.label}
                              </span>
                            </div>
                            <p className="text-sm font-black text-[#4A3024] break-words">
                              {node.title}
                            </p>
                            {node.item.location && node.item.location !== '未指定地點' && (
                              <p className="text-[11px] font-bold text-[#6A5648] break-words mt-0.5">
                                {node.item.location}
                              </p>
                            )}
                          </div>
                        </div>
                      </button>

                      {segAfter && (
                        <SegmentActionsRow
                          seg={segAfter}
                          isReadOnly={isReadOnly}
                          canDraw={canDrawSeg}
                          isDrawingThis={isDrawingThisSeg}
                          isSavingRoute={isSavingRoute}
                          isRestoringStraight={isRestoringStraight}
                          onStartDraw={handleStartDrawingChainSegment}
                          onRequestRestoreStraight={handleRequestRestoreStraight}
                        />
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            )}
          </section>

          {/* 當日交通項目（串聯站點連線樣式與車程計算） */}
          {dayTransitItems.length > 0 && (
            <section
              aria-label="當日交通項目"
              className="rounded-3xl border-2 border-[#A7D0EC] bg-[#EEF6FC]/70 p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-black text-[#1E5278] flex items-center gap-1.5">
                  <Train size={14} strokeWidth={2.5} />
                  <span>當日交通（{dayTransitItems.length}）</span>
                </h3>
              </div>

              <div className="space-y-2">
                {dayTransitItems.map((item) => {
                  const id = String(item.id);
                  const transitInfo = resolveSegmentTransit([item]);
                  const coords = getValidItemCoords(item);
                  const endCoords = getValidItemEndCoords(item);
                  const isEditingStartCoords = editingCoordsItemId === id && editingCoordsField === 'gps';
                  const isEditingEndCoords = editingCoordsItemId === id && editingCoordsField === 'gpsEnd';
                  const segOut = coords ? getSegmentByFromId(dayChain, id) : null;
                  const segIn = coords ? getIncomingSegmentByToId(dayChain, id) : null;
                  const isInChain = coords ? getChainNodeById(dayChain, id) !== null : false;
                  const disabledReason = !coords
                    ? '補上起點 A 座標後才能畫線'
                    : isInChain && !segOut
                      ? '這是今天的最後一個節點，沒有下一段'
                      : !isInChain
                        ? '尚未加入當日路線節點'
                        : null;
                  const firstLeg = item.transitDetails?.legs?.[0];
                  const routeLabel =
                    item.type === 'flight'
                      ? [item.flightDetails?.departureAirport, item.flightDetails?.arrivalAirport]
                          .filter(Boolean)
                          .join(' → ')
                      : firstLeg && (firstLeg.fromStation || firstLeg.toStation)
                        ? [firstLeg.fromStation, firstLeg.toStation].filter(Boolean).join(' → ')
                        : item.carRental?.hasRental &&
                            (item.carRental.company || item.carRental.carModel)
                          ? [item.carRental.company, item.carRental.carModel]
                              .filter(Boolean)
                              .join(' → ')
                          : '';
                  return (
                    <div
                      key={id}
                      id={`map-transit-card-${id}`}
                      className="rounded-2xl border border-[#C6E0F4] bg-white px-3 py-2.5 space-y-2 scroll-mt-6"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-[#EEF6FC] text-[#1E5278] border border-[#A7D0EC] inline-flex items-center gap-1">
                            {item.type === 'flight' ? (
                              <Plane size={10} />
                            ) : (
                              <span aria-hidden="true">{transitInfo.emoji}</span>
                            )}
                            <span>{transitInfo.label}</span>
                          </span>
                          {item.time && (
                            <span className="text-[11px] font-black text-[#1E5278] tabular-nums">
                              {item.time}
                            </span>
                          )}
                        </div>
                        {transitInfo.explicitMinutes !== null && (
                          <span className="text-[11px] font-bold text-[#6A5648] tabular-nums">
                            {formatTravelDuration(transitInfo.explicitMinutes, false)}
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-black text-[#4A3024] break-words">{item.title}</p>
                      {routeLabel && (
                        <p className="text-[11px] font-bold text-[#1E5278] break-words">
                          {routeLabel}
                        </p>
                      )}

                      {/* Point A & Point B coordinate rows */}
                      <div className="space-y-1.5 rounded-xl bg-[#F5FAFE] border border-[#D8EAF8] p-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="min-w-0 flex-1">
                            <span className="inline-block text-[10px] font-black px-1.5 py-0.5 rounded bg-[#1E5278] text-white mr-1.5">
                              起點 A
                            </span>
                            <span className="text-[11px] font-bold text-[#6A5648] tabular-nums">
                              {coords ? `${coords.latStr}, ${coords.lngStr}` : '尚未設定座標'}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 flex-wrap shrink-0">
                            {coords && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => jumpToDailyMap(coords)}
                                  className="px-2 py-0.5 rounded-lg bg-white border border-[#A7D0EC] text-[10px] font-black text-[#1E5278] hover:bg-[#DFEFFB] cursor-pointer"
                                >
                                  查看
                                </button>
                                <a
                                  href={buildGoogleMapsPlaceUrl(coords.latStr, coords.lngStr)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2 py-0.5 rounded-lg bg-white border border-[#E0E5D5] text-[10px] font-black text-[#4A3024] hover:border-[#9DB8A3]"
                                >
                                  Maps
                                </a>
                              </>
                            )}
                            {!isReadOnly && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (isEditingStartCoords) {
                                    setEditingCoordsItemId(null);
                                  } else {
                                    setEditingCoordsItemId(id);
                                    setEditingCoordsField('gps');
                                  }
                                }}
                                className="px-2 py-0.5 rounded-lg bg-[#FAF5EA] border border-[#E0E5D5] hover:border-[#9DB8A3] text-[10px] font-black text-[#6A5648] cursor-pointer inline-flex items-center gap-0.5"
                              >
                                <Edit3 size={10} />
                                <span>{coords ? '編輯 A' : '補上 A'}</span>
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 flex-wrap pt-1.5 border-t border-dashed border-[#D8EAF8]">
                          <div className="min-w-0 flex-1">
                            <span className="inline-block text-[10px] font-black px-1.5 py-0.5 rounded bg-[#3B82A6] text-white mr-1.5">
                              終點 B
                            </span>
                            <span className="text-[11px] font-bold text-[#6A5648] tabular-nums">
                              {endCoords ? `${endCoords.latStr}, ${endCoords.lngStr}` : '未設定（會連到下一張卡片）'}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 flex-wrap shrink-0">
                            {endCoords && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => jumpToDailyMap(endCoords)}
                                  className="px-2 py-0.5 rounded-lg bg-white border border-[#A7D0EC] text-[10px] font-black text-[#1E5278] hover:bg-[#DFEFFB] cursor-pointer"
                                >
                                  查看
                                </button>
                                <a
                                  href={buildGoogleMapsPlaceUrl(endCoords.latStr, endCoords.lngStr)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2 py-0.5 rounded-lg bg-white border border-[#E0E5D5] text-[10px] font-black text-[#4A3024] hover:border-[#9DB8A3]"
                                >
                                  Maps
                                </a>
                              </>
                            )}
                            {!isReadOnly && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (isEditingEndCoords) {
                                    setEditingCoordsItemId(null);
                                  } else {
                                    setEditingCoordsItemId(id);
                                    setEditingCoordsField('gpsEnd');
                                  }
                                }}
                                className="px-2 py-0.5 rounded-lg bg-[#FAF5EA] border border-[#E0E5D5] hover:border-[#9DB8A3] text-[10px] font-black text-[#6A5648] cursor-pointer inline-flex items-center gap-0.5"
                              >
                                <Edit3 size={10} />
                                <span>{endCoords ? '編輯 B' : '補上 B'}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      {segIn && (
                        <p className="text-[11px] font-bold text-[#6A5648] tabular-nums">
                          從上一節點（{segIn.fromLabel}）到此：
                          {segIn.hasCustomRoute
                            ? `約 ${segIn.distanceKm.toFixed(1)} km（依手繪路線）`
                            : formatStraightDistanceLabel(segIn.distanceKm)}
                        </p>
                      )}
                      {item.notes && item.notes.trim() && (
                        <p className="text-[11px] font-bold text-[#6A5648] break-words">
                          {item.notes}
                        </p>
                      )}

                      {segOut && (segOut.hasCustomRoute || segOut.isExplicitlyConnected) && (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-[#E4EDE5] text-[#47634F] border border-[#9DB8A3]">
                            {segOut.hasCustomRoute
                              ? `已手繪路線（${segOut.segmentLabel}）`
                              : `已連線直線（${segOut.segmentLabel}）`}
                          </span>
                        </div>
                      )}
                      {segOut?.hasStaleRoute && (
                        <p className="text-[10px] font-bold text-[#7A4E00] bg-[#FFF3D6] border border-[#EAD098] rounded-xl px-2.5 py-1 leading-snug">
                          {segOut.staleRouteReason === 'transport-inserted'
                            ? '這段原本有手繪路線，因為中間加入了交通節點需重新畫'
                            : '這段原本有手繪路線，因節點順序變更需重新畫'}
                        </p>
                      )}
                      {!isReadOnly && disabledReason && (
                        <p className="text-[10px] font-bold text-[#6A5648] leading-snug">
                          {disabledReason}
                        </p>
                      )}

                      {!isReadOnly && (
                        <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                          {segOut && onUpdateItemRoute ? (
                            <>
                              <button
                                type="button"
                                disabled={isSavingRoute}
                                onClick={() => handleStartDrawingChainSegment(segOut)}
                                className={`min-h-[32px] px-2.5 py-1 rounded-xl border text-[11px] font-black inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50 ${
                                  drawingSegment?.fromId === segOut.fromId &&
                                  drawingSegment?.toId === segOut.toId
                                    ? 'bg-[#47634F] text-white border-[#47634F]'
                                    : 'bg-[#FFFDF6] text-[#47634F] border-[#9DB8A3] hover:bg-[#E4EDE5]'
                                }`}
                              >
                                <svg viewBox="0 0 16 16" className="w-3 h-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                  <circle cx="3.5" cy="12" r="1.5" />
                                  <circle cx="12.5" cy="4" r="1.5" />
                                  <path d="M5 11.2C7.5 10 6 5.5 11 4.5" />
                                </svg>
                                <span>
                                  {segOut.hasCustomRoute || segOut.isExplicitlyConnected
                                    ? coords && endCoords
                                      ? '編輯 A → B'
                                      : '編輯路線'
                                    : coords && endCoords
                                      ? '畫出 A → B 路線'
                                      : '畫出路線'}
                                </span>
                              </button>
                              {(segOut.hasCustomRoute || segOut.isExplicitlyConnected) && (
                                <button
                                  type="button"
                                  disabled={isSavingRoute || isRestoringStraight}
                                  onClick={() => handleRequestRestoreStraight(segOut)}
                                  className="min-h-[32px] px-2.5 py-1 rounded-xl border border-[#E0E5D5] bg-white hover:bg-[#FAF5EA] text-[11px] font-black text-[#6A5648] cursor-pointer transition-colors disabled:opacity-50"
                                >
                                  清除路線
                                </button>
                              )}
                            </>
                          ) : (
                            <button
                              type="button"
                              disabled
                              title={disabledReason || '無法畫出路線'}
                              className="min-h-[32px] px-2.5 py-1 rounded-xl border border-[#E0E5D5] bg-[#FAF8F2] text-[11px] font-black text-[#9A8B7E] inline-flex items-center gap-1 cursor-not-allowed opacity-80"
                            >
                              <svg viewBox="0 0 16 16" className="w-3 h-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <circle cx="3.5" cy="12" r="1.5" />
                                <circle cx="12.5" cy="4" r="1.5" />
                                <path d="M5 11.2C7.5 10 6 5.5 11 4.5" />
                              </svg>
                              <span>畫出路線</span>
                            </button>
                          )}
                        </div>
                      )}

                      {!isReadOnly && isEditingStartCoords && (
                        <CoordinateEditorPanel
                          item={item}
                          field="gps"
                          initialCoords={item.gps || null}
                          heading="編輯起點 A 座標"
                          isPicking={pickingItemId === id && pickingItemField === 'gps'}
                          disabledPick={isDrawingActive}
                          allDaySorted={allDaySorted}
                          dayChain={dayChain}
                          dayStart={activeDayStart}
                          otherDaysItems={otherDaysScheduleItems}
                          onStartPickOnMap={() => handleStartPickOnMap(item, 'gps')}
                          onSaveCoords={(nextCoords) => onUpdateItemLocation(id, nextCoords, 'gps')}
                          onSaveFieldCoords={(targetField, nextCoords) =>
                            onUpdateItemLocation(id, nextCoords, targetField)
                          }
                          onClose={() => setEditingCoordsItemId(null)}
                        />
                      )}
                      {!isReadOnly && isEditingEndCoords && (
                        <CoordinateEditorPanel
                          item={item}
                          field="gpsEnd"
                          initialCoords={item.gpsEnd || null}
                          heading="編輯終點 B 座標"
                          isPicking={pickingItemId === id && pickingItemField === 'gpsEnd'}
                          disabledPick={isDrawingActive}
                          allDaySorted={allDaySorted}
                          dayChain={dayChain}
                          dayStart={activeDayStart}
                          otherDaysItems={otherDaysScheduleItems}
                          onStartPickOnMap={() => handleStartPickOnMap(item, 'gpsEnd')}
                          onSaveCoords={(nextCoords) => onUpdateItemLocation(id, nextCoords, 'gpsEnd')}
                          onSaveFieldCoords={(targetField, nextCoords) =>
                            onUpdateItemLocation(id, nextCoords, targetField)
                          }
                          onClose={() => setEditingCoordsItemId(null)}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* 尚未定位區 (Unlocated Stations) */}
          {unlocatedStations.length > 0 && (
            <section
              aria-label="尚未定位景點"
              className="rounded-3xl border-2 border-dashed border-[#E0E5D5] bg-[#FAF5EA]/85 p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-black text-[#4A3024] flex items-center gap-1.5">
                  <MapPin size={14} className="text-[#D97757]" />
                  <span>尚未定位（{unlocatedStations.length}）</span>
                </h3>
                {isReadOnly && (
                  <span className="text-[10px] font-bold text-[#8A2A2A]">
                    唯讀模式不可編輯座標
                  </span>
                )}
              </div>

              <div className="space-y-2">
                {unlocatedStations.map((entry) => {
                  const id = String(entry.item.id);
                  const isExpanded = expandedUnlocatedId === id;
                  const meta = getCategoryBadgeMeta(entry.item.type);
                  return (
                    <div
                      key={id}
                      className="rounded-2xl border border-[#E0E5D5] bg-[#FFFDF6] p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-[#EFE9DA] text-[#6A5648]">
                              第 {entry.dayNumber} 站
                            </span>
                            {entry.item.time && (
                              <span className="text-[11px] font-black text-[#47634F] tabular-nums">
                                {entry.item.time}
                              </span>
                            )}
                            <span
                              className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${meta.bgClass}`}
                            >
                              {meta.label}
                            </span>
                          </div>
                          <p className="text-sm font-black text-[#4A3024] break-words">
                            {entry.item.title}
                          </p>
                          {entry.item.location && entry.item.location !== '未指定地點' && (
                            <p className="text-[11px] font-bold text-[#6A5648] break-words mt-0.5">
                              {entry.item.location}
                            </p>
                          )}
                        </div>

                        {!isReadOnly && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedUnlocatedId((prev) => (prev === id ? null : id))
                            }
                            className="min-h-[36px] px-2.5 py-1 rounded-xl bg-[#E4EDE5] text-[#47634F] text-xs font-black hover:bg-[#D5E3D7] cursor-pointer shrink-0"
                          >
                            {isExpanded ? '收合' : '補座標'}
                          </button>
                        )}
                      </div>

                      {!isReadOnly && isExpanded && (
                        <CoordinateEditorPanel
                          item={entry.item}
                          field="gps"
                          isPicking={pickingItemId === id}
                          disabledPick={isDrawingActive}
                          allDaySorted={allDaySorted}
                          dayChain={dayChain}
                          dayStart={activeDayStart}
                          otherDaysItems={otherDaysScheduleItems}
                          onStartPickOnMap={() => handleStartPickOnMap(entry.item)}
                          onSaveCoords={(coords) => onUpdateItemLocation(id, coords)}
                          onClose={() => setExpandedUnlocatedId(null)}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Collapsible backup items section (default collapsed, excluded from routes & numbering) */}
          {allDayBackupItems.length > 0 && (
            <details className="rounded-2xl border-2 border-dashed border-[#A23A52]/40 bg-[#FFFDFB] overflow-hidden">
              <summary className="px-3.5 py-2.5 text-xs font-black text-[#A23A52] cursor-pointer flex items-center justify-between gap-2 select-none hover:bg-[#FDF4F6]/80">
                <span>備案（{allDayBackupItems.length}）</span>
                <span className="text-[10px] font-bold text-[#6A5648]">
                  不計入路線與站序
                </span>
              </summary>
              <div className="px-3 pb-3 pt-1 space-y-2 border-t border-dashed border-[#A23A52]/30">
                {allDayBackupItems.map((backupItem) => {
                  const id = String(backupItem.id);
                  const coords = getValidItemCoords(backupItem);
                  const isExpanded = expandedBackupCoordsId === id;
                  const reasonLabel = getBackupLabel(backupItem);
                  return (
                    <div
                      key={id}
                      className="rounded-2xl border border-[#E6E0D2] bg-white p-3 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2 flex-wrap">
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="tm-backup-cost-tag">
                              {reasonLabel}
                            </span>
                            {backupItem.time && (
                              <span className="text-[11px] font-bold text-[#6A5648] tabular-nums">
                                {backupItem.time}
                              </span>
                            )}
                          </div>
                          <p className="text-sm font-black text-cocoa break-words">
                            {backupItem.title}
                          </p>
                          {backupItem.location && backupItem.location !== '未指定地點' && (
                            <p className="text-[11px] font-bold text-[#6A5648] break-words">
                              {backupItem.location}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                          {coords && (
                            <button
                              type="button"
                              onClick={() => {
                                if (!showBackupPins) setShowBackupPins(true);
                                jumpToDailyMap(coords);
                                setTimeout(() => {
                                  dailyBackupMarkerByIdRef.current.get(id)?.openPopup();
                                }, 80);
                              }}
                              className="min-h-[34px] px-2.5 py-1 rounded-xl border border-[#A23A52]/40 bg-[#FDF4F6] text-[#A23A52] text-xs font-black hover:bg-[#F9E6EB] cursor-pointer"
                            >
                              在地圖查看
                            </button>
                          )}
                          {!isReadOnly && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedBackupCoordsId((prev) => (prev === id ? null : id))
                              }
                              className="min-h-[34px] px-2.5 py-1 rounded-xl border border-[#E6E0D2] bg-white text-cocoa text-xs font-black hover:bg-[#FAF8F2] cursor-pointer"
                            >
                              {isExpanded ? '收合' : coords ? '調整座標' : '補座標'}
                            </button>
                          )}
                        </div>
                      </div>
                      {!isReadOnly && isExpanded && (
                        <CoordinateEditorPanel
                          item={backupItem}
                          field="gps"
                          isPicking={pickingItemId === id}
                          disabledPick={isDrawingActive}
                          allDaySorted={allDaySorted}
                          dayChain={dayChain}
                          dayStart={activeDayStart}
                          otherDaysItems={otherDaysScheduleItems}
                          onStartPickOnMap={() => handleStartPickOnMap(backupItem)}
                          onSaveCoords={(nextCoords) => onUpdateItemLocation(id, nextCoords)}
                          onClose={() => setExpandedBackupCoordsId(null)}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </details>
          )}
        </div>
      </div>

      {/* In-app confirm modal for 恢復直線 */}
      {pendingRestoreStraight &&
        (() => {
          const modalNode = (
            <div
              className="fixed inset-0 bg-cocoa/60 backdrop-blur-sm z-[70] flex items-center justify-center p-4 animate-fade-in"
              onClick={() => {
                if (!isRestoringStraight) setPendingRestoreStraight(null);
              }}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="restore-straight-title"
                className="bg-[#FAF8F2] w-full max-w-sm rounded-[2.5rem] p-6 shadow-2xl border-4 border-beige-dark flex flex-col justify-between overflow-hidden animate-scale-in my-auto"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex justify-between items-center pb-3 border-b-2 border-beige-dark flex-shrink-0">
                  <h3 id="restore-straight-title" className="text-xl font-black text-cocoa">
                    {pendingRestoreStraight.isTransport ? '清除手繪路線' : '恢復直線路線'}
                  </h3>
                  <button
                    type="button"
                    disabled={isRestoringStraight}
                    onClick={() => setPendingRestoreStraight(null)}
                    aria-label="關閉確認視窗"
                    className="p-2 bg-white rounded-full text-gray-400 hover:text-cocoa border border-beige-dark shadow-sm transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="my-auto py-5 text-center space-y-2">
                  <h4 className="text-lg font-black text-cocoa">
                    {pendingRestoreStraight.isTransport ? '確定要清除這段路線？' : '確定要恢復為直線？'}
                  </h4>
                  <p className="text-[#6A5648] font-bold text-sm leading-relaxed">
                    將會清除 <span className="text-[#47634F] font-black">{pendingRestoreStraight.label}</span> 的手繪路線節點{pendingRestoreStraight.isTransport ? '，清除後不會自動畫直線。' : '。'}
                  </p>
                  {restoreStraightError && (
                    <p
                      role="alert"
                      className="text-xs font-bold text-[#8A2A2A] bg-[#FBF2F2] border border-[#E5B8B8] rounded-xl px-3 py-2"
                    >
                      {restoreStraightError}
                    </p>
                  )}
                </div>

                <div className="flex gap-3 pt-3 border-t-2 border-beige-dark mt-auto flex-shrink-0">
                  <button
                    type="button"
                    disabled={isRestoringStraight}
                    onClick={() => setPendingRestoreStraight(null)}
                    className="flex-1 min-h-[44px] py-3 rounded-2xl font-bold text-gray-500 bg-white border-2 border-beige-dark hover:bg-gray-50 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    disabled={isRestoringStraight}
                    onClick={handleConfirmRestoreStraight}
                    className="flex-1 min-h-[44px] py-3 rounded-2xl font-black text-white bg-[#47634F] hover:bg-[#3A5241] shadow-hard-sm border-2 border-[#3A5241] active:translate-y-1 active:shadow-none transition-all cursor-pointer disabled:opacity-50"
                  >
                    {isRestoringStraight
                      ? pendingRestoreStraight.isTransport
                        ? '清除中...'
                        : '恢復中...'
                      : pendingRestoreStraight.isTransport
                      ? '確認清除'
                      : '確認恢復'}
                  </button>
                </div>
              </div>
            </div>
          );
          return typeof document !== 'undefined'
            ? createPortal(modalNode, document.body)
            : modalNode;
        })()}

      {/* Day map-only start point configuration modal */}
      <DayStartModal
        isOpen={isDayStartModalOpen}
        date={activeDateStr}
        dayLabel={`Day ${activeDayBlock?.dateEntry.dayNum || 1} · ${activeDayBlock?.dateEntry.monthDay || activeDateStr}`}
        currentMapStart={activeDayObj?.mapStart}
        allDates={dates.map((d) => ({
          date: d.date,
          dayNum: d.dayNum,
          monthDay: d.monthDay,
          location: d.location,
        }))}
        scheduleItems={scheduleItems}
        isReadOnly={isReadOnly}
        draft={dayStartDraft}
        onChangeDraft={setDayStartDraft}
        onRequestPickOnMap={handleRequestPickForStart}
        onSave={async (next, applyToDates) => {
          if (!onUpdateDayMapStart) return;
          await onUpdateDayMapStart(activeDateStr, next, applyToDates);
        }}
        onClose={() => setIsDayStartModalOpen(false)}
      />

      {/* Overview Map Fullscreen Shell */}
      <MapFullscreenShell
        isOpen={isOverviewFullscreen && isOverviewExpanded}
        ariaLabel="全程總覽地圖全螢幕"
        mapContainerRef={overviewMapContainerRef}
        mapInstanceRef={overviewMapRef}
        originalParentRef={overviewMapSlotRef}
        onProgrammaticMove={runOverviewProgrammaticMove}
        onClose={closeMapFullscreen}
        onResetView={handleResetOverviewView}
        drawerLabel="圖層"
        drawerIcon={<Layers size={16} strokeWidth={2.5} />}
        drawerOpen={isOverviewFullscreen && fullscreenState.drawerOpen}
        onToggleDrawer={() => dispatchFullscreen({ type: 'TOGGLE_DRAWER' })}
        onCloseDrawer={() => dispatchFullscreen({ type: 'SET_DRAWER', open: false })}
        restoreFocusRef={overviewFullscreenBtnRef}
        osmAttributionUrl={OSM_COPYRIGHT_URL}
        bottomCard={
          overviewStationDetail ? (
            <div className="rounded-2xl border-2 border-[#4A3024] bg-[#FFFDF6]/96 p-3 shadow-lg flex items-center justify-between gap-2.5">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                  <span
                    className="text-[10px] font-black text-white px-2 py-0.5 rounded-full"
                    style={{ backgroundColor: overviewStationDetail.dayColor }}
                  >
                    Day {overviewStationDetail.dayNum} · 第 {overviewStationDetail.dayNumber} 站
                  </span>
                </div>
                <p className="text-xs sm:text-sm font-black text-[#4A3024] truncate">
                  {overviewStationDetail.item.title}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleJumpFromOverview}
                  className="min-h-[44px] px-3 rounded-xl bg-[#47634F] text-white text-xs font-black hover:bg-[#3A5241] cursor-pointer whitespace-nowrap"
                >
                  跳到該日
                </button>
                <button
                  type="button"
                  onClick={() => setOverviewSelected(null)}
                  aria-label="關閉總覽資訊"
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-white border border-[#E0E5D5] text-[#6A5648] flex items-center justify-center hover:bg-[#FAF5EA] cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
          ) : undefined
        }
      >
        <OverviewLayerFilter
          layout="vertical"
          days={overviewFilterDays}
          hiddenDates={hiddenDates}
          focusDate={focusDate}
          selectedDate={selectedDate}
          onToggleDate={handleToggleOverviewDate}
          onToggleColorGroup={handleToggleOverviewColorGroup}
          onShowAll={handleShowAllOverview}
          onHideAll={handleHideAllOverview}
          onShowOnly={handleShowOnlyOverview}
          onToggleFocus={handleToggleFocusOverview}
        />
      </MapFullscreenShell>

      {/* Daily Map Fullscreen Shell */}
      <MapFullscreenShell
        isOpen={isDailyFullscreen}
        ariaLabel="當日地圖全螢幕"
        mapContainerRef={dailyMapContainerRef}
        mapInstanceRef={dailyMapRef}
        originalParentRef={dailyMapSlotRef}
        onProgrammaticMove={runDailyProgrammaticMove}
        onClose={closeMapFullscreen}
        onResetView={handleResetDailyView}
        drawerLabel="清單"
        drawerOpen={isDailyFullscreen && fullscreenState.drawerOpen}
        onToggleDrawer={() => dispatchFullscreen({ type: 'TOGGLE_DRAWER' })}
        onCloseDrawer={() => dispatchFullscreen({ type: 'SET_DRAWER', open: false })}
        isDrawingActive={isDrawingActive}
        hasBlockingModal={Boolean(pendingRestoreStraight || isDayStartModalOpen)}
        restoreFocusRef={dailyFullscreenBtnRef}
        osmAttributionUrl={OSM_COPYRIGHT_URL}
        topCenter={(() => {
          const curIdx = dates.findIndex((d) => d.date === activeDateStr);
          const hasPrev = curIdx > 0;
          const hasNext = curIdx >= 0 && curIdx < dates.length - 1;
          const curEntry = curIdx >= 0 ? dates[curIdx] : activeDayBlock?.dateEntry;
          return (
            <div className="inline-flex items-center rounded-2xl bg-[#FFFDF6]/94 border-2 border-[#4A3024] shadow-md overflow-hidden">
              <button
                type="button"
                disabled={!hasPrev}
                onClick={() => {
                  if (hasPrev) onSelectDate(dates[curIdx - 1].date);
                }}
                aria-label="切換到前一天"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#4A3024] hover:bg-[#E4EDE5] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronLeft size={18} strokeWidth={2.5} />
              </button>
              <span className="px-1.5 text-xs font-black text-[#4A3024] tabular-nums whitespace-nowrap">
                Day {curEntry?.dayNum || 1} · {curEntry?.monthDay || activeDateStr}
              </span>
              <button
                type="button"
                disabled={!hasNext}
                onClick={() => {
                  if (hasNext) onSelectDate(dates[curIdx + 1].date);
                }}
                aria-label="切換到後一天"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#4A3024] hover:bg-[#E4EDE5] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronRight size={18} strokeWidth={2.5} />
              </button>
            </div>
          );
        })()}
        topBanner={
          isDrawingActive && drawingSegment ? (
            <DrawInstructionBar
              compact
              fromLabel={drawingSegment.fromLabel}
              toLabel={drawingSegment.toLabel}
              dayColor={drawingSegment.dayColor}
              isTransport={drawingSegment.isTransport}
              draftPointCount={draftPointCount}
              drawLimitWarning={drawLimitWarning}
            />
          ) : undefined
        }
        bottomBar={
          isDrawingActive && drawingSegment ? (
            <DrawToolbar
              compact
              draftPointCount={draftPointCount}
              undoCount={undoCount}
              selectedNodeIndex={selectedNodeIndex}
              isSavingRoute={isSavingRoute}
              drawSaveError={drawSaveError}
              onUndo={handleDrawUndo}
              onDeleteSelected={handleDrawDeleteSelected}
              onClearAll={handleDrawClearAll}
              onCancel={cancelDrawingMode}
              onSave={handleDrawSave}
            />
          ) : isPickModeActive ? (
            <PickModeBar
              compact
              isPickingForStart={isPickingForStart}
              isPickingForNewStation={isPickingForNewStation}
              pickingItem={pickingItem}
              pickingItemField={pickingItemField}
              pickedCoords={pickedCoords}
              snappedInfo={snappedInfo}
              snapToPinEnabled={snapToPinEnabled}
              isConfirmingPick={isConfirmingPick}
              pickSaveError={pickSaveError}
              onUseRawCoords={(raw) => {
                setPickedCoords(raw);
                setSnappedInfo(null);
              }}
              onToggleSnap={() => {
                setSnapToPinEnabled((prev) => {
                  const next = !prev;
                  if (!next) setSnappedInfo(null);
                  return next;
                });
              }}
              onConfirm={handleConfirmPickedCoords}
              onCancel={() => {
                const reopenStart = isPickingForStart;
                setPickingItemId(null);
                setIsPickingForNewStation(false);
                setIsPickingForStart(false);
                setPickedCoords(null);
                setSnappedInfo(null);
                setPickSaveError(null);
                if (reopenStart) {
                  closeMapFullscreen();
                  setIsDayStartModalOpen(true);
                }
              }}
            />
          ) : undefined
        }
        bottomCard={
          !isDrawingActive && !isPickModeActive && selectedStation ? (
            <div className="rounded-2xl border-2 border-[#4A3024] bg-[#FFFDF6]/96 p-3 shadow-lg space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                    <span
                      className="text-[10px] font-black text-white px-2 py-0.5 rounded-full tabular-nums"
                      style={{ backgroundColor: activeDayColor }}
                    >
                      第 {selectedStation.dayNumber} 站
                    </span>
                    <span
                      className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${
                        getCategoryBadgeMeta(selectedStation.item.type).bgClass
                      }`}
                    >
                      {getCategoryBadgeMeta(selectedStation.item.type).label}
                    </span>
                    {selectedStation.item.time && (
                      <span className="text-[11px] font-black text-[#47634F] tabular-nums">
                        {selectedStation.item.time}
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-black text-[#4A3024] truncate">
                    {selectedStation.item.title}
                  </p>
                  {nextSegmentForSelected && (
                    <p className="text-[11px] font-bold text-[#6A5648] mt-0.5">
                      距下一站：{nextSegmentForSelected.estimate.label} ·{' '}
                      {nextSegmentForSelected.hasCustomRoute
                        ? `約 ${nextSegmentForSelected.distanceKm.toFixed(1)} km`
                        : formatStraightDistanceLabel(nextSegmentForSelected.distanceKm)}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedStationId(null)}
                  aria-label="關閉站點資訊"
                  className="min-w-[36px] min-h-[36px] rounded-xl bg-white border border-[#E0E5D5] text-[#6A5648] flex items-center justify-center hover:bg-[#FAF5EA] cursor-pointer shrink-0"
                >
                  <X size={15} />
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <a
                  href={buildGoogleMapsPlaceUrl(
                    selectedStation.coords,
                    selectedStation.item.title
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] flex-1 px-3 rounded-xl bg-[#47634F] text-white text-xs font-black inline-flex items-center justify-center gap-1.5 hover:bg-[#3A5241]"
                >
                  <Navigation size={14} strokeWidth={2.5} />
                  <span>導航</span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    const map = dailyMapRef.current;
                    if (!map) return;
                    dailyUserMovedRef.current = true;
                    map.setView(
                      [selectedStation.coords.lat, selectedStation.coords.lng],
                      Math.max(map.getZoom(), 16),
                      { animate: !getPrefersReducedMotion() }
                    );
                  }}
                  className="min-h-[44px] flex-1 px-3 rounded-xl bg-white border-2 border-[#E0E5D5] text-[#4A3024] text-xs font-black inline-flex items-center justify-center gap-1.5 hover:bg-[#E4EDE5] cursor-pointer"
                >
                  <Crosshair size={14} strokeWidth={2.5} />
                  <span>在地圖查看</span>
                </button>
              </div>
            </div>
          ) : undefined
        }
      >
        <DayChainCompactList
          dayChain={dayChain}
          dayColor={activeDayColor}
          selectedStationId={selectedStationId}
          isReadOnly={isReadOnly}
          canUpdateDayMapStart={Boolean(onUpdateDayMapStart)}
          canUpdateItemRoute={Boolean(onUpdateItemRoute)}
          drawingSegment={
            drawingSegment ? { fromId: drawingSegment.fromId, toId: drawingSegment.toId } : null
          }
          isSavingRoute={isSavingRoute}
          isRestoringStraight={isRestoringStraight}
          onSelectNode={(node) => {
            if (node.kind === 'station') {
              setSelectedStationId(node.id);
            }
            const map = dailyMapRef.current;
            if (map) {
              dailyUserMovedRef.current = true;
              map.setView(
                [node.coords.lat, node.coords.lng],
                Math.max(map.getZoom(), 15),
                { animate: !getPrefersReducedMotion() }
              );
            }
          }}
          onStartDraw={handleStartDrawingChainSegment}
          onRequestRestoreStraight={handleRequestRestoreStraight}
          onGoToFullList={() => {
            closeMapFullscreen();
            setTimeout(() => {
              dailyStationListRef.current?.scrollIntoView({
                behavior: getPrefersReducedMotion() ? 'auto' : 'smooth',
                block: 'start',
              });
            }, 140);
          }}
        />
      </MapFullscreenShell>
    </div>
  );
};

export default MapView;
