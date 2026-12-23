import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  Camera, Utensils, Train, Bed, Plane, X, Navigation, 
  ExternalLink, Clock, DollarSign, Fuel, Plus, AlignLeft, Car, Ticket, Coffee,
  Image as ImageIcon, Upload, Trash2, Loader2, ArrowLeft, ArrowRight, Star, Move, Check, AlertCircle, Link2, Download, CloudRain, Tag
} from 'lucide-react';
import { ItemType, ScheduleItem, Currency, Member, ExpenseItem, TransitLeg, TransitFareDetails, SharedImageRef, BackupReason } from '../../types';
import { TransitLegEditor } from '../TransitComponents';
import { DateTimePickerField, TimePickerField } from '../TimePickerComponents';
import { ToggleSwitch } from './ToggleSwitch';
import { DeleteItemConfirmModal } from './DeleteItemConfirmModal';
import { SharedPhotoPickerModal } from './SharedPhotoPickerModal';
import { getExchangeRate, getAllowedCurrencyCodes, convertToTWD, isTwdCurrency, formatMissingRateWarning } from '../../utils/currency';
import { DEFAULT_MAX_IMAGES_PER_ITEM, processImageFilesWithCapacity } from '../../utils/imageService';
import { fingerprintImage } from '../../utils/imageFingerprint';
import {
  buildImageSources,
  countReferencesToPhotoHash,
  countReferencesToSource,
  getEffectiveImages,
  getEligibleSharedPhotoSources,
  getSharedPhotoQuota,
  ImageSources,
  sanitizeSharedImageRefs,
  tryPromoteSharedImageToOwn,
} from '../../utils/sharedImages';
import { splitCost, calculateNights, DEFAULT_STAY_FEE_RATE, resolveTransitDetails, formatTicketAmount, formatRateDisplay, formatFeePercentDisplay } from '../../src/utils/splitCost';
import { resolveParticipantIds, parseStrictNumber } from '../../src/utils/participants';
import { AutoWrapInput } from '../AutoWrapInput';
import { Avatar } from '../../src/avatar/Avatar';
import { TRIP_READONLY_NOTICE } from '../../src/utils/tripLimits';
import { randomId } from '../../utils/secureRandom';
import { ServiceFeeField, SplitParticipantsHeader, IncludeInBudgetField, PerPersonMoneySummaryCard, SummaryExtraRow } from './ScheduleMoneySection';
import { buildGoogleMapsPlaceUrl, extractShortMapsUrl, parseGpsInput } from '../../utils/geo';
import { BACKUP_REASON_OPTIONS, MAX_BACKUP_LABEL_LENGTH, normalizeBackup } from '../../src/utils/backupItems';

const CuteButton = ({ checked, onChange, icon: Icon, label, activeColor = 'bg-orange-100 text-orange-500 border-orange-200' }: any) => (
    <button
        type="button"
        aria-pressed={checked}
        onClick={() => onChange(!checked)}
        className={`min-h-[44px] flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-black transition-all shadow-sm border-2 ${
            checked 
            ? activeColor
            : 'bg-white text-gray-400 border-beige-dark hover:bg-gray-50'
        }`}
    >
        {Icon && <Icon size={13} />}
        {label}
    </button>
);

export const AddScheduleModal = ({ 
  isOpen, 
  onClose, 
  onSave, 
  onDelete,
  initialData,
  currencies = [],
  members = [],
  currentDate,
  tripId,
  isReadOnly = false,
  imageSources,
  sourcesLoaded = false,
  allScheduleItems = [],
}: { 
  isOpen: boolean, 
  onClose: () => void, 
  onSave: (item: Omit<ScheduleItem, 'id'>) => Promise<void> | void,
  onDelete?: (id: string) => void,
  initialData?: ScheduleItem | null,
  currencies?: Currency[],
  members?: Member[],
  currentDate: string,
  tripId?: string,
  isReadOnly?: boolean,
  imageSources?: ImageSources,
  sourcesLoaded?: boolean,
  allScheduleItems?: ScheduleItem[],
}) => {
  const [step, setStep] = useState<'category' | 'details'>('category');
  const [selectedType, setSelectedType] = useState<ItemType>('spot');
  const [isDeleteScheduleConfirmOpen, setIsDeleteScheduleConfirmOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  
  // Basic Fields
  const [title, setTitle] = useState('');
  const [itemDate, setItemDate] = useState(currentDate || '');
  const [time, setTime] = useState('09:00');
  const [location, setLocation] = useState('');
  const [gpsInput, setGpsInput] = useState('');
  const [notes, setNotes] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [sharedImages, setSharedImages] = useState<SharedImageRef[]>([]);
  const [isSharedPickerOpen, setIsSharedPickerOpen] = useState(false);
  const [isPromotingIndex, setIsPromotingIndex] = useState<number | null>(null);
  const [photoToDeleteConfirm, setPhotoToDeleteConfirm] = useState<{ index: number; refCount: number } | null>(null);
  const [photoPlacement, setPhotoPlacement] = useState<'top' | 'middle' | 'bottom'>('middle');
  const [photoOffsetY, setPhotoOffsetY] = useState<number>(50);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [uploadProgressText, setUploadProgressText] = useState('');
  const [isBackup, setIsBackup] = useState(false);
  const [backupReason, setBackupReason] = useState<BackupReason>('rain');
  const [backupLabel, setBackupLabel] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Flight Fields
  const [flightAirline, setFlightAirline] = useState('');
  const [flightCode, setFlightCode] = useState('');
  const [flightDepDate, setFlightDepDate] = useState('');
  const [flightDepTime, setFlightDepTime] = useState('');
  const [flightArrDate, setFlightArrDate] = useState('');
  const [flightArrTime, setFlightArrTime] = useState('');
  const [flightDepCode, setFlightDepCode] = useState('');
  const [flightDepAirport, setFlightDepAirport] = useState('');
  const [flightDepTerminal, setFlightDepTerminal] = useState('');
  const [flightArrCode, setFlightArrCode] = useState('');
  const [flightArrAirport, setFlightArrAirport] = useState('');
  const [flightArrTerminal, setFlightArrTerminal] = useState('');
  const [flightCheckedBag, setFlightCheckedBag] = useState('');
  const [flightCarryOnBag, setFlightCarryOnBag] = useState('');
  const [flightCost, setFlightCost] = useState('');
  const [flightCurrency, setFlightCurrency] = useState('TWD');
  const [flightHasServiceFee, setFlightHasServiceFee] = useState(false);
  const [flightServiceFeePercentage, setFlightServiceFeePercentage] = useState('');
  const [flightHasTransit, setFlightHasTransit] = useState(false);
  const [flightTransitAirport, setFlightTransitAirport] = useState('');
  const [flightTransitCity, setFlightTransitCity] = useState('');
  const [flightTransitTerminal, setFlightTransitTerminal] = useState('');
  const [flightTransitArrivalTime, setFlightTransitArrivalTime] = useState('');
  const [flightTransitDepartureTime, setFlightTransitDepartureTime] = useState('');
  const [flightTransitDuration, setFlightTransitDuration] = useState('');
  const [flightTransitFlightCode, setFlightTransitFlightCode] = useState('');
  const [flightFirstLegDuration, setFlightFirstLegDuration] = useState('');
  const [flightSecondLegDuration, setFlightSecondLegDuration] = useState('');
  const [flightDuration, setFlightDuration] = useState('');
  const [flightParticipants, setFlightParticipants] = useState<string[]>([]);
  const [isFlightPotential, setIsFlightPotential] = useState(false);

  // Stay Fields
  const [checkInDate, setCheckInDate] = useState('');
  const [checkInTime, setCheckInTime] = useState('15:00');
  const [checkOutDate, setCheckOutDate] = useState('');
  const [checkOutTime, setCheckOutTime] = useState('11:00');
  const [checkIn, setCheckIn] = useState('');
  const [checkOut, setCheckOut] = useState('');
  const [hasBreakfast, setHasBreakfast] = useState(false);
  const [hasDinner, setHasDinner] = useState(false);
  const [stayTotalAmount, setStayTotalAmount] = useState('');
  const [stayCurrency, setStayCurrency] = useState('TWD');
  const [stayHasServiceFee, setStayHasServiceFee] = useState(false);
  const [stayFeePercentage, setStayFeePercentage] = useState('');
  const [stayParticipants, setStayParticipants] = useState<string[]>([]);
  const [stayIncludeInBudget, setStayIncludeInBudget] = useState(true);
  const [legacyStayDetails, setLegacyStayDetails] = useState<ScheduleItem['stayDetails'] | null>(null);

  // Car Rental Fields
  const [transportMode, setTransportMode] = useState<'transit' | 'rental'>('transit');
  const [transitLegs, setTransitLegs] = useState<TransitLeg[]>([
    { id: '1', fromStation: '', toStation: '', departureTime: '09:00', arrivalTime: '', transportType: 'train', serviceNumber: '', platform: '' }
  ]);
  const [transitFare, setTransitFare] = useState<TransitFareDetails>({
    passUsed: 'point_to_point',
    originalPrice: '',
    discountedPrice: '',
    currency: 'TWD',
    extraFeeName: '',
    seatReservationFee: '',
    seatReservationFeeCurrency: 'TWD',
    notes: ''
  });
  const [transitParticipants, setTransitParticipants] = useState<string[]>([]);
  const [isTransitPotential, setIsTransitPotential] = useState(false);

  const [hasRental, setHasRental] = useState(false);
  const [rentalCompany, setRentalCompany] = useState('');
  const [carModel, setCarModel] = useState('');
  const [pickupDate, setPickupDate] = useState('');
  const [pickupTime, setPickupTime] = useState('');
  const [returnDate, setReturnDate] = useState('');
  const [returnTime, setReturnTime] = useState('');
  const [rentalCost, setRentalCost] = useState('');
  const [rentalCurrency, setRentalCurrency] = useState('TWD');
  const [rentalHasServiceFee, setRentalHasServiceFee] = useState(false);
  const [rentalServiceFeePercentage, setRentalServiceFeePercentage] = useState('');
  const [estimatedFuelCost, setEstimatedFuelCost] = useState('');
  const [fuelCurrency, setFuelCurrency] = useState('TWD');
  const [rentalExpenses, setRentalExpenses] = useState<ExpenseItem[]>([]);
  const [rentalParticipants, setRentalParticipants] = useState<string[]>([]);
  const [isRentalPotential, setIsRentalPotential] = useState(false);
  const [expenseToDelete, setExpenseToDelete] = useState<string | null>(null);

  // Spot/Food Fields
  const [hasTicket, setHasTicket] = useState(false);
  const [ticketCost, setTicketCost] = useState('');
  const [selectedCurrency, setSelectedCurrency] = useState('TWD');
  const [hasServiceFee, setHasServiceFee] = useState(false);
  const [serviceFeePercentage, setServiceFeePercentage] = useState('');
  const [participantIds, setParticipantIds] = useState<string[]>([]);
  const [isPotential, setIsPotential] = useState(false);
  const [imageNotice, setImageNotice] = useState<{ text: string; tone: 'warn' | 'error' } | null>(null);

  const initializedSessionRef = useRef<string | null>(null);
  const initialFlightDepRef = useRef<string>('');
  const initialFlightDateMatchedRef = useRef<boolean>(true);
  const initialStayCheckInRef = useRef<string>('');
  const initialStayDateMatchedRef = useRef<boolean>(true);
  const initialPickupRef = useRef<string>('');
  const initialRentalDateMatchedRef = useRef<boolean>(true);

  useEffect(() => {
    if (!isOpen) {
      initializedSessionRef.current = null;
      return;
    }
    const sessionKey = initialData ? `edit:${initialData.id}` : 'create';
    if (initializedSessionRef.current === sessionKey) return;
    initializedSessionRef.current = sessionKey;

    if (isOpen) {
      if (initialData) {
        setStep('details');
        setSelectedType(initialData.type);
        setTitle(initialData.title);
        setItemDate(initialData.date || currentDate || '');
        setTime(initialData.time || '09:00');
        setLocation(initialData.location);
        setNotes(initialData.notes || '');
        setImages(initialData.images || []);
        setSharedImages(Array.isArray(initialData.sharedImages) ? initialData.sharedImages.map(r => ({ ...r })) : []);
        setIsSharedPickerOpen(false);
        setPhotoToDeleteConfirm(null);
        setImageNotice(null);
        setPhotoPlacement(initialData.photoPlacement || 'middle');
        setPhotoOffsetY(typeof initialData.photoOffsetY === 'number' ? initialData.photoOffsetY : 50);
        if (initialData.gps) setGpsInput(`${initialData.gps.lat}, ${initialData.gps.lng}`);
        else setGpsInput('');
        if (initialData.backup) {
          setIsBackup(true);
          setBackupReason(initialData.backup.reason || 'rain');
          setBackupLabel(initialData.backup.reason === 'custom' ? (initialData.backup.label || '') : '');
        } else {
          setIsBackup(false);
          setBackupReason('rain');
          setBackupLabel('');
        }

        // Flight
        if (initialData.flightDetails) {
            const initFlightDep = initialData.flightDetails.departureDate || initialData.date || currentDate || '';
            initialFlightDepRef.current = initFlightDep;
            initialFlightDateMatchedRef.current = !initialData.date || initialData.date === initFlightDep;
            setFlightAirline(initialData.flightDetails.airline || '');
            setFlightCode(initialData.flightDetails.flightCode || '');
            setFlightDepDate(initFlightDep);
            setFlightDepTime(initialData.flightDetails.departureTime || initialData.time || '09:00');
            setFlightArrDate(initialData.flightDetails.arrivalDate || initialData.date || currentDate || '');
            setFlightArrTime(initialData.flightDetails.arrivalTime || '12:00');
            setFlightDepCode(initialData.flightDetails.departureCode || '');
            setFlightDepAirport(initialData.flightDetails.departureAirport || '');
            setFlightDepTerminal(initialData.flightDetails.departureTerminal || '');
            setFlightArrCode(initialData.flightDetails.arrivalCode || '');
            setFlightArrAirport(initialData.flightDetails.arrivalAirport || '');
            setFlightArrTerminal(initialData.flightDetails.arrivalTerminal || '');
            setFlightHasTransit(initialData.flightDetails.hasTransit || !!initialData.flightDetails.transitAirport || !!initialData.flightDetails.transitCity);
            setFlightTransitAirport(initialData.flightDetails.transitAirport || '');
            setFlightTransitCity(initialData.flightDetails.transitCity || '');
            setFlightTransitTerminal(initialData.flightDetails.transitTerminal || '');
            setFlightTransitArrivalTime(initialData.flightDetails.transitArrivalTime || '');
            setFlightTransitDepartureTime(initialData.flightDetails.transitDepartureTime || '');
            setFlightTransitDuration(initialData.flightDetails.transitDuration || '');
            setFlightTransitFlightCode(initialData.flightDetails.transitFlightCode || '');
            setFlightFirstLegDuration(initialData.flightDetails.firstLegDuration || '');
            setFlightSecondLegDuration(initialData.flightDetails.secondLegDuration || '');
            setFlightDuration(initialData.flightDetails.flightDuration || '');
            setFlightCheckedBag(initialData.flightDetails.checkedBag || '');
            setFlightCarryOnBag(initialData.flightDetails.carryOnBag || '');
            setFlightCost(initialData.flightDetails.cost?.toString() || '');
            setFlightCurrency(initialData.flightDetails.currency || 'TWD');
            setFlightHasServiceFee(initialData.flightDetails.hasServiceFee || false);
            setFlightServiceFeePercentage(initialData.flightDetails.serviceFeePercentage?.toString() || '');
            const resolvedFlightParts = initialData.flightDetails.participants && initialData.flightDetails.participants.length > 0
                ? resolveParticipantIds(initialData.flightDetails.participants, members).participantIds
                : members.map(m => m.id);
            setFlightParticipants(resolvedFlightParts);
            setIsFlightPotential(initialData.flightDetails.isPotential || false);
        } else {
            const initFlightDep = initialData.date || currentDate || '';
            initialFlightDepRef.current = initFlightDep;
            initialFlightDateMatchedRef.current = true;
            setFlightDepDate(initFlightDep);
            setFlightDepTime(initialData.time || '09:00');
            setFlightArrDate(initialData.date || currentDate || '');
            setFlightArrTime('12:00');
            setFlightDepCode('');
            setFlightDepAirport('');
            setFlightDepTerminal('');
            setFlightArrCode('');
            setFlightArrAirport('');
            setFlightArrTerminal('');
            setFlightHasTransit(false);
            setFlightTransitAirport('');
            setFlightTransitCity('');
            setFlightTransitTerminal('');
            setFlightTransitArrivalTime('');
            setFlightTransitDepartureTime('');
            setFlightTransitDuration('');
            setFlightTransitFlightCode('');
            setFlightFirstLegDuration('');
            setFlightSecondLegDuration('');
            setFlightDuration('');
            setFlightParticipants(members.map(m => m.id));
        }

        // Stay
        const initCheckInDate = initialData.stayDetails?.checkIn || initialData.stayDetails?.checkInDate || initialData.date || currentDate || '';
        const initCheckOutDate = initialData.stayDetails?.checkOut || initialData.stayDetails?.checkOutDate || initialData.date || currentDate || '';
        const initCheckInTime = initialData.stayDetails?.checkInTime || initialData.checkIn || '15:00';
        const initCheckOutTime = initialData.stayDetails?.checkOutTime || initialData.checkOut || '11:00';
        initialStayCheckInRef.current = initCheckInDate;
        initialStayDateMatchedRef.current = !initialData.date || initialData.date === initCheckInDate;
        setCheckIn(initCheckInTime);
        setCheckOut(initCheckOutTime);
        setCheckInDate(initCheckInDate);
        setCheckInTime(initCheckInTime);
        setCheckOutDate(initCheckOutDate);
        setCheckOutTime(initCheckOutTime);
        setHasBreakfast(initialData.meals?.breakfast || false);
        setHasDinner(initialData.meals?.dinner || false);
        if (initialData.stayDetails) {
            const sd = initialData.stayDetails;
            const hasNewTotal = typeof sd.totalAmount === 'number' && !Number.isNaN(sd.totalAmount);
            if (hasNewTotal) {
                setStayTotalAmount(sd.totalAmount!.toString());
                setLegacyStayDetails(null);
            } else if (typeof sd.cost === 'number' && sd.cost > 0) {
                setStayTotalAmount('');
                setLegacyStayDetails(sd);
            } else {
                setStayTotalAmount('');
                setLegacyStayDetails(null);
            }
            setStayCurrency(sd.currency || 'TWD');
            const stayFeeOn = typeof sd.feeEnabled === 'boolean' ? sd.feeEnabled : Boolean(sd.hasServiceFee);
            setStayHasServiceFee(stayFeeOn);
            if (typeof sd.feeRate === 'number' && Number.isFinite(sd.feeRate)) {
              setStayFeePercentage(formatFeePercentDisplay(sd.feeRate * 100));
            } else if (sd.serviceFeePercentage !== undefined && sd.serviceFeePercentage !== null) {
              setStayFeePercentage(String(sd.serviceFeePercentage));
            } else {
              setStayFeePercentage(stayFeeOn ? '1.5' : '');
            }
            const rawPayers = Array.isArray(sd.payers) ? sd.payers : Array.isArray(sd.participants) ? sd.participants : [];
            const resolvedStayParts = rawPayers.length > 0
                ? resolveParticipantIds(rawPayers, members).participantIds
                : members.map(m => m.id);
            setStayParticipants(resolvedStayParts);
            setStayIncludeInBudget(typeof sd.includeInBudget === 'boolean' ? sd.includeInBudget : !(sd.isPotential ?? false));
        } else {
            setStayTotalAmount('');
            setStayCurrency('TWD');
            setStayHasServiceFee(false);
            setStayFeePercentage('');
            setStayParticipants(members.map(m => m.id));
            setStayIncludeInBudget(true);
            setLegacyStayDetails(null);
        }

        // Transport: Universal Transit or Car Rental
        if (initialData.transitDetails) {
            setTransportMode('transit');
            setTransitLegs(initialData.transitDetails.legs && initialData.transitDetails.legs.length > 0 ? initialData.transitDetails.legs : [
              { id: '1', fromStation: initialData.location || '', toStation: '', departureTime: initialData.time || '09:00', arrivalTime: '', transportType: 'train', serviceNumber: '', platform: '' }
            ]);
            setTransitFare(initialData.transitDetails.fare ? {
              ...initialData.transitDetails.fare,
              originalPrice: initialData.transitDetails.fare.originalPrice !== undefined ? initialData.transitDetails.fare.originalPrice : '',
              discountedPrice: initialData.transitDetails.fare.discountedPrice !== undefined ? initialData.transitDetails.fare.discountedPrice : '',
              currency: initialData.transitDetails.fare.currency || 'TWD',
              hasServiceFee: initialData.transitDetails.fare.hasServiceFee || false,
              serviceFeePercentage: initialData.transitDetails.fare.serviceFeePercentage !== undefined ? initialData.transitDetails.fare.serviceFeePercentage : '',
              extraFeeName: initialData.transitDetails.fare.extraFeeName || '',
              seatReservationFee: initialData.transitDetails.fare.seatReservationFee !== undefined ? initialData.transitDetails.fare.seatReservationFee : '',
              seatReservationFeeCurrency: initialData.transitDetails.fare.seatReservationFeeCurrency || initialData.transitDetails.fare.currency || 'TWD',
              notes: initialData.transitDetails.fare.notes || ''
            } : {
              originalPrice: '',
              discountedPrice: '',
              currency: 'TWD',
              hasServiceFee: false,
              serviceFeePercentage: '',
              extraFeeName: '',
              seatReservationFee: '',
              seatReservationFeeCurrency: 'TWD',
              notes: ''
            });
            const resolvedTransitParts = initialData.transitDetails.participants && initialData.transitDetails.participants.length > 0
              ? resolveParticipantIds(initialData.transitDetails.participants, members).participantIds
              : members.map(m => m.id);
            setTransitParticipants(resolvedTransitParts);
            const editIncludeInBudget = typeof initialData.transitDetails.includeInBudget === 'boolean'
              ? initialData.transitDetails.includeInBudget
              : !(initialData.transitDetails.isPotential ?? false);
            setIsTransitPotential(!editIncludeInBudget);
        } else if (initialData.carRental?.hasRental) {
            setTransportMode('rental');
            setTransitParticipants(members.map(m => m.id));
        } else {
            setTransportMode('transit');
            setTransitLegs([
              { id: '1', fromStation: initialData.location || '', toStation: '', departureTime: initialData.time || '09:00', arrivalTime: '', transportType: 'train', serviceNumber: '', platform: '' }
            ]);
            setTransitFare({
              originalPrice: '',
              discountedPrice: '',
              currency: 'TWD',
              extraFeeName: '',
              seatReservationFee: '',
              seatReservationFeeCurrency: 'TWD',
              notes: ''
            });
            setTransitParticipants(members.map(m => m.id));
            setIsTransitPotential(false);
        }

        // Car Rental
        if (initialData.carRental) {
           const initPickup = initialData.carRental.pickupDate || initialData.date || currentDate || '';
           initialPickupRef.current = initPickup;
           initialRentalDateMatchedRef.current = !initialData.date || initialData.date === initPickup;
           setHasRental(initialData.carRental.hasRental);
           setRentalCompany(initialData.carRental.company || '');
           setCarModel(initialData.carRental.carModel || '');
           setPickupDate(initPickup);
           setPickupTime(initialData.carRental.pickupTime || '09:00');
           setReturnDate(initialData.carRental.returnDate || initialData.date || currentDate || '');
           setReturnTime(initialData.carRental.returnTime || '18:00');
           setRentalCost(initialData.carRental.rentalCost?.toString() || '');
           setRentalCurrency(initialData.carRental.rentalCurrency || 'TWD');
           setRentalHasServiceFee(initialData.carRental.hasServiceFee || false);
           setRentalServiceFeePercentage(initialData.carRental.serviceFeePercentage?.toString() || '');
           setEstimatedFuelCost(initialData.carRental.estimatedFuelCost?.toString() || '');
           setFuelCurrency(initialData.carRental.fuelCurrency || 'TWD');
           setRentalExpenses(initialData.carRental.expenses || []);
           const resolvedRentalParts = initialData.carRental.participants && initialData.carRental.participants.length > 0
             ? resolveParticipantIds(initialData.carRental.participants, members).participantIds
             : members.map(m => m.id);
           setRentalParticipants(resolvedRentalParts);
           setIsRentalPotential(initialData.carRental.isPotential || false);
        } else {
           const initPickup = initialData.date || currentDate || '';
           initialPickupRef.current = initPickup;
           initialRentalDateMatchedRef.current = true;
           setPickupDate(initPickup);
           setPickupTime('09:00');
           setReturnDate(initialData.date || currentDate || '');
           setReturnTime('18:00');
           setRentalParticipants(members.map(m => m.id));
        }

        // Spot / Food
        if (initialData.spotDetails) {
          setHasTicket(Boolean(initialData.spotDetails.hasTicket || Number(initialData.spotDetails.ticketCost) > 0));
          setTicketCost(initialData.spotDetails.ticketCost?.toString() || '');
          setSelectedCurrency(initialData.spotDetails.currency || 'TWD');
          setHasServiceFee(initialData.spotDetails.hasServiceFee || false);
          setServiceFeePercentage(initialData.spotDetails.serviceFeePercentage?.toString() || '');
          const resolvedSpotParts = initialData.spotDetails.participants && initialData.spotDetails.participants.length > 0
            ? resolveParticipantIds(initialData.spotDetails.participants, members).participantIds
            : members.map(m => m.id);
          setParticipantIds(resolvedSpotParts);
          setIsPotential(initialData.spotDetails.isPotential || false);
        } else {
            setHasTicket(false);
            setTicketCost('');
            setHasServiceFee(false);
            setServiceFeePercentage('');
            setParticipantIds(members.map(m => m.id));
            setIsPotential(false);
        }
      } else {
        // Reset Logic
        initialFlightDepRef.current = currentDate || '';
        initialFlightDateMatchedRef.current = true;
        initialStayCheckInRef.current = currentDate || '';
        initialStayDateMatchedRef.current = true;
        initialPickupRef.current = currentDate || '';
        initialRentalDateMatchedRef.current = true;
        setStep('category'); setTitle(''); setItemDate(currentDate || ''); setTime('09:00'); setLocation(''); setNotes(''); setGpsInput('');
        setIsBackup(false); setBackupReason('rain'); setBackupLabel('');
        // Reset Category Specifics
        setFlightAirline(''); setFlightCode(''); setFlightDepDate(currentDate || ''); setFlightDepTime('09:00'); setFlightArrDate(currentDate || ''); setFlightArrTime('12:00'); setFlightDepCode(''); setFlightDepAirport(''); setFlightDepTerminal(''); setFlightArrCode(''); setFlightArrAirport(''); setFlightArrTerminal(''); setFlightHasTransit(false); setFlightTransitAirport(''); setFlightTransitCity(''); setFlightTransitTerminal(''); setFlightTransitArrivalTime(''); setFlightTransitDepartureTime(''); setFlightTransitDuration(''); setFlightTransitFlightCode(''); setFlightFirstLegDuration(''); setFlightSecondLegDuration(''); setFlightDuration(''); setFlightCheckedBag(''); setFlightCarryOnBag(''); setFlightCost(''); setFlightCurrency('TWD'); setFlightHasServiceFee(false); setFlightServiceFeePercentage(''); setFlightParticipants(members.map(m => m.id)); setIsFlightPotential(false);
        setCheckIn('15:00'); setCheckOut('11:00'); setCheckInDate(currentDate || ''); setCheckInTime('15:00'); setCheckOutDate(currentDate || ''); setCheckOutTime('11:00'); setHasBreakfast(false); setHasDinner(false); setStayTotalAmount(''); setStayCurrency('TWD'); setStayHasServiceFee(false); setStayFeePercentage(''); setStayParticipants(members.map(m => m.id)); setStayIncludeInBudget(true); setLegacyStayDetails(null);
        setTransportMode('transit');
        setTransitLegs([
          { id: '1', fromStation: '', toStation: '', departureTime: '09:00', arrivalTime: '', transportType: 'train', serviceNumber: '', platform: '' }
        ]);
        setTransitFare({
          passUsed: 'point_to_point',
          originalPrice: '',
          discountedPrice: '',
          currency: 'TWD',
          hasServiceFee: false,
          serviceFeePercentage: '',
          extraFeeName: '',
          seatReservationFee: '',
          seatReservationFeeCurrency: 'TWD',
          notes: ''
        });
        setTransitParticipants(members.map(m => m.id));
        setIsTransitPotential(false);
        setHasRental(false); setRentalCompany(''); setCarModel(''); setPickupDate(currentDate || ''); setPickupTime('09:00'); setReturnDate(currentDate || ''); setReturnTime('18:00'); setRentalCost(''); setRentalCurrency('TWD'); setRentalHasServiceFee(false); setRentalServiceFeePercentage(''); setEstimatedFuelCost(''); setFuelCurrency('TWD'); setRentalExpenses([]); setRentalParticipants(members.map(m => m.id)); setIsRentalPotential(false); setExpenseToDelete(null);
        setHasTicket(false); setTicketCost(''); setSelectedCurrency('TWD'); setHasServiceFee(false); setServiceFeePercentage(''); setParticipantIds(members.map(m => m.id)); setIsPotential(false);
        setImages([]);
        setSharedImages([]);
        setIsSharedPickerOpen(false);
        setPhotoToDeleteConfirm(null);
        setImageNotice(null);
        setPhotoPlacement('middle');
        setPhotoOffsetY(50);
      }
    }
  }, [isOpen, initialData, members, currentDate]);

  const handleSetTransitLegs: React.Dispatch<React.SetStateAction<TransitLeg[]>> = (updater) => {
    setTransitLegs(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      if (next[0]?.departureTime && next[0].departureTime !== prev[0]?.departureTime) {
        setTime(next[0].departureTime);
      }
      return next;
    });
  };

  // Toggle Helpers
  const toggleParticipant = (id: string, setFunc: React.Dispatch<React.SetStateAction<string[]>>) => {
    setFunc(prev => prev.includes(id) ? prev.filter(p => p !== id) : [...prev, id]);
  };

  // Helper for opening maps
  const openExternalMap = (query: string) => {
      const parsed = parseGpsInput(query);
      const url = parsed.ok
        ? buildGoogleMapsPlaceUrl(parsed.lat, parsed.lng)
        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
      window.open(url, '_blank', 'noopener,noreferrer');
  };

  const resolvedImageSources = useMemo(
    () => imageSources ?? buildImageSources(allScheduleItems, [], [], []),
    [imageSources, allScheduleItems]
  );

  const effectivePreview = useMemo(
    () => getEffectiveImages({ images, sharedImages }, resolvedImageSources),
    [images, sharedImages, resolvedImageSources]
  );

  const eligibleSources = useMemo(
    () =>
      getEligibleSharedPhotoSources({
        itemType: selectedType,
        excludeItemId: initialData?.id ?? null,
        isCarRental: selectedType === 'transport' && transportMode === 'rental',
        sources: resolvedImageSources,
      }),
    [selectedType, initialData?.id, transportMode, resolvedImageSources]
  );

  const hasEligibleSharedSources =
    eligibleSources.scheduleSources.length > 0 || eligibleSources.bookingSources.length > 0;

  const sharedQuota = getSharedPhotoQuota(images.length, sharedImages.length, DEFAULT_MAX_IMAGES_PER_ITEM);

  const itemDeleteRefCount = useMemo(() => {
    if (!initialData?.id) return 0;
    return countReferencesToSource({
      scheduleItems: allScheduleItems,
      src: 'schedule',
      fromId: initialData.id,
    });
  }, [initialData?.id, allScheduleItems]);

  // Image Upload Handlers
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    if (sharedQuota.remaining <= 0) {
      setImageNotice({
        text: `已達 ${DEFAULT_MAX_IMAGES_PER_ITEM} 張上限（含共用照片）`,
        tone: 'error',
      });
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setIsUploadingImage(true);
    setImageNotice(null);
    setUploadProgressText(`1/${files.length}`);
    try {
      const result = await processImageFilesWithCapacity(images, files, {
        maxCount: Math.max(0, DEFAULT_MAX_IMAGES_PER_ITEM - sharedImages.length),
        tripId,
        onProgress: (current, total) => setUploadProgressText(`${current}/${total}`),
      });
      setImages(result.images);
      if (result.notice) {
        setImageNotice({ text: result.notice, tone: result.limitReached ? 'error' : 'warn' });
      }
    } catch (err) {
      console.error('圖片處理失敗', err);
      setImageNotice({ text: '圖片處理失敗，請重試', tone: 'error' });
    } finally {
      setIsUploadingImage(false);
      setUploadProgressText('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemoveImage = (indexToRemove: number) => {
    const targetImg = images[indexToRemove];
    if (initialData?.id && targetImg) {
      const hash = fingerprintImage(targetImg);
      const refCount = countReferencesToPhotoHash({
        scheduleItems: allScheduleItems,
        src: 'schedule',
        fromId: initialData.id,
        hash,
      });
      if (refCount > 0) {
        setPhotoToDeleteConfirm({ index: indexToRemove, refCount });
        return;
      }
    }
    setImages(prev => prev.filter((_, idx) => idx !== indexToRemove));
  };

  const confirmRemoveReferencedImage = () => {
    if (!photoToDeleteConfirm) return;
    const idxToRemove = photoToDeleteConfirm.index;
    setImages(prev => prev.filter((_, idx) => idx !== idxToRemove));
    setPhotoToDeleteConfirm(null);
  };

  const handleRemoveSharedRef = (refIndex: number) => {
    setSharedImages(prev => prev.filter((_, idx) => idx !== refIndex));
  };

  const handleClearDanglingRefs = () => {
    if (!sourcesLoaded || effectivePreview.dangling.length === 0) return;
    const danglingRefIndices = new Set(
      effectivePreview.resolvedShared.filter((r) => !r.url).map((r) => r.refIndex)
    );
    setSharedImages(prev => prev.filter((_, idx) => !danglingRefIndices.has(idx)));
    setImageNotice(null);
  };

  const handlePromoteSharedToOwn = async (refIndex: number) => {
    if (isPromotingIndex !== null) return;
    setIsPromotingIndex(refIndex);
    setImageNotice(null);
    try {
      const res = await tryPromoteSharedImageToOwn({
        ownImages: images,
        sharedImages,
        refIndex,
        sources: resolvedImageSources,
      });
      if (!res.ok) {
        setImageNotice({ text: res.reason || '無法轉存為自己的照片', tone: 'error' });
        return;
      }
      setImages(res.images);
      setSharedImages(res.sharedImages);
    } finally {
      setIsPromotingIndex(null);
    }
  };

  const handleMoveImage = (fromIndex: number, direction: 'left' | 'right') => {
    const toIndex = direction === 'left' ? fromIndex - 1 : fromIndex + 1;
    if (toIndex < 0 || toIndex >= images.length) return;
    setImages(prev => {
      const next = [...prev];
      const temp = next[fromIndex];
      next[fromIndex] = next[toIndex];
      next[toIndex] = temp;
      return next;
    });
  };

  const handleSetMainImage = (index: number) => {
    if (index <= 0 || index >= images.length) return;
    setImages(prev => {
      const next = [...prev];
      const [selected] = next.splice(index, 1);
      next.unshift(selected);
      return next;
    });
  };

  // Rental Expense Helpers
  const addRentalExpense = () => setRentalExpenses([...rentalExpenses, { id: randomId('exp'), name: '', amount: '', currency: 'TWD', hasServiceFee: false, serviceFeePercentage: '' }]);
  const updateRentalExpense = (id: string, field: keyof ExpenseItem, value: any) => setRentalExpenses(prev => prev.map(item => item.id === id ? { ...item, [field]: value } : item));
  const removeRentalExpense = (id: string) => setRentalExpenses(prev => prev.filter(item => item.id !== id));
  const confirmRemoveExpense = () => { if (expenseToDelete) { removeRentalExpense(expenseToDelete); setExpenseToDelete(null); } };

  const handleSubmit = async () => {
    let finalTitle = title;
    let finalLocation = location || '未指定地點';

    if (selectedType === 'transport' && transportMode === 'transit') {
      if (!finalTitle) {
        if (transitLegs.length > 0 && (transitLegs[0].fromStation || transitLegs[transitLegs.length - 1].toStation)) {
          finalTitle = `${transitLegs[0].fromStation || '出發'} ➔ ${transitLegs[transitLegs.length - 1].toStation || '目的地'}`;
        } else {
          finalTitle = '交通轉乘路線';
        }
      }
      if ((!location || location === '未指定地點') && transitLegs.length > 0 && transitLegs[0].fromStation) {
        finalLocation = transitLegs[0].fromStation;
      }
    }

    if (!finalTitle) return;

    const finalDate = itemDate || (initialData ? initialData.date : currentDate);
    const finalTime = time || '09:00';
    const sanitizedShared = sanitizeSharedImageRefs(sharedImages);
    const hasAnyDisplayPhoto = images.length > 0 || effectivePreview.images.length > 0;
    const itemData: Omit<ScheduleItem, 'id'> = { 
      date: finalDate, 
      time: finalTime, 
      title: finalTitle, 
      type: selectedType, 
      location: finalLocation, 
      notes,
      images: images.length > 0 ? images : undefined,
      sharedImages: sanitizedShared,
      photoPlacement: hasAnyDisplayPhoto ? photoPlacement : undefined,
      photoOffsetY: hasAnyDisplayPhoto ? photoOffsetY : undefined,
    };
    const normalizedBackup = normalizeBackup({
      enabled: isBackup,
      reason: backupReason,
      label: backupLabel,
    });
    if (normalizedBackup) {
      itemData.backup = normalizedBackup;
    }
    if (gpsInput.trim()) {
      const parsedGps = parseGpsInput(gpsInput);
      if (!parsedGps.ok) {
        setSaveError(parsedGps.reason);
        return;
      }
      itemData.gps = { lat: parsedGps.lat, lng: parsedGps.lng };
    }

    const parseOptionalNumber = (raw: unknown): number | null => {
      const res = parseStrictNumber(raw);
      return res.ok ? res.value : null;
    };

    if (selectedType === 'flight') {
        const parsedFlightCost = flightCost.trim() === '' ? 0 : parseOptionalNumber(flightCost);
        if (parsedFlightCost === null) {
          setSaveError('請輸入有效的機票金額');
          return;
        }
        const parsedFlightFee = flightHasServiceFee && flightServiceFeePercentage.trim() !== ''
          ? parseOptionalNumber(flightServiceFeePercentage)
          : 0;
        if (parsedFlightFee === null) {
          setSaveError('請輸入有效的手續費比例');
          return;
        }
        if (parsedFlightCost > 0 && flightParticipants.length === 0) {
          setSaveError('請至少選一位分攤的人');
          return;
        }
        itemData.flightDetails = {
            airline: flightAirline, flightCode, departureDate: flightDepDate, departureTime: flightDepTime, arrivalDate: flightArrDate, arrivalTime: flightArrTime,
            departureCode: flightDepCode.trim().toUpperCase(),
            departureAirport: flightDepAirport,
            departureTerminal: flightDepTerminal.trim().toUpperCase(),
            arrivalCode: flightArrCode.trim().toUpperCase(),
            arrivalAirport: flightArrAirport,
            arrivalTerminal: flightArrTerminal.trim().toUpperCase(),
            hasTransit: flightHasTransit || !!flightTransitAirport || !!flightTransitCity,
            transitAirport: flightTransitAirport.trim().toUpperCase(),
            transitCity: flightTransitCity,
            transitTerminal: flightTransitTerminal.trim().toUpperCase(),
            transitArrivalTime: flightTransitArrivalTime,
            transitDepartureTime: flightTransitDepartureTime,
            transitDuration: flightTransitDuration,
            transitFlightCode: flightTransitFlightCode,
            firstLegDuration: flightFirstLegDuration,
            secondLegDuration: flightSecondLegDuration,
            flightDuration: flightDuration,
            checkedBag: flightCheckedBag, carryOnBag: flightCarryOnBag,
            cost: parsedFlightCost, currency: flightCurrency, hasServiceFee: flightHasServiceFee, serviceFeePercentage: flightHasServiceFee ? parsedFlightFee : undefined, participants: flightParticipants, isPotential: isFlightPotential
        };
        if (flightDepDate && (initialFlightDateMatchedRef.current || flightDepDate !== initialFlightDepRef.current)) {
          itemData.date = flightDepDate;
        }
        if (flightDepTime) itemData.time = flightDepTime;
    }
    if (selectedType === 'stay') {
      const trimmedTotal = stayTotalAmount.trim();
      const parsedTotal = trimmedTotal !== '' ? parseOptionalNumber(trimmedTotal) : null;
      if (trimmedTotal !== '' && parsedTotal === null) {
        setSaveError('請輸入有效的住宿總價');
        return;
      }
      const parsedStayFee =
        stayHasServiceFee && stayFeePercentage.trim() !== ''
          ? parseOptionalNumber(stayFeePercentage)
          : 0;
      if (parsedStayFee === null) {
        setSaveError('請輸入有效的手續費比例');
        return;
      }
      const optionalRememberedFee =
        !stayHasServiceFee && stayFeePercentage.trim() !== ''
          ? parseOptionalNumber(stayFeePercentage)
          : null;
      const savedStayFeeRate = stayHasServiceFee
        ? parsedStayFee / 100
        : optionalRememberedFee !== null
        ? optionalRememberedFee / 100
        : DEFAULT_STAY_FEE_RATE;
      const hasEnteredTotal = parsedTotal !== null;
      if (hasEnteredTotal && stayParticipants.length === 0) {
        setSaveError('請至少選一位分攤的人');
        return;
      }
      itemData.checkIn = checkInTime || checkIn;
      itemData.checkOut = checkOutTime || checkOut;
      itemData.meals = { breakfast: hasBreakfast, dinner: hasDinner };

      if (!hasEnteredTotal && legacyStayDetails) {
        // 舊格式資料若未重填總價，保留原始舊欄位不覆蓋
        itemData.stayDetails = {
          ...legacyStayDetails,
          checkInDate,
          checkInTime: checkInTime || checkIn,
          checkOutDate,
          checkOutTime: checkOutTime || checkOut,
          participants: stayParticipants,
          hasServiceFee: stayHasServiceFee,
          serviceFeePercentage: stayHasServiceFee ? parsedStayFee : undefined,
          isPotential: !stayIncludeInBudget,
        };
      } else {
        // 僅儲存原始輸入，不儲存計算結果 (perPerson / sum 等由 splitCost 即時計算)
        itemData.stayDetails = {
          ...(hasEnteredTotal && parsedTotal !== null ? { totalAmount: parsedTotal } : {}),
          currency: stayCurrency,
          payers: stayParticipants,
          feeEnabled: stayHasServiceFee,
          feeRate: savedStayFeeRate,
          rounding: 'ceil',
          includeInBudget: stayIncludeInBudget,
          checkIn: checkInDate,
          checkOut: checkOutDate,
          checkInDate,
          checkInTime: checkInTime || checkIn,
          checkOutDate,
          checkOutTime: checkOutTime || checkOut,
        };
      }
      if (checkInDate && (initialStayDateMatchedRef.current || checkInDate !== initialStayCheckInRef.current)) {
        itemData.date = checkInDate;
      }
      if (checkInTime) itemData.time = checkInTime;
    }
    if (selectedType === 'transport') {
      if (transportMode === 'transit') {
        const resolvedCheck = resolveTransitDetails({
          legs: transitLegs,
          fare: transitFare,
          participants: transitParticipants,
          isPotential: isTransitPotential,
          includeInBudget: !isTransitPotential,
        }, []);
        const hasTransitExpense =
          resolvedCheck.unitPrice > 0 ||
          resolvedCheck.extraItems.some(e => e.amount > 0);
        if (hasTransitExpense && transitParticipants.length === 0) {
          setSaveError('請至少選一位分攤的人');
          return;
        }
        const effectiveDepartureTime = transitLegs[0]?.departureTime || finalTime;
        const updatedLegs = transitLegs.map((leg, idx) => (idx === 0) ? { ...leg, departureTime: effectiveDepartureTime } : leg);
        itemData.transitDetails = {
          legs: updatedLegs,
          fare: transitFare,
          participants: transitParticipants,
          includeInBudget: !isTransitPotential,
          isPotential: isTransitPotential
        };
        itemData.time = effectiveDepartureTime;
      } else {
        const parsedRentalCost = rentalCost.trim() === '' ? 0 : parseOptionalNumber(rentalCost);
        const parsedFuelCost = estimatedFuelCost.trim() === '' ? 0 : parseOptionalNumber(estimatedFuelCost);
        const parsedRentalFee = rentalHasServiceFee && rentalServiceFeePercentage.trim() !== ''
          ? parseOptionalNumber(rentalServiceFeePercentage)
          : 0;
        if (hasRental && (parsedRentalCost === null || parsedFuelCost === null || parsedRentalFee === null)) {
          setSaveError('請輸入有效的租車金額或比例');
          return;
        }
        const hasInvalidRentalExtra = hasRental && rentalExpenses.some(e => {
          const amtEmpty = String(e.amount ?? '').trim() === '';
          const feeEmpty = !e.hasServiceFee || String(e.serviceFeePercentage ?? '').trim() === '';
          return (!amtEmpty && parseOptionalNumber(e.amount) === null) || (!feeEmpty && parseOptionalNumber(e.serviceFeePercentage) === null);
        });
        if (hasInvalidRentalExtra) {
          setSaveError('請輸入有效的額外費用金額或手續費比例');
          return;
        }
        const hasAnyRentalCost =
          (parsedRentalCost ?? 0) > 0 ||
          (parsedFuelCost ?? 0) > 0 ||
          rentalExpenses.some(e => (parseOptionalNumber(e.amount) ?? 0) > 0);
        if (hasRental && hasAnyRentalCost && rentalParticipants.length === 0) {
          setSaveError('請至少選一位分攤的人');
          return;
        }
        itemData.carRental = {
          hasRental, company: hasRental ? rentalCompany : undefined, carModel: hasRental ? carModel : undefined,
          pickupDate: hasRental ? pickupDate : undefined,
          pickupTime: hasRental ? pickupTime : undefined,
          returnDate: hasRental ? returnDate : undefined,
          returnTime: hasRental ? returnTime : undefined,
          rentalCost: hasRental ? (parsedRentalCost ?? 0) : undefined, rentalCurrency: hasRental ? rentalCurrency : undefined, hasServiceFee: hasRental ? rentalHasServiceFee : false, serviceFeePercentage: hasRental ? (parsedRentalFee ?? 0) : undefined,
          estimatedFuelCost: hasRental ? (parsedFuelCost ?? 0) : undefined, fuelCurrency: hasRental ? fuelCurrency : undefined, expenses: hasRental ? rentalExpenses.map(e => ({...e, amount: parseOptionalNumber(e.amount) ?? 0, serviceFeePercentage: parseOptionalNumber(e.serviceFeePercentage) ?? 0})) : [], participants: hasRental ? rentalParticipants : [], isPotential: hasRental ? isRentalPotential : false
        };
        if (pickupDate && (initialRentalDateMatchedRef.current || pickupDate !== initialPickupRef.current)) {
          itemData.date = pickupDate;
        }
        if (pickupTime) itemData.time = pickupTime;
        else itemData.time = finalTime;
      }
    }
    if (selectedType === 'spot' || selectedType === 'food') {
      const effectiveHasTicket = selectedType === 'food'
        ? (hasTicket || (parseOptionalNumber(ticketCost) ?? 0) > 0)
        : hasTicket;
      const parsedTicketCost = ticketCost.trim() === '' ? 0 : parseOptionalNumber(ticketCost);
      const parsedSpotFee = hasServiceFee && serviceFeePercentage.trim() !== ''
        ? parseOptionalNumber(serviceFeePercentage)
        : 0;
      if (effectiveHasTicket && (parsedTicketCost === null || parsedSpotFee === null)) {
        setSaveError('請輸入有效的金額或手續費比例');
        return;
      }
      if (effectiveHasTicket && (parsedTicketCost ?? 0) > 0 && participantIds.length === 0) {
        setSaveError('請至少選一位分攤的人');
        return;
      }
      itemData.spotDetails = {
        hasTicket: effectiveHasTicket,
        ticketCost: effectiveHasTicket ? (parsedTicketCost ?? 0) : undefined,
        currency: effectiveHasTicket ? selectedCurrency : undefined,
        hasServiceFee: effectiveHasTicket ? hasServiceFee : false,
        serviceFee: (effectiveHasTicket && hasServiceFee) ? (parsedTicketCost ?? 0) * (parsedSpotFee ?? 0) / 100 : undefined,
        serviceFeePercentage: (effectiveHasTicket && hasServiceFee) ? (parsedSpotFee ?? 0) : undefined,
        participants: effectiveHasTicket ? participantIds : undefined,
        isPotential: effectiveHasTicket ? isPotential : false
      };
    }
    
    if (isSaving) return;
    setIsSaving(true);
    setSaveError(null);

    try {
      await onSave(itemData);
      onClose();
    } catch (err: any) {
      console.error('儲存行程項目失敗:', err);
      setSaveError(
        err?.message?.includes('size') || err?.message?.includes('1,048,576')
          ? '照片總容量過大超出儲存限制，請嘗試刪除 1～2 張照片後再按儲存（您的編輯文字已完整保留！）。'
          : '儲存失敗，請重試！您的編輯內容已完整保留，未遺失。'
      );
    } finally {
      setIsSaving(false);
    }
  };

  // Reusable Components
  const availableCurrencyCodes = getAllowedCurrencyCodes(currencies);

  const CurrencySelect = ({ value, onChange, id, className = '' }: { value: string, onChange: (v: string) => void, id?: string, className?: string }) => (
      <select id={id} value={value} onChange={e => onChange(e.target.value)} className={`bg-white p-2 rounded-lg border border-beige-dark outline-none text-xs font-bold text-cocoa max-w-full min-h-[44px] ${className}`}>
          {availableCurrencyCodes.map(code => (
              <option key={code} value={code}>{code}</option>
          ))}
      </select>
  );

  const ParticipantsSelector = ({ selected, toggle }: { selected: string[], toggle: (id: string) => void }) => (
      <div className="flex flex-wrap gap-2 mt-2">
          {members.map(m => {
              const isSelected = selected.includes(m.id);
              return (
                  <button
                      key={m.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        toggle(m.id);
                        if (saveError) setSaveError(null);
                      }}
                      className={`min-h-[44px] flex items-center gap-1.5 pl-2 pr-3.5 py-2 rounded-xl text-xs font-bold border-2 transition-all ${isSelected ? 'bg-sage text-white border-sage shadow-sm' : 'bg-white text-gray-500 border-beige-dark hover:border-sage/50'}`}
                  >
                      <span aria-hidden="true" className="inline-flex flex-none rounded-full overflow-hidden bg-white">
                          <Avatar id={m.avatar} seed={m.name} size={24} />
                      </span>
                      <span>{m.name}</span>
                  </button>
              );
          })}
      </div>
  );

  // Helper to calculate rental extra expenses converted to rentalCurrency
  const calculateRentalExtrasSummary = (): {
    extraInRentalCurrency: number;
    extraRows: SummaryExtraRow[];
    missingCurrencies: string[];
  } => {
    let extraInRentalCurrency = 0;
    const extraRows: SummaryExtraRow[] = [];
    const missingSet = new Set<string>();
    const rentalRate = getExchangeRate(rentalCurrency, currencies);

    rentalExpenses.forEach((exp, idx) => {
      const parsedExpAmt = parseStrictNumber(exp.amount);
      const expAmount = parsedExpAmt.ok ? parsedExpAmt.value : 0;
      const parsedExpFee = parseStrictNumber(exp.serviceFeePercentage);
      const expFeePct = exp.hasServiceFee && parsedExpFee.ok ? parsedExpFee.value : 0;
      const expWithFee = expAmount + (exp.hasServiceFee ? (expAmount * expFeePct) / 100 : 0);
      if (expWithFee === 0) return;

      const expCurrency = exp.currency || rentalCurrency;
      const labelName = exp.name?.trim() || `額外支出 #${idx + 1}`;
      const feeNote = exp.hasServiceFee && expFeePct !== 0 ? `（含 ${formatFeePercentDisplay(expFeePct)}% 手續費）` : '';

      if (expCurrency === rentalCurrency) {
        extraInRentalCurrency += expWithFee;
        extraRows.push({
          id: exp.id || `extra-${idx}`,
          label: `＋ ${labelName}（每人${feeNote}）`,
          value: `${expCurrency} ${formatTicketAmount(expWithFee)}`,
          accent: true,
        });
        return;
      }

      const expRate = getExchangeRate(expCurrency, currencies);
      if (expRate === null) {
        missingSet.add(expCurrency);
        extraRows.push({
          id: exp.id || `extra-${idx}`,
          label: `＋ ${labelName}（每人${feeNote}）`,
          value: `${expCurrency} ${formatTicketAmount(expWithFee)}（缺匯率）`,
          accent: true,
        });
        return;
      }
      if (rentalRate === null) {
        missingSet.add(rentalCurrency);
        extraRows.push({
          id: exp.id || `extra-${idx}`,
          label: `＋ ${labelName}（每人${feeNote}）`,
          value: `${expCurrency} ${formatTicketAmount(expWithFee)}`,
          accent: true,
        });
        return;
      }
      const amountInTWD = expWithFee * expRate;
      extraInRentalCurrency += amountInTWD / rentalRate;
      extraRows.push({
        id: exp.id || `extra-${idx}`,
        label: `＋ ${labelName}（每人${feeNote} · 匯率 ${formatRateDisplay(expRate)}）`,
        value: `${expCurrency} ${formatTicketAmount(expWithFee)} (≈ NT$ ${Math.round(amountInTWD).toLocaleString('en-US')})`,
        accent: true,
      });
    });

    return {
      extraInRentalCurrency,
      extraRows,
      missingCurrencies: Array.from(missingSet),
    };
  };

  if (!isOpen) return null;

  return (
    <>
      <div 
        className="fixed inset-0 bg-[#FAF8F2] z-50 flex flex-col animate-fade-in" 
        onClick={onClose}
      >
        <div className="bg-[#FAF8F2] w-full h-full pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
          
          {step === 'category' ? (
            <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 flex flex-col h-full min-h-0 justify-between overflow-y-auto custom-scroll">
              <div className="flex justify-between items-center pb-3 border-b-2 border-beige-dark flex-shrink-0">
                <h3 className="text-xl font-black text-cocoa tracking-wider">選擇項目類型</h3>
                <button onClick={onClose} className="p-2 bg-white rounded-full text-gray-400 hover:text-red-400 border border-beige-dark shadow-sm transition-colors"><X size={18}/></button>
              </div>
              <div className="grid grid-cols-2 gap-4 py-6 my-auto">
                {[ { type: 'spot', label: '景點', icon: Camera, color: 'bg-green-100 text-green-600' }, { type: 'food', label: '美食', icon: Utensils, color: 'bg-orange-100 text-orange-500' }, { type: 'transport', label: '交通', icon: Train, color: 'bg-blue-100 text-blue-500' }, { type: 'stay', label: '住宿', icon: Bed, color: 'bg-purple-100 text-purple-500' }, { type: 'flight', label: '航班', icon: Plane, color: 'bg-cyan-100 text-cyan-600' } ].map((item, i) => (
                  <button key={i} onClick={() => { setSelectedType(item.type as ItemType); setStep('details'); }} className="flex flex-col items-center justify-center p-5 bg-white rounded-3xl shadow-sm hover:shadow-md active:translate-y-1 transition-all border-2 border-beige-dark hover:border-sage">
                    <div className={`w-14 h-14 rounded-2xl ${item.color} flex items-center justify-center mb-3 border-2 border-white shadow-sm`}><item.icon size={28} strokeWidth={2.5} /></div>
                    <span className="font-black text-cocoa text-lg">{item.label}</span>
                  </button>
                ))}
              </div>
              <div className="pt-3 pr-1.5 pb-1.5 border-t-2 border-beige-dark mt-auto flex-shrink-0">
                <button onClick={onClose} className="w-full py-3 rounded-2xl font-bold text-cocoa bg-white border-2 border-beige-dark hover:bg-gray-50 transition-colors">取消</button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col flex-1 min-h-0">
               <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 flex items-center justify-between pb-3 border-b-2 border-beige-dark flex-shrink-0 mb-3">
                  <button onClick={() => !initialData && setStep('category')} className={`text-gray-400 font-bold text-sm ${initialData ? 'opacity-0 pointer-events-none' : 'hover:text-sage'}`}>← 返回種類</button>
                  <h3 className="text-xl font-black text-cocoa tracking-wider">{initialData ? '編輯項目' : '輸入細節'}</h3>
                  <div className="flex items-center gap-1.5">
                    {initialData && onDelete && (
                      <button
                        type="button"
                        disabled={isReadOnly}
                        onClick={() => !isReadOnly && setIsDeleteScheduleConfirmOpen(true)}
                        className="p-2 bg-red-50 hover:bg-red-100 text-red-500 rounded-full border border-red-200 shadow-xs transition-colors flex-shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
                        title={isReadOnly ? TRIP_READONLY_NOTICE : '刪除此行程項目'}
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                    <button onClick={onClose} className="p-2 bg-white rounded-full text-gray-400 hover:text-red-400 border border-beige-dark shadow-sm transition-colors"><X size={18}/></button>
                  </div>
               </div>
               {isReadOnly && (
                 <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 mb-3">
                   <div className="px-3.5 py-2 rounded-xl bg-[#FBF2F2] border border-[#E5B8B8] text-xs font-black text-[#8A2A2A]">
                     {TRIP_READONLY_NOTICE}
                   </div>
                 </div>
               )}

               <div className="overflow-y-auto overflow-x-hidden custom-scroll flex-1 min-h-0">
               <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 space-y-4 pb-4">
               {/* Basic Info */}
             <div className="bg-white p-4 rounded-2xl border-2 border-beige-dark shadow-sm">
                <label htmlFor="schedule-title-input" className="text-xs font-bold text-gray-400 block mb-1">標題</label>
                <AutoWrapInput id="schedule-title-input" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} className="w-full py-1 text-lg font-bold text-cocoa outline-none placeholder:text-gray-300 bg-transparent" placeholder={selectedType === 'flight' ? "例如: 台北 -> 東京" : selectedType === 'food' ? "例如：一蘭拉麵..." : selectedType === 'stay' ? "例如：希爾頓酒店..." : selectedType === 'transport' ? "例如：自駕或搭車..." : "例如：清水寺..."} />
             </div>
             {/* Date & Time Picker */}
             {selectedType !== 'flight' && selectedType !== 'stay' && (selectedType !== 'transport' || transportMode === 'transit') && (
                <DateTimePickerField
                   label={selectedType === 'food' ? '用餐時間與日期' : selectedType === 'spot' ? '參訪時間與日期' : '行程時間與日期'}
                   value={itemDate && time ? `${itemDate}T${time}` : ''}
                   onChange={val => {
                      const [d, t] = val.split('T');
                      if (d) setItemDate(d);
                      if (t) {
                        setTime(t);
                        if (selectedType === 'transport' && transportMode === 'transit') {
                          setTransitLegs(prev => prev.map((leg, idx) => idx === 0 ? { ...leg, departureTime: t } : leg));
                        }
                      }
                   }}
                   themeColor={selectedType === 'spot' ? 'green' : selectedType === 'food' ? 'orange' : 'sage'}
                   icon={selectedType === 'food' ? Utensils : selectedType === 'spot' ? Camera : Clock}
                />
             )}
             <div className="bg-white p-4 rounded-2xl border-2 border-beige-dark shadow-sm">
                <label htmlFor="schedule-location-input" className="text-xs font-bold text-gray-400 block mb-1">地點 / 地址</label>
                <div className="flex gap-2 items-center"><AutoWrapInput id="schedule-location-input" value={location} onChange={(e) => setLocation(e.target.value)} className="flex-1 py-1 text-lg font-bold text-cocoa outline-none placeholder:text-gray-300 bg-transparent" placeholder="輸入地址..." />{location && <button type="button" onClick={() => openExternalMap(location)} className="min-w-[44px] min-h-[44px] flex items-center justify-center text-gray-400 hover:text-blue-500 flex-shrink-0"><Navigation size={20} /></button>}</div>
             </div>
             {(selectedType === 'stay' || selectedType === 'spot' || selectedType === 'food' || selectedType === 'transport' || selectedType === 'flight') && (() => {
                 const gpsCheck = gpsInput.trim() ? parseGpsInput(gpsInput) : null;
                 const shortUrl = gpsCheck && !gpsCheck.ok ? extractShortMapsUrl(gpsInput) : null;
                 return (
                   <div className="bg-white p-3 rounded-2xl border-2 border-beige-dark shadow-sm">
                     <label htmlFor="schedule-gps-input" className="text-[10px] font-bold text-gray-400 block mb-1">GPS 座標或 Google Maps 網址／分享內容 (Lat, Lng)</label>
                     <div className="flex gap-2 items-center">
                       <AutoWrapInput id="schedule-gps-input" value={gpsInput} onChange={(e) => setGpsInput(e.target.value)} className="flex-1 py-1 text-sm font-bold text-cocoa outline-none placeholder:text-gray-300 bg-transparent" placeholder="例如: 35.689, 139.691 或貼上 Google Maps 網址／分享內容" />
                       {gpsInput && (
                         <button type="button" onClick={() => openExternalMap(gpsInput)} className="min-w-[44px] min-h-[44px] flex items-center justify-center text-gray-400 hover:text-blue-500 flex-shrink-0" aria-label="在 Google Maps 開啟此座標">
                           <ExternalLink size={20} />
                         </button>
                       )}
                     </div>
                     {gpsCheck && !gpsCheck.ok && (
                       <div className="mt-1.5 flex items-center justify-between gap-2 flex-wrap text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-2.5 py-1.5">
                         <span className="min-w-0 flex-1 leading-relaxed">{gpsCheck.reason}</span>
                         {shortUrl && (
                           <a
                             href={shortUrl}
                             target="_blank"
                             rel="noopener noreferrer"
                             className="px-2 py-1 rounded-lg bg-[#47634F] text-white text-[10px] font-black inline-flex items-center gap-1 whitespace-nowrap shrink-0 hover:bg-[#3A5241]"
                           >
                             <ExternalLink size={11} strokeWidth={2.5} />
                             <span>開啟連結</span>
                           </a>
                         )}
                         {gpsCheck.swappedSuggestion && (
                           <button
                             type="button"
                             onClick={() => setGpsInput(`${gpsCheck.swappedSuggestion!.lat}, ${gpsCheck.swappedSuggestion!.lng}`)}
                             className="px-2 py-1 rounded-lg bg-amber-600 text-white text-[10px] font-black whitespace-nowrap shrink-0 cursor-pointer hover:bg-amber-700"
                           >
                             對調座標
                           </button>
                         )}
                       </div>
                     )}
                   </div>
                 );
             })()}

             {/* === FLIGHT SECTION === */}
              {selectedType === 'flight' && (
                  <div className="space-y-4 pt-2 border-t-2 border-dashed border-beige-dark animate-scale-in">
                      <div className="bg-cyan-50/50 p-3 rounded-2xl border-2 border-cyan-100 space-y-3">
                          {/* ... flight inputs ... */}
                          <div className="grid grid-cols-2 gap-2">
                              <div className="bg-white p-3 rounded-2xl border border-beige-dark shadow-sm"><label className="text-[10px] font-bold text-gray-400 block mb-1">航空公司</label><AutoWrapInput autoComplete="off" value={flightAirline} onChange={e => setFlightAirline(e.target.value)} className="w-full text-sm font-bold text-cocoa outline-none bg-transparent" placeholder="Ex: 阿聯酋航空"/></div>
                              <div className="bg-white p-3 rounded-2xl border border-beige-dark shadow-sm"><label className="text-[10px] font-bold text-gray-400 block mb-1">航班代碼</label><AutoWrapInput autoComplete="off" value={flightCode} onChange={e => setFlightCode(e.target.value.toUpperCase())} className="w-full text-sm font-bold text-cocoa outline-none bg-transparent" placeholder="Ex: EK367"/></div>
                          </div>
                          {/* Route/Times */}
                          <div className="space-y-3">
                              <DateTimePickerField
                                  label="去程出發 (Departure)"
                                  value={flightDepDate && flightDepTime ? `${flightDepDate}T${flightDepTime}` : ''}
                                  onChange={val => {
                                      const [d, t] = val.split('T');
                                      if (d) {
                                          setFlightDepDate(d);
                                          setItemDate(d);
                                      }
                                      if (t) {
                                          setFlightDepTime(t);
                                          setTime(t);
                                      }
                                  }}
                                  themeColor="cyan"
                                  icon={Plane}
                              />
                              <DateTimePickerField
                                  label="去程抵達 (Arrival)"
                                  value={flightArrDate && flightArrTime ? `${flightArrDate}T${flightArrTime}` : flightArrDate ? `${flightArrDate}T12:00` : ''}
                                  onChange={val => {
                                      const [d, t] = val.split('T');
                                      if (d) setFlightArrDate(d);
                                      if (t) setFlightArrTime(t);
                                  }}
                                  themeColor="cyan"
                                  icon={Clock}
                              />
                          </div>
                          <div className="bg-white p-3 rounded-2xl border border-beige-dark shadow-sm space-y-2">
                              <div className="flex items-center gap-2">
                                  <Plane size={14} className="text-sage rotate-45"/> <span className="text-xs font-bold text-gray-400">航線資訊</span>
                              </div>
                              <div className="grid grid-cols-12 gap-2">
                                  <div className="col-span-3">
                                      <label className="text-[9px] font-bold text-gray-400 ml-1 block truncate">代碼 (TPE)</label>
                                      <AutoWrapInput autoComplete="off" value={flightDepCode} onChange={e => setFlightDepCode(e.target.value.toUpperCase())} className="w-full bg-beige/50 p-2 rounded-lg border border-beige-dark font-black text-cocoa uppercase text-center text-sm" placeholder="TPE"/>
                                  </div>
                                  <div className="col-span-6">
                                      <label className="text-[9px] font-bold text-gray-400 ml-1 block truncate">起飛機場名稱</label>
                                      <AutoWrapInput autoComplete="off" value={flightDepAirport} onChange={e => setFlightDepAirport(e.target.value)} className="w-full bg-white p-2 rounded-lg border border-beige-dark font-bold text-cocoa outline-none text-sm" placeholder="例如：桃園國際機場"/>
                                  </div>
                                  <div className="col-span-3">
                                      <label className="text-[9px] font-bold text-gray-400 ml-1 block truncate">航廈 (可選)</label>
                                      <AutoWrapInput autoComplete="off" value={flightDepTerminal} onChange={e => setFlightDepTerminal(e.target.value.toUpperCase())} className="w-full bg-white p-2 rounded-lg border border-beige-dark font-bold text-cocoa outline-none text-center text-sm uppercase" placeholder="T2"/>
                                  </div>
                              </div>
                              <div className="text-center text-gray-300 font-bold text-xs">⬇</div>
                              <div className="grid grid-cols-12 gap-2">
                                  <div className="col-span-3">
                                      <label className="text-[9px] font-bold text-gray-400 ml-1 block truncate">代碼 (KIX)</label>
                                      <AutoWrapInput autoComplete="off" value={flightArrCode} onChange={e => setFlightArrCode(e.target.value.toUpperCase())} className="w-full bg-beige/50 p-2 rounded-lg border border-beige-dark font-black text-cocoa uppercase text-center text-sm" placeholder="KIX"/>
                                  </div>
                                  <div className="col-span-6">
                                      <label className="text-[9px] font-bold text-gray-400 ml-1 block truncate">抵達機場名稱</label>
                                      <AutoWrapInput autoComplete="off" value={flightArrAirport} onChange={e => setFlightArrAirport(e.target.value)} className="w-full bg-white p-2 rounded-lg border border-beige-dark font-bold text-cocoa outline-none text-sm" placeholder="例如：關西國際機場"/>
                                  </div>
                                  <div className="col-span-3">
                                      <label className="text-[9px] font-bold text-gray-400 ml-1 block truncate">航廈 (可選)</label>
                                      <AutoWrapInput autoComplete="off" value={flightArrTerminal} onChange={e => setFlightArrTerminal(e.target.value.toUpperCase())} className="w-full bg-white p-2 rounded-lg border border-beige-dark font-bold text-cocoa outline-none text-center text-sm uppercase" placeholder="T1"/>
                                  </div>
                              </div>
                          </div>

                          {/* 轉機資訊 (Transit / Layover) */}
                          <div className="bg-amber-50/70 p-3 rounded-2xl border border-amber-200/80 space-y-2">
                              <div className="flex items-center justify-between">
                                  <div className="flex items-center gap-2">
                                      <div className="w-5 h-5 rounded-full bg-amber-200 text-amber-800 flex items-center justify-center text-xs font-black">轉</div>
                                      <span className="text-xs font-black text-amber-900">轉機資訊 (可選)</span>
                                  </div>
                                  <ToggleSwitch 
                                      checked={flightHasTransit || !!flightTransitAirport || !!flightTransitCity} 
                                      onChange={(checked) => {
                                          setFlightHasTransit(checked);
                                          if (!checked) {
                                              setFlightTransitAirport('');
                                              setFlightTransitCity('');
                                              setFlightTransitTerminal('');
                                              setFlightTransitArrivalTime('');
                                              setFlightTransitDepartureTime('');
                                              setFlightTransitDuration('');
                                              setFlightTransitFlightCode('');
                                              setFlightFirstLegDuration('');
                                              setFlightSecondLegDuration('');
                                          }
                                      }} 
                                      label={flightHasTransit || !!flightTransitAirport ? "有轉機" : "直飛 / 無轉機"} 
                                      colorClass="bg-amber-400" 
                                  />
                              </div>

                              {(flightHasTransit || !!flightTransitAirport || !!flightTransitCity) && (
                                  <div className="space-y-2 pt-2 border-t border-amber-200/60">
                                      <div className="grid grid-cols-12 gap-2">
                                          <div className="col-span-3 bg-white p-2 rounded-xl border border-amber-200 shadow-xs">
                                              <label className="text-[9px] font-bold text-amber-800 block mb-0.5 truncate">代碼 (DXB)</label>
                                              <AutoWrapInput autoComplete="off" value={flightTransitAirport} onChange={e => setFlightTransitAirport(e.target.value.toUpperCase())} className="w-full font-sans tabular-nums text-sm font-black text-cocoa text-center outline-none bg-transparent" placeholder="DXB"/>
                                          </div>
                                          <div className="col-span-6 bg-white p-2 rounded-xl border border-amber-200 shadow-xs">
                                              <label className="text-[9px] font-bold text-amber-800 block mb-0.5 truncate">轉機機場名稱</label>
                                              <AutoWrapInput autoComplete="off" value={flightTransitCity} onChange={e => setFlightTransitCity(e.target.value)} className="w-full text-sm font-bold text-cocoa outline-none bg-transparent" placeholder="例如：杜拜國際機場"/>
                                          </div>
                                          <div className="col-span-3 bg-white p-2 rounded-xl border border-amber-200 shadow-xs">
                                              <label className="text-[9px] font-bold text-amber-800 block mb-0.5 truncate">航廈 (可選)</label>
                                              <AutoWrapInput autoComplete="off" value={flightTransitTerminal} onChange={e => setFlightTransitTerminal(e.target.value.toUpperCase())} className="w-full text-sm font-bold text-cocoa text-center uppercase outline-none bg-transparent" placeholder="T3"/>
                                          </div>
                                      </div>
                                      <div className="grid grid-cols-2 gap-2">
                                          <TimePickerField
                                              label="轉機抵達時間"
                                              value={flightTransitArrivalTime}
                                              onChange={setFlightTransitArrivalTime}
                                              className="!border !border-amber-200 !p-2.5 !rounded-xl !shadow-xs"
                                          />
                                          <TimePickerField
                                              label="轉機起飛時間"
                                              value={flightTransitDepartureTime}
                                              onChange={setFlightTransitDepartureTime}
                                              className="!border !border-amber-200 !p-2.5 !rounded-xl !shadow-xs"
                                          />
                                      </div>
                                      <div className="grid grid-cols-2 gap-2">
                                          <div className="bg-white p-2.5 rounded-xl border border-amber-200 shadow-xs">
                                              <label className="text-[9px] font-bold text-amber-800 block mb-0.5">轉機時間 / 停留時長</label>
                                              <AutoWrapInput autoComplete="off" value={flightTransitDuration} onChange={e => setFlightTransitDuration(e.target.value)} className="w-full text-sm font-bold text-cocoa outline-none bg-transparent" placeholder="如：3h 25m"/>
                                          </div>
                                          <div className="bg-white p-2.5 rounded-xl border border-amber-200 shadow-xs">
                                              <label className="text-[9px] font-bold text-amber-800 block mb-0.5">銜接航班號 (可選)</label>
                                              <AutoWrapInput autoComplete="off" value={flightTransitFlightCode} onChange={e => setFlightTransitFlightCode(e.target.value.toUpperCase())} className="w-full font-sans tabular-nums text-sm font-black text-cocoa outline-none bg-transparent" placeholder="EK087"/>
                                          </div>
                                      </div>
                                      <div className="grid grid-cols-2 gap-2">
                                          <div className="bg-white p-2.5 rounded-xl border border-amber-200 shadow-xs">
                                              <label className="text-[9px] font-bold text-amber-800 block mb-0.5">第 1 段飛行時間 (可選)</label>
                                              <AutoWrapInput autoComplete="off" value={flightFirstLegDuration} onChange={e => setFlightFirstLegDuration(e.target.value)} className="w-full text-sm font-bold text-cocoa outline-none bg-transparent" placeholder="如：9h 30m"/>
                                          </div>
                                          <div className="bg-white p-2.5 rounded-xl border border-amber-200 shadow-xs">
                                              <label className="text-[9px] font-bold text-amber-800 block mb-0.5">第 2 段飛行時間 (可選)</label>
                                              <AutoWrapInput autoComplete="off" value={flightSecondLegDuration} onChange={e => setFlightSecondLegDuration(e.target.value)} className="w-full text-sm font-bold text-cocoa outline-none bg-transparent" placeholder="如：6h 45m"/>
                                          </div>
                                      </div>
                                  </div>
                              )}
                          </div>

                          {/* 總飛行/航程時間 */}
                          <div className="bg-white p-3 rounded-2xl border border-beige-dark shadow-sm">
                              <label className="text-[10px] font-bold text-gray-400 block mb-1">飛行時間 / 總航程時長 (可選)</label>
                              <div className="flex items-center gap-2">
                                  <Clock size={15} className="text-cyan-600 flex-shrink-0"/>
                                  <AutoWrapInput value={flightDuration} onChange={e => setFlightDuration(e.target.value)} className="w-full text-sm font-bold text-cocoa outline-none bg-transparent" placeholder="例如：16h 40m 或 4小時30分"/>
                              </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                              <div className="bg-white p-3 rounded-2xl border border-beige-dark shadow-sm"><label className="text-[10px] font-bold text-gray-400 block mb-1">託運行李</label><AutoWrapInput value={flightCheckedBag} onChange={e => setFlightCheckedBag(e.target.value)} className="w-full text-sm font-bold text-cocoa outline-none bg-transparent" placeholder="23kg"/></div>
                              <div className="bg-white p-3 rounded-2xl border border-beige-dark shadow-sm"><label className="text-[10px] font-bold text-gray-400 block mb-1">手提行李</label><AutoWrapInput value={flightCarryOnBag} onChange={e => setFlightCarryOnBag(e.target.value)} className="w-full text-sm font-bold text-cocoa outline-none bg-transparent" placeholder="7kg"/></div>
                          </div>
                          {/* Cost (Aligned with Stay Money Editor) */}
                          <div className="pt-3 border-t border-dashed border-cyan-200 mt-2 space-y-3">
                             <div>
                                <label htmlFor="flight-cost-amount" className="text-xs font-black text-cyan-700 mb-2 flex items-center gap-1">
                                    <DollarSign size={13}/> 每人機票金額（單人票價）
                                </label>
                                <div className="flex gap-2 items-stretch">
                                    <div className="bg-white px-3 py-1 rounded-xl border-2 border-beige-dark shadow-sm flex-[2] flex items-center min-h-[44px] focus-within:border-cyan-400">
                                        <input
                                            id="flight-cost-amount"
                                            type="number"
                                            step="any"
                                            inputMode="decimal"
                                            value={flightCost}
                                            onChange={(e) => {
                                                setFlightCost(e.target.value);
                                                if (saveError) setSaveError(null);
                                            }}
                                            className="w-full min-h-[36px] text-sm font-black text-cocoa outline-none bg-transparent font-sans tabular-nums"
                                            placeholder="請輸入每人票價"
                                        />
                                    </div>
                                    <div className="w-24 flex-shrink-0">
                                        <CurrencySelect value={flightCurrency} onChange={setFlightCurrency} className="w-full h-full rounded-xl border-2" />
                                    </div>
                                </div>
                                <p className="text-[11px] font-bold text-gray-500 mt-1.5">直接填單人票價，系統會自動依分攤人數計算合計與外幣匯率試算</p>
                             </div>

                             <div className="pt-1">
                                <SplitParticipantsHeader count={flightParticipants.length} />
                                <ParticipantsSelector selected={flightParticipants} toggle={(id) => toggleParticipant(id, setFlightParticipants)} />
                             </div>

                             <ServiceFeeField
                                checked={flightHasServiceFee}
                                onToggle={setFlightHasServiceFee}
                                percentage={flightServiceFeePercentage}
                                onPercentageChange={(val) => {
                                    setFlightServiceFeePercentage(val);
                                    if (saveError) setSaveError(null);
                                }}
                                toggleColorClass="bg-cyan-500"
                                helperText="預設費率 1.5%（可自訂），算在票價上"
                                inputAriaLabel="機票手續費百分比"
                             />

                             <PerPersonMoneySummaryCard
                                baseLabel="每人機票"
                                rawAmount={flightCost}
                                currency={flightCurrency}
                                currencies={currencies}
                                hasServiceFee={flightHasServiceFee}
                                rawFeePercentage={flightServiceFeePercentage}
                                peopleCount={flightParticipants.length}
                             />

                             <IncludeInBudgetField
                                includeInBudget={!isFlightPotential}
                                onChange={(include) => setIsFlightPotential(!include)}
                             />
                          </div>
                      </div>
                  </div>
              )}

              {/* === STAY SECTION === */}
             {selectedType === 'stay' && (
               <div className="space-y-4 pt-2 border-t-2 border-dashed border-beige-dark animate-scale-in">
                 <div className="space-y-3 bg-purple-50/50 p-3 rounded-2xl border-2 border-purple-100 mt-2">
                      {/* Stay Check-in / Check-out */}
                      <div className="space-y-3">
                          <DateTimePickerField
                              label="入住時間 (Check-in)"
                              value={checkInDate && checkInTime ? `${checkInDate}T${checkInTime}` : checkInDate ? `${checkInDate}T15:00` : ''}
                              onChange={val => {
                                  const [d, t] = val.split('T');
                                  if (d) {
                                      setCheckInDate(d);
                                      setItemDate(d);
                                  }
                                  if (t) {
                                      setCheckInTime(t);
                                      setCheckIn(t);
                                      setTime(t);
                                  }
                              }}
                              themeColor="purple"
                              icon={Bed}
                          />
                          <DateTimePickerField
                              label="退房時間 (Check-out)"
                              value={checkOutDate && checkOutTime ? `${checkOutDate}T${checkOutTime}` : checkOutDate ? `${checkOutDate}T11:00` : ''}
                              onChange={val => {
                                  const [d, t] = val.split('T');
                                  if (d) setCheckOutDate(d);
                                  if (t) {
                                      setCheckOutTime(t);
                                      setCheckOut(t);
                                  }
                              }}
                              themeColor="purple"
                              icon={Clock}
                          />
                          {/* 自動計算晚數（日期相減） */}
                          {(() => {
                              const stayNights = calculateNights(checkInDate, checkOutDate);
                              const isInvalidOrder = Boolean(checkInDate && checkOutDate && checkOutDate < checkInDate);
                              return (
                                  <div className={`px-3.5 py-2.5 rounded-xl border flex items-center justify-between text-xs font-black ${isInvalidOrder ? 'bg-red-50 border-red-200 text-red-600' : 'bg-white/90 border-purple-200 text-purple-700'}`}>
                                      <span>住宿晚數</span>
                                      <span className="font-sans tabular-nums tracking-tight">
                                          {isInvalidOrder ? '退房日期早於入住日期（共 0 晚）' : `共 ${stayNights} 晚`}
                                      </span>
                                  </div>
                              );
                          })()}
                      </div>
                      <div className="flex gap-2 px-1">
                          <CuteButton checked={hasBreakfast} onChange={setHasBreakfast} icon={Coffee} label="供應早餐" activeColor="bg-purple-100 text-purple-600 border-purple-200" />
                          <CuteButton checked={hasDinner} onChange={setHasDinner} icon={Utensils} label="供應晚餐" activeColor="bg-purple-100 text-purple-600 border-purple-200" />
                      </div>
                      {(() => {
                          const stayNights = calculateNights(checkInDate, checkOutDate);
                          const trimmedTotal = stayTotalAmount.trim();
                          const hasTotalInput = trimmedTotal !== '' && !Number.isNaN(Number(trimmedTotal));
                          const totalNumber = hasTotalInput ? Number(trimmedTotal) : 0;
                          const parsedStayFee = parseStrictNumber(stayFeePercentage);
                          const stayFeePctNum = stayHasServiceFee && parsedStayFee.ok ? parsedStayFee.value : 0;
                          const split = splitCost({
                              total: totalNumber,
                              feeEnabled: stayHasServiceFee,
                              feeRate: stayFeePctNum / 100,
                              people: stayParticipants.length,
                              nights: stayNights,
                          });
                          const isLegacyActive = Boolean(legacyStayDetails && !hasTotalInput);
                          const isStayTwd = isTwdCurrency(stayCurrency);
                          const stayRate = getExchangeRate(stayCurrency, currencies);
                          const staySumTWD = !isStayTwd && stayRate !== null ? Math.round(split.sum * stayRate) : null;
                          const stayPerPersonTWD = !isStayTwd && stayRate !== null && split.perPerson !== null ? Math.round(split.perPerson * stayRate) : null;
                          const stayPerPersonPerNightTWD = !isStayTwd && stayRate !== null && split.perPersonPerNight !== null ? Math.round(split.perPersonPerNight * stayRate) : null;

                          return (
                              <div className="pt-3 border-t border-dashed border-purple-200 mt-2 space-y-3">
                                  {isLegacyActive && legacyStayDetails && (
                                      <div className="bg-amber-50 border-2 border-amber-200 rounded-2xl p-3 text-xs text-amber-800 space-y-1">
                                          <div className="font-black flex items-center gap-1.5">
                                              <AlertCircle size={14} className="text-amber-600 flex-shrink-0" />
                                              <span>這筆是舊格式，重新填寫總價可啟用自動計算</span>
                                          </div>
                                          <div className="text-[11px] font-bold text-amber-700 font-sans tabular-nums">
                                              目前沿用舊紀錄每人金額：{legacyStayDetails.currency || stayCurrency} {Number(legacyStayDetails.cost || 0).toLocaleString()}
                                          </div>
                                      </div>
                                  )}

                                  {/* 住宿總價（整筆訂單） */}
                                  <div>
                                      <label htmlFor="stay-total-amount" className="text-xs font-black text-purple-700 mb-2 flex items-center gap-1">
                                          <DollarSign size={13}/> 住宿總價（整筆訂單）
                                      </label>
                                      <div className="flex gap-2 items-stretch">
                                          <div className="bg-white px-3 py-1 rounded-xl border-2 border-beige-dark shadow-sm flex-[2] flex items-center min-h-[44px] focus-within:border-purple-400">
                                              <input
                                                  id="stay-total-amount"
                                                  type="text"
                                                  inputMode="decimal"
                                                  value={stayTotalAmount}
                                                  onChange={(e) => {
                                                      const raw = e.target.value;
                                                      if (raw === '' || /^\d*\.?\d*$/.test(raw)) {
                                                          setStayTotalAmount(raw);
                                                          if (saveError) setSaveError(null);
                                                      }
                                                  }}
                                                  className="w-full min-h-[36px] text-sm font-black text-cocoa outline-none bg-transparent font-sans tabular-nums"
                                                  placeholder="請輸入整筆訂單總價"
                                              />
                                          </div>
                                          <div className="w-24 flex-shrink-0">
                                              <label htmlFor="stay-currency" className="sr-only">幣別</label>
                                              <CurrencySelect id="stay-currency" value={stayCurrency} onChange={setStayCurrency} className="w-full h-full rounded-xl border-2" />
                                          </div>
                                      </div>
                                      <p className="text-[11px] font-bold text-gray-500 mt-1.5">直接填訂房單上的總金額，不用先除以人數</p>
                                  </div>

                                  {/* 誰要分攤 */}
                                  <div className="pt-1">
                                      <SplitParticipantsHeader count={stayParticipants.length} />
                                      <ParticipantsSelector selected={stayParticipants} toggle={(id) => toggleParticipant(id, setStayParticipants)}/>
                                  </div>

                                  {/* 加計刷卡手續費（可自訂 %） */}
                                  <ServiceFeeField
                                      checked={stayHasServiceFee}
                                      onToggle={setStayHasServiceFee}
                                      percentage={stayFeePercentage}
                                      onPercentageChange={(val) => {
                                          setStayFeePercentage(val);
                                          if (saveError) setSaveError(null);
                                      }}
                                      toggleColorClass="bg-purple-500"
                                      helperText="預設費率 1.5%（可自訂），算在總價上"
                                      inputAriaLabel="住宿手續費百分比"
                                  />

                                  {/* 自動計算區塊（唯讀，深綠底卡片） */}
                                  <div
                                      aria-live="polite"
                                      className="bg-[#2D5037] text-white p-4 rounded-2xl shadow-sm space-y-2 border border-[#23402B]"
                                  >
                                      <div className="flex justify-between items-center text-xs font-bold text-white/85">
                                          <span>住宿總價</span>
                                          <span className="font-sans tabular-nums font-black text-white">
                                              {hasTotalInput ? `${stayCurrency} ${totalNumber.toLocaleString('en-US', { maximumFractionDigits: 6 })}` : '—'}
                                          </span>
                                      </div>

                                      {stayHasServiceFee && (
                                          <div className="flex justify-between items-center text-xs font-bold text-white/85">
                                              <span>
                                                  {stayFeePctNum >= 0
                                                      ? `＋ 手續費 ${formatFeePercentDisplay(stayFeePctNum)}%`
                                                      : `折扣／手續費 ${formatFeePercentDisplay(stayFeePctNum)}%`}
                                              </span>
                                              <span className="font-sans tabular-nums font-black text-white">
                                                  {hasTotalInput
                                                      ? `${stayCurrency} ${split.fee.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                                                      : '—'}
                                              </span>
                                          </div>
                                      )}

                                      <div className="flex justify-between items-center text-xs font-bold text-white/85">
                                          <span>合計</span>
                                          <span className="font-sans tabular-nums font-black text-white text-right">
                                              {hasTotalInput ? (
                                                  <>
                                                      {stayCurrency} {split.sum.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                                                      {!isStayTwd && staySumTWD !== null && (
                                                          <span className="text-emerald-100/85 font-bold ml-1.5">
                                                              (≈ NT$ {staySumTWD.toLocaleString('en-US')})
                                                          </span>
                                                      )}
                                                  </>
                                              ) : '—'}
                                          </span>
                                      </div>

                                      {!isStayTwd && stayRate !== null && (
                                          <div className="flex justify-between items-center text-xs font-bold text-emerald-100/95">
                                              <span>設定匯率</span>
                                              <span className="font-sans tabular-nums font-black text-white">
                                                  1 {stayCurrency} = NT$ {formatRateDisplay(stayRate)}
                                              </span>
                                          </div>
                                      )}

                                      <div className="flex justify-between items-center text-xs font-bold text-white/85">
                                          <span>÷ 人數</span>
                                          <span className="font-sans tabular-nums font-black text-white">
                                              {stayParticipants.length} 人
                                          </span>
                                      </div>

                                      {hasTotalInput && !isStayTwd && stayRate === null && (
                                          <div className="text-[11px] font-bold text-amber-200 bg-amber-900/40 border border-amber-400/40 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
                                              <AlertCircle size={13} className="flex-shrink-0" />
                                              <span>{formatMissingRateWarning(stayCurrency)}</span>
                                          </div>
                                      )}

                                      <div className="pt-2.5 mt-1 border-t border-white/20">
                                          <div className="flex justify-between items-baseline gap-2">
                                              <span className="text-sm font-black text-white">每人應付</span>
                                              <span className="text-2xl font-black text-white font-sans tabular-nums tracking-tight">
                                                  {hasTotalInput && split.perPerson !== null
                                                      ? `${stayCurrency} ${split.perPerson.toLocaleString('en-US')}`
                                                      : '—'}
                                              </span>
                                          </div>
                                          <p className="text-[11px] font-bold text-emerald-100/90 mt-1 text-right font-sans tabular-nums">
                                              {hasTotalInput && split.perPerson !== null
                                                  ? [
                                                      !isStayTwd && stayPerPersonTWD !== null && stayRate !== null
                                                          ? `每人約 NT$ ${stayPerPersonTWD.toLocaleString('en-US')}（匯率 ${formatRateDisplay(stayRate)}）`
                                                          : null,
                                                      split.perPersonPerNight !== null
                                                          ? `已無條件進位 · 每人每晚約 ${stayCurrency} ${split.perPersonPerNight.toLocaleString('en-US')}${stayPerPersonPerNightTWD !== null ? `（≈ NT$ ${stayPerPersonPerNightTWD.toLocaleString('en-US')}）` : ''}`
                                                          : '已無條件進位 · 每人每晚約 —',
                                                    ]
                                                      .filter(Boolean)
                                                      .join(' · ')
                                                  : stayParticipants.length === 0 && hasTotalInput
                                                  ? '請至少選一位分攤的人'
                                                  : '已無條件進位 · 每人每晚約 —'}
                                          </p>
                                      </div>
                                  </div>

                                  {/* 列入預算 */}
                                  <IncludeInBudgetField
                                      includeInBudget={stayIncludeInBudget}
                                      onChange={setStayIncludeInBudget}
                                  />
                              </div>
                          );
                      })()}
                 </div>
               </div>
             )}

             {/* === TRANSPORT SECTION === */}
             {selectedType === 'transport' && (
                 <div className="border-t-2 border-dashed border-beige-dark pt-4 space-y-4">
                     {/* Mode Selector Tabs */}
                     <div className="flex bg-beige/60 p-1.5 rounded-2xl border-2 border-beige-dark gap-2 shadow-inner">
                         <button
                           type="button"
                           onClick={() => setTransportMode('transit')}
                           className={`flex-1 py-2.5 px-3 rounded-xl font-black text-xs flex items-center justify-center gap-1.5 transition-all ${
                             transportMode === 'transit'
                               ? 'bg-blue-500 text-white shadow-md'
                               : 'bg-transparent text-gray-500 hover:text-cocoa'
                           }`}
                         >
                           <Train size={16} strokeWidth={2.5} />
                           <span>大眾運輸 / 鐵道轉乘</span>
                         </button>
                         <button
                           type="button"
                           onClick={() => {
                             setTransportMode('rental');
                             setHasRental(true);
                           }}
                           className={`flex-1 py-2.5 px-3 rounded-xl font-black text-xs flex items-center justify-center gap-1.5 transition-all ${
                             transportMode === 'rental'
                               ? 'bg-blue-500 text-white shadow-md'
                               : 'bg-transparent text-gray-500 hover:text-cocoa'
                           }`}
                         >
                           <Car size={16} strokeWidth={2.5} />
                           <span>自駕租車</span>
                         </button>
                     </div>

                     {/* Transit Mode Form */}
                     {transportMode === 'transit' && (
                         <div className="space-y-4 animate-scale-in">
                             <TransitLegEditor
                               legs={transitLegs}
                               setLegs={handleSetTransitLegs}
                               fare={transitFare}
                               setFare={(nextFare) => {
                                 setTransitFare(nextFare);
                                 if (saveError) setSaveError(null);
                               }}
                               currencies={currencies}
                               participants={transitParticipants}
                               onToggleParticipant={(id) => {
                                 toggleParticipant(id, setTransitParticipants);
                                 if (saveError) setSaveError(null);
                               }}
                               members={members}
                               includeInBudget={!isTransitPotential}
                               onChangeIncludeInBudget={(val) => setIsTransitPotential(!val)}
                             />
                         </div>
                     )}

                     {/* Car Rental Mode Form */}
                     {transportMode === 'rental' && (
                         <div className="space-y-3 bg-blue-50/50 p-3 rounded-2xl border-2 border-blue-100 animate-scale-in">
                             <div className="grid grid-cols-2 gap-2">
                                 <div className="bg-white p-3 rounded-2xl border border-beige-dark shadow-sm min-w-0"><label className="text-[10px] font-bold text-gray-400 block mb-1">租車公司</label><AutoWrapInput value={rentalCompany} onChange={e => setRentalCompany(e.target.value)} className="w-full text-sm font-bold text-cocoa outline-none bg-transparent" placeholder="Ex: Toyota"/></div>
                                 <div className="bg-white p-3 rounded-2xl border border-beige-dark shadow-sm min-w-0"><label className="text-[10px] font-bold text-gray-400 block mb-1">車型</label><AutoWrapInput value={carModel} onChange={e => setCarModel(e.target.value)} className="w-full text-sm font-bold text-cocoa outline-none bg-transparent" placeholder="Ex: Yaris"/></div>
                             </div>
                             <div className="space-y-3">
                                 <DateTimePickerField
                                     label="取車時間 (Pickup)"
                                     value={pickupDate && pickupTime ? `${pickupDate}T${pickupTime}` : ''}
                                     onChange={val => {
                                         const [d, t] = val.split('T');
                                         if (d) {
                                             setPickupDate(d);
                                             setItemDate(d);
                                         }
                                         if (t) {
                                             setPickupTime(t);
                                             setTime(t);
                                         }
                                     }}
                                     themeColor="blue"
                                     icon={Car}
                                 />
                                 <DateTimePickerField
                                     label="還車時間 (Return)"
                                     value={returnDate && returnTime ? `${returnDate}T${returnTime}` : returnDate ? `${returnDate}T18:00` : ''}
                                     onChange={val => {
                                         const [d, t] = val.split('T');
                                         if (d) setReturnDate(d);
                                         if (t) setReturnTime(t);
                                     }}
                                     themeColor="blue"
                                     icon={Clock}
                                 />
                             </div>
                             
                             {/* Rental Cost, Extras, Fuel & Unified Money Summary */}
                             <div className="pt-3 border-t border-dashed border-blue-200 mt-2 space-y-3">
                                <div>
                                    <label htmlFor="rental-cost-amount" className="text-xs font-black text-blue-700 mb-2 flex items-center gap-1">
                                        <DollarSign size={13}/> 每人租車金額（單人基本租金）
                                    </label>
                                    <div className="flex gap-2 items-stretch">
                                        <div className="bg-white px-3 py-1 rounded-xl border-2 border-beige-dark shadow-sm flex-[2] flex items-center min-h-[44px] focus-within:border-blue-400">
                                            <input
                                                id="rental-cost-amount"
                                                type="number"
                                                step="any"
                                                inputMode="decimal"
                                                value={rentalCost}
                                                onChange={(e) => {
                                                    setRentalCost(e.target.value);
                                                    if (saveError) setSaveError(null);
                                                }}
                                                className="w-full min-h-[36px] text-sm font-black text-cocoa outline-none bg-transparent font-sans tabular-nums"
                                                placeholder="請輸入每人租金"
                                            />
                                        </div>
                                        <div className="w-24 flex-shrink-0">
                                            <CurrencySelect value={rentalCurrency} onChange={setRentalCurrency} className="w-full h-full rounded-xl border-2" />
                                        </div>
                                    </div>
                                    <p className="text-[11px] font-bold text-gray-500 mt-1.5">填寫每人基本租金，系統會加上額外支出與手續費並換算匯率</p>
                                </div>

                                <ServiceFeeField
                                    checked={rentalHasServiceFee}
                                    onToggle={setRentalHasServiceFee}
                                    percentage={rentalServiceFeePercentage}
                                    onPercentageChange={(val) => {
                                        setRentalServiceFeePercentage(val);
                                        if (saveError) setSaveError(null);
                                    }}
                                    toggleColorClass="bg-blue-500"
                                    helperText="預設費率 1.5%（可自訂），算在基本租金上"
                                    inputAriaLabel="租車手續費百分比"
                                />

                                {/* Fuel Cost */}
                                <div className="pt-2 border-t border-dashed border-blue-200 mt-1">
                                    <div className="text-xs font-bold text-gray-500 mb-2 flex items-center gap-1"><Fuel size={12}/> 每人預估油資（參考用）</div>
                                    <div className="flex gap-2 items-stretch">
                                        <div className="bg-white px-3 py-1 rounded-xl border-2 border-beige-dark shadow-sm flex-[2] flex items-center min-h-[44px] focus-within:border-blue-400">
                                            <input type="number" step="any" inputMode="decimal" value={estimatedFuelCost} onChange={(e) => setEstimatedFuelCost(e.target.value)} className="w-full min-h-[36px] text-sm font-bold text-cocoa outline-none bg-transparent font-sans tabular-nums" placeholder="每人預估油資"/>
                                        </div>
                                        <div className="w-24 flex-shrink-0"><CurrencySelect value={fuelCurrency} onChange={setFuelCurrency} className="w-full h-full rounded-xl border-2" /></div>
                                    </div>
                                    {Number(estimatedFuelCost) > 0 && !isTwdCurrency(fuelCurrency) && (() => {
                                        const fuelRate = getExchangeRate(fuelCurrency, currencies);
                                        const fuelTwd = fuelRate !== null ? Math.round(Number(estimatedFuelCost) * fuelRate) : null;
                                        return (
                                            <p className={`text-[11px] font-bold mt-1 text-right font-sans tabular-nums ${fuelRate === null ? 'text-amber-600' : 'text-blue-600'}`}>
                                                {fuelRate !== null && fuelTwd !== null
                                                    ? `匯率 ${formatRateDisplay(fuelRate)} · 每人約 NT$ ${fuelTwd.toLocaleString('en-US')}`
                                                    : formatMissingRateWarning(fuelCurrency)}
                                            </p>
                                        );
                                    })()}
                                </div>

                                {/* Extra Expenses */}
                                <div className="pt-2 border-t border-dashed border-blue-200 mt-1">
                                    <div className="flex justify-between items-center mb-2">
                                        <div className="text-xs font-bold text-gray-500 flex items-center gap-1"><Plus size={12}/> 每人額外支出 (過路費等)</div>
                                        <button type="button" onClick={addRentalExpense} className="text-[10px] bg-white border border-blue-200 text-blue-600 px-2.5 py-1.5 rounded-lg font-black shadow-sm cursor-pointer">新增項目</button>
                                    </div>
                                    {rentalExpenses.map(exp => {
                                        const expCurr = exp.currency || 'TWD';
                                        const expAmtNum = Number(exp.amount) || 0;
                                        const expFeePctNum = Number(exp.serviceFeePercentage) || 0;
                                        const expWithFee = expAmtNum + (exp.hasServiceFee ? (expAmtNum * expFeePctNum) / 100 : 0);
                                        const expRate = getExchangeRate(expCurr, currencies);
                                        const twdVal = expRate !== null ? expWithFee * expRate : null;
                                        return (
                                            <div key={exp.id} className="bg-white p-3 rounded-xl border border-beige-dark shadow-sm mb-2 space-y-2">
                                                <div className="flex gap-2 items-center">
                                                    <AutoWrapInput value={exp.name} onChange={e => updateRentalExpense(exp.id, 'name', e.target.value)} placeholder="項目名稱" className="flex-1 min-w-0 bg-gray-50 p-2 rounded-lg border border-beige-dark text-xs font-bold text-cocoa outline-none focus:border-blue-300"/>
                                                    <button type="button" onClick={() => setExpenseToDelete(exp.id)} className="text-red-400 p-1 hover:text-red-600 transition-colors flex-shrink-0"><X size={16}/></button>
                                                </div>
                                                <div className="flex gap-1.5 items-stretch">
                                                    <input type="number" step="any" inputMode="decimal" value={exp.amount} onChange={e => updateRentalExpense(exp.id, 'amount', e.target.value)} placeholder="每人金額" className="flex-1 bg-gray-50 p-2 rounded-lg border border-beige-dark text-xs font-bold text-cocoa outline-none focus:border-blue-300 min-w-0 font-sans tabular-nums"/>
                                                    <div className="w-24 flex-shrink-0"><CurrencySelect value={expCurr} onChange={v => updateRentalExpense(exp.id, 'currency', v)} className="w-full" /></div>
                                                </div>
                                                <div className="flex items-center justify-between gap-2 pt-0.5">
                                                    <div className="flex items-center gap-2">
                                                        <ToggleSwitch
                                                            checked={Boolean(exp.hasServiceFee)}
                                                            onChange={(checked) => {
                                                                updateRentalExpense(exp.id, 'hasServiceFee', checked);
                                                                if (checked && String(exp.serviceFeePercentage ?? '').trim() === '') {
                                                                    updateRentalExpense(exp.id, 'serviceFeePercentage', '1.5');
                                                                }
                                                            }}
                                                            label="含稅/手續費"
                                                            colorClass="bg-blue-500"
                                                        />
                                                        {exp.hasServiceFee && (
                                                            <div className="flex items-center bg-gray-50 px-2 py-1 rounded-lg border border-beige-dark">
                                                                <input
                                                                    type="number"
                                                                    step="any"
                                                                    inputMode="decimal"
                                                                    value={exp.serviceFeePercentage ?? ''}
                                                                    onChange={e => updateRentalExpense(exp.id, 'serviceFeePercentage', e.target.value)}
                                                                    className="w-12 bg-transparent text-xs font-bold outline-none text-right text-cocoa font-sans tabular-nums"
                                                                    placeholder="1.5"
                                                                    aria-label="額外支出手續費百分比"
                                                                />
                                                                <span className="text-[10px] font-bold text-gray-400 ml-1">%</span>
                                                            </div>
                                                        )}
                                                    </div>
                                                    {expAmtNum > 0 && !isTwdCurrency(expCurr) && (
                                                        twdVal === null ? (
                                                            <span className="text-[10px] font-bold text-amber-600 text-right">
                                                                {formatMissingRateWarning(expCurr)}
                                                            </span>
                                                        ) : (
                                                            <span className="text-[10px] font-black text-blue-600 text-right font-sans tabular-nums">
                                                                匯率 {formatRateDisplay(expRate!)} · 約 NT$ {Math.round(twdVal).toLocaleString()}
                                                            </span>
                                                        )
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>

                                <div className="pt-1">
                                    <SplitParticipantsHeader count={rentalParticipants.length} />
                                    <ParticipantsSelector selected={rentalParticipants} toggle={(id) => toggleParticipant(id, setRentalParticipants)}/>
                                </div>

                                {(() => {
                                    const extrasSummary = calculateRentalExtrasSummary();
                                    const fuelAmt = Number(estimatedFuelCost) || 0;
                                    const fuelRate = getExchangeRate(fuelCurrency, currencies);
                                    const fuelNote = fuelAmt > 0
                                        ? `另含每人預估油資 ${fuelCurrency} ${formatTicketAmount(fuelAmt)}${!isTwdCurrency(fuelCurrency) && fuelRate !== null ? `（≈ NT$ ${Math.round(fuelAmt * fuelRate).toLocaleString('en-US')}）` : ''}`
                                        : undefined;
                                    return (
                                        <PerPersonMoneySummaryCard
                                            baseLabel="每人基本租金"
                                            rawAmount={rentalCost}
                                            currency={rentalCurrency}
                                            currencies={currencies}
                                            hasServiceFee={rentalHasServiceFee}
                                            rawFeePercentage={rentalServiceFeePercentage}
                                            peopleCount={rentalParticipants.length}
                                            extraPerPersonInCurrency={extrasSummary.extraInRentalCurrency}
                                            extraRows={extrasSummary.extraRows}
                                            missingExtraCurrencies={extrasSummary.missingCurrencies}
                                            extraBottomNote={fuelNote}
                                        />
                                    );
                                })()}

                                <IncludeInBudgetField
                                    includeInBudget={!isRentalPotential}
                                    onChange={(include) => setIsRentalPotential(!include)}
                                />
                             </div>
                         </div>
                     )}
                 </div>
             )}

             {/* === SPOT / FOOD SECTION === */}
             {(selectedType === 'spot' || selectedType === 'food') && (
               <div className="space-y-4 pt-2 border-t-2 border-dashed border-beige-dark animate-scale-in">
                 <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-sage font-bold">
                        {selectedType === 'food' ? <Utensils size={18}/> : <Ticket size={18} />} 
                        <span>{selectedType === 'food' ? '每人預估餐費' : '每人門票與費用 (單人票價)'}</span>
                    </div>
                    {selectedType === 'spot' && (
                        <button type="button" onClick={() => setHasTicket(!hasTicket)} className={`w-12 h-7 rounded-full p-1 transition-colors ${hasTicket ? 'bg-sage' : 'bg-gray-200'}`}><div className={`w-5 h-5 bg-white rounded-full shadow-sm transition-transform ${hasTicket ? 'translate-x-5' : 'translate-x-0'}`} /></button>
                    )}
                 </div>

                 {(hasTicket || selectedType === 'food') && (
                   <div className="space-y-3 bg-white/50 p-3 rounded-2xl border-2 border-beige-dark/50">
                      <div>
                         <label htmlFor="spot-food-cost-amount" className="text-xs font-black text-sage-dark mb-2 flex items-center gap-1">
                             <DollarSign size={13}/> {selectedType === 'food' ? '每人餐費金額（單人預估）' : '每人門票金額（單人票價）'}
                         </label>
                         <div className="flex gap-2 items-stretch">
                            <div className="bg-white px-3 py-1 rounded-xl border-2 border-beige-dark shadow-sm flex-[2] flex items-center min-h-[44px] focus-within:border-sage">
                               <input
                                   id="spot-food-cost-amount"
                                   type="number"
                                   step="any"
                                   inputMode="decimal"
                                   value={ticketCost}
                                   onChange={(e) => {
                                       setTicketCost(e.target.value);
                                       if (saveError) setSaveError(null);
                                   }}
                                   className="w-full min-h-[36px] text-sm font-black text-cocoa outline-none bg-transparent font-sans tabular-nums"
                                   placeholder="請輸入每人金額"
                               />
                            </div>
                            <div className="w-24 flex-shrink-0">
                                <CurrencySelect value={selectedCurrency} onChange={setSelectedCurrency} className="w-full h-full rounded-xl border-2" />
                            </div>
                         </div>
                         <p className="text-[11px] font-bold text-gray-500 mt-1.5">直接填單人金額，系統會自動計算手續費、外幣匯率試算與分攤合計</p>
                      </div>

                      <div className="pt-1">
                         <SplitParticipantsHeader count={participantIds.length} />
                         <ParticipantsSelector selected={participantIds} toggle={(id) => toggleParticipant(id, setParticipantIds)}/>
                      </div>

                      <ServiceFeeField
                         checked={hasServiceFee}
                         onToggle={setHasServiceFee}
                         percentage={serviceFeePercentage}
                         onPercentageChange={(val) => {
                             setServiceFeePercentage(val);
                             if (saveError) setSaveError(null);
                         }}
                         toggleColorClass={selectedType === 'food' ? 'bg-orange-500' : 'bg-sage'}
                         helperText="預設費率 1.5%（可自訂），算在金額上"
                         inputAriaLabel={selectedType === 'food' ? '餐費手續費百分比' : '門票手續費百分比'}
                      />

                      <PerPersonMoneySummaryCard
                         baseLabel={selectedType === 'food' ? '每人餐費' : '每人門票'}
                         rawAmount={ticketCost}
                         currency={selectedCurrency}
                         currencies={currencies}
                         hasServiceFee={hasServiceFee}
                         rawFeePercentage={serviceFeePercentage}
                         peopleCount={participantIds.length}
                      />

                      <IncludeInBudgetField
                         includeInBudget={!isPotential}
                         onChange={(include) => setIsPotential(!include)}
                      />
                   </div>
                 )}
               </div>
             )}

             {/* Photo Upload Section */}
             <div className="bg-white p-4 rounded-2xl border-2 border-beige-dark shadow-sm space-y-4 min-w-0 overflow-hidden">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                   <label className="text-xs font-black text-cocoa flex items-center gap-1.5">
                      <Camera size={14} className="text-sage" />
                      <span>相片 / 景點圖式</span>
                   </label>
                   {(images.length > 0 || sharedImages.length > 0) && (
                      <span className="text-[10px] font-bold text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">
                         {sharedImages.length > 0
                           ? `自有 ${images.length} · 共用 ${sharedImages.length}（${sharedQuota.totalUsed}/${DEFAULT_MAX_IMAGES_PER_ITEM}）`
                           : `已選 ${images.length} 張相片`}
                      </span>
                   )}
                </div>

                {/* Shared photo picker trigger */}
                <div className="space-y-1.5">
                  <button
                    type="button"
                    disabled={!hasEligibleSharedSources || isReadOnly}
                    onClick={() => hasEligibleSharedSources && !isReadOnly && setIsSharedPickerOpen(true)}
                    className={`w-full py-2.5 px-3.5 rounded-xl border-2 text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                      hasEligibleSharedSources && !isReadOnly
                        ? 'bg-[#EEF6F0] border-[#CFE1D3] text-[#3F6347] hover:bg-sage hover:text-white hover:border-sage cursor-pointer'
                        : 'bg-gray-100 border-gray-200 text-gray-400 cursor-not-allowed'
                    }`}
                  >
                    <Link2 size={14} />
                    <span>從同類型卡片選用照片</span>
                  </button>
                  {!hasEligibleSharedSources && (
                    <p className="text-[11px] font-bold text-gray-400 px-1">
                      目前沒有同類型的其他卡片或預訂有照片
                    </p>
                  )}
                </div>

                {/* Dangling shared photo warning (only after all 4 collections loaded) */}
                {sourcesLoaded && effectivePreview.dangling.length > 0 && (
                  <div className="p-2.5 rounded-xl border border-amber-200 bg-amber-50 flex items-center justify-between gap-2 text-xs font-bold text-amber-800">
                    <div className="flex items-center gap-2 min-w-0">
                      <AlertCircle size={14} className="flex-shrink-0 text-amber-600" />
                      <span>有 {effectivePreview.dangling.length} 張共用照片的來源已不存在</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleClearDanglingRefs}
                      className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-800 hover:bg-amber-100 text-[11px] font-black flex-shrink-0 cursor-pointer"
                    >
                      清除
                    </button>
                  </div>
                )}

                <input
                   ref={fileInputRef}
                   type="file"
                   accept="image/*"
                   multiple
                   onChange={handleImageUpload}
                   className="hidden"
                   id="schedule-photo-upload"
                />

                {imageNotice && (
                  <div
                    className={`p-2.5 rounded-xl border flex items-center gap-2 text-xs font-bold animate-fade-in ${
                      imageNotice.tone === 'error'
                        ? 'bg-red-50 border-red-200 text-red-600'
                        : 'bg-amber-50 border-amber-200 text-amber-800'
                    }`}
                  >
                    <AlertCircle size={14} className="flex-shrink-0" />
                    <span className="flex-1">{imageNotice.text}</span>
                    <button
                      type="button"
                      onClick={() => setImageNotice(null)}
                      className="p-0.5 hover:opacity-70 cursor-pointer"
                      aria-label="關閉提示"
                    >
                      <X size={12} />
                    </button>
                  </div>
                )}

                {/* Uploaded Own Images + Resolved Shared Images in the same row */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                   {images.map((img, idx) => (
                      <div key={`own-${idx}`} className="relative group rounded-xl overflow-hidden border-2 border-beige-dark bg-gray-50 shadow-xs flex flex-col">
                         <div className="relative aspect-video w-full overflow-hidden bg-black/5">
                            <img 
                               src={img} 
                               alt={`相片 ${idx + 1}`} 
                               className="w-full h-full object-cover"
                               style={{ objectPosition: idx === 0 ? `center ${photoOffsetY}%` : 'center center' }}
                               referrerPolicy="no-referrer" 
                            />
                            {idx === 0 ? (
                               <span className="absolute top-1 left-1 bg-sage text-white text-[9px] font-black px-1.5 py-0.5 rounded shadow-sm flex items-center gap-0.5">
                                  <Star size={9} fill="currentColor" /> 卡片主圖
                               </span>
                            ) : (
                               <button
                                  type="button"
                                  onClick={() => handleSetMainImage(idx)}
                                  className="absolute top-1 left-1 bg-black/60 hover:bg-sage text-white text-[9px] font-black px-1.5 py-0.5 rounded shadow-sm transition-colors flex items-center gap-0.5 cursor-pointer"
                                  title="設為首張主圖"
                               >
                                  <Star size={9} /> 設為主圖
                               </button>
                            )}
                            <button
                               type="button"
                               onClick={() => handleRemoveImage(idx)}
                               className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-red-500 transition-colors shadow-sm cursor-pointer"
                               title="刪除相片"
                            >
                               <X size={11} strokeWidth={2.5} />
                            </button>
                         </div>
                         
                         {/* Order controls */}
                         <div className="flex items-center justify-between p-1 bg-white border-t border-beige-dark text-[10px] text-gray-500">
                            <button
                               type="button"
                               disabled={idx === 0}
                               onClick={() => handleMoveImage(idx, 'left')}
                               className={`px-2 py-0.5 rounded flex items-center gap-0.5 font-bold transition-colors ${idx === 0 ? 'text-gray-300 cursor-not-allowed' : 'hover:bg-sage/10 text-cocoa hover:text-sage cursor-pointer'}`}
                               title="往前移"
                            >
                               <ArrowLeft size={11} /> 往左
                            </button>
                            <span className="font-mono text-[9px] font-bold text-gray-400">#{idx + 1}</span>
                            <button
                               type="button"
                               disabled={idx === images.length - 1}
                               onClick={() => handleMoveImage(idx, 'right')}
                               className={`px-2 py-0.5 rounded flex items-center gap-0.5 font-bold transition-colors ${idx === images.length - 1 ? 'text-gray-300 cursor-not-allowed' : 'hover:bg-sage/10 text-cocoa hover:text-sage cursor-pointer'}`}
                               title="往後移"
                            >
                               往右 <ArrowRight size={11} />
                            </button>
                         </div>
                      </div>
                   ))}

                   {effectivePreview.resolvedShared.map((entry) => {
                      if (!entry.url) return null;
                      const isMainShared = images.length === 0 && effectivePreview.images[0] === entry.url;
                      return (
                        <div key={`shared-${entry.refIndex}-${entry.ref.fromId}-${entry.ref.hash}`} className="relative rounded-xl overflow-hidden border-2 border-[#CFE1D3] bg-[#F7FAF7] shadow-xs flex flex-col">
                          <div className="relative aspect-video w-full overflow-hidden bg-black/5">
                            <img
                              src={entry.url}
                              alt={`共用相片（${entry.sourceLabel}）`}
                              className="w-full h-full object-cover"
                              style={{ objectPosition: isMainShared ? `center ${photoOffsetY}%` : 'center center' }}
                              referrerPolicy="no-referrer"
                            />
                            <span className="absolute top-1 left-1 bg-[#4A6F52] text-white text-[9px] font-black px-1.5 py-0.5 rounded shadow-sm flex items-center gap-0.5">
                              <Link2 size={9} /> 共用
                            </span>
                          </div>
                          <div className="p-1.5 bg-white border-t border-[#D8E6DA] flex flex-col gap-1">
                            <button
                              type="button"
                              onClick={() => handlePromoteSharedToOwn(entry.refIndex)}
                              disabled={isPromotingIndex !== null}
                              className="w-full py-1 px-1.5 rounded-lg bg-[#EEF6F0] hover:bg-sage hover:text-white text-[#3F6347] text-[10px] font-black flex items-center justify-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {isPromotingIndex === entry.refIndex ? (
                                <Loader2 size={10} className="animate-spin" />
                              ) : (
                                <Download size={10} />
                              )}
                              <span>變成這張卡自己的一份</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveSharedRef(entry.refIndex)}
                              className="w-full py-1 px-1.5 rounded-lg bg-gray-50 hover:bg-red-50 text-gray-500 hover:text-red-500 text-[10px] font-bold transition-colors cursor-pointer"
                            >
                              取消共用
                            </button>
                          </div>
                        </div>
                      );
                   })}

                   <button
                      type="button"
                      disabled={isUploadingImage || sharedQuota.atLimit}
                      onClick={() => fileInputRef.current?.click()}
                      className={`${images.length === 0 && effectivePreview.resolvedShared.every(r => !r.url) ? 'col-span-full' : ''} min-h-[90px] rounded-xl border-2 border-dashed border-sage/60 hover:border-sage bg-sage/5 hover:bg-sage/10 flex flex-col items-center justify-center gap-1 text-sage transition-all ${isUploadingImage ? 'opacity-60 cursor-wait' : sharedQuota.atLimit ? 'opacity-45 cursor-not-allowed border-gray-300 text-gray-400 bg-gray-50 hover:bg-gray-50 hover:border-gray-300' : 'cursor-pointer active:scale-95'}`}
                   >
                      {isUploadingImage ? (
                         <>
                            <Loader2 size={20} className="animate-spin text-sage" />
                            <span className="text-[10px] font-black">{uploadProgressText ? `處理中 (${uploadProgressText})` : '處理中...'}</span>
                         </>
                      ) : sharedQuota.atLimit ? (
                         <>
                            <AlertCircle size={18} />
                            <span className="text-[10px] font-black">已達 {DEFAULT_MAX_IMAGES_PER_ITEM} 張上限</span>
                         </>
                      ) : (
                         <>
                            <Upload size={20} />
                            <span className="text-[10px] font-black">{images.length === 0 && sharedImages.length === 0 ? '上傳相片' : '加更多相片'}</span>
                         </>
                      )}
                   </button>
                </div>

                {effectivePreview.images.length > 0 && (
                   <div className="pt-3 border-t border-beige-dark space-y-3.5">
                      {/* Placement Selector */}
                      <div className="space-y-1.5">
                         <label className="text-[11px] font-black text-cocoa flex items-center justify-between">
                            <span>卡片顯示位置</span>
                            <span className="text-[10px] text-gray-400 font-bold">決定照片出現在卡片的哪一區</span>
                         </label>
                         <div className="grid grid-cols-3 gap-2">
                            <button
                               type="button"
                               onClick={() => setPhotoPlacement('top')}
                               className={`p-2.5 rounded-xl border-2 text-left transition-all ${
                                  photoPlacement === 'top'
                                     ? 'border-sage bg-sage/10 text-sage shadow-xs'
                                     : 'border-beige-dark bg-gray-50 text-gray-600 hover:border-sage/50'
                               }`}
                            >
                               <div className="text-xs font-black flex items-center justify-between mb-0.5">
                                  <span>頂部封面</span>
                                  {photoPlacement === 'top' && <Check size={12} strokeWidth={3} className="text-sage" />}
                               </div>
                               <p className="text-[9px] text-gray-400 font-bold leading-tight">置於卡片最上方（時間/標題之上）</p>
                            </button>

                            <button
                               type="button"
                               onClick={() => setPhotoPlacement('middle')}
                               className={`p-2.5 rounded-xl border-2 text-left transition-all ${
                                  photoPlacement === 'middle'
                                     ? 'border-sage bg-sage/10 text-sage shadow-xs'
                                     : 'border-beige-dark bg-gray-50 text-gray-600 hover:border-sage/50'
                               }`}
                            >
                               <div className="text-xs font-black flex items-center justify-between mb-0.5">
                                  <span>虛線下方</span>
                                  {photoPlacement === 'middle' && <Check size={12} strokeWidth={3} className="text-sage" />}
                               </div>
                               <p className="text-[9px] text-gray-400 font-bold leading-tight">置於卡片虛線切口下方（預設）</p>
                            </button>

                            <button
                               type="button"
                               onClick={() => setPhotoPlacement('bottom')}
                               className={`p-2.5 rounded-xl border-2 text-left transition-all ${
                                  photoPlacement === 'bottom'
                                     ? 'border-sage bg-sage/10 text-sage shadow-xs'
                                     : 'border-beige-dark bg-gray-50 text-gray-600 hover:border-sage/50'
                               }`}
                            >
                               <div className="text-xs font-black flex items-center justify-between mb-0.5">
                                  <span>卡片最底</span>
                                  {photoPlacement === 'bottom' && <Check size={12} strokeWidth={3} className="text-sage" />}
                               </div>
                               <p className="text-[9px] text-gray-400 font-bold leading-tight">置於卡片最底部（備註下方）</p>
                            </button>
                         </div>
                      </div>

                      {/* Photo Vertical Position / Focal Offset Slider */}
                      <div className="bg-sage/5 p-3 rounded-xl border border-sage/20 space-y-2.5">
                         <div className="flex items-center justify-between">
                            <label className="text-[11px] font-black text-cocoa flex items-center gap-1.5">
                               <Move size={12} className="text-sage" />
                               <span>上下移動照片顯示視野 (焦點對齊)</span>
                            </label>
                            <span className="font-mono text-xs font-black text-sage bg-white px-2 py-0.5 rounded-md border border-sage/30 shadow-2xs">
                               {photoOffsetY}% ({photoOffsetY <= 20 ? '靠頂' : photoOffsetY <= 40 ? '偏上' : photoOffsetY <= 60 ? '置中' : photoOffsetY <= 80 ? '偏下' : '靠底'})
                            </span>
                         </div>

                         {/* Live Preview Box */}
                         <div className="relative w-full h-32 rounded-xl overflow-hidden border-2 border-sage/40 bg-gray-100 shadow-inner">
                            <img 
                               src={effectivePreview.images[0]} 
                               alt="視野預覽" 
                               className="w-full h-full object-cover transition-[object-position] duration-150"
                               style={{ objectPosition: `center ${photoOffsetY}%` }}
                               referrerPolicy="no-referrer"
                            />
                            <div className="absolute top-1.5 left-1.5 bg-black/60 backdrop-blur-xs text-white text-[9px] font-black px-2 py-0.5 rounded shadow-sm">
                               主圖即時視野預覽
                            </div>
                         </div>

                         {/* Slider */}
                         <div className="space-y-1">
                            <div className="flex justify-between text-[10px] font-bold text-gray-400 px-1">
                               <span>⬆️ 顯示頂部 (0%)</span>
                               <span>居中 (50%)</span>
                               <span>⬇️ 顯示底部 (100%)</span>
                            </div>
                            <input 
                               type="range"
                               min="0"
                               max="100"
                               step="1"
                               value={photoOffsetY}
                               onChange={(e) => setPhotoOffsetY(Number(e.target.value))}
                               className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-sage"
                            />
                         </div>

                         {/* Quick Presets */}
                         <div className="flex items-center justify-between gap-1 pt-1">
                            {[
                               { label: '頂端 0%', val: 0 },
                               { label: '偏上 25%', val: 25 },
                               { label: '置中 50%', val: 50 },
                               { label: '偏下 75%', val: 75 },
                               { label: '底端 100%', val: 100 },
                            ].map((preset) => (
                               <button
                                  key={preset.val}
                                  type="button"
                                  onClick={() => setPhotoOffsetY(preset.val)}
                                  className={`flex-1 py-1 rounded text-[10px] font-bold transition-all border ${
                                     photoOffsetY === preset.val
                                        ? 'bg-sage text-white border-sage shadow-2xs'
                                        : 'bg-white text-gray-600 border-beige-dark hover:border-sage'
                                  }`}
                               >
                                  {preset.label}
                               </button>
                            ))}
                         </div>
                      </div>
                   </div>
                )}
             </div>

             <div className="bg-white p-4 rounded-2xl border-2 border-dashed border-beige-dark shadow-sm min-w-0 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span className="text-xs font-black text-cocoa flex items-center gap-1.5">
                      <Tag size={13} className="text-gray-500" />
                      備案
                    </span>
                    <p className="text-[11px] font-bold text-gray-400 mt-0.5 leading-snug">
                      標記後仍會保留在行程中，但不計入總額、不進地圖路線
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={isBackup}
                    onChange={(next: boolean) => setIsBackup(next)}
                    label="設為備案"
                    colorClass="bg-slate-600"
                  />
                </div>
                {isBackup && (
                  <div className="space-y-2.5 pt-2 border-t border-dashed border-beige-dark">
                    <div className="flex items-center gap-2 flex-wrap">
                      {BACKUP_REASON_OPTIONS.map((opt) => {
                        const active = backupReason === opt.reason;
                        const ReasonIcon =
                          opt.reason === 'rain' ? CloudRain : opt.reason === 'tight' ? Clock : Tag;
                        return (
                          <button
                            key={opt.reason}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setBackupReason(opt.reason)}
                            className={`min-h-[38px] px-3 py-1.5 rounded-full text-xs font-black border-2 inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                              active
                                ? 'bg-slate-700 text-white border-slate-700'
                                : 'bg-[#FAF8F2] text-gray-600 border-beige-dark hover:border-slate-400'
                            }`}
                          >
                            <ReasonIcon size={13} strokeWidth={2.5} />
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                    {backupReason === 'custom' && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <label htmlFor="schedule-backup-label-input" className="text-[11px] font-bold text-gray-500">
                            自訂原因（最多 {MAX_BACKUP_LABEL_LENGTH} 字）
                          </label>
                          <span className="text-[10px] font-bold text-gray-400 tabular-nums">
                            {Array.from(backupLabel.trim()).length}/{MAX_BACKUP_LABEL_LENGTH}
                          </span>
                        </div>
                        <input
                          id="schedule-backup-label-input"
                          type="text"
                          value={backupLabel}
                          maxLength={MAX_BACKUP_LABEL_LENGTH}
                          onChange={(e) =>
                            setBackupLabel(Array.from(e.target.value).slice(0, MAX_BACKUP_LABEL_LENGTH).join(''))
                          }
                          placeholder="例如：體力不夠、排隊太久"
                          className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#FAF8F2] border-2 border-beige-dark focus:border-slate-500 text-sm font-bold text-cocoa outline-none"
                        />
                        {!backupLabel.trim() && (
                          <p className="text-[10px] font-bold text-amber-700">
                            未填寫內容時，儲存後將預設為「雨天備案」
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}
             </div>

             <div className="bg-white p-4 rounded-2xl border-2 border-beige-dark shadow-sm min-w-0 overflow-hidden">
                <label htmlFor="schedule-notes-input" className="text-xs font-bold text-gray-400 flex items-center gap-1 mb-1.5"><AlignLeft size={12}/> 備註</label>
                <AutoWrapInput
                  id="schedule-notes-input"
                  allowNewlines
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full max-w-full min-w-0 box-border px-1 py-0.5 text-sm font-medium text-cocoa outline-none min-h-[84px] leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere] bg-transparent placeholder:text-gray-300"
                  placeholder="詳細資訊..."
                  style={{ colorScheme: 'light' }}
                />
             </div>
           </div>
           </div>

           {saveError && (
             <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 mb-2">
               <div className="p-3 bg-red-50 border border-red-200 rounded-xl flex items-center gap-2 text-xs font-bold text-red-600 animate-fade-in">
                 <AlertCircle size={16} className="flex-shrink-0 text-red-500" />
                 <span className="flex-1">{saveError}</span>
                 <button
                   type="button"
                   onClick={() => setSaveError(null)}
                   className="p-1 hover:bg-red-100 rounded-lg text-red-400"
                 >
                   <X size={14} />
                 </button>
               </div>
             </div>
           )}

           <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 pt-3 border-t-2 border-beige-dark mt-auto flex-shrink-0">
             <div className="flex gap-3 pr-1.5 pb-1.5">
               {initialData && onDelete && (
                 <button 
                   type="button" 
                   onClick={() => !isReadOnly && setIsDeleteScheduleConfirmOpen(true)}
                   disabled={isReadOnly || isSaving}
                   className="px-4 sm:px-5 py-3 rounded-2xl font-black bg-red-50 text-red-500 hover:bg-red-100 hover:text-red-600 border-2 border-red-200 transition-all active:translate-y-1 flex items-center justify-center gap-2 text-sm flex-shrink-0 shadow-sm disabled:opacity-45 disabled:cursor-not-allowed"
                   title={isReadOnly ? TRIP_READONLY_NOTICE : '刪除此行程項目'}
                 >
                   <Trash2 size={16} strokeWidth={2.5} />
                   <span>刪除項目</span>
                 </button>
               )}
               <button 
                 type="button"
                 onClick={() => !isReadOnly && handleSubmit()} 
                 disabled={isReadOnly || isSaving || isUploadingImage}
                 title={isReadOnly ? TRIP_READONLY_NOTICE : undefined}
                 className="flex-1 py-3 rounded-2xl bg-sage hover:bg-sage-dark text-white text-sm font-black shadow-hard-sage active:translate-y-1 active:shadow-none transition-all border-2 border-sage-dark disabled:bg-gray-400 disabled:border-gray-400 disabled:shadow-none disabled:cursor-not-allowed flex items-center justify-center gap-2"
               >
                 {isReadOnly ? (
                   '唯讀模式'
                 ) : isSaving ? (
                   <>
                     <Loader2 size={18} className="animate-spin" />
                     <span>儲存中...</span>
                   </>
                 ) : isUploadingImage ? (
                   <>
                     <Loader2 size={18} className="animate-spin" />
                     <span>照片處理中...</span>
                   </>
                 ) : initialData ? (
                   <span>確認修改</span>
                 ) : (
                   <>
                     <Check size={16} strokeWidth={2.5} />
                     <span>確認新增</span>
                   </>
                 )}
               </button>
             </div>
           </div>
          </div>
        )}
      </div>
    </div>

      <SharedPhotoPickerModal
        isOpen={isSharedPickerOpen}
        onClose={() => setIsSharedPickerOpen(false)}
        onApply={(nextRefs) => {
          setSharedImages(nextRefs);
          setImageNotice(null);
        }}
        itemType={selectedType}
        excludeItemId={initialData?.id ?? null}
        isCarRental={selectedType === 'transport' && transportMode === 'rental'}
        ownCount={images.length}
        initialSharedImages={sharedImages}
        sources={resolvedImageSources}
      />

      <DeleteItemConfirmModal 
        isOpen={isDeleteScheduleConfirmOpen} 
        onClose={() => setIsDeleteScheduleConfirmOpen(false)} 
        onConfirm={() => {
          setIsDeleteScheduleConfirmOpen(false);
          if (initialData && onDelete) {
            onDelete(initialData.id);
            onClose();
          }
        }} 
        title={initialData?.title || '此行程項目'}
        warningMessage={
          itemDeleteRefCount > 0
            ? `有 ${itemDeleteRefCount} 張行程卡共用了這份資料的照片，刪除後那些卡片會失去這些照片。`
            : undefined
        }
        confirmLabel={itemDeleteRefCount > 0 ? '仍要刪除' : '刪除'}
        zIndex="z-[190]"
      />

      <DeleteItemConfirmModal
        isOpen={photoToDeleteConfirm !== null}
        onClose={() => setPhotoToDeleteConfirm(null)}
        onConfirm={confirmRemoveReferencedImage}
        title="這張相片"
        warningMessage={
          photoToDeleteConfirm
            ? `有 ${photoToDeleteConfirm.refCount} 張卡片共用了這張照片，刪除後那些卡片會失去這張照片。`
            : undefined
        }
        confirmLabel="仍要刪除"
        zIndex="z-[190]"
      />

      <DeleteItemConfirmModal 
        isOpen={!!expenseToDelete} 
        onClose={() => setExpenseToDelete(null)} 
        onConfirm={confirmRemoveExpense}
        title="此筆費用項目"
        zIndex="z-[190]"
      />
    </>
  );
};
