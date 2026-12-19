// Pure logic of the chat booking (src/chat-booking/logic.ts, dates.ts).
// Compiled on the fly with esbuild so the TypeScript source is what is tested.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const esbuild = require('esbuild');

const out = path.join(__dirname, '..', '.build', 'chat-logic.cjs');
esbuild.buildSync({
  stdin: { contents: "export * from './logic'; export * from './dates';", resolveDir: path.join(__dirname, '..', '..', 'src', 'chat-booking'), loader: 'ts' },
  bundle: true, format: 'cjs', platform: 'node', outfile: out, logLevel: 'silent',
});
const L = require(out);

const AIRPORTS = [
  { name: 'Manchester Airport', oneWay: 90, ret: 170 },
  { name: 'Liverpool Airport', oneWay: 95, ret: 180 },
  { name: 'Other UK Airport', oneWay: null, ret: null },
];

test('stepsFor: one way to the airport has no flight or return steps', () => {
  assert.deepEqual(L.stepsFor({ intent: 'yes', direction: 'to', trip: 'oneway' }),
    ['intent', 'direction', 'trip', 'airport', 'address', 'passengers', 'bags', 'when', 'stops', 'contact', 'summary']);
});

test('stepsFor: return from the airport asks flight and return time, no return flight', () => {
  assert.deepEqual(L.stepsFor({ intent: 'yes', direction: 'from', trip: 'return' }),
    ['intent', 'direction', 'trip', 'airport', 'address', 'flight', 'passengers', 'bags', 'when', 'retWhen', 'stops', 'contact', 'summary']);
});

test('stepsFor: return to the airport asks the return flight (pickup at the airport)', () => {
  const s = L.stepsFor({ intent: 'yes', direction: 'to', trip: 'return' });
  assert.ok(s.includes('retWhen') && s.includes('retFlight') && !s.includes('flight'));
  assert.ok(s.indexOf('retFlight') === s.indexOf('retWhen') + 1);
});

test('stepsFor: "No" ends the flow', () => {
  assert.deepEqual(L.stepsFor({ intent: 'no' }), ['intent']);
  assert.equal(L.nextStep({ intent: 'no' }), null);
});

test('nextStep: first unanswered active step', () => {
  assert.equal(L.nextStep({}), 'intent');
  assert.equal(L.nextStep({ intent: 'yes', direction: 'from', trip: 'oneway', airport: 'Liverpool Airport', address: 'FY1 1AA' }), 'flight');
  assert.equal(L.nextStep({ intent: 'yes', direction: 'to', trip: 'oneway', airport: 'x', address: 'y', passengers: 2, bags: 0, date: '2026-12-20', time: '10:00', stops: [] }), 'contact');
});

test('rewind keeps compatible answers', () => {
  const a = { intent: 'yes', direction: 'from', trip: 'return', airport: 'Liverpool Airport', address: 'FY1 1AA', flight: 'EZY1', passengers: 2, bags: 1, date: '2026-12-20', time: '10:00', retDate: '2026-12-27', retTime: '12:00', stops: [] };
  // Re-answering the direction: the flight number no longer applies.
  const r = L.rewindTo(a, 'direction');
  assert.equal(r.direction, undefined);
  assert.equal(r.flight, undefined);
  assert.equal(r.address, 'FY1 1AA');
  assert.equal(r.passengers, 2);
  // Editing passengers keeps everything else.
  const p = L.rewindTo(a, 'passengers');
  assert.equal(p.passengers, undefined);
  assert.equal(p.flight, 'EZY1');
  assert.equal(p.retDate, '2026-12-27');
  // Editing the outbound date drops the return date/time (it may now be before it).
  const w = L.rewindTo(a, 'when');
  assert.equal(w.date, undefined);
  assert.equal(w.retDate, undefined);
  assert.equal(w.retTime, undefined);
  // Switching to one way: return answers dropped.
  const t = L.rewindTo(a, 'trip');
  assert.equal(t.retDate, undefined);
  assert.equal(t.retFlight, undefined);
});

test('price: list price, return price and extra stops', () => {
  assert.equal(L.priceFor({ airport: 'Manchester Airport', trip: 'oneway' }, AIRPORTS, 5), 90);
  assert.equal(L.priceFor({ airport: 'Manchester Airport', trip: 'return' }, AIRPORTS, 5), 170);
  assert.equal(L.priceFor({ airport: 'Manchester Airport', trip: 'oneway', stops: ['A', 'B'] }, AIRPORTS, 5), 100);
});

test('price null for other airport', () => {
  assert.equal(L.priceFor({ airport: 'Other UK Airport', trip: 'oneway' }, AIRPORTS, 5), null);
  assert.equal(L.priceFor({ airport: 'Nowhere', trip: 'oneway' }, AIRPORTS, 5), null);
});

test('buildPayload: from the airport with return matches the old form mapping', () => {
  const p = L.buildPayload({ intent: 'yes', direction: 'from', trip: 'return', airport: 'Liverpool Airport', address: '1 High St, Blackpool', flight: 'ezy 123', passengers: 3, bags: 2, date: '2026-12-20', time: '10:05', retDate: '2026-12-27', retTime: '12:00', stops: ['Stop A', ' '], name: ' Sam Smith ', phone: '07700 900123', email: '' }, '');
  assert.deepEqual(p, {
    journey_type: 'From Airport', pickup_location: 'Liverpool Airport', airport: 'Liverpool Airport', flight_number: 'EZY123',
    dropoff_address: '1 High St, Blackpool', travel_date: '2026-12-20', travel_time: '10:05', passengers: 3, luggage: '2 pieces',
    return_journey: true, return_pickup: '1 High St, Blackpool', return_airport: 'Liverpool Airport', return_flight: null,
    return_date: '2026-12-27', return_time: '12:00', return_destination: 'Liverpool Airport',
    customer_name: 'Sam Smith', customer_phone: '07700 900123', customer_email: null,
    additional_stops: ['Stop A'], company_website: '', terms_accepted: true,
  });
});

test('buildPayload: one way to the airport, no bags', () => {
  const p = L.buildPayload({ intent: 'yes', direction: 'to', trip: 'oneway', airport: 'Manchester Airport', address: 'FY8 1AA', passengers: 1, bags: 0, date: '2026-12-20', time: '04:30', stops: [], name: 'A B', phone: '07700900123', email: 'a@b.co' }, 'bot');
  assert.equal(p.journey_type, 'To Airport');
  assert.equal(p.pickup_location, 'FY8 1AA');
  assert.equal(p.dropoff_address, 'Manchester Airport');
  assert.equal(p.flight_number, null);
  assert.equal(p.luggage, null);
  assert.equal(p.return_journey, false);
  assert.equal(p.return_date, null);
  assert.equal(p.customer_email, 'a@b.co');
  assert.equal(p.company_website, 'bot');
});

test('buildPayload: one bag is "1 piece"; return to the airport carries the return flight', () => {
  const p = L.buildPayload({ direction: 'to', trip: 'return', airport: 'Manchester Airport', address: 'FY8', bags: 1, passengers: 1, date: '2026-12-20', time: '04:30', retDate: '2026-12-21', retTime: '09:00', retFlight: 'ba 12', name: 'A', phone: '07700900123' }, '');
  assert.equal(p.luggage, '1 piece');
  assert.equal(p.return_flight, 'BA12');
  assert.equal(p.return_pickup, 'Manchester Airport');
  assert.equal(p.return_destination, 'FY8');
});

test('validatePhone and validateEmail', () => {
  assert.equal(L.validatePhone('07700 900123'), null);
  assert.equal(L.validatePhone('+44 7700 900123'), null);
  assert.equal(L.validatePhone('01253 123456'), null);
  assert.ok(L.validatePhone('123'));
  assert.ok(L.validatePhone(''));
  assert.equal(L.validateEmail(''), null);
  assert.equal(L.validateEmail('a@b.co.uk'), null);
  assert.ok(L.validateEmail('a@b'));
  assert.ok(L.validateEmail('not an email'));
});

test('validateFlight', () => {
  assert.equal(L.validateFlight('EZY2145'), null);
  assert.equal(L.validateFlight('ba 12'), null);
  assert.ok(L.validateFlight(''));
  assert.ok(L.validateFlight('hello world flight'));
});

test('ukToday uses Europe/London', () => {
  assert.equal(L.ukToday(new Date('2026-03-29T23:30:00Z')), '2026-03-30'); // BST
  assert.equal(L.ukToday(new Date('2026-12-19T23:30:00Z')), '2026-12-19'); // GMT
});

test('fmtDate and fmtWhen use the house style', () => {
  assert.equal(L.fmtDate('2026-12-26'), '26/12/2026');
  assert.equal(L.fmtWhen('2026-12-26', '14:30'), 'Sat 26/12/2026 at 14:30');
  assert.equal(L.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(L.weekday('2026-12-21'), 1); // Monday
});

test('ukNowPlus rounds up to five minutes and rolls into tomorrow', () => {
  assert.deepEqual(L.ukNowPlus(120, new Date('2026-12-19T10:02:00Z')), { date: '2026-12-19', time: '12:05' });
  assert.deepEqual(L.ukNowPlus(120, new Date('2026-12-19T23:00:00Z')), { date: '2026-12-20', time: '01:00' });
  assert.deepEqual(L.ukNowPlus(120, new Date('2026-07-01T10:00:00Z')), { date: '2026-07-01', time: '13:00' }); // BST
});

test('validateWhen', () => {
  const now = new Date('2026-12-19T10:00:00Z');
  assert.equal(L.validateWhen('2026-12-19', '10:30', now), null);
  assert.ok(L.validateWhen('2026-12-19', '09:30', now)); // already passed
  assert.ok(L.validateWhen('2026-12-18', '12:00', now)); // past date
  assert.ok(L.validateWhen('', '12:00', now));
  assert.equal(L.validateWhen('2026-12-27', '09:00', now, { date: '2026-12-20', time: '10:00' }), null);
  assert.ok(L.validateWhen('2026-12-20', '09:00', now, { date: '2026-12-20', time: '10:00' })); // return before outbound
});
