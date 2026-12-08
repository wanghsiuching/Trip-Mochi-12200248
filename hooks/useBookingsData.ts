import { useState } from 'react';
import { BookingFlight, BookingAccommodation, BookingCarRental, BookingTicket, TripLimits } from '../types';
import { addTripItem, updateTripField } from '../services/tripService';
import { formatTripErrorMessage, isTripReadOnly, TRIP_READONLY_NOTICE } from '../src/utils/tripLimits';

export const useBookingsData = (
  currentTripId: string,
  tripLimits?: TripLimits | null,
  onError?: (message: string) => void
) => {
  const [bookingFlights, setBookingFlights] = useState<BookingFlight[]>([]);
  const [bookingAccommodations, setBookingAccommodations] = useState<BookingAccommodation[]>([]);
  const [bookingCarRentals, setBookingCarRentals] = useState<BookingCarRental[]>([]);
  const [bookingTickets, setBookingTickets] = useState<BookingTicket[]>([]);

  const ensureEditable = (): boolean => {
    if (isTripReadOnly({ limits: tripLimits })) {
      onError?.(TRIP_READONLY_NOTICE);
      return false;
    }
    return true;
  };

  const guardWrite = (promise: Promise<void>) => {
    return promise.catch((err) => {
      console.error('Failed to update booking item:', err);
      onError?.(formatTripErrorMessage(err));
    });
  };

  // Flight handlers
  const handleAddFlight = (flight: BookingFlight) => {
    if (!ensureEditable()) return Promise.reject(new Error(TRIP_READONLY_NOTICE));
    return addTripItem(currentTripId, 'flights', flight);
  };
  const handleUpdateFlight = (updated: BookingFlight) => {
    if (!ensureEditable()) return Promise.reject(new Error(TRIP_READONLY_NOTICE));
    return updateTripField(currentTripId, 'flights', bookingFlights.map(f => String(f.id) === String(updated.id) ? updated : f));
  };
  const handleDeleteFlight = (id: string | number) => {
    if (!ensureEditable()) return Promise.resolve();
    return guardWrite(updateTripField(currentTripId, 'flights', bookingFlights.filter(f => String(f.id) !== String(id))));
  };

  // Accommodation handlers
  const handleAddAccommodation = (a: BookingAccommodation) => {
    if (!ensureEditable()) return Promise.reject(new Error(TRIP_READONLY_NOTICE));
    return addTripItem(currentTripId, 'accommodations', a);
  };
  const handleUpdateAccommodation = (a: BookingAccommodation) => {
    if (!ensureEditable()) return Promise.reject(new Error(TRIP_READONLY_NOTICE));
    return updateTripField(currentTripId, 'accommodations', bookingAccommodations.map(x => String(x.id) === String(a.id) ? a : x));
  };
  const handleDeleteAccommodation = (id: string | number) => {
    if (!ensureEditable()) return Promise.resolve();
    return guardWrite(updateTripField(currentTripId, 'accommodations', bookingAccommodations.filter(x => String(x.id) !== String(id))));
  };

  // Car Rental handlers
  const handleAddCar = (car: BookingCarRental) => {
    if (!ensureEditable()) return Promise.reject(new Error(TRIP_READONLY_NOTICE));
    return addTripItem(currentTripId, 'carRentals', car);
  };
  const handleUpdateCar = (updated: BookingCarRental) => {
    if (!ensureEditable()) return Promise.reject(new Error(TRIP_READONLY_NOTICE));
    return updateTripField(currentTripId, 'carRentals', bookingCarRentals.map(c => String(c.id) === String(updated.id) ? updated : c));
  };
  const handleDeleteCar = (id: string | number) => {
    if (!ensureEditable()) return Promise.resolve();
    return guardWrite(updateTripField(currentTripId, 'carRentals', bookingCarRentals.filter(c => String(c.id) !== String(id))));
  };

  // Ticket handlers
  const handleAddTicket = (t: BookingTicket) => {
    if (!ensureEditable()) return Promise.reject(new Error(TRIP_READONLY_NOTICE));
    return addTripItem(currentTripId, 'tickets', t);
  };
  const handleUpdateTicket = (t: BookingTicket) => {
    if (!ensureEditable()) return Promise.reject(new Error(TRIP_READONLY_NOTICE));
    return updateTripField(currentTripId, 'tickets', bookingTickets.map(x => String(x.id) === String(t.id) ? t : x));
  };
  const handleDeleteTicket = (id: string | number) => {
    if (!ensureEditable()) return Promise.resolve();
    return guardWrite(updateTripField(currentTripId, 'tickets', bookingTickets.filter(x => String(x.id) !== String(id))));
  };

  return {
    bookingFlights,
    setBookingFlights,
    bookingAccommodations,
    setBookingAccommodations,
    bookingCarRentals,
    setBookingCarRentals,
    bookingTickets,
    setBookingTickets,
    handleAddFlight,
    handleUpdateFlight,
    handleDeleteFlight,
    handleAddAccommodation,
    handleUpdateAccommodation,
    handleDeleteAccommodation,
    handleAddCar,
    handleUpdateCar,
    handleDeleteCar,
    handleAddTicket,
    handleUpdateTicket,
    handleDeleteTicket
  };
};
