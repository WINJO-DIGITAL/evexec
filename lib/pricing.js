'use strict';

// Each operator's fixed prices live in tenants.pricing (set in the Operator
// app, Settings → Prices). This site is EV Exec's, so it reads EV Exec's row.
//
// getPrice()/lookupPrice() in lib/format.js are synchronous and used all over
// (emails, payments, the operator accept page), so every API handler that can
// price something calls `await refreshPricing()` first. That loads the row at
// most once a minute per server instance. If the database can't be reached or
// the row has no prices, the built-in list (FALLBACK, today's prices) is used,
// so pricing never fails because of this lookup. That list is EV Exec's own: it
// is used only for EV Exec's business. Any other business with no prices set
// gets an empty list (no price available, "please contact us"), never EV Exec's.

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://yoltkmhtxwluqxxpewbl.supabase.co';
const DEFAULT_TENANT_ID = '00000000-0000-0000-0000-000000000001';
const TENANT_ID = process.env.TENANT_ID || DEFAULT_TENANT_ID;
const TTL_MS = 60 * 1000;

const FALLBACK = {
  airports: [
    { name: 'Manchester Airport', code: 'MAN', oneWay: 90, ret: 170 },
    { name: 'Liverpool Airport', code: 'LPL', oneWay: 95, ret: 180 },
    { name: 'Leeds Bradford Airport', code: 'LBA', oneWay: 135, ret: 270 },
    { name: 'Birmingham Airport', code: 'BHX', oneWay: 215, ret: 430 },
    { name: 'Newcastle Airport', code: 'NCL', oneWay: 250, ret: 500 },
  ],
  extraStop: 5,
};

// Two vehicle categories. EV Executive uses the list above (tenants.pricing).
// Standard, the lower-priced car, has its own list in tenants.standard_pricing
// (Operator app, Settings → Prices) and there is no built-in list for it: with
// nothing entered, or switched off, it is simply not offered.
const CLASS_LABELS = { executive: 'EV Executive', standard: 'Standard' };

const EMPTY = { airports: [], extraStop: 0 };
// What to use when the business has no usable prices of its own.
const builtInFor = (id) => (id === DEFAULT_TENANT_ID ? FALLBACK : EMPTY);

// Every business's prices, loaded together (the tenants table is small), keyed by tenant id.
let byTenant = new Map();
let standardByTenant = new Map();
// False until the database has the vehicle_class fields, so the site keeps
// working whichever goes live first, the code or the migration.
let classesReady = false;
let loadedAt = 0;
let inflight = null;

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** tenants.pricing (snake_case, as stored) → { airports: [{name, code, oneWay, ret}], extraStop }, or null if unusable. */
function fromRow(pricing) {
  if (!pricing || !Array.isArray(pricing.airports)) return null;
  const airports = pricing.airports
    .map((a) => ({ name: String(a && a.name || '').trim(), code: a && a.code || null, oneWay: num(a && a.one_way), ret: num(a && a.return_fare) }))
    .filter((a) => a.name && a.oneWay != null && a.ret != null);
  if (!airports.length) return null;
  return { airports, extraStop: num(pricing.extra_stop) ?? 0 };
}

/** tenants.standard_pricing as stored → { enabled, car, large, airports }, or null if there is none. */
function standardFromRow(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.airports)) return null;
  const size = (v) => (v && num(v.passengers) >= 1 && num(v.bags) != null ? { passengers: v.passengers, bags: v.bags } : null);
  const fare = (v) => (num(v) > 0 ? v : null);
  const car = size(raw.car);
  const large = size(raw.large);
  const airports = raw.airports
    .map((a) => ({
      name: String(a && a.name || '').trim(),
      oneWay: fare(a && a.one_way), ret: fare(a && a.return_fare),
      largeOneWay: large ? fare(a && a.large_one_way) : null, largeRet: large ? fare(a && a.large_return_fare) : null,
    }))
    .filter((a) => a.name);
  return { enabled: raw.enabled === true && Boolean(car), car, large, airports };
}

async function fetchPricing() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return null;
  const get = (cols) => fetch(`${SUPABASE_URL}/rest/v1/tenants?select=${cols}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  let res = await get('id,pricing,standard_pricing');
  let ready = res.ok;
  // 400: the standard_pricing column is not there yet.
  if (res.status === 400) { res = await get('id,pricing'); ready = false; }
  if (!res.ok) throw new Error(`pricing lookup ${res.status}`);
  const rows = await res.json();
  if (!Array.isArray(rows)) return null;
  const map = new Map();
  const std = new Map();
  for (const r of rows) {
    const p = fromRow(r && r.pricing); if (p) map.set(r.id, p);
    const s = standardFromRow(r && r.standard_pricing); if (s) std.set(r.id, s);
  }
  return { map, std, ready };
}

/** Load every business's prices if the copy in memory is over a minute old. Never throws. */
async function refreshPricing({ force = false } = {}) {
  if (!force && Date.now() - loadedAt < TTL_MS) return;
  if (!inflight) {
    inflight = fetchPricing()
      .then((m) => { if (m) { byTenant = m.map; standardByTenant = m.std; classesReady = m.ready; } })
      .catch((err) => { console.warn('[pricing] using built-in prices:', err.message); })
      .finally(() => { loadedAt = Date.now(); inflight = null; });
  }
  await inflight;
}

/** A business's prices (no id: this deployment's own business). A business with none set gets an empty list, never another's. */
function currentPricing(tenantId) {
  const id = tenantId || TENANT_ID;
  return byTenant.get(id) || builtInFor(id);
}

function findAirport(name, tenantId) {
  const s = String(name || '').trim().toLowerCase();
  if (!s) return null;
  return currentPricing(tenantId).airports.find((a) => a.name.toLowerCase() === s) || null;
}

/** Standard's prices and sizes for a business, or null when it is not on offer. */
function currentStandard(tenantId) {
  const s = classesReady ? standardByTenant.get(tenantId || TENANT_ID) : null;
  return s && s.enabled ? s : null;
}

/** Whether the database has the vehicle class fields yet. */
const vehicleClassesReady = () => classesReady;

/** 'executive', 'standard', or null for anything else (bookings made before the choice existed). */
const vehicleClass = (v) => (v === 'executive' || v === 'standard' ? v : null);
const classLabel = (v) => CLASS_LABELS[v] || null;

/** Suitcases as a number: "3 pieces" → 3, blank → 0. */
const bagCount = (v) => { const m = String(v == null ? '' : v).match(/\d+/); return m ? Number(m[0]) : 0; };

/**
 * Standard's fare for a journey, from the size of car the party needs.
 * Returns { price, size } or { price: null, reason }: 'off' (not offered),
 * 'size' (party too big), 'airport' (no price for this journey) or 'unlisted'
 * (not on any price list, so the office quotes it, as for EV Executive).
 */
function standardFare({ airport, isReturn, passengers, luggage }, tenantId, { evenIfOff = false } = {}) {
  const s = evenIfOff ? standardByTenant.get(tenantId || TENANT_ID) : currentStandard(tenantId);
  if (!s || !s.car) return { price: null, reason: 'off' };
  const pax = Number(passengers) || 1;
  const bags = bagCount(luggage);
  const fits = (z) => Boolean(z) && pax <= z.passengers && bags <= z.bags;
  const size = fits(s.car) ? 'car' : fits(s.large) ? 'large' : null;
  if (!size) return { price: null, reason: 'size' };
  const key = String(airport || '').trim().toLowerCase();
  const row = s.airports.find((a) => a.name.toLowerCase() === key);
  const price = row ? (size === 'large' ? (isReturn ? row.largeRet : row.largeOneWay) : (isReturn ? row.ret : row.oneWay)) : null;
  if (price != null) return { price, size };
  return { price: null, reason: row || findAirport(airport, tenantId) ? 'airport' : 'unlisted', size };
}

// Test hooks.
function _setStandard(raw, tenantId) {
  classesReady = true;
  const s = standardFromRow(raw);
  if (s) standardByTenant.set(tenantId || TENANT_ID, s); else standardByTenant.delete(tenantId || TENANT_ID);
}
function _setPricing(p, tenantId) {
  if (p) { byTenant.set(tenantId || TENANT_ID, p); loadedAt = Date.now(); }
  else if (tenantId) { byTenant.delete(tenantId); }
  else { byTenant = new Map(); standardByTenant = new Map(); classesReady = false; loadedAt = 0; }
}

module.exports = {
  refreshPricing, currentPricing, findAirport, fromRow, FALLBACK, _setPricing,
  currentStandard, standardFromRow, standardFare, vehicleClassesReady, vehicleClass, classLabel, _setStandard,
};
