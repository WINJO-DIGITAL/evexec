'use strict';
// Returning customers: which trips and which address are offered (lib/regularTrips.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { regularTrips, usualAddress, asTrip } = require('../../lib/regularTrips');

let n = 0;
const b = (o = {}) => ({ id: 'b' + (++n), journey_type: 'To Airport', pickup_location: '1 Test Street, Blackpool FY1 1AA', airport: 'Manchester Airport', dropoff_address: 'Manchester Airport',
  travel_date: '2026-05-01', created_at: '2026-04-01', passengers: 2, luggage: '2 pieces', return_journey: false, status: 'Completed', source: 'website', notes: null, ...o });

test('most booked first, the same trip once, with the details of the latest booking', () => {
  const list = regularTrips([
    b({ airport: 'Liverpool Airport', travel_date: '2026-09-01' }),
    b({ travel_date: '2026-03-01', passengers: 1 }),
    b({ travel_date: '2026-06-01', passengers: 4, pickup_location: '1 test street blackpool, FY1 1AA, UK' }),
  ]);
  assert.deepEqual(list.map((t) => [t.airport, t.times, t.passengers]), [['Manchester Airport', 2, 4], ['Liverpool Airport', 1, 2]]);
});

test('one way, return, and the other direction are different trips; three at most', () => {
  const list = regularTrips([b(), b({ return_journey: true }), b({ journey_type: 'From Airport', pickup_location: 'Manchester Airport', dropoff_address: '1 Test Street, Blackpool' }), b({ airport: 'Leeds Bradford Airport' })]);
  assert.equal(list.length, 3);
  assert.equal(regularTrips([b({ journey_type: 'From Airport', pickup_location: 'Manchester Airport', dropoff_address: '5 Other Road' })])[0].address, '5 Other Road');
});

test('return legs, cancelled, declined and non-airport trips are never offered', () => {
  assert.deepEqual(regularTrips([
    b({ notes: 'Return leg created automatically from return booking. Outbound ref: EVX-AAA111' }),
    b({ status: 'Cancelled' }), b({ status: 'No Show' }), b({ operator_response: 'rejected' }),
    b({ journey_type: 'Point to Point' }), b({ journey_type: null }), b({ airport: null }), b({ pickup_location: null }),
  ]), []);
});

test('unknown or too many people and cases are left for the customer to choose', () => {
  assert.equal(asTrip(b({ luggage: null })).bags, 0, 'the form saves no suitcases as empty');
  assert.equal(asTrip(b({ luggage: null, source: 'operator' })).bags, null);
  assert.equal(asTrip(b({ luggage: 'a few' })).bags, null);
  assert.equal(asTrip(b({ luggage: '8 pieces' })).bags, null);
  assert.equal(asTrip(b({ passengers: 7 })).passengers, null);
  assert.deepEqual(asTrip(b({ notes: 'Stop 1: 4 High St\nPlease ring' })).stops, ['4 High St']);
  assert.equal(asTrip(b({ airport: 'Manchester' })).airport, 'Manchester Airport');
});

test('the address filled in: Home, else the only saved one, else the one used most', () => {
  const trips = [b(), b(), b({ pickup_location: '2 Other Road, Preston' })];
  const s = (label, address) => ({ label, address });
  assert.equal(usualAddress([s('Work', 'W'), s(' home ', 'H')], trips), 'H');
  assert.equal(usualAddress([s('Work', 'W')], trips), 'W');
  assert.equal(usualAddress([s('Work', 'W'), s('Mum', 'M')], trips), '1 Test Street, Blackpool FY1 1AA');
  assert.equal(usualAddress([s('Work', 'W'), s('Mum', 'M')], []), 'W');
  assert.equal(usualAddress([], []), null);
});
