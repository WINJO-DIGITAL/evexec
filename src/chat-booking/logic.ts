// The booking form's rules, kept free of any UI so they can be tested.
// Four screens: trip → when → where → confirm. When the operator also offers
// Standard cars there is a fifth, vehicle, before confirm.

import type { Airport, Standard, VehicleClass } from './config';
import { LONG_HAUL_EXTRA, MAX_BAGS, MAX_PASSENGERS, OTHER_AIRPORT, PICKUP_LEAD } from './config';
import { addDays, validateWhen } from './dates';

/** One journey as the customer enters it. */
export type Leg = {
  /** The day of the flight, or of the pickup when `direct`. */
  date?: string;
  /** Departure time (going to the airport) or landing time (coming from it). */
  flightTime?: string;
  /** Pickup time the customer chose themselves, instead of our suggestion. */
  pickupTime?: string;
  /** The customer gives a pickup date and time and no flight time. */
  direct?: boolean;
  flight?: string;
};

export type Answers = {
  direction?: 'to' | 'from';
  trip: 'oneway' | 'return';
  airport?: string;
  longHaul?: boolean;
  out: Leg;
  back: Leg;
  address?: string;
  /** House number or name, asked for only when the address does not have one. */
  house?: string;
  passengers?: number;
  bags?: number;
  /** Asked only when there is a choice. */
  vehicle?: VehicleClass;
  stops: string[];
  name?: string;
  phone?: string;
  email?: string;
};

export type Screen = 'trip' | 'when' | 'where' | 'vehicle' | 'confirm';
export const SCREENS: Screen[] = ['trip', 'when', 'where', 'vehicle', 'confirm'];
/** What can be booked, and for how much (the operator's own prices). */
export type Offer = { airports: Airport[]; extraStop: number; standard: Standard | null };
/** The screens this customer sees: the vehicle one only when there is a choice. */
export const screensFor = (standard: Standard | null): Screen[] => (standard ? SCREENS : SCREENS.filter((s) => s !== 'vehicle'));
export type Problems = Record<string, string>;

export const emptyAnswers = (): Answers => ({ trip: 'oneway', out: {}, back: {}, stops: [] });

/** Is this leg a journey to the airport ('depart') or a pickup from it ('arrive')? */
export function legKind(a: Answers, which: 'out' | 'back'): 'depart' | 'arrive' {
  return (a.direction === 'from') === (which === 'out') ? 'arrive' : 'depart';
}

/** Minutes before the flight we suggest picking up, or null when we have no advice for that airport. */
export function leadFor(a: Answers): number | null {
  const m = a.airport ? PICKUP_LEAD[a.airport] : undefined;
  return m == null ? null : m + (a.longHaul ? LONG_HAUL_EXTRA : 0);
}

/** True when this leg asks for a pickup date and time instead of a flight time. */
export function isDirect(a: Answers, which: 'out' | 'back'): boolean {
  return legKind(a, which) === 'depart' && (leadFor(a) == null || Boolean(a[which].direct));
}

const isTime = (s?: string): s is string => /^\d{2}:\d{2}$/.test(s || '');
const isDate = (s?: string): s is string => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** `lead` minutes before a flight, rounded back to 5 minutes. Early flights give the day before. */
export function pickupBefore(date: string, flightTime: string, lead: number): { date: string; time: string } {
  const t = Math.floor((mins(flightTime) - lead) / 5) * 5;
  const days = Math.floor(t / 1440);
  return { date: addDays(date, days), time: hhmm(t - days * 1440) };
}

/** Our suggested pickup for a leg, once we know the flight. */
export function suggestion(a: Answers, which: 'out' | 'back'): { date: string; time: string } | null {
  const leg = a[which];
  const lead = leadFor(a);
  if (legKind(a, which) !== 'depart' || lead == null || !isDate(leg.date) || !isTime(leg.flightTime)) return null;
  return pickupBefore(leg.date, leg.flightTime, lead);
}

/** The pickup (or landing) date and time that gets booked, or null while incomplete. */
export function legWhen(a: Answers, which: 'out' | 'back'): { date: string; time: string } | null {
  const leg = a[which];
  if (!isDate(leg.date)) return null;
  if (legKind(a, which) === 'arrive') return isTime(leg.flightTime) ? { date: leg.date, time: leg.flightTime } : null;
  if (isDirect(a, which)) return isTime(leg.pickupTime) ? { date: leg.date, time: leg.pickupTime } : null;
  if (!isTime(leg.flightTime)) return null;
  if (leg.pickupTime === undefined) return suggestion(a, which);
  if (!isTime(leg.pickupTime)) return null;
  // A pickup later in the day than the flight can only mean the evening before.
  return { date: leg.pickupTime < leg.flightTime ? leg.date : addDays(leg.date, -1), time: leg.pickupTime };
}

/** A gentle warning about a pickup time the customer chose themselves. Never blocks the booking. */
export function pickupWarning(a: Answers, which: 'out' | 'back'): string | null {
  const leg = a[which];
  const lead = leadFor(a);
  const w = legWhen(a, which);
  if (!w || lead == null || isDirect(a, which) || leg.pickupTime === undefined || !isTime(leg.flightTime)) return null;
  let gap = mins(leg.flightTime) - mins(w.time);
  if (gap <= 0) gap += 1440;
  if (gap > 12 * 60) return 'That is more than 12 hours before your flight. Please check the time.';
  if (gap < lead - 30) return 'That may be tight for check-in and traffic. We suggest an earlier pickup.';
  return null;
}

/** Changes the trip screen's answers and clears what no longer applies. */
export function changeTrip(a: Answers, patch: Partial<Pick<Answers, 'direction' | 'trip' | 'airport'>>): Answers {
  const r: Answers = { ...a, ...patch };
  if (patch.direction && patch.direction !== a.direction) {
    // Departure and landing times swap meaning: keep only the dates.
    r.out = { date: a.out.date };
    r.back = { date: a.back.date };
  } else if (patch.airport && patch.airport !== a.airport) {
    // A chosen pickup time was for a different drive.
    r.out = { ...a.out, pickupTime: undefined, direct: undefined };
    r.back = { ...a.back, pickupTime: undefined, direct: undefined };
  }
  return r;
}

/** A trip booked before, ready to go again: everything but the dates. */
export function fromPast(a: Answers, t: { direction: 'to' | 'from'; trip: 'oneway' | 'return'; airport: string; address: string; passengers?: number | null; bags?: number | null; stops?: string[]; vehicle?: VehicleClass | null }): Answers {
  return {
    ...emptyAnswers(), name: a.name, phone: a.phone, email: a.email,
    direction: t.direction, trip: t.trip, airport: t.airport, address: t.address,
    passengers: t.passengers || undefined, bags: t.bags == null ? undefined : t.bags, stops: t.stops || [], vehicle: t.vehicle || undefined,
  };
}

/** The same address written slightly differently (capitals, commas, "UK") counts as the same. */
export const sameAddress = (x?: string, y?: string): boolean => {
  const k = (s?: string) => (s || '').toLowerCase().replace(/,?\s*(united kingdom|uk|england)\s*$/, '').replace(/[^a-z0-9]/g, '');
  return Boolean(k(x)) && k(x) === k(y);
};

/** First line of an address: "3 Knotts Wood Close, Blackpool" gives "3 Knotts Wood Close". */
export function shortAddress(s: string): string {
  const p = s.split(',').map((x) => x.trim());
  return /^\d+[a-z]?$/i.test(p[0]) && p[1] ? `${p[0]} ${p[1]}` : p[0];
}

/** Fixed price for the journey, or null when the price is on request. */
export function priceFor(a: Pick<Answers, 'airport' | 'trip'> & { stops?: string[] }, airports: Airport[], extraStop: number): number | null {
  const ap = airports.find((x) => x.name === a.airport);
  if (!ap || ap.name === OTHER_AIRPORT) return null;
  const base = a.trip === 'return' ? ap.ret : ap.oneWay;
  if (!base) return null;
  return base + (a.stops || []).filter((s) => s.trim()).length * extraStop;
}

/** Why a vehicle cannot be booked for this journey: too many people or cases, or no price for it. */
export type Unavailable = 'size' | 'airport';
export type Fare = { price: number | null; large?: boolean; no?: Unavailable };

/** The price of a journey in one vehicle class. `price` null with no `no` means the office quotes it. */
export function fareFor(a: Pick<Answers, 'airport' | 'trip' | 'passengers' | 'bags'> & { stops?: string[] }, v: VehicleClass, o: Offer): Fare {
  const pax = a.passengers || 1;
  const bags = a.bags || 0;
  if (v === 'executive') {
    if (pax > MAX_PASSENGERS || bags > MAX_BAGS) return { price: null, no: 'size' };
    return { price: priceFor(a, o.airports, o.extraStop) };
  }
  if (!o.standard) return { price: null, no: 'airport' };
  const fits = (s: { passengers: number; bags: number } | null) => Boolean(s) && pax <= s!.passengers && bags <= s!.bags;
  const large = !fits(o.standard.car);
  if (large && !fits(o.standard.large)) return { price: null, no: 'size' };
  const row = o.standard.airports.find((x) => x.name === a.airport);
  const base = row ? (large ? (a.trip === 'return' ? row.largeRet : row.largeOneWay) : (a.trip === 'return' ? row.ret : row.oneWay)) : null;
  if (base) return { price: base + (a.stops || []).filter((s) => s.trim()).length * o.extraStop, large };
  // An airport on nobody's price list is quoted, whichever car they want.
  const listed = Boolean(row) || o.airports.some((x) => x.name === a.airport && x.name !== OTHER_AIRPORT);
  return listed ? { price: null, large, no: 'airport' } : { price: null, large };
}

/** The price to show as they go: the chosen vehicle's, or the lowest on offer until they choose. */
export function headline(a: Answers, o: Offer): { price: number | null; from: boolean } {
  if (!o.standard) return { price: priceFor(a, o.airports, o.extraStop), from: false };
  if (a.vehicle) {
    const f = fareFor(a, a.vehicle, o);
    if (!f.no) return { price: f.price, from: false };
  }
  const prices = (['executive', 'standard'] as VehicleClass[]).map((v) => fareFor(a, v, o).price).filter((p): p is number => p != null);
  return prices.length ? { price: Math.min(...prices), from: prices.length > 1 } : { price: null, from: false };
}

/** The biggest party that can be booked online. */
export function largestParty(standard: Standard | null): { passengers: number; bags: number } {
  const all = [{ passengers: MAX_PASSENGERS, bags: MAX_BAGS }, ...(standard ? [standard.car, standard.large] : [])].filter((s): s is { passengers: number; bags: number } => Boolean(s));
  return { passengers: Math.max(...all.map((s) => s.passengers)), bags: Math.max(...all.map((s) => s.bags)) };
}

const POSTCODE = /\b[A-Z]{1,2}\d[A-Z\d]?\s*(\d[A-Z]{2})?\b/gi;

const STREET = /\b(road|rd|street|st|close|cl|avenue|ave|lane|ln|drive|dr|crescent|cres|grove|terrace|way|walk|mews|row)\.?$/i;

/**
 * The address to keep when a Google suggestion is picked. A hotel or office
 * keeps its name in front; a street, postcode or town does not, because Google
 * abbreviates ("Knotts Wood Close, Knotts Wood Cl, ...").
 */
export function placeAddress(title: string, address: string, types: string[] = []): string {
  if (!address || !title) return address || title;
  const area = types.some((t) => /^(route|street_address|postal_code|postal_code_prefix|postal_town|locality|sublocality|neighborhood|political)$/.test(t));
  return area || address.indexOf(title) === 0 || STREET.test(title) ? address : `${title}, ${address}`;
}

const hasNumber = (v: string) => /\d/.test(v.replace(POSTCODE, ' '));

/**
 * The address for a picked suggestion. `shown` is the text the customer tapped,
 * `typed` what they had typed, and the rest is Google's details lookup, which
 * can come back as the street alone. A house number the customer picked or
 * typed is never dropped.
 */
export function pickedAddress(typed: string, shown: string, title = '', formatted = '', types: string[] = []): string {
  const looked = placeAddress(title, formatted, types);
  let address = looked || shown;
  if (looked && shown && !hasNumber(looked) && hasNumber(shown)) {
    const code = looked.match(POSTCODE);
    address = code && code[0].includes(' ') && !shown.includes(code[0]) ? `${shown} ${code[0]}` : shown;
  }
  const number = (typed || '').trim().match(/^(\d+[a-z]?)[ ,]+[a-z]{2}/i);
  if (number && !hasNumber(address) && STREET.test(address.split(',')[0].trim())) address = `${number[1]} ${address}`;
  return address;
}

/**
 * True when the driver could not find the door from this address: a postcode,
 * or a street and town, with no house number or name. A named place with a
 * street and town ("Imperial Hotel, North Promenade, Blackpool") is enough.
 */
export function needsHouse(address?: string): boolean {
  const v = (address || '').trim();
  if (v.length < 4) return false;
  const rest = v.replace(POSTCODE, ' ');
  if (/\d/.test(rest)) return false;
  // "Knotts Wood Close, Thornton, Thornton-Cleveleys" is still only a street.
  if (STREET.test(rest.split(',')[0].trim())) return true;
  const parts = rest.split(',').map((s) => s.trim()).filter((s) => s && !/^(uk|united kingdom|england|lancashire)$/i.test(s));
  return parts.length < 3;
}

/** The address as it goes on the booking, with the house number or name if one was asked for. */
export function fullAddress(a: Answers): string {
  const address = (a.address || '').trim();
  const house = (a.house || '').trim();
  if (!house || !needsHouse(address)) return address;
  const startsWithPostcode = address.search(POSTCODE) === 0;
  return `${house}${/^\d+[a-z]?$/i.test(house) && !startsWithPostcode ? ' ' : ', '}${address}`;
}

/** What still needs fixing on a screen: field id → message. Empty when it is complete. */
export function problems(screen: Screen, a: Answers, now: Date = new Date(), offer?: Offer): Problems {
  const p: Problems = {};
  if (screen === 'trip') {
    if (!a.direction) p.direction = 'Please choose to or from the airport.';
    if (!a.airport) p.airport = 'Please choose an airport.';
    else if (a.airport === OTHER_AIRPORT) p.airport = 'Please tell us which airport.';
  }
  if (screen === 'when') {
    const out = legWhen(a, 'out');
    for (const which of (a.trip === 'return' ? ['out', 'back'] : ['out']) as ('out' | 'back')[]) {
      const leg = a[which];
      const w = legWhen(a, which);
      if (!isDate(leg.date)) p[which + 'Date'] = 'Please choose a date.';
      if (isDirect(a, which)) { if (!isTime(leg.pickupTime)) p[which + 'Pickup'] = 'Please choose a pickup time.'; }
      else {
        if (!isTime(leg.flightTime)) p[which + 'Flight'] = 'Please enter the flight time.';
        if (leg.pickupTime !== undefined && !isTime(leg.pickupTime)) p[which + 'Pickup'] = 'Please choose a pickup time.';
      }
      if (w) {
        const e = validateWhen(w.date, w.time, now, which === 'back' && out ? out : undefined);
        if (e) p[which + 'When'] = e;
      }
      if (legKind(a, which) === 'arrive' && leg.flight && leg.flight.trim()) {
        const e = validateFlight(leg.flight);
        if (e) p[which + 'Number'] = e;
      }
    }
  }
  if (screen === 'where') {
    if ((a.address || '').trim().length < 4) p.address = 'Please enter your address or postcode.';
    else if (needsHouse(a.address) && !(a.house || '').trim()) p.house = 'Please add the house number or name, so your driver finds the right door.';
    if (!a.passengers) p.passengers = 'Please choose how many passengers.';
    if (a.bags == null) p.bags = 'Please choose how many suitcases.';
    if (a.stops.some((s) => !s.trim())) p.stops = 'Please fill in or remove the empty stop.';
  }
  if (screen === 'vehicle' && offer && offer.standard) {
    if (!a.vehicle || fareFor(a, a.vehicle, offer).no) p.vehicle = 'Please choose a vehicle.';
  }
  if (screen === 'confirm') {
    if ((a.name || '').trim().length < 2) p.name = 'Please enter your full name.';
    const ph = validatePhone(a.phone || ''); if (ph) p.phone = ph;
    const em = validateEmail(a.email || ''); if (em) p.email = em;
  }
  return p;
}

export const isComplete = (s: Screen, a: Answers, now?: Date, offer?: Offer) => Object.keys(problems(s, a, now, offer)).length === 0;

/** Arrival pickups with no flight number yet: we ask the customer to send it later. */
export function missingFlightNumber(a: Answers): boolean {
  if (legKind(a, 'out') === 'arrive') return !cleanFlight(a.out.flight);
  return a.trip === 'return' && !cleanFlight(a.back.flight);
}

function cleanFlight(s?: string): string | null {
  const v = (s || '').replace(/\s+/g, '').toUpperCase();
  return v || null;
}

/** The request body for /api/booking/create. The vehicle goes with it only when there was a choice. */
export function buildPayload(a: Answers, honeypot: string, choice = false): Record<string, unknown> {
  const isFrom = a.direction === 'from';
  const isRet = a.trip === 'return';
  const address = fullAddress(a);
  const airport = a.airport || null;
  const bags = a.bags || 0;
  const out = legWhen(a, 'out');
  const back = isRet ? legWhen(a, 'back') : null;
  return {
    journey_type: isFrom ? 'From Airport' : 'To Airport',
    pickup_location: isFrom ? airport : address,
    airport,
    flight_number: isFrom ? cleanFlight(a.out.flight) : null,
    dropoff_address: isFrom ? address : airport,
    travel_date: out ? out.date : null,
    travel_time: out ? out.time : null,
    passengers: a.passengers || 1,
    luggage: bags > 0 ? `${bags} piece${bags !== 1 ? 's' : ''}` : null,
    return_journey: isRet,
    return_pickup: isRet ? (isFrom ? address : airport) : null,
    return_airport: isRet ? airport : null,
    return_flight: isRet && !isFrom ? cleanFlight(a.back.flight) : null,
    return_date: back ? back.date : null,
    return_time: back ? back.time : null,
    return_destination: isRet ? (isFrom ? airport : address) : null,
    customer_name: (a.name || '').trim(),
    customer_phone: (a.phone || '').trim(),
    customer_email: (a.email || '').trim() || null,
    additional_stops: a.stops.map((s) => s.trim()).filter(Boolean),
    ...(choice && a.vehicle ? { vehicle_class: a.vehicle } : {}),
    company_website: honeypot || '',
    terms_accepted: true,
  };
}

export function validatePhone(s: string): string | null {
  const v = (s || '').replace(/[\s().-]/g, '');
  if (/^0\d{10}$/.test(v) || /^\+44\d{10}$/.test(v) || /^(\+|00)[1-9]\d{7,14}$/.test(v)) return null;
  return 'Please enter a valid phone number, for example 07700 900123.';
}

export function validateEmail(s: string): string | null {
  const v = (s || '').trim();
  if (!v) return null;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? null : 'Please check your email address.';
}

export function validateFlight(s: string): string | null {
  const v = (s || '').replace(/\s+/g, '');
  return /^[A-Za-z0-9]{2,3}\d{1,5}[A-Za-z]?$/.test(v) ? null : 'Please check the flight number, for example EZY2145, or leave it empty.';
}
