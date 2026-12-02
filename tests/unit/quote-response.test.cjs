'use strict';
// Customer's yes / no reply to a quoted price. Database and push are faked.
// Run: npm run test:unit

const test = require('node:test');
const assert = require('node:assert/strict');

const TOKEN = '6f1c2b7e-9a3d-4e5f-8a1b-2c3d4e5f6a7b';
const rows = {};
const bookings = [];
let insertFails = false;
let pushed = [];
const supabasePath = require.resolve('../../lib/supabase');
const pushPath = require.resolve('../../lib/push');
require.cache[supabasePath] = { id: supabasePath, filename: supabasePath, loaded: true, exports: {
  dbFindOne: async (table, f) => {
    if (table === 'bookings') return bookings.find((b) => b.quote_request_id === f.quote_request_id) || null;
    return (table === 'quote_requests' && rows[f.quote_token]) || null;
  },
  dbInsert: async (table, data) => {
    if (table !== 'bookings') throw new Error('unexpected insert into ' + table);
    if (insertFails) throw new Error('DB insert failed: simulated');
    const row = { id: 'b' + (bookings.length + 1), ...data };
    bookings.push(row);
    return row;
  },
  dbUpdateMatching: async (table, filter, data) => {
    if (/^id=eq\./.test(filter)) {
      const id = decodeURIComponent(filter.slice(6));
      const row = Object.values(rows).find((x) => x.id === id);
      if (row) Object.assign(row, data);
      return row ? [row] : [];
    }
    const token = /quote_token=eq\.([^&]+)/.exec(filter)[1];
    const row = rows[token];
    if (!row || row.customer_response) return [];
    Object.assign(row, data);
    return [row];
  },
} };
require.cache[pushPath] = { id: pushPath, filename: pushPath, loaded: true, exports: {
  sendPushToOperatorDevices: async (...a) => { pushed.push(a); },
} };

const notifyPath = require.resolve('../../lib/notify');
let confirmed = [];
let confirmFails = false;
require.cache[notifyPath] = { id: notifyPath, filename: notifyPath, loaded: true, exports: {
  sendBookingConfirmed: async (b) => { if (confirmFails) throw new Error('email outage'); confirmed.push(b); return { textQueued: null }; },
} };

const Q = require('../../lib/quoteResponse');
const { handle } = Q;

function fakeRes() {
  return { statusCode: 200, headers: {}, body: '', setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = b || ''; } };
}
function reset() {
  for (const k of Object.keys(rows)) delete rows[k];
  bookings.length = 0;
  confirmed = [];
  confirmFails = false;
  insertFails = false;
  rows[TOKEN] = {
    id: 'q1', tenant_id: '00000000-0000-0000-0000-000000000001', customer_name: 'Sam', airport: 'Manchester Airport',
    pickup_location: 'Kirkham', destination: 'Kirkham', pickup_date: '2026-12-08', pickup_time: '18:30:00',
    passengers: 2, return_required: false, quoted_price: 170, customer_response: null, responded_at: null,
  };
  pushed = [];
}

test('GET shows the quote and changes nothing', async () => {
  reset();
  const res = fakeRes();
  await handle({ method: 'GET', query: { t: TOKEN, r: 'yes' } }, res);
  assert.equal(res.statusCode, 200);
  assert.match(res.body, /Confirm you would like to go ahead/);
  assert.match(res.body, /£170/);
  assert.match(res.body, /08\/12\/2026 at 18:30/, 'DD/MM/YYYY and 24-hour time');
  assert.equal(rows[TOKEN].customer_response, null, 'GET must not record a reply');
  assert.equal(pushed.length, 0);
});

test('POST records a yes once and tells the office', async () => {
  reset();
  const first = fakeRes();
  await handle({ method: 'POST', query: { t: TOKEN, r: 'yes' } }, first);
  assert.match(first.body, /Thank you/);
  assert.equal(rows[TOKEN].customer_response, 'yes');
  assert.ok(rows[TOKEN].responded_at);
  assert.equal(pushed.length, 1, 'office is pushed once');
  assert.equal(pushed[0][3], 'quote-reply-q1');
});

test('a second tap cannot change the first answer', async () => {
  reset();
  await handle({ method: 'POST', query: { t: TOKEN, r: 'yes' } }, fakeRes());
  const again = fakeRes();
  await handle({ method: 'POST', query: { t: TOKEN, r: 'no' } }, again);
  assert.match(again.body, /already replied/);
  assert.equal(rows[TOKEN].customer_response, 'yes');
  assert.equal(pushed.length, 1);
});

test('GET after a reply shows it was already answered', async () => {
  reset();
  await handle({ method: 'POST', query: { t: TOKEN, r: 'no' } }, fakeRes());
  const res = fakeRes();
  await handle({ method: 'GET', query: { t: TOKEN, r: 'yes' } }, res);
  assert.match(res.body, /You told us no thank you/);
});

test('an unknown or malformed token gets a not-valid page, not a reply', async () => {
  reset();
  const bad = fakeRes();
  await handle({ method: 'POST', query: { t: 'not-a-token', r: 'yes' } }, bad);
  assert.equal(bad.statusCode, 404);
  const unknown = fakeRes();
  await handle({ method: 'POST', query: { t: '00000000-0000-4000-8000-000000000000', r: 'yes' } }, unknown);
  assert.equal(unknown.statusCode, 404);
  assert.equal(pushed.length, 0);
});

test('only yes or no is accepted', async () => {
  reset();
  const res = fakeRes();
  await handle({ method: 'POST', query: { t: TOKEN, r: 'maybe' } }, res);
  assert.equal(res.statusCode, 400);
  assert.equal(rows[TOKEN].customer_response, null);
});

test('return trips show the return date and time', () => {
  const lines = Q.summary({ airport: 'Manchester Airport', destination: 'Kirkham', pickup_date: '2026-12-08', pickup_time: '09:00', return_required: true, return_date: '2026-12-10', return_time: '17:45', passengers: 1 });
  assert.ok(lines.includes('Return 10/12/2026 at 17:45'));
  assert.ok(lines.includes('1 passenger'));
});

test('a yes creates one booking from the quote and marks the quote converted', async () => {
  reset();
  await handle({ method: 'POST', query: { t: TOKEN, r: 'yes' } }, fakeRes());
  assert.equal(bookings.length, 1);
  const b = bookings[0];
  assert.equal(b.quote_request_id, 'q1');
  assert.equal(b.source, 'operator');
  assert.equal(b.operator_response, 'accepted');
  assert.equal(b.status, 'Unassigned');
  assert.equal(b.payment_status, 'Unpaid');
  assert.equal(b.quoted_price, 170);
  assert.equal(b.travel_time, '18:30');
  assert.equal(b.customer_name, 'Sam');
  assert.equal(rows[TOKEN].status, 'converted');
});

test('a no creates no booking', async () => {
  reset();
  await handle({ method: 'POST', query: { t: TOKEN, r: 'no' } }, fakeRes());
  assert.equal(bookings.length, 0);
  assert.notEqual(rows[TOKEN].status, 'converted');
});

test('a repeated yes never creates a second booking', async () => {
  reset();
  await handle({ method: 'POST', query: { t: TOKEN, r: 'yes' } }, fakeRes());
  await handle({ method: 'POST', query: { t: TOKEN, r: 'yes' } }, fakeRes());
  assert.equal(bookings.length, 1);
});

test('if the booking cannot be saved, the yes is kept and the quote stays open for the office', async () => {
  reset();
  insertFails = true;
  const res = fakeRes();
  await handle({ method: 'POST', query: { t: TOKEN, r: 'yes' } }, res);
  assert.match(res.body, /Thank you/, 'customer still sees the thank-you');
  assert.equal(rows[TOKEN].customer_response, 'yes');
  assert.notEqual(rows[TOKEN].status, 'converted', 'quote stays open so Create Booking remains available');
  assert.equal(bookings.length, 0);
});

test('a yes sends the customer confirmation with the payment link, once', async () => {
  reset();
  await handle({ method: 'POST', query: { t: TOKEN, r: 'yes' } }, fakeRes());
  assert.equal(confirmed.length, 1);
  assert.equal(confirmed[0].id, bookings[0].id);
  await handle({ method: 'POST', query: { t: TOKEN, r: 'yes' } }, fakeRes());
  assert.equal(confirmed.length, 1, 'a repeat tap sends nothing more');
});

test('a failed confirmation does not undo the booking', async () => {
  reset();
  confirmFails = true;
  await handle({ method: 'POST', query: { t: TOKEN, r: 'yes' } }, fakeRes());
  assert.equal(bookings.length, 1);
  assert.equal(rows[TOKEN].status, 'converted');
});

test('the booking carries the quote\'s passengers and bags, not the defaults', async () => {
  reset();
  rows[TOKEN].passengers = 3;
  rows[TOKEN].luggage = '2 bags';
  await handle({ method: 'POST', query: { t: TOKEN, r: 'yes' } }, fakeRes());
  assert.equal(bookings[0].passengers, 3);
  assert.equal(bookings[0].luggage, '2');
});

test('bag text that is not a plain count is kept as typed', () => {
  assert.equal(Q.luggageFromQuote('2 large + golf clubs'), '2 large + golf clubs');
  assert.equal(Q.luggageFromQuote('3'), '3');
  assert.equal(Q.luggageFromQuote(null), '');
});
