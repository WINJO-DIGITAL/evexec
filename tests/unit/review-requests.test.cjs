'use strict';

// Google review requests: the real /api/reminders/trigger handler, with the
// database, Resend and the Operator app's push route replaced by a fake.

const test = require('node:test');
const assert = require('node:assert/strict');

process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-unit';
process.env.SUPABASE_URL = 'https://db.test';
process.env.RESEND_API_KEY = 're_unit';
process.env.CRON_SECRET = 'cron-unit';
process.env.OPERATOR_APP_URL = 'https://operator.test';
delete process.env.VAPID_PUBLIC_KEY;
delete process.env.VAPID_PRIVATE_KEY;

const EV = '00000000-0000-0000-0000-000000000001';
const OTHER = '00000000-0000-0000-0000-000000000002';
const LINK = 'https://g.page/r/CVPMqDntIQ3xEAE/review';

function uk(offsetDays) {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date()).reduce((a, x) => { a[x.type] = x.value; return a; }, {});
  return new Date(Date.UTC(+p.year, +p.month - 1, +p.day + offsetDays)).toISOString().slice(0, 10);
}

let db; let emails; let pushes; let down;
function job(id, extra) {
  return {
    id, tenant_id: EV, ref: `EVX-${id.toUpperCase()}`, status: 'Completed', customer_name: 'Jane Customer',
    customer_email: `${id}@example.test`, customer_phone: null, pickup_location: 'Lytham St Annes', airport: 'Manchester Airport',
    travel_date: uk(-1), travel_time: '10:00', payment_status: 'Paid', payment_method: 'Card', ...extra,
  };
}
function reset(bookings) {
  db = { bookings, notification_log: [], operator_sms_tasks: [], notification_queue: [] };
  emails = []; pushes = []; down = {};
}
const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });
const list = (v) => v.replace(/^in\.\(|\)$/g, '').split(',').map((x) => x.replace(/^"|"$/g, ''));

global.fetch = async (url, opts = {}) => {
  const u = new URL(url); const method = (opts.method || 'GET').toUpperCase();
  if (u.host === 'api.resend.com') {
    if (down.email) return json({ message: 'down' }, 500);
    emails.push(JSON.parse(opts.body)); return json({ id: 'em' });
  }
  if (u.host === 'operator.test') { pushes.push(JSON.parse(opts.body).notification); return json({}); }
  assert.equal(u.host, 'db.test', `unexpected request to ${url}`);
  const table = u.pathname.replace('/rest/v1/', ''); const q = u.searchParams; const body = opts.body ? JSON.parse(opts.body) : null;
  if (table === 'tenants') return json([{ id: EV, name: 'EV Exec', brand: {} }, { id: OTHER, name: 'Coastal Cars', brand: {} }]);
  if (table === 'push_config') return json([{ webhook_secret: 's' }]);
  if (table === 'drivers') return json([]);
  if (table === 'bookings') {
    if (q.get('status') !== 'eq.Completed') return json([]); // the reminders' own look-ups
    if (down.bookings) return json({}, 500);
    const [from, to] = q.getAll('travel_date');
    return json(db.bookings.filter((b) => b.status === 'Completed' && b.travel_date >= from.slice(4) && b.travel_date < to.slice(3)));
  }
  if (table === 'notification_log' && method === 'GET') {
    if (down.logRead) return json({}, 500);
    if (!q.get('recipient')) return json([]);
    return json(db.notification_log.filter((r) => `eq.${r.type}` === q.get('type') && list(q.get('recipient')).includes(r.recipient)));
  }
  if (table === 'notification_log') { if (down.logWrite) return json({}, 500); db.notification_log.push(...[].concat(body)); return json(null, 201); }
  if (table === 'operator_sms_tasks') {
    if (down.tasks) return json({}, 400);
    if (db.operator_sms_tasks.some((t) => t.booking_id === body.booking_id && t.kind === body.kind)) return json([], 201);
    db.operator_sms_tasks.push(body); return json([{ id: 't' }], 201);
  }
  if (table === 'notification_queue') { db.notification_queue.push(body); return json([{ id: 'q' }], 201); }
  throw new Error(`unexpected ${method} ${url}`);
};

const handler = require('../../api/reminders/trigger.js');
const { phoneKey } = require('../../lib/reviewRequests');
async function run() {
  const res = { statusCode: 0, body: '', setHeader() {}, end(b) { this.body = b; } };
  await handler({ headers: { authorization: 'Bearer cron-unit' } }, res);
  assert.equal(res.statusCode, 200, res.body);
  return JSON.parse(res.body).reviews;
}
const asked = () => emails.map((e) => [].concat(e.to)[0]).sort();

test('the day after: a customer with an email is emailed the review link, and not texted as well', async () => {
  reset([job('a', { customer_phone: '07700900001' })]);
  assert.deepEqual(await run(), { emails: 1, texts: 0, failed: 0 });
  assert.equal(emails[0].subject, 'How was your journey with EV Exec?');
  assert.ok(emails[0].html.includes(LINK));
  assert.equal(db.operator_sms_tasks.length, 0);
});

test('no email: the office gets a ready-written text and a push', async () => {
  reset([job('a', { customer_email: null, customer_phone: '07700 900001' })]);
  assert.deepEqual(await run(), { emails: 0, texts: 1, failed: 0 });
  const [t] = db.operator_sms_tasks;
  assert.equal(t.kind, 'review');
  assert.equal(t.status, 'pending');
  assert.equal(t.message, `Hi Jane, thank you for travelling with EV Exec.\n\nIf you have a minute, would you leave us an honest Google review?\n${LINK}\n\nWe only ask once. Thank you, EV Exec`);
  assert.equal(pushes[0].title, 'Review request to send');
});

test('only finished journeys, from yesterday back to a week ago', async () => {
  reset([
    job('today', { travel_date: uk(0) }), job('week', { travel_date: uk(-7) }), job('old', { travel_date: uk(-8) }),
    job('noshow', { status: 'No Show' }), job('cancelled', { status: 'Cancelled' }), job('booked', { status: 'Dispatched' }),
  ]);
  await run();
  assert.deepEqual(asked(), ['week@example.test']);
});

test('out and back: asked once, only after the return journey', async () => {
  const out = job('out', { customer_email: 'x@example.test', return_journey: true, return_date: uk(3) });
  reset([out]);
  assert.equal((await run()).emails, 0, 'still away');
  reset([{ ...out, return_date: uk(0) }]);
  assert.equal((await run()).emails, 0, 'travelling back today');
  reset([{ ...out, travel_date: uk(-4), return_date: uk(-1) }, job('leg', { customer_email: 'x@example.test', notes: 'Return leg created automatically from return booking.' })]);
  assert.equal((await run()).emails, 1);
  assert.equal(db.notification_log[0].booking_id, 'leg');
});

test('each person is asked once, ever: next day, next booking, by phone or by email', async () => {
  reset([job('a', { customer_email: 'Jane@Example.test', customer_phone: '+44 7700 900001' })]);
  await run();
  await run();
  assert.equal(emails.length, 1, 'not again the next day');
  db.bookings = [job('b', { customer_email: 'jane@example.test' })];
  await run();
  db.bookings = [job('c', { customer_email: null, customer_phone: '07700900001' })];
  await run();
  assert.equal(emails.length, 1);
  assert.equal(db.operator_sms_tasks.length, 0, 'same person on a phone-only booking');
});

test('one phone however it is typed', () => {
  for (const p of ['07700900001', '07700 900 001', '+447700900001', '+44 (0)7700 900001', '00447700900001']) assert.equal(phoneKey(p), '07700900001', p);
  assert.equal(phoneKey(''), '');
});

test('another business with no review link asks nobody', async () => {
  reset([job('c', { tenant_id: OTHER })]);
  assert.deepEqual(await run(), { emails: 0, texts: 0, failed: 0 });
});

test('if it cannot check who was asked, nobody is asked, and reminders still finish', async () => {
  reset([job('a')]); down.logRead = true;
  assert.equal(await run(), null);
  reset([job('a')]); down.bookings = true;
  assert.equal(await run(), null);
  assert.equal(emails.length, 0);
});

test('if the request cannot be recorded, the email is not sent', async () => {
  reset([job('a')]); down.logWrite = true;
  assert.deepEqual(await run(), { emails: 0, texts: 0, failed: 1 });
  assert.equal(emails.length, 0);
});

test('one failure does not stop the others; a refused email is queued to try again', async () => {
  reset([job('p', { customer_email: null, customer_phone: '07700900002' }), job('q')]);
  down.tasks = true;
  assert.deepEqual(await run(), { emails: 1, texts: 0, failed: 1 });
  down.tasks = false;
  assert.equal((await run()).texts, 1, 'the text is tried again the next day');
  reset([job('a')]); down.email = true;
  await run();
  assert.equal(db.notification_queue.length, 1);
  assert.equal(db.notification_queue[0].meta.label, 'review_request');
});
