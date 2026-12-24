// Pure logic of the booking form (src/chat-booking/logic.ts, dates.ts).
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

const base = (o) => ({ ...L.emptyAnswers(), ...o });
const NOW = new Date('2026-12-19T10:00:00Z');

test('suggested pickup matches the times on the airport pages', () => {
  const s = (airport, flightTime, extra) => L.suggestion(base({ direction: 'to', airport, out: { date: '2027-01-10', flightTime }, ...extra }), 'out');
  assert.deepEqual(s('Manchester Airport', '07:00'), { date: '2027-01-10', time: '03:30' });
  assert.deepEqual(s('Manchester Airport', '06:00'), { date: '2027-01-10', time: '02:30' }); // as the Manchester page says
  assert.deepEqual(s('Leeds Bradford Airport', '07:00'), { date: '2027-01-10', time: '03:00' }); // as the Leeds page says
  assert.deepEqual(s('Liverpool Airport', '12:00'), { date: '2027-01-10', time: '08:45' });
  assert.deepEqual(s('Manchester Airport', '12:00', { longHaul: true }), { date: '2027-01-10', time: '08:00' });
  assert.deepEqual(s('Birmingham Airport', '12:00', { longHaul: true }), { date: '2027-01-10', time: '06:30' });
  assert.deepEqual(s('Manchester Airport', '07:02'), { date: '2027-01-10', time: '03:30' }); // rounds back to 5 minutes
});

test('a very early flight is picked up the day before, across a new year too', () => {
  assert.deepEqual(L.pickupBefore('2027-01-01', '02:00', 210), { date: '2026-12-31', time: '22:30' });
  assert.deepEqual(L.pickupBefore('2027-01-10', '03:30', 210), { date: '2027-01-10', time: '00:00' });
});

test('no suggestion where we publish no journey time: the customer gives the pickup', () => {
  for (const airport of ['Newcastle Airport', 'Glasgow Airport']) {
    const a = base({ direction: 'to', airport, out: { date: '2027-01-10', pickupTime: '04:00' } });
    assert.equal(L.suggestion(a, 'out'), null);
    assert.equal(L.isDirect(a, 'out'), true);
    assert.deepEqual(L.legWhen(a, 'out'), { date: '2027-01-10', time: '04:00' });
  }
});

test('a landing is booked at the landing time, never moved', () => {
  const a = base({ direction: 'from', airport: 'Manchester Airport', out: { date: '2027-01-10', flightTime: '23:50' } });
  assert.deepEqual(L.legWhen(a, 'out'), { date: '2027-01-10', time: '23:50' });
  assert.equal(L.suggestion(a, 'out'), null);
});

test('a pickup time the customer picks replaces the suggestion, on the right day', () => {
  const a = (pickupTime, flightTime) => base({ direction: 'to', airport: 'Manchester Airport', out: { date: '2027-01-10', flightTime, pickupTime } });
  assert.deepEqual(L.legWhen(a('03:00', '07:00'), 'out'), { date: '2027-01-10', time: '03:00' });
  assert.deepEqual(L.legWhen(a('22:00', '02:00'), 'out'), { date: '2027-01-09', time: '22:00' });
  assert.equal(L.legWhen(a('', '07:00'), 'out'), null); // emptied, not the suggestion
  assert.equal(L.pickupWarning(a('03:00', '07:00'), 'out'), null);
  assert.match(L.pickupWarning(a('05:30', '07:00'), 'out'), /tight/);
  assert.match(L.pickupWarning(a('08:00', '07:00'), 'out'), /12 hours/);
});

test('legs: which one is a landing and which a departure', () => {
  assert.equal(L.legKind({ direction: 'to' }, 'out'), 'depart');
  assert.equal(L.legKind({ direction: 'to' }, 'back'), 'arrive');
  assert.equal(L.legKind({ direction: 'from' }, 'out'), 'arrive');
  assert.equal(L.legKind({ direction: 'from' }, 'back'), 'depart');
});

test('changing the trip clears only what no longer applies', () => {
  const a = base({ direction: 'to', airport: 'Manchester Airport', address: '1 High St, Blackpool', out: { date: '2027-01-10', flightTime: '07:00', pickupTime: '03:00' } });
  const d = L.changeTrip(a, { direction: 'from' });
  assert.deepEqual(d.out, { date: '2027-01-10' });
  assert.equal(d.address, '1 High St, Blackpool');
  const p = L.changeTrip(a, { airport: 'Leeds Bradford Airport' });
  assert.equal(p.out.flightTime, '07:00');
  assert.deepEqual(L.legWhen(p, 'out'), { date: '2027-01-10', time: '03:00' }); // Leeds' own suggestion
  assert.equal(p.out.pickupTime, undefined);
  assert.equal(L.changeTrip(a, { trip: 'return' }).out.pickupTime, '03:00');
});

test('needsHouse: a postcode or a bare street needs a number, a full address or named place does not', () => {
  for (const v of ['FY1 1AA', 'fy11aa', 'Blackpool FY1 1AA', 'Blackpool FY1 1AA, UK', 'Church Street, Blackpool FY1 1AA, UK', 'Church Street, Blackpool, Lancashire', 'Knotts Wood Close, Thornton, Thornton-Cleveleys, UK', 'Knotts Wood Close, Knotts Wood Cl, Thornton-Cleveleys, UK'])
    assert.equal(L.needsHouse(v), true, v);
  for (const v of ['12 Church Street, Blackpool FY1 1AA', '1 Promenade', 'Flat 2, Church Street, Blackpool', 'Imperial Hotel, North Promenade, Blackpool FY1 2HB, UK', 'Rose Cottage, Church Lane, Lytham', ''])
    assert.equal(L.needsHouse(v), false, v);
});

test('placeAddress: a street is not repeated, a named place keeps its name', () => {
  assert.equal(L.placeAddress('Knotts Wood Close', 'Knotts Wood Cl, Thornton-Cleveleys, UK', ['route']), 'Knotts Wood Cl, Thornton-Cleveleys, UK');
  assert.equal(L.placeAddress('Knotts Wood Close', 'Knotts Wood Cl, Thornton-Cleveleys, UK'), 'Knotts Wood Cl, Thornton-Cleveleys, UK');
  assert.equal(L.placeAddress('FY5 4EB', 'Thornton-Cleveleys FY5 4EB, UK', ['postal_code']), 'Thornton-Cleveleys FY5 4EB, UK');
  assert.equal(L.placeAddress('Imperial Hotel', 'N Promenade, Blackpool FY1 2HB, UK', ['lodging']), 'Imperial Hotel, N Promenade, Blackpool FY1 2HB, UK');
  assert.equal(L.placeAddress('12 Church St', '12 Church St, Blackpool, UK', ['street_address']), '12 Church St, Blackpool, UK');
});

test('pickedAddress: the house number picked or typed is never dropped', () => {
  const shown = '3 Knotts Wood Cl, Blackpool, Thornton-Cleveleys, UK';
  const street = ['Knotts Wood Close', 'Knotts Wood Cl, Thornton-Cleveleys FY5 4EB, UK', ['route']];
  // Google's lookup came back as the street alone.
  assert.equal(L.pickedAddress('knotts wood', shown, ...street), `${shown} FY5 4EB`);
  assert.equal(L.needsHouse(L.pickedAddress('knotts wood', shown, ...street)), false);
  // The lookup failed altogether.
  assert.equal(L.pickedAddress('knotts wood', shown), shown);
  // They typed the number, then picked the street.
  const picked = L.pickedAddress('3 knotts wood', 'Knotts Wood Close, Thornton-Cleveleys, UK', ...street);
  assert.equal(picked, '3 Knotts Wood Cl, Thornton-Cleveleys FY5 4EB, UK');
  // A full lookup is used as it is, and a named place keeps its name.
  assert.equal(L.pickedAddress('3 kno', shown, '3 Knotts Wood Cl', '3 Knotts Wood Cl, Thornton-Cleveleys FY5 4EB, UK', ['premise']), '3 Knotts Wood Cl, Thornton-Cleveleys FY5 4EB, UK');
  assert.equal(L.pickedAddress('imperial', 'Imperial Hotel, North Promenade, Blackpool, UK', 'Imperial Hotel', 'N Promenade, Blackpool FY1 2HB, UK', ['lodging']), 'Imperial Hotel, N Promenade, Blackpool FY1 2HB, UK');
  // No number anywhere: the box still asks.
  assert.equal(L.needsHouse(L.pickedAddress('knotts', 'Knotts Wood Close, Thornton-Cleveleys, UK', ...street)), true);
});

test('fullAddress adds the house number or name', () => {
  const f = (address, house) => L.fullAddress(base({ address, house }));
  assert.equal(f('FY1 1AA', '12'), '12, FY1 1AA');
  assert.equal(f('Church Street, Blackpool FY1 1AA', '12a'), '12a Church Street, Blackpool FY1 1AA');
  assert.equal(f('Church Street, Blackpool FY1 1AA', 'Rose Cottage'), 'Rose Cottage, Church Street, Blackpool FY1 1AA');
  assert.equal(f('9 Church Street, Blackpool', '12'), '9 Church Street, Blackpool'); // left over from an earlier address
});

test('problems: each screen says what is missing and passes when complete', () => {
  assert.deepEqual(Object.keys(L.problems('trip', base({}))), ['direction', 'airport']);
  assert.ok(L.problems('trip', base({ direction: 'to', airport: 'Other UK Airport' })).airport);
  assert.deepEqual(L.problems('trip', base({ direction: 'to', airport: 'Manchester Airport' })), {});
  const w = (o) => L.problems('when', base({ direction: 'to', airport: 'Manchester Airport', ...o }), NOW);
  assert.deepEqual(Object.keys(w({})), ['outDate', 'outFlight']);
  assert.deepEqual(w({ out: { date: '2027-01-10', flightTime: '07:00' } }), {});
  assert.ok(w({ out: { date: '2026-12-19', flightTime: '12:00' } }).outWhen); // pickup would be 08:30, already gone
  assert.ok(w({ trip: 'return', out: { date: '2027-01-10', flightTime: '07:00' } }).backDate);
  assert.ok(w({ trip: 'return', out: { date: '2027-01-10', flightTime: '07:00' }, back: { date: '2027-01-09', flightTime: '07:00' } }).backWhen);
  assert.deepEqual(Object.keys(L.problems('where', base({}))), ['address', 'passengers', 'bags']);
  assert.ok(L.problems('where', base({ address: 'FY1 1AA', passengers: 1, bags: 0 })).house);
  assert.deepEqual(L.problems('where', base({ address: 'FY1 1AA', house: '3', passengers: 1, bags: 0 })), {});
  assert.deepEqual(Object.keys(L.problems('confirm', base({}))), ['name', 'phone']);
});

test('the flight number is optional but checked when given, and we know to ask for it later', () => {
  const a = (flight) => base({ direction: 'from', airport: 'Manchester Airport', out: { date: '2027-01-10', flightTime: '14:00', flight } });
  assert.deepEqual(L.problems('when', a(undefined), NOW), {});
  assert.deepEqual(L.problems('when', a('ezy 2145'), NOW), {});
  assert.ok(L.problems('when', a('my flight'), NOW).outNumber);
  assert.equal(L.missingFlightNumber(a('')), true);
  assert.equal(L.missingFlightNumber(a('EZY1')), false);
  assert.equal(L.missingFlightNumber(base({ direction: 'to' })), false); // no pickup at the airport
  assert.equal(L.missingFlightNumber(base({ direction: 'to', trip: 'return' })), true);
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

test('buildPayload: from the airport with return keeps the API request shape', () => {
  const p = L.buildPayload(base({ direction: 'from', trip: 'return', airport: 'Liverpool Airport', address: '1 High St, Blackpool', passengers: 3, bags: 2, out: { date: '2026-12-20', flightTime: '10:05', flight: 'ezy 123' }, back: { date: '2026-12-27', flightTime: '15:15' }, stops: ['Stop A', ' '], name: ' Sam Smith ', phone: '07700 900123', email: '' }), '');
  assert.deepEqual(p, {
    journey_type: 'From Airport', pickup_location: 'Liverpool Airport', airport: 'Liverpool Airport', flight_number: 'EZY123',
    dropoff_address: '1 High St, Blackpool', travel_date: '2026-12-20', travel_time: '10:05', passengers: 3, luggage: '2 pieces',
    return_journey: true, return_pickup: '1 High St, Blackpool', return_airport: 'Liverpool Airport', return_flight: null,
    return_date: '2026-12-27', return_time: '12:00', return_destination: 'Liverpool Airport',
    customer_name: 'Sam Smith', customer_phone: '07700 900123', customer_email: null,
    additional_stops: ['Stop A'], company_website: '', terms_accepted: true,
  });
});

test('buildPayload: one way to the airport books the pickup, not the flight', () => {
  const p = L.buildPayload(base({ direction: 'to', airport: 'Manchester Airport', address: 'FY8 1AA', house: '4', passengers: 1, bags: 0, out: { date: '2027-01-01', flightTime: '02:00' }, back: { date: '2027-01-09' }, name: 'A B', phone: '07700900123', email: 'a@b.co' }), 'bot');
  assert.equal(p.journey_type, 'To Airport');
  assert.equal(p.pickup_location, '4, FY8 1AA');
  assert.equal(p.dropoff_address, 'Manchester Airport');
  assert.equal(p.travel_date, '2026-12-31');
  assert.equal(p.travel_time, '22:30');
  assert.equal(p.flight_number, null);
  assert.equal(p.luggage, null);
  assert.equal(p.return_journey, false);
  assert.equal(p.return_date, null);
  assert.equal(p.customer_email, 'a@b.co');
  assert.equal(p.company_website, 'bot');
});

test('buildPayload: one bag is "1 piece"; return to the airport carries the return flight', () => {
  const p = L.buildPayload(base({ direction: 'to', trip: 'return', airport: 'Manchester Airport', address: '1 High St', bags: 1, passengers: 1, out: { date: '2026-12-20', flightTime: '08:00' }, back: { date: '2026-12-21', flightTime: '09:00', flight: 'ba 12' }, name: 'A', phone: '07700900123' }), '');
  assert.equal(p.luggage, '1 piece');
  assert.equal(p.return_flight, 'BA12');
  assert.equal(p.return_time, '09:00');
  assert.equal(p.return_pickup, 'Manchester Airport');
  assert.equal(p.return_destination, '1 High St');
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

// ── EV Executive or Standard ────────────────────────────────────────────────

const OFFER = {
  airports: [{ name: 'Manchester Airport', oneWay: 90, ret: 170 }, { name: 'Leeds Bradford Airport', oneWay: 135, ret: 270 }, { name: 'Other UK Airport', oneWay: null, ret: null }],
  extraStop: 5,
  standard: { car: { passengers: 4, bags: 3 }, large: { passengers: 7, bags: 7 }, airports: [{ name: 'Manchester Airport', oneWay: 61, ret: 111, largeOneWay: 101, largeRet: null }] },
};
const NO_CHOICE = { ...OFFER, standard: null };
const trip = (o) => base({ direction: 'to', airport: 'Manchester Airport', passengers: 2, bags: 1, ...o });

test('vehicle: asked only when there is a choice', () => {
  assert.deepEqual(L.screensFor(null), ['trip', 'when', 'where', 'confirm']);
  assert.deepEqual(L.screensFor(OFFER.standard), ['trip', 'when', 'where', 'vehicle', 'confirm']);
  assert.deepEqual(L.problems('vehicle', trip(), undefined, NO_CHOICE), {});
  assert.ok(L.problems('vehicle', trip(), undefined, OFFER).vehicle);
  assert.deepEqual(L.problems('vehicle', trip({ vehicle: 'standard' }), undefined, OFFER), {});
  assert.ok(L.problems('vehicle', trip({ vehicle: 'executive', passengers: 5 }), undefined, OFFER).vehicle, 'a chosen car that no longer fits has to be chosen again');
});

test('vehicle: each class has its own price, by size of party', () => {
  const f = (v, o) => L.fareFor(trip(o), v, OFFER);
  assert.deepEqual(f('executive', { stops: ['1 High St'] }), { price: 95 });
  assert.deepEqual(f('standard', { stops: ['1 High St'] }), { price: 66, large: false });
  assert.deepEqual(f('standard', { trip: 'return' }), { price: 111, large: false });
  assert.deepEqual(f('standard', { passengers: 6 }), { price: 101, large: true });
  assert.equal(f('standard', { passengers: 6, trip: 'return' }).no, 'airport');
  assert.equal(f('standard', { passengers: 8 }).no, 'size');
  assert.equal(f('executive', { passengers: 5 }).no, 'size');
  assert.equal(f('executive', { bags: 6 }).no, 'size');
  assert.equal(f('standard', { airport: 'Leeds Bradford Airport' }).no, 'airport');
  assert.deepEqual(f('standard', { airport: 'Glasgow Airport' }), { price: null, large: false }, 'quoted, like EV Executive');
  assert.deepEqual(L.largestParty(OFFER.standard), { passengers: 7, bags: 7 });
  assert.deepEqual(L.largestParty(null), { passengers: 4, bags: 5 });
});

test('vehicle: the running price says "from" until one is chosen', () => {
  assert.deepEqual(L.headline(trip(), NO_CHOICE), { price: 90, from: false });
  assert.deepEqual(L.headline(trip(), OFFER), { price: 61, from: true });
  assert.deepEqual(L.headline(trip({ vehicle: 'executive' }), OFFER), { price: 90, from: false });
  assert.deepEqual(L.headline(trip({ airport: 'Leeds Bradford Airport' }), OFFER), { price: 135, from: false });
});

test('vehicle: sent with the booking only when there was a choice, and kept when booking again', () => {
  const a = trip({ vehicle: 'standard', address: '1 High St', out: { date: '2027-01-10', flightTime: '07:00' } });
  assert.equal(L.buildPayload(a, '', true).vehicle_class, 'standard');
  assert.equal('vehicle_class' in L.buildPayload(a, ''), false);
  assert.equal(L.fromPast(base({}), { direction: 'to', trip: 'oneway', airport: 'Manchester Airport', address: 'x', vehicle: 'standard' }).vehicle, 'standard');
});
