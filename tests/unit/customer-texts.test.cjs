'use strict';
// The layout of the texts the website writes for the office to send: one blank
// line between sections, links on their own line. Run: npm run test:unit
const test = require('node:test');
const assert = require('node:assert/strict');
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
delete process.env.RESEND_API_KEY;
const { textSections } = require('../../lib/textSections');
const { sendBookingConfirmed, sendRejectionNotice } = require('../../lib/notify');

const B = {
  id: 'b1', ref: 'EVX-1', customer_name: 'Jo Smith', customer_phone: '07123456789', journey_type: 'To Airport',
  pickup_location: '1 Test Street, Lytham', dropoff_address: 'Manchester Airport', travel_date: '2099-03-14', travel_time: '09:30:00',
  quoted_price: 90, created_at: '2098-01-01T09:00:00Z',
};

// Runs fn and returns the text it queued for the office.
async function textFrom(fn) {
  const rows = [];
  global.fetch = async (url, opts = {}) => {
    const u = String(url);
    const ok = (b) => ({ ok: true, status: 200, json: async () => b, text: async () => JSON.stringify(b) });
    if (u.includes('/operator_sms_tasks') && opts.method === 'POST') { const r = { id: 't1', ...JSON.parse(opts.body) }; rows.push(r); return ok([r]); }
    return ok([]);
  };
  await fn();
  assert.equal(rows.length, 1);
  return rows[0].message;
}

test('sections: one blank line between, none inside, no gap for anything missing', () => {
  assert.equal(textSections(['Hi', ['Pay:', 'https://x.test'], '', null, [null, ''], ['', 'Bye']]), 'Hi\n\nPay:\nhttps://x.test\n\nBye');
});

test('booking confirmed text', async () => {
  const t = await textFrom(() => sendBookingConfirmed(B));
  assert.equal(t, [
    'Hi Jo, your EV Exec booking EVX-1 is confirmed.', '',
    t.split('\n')[2], '14/03/2099 at 09:30', '',
    'Pay by card or choose cash:', 'https://www.evexec.co.uk/booking?id=b1', '',
    'Free cancellation until 09:30 on 12/03/2099.', 'Terms: www.evexec.co.uk/terms#cancellation', '',
    'Questions? 07721 070370',
  ].join('\n'));
  assert.match(t.split('\n')[2], /Manchester Airport/);
});

test('return booking: both journeys stay together in one section', async () => {
  const t = await textFrom(() => sendBookingConfirmed({ ...B, return_journey: true, return_date: '2099-03-20', return_time: '18:00' }));
  const journey = t.split('\n\n')[1];
  for (const w of ['Outbound: ', 'Return: ', 'Return date: 20/03/2099 at 18:00', 'Outbound date: 14/03/2099 at 09:30']) assert.ok(journey.includes(w), w);
});

test('journey unavailable text', async () => {
  assert.equal(await textFrom(() => sendRejectionNotice(B)), `Hi Jo, unfortunately EV Exec cannot accommodate your requested journey on 14/03/2099 (Ref EVX-1).

We apologise for the inconvenience. No payment has been taken.

Questions? 07721 070370`);
});
