// The chat booking's rules, kept free of any UI so they can be tested.
// The flow is a list of steps; to add a step later (vehicle type, meet and
// greet) add its id to ORDER, say when it applies in stepsFor(), and give it
// an answer field and a component in steps.tsx.

import type { Airport } from './config';
import { OTHER_AIRPORT } from './config';

export type Answers = {
  intent?: 'yes' | 'no';
  direction?: 'to' | 'from';
  trip?: 'oneway' | 'return';
  airport?: string;
  address?: string;
  flight?: string;
  passengers?: number;
  bags?: number;
  date?: string;
  time?: string;
  retDate?: string;
  retTime?: string;
  retFlight?: string;
  stops?: string[];
  name?: string;
  phone?: string;
  email?: string;
};

export type StepId = 'intent' | 'direction' | 'trip' | 'airport' | 'address' | 'flight' | 'passengers'
  | 'bags' | 'when' | 'retWhen' | 'retFlight' | 'stops' | 'contact' | 'summary';

const ORDER: StepId[] = ['intent', 'direction', 'trip', 'airport', 'address', 'flight', 'passengers',
  'bags', 'when', 'retWhen', 'retFlight', 'stops', 'contact', 'summary'];

/** The answer fields each step owns. */
const FIELDS: Record<StepId, (keyof Answers)[]> = {
  intent: ['intent'], direction: ['direction'], trip: ['trip'], airport: ['airport'], address: ['address'],
  flight: ['flight'], passengers: ['passengers'], bags: ['bags'], when: ['date', 'time'],
  retWhen: ['retDate', 'retTime'], retFlight: ['retFlight'], stops: ['stops'],
  contact: ['name', 'phone', 'email'], summary: [],
};

/** The steps that apply to these answers, in order. */
export function stepsFor(a: Answers): StepId[] {
  if (a.intent === 'no') return ['intent'];
  return ORDER.filter((s) => {
    if (s === 'flight') return a.direction === 'from';
    if (s === 'retWhen') return a.trip === 'return';
    if (s === 'retFlight') return a.trip === 'return' && a.direction === 'to';
    return true;
  });
}

export function isAnswered(a: Answers, s: StepId): boolean {
  if (s === 'summary') return false;
  if (s === 'contact') return Boolean(a.name && a.phone);
  return FIELDS[s].every((f) => a[f] !== undefined && a[f] !== '');
}

/** The first step still to answer, or null when the flow has ended. */
export function nextStep(a: Answers): StepId | null {
  for (const s of stepsFor(a)) if (!isAnswered(a, s)) return s;
  return null;
}

/**
 * Goes back to `step` to change its answer: clears that answer, plus any
 * later answer that depends on it. Everything else is kept, so the customer
 * only answers again what has actually changed.
 */
export function rewindTo(a: Answers, step: StepId): Answers {
  const r: Answers = { ...a };
  for (const f of FIELDS[step]) delete r[f];
  if (step === 'intent') return {};
  if (step === 'direction') { delete r.flight; delete r.retFlight; }
  if (step === 'trip') { delete r.retDate; delete r.retTime; delete r.retFlight; }
  if (step === 'when') { delete r.retDate; delete r.retTime; }
  return r;
}

/** Fixed price for the journey, or null when the price is on request. */
export function priceFor(a: Answers, airports: Airport[], extraStop: number): number | null {
  const ap = airports.find((x) => x.name === a.airport);
  if (!ap || ap.name === OTHER_AIRPORT) return null;
  const base = a.trip === 'return' ? ap.ret : ap.oneWay;
  if (!base) return null;
  const stops = (a.stops || []).filter((s) => s.trim()).length;
  return base + stops * extraStop;
}

function cleanFlight(s?: string): string | null {
  const v = (s || '').replace(/\s+/g, '').toUpperCase();
  return v || null;
}

/** The request body for /api/booking/create (same shape as the old form). */
export function buildPayload(a: Answers, honeypot: string): Record<string, unknown> {
  const isFrom = a.direction === 'from';
  const isRet = a.trip === 'return';
  const address = (a.address || '').trim();
  const airport = a.airport || null;
  const bags = a.bags || 0;
  return {
    journey_type: isFrom ? 'From Airport' : 'To Airport',
    pickup_location: isFrom ? airport : address,
    airport,
    flight_number: isFrom ? cleanFlight(a.flight) : null,
    dropoff_address: isFrom ? address : airport,
    travel_date: a.date || null,
    travel_time: a.time || null,
    passengers: a.passengers || 1,
    luggage: bags > 0 ? `${bags} piece${bags !== 1 ? 's' : ''}` : null,
    return_journey: isRet,
    return_pickup: isRet ? (isFrom ? address : airport) : null,
    return_airport: isRet ? airport : null,
    return_flight: isRet && !isFrom ? cleanFlight(a.retFlight) : null,
    return_date: isRet ? (a.retDate || null) : null,
    return_time: isRet ? (a.retTime || null) : null,
    return_destination: isRet ? (isFrom ? airport : address) : null,
    customer_name: (a.name || '').trim(),
    customer_phone: (a.phone || '').trim(),
    customer_email: (a.email || '').trim() || null,
    additional_stops: (a.stops || []).map((s) => s.trim()).filter(Boolean),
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
  return /^[A-Za-z0-9]{2,3}\d{1,5}[A-Za-z]?$/.test(v) ? null : 'Please enter your flight number, for example EZY2145.';
}
