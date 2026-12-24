'use strict';

// Per-operator prices (tenants.pricing) on the website: loading, caching,
// fallback, and that getPrice/lookupPrice and /api/config use them.
// Run: npm run test:unit

const test = require('node:test');
const assert = require('node:assert/strict');

process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-unit';
process.env.SUPABASE_URL = 'https://db.test';

const pricing = require('../../lib/pricing');
const { lookupPrice, getPrice } = require('../../lib/format');

const EV = '00000000-0000-0000-0000-000000000001';
const ROW = {
  airports: [
    { name: 'Manchester Airport', code: 'MAN', one_way: 99, return_fare: 180 },
    { name: 'Preston Station', one_way: 40, return_fare: 75 },
  ],
  extra_stop: 7,
};

function fakeFetch(handler) {
  const calls = [];
  global.fetch = async (url, opts) => { calls.push(String(url)); return handler(String(url), opts); };
  return calls;
}
const ok = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });

test.afterEach(() => { pricing._setPricing(null); delete global.fetch; });

test('built-in prices are used until the operator list is loaded', () => {
  assert.equal(lookupPrice('Manchester Airport', false), 90);
  assert.equal(lookupPrice('Manchester Airport', true), 170);
  assert.equal(lookupPrice('Nowhere', false), null);
});

test('loads the operator prices and uses them everywhere', async () => {
  const calls = fakeFetch(() => ok([{ id: EV, pricing: ROW }]));
  await pricing.refreshPricing({ force: true });
  assert.match(calls[0], /\/rest\/v1\/tenants\?select=id,pricing/);
  assert.equal(lookupPrice('Manchester Airport', false), 99);
  assert.equal(lookupPrice('manchester airport', true), 180);
  assert.equal(lookupPrice('Preston Station', false), 40);
  assert.equal(lookupPrice('Liverpool Airport', false), null, 'an airport the operator removed has no fixed price');
  assert.equal(getPrice({ airport: 'Manchester Airport', return_journey: true }), 180);
  assert.equal(getPrice({ airport: 'Manchester Airport', quoted_price: '85' }), 85, 'a stored price always wins');
  assert.equal(pricing.currentPricing().extraStop, 7);
});

test('loads at most once a minute', async () => {
  const calls = fakeFetch(() => ok([{ id: EV, pricing: ROW }]));
  await pricing.refreshPricing({ force: true });
  await pricing.refreshPricing();
  await pricing.refreshPricing();
  assert.equal(calls.length, 1);
});

test('falls back to the built-in list when the database fails or has no prices', async () => {
  fakeFetch(() => ({ ok: false, status: 500, json: async () => ({}), text: async () => 'down' }));
  await pricing.refreshPricing({ force: true });
  assert.equal(lookupPrice('Manchester Airport', false), 90);

  fakeFetch(() => ok([{ id: EV, pricing: null }]));
  await pricing.refreshPricing({ force: true });
  assert.equal(lookupPrice('Leeds Bradford Airport', false), 135);

  fakeFetch(() => ok([{ id: EV, pricing: { airports: [{ name: 'Bad', one_way: '90', return_fare: 1 }] } }]));
  await pricing.refreshPricing({ force: true });
  assert.equal(lookupPrice('Manchester Airport', false), 90, 'unusable rows are ignored');
});

test('/api/config gives the booking form the operator prices', async () => {
  fakeFetch(() => ok([{ id: EV, pricing: ROW }]));
  const handler = require('../../api/booking/index.js');
  const res = { headers: {}, statusCode: 0, body: '', setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = b; } };
  await handler({ method: 'GET', url: '/api/config', headers: {} }, res);
  const body = JSON.parse(res.body);
  assert.deepEqual(body.pricing, {
    airports: [{ name: 'Manchester Airport', oneWay: 99, ret: 180 }, { name: 'Preston Station', oneWay: 40, ret: 75 }],
    extraStop: 7,
  });
});

test('a business other than EV Exec never falls back to EV Exec\'s prices', () => {
  const saved = process.env.TENANT_ID;
  process.env.TENANT_ID = 'dddddddd-0000-4000-8000-000000000002';
  const path = require.resolve('../../lib/pricing');
  delete require.cache[path];
  try {
    const other = require('../../lib/pricing');
    assert.deepEqual(other.currentPricing(), { airports: [], extraStop: 0 });
    other._setPricing(null);
    assert.deepEqual(other.currentPricing(), { airports: [], extraStop: 0 }, 'still empty after a failed lookup');
    assert.equal(other.findAirport('Manchester Airport'), null);
    other._setPricing({ airports: [{ name: 'Southport', code: null, oneWay: 40, ret: 70 }], extraStop: 3 });
    assert.equal(other.findAirport('southport').oneWay, 40, 'its own prices still work');
  } finally {
    if (saved === undefined) delete process.env.TENANT_ID; else process.env.TENANT_ID = saved;
    delete require.cache[path];
    require('../../lib/pricing');
  }
});

// ── Standard, the lower-priced vehicle (tenants.standard_pricing) ───────────

const STANDARD = {
  enabled: true, car: { passengers: 4, bags: 3 }, large: { passengers: 7, bags: 7 },
  airports: [{ name: 'Manchester Airport', one_way: 61, return_fare: 111, large_one_way: 101 }, { name: 'Leeds Bradford Airport' }],
};
const fare = (over = {}) => pricing.standardFare({ airport: 'Manchester Airport', isReturn: false, passengers: 2, luggage: '2 pieces', ...over });

test('Standard: priced by destination, one way or return, and the size the party needs', () => {
  pricing._setStandard(STANDARD);
  assert.deepEqual(fare(), { price: 61, size: 'car' });
  assert.deepEqual(fare({ isReturn: true }), { price: 111, size: 'car' });
  assert.deepEqual(fare({ passengers: 5 }), { price: 101, size: 'large' });
  assert.deepEqual(fare({ luggage: '4 pieces' }), { price: 101, size: 'large' }, 'too many cases for the car also needs the larger one');
  assert.equal(fare({ passengers: 5, isReturn: true }).reason, 'airport', 'no larger return price entered: never the smaller car\'s');
  assert.equal(fare({ passengers: 8 }).reason, 'size');
  assert.equal(fare({ airport: 'Leeds Bradford Airport' }).reason, 'airport');
  assert.equal(fare({ airport: 'Liverpool Airport' }).reason, 'airport', 'on the EV Executive list only');
  assert.equal(fare({ airport: 'Glasgow Airport' }).reason, 'unlisted', 'on no list: the office quotes it');
});

test('Standard: off, half filled in or missing means not offered', () => {
  assert.equal(pricing.currentStandard(), null);
  assert.equal(fare().reason, 'off');
  pricing._setStandard({ ...STANDARD, enabled: false });
  assert.equal(pricing.currentStandard(), null);
  pricing._setStandard({ ...STANDARD, car: null });
  assert.equal(pricing.currentStandard(), null);
});

test('a Standard booking never falls back to the EV Executive price', () => {
  const b = { airport: 'Manchester Airport', vehicle_class: 'standard', passengers: 2, luggage: '1 piece' };
  assert.equal(getPrice(b), null, 'nothing entered');
  pricing._setStandard(STANDARD);
  assert.equal(getPrice(b), 61);
  pricing._setStandard({ ...STANDARD, enabled: false });
  assert.equal(getPrice(b), 61, 'switching Standard off does not change bookings already made');
  assert.equal(getPrice({ ...b, vehicle_class: 'executive' }), 90);
  assert.equal(getPrice({ ...b, vehicle_class: null }), 90, 'bookings from before the choice');
});

test('works before the database has the new fields', async () => {
  const calls = fakeFetch((url) => (url.includes('standard_pricing') ? { ok: false, status: 400, json: async () => ({}), text: async () => '' } : ok([{ id: EV, pricing: ROW }])));
  await pricing.refreshPricing({ force: true });
  assert.equal(calls.length, 2);
  assert.equal(lookupPrice('Manchester Airport', false), 99);
  assert.equal(pricing.vehicleClassesReady(), false);
  assert.equal(pricing.currentStandard(), null);
});

test('loads Standard with the other prices', async () => {
  fakeFetch(() => ok([{ id: EV, pricing: ROW, standard_pricing: STANDARD }]));
  await pricing.refreshPricing({ force: true });
  assert.equal(pricing.vehicleClassesReady(), true);
  assert.equal(fare().price, 61);
});
