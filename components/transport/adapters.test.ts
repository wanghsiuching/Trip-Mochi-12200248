import { describe, expect, it } from 'vitest';
import { bookingFlightToTransport, scheduleItemToTransport } from './adapters';
import { resolveAirportDisplay } from './airlineMap';
import type { BookingFlight, ScheduleItem } from '../../types';

const makeRoundTripFlight = (overrides: Partial<BookingFlight> = {}): BookingFlight => ({
  id: 'f-rt',
  airline: 'EVA Air',
  code: 'BR198',
  date: '2026-05-01T08:50',
  arrivalDate: '2026-05-01T13:15',
  returnDate: '2026-05-07T14:15',
  returnArrivalDate: '2026-05-07T17:00',
  origin: 'TPE',
  originCity: '台北',
  dest: 'NRT',
  destCity: '東京',
  duration: '3h 25m',
  returnDuration: '3h 45m',
  aircraft: '787',
  checkedBag: '23kg',
  carryOnBag: '7kg',
  baggage: '23kg',
  color: '#4f7a68',
  purchaseDate: '2026-01-01',
  platform: 'Official',
  type: '來回',
  tripType: 'roundtrip',
  cost: 15000,
  currency: 'TWD',
  hasServiceFee: false,
  serviceFeePercentage: 0,
  participants: [],
  note: '',
  ...overrides,
});

describe('bookingFlightToTransport roundtrip inbound fields', () => {
  it('falls back to outbound airline, code, and reversed route when return fields are empty', () => {
    const [, inbound] = bookingFlightToTransport(makeRoundTripFlight());
    expect(inbound.operator).toBe('EVA Air');
    expect(inbound.serviceNumber).toBe('BR198');
    expect(inbound.segments[0].departure.code).toBe('NRT');
    expect(inbound.segments[0].departure.city).toBe('東京');
    expect(inbound.segments[0].arrival.code).toBe('TPE');
    expect(inbound.segments[0].arrival.city).toBe('台北');
  });

  it('uses explicit returnAirline, returnCode, and open-jaw return route when provided', () => {
    const [, inbound] = bookingFlightToTransport(
      makeRoundTripFlight({
        returnAirline: 'STARLUX',
        returnCode: 'JX821',
        returnOrigin: 'KIX',
        returnOriginCity: '大阪',
        returnDest: 'RMQ',
        returnDestCity: '台中',
      })
    );
    expect(inbound.operator).toBe('STARLUX');
    expect(inbound.serviceNumber).toBe('JX821');
    expect(inbound.title).toBe('STARLUX JX821 (回程)');
    expect(inbound.segments[0].departure.code).toBe('KIX');
    expect(inbound.segments[0].departure.city).toBe('大阪');
    expect(inbound.segments[0].arrival.code).toBe('RMQ');
    expect(inbound.segments[0].arrival.city).toBe('台中');
  });

  it('maps optional terminal fields for outbound, inbound, and transit nodes', () => {
    const [outbound, inbound] = bookingFlightToTransport(
      makeRoundTripFlight({
        originTerminal: 'T2',
        destTerminal: 'T1',
        hasTransit: true,
        transitAirport: 'DXB',
        transitCity: '杜拜國際機場',
        transitTerminal: 'T3',
        returnOriginTerminal: 'T1',
        returnDestTerminal: 'T2',
        hasReturnTransit: true,
        returnTransitAirport: 'DXB',
        returnTransitCity: '杜拜國際機場',
        returnTransitTerminal: 'T3',
      })
    );
    expect(outbound.segments[0].departure.terminal).toBe('T2');
    expect(outbound.segments[0].transferAfter?.location.terminal).toBe('T3');
    expect(outbound.segments[1].arrival.terminal).toBe('T1');
    expect(inbound.segments[0].departure.terminal).toBe('T1');
    expect(inbound.segments[0].transferAfter?.location.terminal).toBe('T3');
    expect(inbound.segments[1].arrival.terminal).toBe('T2');
  });
});

describe('scheduleItemToTransport flight airport codes and terminals', () => {
  it('maps explicit departure/arrival codes and terminals and avoids fake DEP/ARR/TRN codes', () => {
    const itemWithCodes: ScheduleItem = {
      id: 'sf1',
      date: '2027-10-31',
      time: '20:50',
      type: 'flight',
      title: '阿聯酋航空 EK366',
      location: 'TPE',
      flightDetails: {
        airline: '阿聯酋航空',
        flightCode: 'EK366',
        departureCode: 'TPE',
        departureAirport: '桃園國際機場',
        departureTerminal: 'T2',
        arrivalCode: 'DXB',
        arrivalAirport: '杜拜國際機場',
        arrivalTerminal: 'T3',
        hasTransit: true,
        transitAirport: 'HKG',
        transitCity: '香港國際機場',
        transitTerminal: 'T1',
      },
    };
    const model = scheduleItemToTransport(itemWithCodes);
    expect(model?.segments[0].departure.code).toBe('TPE');
    expect(model?.segments[0].departure.terminal).toBe('T2');
    expect(model?.segments[0].transferAfter?.location.code).toBe('HKG');
    expect(model?.segments[0].transferAfter?.location.terminal).toBe('T1');
    expect(model?.segments[1].arrival.code).toBe('DXB');
    expect(model?.segments[1].arrival.terminal).toBe('T3');

    const itemWithoutCodes: ScheduleItem = {
      id: 'sf2',
      date: '2027-10-31',
      time: '20:50',
      type: 'flight',
      title: 'Unknown Flight',
      location: '',
      flightDetails: {
        departureAirport: '某未知國際機場',
        arrivalAirport: '另一未知國際機場',
      },
    };
    const modelNoCode = scheduleItemToTransport(itemWithoutCodes);
    expect(modelNoCode?.segments[0].departure.code).toBeUndefined();
    expect(modelNoCode?.segments[0].arrival.code).toBeUndefined();
    expect(resolveAirportDisplay('某未知國際機場').code).toBe('');
  });
});
