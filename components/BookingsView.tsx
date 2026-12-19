import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { 
  Plane, Bed, Car, Plus, MapPin, Compass, House, PenTool, Briefcase, 
  Info, Luggage, Navigation, Leaf, Link as LinkIcon, ExternalLink, X, 
  Calendar as CalendarIcon, ArrowRightLeft, Users, Clock, DollarSign, 
  Trash2, Moon, Sparkles, Building, CheckCircle2, TrendingUp, HelpCircle, Camera, Check, Loader2
} from 'lucide-react';
import { BookingFlight, BookingAccommodation, BookingCarRental, BookingTicket, Currency, Member, ScheduleItem, SharedImageBookingCollection } from '../types';
import { ToggleSwitch, PhotoUploadSection, DeleteItemConfirmModal } from './modals';
import { countReferencesToSource, getBookingDisplayLabel } from '../utils/sharedImages';
import { DateTimePickerField, TimePickerField, DatePickerField } from './TimePickerComponents';
import { TransportCard } from './transport/TransportCard';
import { bookingFlightToTransport } from './transport/adapters';
import { Lightbox } from './Lightbox';
import { AutoWrapInput } from './AutoWrapInput';
import { Avatar } from '../src/avatar/Avatar';
import { formatTripErrorMessage, TRIP_READONLY_NOTICE } from '../src/utils/tripLimits';
import { getExchangeRate as getUnifiedExchangeRate, getAllowedCurrencyCodes, isTwdCurrency, formatMissingRateWarning } from '../utils/currency';
import { resolveParticipantIds } from '../src/utils/participants';
import { formatTicketAmount } from '../src/utils/splitCost';
import { MochiAvatar } from './MochiAvatar';
import { JournalSticker, WashiTape } from './JournalDecorations';
import { addDays, diffDays, formatLocalDate, formatLocalDateTime, parseLocalDate } from '../utils/dateUtils';
import { normalizeSafeHttpUrl } from '../utils/safeUrl';
import { randomId } from '../utils/secureRandom';

interface BookingsViewProps {
  tripId?: string;
  onOpenLightbox?: (images: string[], index: number) => void;
  flights: BookingFlight[];
  accommodations: BookingAccommodation[];
  carRentals: BookingCarRental[];
  tickets: BookingTicket[];
  currencies: Currency[];
  members: Member[];
  onAddFlight: (flight: BookingFlight) => Promise<void> | void;
  onUpdateFlight: (flight: BookingFlight) => Promise<void> | void;
  onDeleteFlight: (id: string | number) => Promise<void> | void;
  onUpdateAccommodation: (acc: BookingAccommodation) => Promise<void> | void;
  onDeleteAccommodation: (id: string | number) => Promise<void> | void;
  onAddAccommodation: (acc: BookingAccommodation) => Promise<void> | void;
  onAddCar: (car: BookingCarRental) => Promise<void> | void;
  onUpdateCar: (car: BookingCarRental) => Promise<void> | void;
  onDeleteCar: (id: string | number) => Promise<void> | void;
  onAddTicket: (ticket: BookingTicket) => Promise<void> | void;
  onUpdateTicket: (ticket: BookingTicket) => Promise<void> | void;
  onDeleteTicket: (id: string | number) => Promise<void> | void;
  isReadOnly?: boolean;
  scheduleItems?: ScheduleItem[];
}

export const BookingsView: React.FC<BookingsViewProps> = ({ 
    tripId, onOpenLightbox,
    flights, accommodations, carRentals, tickets, currencies, members,
    onAddFlight, onUpdateFlight, onDeleteFlight, 
    onUpdateAccommodation, onDeleteAccommodation, onAddAccommodation, 
    onAddCar, onUpdateCar, onDeleteCar, onAddTicket, onUpdateTicket, onDeleteTicket,
    isReadOnly = false,
    scheduleItems = [],
}) => {
  const [subTab, setSubTab] = useState<'flight' | 'hotel' | 'car'>('flight');

  // Modal states
  const [showFlightModal, setShowFlightModal] = useState(false);
  const [editingFlight, setEditingFlight] = useState<BookingFlight | null>(null);

  const [showAccModal, setShowAccModal] = useState(false);
  const [editingAcc, setEditingAcc] = useState<BookingAccommodation | null>(null);
  
  const [showCarModal, setShowCarModal] = useState(false);
  const [editingCar, setEditingCar] = useState<BookingCarRental | null>(null);

  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [localLightbox, setLocalLightbox] = useState<{ images: string[]; index: number } | null>(null);
  const [pendingReferencedDelete, setPendingReferencedDelete] = useState<{
    col: SharedImageBookingCollection;
    id: string | number;
    label: string;
    refCount: number;
    closeModalAfter?: boolean;
  } | null>(null);

  const executeBookingDelete = async (
    col: SharedImageBookingCollection,
    id: string | number,
    closeModalAfter?: boolean
  ) => {
    setIsSaving(true);
    setSaveError(null);
    try {
      if (col === 'flights') {
        await onDeleteFlight(id);
        if (closeModalAfter) setShowFlightModal(false);
      } else if (col === 'accommodations') {
        await onDeleteAccommodation(id);
        if (closeModalAfter) setShowAccModal(false);
      } else {
        await onDeleteCar(id);
        if (closeModalAfter) setShowCarModal(false);
      }
    } catch (err: any) {
      console.error('刪除預訂失敗:', err);
      setSaveError(formatTripErrorMessage(err, '刪除失敗，請稍後再試。'));
    } finally {
      setIsSaving(false);
    }
  };

  const openLightbox = (images: string[], index: number) => {
    if (onOpenLightbox) {
      onOpenLightbox(images, index);
    } else {
      setLocalLightbox({ images, index });
    }
  };

  const renderBookingPhotoBanner = (
    images: string[],
    title: string,
    offsetY: number = 50,
    variant: 'top' | 'middle' | 'bottom' = 'middle'
  ) => {
    if (!images || images.length === 0) return null;
    const containerClass =
      variant === 'top'
        ? 'relative w-full h-[224px] overflow-hidden border-b-2 border-beige-dark group/photo cursor-pointer bg-gray-100'
        : variant === 'bottom'
          ? 'relative w-full rounded-2xl overflow-hidden border-2 border-beige-dark shadow-sm group/photo cursor-pointer bg-gray-100 mt-2'
          : 'relative w-full rounded-2xl overflow-hidden border-2 border-beige-dark shadow-sm group/photo cursor-pointer bg-gray-100';

    return (
      <div
        className={containerClass}
        onClick={(e) => {
          e.stopPropagation();
          openLightbox(images, 0);
        }}
      >
        <img
          src={images[0]}
          alt={title}
          className={`w-full ${variant === 'top' ? 'h-full' : 'h-[224px]'} object-cover transition-transform duration-500 group-hover/photo:scale-105`}
          style={{ objectPosition: `center ${offsetY}%` }}
          referrerPolicy="no-referrer"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover/photo:opacity-100 transition-opacity flex items-end justify-between p-3 text-white">
          <span className="text-xs font-black drop-shadow-md">點擊查看大圖</span>
          <span className="text-[11px] font-bold bg-black/40 backdrop-blur-md px-2 py-0.5 rounded-full drop-shadow-md flex items-center gap-1">
            <Camera size={12} /> {images.length > 1 ? `${images.length} 張相片` : '相片'}
          </span>
        </div>
        {images.length > 1 && (
          <div className="absolute bottom-2.5 right-2.5 bg-cocoa/75 backdrop-blur-md text-white text-[10px] font-black px-2.5 py-1 rounded-full shadow-sm flex items-center gap-1 border border-white/20">
            <Camera size={11} />
            <span>1/{images.length}</span>
          </div>
        )}
      </div>
    );
  };

  // Helper for Cost Calculation
  const calculateTotal = (cost: number, hasFee: boolean, feePct: number) => {
      if (!hasFee) return cost;
      return cost + (cost * Number(feePct) / 100);
  };

  // Helper for Exchange Rate (from trip settings only)
  const getExchangeRate = (code: string) => getUnifiedExchangeRate(code, currencies);

  const CostPreview = ({ cost, currency, hasFee, feePct }: any) => {
      const numericCost = Number(cost) || 0;
      if (!cost || numericCost <= 0) return null;
      const total = calculateTotal(numericCost, hasFee, Number(feePct) || 0);
      const rate = getExchangeRate(currency);
      const isTwd = isTwdCurrency(currency);
      const twd = rate !== null ? Math.round(total * rate) : null;

      return (
          <div className="mt-2 bg-gray-50 p-3 rounded-xl border border-dashed border-gray-200 space-y-1">
              <div className="flex justify-between items-center">
                  <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">總計 (含稅)</span>
                  <span className="text-sm font-black text-cocoa font-sans tabular-nums tracking-tight">{currency} {formatTicketAmount(total)}</span>
              </div>
              {!isTwd && (
                  twd !== null ? (
                      <div className="flex justify-between items-center border-t border-gray-100 pt-1">
                          <span className="text-[10px] font-black text-sage uppercase tracking-widest">約台幣 (TWD)</span>
                          <span className="text-sm font-black text-sage font-sans tabular-nums tracking-tight">${twd.toLocaleString()}</span>
                      </div>
                  ) : (
                      <div className="border-t border-gray-100 pt-1 text-[10px] font-bold text-amber-600">
                          {formatMissingRateWarning(currency)}
                      </div>
                  )
              )}
          </div>
      );
  };

  // --- Flight Logic ---
  const toLocalDateTimeStr = (d: Date) => formatLocalDateTime(d);

  const parseBookingDateTime = (raw?: string): Date => {
      if (!raw) return new Date(NaN);
      const s = raw.trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return parseLocalDate(s);
      const dtMatch = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})/.exec(s);
      if (dtMatch) {
          const base = parseLocalDate(dtMatch[1]);
          if (Number.isNaN(base.getTime())) return new Date(NaN);
          base.setHours(Number(dtMatch[2]), Number(dtMatch[3]), 0, 0);
          return base;
      }
      return new Date(s);
  };

  const normalizeDateTimeInput = (val?: string, fallbackTime?: string) => {
      if (!val) return '';
      if (val.includes('T')) return val.slice(0, 16);
      if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
          const t = fallbackTime && /^\d{2}:\d{2}$/.test(fallbackTime) ? fallbackTime : '09:00';
          return `${val}T${t}`;
      }
      return val;
  };

  const openFlightEdit = (flight?: BookingFlight) => {
      if (isReadOnly) return;
      setIsUploadingPhoto(false);
      setIsSaving(false);
      setSaveError(null);
      if (flight) {
          const normDate = normalizeDateTimeInput(flight.date, flight.depTime);
          const normArrivalDate = normalizeDateTimeInput(flight.arrivalDate || flight.date, flight.arrTime);
          const normReturnDate = normalizeDateTimeInput(flight.returnDate);
          const normReturnArrivalDate = normalizeDateTimeInput(flight.returnArrivalDate);
          const parsedDep = normDate.includes('T') ? normDate.slice(11, 16) : '';
          const parsedArr = normArrivalDate.includes('T') ? normArrivalDate.slice(11, 16) : '';
          const resolvedDepTime = (parsedDep && parsedDep !== '00:00')
              ? parsedDep
              : ((flight.depTime && flight.depTime !== '00:00') ? flight.depTime : parsedDep);
          const resolvedArrTime = (parsedArr && parsedArr !== '00:00')
              ? parsedArr
              : ((flight.arrTime && flight.arrTime !== '00:00') ? flight.arrTime : parsedArr);

          const resolvedFlightParts = Array.isArray(flight.participants) && flight.participants.length > 0
              ? resolveParticipantIds(flight.participants, members)
              : null;

          setEditingFlight({
              ...flight,
              date: resolvedDepTime && normDate ? `${normDate.slice(0, 10)}T${resolvedDepTime}` : normDate,
              arrivalDate: resolvedArrTime && normArrivalDate ? `${normArrivalDate.slice(0, 10)}T${resolvedArrTime}` : normArrivalDate,
              returnDate: normReturnDate,
              returnArrivalDate: normReturnArrivalDate,
              depTime: resolvedDepTime || '',
              arrTime: resolvedArrTime || '',
              participants: resolvedFlightParts
                  ? [...resolvedFlightParts.participantIds, ...resolvedFlightParts.missingEntries]
                  : members.map(m => m.id),
              images: flight.images || [],
              photoPlacement: flight.photoPlacement || 'middle',
              photoOffsetY: flight.photoOffsetY ?? 50
          });
      } else {
          const nowLocal = toLocalDateTimeStr(new Date());
          const nowTime = nowLocal.slice(11, 16);
          const newFlight: BookingFlight = {
              id: randomId(),
              airline: '',
              code: '',
              date: nowLocal,
              arrivalDate: nowLocal,
              origin: 'TPE',
              originCity: '台北',
              dest: 'PUS',
              destCity: '釜山',
              depTime: nowTime,
              arrTime: nowTime,
              duration: '',
              returnDuration: '',
              aircraft: '',
              checkedBag: '',
              carryOnBag: '',
              baggage: '',
              color: 'bg-blue-500', 
              purchaseDate: nowLocal.slice(0, 10),
              platform: '',
              type: '來回', 
              tripType: 'roundtrip',
              cost: 0,
              currency: 'TWD',
              hasServiceFee: false,
              serviceFeePercentage: 0,
              participants: members.map(m => m.id),
              note: '',
              departureAirport: '',
              arrivalAirport: '',
              images: [],
              photoPlacement: 'middle',
              photoOffsetY: 50
          };
          setEditingFlight(newFlight);
      }
      setShowFlightModal(true);
  };

  const saveFlight = async () => {
      if (isReadOnly || !editingFlight || isSaving || isUploadingPhoto) return;
      if ((Number(editingFlight.cost) || 0) > 0 && (!editingFlight.participants || editingFlight.participants.length === 0)) {
          setSaveError('請至少選一位分攤的人');
          return;
      }
      setIsSaving(true);
      setSaveError(null);
      try {
          const syncedFlight: BookingFlight = {
              ...editingFlight,
              depTime: editingFlight.date?.includes('T')
                  ? editingFlight.date.slice(11, 16)
                  : (editingFlight.depTime || ''),
              arrTime: editingFlight.arrivalDate?.includes('T')
                  ? editingFlight.arrivalDate.slice(11, 16)
                  : (editingFlight.arrTime || ''),
          };
          if (flights.find(f => String(f.id) === String(syncedFlight.id))) {
             await onUpdateFlight(syncedFlight);
          } else {
             await onAddFlight(syncedFlight);
          }
          setShowFlightModal(false);
      } catch (err: any) {
          console.error('保存航班失敗:', err);
          setSaveError(formatTripErrorMessage(err, '儲存失敗，若相片過多或檔案過大請嘗試減少張數後再試。'));
      } finally {
          setIsSaving(false);
      }
  };

  const deleteFlight = async () => {
      if (isReadOnly || !editingFlight || isSaving) return;
      const refCount = countReferencesToSource({
          scheduleItems,
          src: 'booking',
          col: 'flights',
          fromId: editingFlight.id,
      });
      if (refCount > 0) {
          setPendingReferencedDelete({
              col: 'flights',
              id: editingFlight.id,
              label: getBookingDisplayLabel('flights', editingFlight),
              refCount,
              closeModalAfter: true,
          });
          return;
      }
      if (window.confirm('確定刪除此航班？')) {
          await executeBookingDelete('flights', editingFlight.id, true);
      }
  };

  const toggleFlightParticipant = (id: string) => {
      if (!editingFlight) return;
      const current = editingFlight.participants || [];
      const updated = current.includes(id) 
          ? current.filter(p => p !== id) 
          : [...current, id];
      setEditingFlight({ ...editingFlight, participants: updated });
  };

  // --- Accommodation Logic ---
  const calculateStayNights = (inDate?: string, outDate?: string, fallbackNights?: number) => {
      if (!inDate || !outDate) return fallbackNights || 1;
      const inDay = inDate.trim().slice(0, 10);
      const outDay = outDate.trim().slice(0, 10);
      const nights = diffDays(inDay, outDay);
      if (Number.isFinite(nights) && nights > 0) {
          return nights;
      }
      return fallbackNights || 1;
  };

  const openAccEdit = (acc?: BookingAccommodation) => {
      if (isReadOnly) return;
      setIsUploadingPhoto(false);
      setIsSaving(false);
      setSaveError(null);
      if(acc) {
          const stayNights = calculateStayNights(acc.checkInDate, acc.checkOutDate, acc.nights);
          const existingImages = (acc.images && acc.images.length > 0) ? acc.images : (acc.photos || []);
          const resolvedAccParts = Array.isArray(acc.participants) && acc.participants.length > 0
              ? resolveParticipantIds(acc.participants, members)
              : null;
          setEditingAcc({
              ...acc,
              nights: stayNights,
              participants: resolvedAccParts
                  ? [...resolvedAccParts.participantIds, ...resolvedAccParts.missingEntries]
                  : members.map(m => m.id),
              photos: undefined,
              images: existingImages,
              photoPlacement: acc.photoPlacement || 'middle',
              photoOffsetY: acc.photoOffsetY ?? 50
          });
      } else {
          const todayStr = formatLocalDate(new Date());
          const localToday = `${todayStr}T15:00`;
          const localTomorrow = `${addDays(todayStr, 1)}T11:00`;

          setEditingAcc({ 
              id: randomId(), 
              name: '', 
              city: '', 
              platform: '',
              ref: '',
              address: '',
              gps: '',
              url: '',
              checkInDate: localToday, 
              checkOutDate: localTomorrow,
              checkInTime: '15:00',
              latestCheckInTime: '22:00',
              checkOutTime: '11:00',
              checkIn: '15:00',
              nights: 1,
              cost: 0,
              currency: 'TWD',
              hasServiceFee: false,
              serviceFeePercentage: 0,
              participants: members.map(m => m.id),
              pax: 2,
              images: [],
              photoPlacement: 'middle',
              photoOffsetY: 50,
              note: '',
              isPotential: false
          });
      }
      setShowAccModal(true);
  };

  const saveAcc = async () => {
      if (isReadOnly || !editingAcc || isSaving || isUploadingPhoto) return;
      if ((Number(editingAcc.cost) || 0) > 0 && (!editingAcc.participants || editingAcc.participants.length === 0)) {
          setSaveError('請至少選一位分攤的人');
          return;
      }
      setIsSaving(true);
      setSaveError(null);
      try {
          const stayNights = calculateStayNights(editingAcc.checkInDate, editingAcc.checkOutDate, editingAcc.nights);
          const syncedImages = editingAcc.images || editingAcc.photos || [];
          const accToSave: BookingAccommodation = { ...editingAcc, nights: stayNights, images: syncedImages, photos: undefined };
          if (accommodations.find(a => String(a.id) === String(editingAcc.id))) {
              await onUpdateAccommodation(accToSave);
          } else {
              await onAddAccommodation(accToSave);
          }
          setShowAccModal(false);
      } catch (err: any) {
          console.error('保存住宿失敗:', err);
          setSaveError(formatTripErrorMessage(err, '儲存失敗，若相片過多或檔案過大請嘗試減少張數後再試。'));
      } finally {
          setIsSaving(false);
      }
  };

  const toggleAccParticipant = (id: string) => {
      if (!editingAcc) return;
      const current = editingAcc.participants || [];
      const updated = current.includes(id) 
          ? current.filter(p => p !== id) 
          : [...current, id];
      setEditingAcc({ ...editingAcc, participants: updated });
  };

  // Direct Link or Smart Navigation Handler (directly opens web URLs or searches address without pasting raw URLs into Google search)
  const openMapNav = (options: { address?: string; gps?: string; name?: string; city?: string }) => {
      const { address, gps, name, city } = options;
      const target = (address || gps || '').trim();

      // If user provided an address / link / GPS
      if (target) {
          // If it is a web URL or Google Maps share link (http://, https://, maps.app.goo.gl, goo.gl, www., etc.)
          if (/^(https?:\/\/|www\.|maps\.app\.goo\.gl|goo\.gl)/i.test(target)) {
              const safeUrl = normalizeSafeHttpUrl(target);
              if (safeUrl) {
                  window.open(safeUrl, '_blank', 'noopener,noreferrer');
              }
              return;
          }

          // If plain text address / place name, search on Google Maps
          window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(target)}`, '_blank', 'noopener,noreferrer');
          return;
      }

      // Fallback: If no address/gps given, search by city and name
      const fallbackPlace = [city, name].filter(Boolean).join(' ').trim();
      if (fallbackPlace) {
          window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fallbackPlace)}`, '_blank', 'noopener,noreferrer');
      }
  };

  const openWebLink = (url?: string) => {
      const safeUrl = normalizeSafeHttpUrl(url);
      if (!safeUrl) return;
      window.open(safeUrl, '_blank', 'noopener,noreferrer');
  };

  const openNav = (address: string, gps?: string) => {
      openMapNav({ address, gps });
  };

  // --- Car Logic ---
  const openCarEdit = (car?: BookingCarRental) => {
      if (isReadOnly) return;
      setIsUploadingPhoto(false);
      setIsSaving(false);
      setSaveError(null);
      if (car) {
          const resolvedCarParts = Array.isArray(car.participants) && car.participants.length > 0
              ? resolveParticipantIds(car.participants, members)
              : null;
          setEditingCar({
              ...car,
              participants: resolvedCarParts
                  ? [...resolvedCarParts.participantIds, ...resolvedCarParts.missingEntries]
                  : members.map(m => m.id),
              images: car.images || [],
              photoPlacement: car.photoPlacement || 'middle',
              photoOffsetY: car.photoOffsetY ?? 50
          });
      } else {
          const nowLocal = formatLocalDateTime(new Date());
          const tomorrowLocal = `${addDays(nowLocal.slice(0, 10), 1)}T${nowLocal.slice(11, 16)}`;
          const initialCar: BookingCarRental = { 
              id: randomId(),
              company: '', platform: '', carModel: '', ref: '', 
              pickupDate: nowLocal, pickupTime: '10:00', pickupLocation: '', 
              returnDate: tomorrowLocal, returnTime: '10:00', returnLocation: '', 
              gps: '', url: '', note: '', 
              price: 0, currency: 'TWD', hasServiceFee: false, serviceFeePercentage: 0, 
              pax: 4, participants: members.map(m => m.id),
              hasRental: true,
              images: [],
              photoPlacement: 'middle',
              photoOffsetY: 50
          };
          setEditingCar(initialCar);
      }
      setShowCarModal(true);
  };

  const saveCar = async () => {
      if (isReadOnly || !editingCar || isSaving || isUploadingPhoto) return;
      if ((Number(editingCar.price) || 0) > 0 && (!editingCar.participants || editingCar.participants.length === 0)) {
          setSaveError('請至少選一位分攤的人');
          return;
      }
      setIsSaving(true);
      setSaveError(null);
      try {
          if (carRentals.find(c => String(c.id) === String(editingCar.id))) {
              await onUpdateCar(editingCar);
          } else {
              await onAddCar(editingCar);
          }
          setShowCarModal(false);
      } catch (err: any) {
          console.error('保存租車失敗:', err);
          setSaveError(formatTripErrorMessage(err, '儲存失敗，若相片過多或檔案過大請嘗試減少張數後再試。'));
      } finally {
          setIsSaving(false);
      }
  };

  const deleteCar = async () => {
      if (isReadOnly || !editingCar || isSaving) return;
      const refCount = countReferencesToSource({
          scheduleItems,
          src: 'booking',
          col: 'carRentals',
          fromId: editingCar.id,
      });
      if (refCount > 0) {
          setPendingReferencedDelete({
              col: 'carRentals',
              id: editingCar.id,
              label: getBookingDisplayLabel('carRentals', editingCar),
              refCount,
              closeModalAfter: true,
          });
          return;
      }
      if (window.confirm('確定刪除此租車紀錄？')) {
          await executeBookingDelete('carRentals', editingCar.id, true);
      }
  };

  const toggleCarParticipant = (id: string) => {
      if (!editingCar) return;
      const current = editingCar.participants || [];
      const updated = current.includes(id) 
          ? current.filter(p => p !== id) 
          : [...current, id];
      setEditingCar({ ...editingCar, participants: updated });
  };

  return (
    <div className="w-full lg:p-0">
        <div className="sticky top-0 z-30 bg-beige/95 backdrop-blur-md px-4 py-3 border-b border-beige-dark/50 mb-5 lg:static lg:bg-transparent lg:p-0 lg:border-none lg:mb-8">
            <div className="bg-white p-1.5 rounded-full flex text-sm font-bold text-gray-400 border-2 border-beige-dark shadow-sm w-full max-w-lg mx-auto lg:mx-0">
                {[
                    { id: 'flight', label: '機票', icon: Plane },
                    { id: 'hotel', label: '住宿', icon: Bed },
                    { id: 'car', label: '租車', icon: Car }
                ].map((tab) => {
                    const Icon = tab.icon;
                    return (
                        <button 
                            key={tab.id}
                            onClick={() => setSubTab(tab.id as any)} 
                            className={`flex-1 py-2.5 rounded-full transition-all flex items-center justify-center gap-1.5 
                                ${subTab === tab.id 
                                ? 'bg-sage text-white shadow-md' 
                                : 'hover:bg-sage-light text-gray-400'}`}
                        >
                            <Icon size={14} />
                            <span className="text-xs sm:text-sm">{tab.label}</span>
                        </button>
                    )
                })}
            </div>
        </div>

        <div className="px-4 pb-20 lg:p-0 lg:pb-0 min-h-[50vh]">
            {isReadOnly && (
              <div className="mb-4 rounded-2xl bg-[#F6DEDE] border border-[#E5B8B8] px-4 py-2.5 text-xs font-bold text-[#8A2A2A]">
                {TRIP_READONLY_NOTICE}
              </div>
            )}
            {subTab === 'flight' && (
                <div className="space-y-4 animate-scale-in">
                    <div className="mb-4">
                        <button 
                            type="button"
                            disabled={isReadOnly}
                            onClick={() => openFlightEdit()} 
                            title={isReadOnly ? TRIP_READONLY_NOTICE : '新增機票'}
                            className="w-full py-3 rounded-2xl border-2 border-dashed border-gray-300 text-gray-400 font-black hover:bg-white hover:border-sage transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:border-gray-300"
                        >
                            <Plus size={16}/> 新增機票
                        </button>
                    </div>

                    {flights.length > 0 && (
                        <div className="space-y-4">
                            {flights.map((flight) => {
                                const transportItems = bookingFlightToTransport(flight);
                                return (
                                    <div key={flight.id} className="space-y-3">
                                        {transportItems.map((item) => (
                                            <TransportCard
                                                key={item.id}
                                                item={item}
                                                defaultExpanded={false}
                                                onEdit={isReadOnly ? undefined : () => openFlightEdit(flight)}
                                                onDelete={isReadOnly ? undefined : () => {
                                                    const refCount = countReferencesToSource({
                                                        scheduleItems,
                                                        src: 'booking',
                                                        col: 'flights',
                                                        fromId: flight.id,
                                                    });
                                                    if (refCount > 0) {
                                                        setPendingReferencedDelete({
                                                            col: 'flights',
                                                            id: flight.id,
                                                            label: getBookingDisplayLabel('flights', flight),
                                                            refCount,
                                                            closeModalAfter: false,
                                                        });
                                                        return;
                                                    }
                                                    onDeleteFlight(flight.id);
                                                }}
                                                onOpenLightbox={openLightbox}
                                            />
                                        ))}
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    {flights.length === 0 && (
                        <div className="relative text-center py-14 px-6 bg-white rounded-[2.5rem] mochi-stitch-border flex flex-col items-center justify-center">
                            <WashiTape tone="sage" className="absolute -top-2 left-1/2 -translate-x-1/2 -rotate-1" />
                            <div className="relative mb-2">
                                <MochiAvatar size={74} variant="travel" interactive={false} ariaLabel="準備出發的 Mochi" />
                                <JournalSticker type="plane" size={18} className="absolute -right-2 top-0 rotate-12" />
                            </div>
                            <p className="text-[color:var(--mochi-cocoa,#5A4D41)] font-black text-lg">尚未新增機票</p>
                            {!isReadOnly && (
                              <p className="text-xs text-[color:var(--mochi-cocoa-light,#7A6D61)] mt-1">點擊上方按鈕新增第一筆機票資料</p>
                            )}
                        </div>
                    )}
                </div>
            )}

            {/* Accommodation Tab */}
            {subTab === 'hotel' && (
                <div className="animate-scale-in">
                    <div className="mb-4">
                        <button
                          type="button"
                          disabled={isReadOnly}
                          onClick={() => openAccEdit()}
                          title={isReadOnly ? TRIP_READONLY_NOTICE : '新增住宿'}
                          className="w-full py-3 rounded-2xl border-2 border-dashed border-gray-300 text-gray-400 font-black hover:bg-white hover:border-sage transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:border-gray-300"
                        >
                            <Plus size={16}/> 新增住宿
                        </button>
                    </div>

                    {accommodations.length === 0 ? (
                        <div className="relative text-center py-14 px-6 bg-white rounded-[2.5rem] mochi-stitch-border flex flex-col items-center justify-center">
                            <WashiTape tone="amber" className="absolute -top-2 left-1/2 -translate-x-1/2 rotate-1" />
                            <div className="relative mb-2">
                                <MochiAvatar size={72} variant="sleepy" interactive={false} ariaLabel="尚未新增住宿的 Mochi" />
                                <JournalSticker type="suitcase" size={18} className="absolute -right-2 bottom-1 rotate-12" />
                            </div>
                            <p className="text-[color:var(--mochi-cocoa,#5A4D41)] font-black text-lg">尚未新增住宿</p>
                            <p className="text-[color:var(--mochi-cocoa-light,#7A6D61)] text-xs font-bold mt-1">點擊上方按鈕新增飯店、民宿或 Airbnb 資訊</p>
                        </div>
                    ) : (
                    <div className="space-y-5">
                    {accommodations.map(acc => {
                        const stayNights = calculateStayNights(acc.checkInDate, acc.checkOutDate, acc.nights);
                        const totalCost = calculateTotal(acc.cost, acc.hasServiceFee, acc.serviceFeePercentage);
                        const accResolvedParts = resolveParticipantIds(acc.participants, members);
                        const accSplitCount = accResolvedParts.totalCount;
                        const perPerson = accSplitCount > 0 ? Math.round(totalCost / accSplitCount) : 0;
                        const accRate = getExchangeRate(acc.currency);
                        const checkInParsed = parseBookingDateTime(acc.checkInDate);
                        const checkOutParsed = parseBookingDateTime(acc.checkOutDate);
                        const checkInDisplay = checkInParsed.toLocaleDateString('zh-TW', {month:'numeric', day:'numeric'}) + ' ' + checkInParsed.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'});
                        const checkOutDisplay = checkOutParsed.toLocaleDateString('zh-TW', {month:'numeric', day:'numeric'}) + ' ' + checkOutParsed.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'});
                        const hasAddress = !!(acc.address && acc.address.trim());
                        const accImages = (acc.images && acc.images.length > 0) ? acc.images : (acc.photos || []);
                        const accPlacement = acc.photoPlacement || 'middle';
                        const accOffsetY = acc.photoOffsetY ?? 50;
                        return (
                        <div 
                            key={acc.id} 
                            onClick={isReadOnly ? undefined : () => openAccEdit(acc)} 
                            className={`bg-white rounded-[2rem] shadow-sm border-2 border-beige-dark flex flex-col transition-all relative overflow-hidden ${isReadOnly ? '' : 'hover:shadow-md cursor-pointer group active:scale-[0.995]'}`}
                        >
                            {/* 頂部封面橫幅 */}
                            {accPlacement === 'top' && renderBookingPhotoBanner(accImages, acc.name || '住宿相片', accOffsetY, 'top')}

                            <div className="p-5 sm:p-6 space-y-4">
                                {/* Card Top Category & Duration Pills */}
                                <div className="flex items-center justify-between gap-2">
                                    <div className="flex flex-wrap gap-1.5 items-center">
                                        <div className="bg-beige-light px-3 py-1 rounded-full text-xs font-black text-cocoa border border-beige-dark flex items-center gap-1.5 shadow-2xs">
                                            <Leaf size={12} className="text-sage"/>
                                            {acc.platform || '住宿預訂'}
                                        </div>
                                        {acc.city && (
                                            <div className="bg-purple-600 text-white px-2.5 py-0.5 rounded-full text-[11px] font-black shadow-2xs">
                                                {acc.city}
                                            </div>
                                        )}
                                        {acc.isPotential && (
                                            <div className="bg-amber-500 text-white px-2.5 py-0.5 rounded-full text-[11px] font-black shadow-2xs flex items-center gap-1">
                                                <Sparkles size={11} /> 潛在預算
                                            </div>
                                        )}
                                    </div>
                                    <div className="bg-purple-50 text-purple-700 px-3 py-1 rounded-full text-xs font-black border border-purple-200 shadow-2xs flex items-center gap-1">
                                        <Moon size={12} /> {stayNights} 晚
                                    </div>
                                </div>

                                {/* Card Title & Cost */}
                                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                                    <div>
                                        <h3 className="text-xl font-black text-cocoa leading-snug group-hover:text-purple-700 transition-colors">
                                            {acc.name || '未命名住宿'}
                                        </h3>
                                        {acc.ref && (
                                            <div className="flex items-center gap-2 text-xs font-bold text-gray-400 mt-0.5">
                                                <span>確認碼: {acc.ref}</span>
                                            </div>
                                        )}
                                    </div>
                                    <div className="sm:text-right">
                                        <div className="text-2xl font-black text-cocoa font-sans tabular-nums tracking-tight">{acc.currency} {formatTicketAmount(totalCost)}</div>
                                        {!isTwdCurrency(acc.currency) && (
                                            accRate !== null ? (
                                                <div className="text-xs font-bold text-sage font-sans tabular-nums tracking-tight">≈ NT$ {Math.round(totalCost * accRate).toLocaleString()}</div>
                                            ) : (
                                                <div className="text-[11px] font-bold text-amber-600">{formatMissingRateWarning(acc.currency)}</div>
                                            )
                                        )}
                                        <div className="text-[10px] font-bold text-gray-400">總金額 {acc.hasServiceFee ? `(含稅 ${acc.serviceFeePercentage}%)` : '(含稅)'}</div>
                                    </div>
                                </div>

                                {/* Check-in & Check-out time badge */}
                                <div className="bg-gray-50/80 rounded-2xl p-3.5 border border-beige-dark flex justify-between items-center relative">
                                    <div className="text-center pl-2">
                                        <div className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-0.5">入住時間</div>
                                        <div className="text-[15px] sm:text-base font-black text-cocoa font-sans tabular-nums tracking-tight">{checkInDisplay}</div>
                                    </div>
                                    <div className="flex-1 border-b-2 border-dashed border-gray-300 mx-3 sm:mx-6 relative top-[-6px]">
                                        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-gray-50 px-2 text-purple-400">
                                            <House size={14}/>
                                        </div>
                                    </div>
                                    <div className="text-center pr-2">
                                        <div className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-0.5">退房時間</div>
                                        <div className="text-[15px] sm:text-base font-black text-cocoa font-sans tabular-nums tracking-tight">{checkOutDisplay}</div>
                                    </div>
                                </div>

                                {/* 卡片中間相片橫幅 (預設) */}
                                {accPlacement === 'middle' && renderBookingPhotoBanner(accImages, acc.name || '住宿相片', accOffsetY, 'middle')}

                                {/* Location & Map Search Row - strictly bound to address field */}
                                <div className="space-y-2.5 pt-1">
                                    {hasAddress ? (
                                        <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-purple-50/50 border border-purple-100 text-xs font-bold text-cocoa flex-wrap sm:flex-nowrap">
                                            <div className="flex items-center gap-2 flex-1 min-w-0">
                                                <MapPin size={14} className="text-purple-600 flex-shrink-0"/>
                                                <span className="break-words flex-1 leading-snug">{acc.address}</span>
                                            </div>
                                            <button 
                                                onClick={(e) => {
                                                    e.stopPropagation(); 
                                                    openMapNav({ address: acc.address });
                                                }} 
                                                className="px-2.5 py-1 rounded-lg bg-white hover:bg-purple-100 text-purple-700 border border-purple-200 shadow-2xs text-[11px] font-black flex items-center gap-1 flex-shrink-0 transition-colors"
                                                title="開啟地圖或直接導航"
                                            >
                                                <Navigation size={12}/> 地圖搜尋
                                            </button>
                                        </div>
                                    ) : (
                                        <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-gray-50/80 border border-gray-200 text-xs font-bold text-gray-400">
                                            <div className="flex items-center gap-2 flex-1 min-w-0">
                                                <MapPin size={14} className="text-gray-400 flex-shrink-0"/>
                                                <span className="break-words italic">{isReadOnly ? '尚未設定地址' : '尚未設定地址 (點擊卡片編輯)'}</span>
                                            </div>
                                        </div>
                                    )}

                                    {/* Note */}
                                    {acc.note && (
                                        <div className="flex items-start gap-2 text-xs font-bold text-amber-700 bg-amber-50 p-2.5 rounded-xl border border-amber-100">
                                            <Info size={13} className="flex-shrink-0 mt-0.5 text-amber-500"/>
                                            <span>{acc.note}</span>
                                        </div>
                                    )}
                                </div>

                                {/* Card Footer with Members and Per-person Split */}
                                <div className="pt-3 border-t-2 border-dashed border-beige-dark flex justify-between items-center">
                                    <div className="flex items-center gap-2">
                                        <div className="flex -space-x-2">
                                            {acc.participants.slice(0, 3).map((pid, i) => {
                                                const partMember = members.find(m => m.id === pid || m.name.trim() === String(pid).trim());
                                                return (
                                                  <div key={i} className="rounded-full bg-white border-2 border-white overflow-hidden flex items-center justify-center shadow-xs" title={partMember?.name || '成員'}>
                                                      <Avatar id={partMember?.avatar} seed={partMember?.name || pid} size={24} />
                                                  </div>
                                                );
                                            })}
                                            {(acc.participants.length > 3) && (
                                                <div className="w-6 h-6 rounded-full bg-gray-100 border-2 border-white flex items-center justify-center text-[8px] font-bold text-gray-500">
                                                    +{acc.participants.length - 3}
                                                </div>
                                            )}
                                        </div>
                                        <span className="text-[10px] font-bold text-gray-400">{accSplitCount} 人分攤</span>
                                    </div>
                                    <div className="text-right">
                                        <div className="text-[10px] font-bold text-gray-400 uppercase">每人分攤金額</div>
                                        <div className="text-base sm:text-lg font-black text-sage font-sans tabular-nums tracking-tight">
                                            {accSplitCount > 0 ? `${acc.currency} ${perPerson.toLocaleString()}` : '—'}
                                        </div>
                                    </div>
                                </div>

                                {/* 卡片最底相片橫幅 */}
                                {accPlacement === 'bottom' && renderBookingPhotoBanner(accImages, acc.name || '住宿相片', accOffsetY, 'bottom')}
                            </div>
                        </div>
                    )})}
                    </div>
                    )}
                </div>
            )}
            
            {/* Car Rental Tab */}
            {subTab === 'car' && (
               <div className="animate-scale-in">
                   <div className="mb-4">
                        <button 
                            type="button"
                            disabled={isReadOnly}
                            onClick={() => openCarEdit()}
                            title={isReadOnly ? TRIP_READONLY_NOTICE : '新增租車'}
                            className="w-full py-3 rounded-2xl border-2 border-dashed border-gray-300 text-gray-400 font-black hover:bg-white hover:border-sage transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:border-gray-300"
                        >
                            <Plus size={16}/> 新增租車
                        </button>
                   </div>

                   {carRentals.length === 0 && (
                       <div className="relative text-center py-16 px-6 bg-white rounded-3xl mochi-stitch-border flex flex-col items-center justify-center">
                           <WashiTape tone="sage" className="absolute -top-2 left-1/2 -translate-x-1/2 -rotate-2" />
                           <div className="relative mb-3">
                               <MochiAvatar size={76} variant="sleepy" interactive={false} ariaLabel="尚未安排租車的 Mochi" />
                               <JournalSticker type="star" size={18} className="absolute -right-2 top-0 rotate-12" />
                           </div>
                           <p className="text-[color:var(--mochi-cocoa,#5A4D41)] font-black text-xl">尚未安排租車</p>
                       </div>
                   )}

                   {carRentals.map((car) => {
                       const carImages = car.images || [];
                       const carPlacement = car.photoPlacement || 'middle';
                       const carOffsetY = car.photoOffsetY ?? 50;
                       return (
                       <div key={car.id} className="w-full bg-white rounded-[2.5rem] overflow-hidden shadow-hard-sm border-2 border-beige-dark flex flex-col group relative mb-6">
                            {/* 頂部封面橫幅 */}
                            {carPlacement === 'top' && renderBookingPhotoBanner(carImages, car.company || '租車相片', carOffsetY, 'top')}

                            <div className="bg-blue-50 p-6 border-b-2 border-dashed border-blue-100 flex justify-between items-center relative gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                    <div className="p-3 bg-white rounded-2xl shadow-sm text-blue-500 flex-shrink-0"><Car size={24}/></div>
                                    <div className="min-w-0">
                                        <span className="text-[10px] font-black text-blue-400 tracking-widest uppercase block mb-0.5">租車資訊</span>
                                        <h3 className="text-2xl font-black text-cocoa leading-none break-words">{car.company || '未命名租車'}</h3>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2.5 flex-shrink-0">
                                    <div className="text-right">
                                        <span className="bg-white text-blue-500 px-3 py-1 rounded-full text-xs font-black shadow-sm border border-blue-100">{car.platform || '租車'}</span>
                                        <div className="text-[10px] font-bold text-gray-400 mt-1 uppercase tracking-wider">{car.carModel}</div>
                                    </div>
                                    <button type="button" disabled={isReadOnly} onClick={() => openCarEdit(car)} className="w-8 h-8 rounded-full bg-white border-2 border-beige-dark text-gray-400 flex items-center justify-center hover:bg-blue-500 hover:border-blue-500 hover:text-white transition-all shadow-sm flex-shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-white disabled:hover:border-beige-dark disabled:hover:text-gray-400" title={isReadOnly ? TRIP_READONLY_NOTICE : '編輯租車'}>
                                        <PenTool size={14}/>
                                    </button>
                                </div>
                            </div>

                            <div className="p-6">
                                <div className="flex items-center justify-between mb-6 relative">
                                    <div className="absolute top-1/2 left-0 w-full h-0.5 bg-gray-100 -z-0"></div>
                                    <div className="bg-white z-10 pr-4">
                                        <span className="text-[11px] font-bold text-gray-400 uppercase block mb-1">取車時間</span>
                                        <div className="text-[15px] sm:text-base font-black text-cocoa font-sans tabular-nums tracking-tight">
                                            {parseBookingDateTime(car.pickupDate).toLocaleString('zh-TW', {month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit'})}
                                        </div>
                                    </div>
                                    <div className="bg-white z-10 px-2">
                                        <div className="w-8 h-8 rounded-full bg-blue-50 text-blue-400 flex items-center justify-center border-2 border-blue-100">
                                            <Compass size={16}/>
                                        </div>
                                    </div>
                                    <div className="bg-white z-10 pl-4 text-right">
                                        <span className="text-[11px] font-bold text-gray-400 uppercase block mb-1">還車時間</span>
                                        <div className="text-[15px] sm:text-base font-black text-cocoa font-sans tabular-nums tracking-tight">
                                            {parseBookingDateTime(car.returnDate).toLocaleString('zh-TW', {month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit'})}
                                        </div>
                                    </div>
                                </div>

                                <div className="space-y-3 mb-6">
                                    <div className="flex items-center justify-between p-3 bg-gray-50 rounded-xl border border-beige-dark">
                                        <div className="flex items-center gap-3">
                                            <div className="w-2 h-2 rounded-full bg-blue-400"></div>
                                            <div>
                                                 <span className="text-[10px] font-bold text-gray-400 block uppercase">取車地點</span>
                                                <span className="text-sm font-bold text-cocoa">{car.pickupLocation}</span>
                                            </div>
                                        </div>
                                        <button onClick={() => openNav(car.pickupLocation)} className="text-blue-400 hover:text-blue-600"><Navigation size={16}/></button>
                                    </div>
                                    <div className="flex items-center justify-between p-3 bg-gray-50 rounded-xl border border-beige-dark">
                                        <div className="flex items-center gap-3">
                                            <div className="w-2 h-2 rounded-full bg-orange-400"></div>
                                            <div>
                                                 <span className="text-[10px] font-bold text-gray-400 block uppercase">還車地點</span>
                                                <span className="text-sm font-bold text-cocoa">{car.returnLocation}</span>
                                            </div>
                                        </div>
                                        <button onClick={() => openNav(car.returnLocation)} className="text-orange-400 hover:text-orange-600"><Navigation size={16}/></button>
                                    </div>
                                </div>

                                {/* 卡片中間相片橫幅 (預設) */}
                                {carPlacement === 'middle' && carImages.length > 0 && (
                                    <div className="mb-6">
                                        {renderBookingPhotoBanner(carImages, car.company || '租車相片', carOffsetY, 'middle')}
                                    </div>
                                )}

                                <div className="flex gap-2 mb-6">
                                    {car.gps && (
                                        <button onClick={() => openNav('', car.gps)} className="flex-1 py-2 bg-white border-2 border-beige-dark rounded-xl text-xs font-bold text-sage flex items-center justify-center gap-1 hover:bg-sage hover:text-white transition-colors">
                                            <MapPin size={14}/> GPS 導航
                                        </button>
                                    )}
                                    {(() => {
                                        const safeCarUrl = normalizeSafeHttpUrl(car.url);
                                        return safeCarUrl ? (
                                            <a href={safeCarUrl} target="_blank" rel="noopener noreferrer" className="flex-1 py-2 bg-white border-2 border-beige-dark rounded-xl text-xs font-bold text-blue-400 flex items-center justify-center gap-1 hover:bg-blue-50 transition-colors">
                                                <LinkIcon size={14}/> 租車網站
                                            </a>
                                        ) : null;
                                    })()}
                                </div>
                                {car.note && <div className="mb-4 text-xs font-bold text-gray-500 bg-yellow-50 p-3 rounded-xl border border-yellow-100">{car.note}</div>}

                                <div className="pt-4 border-t-2 border-dashed border-beige-dark flex justify-between items-center">
                                    <div className="flex -space-x-2">
                                        {car.participants?.slice(0, 3).map((pid, i) => {
                                            const partMember = members.find(m => m.id === pid || m.name.trim() === String(pid).trim());
                                            return (
                                              <div key={i} className="rounded-full bg-white border-2 border-white overflow-hidden flex items-center justify-center shadow-sm" title={partMember?.name || '成員'}>
                                                  <Avatar id={partMember?.avatar} seed={partMember?.name || pid} size={24} />
                                              </div>
                                            );
                                        })}
                                        {(car.participants?.length || 0) > 3 && <div className="w-6 h-6 rounded-full bg-gray-100 border-2 border-white flex items-center justify-center text-[9px] font-bold">+{car.participants!.length - 3}</div>}
                                    </div>
                                    <div className="text-right">
                                        <div className="text-[10px] font-bold text-gray-400 uppercase">每人分攤 (含稅)</div>
                                        {(() => {
                                            const carResolved = resolveParticipantIds(car.participants, members);
                                            if (carResolved.totalCount === 0) {
                                                return <div className="text-base sm:text-lg font-black text-cocoa font-sans tabular-nums tracking-tight">—</div>;
                                            }
                                            return (
                                                <div className="text-base sm:text-lg font-black text-cocoa font-sans tabular-nums tracking-tight">
                                                    {car.currency} {Math.round(calculateTotal(car.price, car.hasServiceFee, car.serviceFeePercentage) / carResolved.totalCount).toLocaleString()}
                                                </div>
                                            );
                                        })()}
                                    </div>
                                </div>

                                {/* 卡片最底相片橫幅 */}
                                {carPlacement === 'bottom' && carImages.length > 0 && (
                                    <div className="mt-4">
                                        {renderBookingPhotoBanner(carImages, car.company || '租車相片', carOffsetY, 'bottom')}
                                    </div>
                                )}
                            </div>
                       </div>
                   );})}
               </div>
            )}
        </div>

        {showFlightModal && editingFlight && createPortal(
            <div className="fixed inset-0 bg-[#FAF8F2] z-[150] flex flex-col animate-fade-in" onClick={() => setShowFlightModal(false)}>
                <div className="bg-[#FAF8F2] w-full h-full pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] flex flex-col justify-between overflow-hidden" onClick={e => e.stopPropagation()}>
                    <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 flex justify-between items-center pb-3 border-b-2 border-beige-dark flex-shrink-0">
                        <h3 className="font-black text-xl text-cocoa">{flights.find(f => String(f.id) === String(editingFlight.id)) ? '編輯航班' : '新增航班'}</h3>
                        <button onClick={() => setShowFlightModal(false)} className="p-2 bg-white rounded-full text-gray-400 hover:text-red-400 border border-beige-dark shadow-sm transition-colors">
                            <X size={18} />
                        </button>
                    </div>
                    
                    <div className="overflow-y-auto custom-scroll flex-1">
                    <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 py-4 space-y-3">
                        <div className="flex bg-white p-1 rounded-xl border-2 border-beige-dark mb-4">
                            {['oneway', 'roundtrip'].map((type) => (
                                <button
                                    key={type}
                                    onClick={() => setEditingFlight({...editingFlight, tripType: type as any})}
                                    className={`flex-1 py-2 rounded-lg text-xs font-black transition-all ${editingFlight.tripType === type ? 'bg-sage text-white shadow-sm' : 'text-gray-400 hover:bg-gray-50'}`}
                                >
                                    {type === 'oneway' ? '單程 (One-way)' : '來回 (Round-trip)'}
                                </button>
                            ))}
                        </div>

                        <div className="space-y-1">
                            {editingFlight.tripType === 'roundtrip' && (
                                <span className="text-[10px] font-black text-cyan-700 ml-1 block">去程航班</span>
                            )}
                            <div className="grid grid-cols-2 gap-2">
                                <AutoWrapInput autoComplete="off" value={editingFlight.airline} onChange={e => setEditingFlight({...editingFlight, airline: e.target.value})} className="w-full bg-white p-3 rounded-xl border-2 border-beige-dark outline-none font-bold text-cocoa text-sm" placeholder={editingFlight.tripType === 'roundtrip' ? '去程航空公司 (如 阿聯酋航空)' : '航空公司 (如 阿聯酋航空)'}/>
                                <AutoWrapInput autoComplete="off" value={editingFlight.code} onChange={e => setEditingFlight({...editingFlight, code: e.target.value.toUpperCase()})} className="w-full bg-white p-3 rounded-xl border-2 border-beige-dark outline-none font-black text-cocoa uppercase text-sm" placeholder={editingFlight.tripType === 'roundtrip' ? '去程航班號 (如 EK367)' : '航班號 (如 EK367)'}/>
                            </div>
                        </div>

                        <div className="space-y-3">
                            <DateTimePickerField
                                label="去程出發 (Departure)"
                                value={editingFlight.date}
                                onChange={val => setEditingFlight({
                                    ...editingFlight,
                                    date: val,
                                    depTime: val?.includes('T') ? val.slice(11, 16) : ''
                                })}
                                themeColor="cyan"
                                icon={Plane}
                            />

                            <DateTimePickerField
                                label="去程抵達 (Arrival)"
                                value={editingFlight.arrivalDate || ''}
                                onChange={val => setEditingFlight({
                                    ...editingFlight,
                                    arrivalDate: val,
                                    arrTime: val?.includes('T') ? val.slice(11, 16) : ''
                                })}
                                themeColor="cyan"
                                icon={Clock}
                            />
                        </div>

                        <div className="bg-white p-3 rounded-2xl border-2 border-beige-dark space-y-2">
                            <div className="flex items-center gap-2">
                                <Plane size={14} className="text-sage rotate-45"/> <span className="text-xs font-bold text-gray-400">{editingFlight.tripType === 'roundtrip' ? '去程航線資訊' : '航線資訊'}</span>
                            </div>
                            <div className="grid grid-cols-12 gap-2">
                                <div className="col-span-3">
                                    <label className="text-[9px] font-bold text-gray-400 ml-1 block truncate">代碼 (TPE)</label>
                                    <AutoWrapInput autoComplete="off" value={editingFlight.origin} onChange={e => setEditingFlight({...editingFlight, origin: e.target.value.toUpperCase()})} className="w-full bg-beige/50 p-2 rounded-lg border border-beige-dark font-black text-cocoa uppercase text-center text-sm" placeholder="TPE"/>
                                </div>
                                <div className="col-span-6">
                                    <label className="text-[9px] font-bold text-gray-400 ml-1 block truncate">出發機場名稱</label>
                                    <AutoWrapInput autoComplete="off" value={editingFlight.originCity} onChange={e => setEditingFlight({...editingFlight, originCity: e.target.value})} className="w-full bg-white p-2 rounded-lg border border-beige-dark font-bold text-cocoa outline-none text-sm" placeholder="例如：桃園國際機場"/>
                                </div>
                                <div className="col-span-3">
                                    <label className="text-[9px] font-bold text-gray-400 ml-1 block truncate">航廈 (可選)</label>
                                    <AutoWrapInput autoComplete="off" value={editingFlight.originTerminal || ''} onChange={e => setEditingFlight({...editingFlight, originTerminal: e.target.value.toUpperCase()})} className="w-full bg-white p-2 rounded-lg border border-beige-dark font-bold text-cocoa outline-none text-center text-sm uppercase" placeholder="T2"/>
                                </div>
                            </div>
                            <div className="text-center text-gray-300 font-bold text-xs">⬇</div>
                            <div className="grid grid-cols-12 gap-2">
                                <div className="col-span-3">
                                    <label className="text-[9px] font-bold text-gray-400 ml-1 block truncate">代碼 (ZRH)</label>
                                    <AutoWrapInput autoComplete="off" value={editingFlight.dest} onChange={e => setEditingFlight({...editingFlight, dest: e.target.value.toUpperCase()})} className="w-full bg-beige/50 p-2 rounded-lg border border-beige-dark font-black text-cocoa uppercase text-center text-sm" placeholder="ZRH"/>
                                </div>
                                <div className="col-span-6">
                                    <label className="text-[9px] font-bold text-gray-400 ml-1 block truncate">抵達機場名稱</label>
                                    <AutoWrapInput autoComplete="off" value={editingFlight.destCity} onChange={e => setEditingFlight({...editingFlight, destCity: e.target.value})} className="w-full bg-white p-2 rounded-lg border border-beige-dark font-bold text-cocoa outline-none text-sm" placeholder="例如：蘇黎世國際機場"/>
                                </div>
                                <div className="col-span-3">
                                    <label className="text-[9px] font-bold text-gray-400 ml-1 block truncate">航廈 (可選)</label>
                                    <AutoWrapInput autoComplete="off" value={editingFlight.destTerminal || ''} onChange={e => setEditingFlight({...editingFlight, destTerminal: e.target.value.toUpperCase()})} className="w-full bg-white p-2 rounded-lg border border-beige-dark font-bold text-cocoa outline-none text-center text-sm uppercase" placeholder="T1"/>
                                </div>
                            </div>
                        </div>

                        {editingFlight.tripType === 'roundtrip' && (
                            <div className="space-y-3 pt-3 border-t-2 border-dashed border-orange-200">
                                <div className="flex items-center justify-between px-1">
                                    <span className="text-[11px] font-black text-orange-700">回程航班</span>
                                    <button
                                        type="button"
                                        onClick={() => setEditingFlight({
                                            ...editingFlight,
                                            returnAirline: editingFlight.airline || '',
                                            returnOrigin: editingFlight.dest || '',
                                            returnOriginCity: editingFlight.destCity || '',
                                            returnOriginTerminal: editingFlight.destTerminal || '',
                                            returnDest: editingFlight.origin || '',
                                            returnDestCity: editingFlight.originCity || '',
                                            returnDestTerminal: editingFlight.originTerminal || '',
                                        })}
                                        className="text-[10px] font-bold text-orange-700 bg-orange-50 hover:bg-orange-100 border border-orange-200 px-2 py-1 rounded-lg transition-colors"
                                    >
                                        帶入去程反向
                                    </button>
                                </div>
                                <div className="grid grid-cols-2 gap-2">
                                    <AutoWrapInput
                                        autoComplete="off"
                                        value={editingFlight.returnAirline || ''}
                                        onChange={e => setEditingFlight({...editingFlight, returnAirline: e.target.value})}
                                        className="w-full bg-white p-3 rounded-xl border-2 border-orange-200/80 outline-none font-bold text-cocoa text-sm"
                                        placeholder={editingFlight.airline ? `同去程 (${editingFlight.airline})` : '回程航空公司 (留空同去程)'}
                                    />
                                    <AutoWrapInput
                                        autoComplete="off"
                                        value={editingFlight.returnCode || ''}
                                        onChange={e => setEditingFlight({...editingFlight, returnCode: e.target.value.toUpperCase()})}
                                        className="w-full bg-white p-3 rounded-xl border-2 border-orange-200/80 outline-none font-black text-cocoa uppercase text-sm"
                                        placeholder="回程航班號 (如 EK366)"
                                    />
                                </div>
                                <DateTimePickerField
                                    label="回程出發 (Return Departure)"
                                    value={editingFlight.returnDate || ''}
                                    onChange={val => setEditingFlight({...editingFlight, returnDate: val})}
                                    themeColor="orange"
                                    icon={ArrowRightLeft}
                                />
                                <DateTimePickerField
                                    label="回程抵達 (Return Arrival)"
                                    value={editingFlight.returnArrivalDate || ''}
                                    onChange={val => setEditingFlight({...editingFlight, returnArrivalDate: val})}
                                    themeColor="orange"
                                    icon={Clock}
                                />
                                <div className="bg-orange-50/40 p-3 rounded-2xl border-2 border-orange-200/80 space-y-2">
                                    <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-2">
                                            <Plane size={14} className="text-orange-500 rotate-[225deg]"/>
                                            <span className="text-xs font-bold text-orange-800">回程航線資訊</span>
                                        </div>
                                        <span className="text-[9px] font-bold text-orange-600/80">留空預設反轉去程</span>
                                    </div>
                                    <div className="grid grid-cols-12 gap-2">
                                        <div className="col-span-3">
                                            <label className="text-[9px] font-bold text-orange-700/80 ml-1 block truncate">代碼 ({editingFlight.dest || 'ZRH'})</label>
                                            <AutoWrapInput
                                                autoComplete="off"
                                                value={editingFlight.returnOrigin || ''}
                                                onChange={e => setEditingFlight({...editingFlight, returnOrigin: e.target.value.toUpperCase()})}
                                                className="w-full bg-white p-2 rounded-lg border border-orange-200 font-black text-cocoa uppercase text-center text-sm"
                                                placeholder={editingFlight.dest || 'ZRH'}
                                            />
                                        </div>
                                        <div className="col-span-6">
                                            <label className="text-[9px] font-bold text-orange-700/80 ml-1 block truncate">回程出發機場名稱</label>
                                            <AutoWrapInput
                                                autoComplete="off"
                                                value={editingFlight.returnOriginCity || ''}
                                                onChange={e => setEditingFlight({...editingFlight, returnOriginCity: e.target.value})}
                                                className="w-full bg-white p-2 rounded-lg border border-orange-200 font-bold text-cocoa outline-none text-sm"
                                                placeholder={editingFlight.destCity || '例如：蘇黎世國際機場'}
                                            />
                                        </div>
                                        <div className="col-span-3">
                                            <label className="text-[9px] font-bold text-orange-700/80 ml-1 block truncate">航廈 (可選)</label>
                                            <AutoWrapInput
                                                autoComplete="off"
                                                value={editingFlight.returnOriginTerminal || ''}
                                                onChange={e => setEditingFlight({...editingFlight, returnOriginTerminal: e.target.value.toUpperCase()})}
                                                className="w-full bg-white p-2 rounded-lg border border-orange-200 font-bold text-cocoa outline-none text-center text-sm uppercase"
                                                placeholder={editingFlight.destTerminal || 'T1'}
                                            />
                                        </div>
                                    </div>
                                    <div className="text-center text-orange-300 font-bold text-xs">⬇</div>
                                    <div className="grid grid-cols-12 gap-2">
                                        <div className="col-span-3">
                                            <label className="text-[9px] font-bold text-orange-700/80 ml-1 block truncate">代碼 ({editingFlight.origin || 'TPE'})</label>
                                            <AutoWrapInput
                                                autoComplete="off"
                                                value={editingFlight.returnDest || ''}
                                                onChange={e => setEditingFlight({...editingFlight, returnDest: e.target.value.toUpperCase()})}
                                                className="w-full bg-white p-2 rounded-lg border border-orange-200 font-black text-cocoa uppercase text-center text-sm"
                                                placeholder={editingFlight.origin || 'TPE'}
                                            />
                                        </div>
                                        <div className="col-span-6">
                                            <label className="text-[9px] font-bold text-orange-700/80 ml-1 block truncate">回程抵達機場名稱</label>
                                            <AutoWrapInput
                                                autoComplete="off"
                                                value={editingFlight.returnDestCity || ''}
                                                onChange={e => setEditingFlight({...editingFlight, returnDestCity: e.target.value})}
                                                className="w-full bg-white p-2 rounded-lg border border-orange-200 font-bold text-cocoa outline-none text-sm"
                                                placeholder={editingFlight.originCity || '例如：桃園國際機場'}
                                            />
                                        </div>
                                        <div className="col-span-3">
                                            <label className="text-[9px] font-bold text-orange-700/80 ml-1 block truncate">航廈 (可選)</label>
                                            <AutoWrapInput
                                                autoComplete="off"
                                                value={editingFlight.returnDestTerminal || ''}
                                                onChange={e => setEditingFlight({...editingFlight, returnDestTerminal: e.target.value.toUpperCase()})}
                                                className="w-full bg-white p-2 rounded-lg border border-orange-200 font-bold text-cocoa outline-none text-center text-sm uppercase"
                                                placeholder={editingFlight.originTerminal || 'T2'}
                                            />
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* 去程轉機資訊 */}
                        <div className="bg-amber-50/60 p-3 rounded-2xl border border-amber-200/80 space-y-2">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <div className="w-5 h-5 rounded-full bg-amber-200 text-amber-800 flex items-center justify-center text-xs font-black">轉</div>
                                    <span className="text-xs font-black text-amber-900">去程轉機資訊 (可選)</span>
                                </div>
                                <ToggleSwitch 
                                    checked={editingFlight.hasTransit || !!editingFlight.transitAirport || !!editingFlight.transitCity} 
                                    onChange={(checked) => setEditingFlight({
                                        ...editingFlight, 
                                        hasTransit: checked,
                                        ...(!checked ? { transitAirport: '', transitCity: '', transitTerminal: '', transitArrivalTime: '', transitDepartureTime: '', transitDuration: '', transitFlightCode: '', firstLegDuration: '', secondLegDuration: '' } : {})
                                    })} 
                                    label={editingFlight.hasTransit || !!editingFlight.transitAirport ? "有轉機" : "直飛/無轉機"} 
                                    colorClass="bg-amber-400" 
                                />
                            </div>

                            {(editingFlight.hasTransit || !!editingFlight.transitAirport || !!editingFlight.transitCity) && (
                                <div className="space-y-2 pt-2 border-t border-amber-200/60">
                                    <div className="grid grid-cols-12 gap-2">
                                        <div className="col-span-3">
                                            <label className="text-[9px] font-bold text-amber-800 ml-1 block mb-0.5 truncate">代碼 (DXB)</label>
                                            <AutoWrapInput autoComplete="off" value={editingFlight.transitAirport || ''} onChange={e => setEditingFlight({...editingFlight, transitAirport: e.target.value.toUpperCase()})} className="w-full bg-white p-2 rounded-lg border border-amber-200 font-black text-cocoa uppercase text-center text-sm outline-none" placeholder="DXB"/>
                                        </div>
                                        <div className="col-span-6">
                                            <label className="text-[9px] font-bold text-amber-800 ml-1 block mb-0.5 truncate">轉機機場名稱</label>
                                            <AutoWrapInput autoComplete="off" value={editingFlight.transitCity || ''} onChange={e => setEditingFlight({...editingFlight, transitCity: e.target.value})} className="w-full bg-white p-2 rounded-lg border border-amber-200 font-bold text-cocoa text-sm outline-none" placeholder="例如：杜拜國際機場"/>
                                        </div>
                                        <div className="col-span-3">
                                            <label className="text-[9px] font-bold text-amber-800 ml-1 block mb-0.5 truncate">航廈 (可選)</label>
                                            <AutoWrapInput autoComplete="off" value={editingFlight.transitTerminal || ''} onChange={e => setEditingFlight({...editingFlight, transitTerminal: e.target.value.toUpperCase()})} className="w-full bg-white p-2 rounded-lg border border-amber-200 font-bold text-cocoa text-center text-sm uppercase outline-none" placeholder="T3"/>
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-2 gap-2">
                                        <TimePickerField
                                            label="轉機抵達時間"
                                            value={editingFlight.transitArrivalTime || ''}
                                            onChange={val => setEditingFlight({...editingFlight, transitArrivalTime: val})}
                                            className="!border !border-amber-200 !p-2.5 !rounded-xl !shadow-xs"
                                        />
                                        <TimePickerField
                                            label="轉機起飛時間"
                                            value={editingFlight.transitDepartureTime || ''}
                                            onChange={val => setEditingFlight({...editingFlight, transitDepartureTime: val})}
                                            className="!border !border-amber-200 !p-2.5 !rounded-xl !shadow-xs"
                                        />
                                    </div>
                                    <div className="grid grid-cols-2 gap-2">
                                        <div>
                                            <label className="text-[9px] font-bold text-amber-800 ml-1 block mb-0.5">轉機停留時間</label>
                                            <AutoWrapInput autoComplete="off" value={editingFlight.transitDuration || ''} onChange={e => setEditingFlight({...editingFlight, transitDuration: e.target.value})} className="w-full bg-white p-2 rounded-lg border border-amber-200 font-bold text-cocoa text-sm outline-none" placeholder="例如：3h 25m"/>
                                        </div>
                                        <div>
                                            <label className="text-[9px] font-bold text-amber-800 ml-1 block mb-0.5">銜接航班號 (可選)</label>
                                            <AutoWrapInput autoComplete="off" value={editingFlight.transitFlightCode || ''} onChange={e => setEditingFlight({...editingFlight, transitFlightCode: e.target.value.toUpperCase()})} className="w-full bg-white p-2 rounded-lg border border-amber-200 font-black text-cocoa uppercase text-sm outline-none" placeholder="EK087"/>
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-2 gap-2">
                                        <div>
                                            <label className="text-[9px] font-bold text-amber-800 ml-1 block mb-0.5">第 1 段飛行時間 (可選)</label>
                                            <AutoWrapInput autoComplete="off" value={editingFlight.firstLegDuration || ''} onChange={e => setEditingFlight({...editingFlight, firstLegDuration: e.target.value})} className="w-full bg-white p-2 rounded-lg border border-amber-200 font-bold text-cocoa text-sm outline-none" placeholder="例如：9h 30m"/>
                                        </div>
                                        <div>
                                            <label className="text-[9px] font-bold text-amber-800 ml-1 block mb-0.5">第 2 段飛行時間 (可選)</label>
                                            <AutoWrapInput autoComplete="off" value={editingFlight.secondLegDuration || ''} onChange={e => setEditingFlight({...editingFlight, secondLegDuration: e.target.value})} className="w-full bg-white p-2 rounded-lg border border-amber-200 font-bold text-cocoa text-sm outline-none" placeholder="例如：6h 45m"/>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* 回程轉機資訊 */}
                        {editingFlight.tripType === 'roundtrip' && (
                            <div className="bg-amber-50/60 p-3 rounded-2xl border border-amber-200/80 space-y-2">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                        <div className="w-5 h-5 rounded-full bg-amber-200 text-amber-800 flex items-center justify-center text-xs font-black">轉</div>
                                        <span className="text-xs font-black text-amber-900">回程轉機資訊 (可選)</span>
                                    </div>
                                    <ToggleSwitch 
                                        checked={editingFlight.hasReturnTransit || !!editingFlight.returnTransitAirport || !!editingFlight.returnTransitCity} 
                                        onChange={(checked) => setEditingFlight({
                                            ...editingFlight, 
                                            hasReturnTransit: checked,
                                            ...(!checked ? { returnTransitAirport: '', returnTransitCity: '', returnTransitTerminal: '', returnTransitArrivalTime: '', returnTransitDepartureTime: '', returnTransitDuration: '', returnTransitFlightCode: '', returnFirstLegDuration: '', returnSecondLegDuration: '' } : {})
                                        })} 
                                        label={editingFlight.hasReturnTransit || !!editingFlight.returnTransitAirport ? "有轉機" : "直飛/無轉機"} 
                                        colorClass="bg-amber-400" 
                                    />
                                </div>

                                {(editingFlight.hasReturnTransit || !!editingFlight.returnTransitAirport || !!editingFlight.returnTransitCity) && (
                                    <div className="space-y-2 pt-2 border-t border-amber-200/60">
                                        <div className="grid grid-cols-12 gap-2">
                                            <div className="col-span-3">
                                                <label className="text-[9px] font-bold text-amber-800 ml-1 block mb-0.5 truncate">代碼 (DXB)</label>
                                                <AutoWrapInput autoComplete="off" value={editingFlight.returnTransitAirport || ''} onChange={e => setEditingFlight({...editingFlight, returnTransitAirport: e.target.value.toUpperCase()})} className="w-full bg-white p-2 rounded-lg border border-amber-200 font-black text-cocoa uppercase text-center text-sm outline-none" placeholder="DXB"/>
                                            </div>
                                            <div className="col-span-6">
                                                <label className="text-[9px] font-bold text-amber-800 ml-1 block mb-0.5 truncate">回程轉機機場名稱</label>
                                                <AutoWrapInput autoComplete="off" value={editingFlight.returnTransitCity || ''} onChange={e => setEditingFlight({...editingFlight, returnTransitCity: e.target.value})} className="w-full bg-white p-2 rounded-lg border border-amber-200 font-bold text-cocoa text-sm outline-none" placeholder="例如：杜拜國際機場"/>
                                            </div>
                                            <div className="col-span-3">
                                                <label className="text-[9px] font-bold text-amber-800 ml-1 block mb-0.5 truncate">航廈 (可選)</label>
                                                <AutoWrapInput autoComplete="off" value={editingFlight.returnTransitTerminal || ''} onChange={e => setEditingFlight({...editingFlight, returnTransitTerminal: e.target.value.toUpperCase()})} className="w-full bg-white p-2 rounded-lg border border-amber-200 font-bold text-cocoa text-center text-sm uppercase outline-none" placeholder="T3"/>
                                            </div>
                                        </div>
                                        <div className="grid grid-cols-2 gap-2">
                                            <TimePickerField
                                                label="回程轉機抵達時間"
                                                value={editingFlight.returnTransitArrivalTime || ''}
                                                onChange={val => setEditingFlight({...editingFlight, returnTransitArrivalTime: val})}
                                                className="!border !border-amber-200 !p-2.5 !rounded-xl !shadow-xs"
                                            />
                                            <TimePickerField
                                                label="回程轉機起飛時間"
                                                value={editingFlight.returnTransitDepartureTime || ''}
                                                onChange={val => setEditingFlight({...editingFlight, returnTransitDepartureTime: val})}
                                                className="!border !border-amber-200 !p-2.5 !rounded-xl !shadow-xs"
                                            />
                                        </div>
                                        <div className="grid grid-cols-2 gap-2">
                                            <div>
                                                <label className="text-[9px] font-bold text-amber-800 ml-1 block mb-0.5">回程轉機停留時間</label>
                                                <AutoWrapInput autoComplete="off" value={editingFlight.returnTransitDuration || ''} onChange={e => setEditingFlight({...editingFlight, returnTransitDuration: e.target.value})} className="w-full bg-white p-2 rounded-lg border border-amber-200 font-bold text-cocoa text-sm outline-none" placeholder="例如：2h 30m"/>
                                            </div>
                                            <div>
                                                <label className="text-[9px] font-bold text-amber-800 ml-1 block mb-0.5">回程銜接航班號 (可選)</label>
                                                <AutoWrapInput autoComplete="off" value={editingFlight.returnTransitFlightCode || ''} onChange={e => setEditingFlight({...editingFlight, returnTransitFlightCode: e.target.value.toUpperCase()})} className="w-full bg-white p-2 rounded-lg border border-amber-200 font-black text-cocoa uppercase text-sm outline-none" placeholder="EK366"/>
                                            </div>
                                        </div>
                                        <div className="grid grid-cols-2 gap-2">
                                            <div>
                                                <label className="text-[9px] font-bold text-amber-800 ml-1 block mb-0.5">回程第 1 段飛行時間 (可選)</label>
                                                <AutoWrapInput autoComplete="off" value={editingFlight.returnFirstLegDuration || ''} onChange={e => setEditingFlight({...editingFlight, returnFirstLegDuration: e.target.value})} className="w-full bg-white p-2 rounded-lg border border-amber-200 font-bold text-cocoa text-sm outline-none" placeholder="例如：6h 30m"/>
                                            </div>
                                            <div>
                                                <label className="text-[9px] font-bold text-amber-800 ml-1 block mb-0.5">回程第 2 段飛行時間 (可選)</label>
                                                <AutoWrapInput autoComplete="off" value={editingFlight.returnSecondLegDuration || ''} onChange={e => setEditingFlight({...editingFlight, returnSecondLegDuration: e.target.value})} className="w-full bg-white p-2 rounded-lg border border-amber-200 font-bold text-cocoa text-sm outline-none" placeholder="例如：8h 30m"/>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        <div className="flex gap-2">
                            <div className="flex-[1]">
                                <label className="text-[10px] font-bold text-gray-400 ml-1 block mb-1">去程總飛行時間 (可選)</label>
                                <AutoWrapInput autoComplete="off" value={editingFlight.duration} onChange={e => setEditingFlight({...editingFlight, duration: e.target.value})} className="w-full bg-white p-3 rounded-xl border-2 border-beige-dark outline-none font-bold text-cocoa text-sm" placeholder="例如：16h 40m"/>
                            </div>
                            {editingFlight.tripType === 'roundtrip' && (
                                <div className="flex-[1]">
                                    <label className="text-[10px] font-bold text-gray-400 ml-1 block mb-1">回程總飛行時間 (可選)</label>
                                    <AutoWrapInput autoComplete="off" value={editingFlight.returnDuration || ''} onChange={e => setEditingFlight({...editingFlight, returnDuration: e.target.value})} className="w-full bg-white p-3 rounded-xl border-2 border-beige-dark outline-none font-bold text-cocoa text-sm" placeholder="例如：15h 20m"/>
                                </div>
                            )}
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                            <div className="bg-white p-3 rounded-2xl border border-beige-dark shadow-sm">
                                <label className="text-[10px] font-bold text-gray-400 block mb-1">託運行李</label>
                                <AutoWrapInput value={editingFlight.checkedBag || ''} onChange={e => setEditingFlight({...editingFlight, checkedBag: e.target.value})} className="w-full text-sm font-bold text-cocoa outline-none bg-transparent" placeholder="23kg"/>
                            </div>
                            <div className="bg-white p-3 rounded-2xl border border-beige-dark shadow-sm">
                                <label className="text-[10px] font-bold text-gray-400 block mb-1">手提行李</label>
                                <AutoWrapInput value={editingFlight.carryOnBag || ''} onChange={e => setEditingFlight({...editingFlight, carryOnBag: e.target.value})} className="w-full text-sm font-bold text-cocoa outline-none bg-transparent" placeholder="7kg"/>
                            </div>
                        </div>

                        <div className="bg-white p-4 rounded-2xl border-2 border-beige-dark space-y-3">
                            <div className="flex gap-2">
                               <div className="flex-[2]">
                                  <label className="text-[10px] font-bold text-gray-400 block mb-1">總金額</label>
                                  <input type="number" step="any" inputMode="decimal" value={editingFlight.cost || ''} onChange={e => setEditingFlight({...editingFlight, cost: Number(e.target.value)})} className="w-full bg-beige/50 p-2 rounded-lg border border-beige-dark outline-none font-bold text-cocoa text-sm" placeholder="0"/>
                               </div>
                               <div className="flex-1">
                                  <label className="text-[10px] font-bold text-gray-400 block mb-1">幣別</label>
                                  <select value={editingFlight.currency} onChange={e => setEditingFlight({...editingFlight, currency: e.target.value})} className="w-full bg-beige/50 p-2 rounded-lg border border-beige-dark outline-none font-bold text-cocoa text-sm">{getAllowedCurrencyCodes(currencies).map(code => <option key={code} value={code}>{code}</option>)}</select>
                               </div>
                            </div>
                            
                            <div className="flex items-center justify-between">
                                <ToggleSwitch 
                                    checked={editingFlight.hasServiceFee} 
                                    onChange={(checked) => setEditingFlight({...editingFlight, hasServiceFee: checked})} 
                                    label="額外稅金/手續費" 
                                    colorClass="bg-cyan-400" 
                                />
                                {editingFlight.hasServiceFee && (
                                   <div className="flex items-center gap-2 bg-white px-2 py-1 rounded border border-beige-dark"><input type="number" step="any" inputMode="decimal" value={editingFlight.serviceFeePercentage || ''} onChange={(e) => setEditingFlight({...editingFlight, serviceFeePercentage: Number(e.target.value)})} placeholder="%" className="w-12 bg-transparent text-xs font-bold text-center outline-none text-cocoa border-b border-gray-200"/>                                        <span className="text-xs text-gray-400 font-bold">%</span>
                                   </div>
                                )}
                            </div>
                            
                            <CostPreview 
                                cost={editingFlight.cost} 
                                currency={editingFlight.currency} 
                                hasFee={editingFlight.hasServiceFee} 
                                feePct={editingFlight.serviceFeePercentage} 
                            />

                            <div>
                                <label className="text-[10px] font-bold text-gray-400 block mb-2">參與分攤成員</label>
                                <div className="flex flex-wrap gap-2">
                                    {members.map(m => (
                                       <button key={m.id} type="button" onClick={() => toggleFlightParticipant(m.id)} className={`flex items-center gap-1.5 pl-2 pr-3 py-1.5 rounded-lg text-xs font-bold border-2 transition-all ${editingFlight.participants?.includes(m.id) ? 'bg-sage text-white border-sage' : 'bg-gray-50 text-gray-500 border-gray-200'}`}><span aria-hidden="true" className="inline-flex flex-none rounded-full overflow-hidden bg-white"><Avatar id={m.avatar} seed={m.name} size={24} /></span><span>{m.name}</span></button>
                                    ))}
                                </div>
                            </div>
                        </div>

                        <PhotoUploadSection
                            images={editingFlight.images || []}
                            photoPlacement={editingFlight.photoPlacement || 'middle'}
                            photoOffsetY={editingFlight.photoOffsetY ?? 50}
                            tripId={tripId}
                            inputId="flight-photo-upload"
                            middleLabel="卡片中間"
                            middleDesc="置於航程與行李條之間（預設）"
                            bottomDesc="置於卡片最底部（詳情區塊下方）"
                            onChangeImages={(images) => setEditingFlight({ ...editingFlight, images })}
                            onChangePlacement={(photoPlacement) => setEditingFlight({ ...editingFlight, photoPlacement })}
                            onChangeOffsetY={(photoOffsetY) => setEditingFlight({ ...editingFlight, photoOffsetY })}
                            onUploadingChange={setIsUploadingPhoto}
                        />

                        <div>
                            <label className="text-[10px] font-bold text-gray-400 ml-1">備註</label>
                            <textarea value={editingFlight.note} onChange={e => setEditingFlight({...editingFlight, note: e.target.value})} className="w-full bg-white p-3 rounded-xl border-2 border-beige-dark outline-none font-bold h-20 text-cocoa placeholder:text-gray-300" placeholder="例如：在 2 航廈集合..."></textarea>
                        </div>
                    </div>
                    </div>

                    {saveError && (
                        <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 mt-2">
                            <div className="px-3 py-2 rounded-xl bg-red-50 border border-red-200 text-red-600 text-xs font-bold flex items-center justify-between gap-2">
                                <span>{saveError}</span>
                                <button type="button" onClick={() => setSaveError(null)} className="text-red-400 hover:text-red-600"><X size={14}/></button>
                            </div>
                        </div>
                    )}

                    <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 pt-3 border-t-2 border-beige-dark mt-auto flex-shrink-0">
                        <div className="flex gap-3 pr-1.5 pb-1.5">
                            {editingFlight.id && flights.find(f => String(f.id) === String(editingFlight.id)) && (
                                <button onClick={deleteFlight} disabled={isSaving} type="button" className={`px-5 py-3 rounded-2xl bg-red-50 text-red-400 font-bold border-2 border-red-100 flex items-center justify-center gap-2 hover:bg-red-100 transition-colors text-sm ${isSaving ? 'opacity-50 cursor-not-allowed' : ''}`}>
                                    <Trash2 size={16}/> 刪除
                                </button>
                            )}
                            <button onClick={() => setShowFlightModal(false)} disabled={isSaving} className="flex-1 py-3 rounded-2xl bg-white text-gray-400 font-bold border-2 border-beige-dark hover:bg-gray-50 transition-colors text-sm">取消</button>
                            <button onClick={saveFlight} disabled={isUploadingPhoto || isSaving} className={`flex-1 py-3 rounded-2xl bg-sage hover:bg-sage-dark text-white font-black shadow-hard-sage border-2 border-sage-dark active:translate-y-1 active:shadow-none transition-all flex items-center justify-center gap-2 text-sm ${(isUploadingPhoto || isSaving) ? 'opacity-50 cursor-not-allowed' : ''}`}>
                                {isSaving ? (
                                    <><Loader2 size={16} className="animate-spin" /><span>保存中...</span></>
                                ) : editingFlight.id && flights.find(f => String(f.id) === String(editingFlight.id)) ? (
                                    <span>確認修改</span>
                                ) : (
                                    <><Check size={16} strokeWidth={2.5} /><span>保存</span></>
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            </div>,
            document.body
        )}

        {showAccModal && editingAcc && createPortal(
            <div className="fixed inset-0 bg-[#FAF8F2] z-[150] flex flex-col animate-fade-in" onClick={() => setShowAccModal(false)}>
                <div className="bg-[#FAF8F2] w-full h-full pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] flex flex-col justify-between overflow-hidden" onClick={e => e.stopPropagation()}>
                    <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 flex justify-between items-center pb-3 border-b-2 border-beige-dark flex-shrink-0">
                        <h3 className="font-black text-xl text-cocoa">{editingAcc.id && accommodations.find(a => a.id === editingAcc.id) ? '編輯住宿' : '新增住宿'}</h3>
                        <button onClick={() => setShowAccModal(false)} className="p-2 bg-white rounded-full text-gray-400 hover:text-red-400 border border-beige-dark shadow-sm transition-colors">
                            <X size={18} />
                        </button>
                    </div>
                    <div className="overflow-y-auto custom-scroll flex-1">
                    <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 py-4 space-y-4">
                        <div className="grid grid-cols-2 gap-2">
                            <div><label className="text-[10px] font-bold text-gray-400 ml-1">平台</label><AutoWrapInput value={editingAcc.platform} onChange={e => setEditingAcc({...editingAcc, platform: e.target.value})} className="w-full bg-white p-3 rounded-xl border-2 border-beige-dark outline-none font-bold text-cocoa text-sm" placeholder="Agoda"/></div>
                            <div><label className="text-[10px] font-bold text-gray-400 ml-1">城市</label><AutoWrapInput value={editingAcc.city} onChange={e => setEditingAcc({...editingAcc, city: e.target.value})} className="w-full bg-white p-3 rounded-xl border-2 border-beige-dark outline-none font-bold text-cocoa text-sm" placeholder="釜山"/></div>
                        </div>

                        <div><label className="text-[10px] font-bold text-gray-400 ml-1">住宿名稱</label><AutoWrapInput value={editingAcc.name} onChange={e => setEditingAcc({...editingAcc, name: e.target.value})} className="w-full bg-white p-3 rounded-xl border-2 border-beige-dark outline-none font-bold text-cocoa" placeholder="飯店名稱"/></div>

                        <div>
                            <label className="text-[10px] font-bold text-gray-400 ml-1 flex items-center gap-1">
                                <MapPin size={12} className="text-sage" /> 地址 (Google Maps 導航/地點)
                            </label>
                            <AutoWrapInput 
                                value={editingAcc.address || ''} 
                                onChange={e => setEditingAcc({...editingAcc, address: e.target.value})} 
                                className="w-full bg-white p-3 rounded-xl border-2 border-beige-dark outline-none font-bold text-cocoa text-sm" 
                                placeholder="例如：詳細地址 或 Google Maps 地點/導航連結"
                            />
                        </div>

                        <div className="bg-purple-50/50 p-3.5 rounded-2xl border-2 border-purple-100 space-y-3">
                            <DateTimePickerField
                                label="入住時間 (Check-in)"
                                value={editingAcc.checkInDate}
                                onChange={val => {
                                    const newNights = calculateStayNights(val, editingAcc.checkOutDate, editingAcc.nights);
                                    setEditingAcc({...editingAcc, checkInDate: val, nights: newNights});
                                }}
                                themeColor="purple"
                                icon={House}
                            />
                            <DateTimePickerField
                                label="退房時間 (Check-out)"
                                value={editingAcc.checkOutDate}
                                onChange={val => {
                                    const newNights = calculateStayNights(editingAcc.checkInDate, val, editingAcc.nights);
                                    setEditingAcc({...editingAcc, checkOutDate: val, nights: newNights});
                                }}
                                themeColor="purple"
                                icon={House}
                            />
                            <div className="flex items-center justify-between px-1 pt-1 text-xs font-bold text-purple-700">
                                <span>入住天數計算：</span>
                                <span className="bg-purple-100/80 px-2.5 py-0.5 rounded-full font-black">
                                    共 {calculateStayNights(editingAcc.checkInDate, editingAcc.checkOutDate, editingAcc.nights)} 晚
                                </span>
                            </div>
                        </div>

                        <div className="bg-white p-4 rounded-2xl border-2 border-beige-dark space-y-3">
                            <div className="flex gap-2">
                               <div className="flex-[2]">
                                  <label className="text-[10px] font-bold text-gray-400 block mb-1">總金額</label>
                                  <input type="number" step="any" inputMode="decimal" value={editingAcc.cost || ''} onChange={e => setEditingAcc({...editingAcc, cost: Number(e.target.value)})} className="w-full bg-beige/50 p-2 rounded-lg border border-beige-dark outline-none font-bold text-cocoa text-sm" placeholder="0"/>
                               </div>
                               <div className="flex-1">
                                  <label className="text-[10px] font-bold text-gray-400 block mb-1">幣別</label>
                                  <select value={editingAcc.currency} onChange={e => setEditingAcc({...editingAcc, currency: e.target.value})} className="w-full bg-beige/50 p-2 rounded-lg border border-beige-dark outline-none font-bold text-cocoa text-sm">{getAllowedCurrencyCodes(currencies).map(code => <option key={code} value={code}>{code}</option>)}</select>
                               </div>
                            </div>
                            <div className="flex items-center justify-between">
                                <ToggleSwitch 
                                    checked={editingAcc.hasServiceFee} 
                                    onChange={(checked) => setEditingAcc({...editingAcc, hasServiceFee: checked})} 
                                    label="額外稅金/手續費" 
                                    colorClass="bg-purple-400" 
                                />
                                {editingAcc.hasServiceFee && (
                                    <div className="flex items-center gap-1">
                                        <input type="number" step="any" inputMode="decimal" value={editingAcc.serviceFeePercentage || ''} onChange={(e) => setEditingAcc({...editingAcc, serviceFeePercentage: Number(e.target.value)})} placeholder="%" className="w-12 bg-transparent text-xs font-bold text-center outline-none text-cocoa border-b border-gray-300"/>
                                        <span className="text-xs text-gray-400 font-bold">%</span>
                                    </div>
                                )}
                            </div>

                            <div className="pt-1 border-t border-gray-100 flex items-center justify-between">
                                <ToggleSwitch 
                                    checked={!!editingAcc.isPotential} 
                                    onChange={(checked) => setEditingAcc({...editingAcc, isPotential: checked})} 
                                    label="列入潛在花費 (預算參考)" 
                                    colorClass="bg-amber-400" 
                                />
                                <span className="text-[10px] font-bold text-amber-500 bg-amber-50 px-2 py-0.5 rounded-md">
                                    {editingAcc.isPotential ? '暫定/預估' : '已確認訂房'}
                                </span>
                            </div>

                            <CostPreview 
                                cost={editingAcc.cost} 
                                currency={editingAcc.currency} 
                                hasFee={editingAcc.hasServiceFee} 
                                feePct={editingAcc.serviceFeePercentage} 
                            />

                            <div><label className="text-[10px] font-bold text-gray-400 block mb-2">分攤成員</label><div className="flex flex-wrap gap-2">{members.map(m => (<button key={m.id} type="button" onClick={() => toggleAccParticipant(m.id)} className={`flex items-center gap-1.5 pl-2 pr-3 py-1.5 rounded-lg text-xs font-bold border-2 transition-all ${editingAcc.participants.includes(m.id) ? 'bg-sage text-white border-sage' : 'bg-gray-50 text-gray-500 border-gray-200'}`}><span aria-hidden="true" className="inline-flex flex-none rounded-full overflow-hidden bg-white"><Avatar id={m.avatar} seed={m.name} size={24} /></span><span>{m.name}</span></button>))}</div></div>
                        </div>

                        <PhotoUploadSection
                            images={editingAcc.images || editingAcc.photos || []}
                            photoPlacement={editingAcc.photoPlacement || 'middle'}
                            photoOffsetY={editingAcc.photoOffsetY ?? 50}
                            tripId={tripId}
                            inputId="acc-photo-upload"
                            middleLabel="卡片中間"
                            middleDesc="置於入住時間與地址之間（預設）"
                            bottomDesc="置於卡片最底部（分攤明細下方）"
                            onChangeImages={(images) => setEditingAcc({ ...editingAcc, images, photos: undefined })}
                            onChangePlacement={(photoPlacement) => setEditingAcc({ ...editingAcc, photoPlacement })}
                            onChangeOffsetY={(photoOffsetY) => setEditingAcc({ ...editingAcc, photoOffsetY })}
                            onUploadingChange={setIsUploadingPhoto}
                        />

                        <div><label className="text-[10px] font-bold text-gray-400 ml-1">備註</label><textarea value={editingAcc.note} onChange={e => setEditingAcc({...editingAcc, note: e.target.value})} className="w-full bg-white p-3 rounded-xl border-2 border-beige-dark outline-none font-bold h-20 text-cocoa"></textarea></div>
                    </div>
                    </div>
                    {saveError && (
                        <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 mt-2">
                            <div className="px-3 py-2 rounded-xl bg-red-50 border border-red-200 text-red-600 text-xs font-bold flex items-center justify-between gap-2">
                                <span>{saveError}</span>
                                <button type="button" onClick={() => setSaveError(null)} className="text-red-400 hover:text-red-600"><X size={14}/></button>
                            </div>
                        </div>
                    )}
                    <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 pt-3 border-t-2 border-beige-dark mt-auto flex-shrink-0">
                        <div className="flex gap-3 pr-1.5 pb-1.5">
                            {editingAcc.id && accommodations.find(a => String(a.id) === String(editingAcc.id)) && (
                                <button onClick={async () => {
                                    if (isSaving) return;
                                    const refCount = countReferencesToSource({
                                        scheduleItems,
                                        src: 'booking',
                                        col: 'accommodations',
                                        fromId: editingAcc.id,
                                    });
                                    if (refCount > 0) {
                                        setPendingReferencedDelete({
                                            col: 'accommodations',
                                            id: editingAcc.id,
                                            label: getBookingDisplayLabel('accommodations', editingAcc),
                                            refCount,
                                            closeModalAfter: true,
                                        });
                                        return;
                                    }
                                    if (window.confirm('確定刪除此住宿紀錄？')) {
                                        await executeBookingDelete('accommodations', editingAcc.id, true);
                                    }
                                }} disabled={isSaving} type="button" className={`px-5 py-3 rounded-2xl bg-red-50 text-red-400 font-bold border-2 border-red-100 flex items-center justify-center gap-2 hover:bg-red-100 transition-colors text-sm ${isSaving ? 'opacity-50 cursor-not-allowed' : ''}`}>
                                    <Trash2 size={16}/> 刪除
                                </button>
                            )}
                            <button onClick={() => setShowAccModal(false)} disabled={isSaving} className="flex-1 py-3 rounded-2xl bg-white text-gray-400 font-bold border-2 border-beige-dark hover:bg-gray-50 transition-colors text-sm">取消</button>
                            <button onClick={saveAcc} disabled={isUploadingPhoto || isSaving} className={`flex-1 py-3 rounded-2xl bg-sage hover:bg-sage-dark text-white font-black shadow-hard-sage border-2 border-sage-dark active:translate-y-1 active:shadow-none transition-all flex items-center justify-center gap-2 text-sm ${(isUploadingPhoto || isSaving) ? 'opacity-50 cursor-not-allowed' : ''}`}>
                                {isSaving ? (
                                    <><Loader2 size={16} className="animate-spin" /><span>保存中...</span></>
                                ) : editingAcc.id && accommodations.find(a => a.id === editingAcc.id) ? (
                                    <span>確認修改</span>
                                ) : (
                                    <><Check size={16} strokeWidth={2.5} /><span>保存</span></>
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            </div>,
            document.body
        )}

        {showCarModal && editingCar && createPortal(
            <div className="fixed inset-0 bg-[#FAF8F2] z-[150] flex flex-col animate-fade-in" onClick={() => setShowCarModal(false)}>
                <div className="bg-[#FAF8F2] w-full h-full pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] flex flex-col justify-between overflow-hidden" onClick={e => e.stopPropagation()}>
                    <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 flex justify-between items-center pb-3 border-b-2 border-beige-dark flex-shrink-0">
                        <h3 className="font-black text-xl text-cocoa">{carRentals.find(c => String(c.id) === String(editingCar.id)) ? '編輯租車' : '新增租車'}</h3>
                        <button onClick={() => setShowCarModal(false)} className="p-2 bg-white rounded-full text-gray-400 hover:text-red-400 border border-beige-dark shadow-sm transition-colors">
                            <X size={18} />
                        </button>
                    </div>
                    <div className="overflow-y-auto custom-scroll flex-1">
                    <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 py-4 space-y-4">
                        <div className="grid grid-cols-2 gap-2">
                            <div><label className="text-[10px] font-bold text-gray-400 ml-1">平台</label><AutoWrapInput value={editingCar.platform} onChange={e => setEditingCar({...editingCar, platform: e.target.value})} className="w-full bg-white p-3 rounded-xl border-2 border-beige-dark outline-none font-bold text-cocoa text-sm" placeholder="Klook"/></div>
                            <div><label className="text-[10px] font-bold text-gray-400 ml-1">租車公司</label><AutoWrapInput value={editingCar.company} onChange={e => setEditingCar({...editingCar, company: e.target.value})} className="w-full bg-white p-3 rounded-xl border-2 border-beige-dark outline-none font-bold text-cocoa text-sm" placeholder="Lotte"/></div>
                        </div>

                        <div className="bg-blue-50/50 p-3.5 rounded-2xl border-2 border-blue-100 space-y-3.5">
                            <div className="space-y-1.5">
                                <label className="text-xs font-black text-blue-700 flex items-center gap-1.5 px-1">
                                    <Compass size={13} className="text-blue-600"/> 取車時間 (Pick-up)
                                </label>
                                <div className="grid grid-cols-2 gap-2">
                                    <DatePickerField
                                        label="日期"
                                        value={editingCar.pickupDate}
                                        onChange={val => setEditingCar({...editingCar, pickupDate: val})}
                                        themeColor="blue"
                                    />
                                    <TimePickerField
                                        label="時間"
                                        value={editingCar.pickupTime}
                                        onChange={val => setEditingCar({...editingCar, pickupTime: val})}
                                        themeColor="blue"
                                    />
                                </div>
                                <AutoWrapInput value={editingCar.pickupLocation} onChange={e => setEditingCar({...editingCar, pickupLocation: e.target.value})} className="w-full bg-white p-2.5 rounded-xl border border-blue-200 font-bold text-cocoa text-xs mt-1 outline-none focus:border-blue-400" placeholder="取車地點 (例: 千歲機場營業所)"/>
                            </div>

                            <div className="space-y-1.5 pt-2 border-t border-dashed border-blue-200">
                                <label className="text-xs font-black text-orange-600 flex items-center gap-1.5 px-1">
                                    <Compass size={13} className="text-orange-500"/> 還車時間 (Return)
                                </label>
                                <div className="grid grid-cols-2 gap-2">
                                    <DatePickerField
                                        label="日期"
                                        value={editingCar.returnDate}
                                        onChange={val => setEditingCar({...editingCar, returnDate: val})}
                                        themeColor="orange"
                                    />
                                    <TimePickerField
                                        label="時間"
                                        value={editingCar.returnTime}
                                        onChange={val => setEditingCar({...editingCar, returnTime: val})}
                                        themeColor="orange"
                                    />
                                </div>
                                <AutoWrapInput value={editingCar.returnLocation} onChange={e => setEditingCar({...editingCar, returnLocation: e.target.value})} className="w-full bg-white p-2.5 rounded-xl border border-orange-200 font-bold text-cocoa text-xs mt-1 outline-none focus:border-orange-400" placeholder="還車地點"/>
                            </div>
                        </div>

                        <div className="bg-white p-4 rounded-2xl border-2 border-beige-dark space-y-3">
                            <div className="flex gap-2">
                               <div className="flex-[2]">
                                  <label className="text-[10px] font-bold text-gray-400 block mb-1">總金額</label>
                                  <input type="number" step="any" inputMode="decimal" value={editingCar.price || ''} onChange={e => setEditingCar({...editingCar, price: Number(e.target.value)})} className="w-full bg-beige/50 p-2 rounded-lg border border-beige-dark outline-none font-bold text-cocoa text-sm" placeholder="0"/>
                               </div>
                               <div className="flex-1">
                                  <label className="text-[10px] font-bold text-gray-400 block mb-1">幣別</label>
                                  <select value={editingCar.currency} onChange={e => setEditingCar({...editingCar, currency: e.target.value})} className="w-full bg-beige/50 p-2 rounded-lg border border-beige-dark outline-none font-bold text-cocoa text-sm">{getAllowedCurrencyCodes(currencies).map(code => <option key={code} value={code}>{code}</option>)}</select>
                               </div>
                            </div>

                            <CostPreview 
                                cost={editingCar.price} 
                                currency={editingCar.currency} 
                                hasFee={editingCar.hasServiceFee} 
                                feePct={editingCar.serviceFeePercentage} 
                            />

                            <div><label className="text-[10px] font-bold text-gray-400 block mb-2">分攤成員</label><div className="flex flex-wrap gap-2">{members.map(m => (<button key={m.id} type="button" onClick={() => toggleCarParticipant(m.id)} className={`flex items-center gap-1.5 pl-2 pr-3 py-1.5 rounded-lg text-xs font-bold border-2 transition-all ${editingCar.participants?.includes(m.id) ? 'bg-sage text-white border-sage' : 'bg-gray-50 text-gray-500 border-gray-200'}`}><span aria-hidden="true" className="inline-flex flex-none rounded-full overflow-hidden bg-white"><Avatar id={m.avatar} seed={m.name} size={24} /></span><span>{m.name}</span></button>))}</div></div>
                        </div>

                        <PhotoUploadSection
                            images={editingCar.images || []}
                            photoPlacement={editingCar.photoPlacement || 'middle'}
                            photoOffsetY={editingCar.photoOffsetY ?? 50}
                            tripId={tripId}
                            inputId="car-photo-upload"
                            middleLabel="卡片中間"
                            middleDesc="置於取還車地點下方（預設）"
                            bottomDesc="置於卡片最底部（分攤明細下方）"
                            onChangeImages={(images) => setEditingCar({ ...editingCar, images })}
                            onChangePlacement={(photoPlacement) => setEditingCar({ ...editingCar, photoPlacement })}
                            onChangeOffsetY={(photoOffsetY) => setEditingCar({ ...editingCar, photoOffsetY })}
                            onUploadingChange={setIsUploadingPhoto}
                        />

                        <div><label className="text-[10px] font-bold text-gray-400 ml-1">備註</label><textarea value={editingCar.note} onChange={e => setEditingCar({...editingCar, note: e.target.value})} className="w-full bg-white p-3 rounded-xl border-2 border-beige-dark outline-none font-bold h-20 text-cocoa"></textarea></div>
                    </div>
                    </div>
                    {saveError && (
                        <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 mt-2">
                            <div className="px-3 py-2 rounded-xl bg-red-50 border border-red-200 text-red-600 text-xs font-bold flex items-center justify-between gap-2">
                                <span>{saveError}</span>
                                <button type="button" onClick={() => setSaveError(null)} className="text-red-400 hover:text-red-600"><X size={14}/></button>
                            </div>
                        </div>
                    )}
                    <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 pt-3 border-t-2 border-beige-dark mt-auto flex-shrink-0">
                        <div className="flex gap-3 pr-1.5 pb-1.5">
                            {carRentals.find(c => String(c.id) === String(editingCar.id)) && (
                                <button onClick={deleteCar} disabled={isSaving} type="button" className={`px-5 py-3 rounded-2xl bg-red-50 text-red-400 font-bold border-2 border-red-100 flex items-center justify-center gap-2 hover:bg-red-100 transition-colors text-sm ${isSaving ? 'opacity-50 cursor-not-allowed' : ''}`}>
                                    <Trash2 size={16}/> 刪除
                                </button>
                            )}
                            <button onClick={() => setShowCarModal(false)} disabled={isSaving} className="flex-1 py-3 rounded-2xl bg-white text-gray-400 font-bold border-2 border-beige-dark hover:bg-gray-50 transition-colors text-sm">取消</button>
                            <button onClick={saveCar} disabled={isUploadingPhoto || isSaving} className={`flex-1 py-3 rounded-2xl bg-sage hover:bg-sage-dark text-white font-black shadow-hard-sage border-2 border-sage-dark active:translate-y-1 active:shadow-none transition-all flex items-center justify-center gap-2 text-sm ${(isUploadingPhoto || isSaving) ? 'opacity-50 cursor-not-allowed' : ''}`}>
                                {isSaving ? (
                                    <><Loader2 size={16} className="animate-spin" /><span>保存中...</span></>
                                ) : carRentals.find(c => String(c.id) === String(editingCar.id)) ? (
                                    <span>確認修改</span>
                                ) : (
                                    <><Check size={16} strokeWidth={2.5} /><span>保存</span></>
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            </div>,
            document.body
        )}

        {localLightbox && (
            <Lightbox
                images={localLightbox.images}
                initialIndex={localLightbox.index}
                onClose={() => setLocalLightbox(null)}
            />
        )}

        <DeleteItemConfirmModal
            isOpen={pendingReferencedDelete !== null}
            onClose={() => setPendingReferencedDelete(null)}
            onConfirm={async () => {
                if (!pendingReferencedDelete) return;
                const target = pendingReferencedDelete;
                setPendingReferencedDelete(null);
                await executeBookingDelete(target.col, target.id, target.closeModalAfter);
            }}
            title={pendingReferencedDelete?.label || '此預訂資料'}
            warningMessage={
                pendingReferencedDelete
                    ? `有 ${pendingReferencedDelete.refCount} 張行程卡共用了這份資料的照片，刪除後那些卡片會失去這些照片。`
                    : undefined
            }
            confirmLabel="仍要刪除"
            zIndex="z-[200]"
        />
    </div>
  );
};