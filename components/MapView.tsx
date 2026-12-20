import React, { Component, ErrorInfo, ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
  Link2,
  MapPin,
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
} from '../src/utils/dayStart';
import {
  buildDayChain,
  DayChainNodeKind,
  DayChainSegment,
  getChainNodeById,
  getIncomingSegmentByToId,
  getSegmentByFromId,
  isTransportSegment,
  shouldRenderSegmentLine,
} from '../src/utils/dayChain';
import {
  createInitialDayStartDraft,
  DayStartModal,
  DayStartModalDraft,
} from './modals/DayStartModal';
import { MochiAvatar } from './MochiAvatar';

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
  onSelect: () => void;
}): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'mochi-map-start-pin-btn';
  btn.setAttribute('aria-label', options.ariaLabel);
  btn.title = options.ariaLabel;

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
  onSelect: () => void;
}): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'mochi-map-transit-pin-btn';
  btn.setAttribute('aria-label', options.ariaLabel);
  btn.title = options.ariaLabel;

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

interface RouteSegmentStripProps {
  seg: DayChainSegment;
  isReadOnly: boolean;
  canDraw: boolean;
  isDrawingThis: boolean;
  isSavingRoute: boolean;
  isRestoringStraight: boolean;
  onStartDraw: (seg: DayChainSegment) => void;
  onRequestRestoreStraight: (seg: DayChainSegment) => void;
}

const RouteSegmentStrip: React.FC<RouteSegmentStripProps> = ({
  seg,
  isReadOnly,
  canDraw,
  isDrawingThis,
  isSavingRoute,
  isRestoringStraight,
  onStartDraw,
  onRequestRestoreStraight,
}) => {
  const isTransportSeg = isTransportSegment(seg);
  const isUnlinkedTransport = isTransportSeg && !seg.hasCustomRoute;
  return (
  <div className="pl-6 pr-2 py-1.5 space-y-1.5 text-[11px] font-bold text-[#6A5648]">
    <div className="flex items-center justify-between gap-2 flex-wrap">
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <span
          aria-hidden="true"
          className={`h-5 w-0 border-l-2 shrink-0 ${
            isUnlinkedTransport
              ? 'border-dashed border-[#C7B8A5]'
              : seg.estimate.lineStyle === 'dashed'
              ? 'border-dashed border-[#3B82A6]'
              : 'border-solid border-[#47634F]'
          }`}
        />
        <span className="leading-snug break-words">
          {seg.estimate.emoji} {seg.estimate.label} ·{' '}
          {seg.hasCustomRoute
            ? `約 ${seg.distanceKm.toFixed(1)} km（依手繪路線）`
            : formatStraightDistanceLabel(seg.distanceKm)}{' '}
          ·{' '}
          {formatTravelDuration(seg.estimate.minutes, seg.estimate.isEstimated)}
          {isUnlinkedTransport && (
            <span className="ml-1 text-[#9A8B7E] font-bold">· 尚未連線</span>
          )}
        </span>
      </div>
      <div className="flex items-center gap-1.5 flex-wrap shrink-0">
        {!isReadOnly && canDraw && (
          <>
            <button
              type="button"
              disabled={isSavingRoute}
              onClick={() => onStartDraw(seg)}
              className={`px-2 py-1 rounded-lg border text-[11px] font-black inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50 ${
                isDrawingThis
                  ? 'bg-[#47634F] text-white border-[#47634F]'
                  : 'bg-[#FFFDF6] text-[#47634F] border-[#9DB8A3] hover:bg-[#E4EDE5]'
              }`}
            >
              <svg viewBox="0 0 16 16" className="w-3 h-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="3.5" cy="12" r="1.5" />
                <circle cx="12.5" cy="4" r="1.5" />
                <path d="M5 11.2C7.5 10 6 5.5 11 4.5" />
              </svg>
              <span>{seg.hasCustomRoute ? '編輯路線' : isTransportSeg ? '畫出路線' : '手繪路線'}</span>
            </button>
            {seg.hasCustomRoute && (
              <button
                type="button"
                disabled={isSavingRoute || isRestoringStraight}
                onClick={() => onRequestRestoreStraight(seg)}
                className="px-2 py-1 rounded-lg border border-[#E0E5D5] bg-white hover:bg-[#FAF5EA] text-[11px] font-black text-[#6A5648] cursor-pointer transition-colors disabled:opacity-50"
              >
                {isTransportSeg ? '清除路線' : '恢復直線'}
              </button>
            )}
          </>
        )}
        <a
          href={buildGoogleMapsDirectionsUrl(
            seg.from.coords,
            seg.to.coords,
            seg.estimate.googleMode
          )}
          target="_blank"
          rel="noopener noreferrer"
          className="px-1.5 py-1 text-[11px] font-black text-[#47634F] hover:underline shrink-0"
        >
          導航
        </a>
      </div>
    </div>

    {seg.hasStaleRoute && (
      <p
        role="status"
        className="ml-2 text-[10px] font-bold text-[#7A4E00] bg-[#FFF3D6] border border-[#EAD098] rounded-xl px-2.5 py-1 leading-snug"
      >
        {seg.staleRouteReason === 'transport-inserted'
          ? '這段原本有手繪路線，因為中間加入了交通節點需重新畫'
          : '這段原本有手繪路線，因節點順序變更需重新畫'}
      </p>
    )}

    {seg.isAbnormalDistance && (
      <p
        role="status"
        className="ml-2 text-[10px] font-bold text-[#8A2A2A] bg-[#FBF2F2] border border-[#E5B8B8] rounded-xl px-2.5 py-1 leading-snug flex items-start gap-1"
      >
        <AlertTriangle size={12} className="shrink-0 mt-0.5" />
        <span>
          此段直線約 {Math.round(seg.straightDistanceKm)} km，與前後站相距異常遠，請確認「{seg.toLabel}」的座標
        </span>
      </p>
    )}
  </div>
  );
};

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
  initialCoords?: { lat: string; lng: string } | null;
  heading?: string;
  isPicking: boolean;
  disabledPick?: boolean;
  onStartPickOnMap: () => void;
  onSaveCoords: (coords: { lat: string; lng: string }) => Promise<void>;
  onClose?: () => void;
}

function looksLikeCombinedCoordText(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  return /[,，\s]|https?:|geo:/i.test(trimmed);
}

const CoordinateEditorPanel: React.FC<CoordinateEditorPanelProps> = ({
  item,
  initialCoords,
  heading,
  isPicking,
  disabledPick = false,
  onStartPickOnMap,
  onSaveCoords,
  onClose,
}) => {
  const resolvedInitial = initialCoords !== undefined ? initialCoords : item.gps;
  const [pasteInput, setPasteInput] = useState('');
  const [latInput, setLatInput] = useState(resolvedInitial?.lat || '');
  const [lngInput, setLngInput] = useState(resolvedInitial?.lng || '');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [swappedSuggestion, setSwappedSuggestion] = useState<{ lat: string; lng: string } | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setLatInput(resolvedInitial?.lat || '');
    setLngInput(resolvedInitial?.lng || '');
    setErrorMsg(null);
    setSwappedSuggestion(null);
  }, [item.id, resolvedInitial?.lat, resolvedInitial?.lng, heading]);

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

  // Overview state
  const [isOverviewExpanded, setIsOverviewExpanded] = useState(true);
  const [overviewSelected, setOverviewSelected] = useState<{
    date: string;
    itemId: string;
  } | null>(null);
  const [overviewTileWarning, setOverviewTileWarning] = useState(false);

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
  const [isConfirmingPick, setIsConfirmingPick] = useState(false);
  const [pickSaveError, setPickSaveError] = useState<string | null>(null);
  const [dailyTileWarning, setDailyTileWarning] = useState(false);
  const newStationCardRef = useRef<HTMLDivElement | null>(null);
  const pendingSelectCreatedRef = useRef<{ date: string; title: string; time: string } | null>(null);

  // Refs for DOM & Leaflet instances
  const overviewMapContainerRef = useRef<HTMLDivElement | null>(null);
  const overviewMapRef = useRef<L.Map | null>(null);
  const overviewLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const overviewTileErrorCountRef = useRef(0);
  const overviewUserMovedRef = useRef(false);
  const overviewProgrammaticMoveRef = useRef(false);
  const overviewProgrammaticTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevOverviewSigRef = useRef<string | null>(null);

  const dailyWorkspaceRef = useRef<HTMLDivElement | null>(null);
  const dailyMapContainerRef = useRef<HTMLDivElement | null>(null);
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
  const dayTransitItems = useMemo(
    () => allDaySorted.filter((item) => item.type === 'transport' || item.type === 'flight'),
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

  const dayChain = useMemo(
    () =>
      buildDayChain({
        date: activeDateStr,
        start: activeDayStart,
        allDaySorted,
        stationDayNumberById,
      }),
    [activeDateStr, activeDayStart, allDaySorted, stationDayNumberById]
  );

  // Temporary dev-mode diagnostic log for Issue A (runs only in effect, never during render)
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    console.log(
      '[MapView DIAG] date=%s nodes:',
      activeDateStr,
      dayChain.nodes.map((n) => ({
        id: n.id,
        kind: n.kind,
        dayNumber: n.dayNumber,
        type: n.kind === 'start' ? 'start' : n.item.type,
        title: n.title,
        lat: n.coords.latStr,
        lng: n.coords.lngStr,
      }))
    );
    console.log(
      '[MapView DIAG] date=%s segments:',
      activeDateStr,
      dayChain.segments.map((s) => ({
        fromId: s.fromId,
        toId: s.toId,
        fromLabel: s.fromLabel,
        toLabel: s.toLabel,
        distanceKm: Number(s.distanceKm.toFixed(3)),
        straightDistanceKm: Number(s.straightDistanceKm.toFixed(3)),
        hasCustomRoute: s.hasCustomRoute,
        hasStaleRoute: s.hasStaleRoute,
        staleRouteToId: s.staleRouteToId,
        isAbnormalDistance: s.isAbnormalDistance,
      }))
    );
  }, [activeDateStr, dayChain]);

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
        if (overviewStations.length === 0) {
          map.setView(DEFAULT_CENTER, 3, { animate });
          return;
        }
        if (overviewStations.length === 1) {
          map.setView(
            [overviewStations[0].coords.lat, overviewStations[0].coords.lng],
            14,
            { animate }
          );
          return;
        }
        const bounds = L.latLngBounds(
          overviewStations.map((s) => [s.coords.lat, s.coords.lng] as [number, number])
        );
        map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15, animate });
      });
    },
    [overviewStations, runOverviewProgrammaticMove]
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
      overviewStations
        .map((s) => `${s.item.id}:${s.coords.latStr},${s.coords.lngStr}`)
        .join('|'),
    [overviewStations]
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
      });
      map.on('zoomstart', () => {
        if (!overviewProgrammaticMoveRef.current) {
          overviewUserMovedRef.current = true;
        }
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

  // Sync Overview markers & day-internal polylines (NEVER cross-day lines)
  useEffect(() => {
    const map = overviewMapRef.current;
    const group = overviewLayerGroupRef.current;
    if (!map || !group || !isOverviewExpanded) return;

    group.clearLayers();

    // Draw day-internal polylines only
    for (const dayBlock of perDaySummaries) {
      const locs = dayBlock.summary.locatedStations;
      if (locs.length < 2) continue;
      for (let i = 0; i < locs.length - 1; i++) {
        const from = locs[i];
        const to = locs[i + 1];
        const customRoute = resolveRouteForSegment(from.item, to.item);
        const segDistKm = customRoute
          ? routeLengthKm(from.coords, customRoute, to.coords)
          : haversineDistanceKm(from.coords, to.coords);
        const between = findBetweenScheduleItems(
          dayBlock.summary.allDaySorted,
          String(from.item.id),
          String(to.item.id)
        );
        const est = estimateSegmentTravel(segDistKm, between, {
          pathIsReal: Boolean(customRoute),
        });
        // Do not auto-draw dashed transit lines unless the user explicitly drew a custom route
        if (!customRoute && est.lineStyle === 'dashed') continue;
        const latlngs: [number, number][] = customRoute
          ? [
              [from.coords.lat, from.coords.lng],
              ...customRoute.map((p) => [p.lat, p.lng] as [number, number]),
              [to.coords.lat, to.coords.lng],
            ]
          : [
              [from.coords.lat, from.coords.lng],
              [to.coords.lat, to.coords.lng],
            ];
        L.polyline(latlngs, {
          color: dayBlock.dayColor,
          weight: 3.5,
          opacity: 0.85,
          dashArray: est.lineStyle === 'dashed' ? '7 6' : undefined,
        }).addTo(group);
      }
    }

    // Draw markers with day-internal station numbers
    for (const st of overviewStations) {
      const isSelected =
        overviewSelected?.date === st.item.date &&
        String(overviewSelected.itemId) === String(st.item.id);
      const pinEl = createPinElement({
        numberText: String(st.dayNumber),
        bgColor: st.dayColor,
        isSelected,
        ariaLabel: `Day ${st.dayNum} 第 ${st.dayNumber} 站：${st.item.title}`,
        onSelect: () => {
          setOverviewSelected({
            date: st.item.date,
            itemId: String(st.item.id),
          });
        },
      });
      const icon = L.divIcon({
        html: pinEl,
        className: 'bg-transparent border-0',
        iconSize: [36, 36],
        iconAnchor: [18, 18],
      });
      L.marker([st.coords.lat, st.coords.lng], {
        icon,
        zIndexOffset: isSelected ? 400 : 100,
      }).addTo(group);
    }
  }, [isOverviewExpanded, perDaySummaries, overviewStations, overviewSelected]);

  // Refit Overview map ONLY when coordinate signature genuinely changes AND user hasn't manually moved the map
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

  // Bind click handler when in pick-on-map mode
  useEffect(() => {
    const map = dailyMapRef.current;
    if (!map || !isPickModeActive) return;

    const handleMapClick = (e: L.LeafletMouseEvent) => {
      setPickedCoords({
        lat: formatCoord6(e.latlng.lat),
        lng: formatCoord6(e.latlng.lng),
      });
      setPickSaveError(null);
    };

    map.on('click', handleMapClick);
    return () => {
      map.off('click', handleMapClick);
    };
  }, [isPickModeActive]);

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

    // Draw markers for every node in the unified daily chain
    for (const node of dayChain.nodes) {
      if (node.kind === 'start') {
        const startPinEl = createStartPinElement({
          source: node.start.source,
          borderColor: activeDayColor,
          ariaLabel: `出發點：${node.title}`,
          onSelect: () => {
            if (isDrawingActiveRef.current) return;
            const cardEl = document.getElementById('map-start-card');
            cardEl?.scrollIntoView({
              behavior: getPrefersReducedMotion() ? 'auto' : 'smooth',
              block: 'nearest',
            });
          },
        });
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
        const pinEl = createPinElement({
          numberText: String(node.dayNumber),
          bgColor: isSelected ? '#4A3024' : activeDayColor,
          isSelected,
          ariaLabel: `第 ${node.dayNumber} 站：${node.title}`,
          onSelect: () => {
            if (isDrawingActiveRef.current) return;
            setSelectedStationId(node.id);
            scrollToStationCard(node.id);
          },
        });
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
      const pinEl = createTransitPinElement({
        emoji: node.item.type === 'flight' ? '✈️' : node.transitInfo.emoji,
        label: shortLabel,
        ariaLabel: `${node.transitInfo.label}${node.hasPairedEndpoint ? (node.endpoint === 'start' ? ' 起點A' : ' 終點B') : ''}：${node.title}`,
        onSelect: () => {
          if (isDrawingActiveRef.current) return;
          const cardEl =
            document.getElementById(`map-chain-card-${node.id}`) ||
            document.getElementById(`map-transit-card-${node.itemId}`);
          cardEl?.scrollIntoView({
            behavior: getPrefersReducedMotion() ? 'auto' : 'smooth',
            block: 'nearest',
          });
        },
      });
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
  }, [
    dayChain,
    drawingSegment,
    selectedStationId,
    activeDayColor,
    scrollToStationCard,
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

  const scrollDailyMapIntoViewIfNeeded = useCallback(() => {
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

      scrollDailyMapIntoViewIfNeeded();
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
      pts.length === 0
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
      setPickSaveError(null);
      setIsDayStartModalOpen(true);
      return;
    }

    if (isPickingForNewStation) {
      setNewStationLat(pickedCoords.lat);
      setNewStationLng(pickedCoords.lng);
      setIsPickingForNewStation(false);
      setPickedCoords(null);
      setPickSaveError(null);
      setIsAddStationOpen(true);
      setTimeout(() => {
        newStationCardRef.current?.scrollIntoView({
          behavior: getPrefersReducedMotion() ? 'auto' : 'smooth',
          block: 'nearest',
        });
      }, 60);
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
    onSelectDate(overviewStationDetail.item.date);
    setSelectedStationId(String(overviewStationDetail.item.id));
    dailyWorkspaceRef.current?.scrollIntoView({
      behavior: getPrefersReducedMotion() ? 'auto' : 'smooth',
      block: 'start',
    });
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
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {isOverviewExpanded && (
              <button
                type="button"
                onClick={handleResetOverviewView}
                className="min-h-[34px] px-2.5 py-1 rounded-xl border border-[#E0E5D5] bg-white hover:bg-[#E4EDE5] text-xs font-black text-[#4A3024] shadow-2xs inline-flex items-center gap-1 cursor-pointer transition-colors shrink-0"
                title="重設總覽地圖視野"
              >
                <RotateCcw size={13} strokeWidth={2.5} />
                <span>重設視野</span>
              </button>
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
            <MapErrorBoundary fallbackTitle="全程總覽地圖暫時無法顯示">
              <div className="relative h-[270px] sm:h-[320px] rounded-3xl border-2 border-[#E0E5D5] shadow-hard-sm overflow-hidden bg-[#F7F4EB] isolate z-0">
                <div ref={overviewMapContainerRef} className="w-full h-full z-0" />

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
                {overviewStations.length === 0 && (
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

          {/* Manual route drawing mode instruction bar (placed above map) */}
          {isDrawingActive && drawingSegment && (
            <div
              role="region"
              aria-label="手繪路線說明"
              className="rounded-2xl bg-[#FFFDF6] border-2 px-3 py-2.5 shadow-hard-sm space-y-1.5"
              style={{ borderColor: drawingSegment.dayColor }}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="text-xs font-black text-[#4A3024] break-words">
                  {drawingSegment.fromLabel} → {drawingSegment.toLabel}
                  <span className="text-[#6A5648] font-bold ml-1.5 tabular-nums">
                    （{draftPointCount} / {MAX_ROUTE_POINTS} 節點）
                  </span>
                </p>
              </div>
              <p className="text-[11px] font-bold text-[#6A5648] leading-snug">
                手繪路線：點地圖加節點，拖曳節點調整，完成後按儲存
              </p>
              {drawingSegment.isTransport && draftPointCount === 0 && (
                <p
                  role="status"
                  className="text-[11px] font-bold text-[#7A4E00] bg-[#FFF3D6] border border-[#EAD098] rounded-xl px-2.5 py-1.5 leading-snug"
                >
                  交通路線需至少點地圖加入 1 個轉折點才會顯示；若直接按儲存將不會保留此段連線。
                </p>
              )}
              {drawLimitWarning && (
                <p
                  role="status"
                  className="text-[11px] font-black text-[#8A2A2A] bg-[#FBF2F2] border border-[#E5B8B8] rounded-xl px-2.5 py-1.5"
                >
                  節點已達上限（80 個），請減少一些節點
                </p>
              )}
            </div>
          )}

          {/* Pick-on-map bar (placed above map so it never blocks the map view) */}
          {isPickModeActive && (
            <div
              role="region"
              aria-label="地圖選點模式"
              className="rounded-2xl bg-[#FFFDF6] border-2 border-[#D97757] p-3 shadow-hard-sm space-y-2"
            >
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-black text-[#4A3024] break-words">
                    {isPickingForStart
                      ? '點選地圖設定「當日出發點」位置'
                      : isPickingForNewStation
                      ? '點選地圖設定「新自定義站」位置'
                      : pickingItem && (pickingItem.type === 'transport' || pickingItem.type === 'flight')
                      ? `點選地圖設定「${pickingItem.title || ''}」${pickingItemField === 'gpsEnd' ? '終點 B' : '起點 A'} 位置`
                      : `點選地圖設定「${pickingItem?.title || ''}」位置`}
                  </p>
                  <p className="text-[11px] font-bold text-[#6A5648] tabular-nums mt-0.5">
                    {pickedCoords
                      ? `已選預覽位置：${pickedCoords.lat}, ${pickedCoords.lng}`
                      : '請直接點擊下方地圖上的目標地點，將出現預覽圖釘'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                  {pickedCoords && (
                    <button
                      type="button"
                      disabled={isConfirmingPick}
                      onClick={handleConfirmPickedCoords}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#47634F] text-white text-xs font-black hover:bg-[#3A5241] inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      <Check size={14} strokeWidth={3} />
                      <span>
                        {isPickingForNewStation || isPickingForStart
                          ? '套用此座標'
                          : isConfirmingPick
                          ? '儲存中...'
                          : '設定為這裡'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isConfirmingPick}
                    onClick={() => {
                      const reopenStart = isPickingForStart;
                      setPickingItemId(null);
                      setIsPickingForNewStation(false);
                      setIsPickingForStart(false);
                      setPickedCoords(null);
                      setPickSaveError(null);
                      if (reopenStart) {
                        setIsDayStartModalOpen(true);
                      }
                    }}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white border border-[#E0E5D5] text-[#4A3024] text-xs font-black hover:bg-[#FAF5EA] cursor-pointer"
                  >
                    取消
                  </button>
                </div>
              </div>
              {pickSaveError && (
                <p className="text-[11px] font-bold text-[#8A2A2A]">{pickSaveError}</p>
              )}
            </div>
          )}

          <MapErrorBoundary fallbackTitle="當日地圖暫時無法顯示">
            <div className="relative h-[320px] sm:h-[380px] lg:h-[calc(100vh-11.5rem)] lg:min-h-[460px] lg:max-h-[680px] rounded-3xl border-2 border-[#E0E5D5] bg-[#F7F4EB] shadow-hard-sm overflow-hidden isolate z-0">
              <div ref={dailyMapContainerRef} className="w-full h-full z-0" />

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

          {/* Manual route drawing toolbar fixed below Daily Map (fits 360px cleanly, >= 44px buttons) */}
          {isDrawingActive && drawingSegment && (
            <div
              role="toolbar"
              aria-label="手繪路線工具列"
              className="rounded-2xl bg-[#FFFDF6] border-2 border-[#E0E5D5] shadow-hard-sm p-2.5 space-y-2 max-w-full overflow-hidden"
            >
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  disabled={undoCount === 0 || isSavingRoute}
                  onClick={handleDrawUndo}
                  className="min-h-[44px] px-3 py-2 rounded-xl border border-[#E0E5D5] bg-white hover:bg-[#FAF5EA] text-xs font-black text-[#4A3024] inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
                >
                  <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M5 4L2 7l3 3" />
                    <path d="M2 7h7a4 4 0 1 1 0 8H7" />
                  </svg>
                  <span>復原</span>
                </button>

                {selectedNodeIndex !== null && (
                  <button
                    type="button"
                    disabled={isSavingRoute}
                    onClick={handleDrawDeleteSelected}
                    className="min-h-[44px] px-3 py-2 rounded-xl border border-[#E5B8B8] bg-[#FBF2F2] hover:bg-[#F7E3E3] text-xs font-black text-[#8A2A2A] inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
                  >
                    <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M3 4h10M6 4V2.5h4V4M5 4l.6 9.5h4.8L11 4" />
                    </svg>
                    <span>刪除此節點</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={draftPointCount === 0 || isSavingRoute}
                  onClick={handleDrawClearAll}
                  className="min-h-[44px] px-3 py-2 rounded-xl border border-[#E0E5D5] bg-white hover:bg-[#FAF5EA] text-xs font-black text-[#6A5648] inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
                >
                  <span>清除全部節點</span>
                </button>

                <div className="flex items-center gap-1.5 ml-auto">
                  <button
                    type="button"
                    disabled={isSavingRoute}
                    onClick={cancelDrawingMode}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#E0E5D5] bg-white hover:bg-[#FAF5EA] text-xs font-black text-[#6A5648] disabled:opacity-45 cursor-pointer"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    disabled={isSavingRoute}
                    onClick={handleDrawSave}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#47634F] hover:bg-[#3A5241] text-white text-xs font-black inline-flex items-center gap-1.5 shadow-xs disabled:opacity-50 cursor-pointer"
                  >
                    <Check size={14} strokeWidth={3} />
                    <span>{isSavingRoute ? '儲存中...' : '儲存'}</span>
                  </button>
                </div>
              </div>

              {drawSaveError && (
                <p
                  role="alert"
                  className="text-[11px] font-bold text-[#8A2A2A] bg-[#FBF2F2] border border-[#E5B8B8] rounded-xl px-2.5 py-1.5"
                >
                  {drawSaveError}
                </p>
              )}
            </div>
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
                  isPicking={pickingItemId === String(selectedStation.item.id)}
                  disabledPick={isDrawingActive}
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
          <section aria-label="當日景點清單" className="space-y-2.5">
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
                          <RouteSegmentStrip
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
                          <RouteSegmentStrip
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
                        <RouteSegmentStrip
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

                      {segOut?.hasCustomRoute && (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-[#E4EDE5] text-[#47634F] border border-[#9DB8A3]">
                            已手繪路線（{segOut.segmentLabel}）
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
                                  {segOut.hasCustomRoute
                                    ? coords && endCoords
                                      ? '編輯 A → B'
                                      : '編輯路線'
                                    : coords && endCoords
                                      ? '畫出 A → B 路線'
                                      : '畫出路線'}
                                </span>
                              </button>
                              {segOut.hasCustomRoute && (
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
                          initialCoords={item.gps || null}
                          heading="編輯起點 A 座標"
                          isPicking={pickingItemId === id && pickingItemField === 'gps'}
                          disabledPick={isDrawingActive}
                          onStartPickOnMap={() => handleStartPickOnMap(item, 'gps')}
                          onSaveCoords={(nextCoords) => onUpdateItemLocation(id, nextCoords, 'gps')}
                          onClose={() => setEditingCoordsItemId(null)}
                        />
                      )}
                      {!isReadOnly && isEditingEndCoords && (
                        <CoordinateEditorPanel
                          item={item}
                          initialCoords={item.gpsEnd || null}
                          heading="編輯終點 B 座標"
                          isPicking={pickingItemId === id && pickingItemField === 'gpsEnd'}
                          disabledPick={isDrawingActive}
                          onStartPickOnMap={() => handleStartPickOnMap(item, 'gpsEnd')}
                          onSaveCoords={(nextCoords) => onUpdateItemLocation(id, nextCoords, 'gpsEnd')}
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
                          isPicking={pickingItemId === id}
                          disabledPick={isDrawingActive}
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
    </div>
  );
};

export default MapView;
