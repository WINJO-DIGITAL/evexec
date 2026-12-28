'use strict';
// My Account: what each trip says the customer can do (pay, cancel, driver, return leg).
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./_siteHarness.cjs');

const EV = '00000000-0000-0000-0000-000000000001';
const USER = { id: 'aaaaaaaa-0000-4000-8000-000000000001', email: 'jo@example.test' };
const DRIVER = 'dddddddd-0000-4000-8000-00000000d001', PARTNER = 'dddddddd-0000-4000-8000-00000000d002';
H.install([{ id: EV, name: 'EV Exec', brand: {}, pricing: null }]);

let bookings = [];
let n = 0;
const make = (over = {}) => ({
  id: `cccccccc-0000-4000-8000-${String(++n).padStart(12, '0')}`, ref: `EVX-T${n}AAA`, tenant_id: EV, user_id: USER.id, customer_email: USER.email,
  journey_type: 'To Airport', pickup_location: '1 Test Street, Blackpool', airport: 'Manchester Airport', dropoff_address: 'Manchester Airport',
  travel_date: H.futureDate(), travel_time: '09:00', status: 'Unassigned', operator_response: 'accepted', payment_status: 'Unpaid',
  quoted_price: 90, created_at: new Date().toISOString(), terms_version: '4', notes: null, source: null, ...over,
});
const base = global.fetch;
const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });
global.fetch = async (url, opts = {}) => {
  const u = String(url), method = (opts.method || 'GET').toUpperCase();
  if (u.includes('/auth/v1/user')) return reply(USER);
  if (u.includes('/rest/v1/bookings') && method === 'GET') return reply(bookings);
  if (u.includes('/rest/v1/drivers')) return reply([
    { id: DRIVER, full_name: 'Sam Driver', vehicle_model: 'Tesla Model Y', vehicle_registration: 'AB12 CDE', kind: 'driver', phone: 'PRIVATE' },
    { id: PARTNER, full_name: 'Example Taxis', vehicle_model: null, vehicle_registration: null, kind: 'partner' }]);
  return base(url, opts);
};
const account = require('../../api/account/index.js');
const { verifyToken } = require('../../lib/token');

async function call(path, method = 'GET', body) {
  return new Promise((resolve, reject) => {
    const { Readable } = require('node:stream');
    const req = Readable.from([Buffer.from(JSON.stringify(body || {}))]);
    Object.assign(req, { url: path, method, headers: { authorization: 'Bearer t', 'content-type': 'application/json' }, query: {} });
    const res = { statusCode: 200, setHeader() {}, end(b) { resolve({ status: this.statusCode, body: JSON.parse(b) }); } };
    Promise.resolve(account(req, res)).catch(reject);
  });
}
async function trip(over) {
  bookings = [make(over)];
  const r = await call('/api/account/journeys');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.journeys[0];
}

test('a confirmed, unpaid trip can be paid', async () => {
  assert.equal((await trip()).can_pay, true);
  assert.equal((await trip({ operator_response: null, source: 'operator' })).can_pay, true, 'made by the office');
});

test('no payment is asked for a request, a paid or invoiced trip, cash, a return leg, or a finished one', async () => {
  for (const over of [{ operator_response: null }, { payment_status: 'Paid' }, { payment_status: 'Invoiced' }, { payment_method: 'Cash' },
    { quoted_price: 0, notes: 'Return leg created automatically from return booking. Outbound ref: EVX-AAA111' },
    { status: 'Completed' }, { status: 'Cancelled' }, { status: 'No Show' }, { operator_response: 'rejected' }]) {
    assert.equal((await trip(over)).can_pay, false, JSON.stringify(over));
  }
});

test('a payment link from the office makes a finished or invoiced trip payable', async () => {
  for (const over of [{ status: 'Completed' }, { payment_status: 'Invoiced' }]) {
    assert.equal((await trip({ payment_method: 'Payment link', ...over })).can_pay, true, JSON.stringify(over));
  }
  assert.equal((await trip({ payment_method: 'Payment link', status: 'Completed', payment_status: 'Paid' })).can_pay, false);
});

test('a website trip gets its own working cancel link and free-cancellation deadline', async () => {
  const j = await trip();
  const q = new URL(j.cancel.url, 'https://site.test').searchParams;
  assert.equal(q.get('id'), j.id);
  assert.equal(verifyToken(j.id, 'cancel', q.get('token')), true);
  assert.match(j.cancel.line, /^Free cancellation until \d{2}:\d{2} on \d{2}\/\d{2}\/\d{4}\.$/);
  assert.equal((await trip({ operator_response: null })).cancel.line, 'Free to cancel until we confirm it.');
});

test('no cancel link for office bookings, return legs, trips on the road or finished trips', async () => {
  for (const over of [{ source: 'operator' }, { notes: 'Return leg created automatically from return booking.' }, { status: 'En Route' },
    { status: 'Arrived' }, { status: 'Completed' }, { status: 'Cancelled' }, { travel_date: '2020-01-01' }]) {
    assert.equal((await trip(over)).cancel, null, JSON.stringify(over));
  }
});

test('the driver is shown by first name and car, only while the trip is still to come, never with a phone number', async () => {
  const j = await trip({ assigned_driver_id: DRIVER });
  assert.deepEqual(j.driver, { name: 'Sam', vehicle: 'Tesla Model Y', registration: 'AB12 CDE' });
  assert.equal((await trip({ assigned_driver_id: PARTNER })).driver.name, 'Example Taxis');
  assert.equal((await trip({ assigned_driver_id: DRIVER, status: 'Completed' })).driver, null);
  assert.equal((await trip()).driver, null);
});

test('return legs point to their outbound trip, stops are listed, and internal fields stay private', async () => {
  const leg = await trip({ notes: 'Return leg created automatically from return booking. Outbound ref: EVX-AAA111', quoted_price: 0 });
  assert.equal(leg.return_leg, true);
  assert.equal(leg.outbound_ref, 'EVX-AAA111');
  const j = await trip({ notes: 'Stop 1: 2 High Street\nOffice: VIP, private remark', driver_notes: 'private' });
  assert.deepEqual(j.stops, ['2 High Street']);
  for (const k of ['notes', 'driver_notes', 'tenant_id', 'terms_version']) assert.equal(k in j, false, k);
  assert.doesNotMatch(JSON.stringify(j), /private|PRIVATE/);
});

test('someone else\'s booking never appears', async () => {
  bookings = [make({ user_id: 'aaaaaaaa-0000-4000-8000-00000000ffff' })];
  assert.deepEqual((await call('/api/account/journeys')).body.journeys, []);
});

test('adding a phone booking asks for the phone number, then says when it does not match', async () => {
  bookings = [make({ user_id: null, customer_email: null, customer_phone: '07000000001' })];
  const ask = await call('/api/account/claim-booking', 'POST', { ref: bookings[0].ref });
  assert.equal(ask.status, 403);
  assert.equal(ask.body.error, 'phone_required');
  assert.match(ask.body.message, /phone number used when booking/);
  assert.match((await call('/api/account/claim-booking', 'POST', { ref: bookings[0].ref, phone: '07000000009' })).body.message, /does not match/);
});

test('the profile no longer says anything about points, and never asks the database for them', async () => {
  const before = global.fetch, seen = [];
  global.fetch = async (url, opts = {}) => {
    seen.push(String(url));
    if (String(url).includes('/rest/v1/profiles')) return reply([{ id: USER.id, full_name: 'Jo', phone: '07000000001', privilege_points: 7 }]);
    return before(url, opts);
  };
  try {
    for (const [method, body] of [['GET'], ['PATCH', { full_name: 'Jo' }]]) {
      const r = await call('/api/account/profile', method, body);
      assert.equal(r.status, 200);
      assert.deepEqual(r.body, { profile: { id: USER.id, full_name: 'Jo', phone: '07000000001' } });
    }
    assert.ok(!seen.some((u) => /points/.test(u)));
    seen.length = 0;
    await call('/api/account/invoices');
    assert.ok(seen.some((u) => u.includes('/rpc/sync_my_invoices')), 'invoices still catch up');
  } finally { global.fetch = before; }
});

test('no page mentions the removed points scheme', () => {
  const fs = require('node:fs'), path = require('node:path'), root = path.join(__dirname, '..', '..');
  for (const f of fs.readdirSync(root).filter((x) => x.endsWith('.html'))) {
    assert.doesNotMatch(fs.readFileSync(path.join(root, f), 'utf8'), /privilege.?points?|loyalty points/i, f);
  }
});

test('the booking form gets this customer\'s regular trips, address and contact details, and only their own trip', async () => {
  const before = global.fetch;
  bookings = [make(), make({ travel_date: '2026-01-10', status: 'Completed' }), make({ tenant_id: '00000000-0000-0000-0000-000000000099', airport: 'Leeds Bradford Airport' }),
    make({ user_id: 'aaaaaaaa-0000-4000-8000-00000000beef', customer_email: 'other@example.test', airport: 'Newcastle Airport' })];
  global.fetch = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('/rest/v1/saved_addresses')) return reply([{ id: 'x', label: 'Home', address: '9 Home Street, Blackpool' }]);
    if (u.includes('/rest/v1/profiles')) return reply([{ full_name: 'Jo Customer', phone: '07000000001' }]);
    return before(url, opts);
  };
  try {
    const r = await call('/api/account/booking-prefill?trip=' + bookings[0].id);
    assert.equal(r.status, 200);
    assert.equal(r.body.address, '9 Home Street, Blackpool');
    assert.equal(r.body.name, 'Jo Customer');
    assert.equal(r.body.phone, '07000000001');
    assert.deepEqual(r.body.regular.map((t) => [t.airport, t.times]), [['Manchester Airport', 2]]);
    assert.equal(r.body.trip.address, '1 Test Street, Blackpool');
    assert.equal((await call('/api/account/booking-prefill?trip=' + bookings[3].id)).body.trip, null, 'not theirs');
    assert.deepEqual((await call('/api/account/journeys')).body.regular.map((t) => t.airport), ['Manchester Airport']);
  } finally { global.fetch = before; }
});
