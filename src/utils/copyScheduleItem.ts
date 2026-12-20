import type { ScheduleItem, SharedImageRef } from '../../types';
import { resolveStayDetails, resolveTransitDetails, formatTicketAmount } from './splitCost';
import { fingerprintImage } from '../../utils/imageFingerprint';
import { sanitizeSharedImageRefs } from '../../utils/sharedImages';
import { DEFAULT_MAX_IMAGES_PER_ITEM } from '../../utils/imageService';

export interface ScheduleItemCostSummary {
  hasCost: boolean;
  label?: string;
  amountText?: string;
  breakdownLines?: string[];
  includeInBudget?: boolean;
}

const cloneDeep = <T>(value: T): T => {
  if (value === null || value === undefined) return value;
  return JSON.parse(JSON.stringify(value));
};

/**
 * 檢查行程卡片是否包含任何費用金額，並產出完整的試算摘要明細
 */
export function getScheduleItemCostSummary(item: ScheduleItem | null): ScheduleItemCostSummary {
  if (!item) return { hasCost: false };

  if (item.type === 'stay' && item.stayDetails) {
    const resolved = resolveStayDetails(item.stayDetails, []);
    if (!resolved.isLegacy && typeof resolved.totalAmount === 'number' && resolved.totalAmount > 0) {
      const breakdownLines: string[] = [];
      if (resolved.feeEnabled && resolved.split) {
        breakdownLines.push(
          `手續費 (${(resolved.feeRate * 100).toFixed(1)}%)：+${resolved.currency} ${formatTicketAmount(resolved.split.fee)}`
        );
        breakdownLines.push(`含費合計：${resolved.currency} ${formatTicketAmount(resolved.split.sum)}`);
      }
      if (resolved.nights > 0) {
        breakdownLines.push(`住宿晚數：共 ${resolved.nights} 晚`);
      }
      if (resolved.payerNames.length > 0 && resolved.split?.perPerson !== null && resolved.split?.perPerson !== undefined) {
        const perNightText =
          resolved.split.perPersonPerNight !== null
            ? `（每人每晚約 ${resolved.currency} ${resolved.split.perPersonPerNight.toLocaleString()}）`
            : '';
        breakdownLines.push(
          `分攤試算 (${resolved.payerNames.length} 人)：每人 ${resolved.currency} ${resolved.split.perPerson.toLocaleString()}${perNightText}`
        );
      }
      breakdownLines.push(
        resolved.includeInBudget ? '預算設定：列入旅程總預算' : '預算設定：僅供參考（未列入總預算）'
      );

      return {
        hasCost: true,
        label: '住宿總價',
        amountText: `${resolved.currency} ${resolved.totalAmount.toLocaleString()}`,
        breakdownLines,
        includeInBudget: resolved.includeInBudget,
      };
    }

    if (Number(item.stayDetails.cost) > 0) {
      const base = Number(item.stayDetails.cost);
      const hasFee = Boolean(item.stayDetails.hasServiceFee);
      const feePct = Number(item.stayDetails.serviceFeePercentage) || 0;
      const totalPerPerson = base + (hasFee ? (base * feePct) / 100 : 0);
      const breakdownLines: string[] = [];
      if (hasFee && feePct !== 0) {
        breakdownLines.push(`含稅/手續費 ${feePct}%：每人 ${resolved.currency} ${formatTicketAmount(totalPerPerson)}`);
      }
      if (resolved.participantIds.length > 0) {
        breakdownLines.push(`分攤人數：${resolved.participantIds.length} 人`);
      }
      breakdownLines.push(
        resolved.includeInBudget ? '預算設定：列入旅程總預算' : '預算設定：僅供參考（未列入總預算）'
      );

      return {
        hasCost: true,
        label: '住宿費用',
        amountText: `${item.stayDetails.currency || 'TWD'} ${formatTicketAmount(totalPerPerson)}`,
        breakdownLines,
        includeInBudget: resolved.includeInBudget,
      };
    }
    return { hasCost: false };
  }

  if (item.type === 'flight' && item.flightDetails) {
    const cost = Number(item.flightDetails.cost) || 0;
    if (cost > 0) {
      const curr = item.flightDetails.currency || 'TWD';
      const hasFee = Boolean(item.flightDetails.hasServiceFee);
      const feePct = Number(item.flightDetails.serviceFeePercentage) || 0;
      const feeAmt = hasFee ? (cost * feePct) / 100 : 0;
      const total = cost + feeAmt;
      const participantCount = Array.isArray(item.flightDetails.participants)
        ? item.flightDetails.participants.length
        : 0;
      const includeInBudget = !item.flightDetails.isPotential;
      const breakdownLines: string[] = [];
      if (hasFee && feePct !== 0) {
        breakdownLines.push(`基本票價：${curr} ${formatTicketAmount(cost)} · 含手續費 ${feePct}%`);
      }
      if (participantCount > 0) {
        breakdownLines.push(`分攤人數：${participantCount} 人（總計 ${curr} ${formatTicketAmount(total * participantCount)}）`);
      }
      breakdownLines.push(
        includeInBudget ? '預算設定：列入旅程總預算' : '預算設定：列入潛在花費（預算參考）'
      );

      return {
        hasCost: true,
        label: '機票費用',
        amountText: `${curr} ${formatTicketAmount(total)}`,
        breakdownLines,
        includeInBudget,
      };
    }
    return { hasCost: false };
  }

  if (item.type === 'transport') {
    if (item.transitDetails) {
      const resolved = resolveTransitDetails(item.transitDetails, []);
      const hasTicketCost = resolved.unitPrice > 0 && resolved.split.sum > 0;
      const extraWithAmount = resolved.extraItems.filter((e) => e.amount > 0);
      const hasExtraCost = extraWithAmount.length > 0;

      if (hasTicketCost || hasExtraCost) {
        const breakdownLines: string[] = [];
        if (hasTicketCost) {
          breakdownLines.push(
            `票價試算：${resolved.currency} ${formatTicketAmount(resolved.unitPrice)} × ${resolved.ticketCount} 張 = ${resolved.currency} ${formatTicketAmount(resolved.split.subtotal)}`
          );
          if (resolved.feeEnabled && resolved.feePercentage !== 0) {
            breakdownLines.push(
              `手續費 (${resolved.feePercentage}%)：+${resolved.currency} ${formatTicketAmount(resolved.split.fee)} · 合計 ${resolved.currency} ${formatTicketAmount(resolved.split.sum)}`
            );
          }
          if (resolved.participantIds.length > 0 && resolved.split.perPerson !== null) {
            breakdownLines.push(
              `分攤試算 (${resolved.participantIds.length} 人)：每人 ${resolved.currency} ${formatTicketAmount(resolved.split.perPerson)}`
            );
          }
        }
        extraWithAmount.forEach((extra) => {
          const feeSuffix =
            extra.hasServiceFee && extra.serviceFeePercentage !== 0
              ? `（含 ${extra.serviceFeePercentage}% 手續費）`
              : '';
          breakdownLines.push(
            `額外加價 (${extra.name})：${extra.currency} ${formatTicketAmount(extra.totalWithFee)}${feeSuffix}`
          );
        });
        breakdownLines.push(
          resolved.includeInBudget ? '預算設定：列入旅程總預算' : '預算設定：僅供參考（未列入總預算）'
        );

        if (hasTicketCost) {
          return {
            hasCost: true,
            label: '車票費用',
            amountText: `${resolved.currency} ${formatTicketAmount(resolved.split.sum)}`,
            breakdownLines,
            includeInBudget: resolved.includeInBudget,
          };
        }

        const firstExtra = extraWithAmount[0];
        return {
          hasCost: true,
          label: firstExtra.name || '交通費用',
          amountText: `${firstExtra.currency} ${formatTicketAmount(firstExtra.totalWithFee)}`,
          breakdownLines,
          includeInBudget: resolved.includeInBudget,
        };
      }
      return { hasCost: false };
    }

    if (item.carRental?.hasRental) {
      const rentalCost = Number(item.carRental.rentalCost) || 0;
      const rentalCurr = item.carRental.rentalCurrency || item.carRental.fuelCurrency || 'TWD';
      const hasFee = Boolean(item.carRental.hasServiceFee);
      const feePct = Number(item.carRental.serviceFeePercentage) || 0;
      const baseWithFee = rentalCost + (hasFee && rentalCost > 0 ? (rentalCost * feePct) / 100 : 0);
      const fuelCost = Number(item.carRental.estimatedFuelCost) || 0;
      const expenses = Array.isArray(item.carRental.expenses) ? item.carRental.expenses : [];
      const extraCostTotal = expenses.reduce((acc: number, e: any) => {
        const amt = Number(e.amount) || 0;
        const pct = Number(e.serviceFeePercentage) || 0;
        return acc + amt + (e.hasServiceFee && amt > 0 ? (amt * pct) / 100 : 0);
      }, 0);

      if (rentalCost > 0 || fuelCost > 0 || extraCostTotal > 0) {
        const participantCount = Array.isArray(item.carRental.participants)
          ? item.carRental.participants.length
          : 0;
        const includeInBudget = !item.carRental.isPotential;
        const breakdownLines: string[] = [];
        if (rentalCost > 0) {
          const feeSuffix = hasFee && feePct !== 0 ? `（含 ${feePct}% 手續費）` : '';
          breakdownLines.push(`基本租金 (每人)：${rentalCurr} ${formatTicketAmount(baseWithFee)}${feeSuffix}`);
        }
        expenses.forEach((e: any) => {
          const amt = Number(e.amount) || 0;
          if (amt > 0) {
            const pct = Number(e.serviceFeePercentage) || 0;
            const total = amt + (e.hasServiceFee ? (amt * pct) / 100 : 0);
            breakdownLines.push(`${e.name || '額外費用'} (每人)：${e.currency || rentalCurr} ${formatTicketAmount(total)}`);
          }
        });
        if (fuelCost > 0) {
          breakdownLines.push(`每人預估油資：${item.carRental.fuelCurrency || rentalCurr} ${formatTicketAmount(fuelCost)}`);
        }
        if (participantCount > 0) {
          const perPersonCombined = baseWithFee + extraCostTotal;
          if (perPersonCombined > 0) {
            breakdownLines.push(
              `分攤試算 (${participantCount} 人)：總計 ${rentalCurr} ${formatTicketAmount(perPersonCombined * participantCount)}`
            );
          }
        }
        breakdownLines.push(
          includeInBudget ? '預算設定：列入旅程總預算' : '預算設定：列入潛在花費（預算參考）'
        );

        const displayAmt =
          baseWithFee + extraCostTotal > 0 ? baseWithFee + extraCostTotal : fuelCost;
        return {
          hasCost: true,
          label: '租車費用',
          amountText: `${rentalCurr} ${formatTicketAmount(displayAmt)}`,
          breakdownLines,
          includeInBudget,
        };
      }
      return { hasCost: false };
    }
  }

  if (
    (item.type === 'spot' || item.type === 'food') &&
    item.spotDetails &&
    (item.spotDetails.hasTicket || (item.type === 'food' && Number(item.spotDetails.ticketCost) > 0))
  ) {
    const ticketCost = Number(item.spotDetails.ticketCost) || 0;
    if (ticketCost > 0) {
      const curr = item.spotDetails.currency || 'TWD';
      const hasFee = Boolean(item.spotDetails.hasServiceFee);
      const feePct = Number(item.spotDetails.serviceFeePercentage) || 0;
      const feeAmt = hasFee ? (ticketCost * feePct) / 100 : 0;
      const total = ticketCost + feeAmt;
      const participantCount = Array.isArray(item.spotDetails.participants)
        ? item.spotDetails.participants.length
        : 0;
      const includeInBudget = !item.spotDetails.isPotential;
      const breakdownLines: string[] = [];
      if (hasFee && feePct !== 0) {
        breakdownLines.push(`單人金額：${curr} ${formatTicketAmount(ticketCost)} · 含稅/手續費 ${feePct}%`);
      }
      if (participantCount > 0) {
        breakdownLines.push(`分攤人數：${participantCount} 人（總計 ${curr} ${formatTicketAmount(total * participantCount)}）`);
      }
      breakdownLines.push(
        includeInBudget ? '預算設定：列入旅程總預算' : '預算設定：列入潛在花費（預算參考）'
      );

      return {
        hasCost: true,
        label: item.type === 'food' ? '餐飲費用' : '門票費用',
        amountText: `${curr} ${formatTicketAmount(total)}`,
        breakdownLines,
        includeInBudget,
      };
    }
  }

  return { hasCost: false };
}

export function doesScheduleItemHaveCost(item: ScheduleItem | null): boolean {
  return getScheduleItemCostSummary(item).hasCost;
}

/**
 * 依據原行程項目建立複製到目標日期的新項目資料（不含 id、order 與 routeToNext，由新增儲存時重新配發）
 * - includeCost = true（或原項目無需歸零之應付費用，例如 pass_free 通行證免費方案）：
 *   完整保留所有金額、試算設定、手續費與預算設定
 * - includeCost = false（且原項目含應付費用）：
 *   保留行程資訊（地點、時間、明細、照片等），並將各類金額與費用開關歸零以避免重複計費
 */
export function buildCopiedScheduleItem(
  item: ScheduleItem,
  targetDate: string,
  includeCost: boolean,
  sharePhotos: boolean = false
): Omit<ScheduleItem, 'id'> {
  const {
    id: _ignoredId,
    order: _ignoredOrder,
    routeToNext: _ignoredRouteToNext,
    routeToNextFromEnd: _ignoredRouteToNextFromEnd,
    ...rest
  } = cloneDeep(item);

  const copied: Omit<ScheduleItem, 'id'> = {
    ...rest,
    date: targetDate,
  };

  if (sharePhotos) {
    const ownImages = Array.isArray(item.images)
      ? item.images.filter((img): img is string => typeof img === 'string' && img.length > 0)
      : [];
    const existingRefs = Array.isArray(item.sharedImages) ? item.sharedImages : [];
    if (ownImages.length > 0) {
      const sourceRefs: SharedImageRef[] = ownImages.map((img) => ({
        src: 'schedule',
        fromId: String(item.id),
        hash: fingerprintImage(img),
      }));
      const merged = sanitizeSharedImageRefs([...sourceRefs, ...existingRefs]);
      const capped = merged ? merged.slice(0, DEFAULT_MAX_IMAGES_PER_ITEM) : undefined;
      copied.images = [];
      if (capped && capped.length > 0) {
        copied.sharedImages = capped;
      } else {
        delete copied.sharedImages;
      }
    }
  }

  if (includeCost || !getScheduleItemCostSummary(item).hasCost) {
    return copied;
  }

  if (copied.stayDetails) {
    copied.stayDetails = {
      ...copied.stayDetails,
      totalAmount: undefined,
      cost: undefined,
      feeEnabled: false,
      hasServiceFee: false,
      serviceFee: undefined,
      serviceFeePercentage: undefined,
      isPotential: false,
      includeInBudget: true,
    };
  }

  if (copied.flightDetails) {
    copied.flightDetails = {
      ...copied.flightDetails,
      cost: 0,
      hasServiceFee: false,
      serviceFee: undefined,
      serviceFeePercentage: undefined,
      isPotential: false,
    };
  }

  if (copied.transitDetails) {
    const oldFare = copied.transitDetails.fare;
    copied.transitDetails = {
      ...copied.transitDetails,
      fare: {
        passUsed: 'point_to_point',
        originalPrice: '',
        discountedPrice: '',
        ticketCount: undefined,
        currency: oldFare?.currency || 'TWD',
        hasServiceFee: false,
        serviceFeePercentage: undefined,
        extraFeeName: '',
        seatReservationFee: '',
        seatReservationFeeCurrency: oldFare?.currency || 'TWD',
        extraFeeHasServiceFee: false,
        extraFeeServiceFeePercentage: undefined,
        extraFees: [],
        notes: oldFare?.notes || '',
      },
      isPotential: false,
      includeInBudget: true,
    };
  }

  if (copied.carRental) {
    copied.carRental = {
      ...copied.carRental,
      rentalCost: 0,
      hasServiceFee: false,
      serviceFeePercentage: undefined,
      estimatedFuelCost: 0,
      expenses: [],
      isPotential: false,
    };
  }

  if (copied.spotDetails) {
    copied.spotDetails = {
      ...copied.spotDetails,
      hasTicket: false,
      ticketCost: undefined,
      hasServiceFee: false,
      serviceFee: undefined,
      serviceFeePercentage: undefined,
      isPotential: false,
    };
  }

  return copied;
}
