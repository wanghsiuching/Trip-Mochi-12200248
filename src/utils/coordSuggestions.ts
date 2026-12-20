import type { ScheduleItem } from '../../types';
import {
  getValidItemCoords,
  getValidItemEndCoords,
  haversineDistanceKm,
  isStationItem,
  ValidCoords,
} from '../../utils/geo';
import { ABNORMAL_SEGMENT_DISTANCE_KM, DayChain } from './dayChain';
import type { ResolvedDayStart } from './dayStart';

export interface CoordSuggestionOption {
  id: string;
  label: string;
  subLabel: string;
  lat: string;
  lng: string;
  reason: string;
  distanceKm?: number;
  sourceKey: string;
  date?: string;
}

export interface ReverseTripSuggestion {
  sourceItemId: string;
  sourceTitle: string;
  label: string;
  previewText: string;
  targetStartCoords: { lat: string; lng: string };
  targetEndCoords: { lat: string; lng: string };
}

export interface CoordSuggestionsResult {
  recommended: CoordSuggestionOption[];
  reverseTrip: ReverseTripSuggestion | null;
  dayNodes: CoordSuggestionOption[];
  otherDays: CoordSuggestionOption[];
}

export interface BuildCoordSuggestionsParams {
  item: ScheduleItem;
  field: 'gps' | 'gpsEnd';
  allDaySorted: ScheduleItem[];
  dayChain: DayChain | null;
  start: ResolvedDayStart | null;
  otherDaysItems: ScheduleItem[];
}

interface RawSource {
  sourceKey: string;
  label: string;
  subLabel: string;
  coords: ValidCoords;
  orderDistance: number;
  date?: string;
}

const MAX_OTHER_DAY_SUGGESTIONS = 50;

function isTransitType(item: Pick<ScheduleItem, 'type'> | null | undefined): boolean {
  return Boolean(item && (item.type === 'transport' || item.type === 'flight'));
}

export function normalizeEndpointName(raw?: string | null): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function extractTransportEndpointNames(item: ScheduleItem): {
  startName: string;
  endName: string;
} {
  if (item.type === 'flight') {
    const startRaw = item.flightDetails?.departureAirport || item.flightDetails?.departureCode || '';
    const endRaw = item.flightDetails?.arrivalAirport || item.flightDetails?.arrivalCode || '';
    return {
      startName: startRaw.trim(),
      endName: endRaw.trim(),
    };
  }
  const legs = item.transitDetails?.legs;
  const firstLeg = legs && legs.length > 0 ? legs[0] : undefined;
  const lastLeg = legs && legs.length > 0 ? legs[legs.length - 1] : undefined;
  return {
    startName: (firstLeg?.fromStation || '').trim(),
    endName: (lastLeg?.toStation || '').trim(),
  };
}

function sameCoords(a: ValidCoords | null, b: ValidCoords | null): boolean {
  if (!a || !b) return false;
  return a.latStr === b.latStr && a.lngStr === b.lngStr;
}

function coordKey(c: ValidCoords): string {
  return `${c.latStr},${c.lngStr}`;
}

function parseIsoDayMs(dateStr: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateStr || '').trim());
  if (!m) return null;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isFinite(ms) ? ms : null;
}

function buildStationDayNumberMap(allDaySorted: ScheduleItem[], dayChain: DayChain | null): Map<string, number> {
  const map = new Map<string, number>();
  if (dayChain) {
    for (const node of dayChain.nodes) {
      if (node.kind === 'station') {
        map.set(node.id, node.dayNumber);
      }
    }
  }
  let running = 0;
  for (const it of allDaySorted) {
    if (!it || !isStationItem(it)) continue;
    running += 1;
    const id = String(it.id);
    if (!map.has(id)) {
      map.set(id, running);
    }
  }
  return map;
}

function buildFormatDistanceSubLabel(
  prefix: string,
  distanceKm: number | undefined
): string {
  if (distanceKm === undefined || !Number.isFinite(distanceKm)) return '';
  return `${prefix} ${distanceKm.toFixed(1)} km`;
}

function mergeSourcesByCoord(
  sources: RawSource[],
  options: {
    reason: string;
    refCoords: ValidCoords | null;
    distancePrefix: string;
    idPrefix: string;
  }
): CoordSuggestionOption[] {
  const merged = new Map<
    string,
    {
      labels: string[];
      subLabels: string[];
      first: RawSource;
    }
  >();
  const order: string[] = [];

  for (const src of sources) {
    const key = coordKey(src.coords);
    const existing = merged.get(key);
    if (existing) {
      if (!existing.labels.includes(src.label)) {
        existing.labels.push(src.label);
      }
      if (src.subLabel && !existing.subLabels.includes(src.subLabel)) {
        existing.subLabels.push(src.subLabel);
      }
      continue;
    }
    merged.set(key, {
      labels: [src.label],
      subLabels: src.subLabel ? [src.subLabel] : [],
      first: src,
    });
    order.push(key);
  }

  return order.map((key) => {
    const group = merged.get(key)!;
    const distanceKm = options.refCoords
      ? haversineDistanceKm(options.refCoords, group.first.coords)
      : undefined;
    const distText =
      options.distancePrefix && distanceKm !== undefined
        ? buildFormatDistanceSubLabel(options.distancePrefix, distanceKm)
        : '';
    const subParts: string[] = [];
    if (group.subLabels.length > 0 && !distText) {
      subParts.push(group.subLabels[0]);
    } else if (group.first.date && group.subLabels.length > 0) {
      subParts.push(group.subLabels[0]);
    }
    if (distText) {
      subParts.push(distText);
    }

    return {
      id: `${options.idPrefix}:${group.first.sourceKey}`,
      label: group.labels.join('／'),
      subLabel: subParts.join(' · '),
      lat: group.first.coords.latStr,
      lng: group.first.coords.lngStr,
      reason: options.reason,
      ...(distanceKm !== undefined ? { distanceKm } : {}),
      sourceKey: group.first.sourceKey,
      ...(group.first.date ? { date: group.first.date } : {}),
    };
  });
}

function findReverseTripSuggestion(
  item: ScheduleItem,
  allDaySorted: ScheduleItem[]
): ReverseTripSuggestion | null {
  if (!isTransitType(item)) return null;

  const { startName: selfStartRaw, endName: selfEndRaw } = extractTransportEndpointNames(item);
  const selfStart = normalizeEndpointName(selfStartRaw);
  const selfEnd = normalizeEndpointName(selfEndRaw);
  if (!selfStart && !selfEnd) return null;

  const selfId = String(item.id);
  const matches: ScheduleItem[] = [];

  for (const candidate of allDaySorted) {
    if (!candidate || !isTransitType(candidate)) continue;
    if (String(candidate.id) === selfId) continue;

    const { startName: pStartRaw, endName: pEndRaw } = extractTransportEndpointNames(candidate);
    const pStart = normalizeEndpointName(pStartRaw);
    const pEnd = normalizeEndpointName(pEndRaw);

    const endMatchesSelfStart = Boolean(pEnd && selfStart && pEnd === selfStart);
    const startMatchesSelfEnd = Boolean(pStart && selfEnd && pStart === selfEnd);
    if (endMatchesSelfStart || startMatchesSelfEnd) {
      matches.push(candidate);
    }
  }

  if (matches.length !== 1) return null;

  const peer = matches[0];
  const peerStartCoords = getValidItemCoords(peer);
  const peerEndCoords = getValidItemEndCoords(peer);
  if (!peerStartCoords || !peerEndCoords) return null;

  // Hide if current card already has exact reversed coords applied
  const currentStart = getValidItemCoords(item);
  const currentEnd = getValidItemEndCoords(item);
  if (sameCoords(currentStart, peerEndCoords) && sameCoords(currentEnd, peerStartCoords)) {
    return null;
  }

  const { startName: pStartName, endName: pEndName } = extractTransportEndpointNames(peer);
  const displayFromPeerB = pEndName || `${peer.title} 終點 B`;
  const displayFromPeerA = pStartName || `${peer.title} 起點 A`;

  return {
    sourceItemId: String(peer.id),
    sourceTitle: peer.title,
    label: '去程反向',
    previewText: `A ← ${displayFromPeerB}；B ← ${displayFromPeerA}`,
    targetStartCoords: { lat: peerEndCoords.latStr, lng: peerEndCoords.lngStr },
    targetEndCoords: { lat: peerStartCoords.latStr, lng: peerStartCoords.lngStr },
  };
}

export function buildCoordSuggestions(
  params: BuildCoordSuggestionsParams
): CoordSuggestionsResult {
  const { item, field, allDaySorted, dayChain, start, otherDaysItems } = params;
  const selfId = String(item.id);
  const selfFieldKey = `${selfId}:${field}`;
  const currentCoords =
    field === 'gpsEnd' ? getValidItemEndCoords(item) : getValidItemCoords(item);

  const stationDayNumbers = buildStationDayNumberMap(allDaySorted, dayChain);
  const selfIndex = allDaySorted.findIndex((i) => i && String(i.id) === selfId);
  const effectiveSelfIdx = selfIndex >= 0 ? selfIndex : allDaySorted.length;

  const isEditingEnd = field === 'gpsEnd';
  const distancePrefix = isEditingEnd ? '距離下一個節點' : '距離上一個節點';

  // 1. Find smart reference neighbor (previous located node for A/station, next located node for B)
  let recommendedRaw: {
    sourceKey: string;
    label: string;
    coords: ValidCoords;
    reason: string;
  } | null = null;

  if (!isEditingEnd) {
    // Search backwards from selfIndex - 1
    for (let i = effectiveSelfIdx - 1; i >= 0; i--) {
      const prev = allDaySorted[i];
      if (!prev) continue;
      const prevId = String(prev.id);
      if (isStationItem(prev)) {
        const coords = getValidItemCoords(prev);
        if (coords) {
          const dayNum = stationDayNumbers.get(prevId);
          recommendedRaw = {
            sourceKey: `${prevId}:gps`,
            label: dayNum
              ? `同上一個站點（第 ${dayNum} 站 ${prev.title}）`
              : `同上一個站點（${prev.title}）`,
            coords,
            reason: '同上一個節點',
          };
          break;
        }
      } else if (isTransitType(prev)) {
        const endCoords = getValidItemEndCoords(prev);
        const startCoords = getValidItemCoords(prev);
        const names = extractTransportEndpointNames(prev);
        if (endCoords) {
          recommendedRaw = {
            sourceKey: `${prevId}:gpsEnd`,
            label: `同上一張交通卡的終點 B（${names.endName || prev.title}）`,
            coords: endCoords,
            reason: '同上一個節點',
          };
          break;
        }
        if (startCoords) {
          recommendedRaw = {
            sourceKey: `${prevId}:gps`,
            label: `同上一張交通卡的起點 A（${names.startName || prev.title}）`,
            coords: startCoords,
            reason: '同上一個節點',
          };
          break;
        }
      }
    }
    if (!recommendedRaw && start?.coords) {
      recommendedRaw = {
        sourceKey: '__start__',
        label: `同出發點（${start.name}）`,
        coords: start.coords,
        reason: '同上一個節點',
      };
    }
  } else {
    // Search forwards from selfIndex + 1
    for (let i = (selfIndex >= 0 ? selfIndex + 1 : 0); i < allDaySorted.length; i++) {
      const next = allDaySorted[i];
      if (!next) continue;
      const nextId = String(next.id);
      if (isStationItem(next)) {
        const coords = getValidItemCoords(next);
        if (coords) {
          const dayNum = stationDayNumbers.get(nextId);
          recommendedRaw = {
            sourceKey: `${nextId}:gps`,
            label: dayNum
              ? `同下一個站點（第 ${dayNum} 站 ${next.title}）`
              : `同下一個站點（${next.title}）`,
            coords,
            reason: '同下一個節點',
          };
          break;
        }
      } else if (isTransitType(next)) {
        const startCoords = getValidItemCoords(next);
        const endCoords = getValidItemEndCoords(next);
        const names = extractTransportEndpointNames(next);
        if (startCoords) {
          recommendedRaw = {
            sourceKey: `${nextId}:gps`,
            label: `同下一張交通卡的起點 A（${names.startName || next.title}）`,
            coords: startCoords,
            reason: '同下一個節點',
          };
          break;
        }
        if (endCoords) {
          recommendedRaw = {
            sourceKey: `${nextId}:gpsEnd`,
            label: `同下一張交通卡的終點 B（${names.endName || next.title}）`,
            coords: endCoords,
            reason: '同下一個節點',
          };
          break;
        }
      }
    }
  }

  const refCoords = recommendedRaw ? recommendedRaw.coords : null;

  // 2. Collect all same-day candidate sources (excluding self field and current coords)
  const daySources: RawSource[] = [];

  if (start?.coords && !sameCoords(start.coords, currentCoords)) {
    daySources.push({
      sourceKey: '__start__',
      label: `出發點 ${start.name}`,
      subLabel: start.subtitle || '當日出發點',
      coords: start.coords,
      orderDistance: Math.abs(-1 - effectiveSelfIdx),
    });
  }

  allDaySorted.forEach((candidate, idx) => {
    if (!candidate) return;
    const candId = String(candidate.id);
    const orderDistance = Math.abs(idx - effectiveSelfIdx);

    if (isStationItem(candidate)) {
      const sourceKey = `${candId}:gps`;
      if (sourceKey === selfFieldKey) return;
      const coords = getValidItemCoords(candidate);
      if (!coords || sameCoords(coords, currentCoords)) return;
      const dayNum = stationDayNumbers.get(candId);
      daySources.push({
        sourceKey,
        label: dayNum ? `第 ${dayNum} 站 ${candidate.title}` : candidate.title,
        subLabel: candidate.location && candidate.location !== '未指定地點' ? candidate.location : '',
        coords,
        orderDistance,
      });
      return;
    }

    if (isTransitType(candidate)) {
      const names = extractTransportEndpointNames(candidate);
      const startKey = `${candId}:gps`;
      if (startKey !== selfFieldKey) {
        const startCoords = getValidItemCoords(candidate);
        if (startCoords && !sameCoords(startCoords, currentCoords)) {
          const suffix =
            names.startName && names.startName !== candidate.title
              ? `（${names.startName}）`
              : '';
          daySources.push({
            sourceKey: startKey,
            label: `${candidate.title} A${suffix}`,
            subLabel: '交通起點 A',
            coords: startCoords,
            orderDistance,
          });
        }
      }

      const endKey = `${candId}:gpsEnd`;
      if (endKey !== selfFieldKey) {
        const endCoords = getValidItemEndCoords(candidate);
        if (endCoords && !sameCoords(endCoords, currentCoords)) {
          const suffix =
            names.endName && names.endName !== candidate.title
              ? `（${names.endName}）`
              : '';
          daySources.push({
            sourceKey: endKey,
            label: `${candidate.title} B${suffix}`,
            subLabel: '交通終點 B',
            coords: endCoords,
            orderDistance,
          });
        }
      }
    }
  });

  // Sort day sources by order proximity to current item
  daySources.sort((a, b) => a.orderDistance - b.orderDistance);

  // Merge same-day sources by identical coordinates
  const allDayMerged = mergeSourcesByCoord(daySources, {
    reason: '當日位置',
    refCoords,
    distancePrefix,
    idPrefix: 'day',
  });

  // Separate recommended option from dayNodes so we don't duplicate the exact same coordinate
  const recommended: CoordSuggestionOption[] = [];
  const usedCoordKeys = new Set<string>();

  if (recommendedRaw && !sameCoords(recommendedRaw.coords, currentCoords)) {
    const recKey = coordKey(recommendedRaw.coords);
    const matchingMerged = allDayMerged.find(
      (o) => `${o.lat},${o.lng}` === recKey
    );
    recommended.push({
      id: `rec:${recommendedRaw.sourceKey}`,
      label: recommendedRaw.label,
      subLabel: matchingMerged?.subLabel || '',
      lat: recommendedRaw.coords.latStr,
      lng: recommendedRaw.coords.lngStr,
      reason: recommendedRaw.reason,
      ...(matchingMerged?.distanceKm !== undefined
        ? { distanceKm: matchingMerged.distanceKm }
        : refCoords
          ? { distanceKm: haversineDistanceKm(refCoords, recommendedRaw.coords) }
          : {}),
      sourceKey: recommendedRaw.sourceKey,
    });
    usedCoordKeys.add(recKey);
  }

  const dayNodes = allDayMerged.filter((opt) => {
    const k = `${opt.lat},${opt.lng}`;
    if (usedCoordKeys.has(k)) return false;
    usedCoordKeys.add(k);
    return true;
  });

  // 3. Reverse trip suggestion (same day, exact unique match with both A & B coords)
  const reverseTrip = findReverseTripSuggestion(item, allDaySorted);

  // 4. Other days items (sorted by date proximity, capped at 50, excluding already-shown coords)
  const selfDateMs = parseIsoDayMs(item.date);
  const otherSources: RawSource[] = [];

  for (const other of otherDaysItems || []) {
    if (!other || other.date === item.date) continue;
    const otherDateMs = parseIsoDayMs(other.date);
    const dateDiff =
      selfDateMs !== null && otherDateMs !== null
        ? Math.abs(otherDateMs - selfDateMs)
        : Number.MAX_SAFE_INTEGER;

    if (isStationItem(other)) {
      const coords = getValidItemCoords(other);
      if (!coords || sameCoords(coords, currentCoords)) continue;
      if (usedCoordKeys.has(coordKey(coords))) continue;
      otherSources.push({
        sourceKey: `${other.id}:gps`,
        label: other.title,
        subLabel: other.date,
        coords,
        orderDistance: dateDiff,
        date: other.date,
      });
    } else if (isTransitType(other)) {
      const names = extractTransportEndpointNames(other);
      const startCoords = getValidItemCoords(other);
      if (startCoords && !sameCoords(startCoords, currentCoords) && !usedCoordKeys.has(coordKey(startCoords))) {
        const suffix =
          names.startName && names.startName !== other.title ? `（${names.startName}）` : '';
        otherSources.push({
          sourceKey: `${other.id}:gps`,
          label: `${other.title} A${suffix}`,
          subLabel: other.date,
          coords: startCoords,
          orderDistance: dateDiff,
          date: other.date,
        });
      }
      const endCoords = getValidItemEndCoords(other);
      if (endCoords && !sameCoords(endCoords, currentCoords) && !usedCoordKeys.has(coordKey(endCoords))) {
        const suffix =
          names.endName && names.endName !== other.title ? `（${names.endName}）` : '';
        otherSources.push({
          sourceKey: `${other.id}:gpsEnd`,
          label: `${other.title} B${suffix}`,
          subLabel: other.date,
          coords: endCoords,
          orderDistance: dateDiff,
          date: other.date,
        });
      }
    }
  }

  otherSources.sort((a, b) => {
    if (a.orderDistance !== b.orderDistance) return a.orderDistance - b.orderDistance;
    return (a.date || '').localeCompare(b.date || '');
  });

  const otherDays = mergeSourcesByCoord(otherSources, {
    reason: '其他日期',
    refCoords: null,
    distancePrefix: '',
    idPrefix: 'other',
  }).slice(0, MAX_OTHER_DAY_SUGGESTIONS);

  return {
    recommended,
    reverseTrip,
    dayNodes,
    otherDays,
  };
}

export function isAbnormalSuggestionDistance(distanceKm?: number): boolean {
  return (
    typeof distanceKm === 'number' &&
    Number.isFinite(distanceKm) &&
    distanceKm > ABNORMAL_SEGMENT_DISTANCE_KM
  );
}
