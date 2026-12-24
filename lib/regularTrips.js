'use strict';

// Faster booking for returning customers: their regular trips and usual
// address, worked out from the bookings they already have. Nothing is stored.
// Used by GET /api/account/journeys (My Account) and
// GET /api/account/booking-prefill (the booking form, /book).

const { getStops, isReturnLeg } = require('./format');

const MAX_TRIPS = 3;
const MAX_PASSENGERS = 4; // one car: src/chat-booking/config.ts
const MAX_BAGS = 5;

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
/** The same address typed slightly differently (capitals, commas, "UK") is one address. */
const addressKey = (s) => clean(s).toLowerCase().replace(/,?\s*(united kingdom|uk|england)\s*$/, '').replace(/[^a-z0-9]/g, '');

function wentWrong(b) {
  return /cancel|reject|no.?show/i.test(b.status || '') || b.operator_response === 'rejected';
}

/** A past booking as the booking form's answers, or null when the form cannot make it (not an airport trip). */
function asTrip(b) {
  const type = String(b.journey_type || '').toLowerCase();
  const from = type.includes('from airport');
  if (!from && !type.includes('to airport')) return null;
  let airport = clean(b.airport);
  const address = clean(from ? b.dropoff_address : b.pickup_location);
  if (!airport || address.length < 4 || addressKey(address) === addressKey(airport)) return null;
  if (!/airport/i.test(airport)) airport += ' Airport';
  // Trips made before there was a choice were in the electric cars.
  const vehicle = b.vehicle_class === 'standard' ? 'standard' : 'executive';
  const [maxPeople, maxBags] = vehicle === 'standard' ? [16, 30] : [MAX_PASSENGERS, MAX_BAGS];
  const people = Number(b.passengers);
  const cases = String(b.luggage || '').match(/\d+/);
  // The form saves "no suitcases" as empty; on an office booking empty means nobody asked.
  const bags = cases ? Number(cases[0]) : (b.luggage || b.source === 'operator' ? null : 0);
  return {
    id: b.id,
    direction: from ? 'from' : 'to',
    trip: b.return_journey ? 'return' : 'oneway',
    airport,
    address,
    vehicle,
    passengers: people >= 1 && people <= maxPeople ? people : null,
    bags: bags != null && bags <= maxBags ? bags : null,
    stops: getStops(b).map(clean).filter(Boolean).slice(0, 5),
  };
}

const recent = (b) => `${b.travel_date || ''} ${b.created_at || ''}`;

/** The customer's trips, most booked first and then most recent. Each keeps the details of its latest booking. */
function regularTrips(bookings, limit = MAX_TRIPS) {
  const groups = new Map();
  for (const b of [...bookings].sort((x, y) => recent(y).localeCompare(recent(x)))) {
    if (isReturnLeg(b) || wentWrong(b)) continue;
    const t = asTrip(b);
    if (!t) continue;
    const key = [t.direction, t.trip, t.airport.toLowerCase(), addressKey(t.address)].join('|');
    const g = groups.get(key);
    if (g) g.times += 1; else groups.set(key, { ...t, times: 1 });
  }
  return [...groups.values()].sort((a, b) => b.times - a.times).slice(0, limit);
}

/** The address to fill in: the one saved as Home, else the only saved one, else the one they use most. */
function usualAddress(saved, bookings) {
  const home = saved.find((s) => /^(my )?home$/i.test(clean(s.label)));
  if (home) return home.address;
  if (saved.length === 1) return saved[0].address;
  const count = new Map();
  for (const t of regularTrips(bookings, Infinity)) {
    const k = addressKey(t.address);
    const e = count.get(k) || { address: t.address, times: 0 };
    e.times += t.times;
    count.set(k, e);
  }
  const top = [...count.values()].sort((a, b) => b.times - a.times)[0];
  return top ? top.address : (saved[0] ? saved[0].address : null);
}

module.exports = { regularTrips, usualAddress, asTrip, addressKey };
