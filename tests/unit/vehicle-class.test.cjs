'use strict';

// Choosing EV Executive or Standard: what the booking API stores and refuses,
// what the booking form is told, and what the emails and texts say.
// Run: npm run test:unit

const test = require('node:test');
const assert = require('node:assert/strict');
const site = require('./_siteHarness.cjs');
const pricing = require('../../lib/pricing');
const E = require('../../lib/emailContent');
const { buildOperatorJobOfferSms } = require('../../lib/format');
const { regularTrips } = require('../../lib/regularTrips');
const { createBookingFromQuote } = require('../../lib/quoteResponse');
const handler = require('../../api/booking/index.js');

const EV = '00000000-0000-0000-0000-000000000001';
const PRICES = { airports: [{ name: 'Manchester Airport', code: 'MAN', one_way: 90, return_fare: 170 }, { name: 'Leeds Bradford Airport', one_way: 135, return_fare: 270 }], extra_stop: 5 };
const STANDARD = { enabled: true, car: { passengers: 4, bags: 3 }, large: { passengers: 7, bags: 7 }, airports: [{ name: 'Manchester Airport', one_way: 61, return_fare: 111, large_one_way: 101, large_return_fare: 191 }] };

async function book(over, standard = STANDARD) {
  site.posts.length = 0;
  site.install([{ id: EV, name: 'EV Exec', pricing: PRICES, standard_pricing: standard }]);
  await pricing.refreshPricing({ force: true });
  const r = await site.call(handler, '/api/booking/create', site.bookingBody({ airport: 'Manchester Airport', additional_stops: [], ...over }));
  return { status: r.status, body: JSON.parse(r.body), rows: site.posts.filter((p) => p.table === 'bookings').map((p) => p.body) };
}
test.afterEach(() => pricing._setPricing(null));

test('Standard is stored and charged at its own price, whatever price the form sends', async () => {
  const r = await book({ vehicle_class: 'standard', quoted_price: 1, additional_stops: ['5 Church St'] });
  assert.equal(r.status, 200);
  assert.equal(r.rows[0].vehicle_class, 'standard');
  assert.equal(r.rows[0].quoted_price, 66);
});

test('a larger party in Standard pays the larger vehicle\'s price', async () => {
  assert.equal((await book({ vehicle_class: 'standard', passengers: 6 })).rows[0].quoted_price, 101);
});

test('both legs of a return carry the class; only the outbound is priced', async () => {
  const r = await book({ vehicle_class: 'standard', return_journey: true, return_date: '2099-01-01', return_time: '10:00' });
  assert.deepEqual(r.rows.map((b) => [b.vehicle_class, b.quoted_price]), [['standard', 111], ['standard', 0]]);
});

test('EV Executive keeps the existing price, and is assumed when an older page sends nothing', async () => {
  for (const o of [{ vehicle_class: 'executive' }, {}]) {
    const r = await book(o);
    assert.deepEqual([r.rows[0].vehicle_class, r.rows[0].quoted_price], ['executive', 90]);
  }
});

test('Standard is refused, with a way forward, when it cannot be booked', async () => {
  for (const [o, std, words] of [
    [{ airport: 'Leeds Bradford Airport' }, STANDARD, /not available for that journey.*EV Executive/],
    [{ passengers: 9 }, STANDARD, /more passengers or suitcases/],
    [{}, { ...STANDARD, enabled: false }, /cannot be booked online at the moment.*EV Executive/],
    [{}, null, /cannot be booked online/],
  ]) {
    const r = await book({ vehicle_class: 'standard', ...o }, std);
    assert.equal(r.status, 400);
    assert.match(r.body.error, words);
    assert.equal(r.rows.length, 0);
  }
  assert.equal((await book({ vehicle_class: 'limousine' })).status, 400);
});

test('an airport on no price list is taken as a request with no price, never the other class\'s', async () => {
  const r = await book({ vehicle_class: 'standard', airport: 'Glasgow Airport' });
  assert.deepEqual([r.status, r.rows[0].quoted_price], [200, null]);
});

test('with Standard off nothing about a booking changes', async () => {
  const r = await book({}, null);
  assert.equal('vehicle_class' in r.rows[0], false);
  const c = JSON.parse((await site.call(handler, '/api/config', null, 'GET')).body);
  assert.equal('standard' in c.pricing, false);
});

test('the booking form is told Standard\'s sizes and prices when it is on', async () => {
  await book({});
  const c = JSON.parse((await site.call(handler, '/api/config', null, 'GET')).body);
  assert.deepEqual(c.pricing.standard, { car: { passengers: 4, bags: 3 }, large: { passengers: 7, bags: 7 }, airports: [{ name: 'Manchester Airport', oneWay: 61, ret: 111, largeOneWay: 101, largeRet: 191 }] });
});

const B = { id: 'b1', ref: 'EVX-1', customer_name: 'Sam', customer_phone: '1', airport: 'Manchester Airport', pickup_location: '1 High St', dropoff_address: 'Manchester Airport', journey_type: 'To Airport', travel_date: '2099-01-01', travel_time: '09:00', passengers: 2, quoted_price: 61, payment_status: 'Unpaid', status: 'Unassigned' };

test('emails and the office text name the vehicle, and say nothing for older bookings', () => {
  for (const [cls, name] of [['standard', 'Standard'], ['executive', 'EV Executive']]) {
    const b = { ...B, vehicle_class: cls };
    assert.match(E.requestReceived(b, {}).text, new RegExp(`Vehicle[^\\n]*\\n?[^\\n]*${name}`));
    assert.match(E.staffNewBooking(b, {}).text, new RegExp(name));
    assert.match(buildOperatorJobOfferSms(b, 'a', 'r'), new RegExp(`Vehicle: ${name}`));
  }
  assert.doesNotMatch(E.requestReceived(B, {}).text, /Vehicle/);
  assert.doesNotMatch(buildOperatorJobOfferSms(B, 'a', 'r'), /Vehicle/);
});

test('booking again keeps the vehicle; older trips were electric', () => {
  const past = { ...B, status: 'Completed', luggage: '6 pieces', passengers: 6 };
  assert.deepEqual(regularTrips([{ ...past, vehicle_class: 'standard' }]).map((t) => [t.vehicle, t.passengers, t.bags]), [['standard', 6, 6]]);
  assert.deepEqual(regularTrips([past]).map((t) => [t.vehicle, t.passengers]), [['executive', null]]);
});

test('a quote\'s vehicle is kept on the booking made from it', async () => {
  site.posts.length = 0; site.install([]);
  await createBookingFromQuote({ id: 'q1', tenant_id: EV, customer_name: 'Sam', phone: '1', vehicle_class: 'standard', quoted_price: 70 });
  assert.equal(site.posts.find((p) => p.table === 'bookings').body.vehicle_class, 'standard');
});
