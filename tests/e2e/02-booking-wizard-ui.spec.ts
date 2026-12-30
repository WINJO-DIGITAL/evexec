/**
 * Browser (UI) tests for the four-screen booking form (/book).
 * Every /api call is answered by the test, so nothing is booked for real.
 */
import { test, expect, type Page, type Route } from '@playwright/test';

const CONFIG = {
  pricing: {
    airports: [
      { name: 'Manchester Airport', oneWay: 90, ret: 170 },
      { name: 'Liverpool Airport', oneWay: 95, ret: 180 },
      { name: 'Newcastle Airport', oneWay: 250, ret: 500 },
    ],
    extraStop: 5,
  },
};

let lastBody: any = null;

async function mockApi(page: Page, create?: (route: Route) => Promise<void>) {
  lastBody = null;
  await page.route('**/api/config*', (r) => r.fulfill({ json: CONFIG }));
  await page.route('**/api/booking/create', async (r) => {
    lastBody = JSON.parse(r.request().postData() || '{}');
    if (create) return create(r);
    return r.fulfill({ json: { success: true, bookingId: 'bk-123' } });
  });
  await page.route('**/api/**', (r) => (r.request().url().includes('/api/config') || r.request().url().includes('/api/booking/create')) ? r.fallback() : r.fulfill({ json: {} }));
  await page.route(/maps\.googleapis\.com/, (r) => r.abort());
}

const form = (page: Page) => page.locator('.cb');
const tap = (page: Page, name: string | RegExp) => form(page).getByRole('button', { name, exact: typeof name === 'string' }).first().click();
const title = (page: Page) => form(page).getByRole('heading', { level: 1 });
const field = (page: Page, label: string | RegExp) => form(page).getByLabel(label);
const num = (page: Page, group: string, n: string) => form(page).getByRole('group', { name: group }).getByRole('button', { name: n, exact: true }).click();
/** A date `n` days from now, YYYY-MM-DD and DD/MM/YYYY. */
const day = (n: number) => { const iso = new Date(Date.now() + n * 864e5).toISOString().slice(0, 10); return { iso, uk: iso.split('-').reverse().join('/') }; };

async function where(page: Page, address = '1 Promenade, Blackpool FY1 1AA') {
  await expect(title(page)).toHaveText('Where and who?');
  await field(page, /^(Pickup|Drop-off) address/).fill(address);
  await num(page, 'Passengers', '2');
  await num(page, 'Suitcases', '1');
}

/** The same prices with Standard on offer. Made-up figures. */
const WITH_STANDARD = { pricing: { ...CONFIG.pricing, standard: {
  car: { passengers: 4, bags: 3 }, large: { passengers: 7, bags: 7 },
  airports: [{ name: 'Manchester Airport', oneWay: 61, ret: 111, largeOneWay: 101, largeRet: null }],
} } };
async function offerStandard(page: Page, path = '/book') {
  await page.route('**/api/config*', (r) => r.fulfill({ json: WITH_STANDARD }));
  await page.goto(path);
}
/** To the vehicle screen, with this many people and cases. */
async function toVehicle(page: Page, airport: RegExp, people: string, bags: string) {
  await tap(page, 'To the airport');
  await tap(page, airport);
  await field(page, /^(Flight|Pickup) date/).fill(day(20).iso); // Newcastle asks for the pickup itself
  await field(page, /^(Flight departs|Pickup time)/).fill('07:00');
  await tap(page, 'Continue');
  await field(page, /^Pickup address/).fill('1 Promenade, Blackpool FY1 1AA');
  await num(page, 'Passengers', people);
  await num(page, 'Suitcases', bags);
  await tap(page, 'Continue');
  await expect(title(page)).toHaveText('Choose your vehicle');
}

/** To Manchester, one way, 07:00 flight: up to the last screen, with contact details filled in. */
async function toConfirm(page: Page) {
  await tap(page, 'To the airport');
  await tap(page, /^Manchester/);
  await field(page, 'Flight date').fill(day(20).iso);
  await field(page, 'Flight departs').fill('07:00');
  await tap(page, 'Continue');
  await where(page);
  await tap(page, 'Continue');
  await expect(title(page)).toHaveText('Check and book');
  await field(page, 'Full name').fill('Sam Smith');
  await field(page, 'Mobile number').fill('07700 900123');
  await field(page, /Email/).fill('sam@example.com');
}

test.beforeEach(async ({ page }) => {
  await mockApi(page);
  await page.goto('/book');
});

test('opens straight on the trip with prices showing, one of four', async ({ page }) => {
  await expect(title(page)).toHaveText('Where are you going?');
  await expect(form(page)).toContainText('1 of 4');
  await expect(form(page).getByRole('button', { name: /^Manchester/ })).toContainText('£90');
  await tap(page, 'Return');
  await expect(form(page).getByRole('button', { name: /^Manchester/ })).toContainText('£170');
});

test('nothing chosen: says what is needed and stays put', async ({ page }) => {
  await tap(page, 'Continue');
  await expect(form(page).getByRole('alert')).toHaveCount(2);
  await tap(page, /^Manchester/); // airport first is fine: waits for the direction
  await expect(title(page)).toHaveText('Where are you going?');
  await tap(page, 'From the airport');
  await tap(page, 'Continue');
  await expect(title(page)).toHaveText('When do you travel?');
});

test('a flight time gives a suggested pickup, which can be changed and put back', async ({ page }) => {
  await tap(page, 'To the airport');
  await tap(page, /^Manchester/);
  await field(page, 'Flight date').fill(day(20).iso);
  await field(page, 'Flight departs').fill('07:00');
  const box = form(page).locator('.cb-suggest');
  await expect(box).toContainText(`${day(20).uk} at 03:30`);
  await field(page, /long-haul/).check();
  await expect(box).toContainText('at 03:00');
  await field(page, /long-haul/).uncheck();
  await tap(page, 'Change pickup time');
  await field(page, 'Your pickup time').fill('05:30');
  await expect(box).toContainText('at 05:30');
  await expect(box).toContainText('tight');
  await tap(page, /Use our suggestion/);
  await expect(box).toContainText('at 03:30');
});

test('a flight just after midnight is picked up the day before', async ({ page }) => {
  await tap(page, 'To the airport');
  await tap(page, /^Manchester/);
  await field(page, 'Flight date').fill(day(20).iso);
  await field(page, 'Flight departs').fill('02:00');
  await expect(form(page).locator('.cb-suggest')).toContainText(`${day(19).uk} at 22:30`);
});

test('no flight time, or an airport we have no journey time for: asks for the pickup instead', async ({ page }) => {
  await tap(page, 'To the airport');
  await tap(page, /^Newcastle/);
  await expect(field(page, 'Pickup time')).toBeVisible();
  await expect(field(page, 'Flight departs')).toHaveCount(0);
  await tap(page, 'Back');
  await tap(page, /^Manchester/);
  await tap(page, /don't know my flight time/);
  await field(page, 'Pickup date').fill(day(20).iso);
  await field(page, 'Pickup time').fill('04:15');
  await tap(page, 'Continue');
  await expect(title(page)).toHaveText('Where and who?');
});

test('a one-way booking sends the pickup time and shows what happens next', async ({ page }) => {
  await toConfirm(page);
  await tap(page, /Request Transfer/);
  await expect(form(page).getByRole('alert')).toContainText('cancellation policy');
  expect(lastBody).toBeNull();
  await expect(form(page).locator('.cb-rows')).toContainText(`${day(20).uk} at 03:30`);
  await expect(form(page).locator('#cbOrderLine')).toContainText('£90');
  await form(page).locator('.cb-check input').check();
  await tap(page, /Request Transfer/);
  await expect(title(page)).toHaveText('Booking request received');
  await expect(form(page).getByRole('link', { name: 'View My Booking Status' })).toHaveAttribute('href', '/booking?id=bk-123');
  await expect(form(page)).not.toContainText("don't have your flight number"); // not needed for a drop-off
  expect(lastBody).toMatchObject({
    journey_type: 'To Airport', airport: 'Manchester Airport', pickup_location: '1 Promenade, Blackpool FY1 1AA', dropoff_address: 'Manchester Airport',
    travel_date: day(20).iso, travel_time: '03:30', flight_number: null, passengers: 2, luggage: '1 piece', return_journey: false,
    customer_name: 'Sam Smith', customer_phone: '07700 900123', customer_email: 'sam@example.com', terms_accepted: true, company_website: '', additional_stops: [],
  });
});

test('the thank-you greets a customer who typed their title first by name', async ({ page }) => {
  await toConfirm(page);
  await field(page, 'Full name').fill('MR JOSEPH T EXAMPLE');
  await form(page).locator('.cb-check input').check();
  await tap(page, /Request Transfer/);
  await expect(form(page)).toContainText('Thank you, Joseph.');
  expect(lastBody.customer_name).toBe('MR JOSEPH T EXAMPLE'); // the booking keeps what was typed
});

test('from the airport with a return: landing time kept, flight number optional, return pickup suggested', async ({ page }) => {
  await tap(page, 'From the airport');
  await tap(page, 'Return');
  await tap(page, /^Manchester/);
  const out = form(page).getByRole('region', { name: 'Outward journey' });
  const back = form(page).getByRole('region', { name: 'Return journey' });
  await out.getByLabel('Flight date').fill(day(20).iso);
  await out.getByLabel('Landing time').fill('23:50');
  await back.getByLabel('Flight date').fill(day(19).iso);
  await back.getByLabel('Flight departs').fill('12:00');
  await tap(page, 'Continue');
  await expect(back.getByRole('alert')).toContainText('after your outward journey');
  await back.getByLabel('Flight date').fill(day(27).iso);
  await expect(back.locator('.cb-suggest')).toContainText('at 08:30');
  await tap(page, 'Continue');
  await where(page);
  await tap(page, /Add an extra stop/);
  await field(page, 'Extra stop 1 address').fill('5 Church Road, Lytham');
  await tap(page, 'Continue');
  await field(page, 'Full name').fill('Sam Smith');
  await field(page, 'Mobile number').fill('07700 900123');
  await form(page).locator('.cb-check input').check();
  await expect(form(page).locator('#cbOrderLine')).toContainText('£175');
  await tap(page, /Request Transfer/);
  await expect(form(page)).toContainText("don't have your flight number");
  expect(lastBody).toMatchObject({
    journey_type: 'From Airport', pickup_location: 'Manchester Airport', dropoff_address: '1 Promenade, Blackpool FY1 1AA', flight_number: null,
    travel_date: day(20).iso, travel_time: '23:50', return_journey: true, return_date: day(27).iso, return_time: '08:30',
    return_pickup: '1 Promenade, Blackpool FY1 1AA', return_destination: 'Manchester Airport', additional_stops: ['5 Church Road, Lytham'], customer_email: null,
  });
});

test('a one-way customer can add a return on the time screen', async ({ page }) => {
  await tap(page, 'To the airport');
  await tap(page, /^Manchester/);
  await expect(form(page).locator('.cb-add')).toContainText('£170 for both ways, saves £10');
  await tap(page, /Add a return/);
  await expect(form(page).getByRole('region', { name: 'Return journey' }).getByLabel('Landing time')).toBeVisible();
  await expect(form(page).locator('.cb-foot')).toContainText('£170');
});

test('a postcode alone asks for the house number', async ({ page }) => {
  await tap(page, 'To the airport');
  await tap(page, /^Manchester/);
  await field(page, 'Flight date').fill(day(20).iso);
  await field(page, 'Flight departs').fill('07:00');
  await tap(page, 'Continue');
  await where(page, 'FY1 1AA');
  await tap(page, 'Continue');
  await expect(form(page).getByRole('alert')).toContainText('house number or name');
  await field(page, 'House number or name').fill('12');
  await tap(page, 'Continue');
  await expect(form(page).locator('.cb-rows')).toContainText('12, FY1 1AA');
});

test('too many people or cases for one car points to a quote and cannot be booked', async ({ page }) => {
  await tap(page, 'To the airport');
  await tap(page, /^Manchester/);
  await field(page, 'Flight date').fill(day(20).iso);
  await field(page, 'Flight departs').fill('07:00');
  await tap(page, 'Continue');
  await where(page);
  await num(page, 'Passengers', '5+');
  await expect(form(page)).toContainText('seats up to 4');
  await expect(form(page).getByRole('link', { name: 'Get a Quote' })).toBeVisible();
  await tap(page, 'Continue');
  await expect(title(page)).toHaveText('Where and who?');
  await num(page, 'Passengers', '4');
  await num(page, 'Suitcases', '6+');
  await expect(form(page)).toContainText('takes 5 suitcases');
});

test('changing one thing from the last screen comes straight back with everything kept', async ({ page }) => {
  await toConfirm(page);
  await tap(page, 'Change travelling');
  await num(page, 'Passengers', '3');
  await tap(page, 'Continue');
  await expect(title(page)).toHaveText('Check and book');
  await expect(form(page).locator('.cb-rows')).toContainText('3 passengers');
  await expect(field(page, 'Full name')).toHaveValue('Sam Smith');
  // A change that makes another answer wrong stops at that screen.
  await tap(page, 'Change journey');
  await tap(page, 'From the airport');
  await tap(page, 'Continue');
  await expect(title(page)).toHaveText('When do you travel?');
  await expect(field(page, 'Flight date')).toHaveValue(day(20).iso);
});

test("the phone's back button goes back a screen, and a refresh keeps everything", async ({ page }) => {
  await tap(page, 'To the airport');
  await tap(page, /^Manchester/);
  await field(page, 'Flight date').fill(day(20).iso);
  await field(page, 'Flight departs').fill('07:00');
  await tap(page, 'Continue');
  await expect(title(page)).toHaveText('Where and who?');
  await page.goBack();
  await expect(title(page)).toHaveText('When do you travel?');
  await expect(field(page, 'Flight departs')).toHaveValue('07:00');
  await page.reload();
  await expect(title(page)).toHaveText('When do you travel?');
  await expect(field(page, 'Flight departs')).toHaveValue('07:00');
  await tap(page, 'Back');
  await expect(title(page)).toHaveText('Where are you going?');
});

test('a server error is shown and the booking can be sent again', async ({ page }) => {
  await page.unroute('**/api/booking/create');
  await page.route('**/api/booking/create', (r) => r.fulfill({ status: 429, json: { error: 'Too many requests. Please try again later.' } }));
  await toConfirm(page);
  await form(page).locator('.cb-check input').check();
  await tap(page, /Request Transfer/);
  await expect(form(page).getByRole('alert')).toContainText('Too many requests');
  await expect(form(page).getByRole('button', { name: /Request Transfer/ })).toBeEnabled();
});

/** A stand-in for Google's address box that records how it was set up. */
async function fakePlaces(page: Page) {
  await page.addInitScript(() => {
    (window as any).EVEXEC_GOOGLE_MAPS_API_KEY = 'test-key';
    class FakePAE extends HTMLElement {
      constructor(opts: any) { super(); (window as any).__placesOptions = opts; }
      connectedCallback() { if (!this.firstChild) { const i = document.createElement('input'); this.appendChild(i); } }
      focus() { (this.querySelector('input') as HTMLInputElement).focus(); }
    }
    customElements.define('fake-pae', FakePAE);
    (window as any).google = { maps: { importLibrary: async () => ({ PlaceAutocompleteElement: FakePAE }) } };
  });
  await page.reload();
}

async function toWhere(page: Page) {
  await tap(page, 'To the airport');
  await tap(page, /^Manchester/);
  await field(page, 'Flight date').fill(day(20).iso);
  await field(page, 'Flight departs').fill('07:00');
  await tap(page, 'Continue');
}

test('address suggestions are limited to the UK', async ({ page }) => {
  await fakePlaces(page);
  await toWhere(page);
  await expect(form(page).locator('.cb-places')).toBeAttached();
  const opts = await page.evaluate(() => (window as any).__placesOptions);
  expect(opts.includedRegionCodes).toEqual(['gb']);
});

test('a picked address that has a house number is not asked for it again', async ({ page }) => {
  await fakePlaces(page);
  await toWhere(page);
  await expect(form(page).locator('.cb-places')).toBeAttached();
  // Google shows the number but its details lookup returns the street alone.
  await page.evaluate(() => {
    const el = document.querySelector('.cb-places')!;
    const place = { displayName: 'Knotts Wood Close', formattedAddress: 'Knotts Wood Cl, Thornton-Cleveleys FY5 4EB, UK', types: ['route'], fetchFields: async () => {} };
    el.dispatchEvent(Object.assign(new Event('gmp-select'), { placePrediction: { text: '3 Knotts Wood Cl, Thornton-Cleveleys, UK', toPlace: () => place } }));
  });
  await tap(page, '2');
  await expect(form(page).locator('#cb-house')).toHaveCount(0);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });

  test('every screen fits the width, Continue is always in view and the page itself never scrolls', async ({ page }) => {
    const check = async () => {
      const r = await page.evaluate(() => {
        const b = document.querySelector('.cb-foot .cb-btn')!.getBoundingClientRect();
        const body = document.querySelector('.cb-body')!;
        return { wide: document.documentElement.scrollWidth - innerWidth, inner: body.scrollWidth - body.clientWidth, page: document.documentElement.scrollHeight - innerHeight, bottom: innerHeight - b.bottom, h: b.height };
      });
      expect(r.wide).toBeLessThanOrEqual(0);
      expect(r.inner).toBeLessThanOrEqual(0);
      expect(r.page).toBeLessThanOrEqual(1);
      expect(r.bottom).toBeGreaterThanOrEqual(0);
      expect(r.h).toBeGreaterThanOrEqual(48);
    };
    await check();
    await tap(page, 'To the airport');
    await tap(page, 'Return');
    await tap(page, /^Manchester/);
    await check();
    await tap(page, 'Remove the return');
    await field(page, 'Flight date').fill(day(20).iso);
    await field(page, 'Flight departs').fill('07:00');
    await tap(page, 'Continue');
    await check();
  });

  test('the address box does not open the keyboard by itself', async ({ page }) => {
    await fakePlaces(page);
    await toWhere(page);
    await expect(form(page).locator('.cb-places')).toBeAttached();
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => (document.activeElement as HTMLElement).tagName)).not.toBe('INPUT');
  });
});

test('wide screens show the journey card filling in, with the fixed price', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 820 });
  await tap(page, 'To the airport');
  await tap(page, 'Return');
  await tap(page, /^Liverpool/);
  const card = page.locator('.bk-side .bk-card').first();
  await expect(card).toContainText('To Liverpool Airport, return');
  await expect(card.locator('.bk-total')).toContainText('£180');
});

test('homepage Book buttons and the price cards open the booking page', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.hx-btn', { hasText: 'Book Your Transfer' }).first()).toHaveAttribute('href', '/book');
  await expect(page.locator('#quote a', { hasText: 'Start Booking' })).toHaveAttribute('href', '/book');
  await expect(page.locator('.hx-pc').first()).toHaveAttribute('href', /^\/book\?airport=/);
  await expect(page.locator('#quote .cb')).toHaveCount(0);
});

test('old links to the homepage booking box open the booking page with the airport chosen', async ({ page }) => {
  await page.goto('/?airport=Liverpool%20Airport#quote');
  await expect(page).toHaveURL(/\/book/);
  await expect(form(page).locator('.cb-airport.cb-selected')).toContainText('Liverpool');
  await expect(form(page).locator('.cb-foot')).toContainText('£95');
  await tap(page, 'To the airport');
  await tap(page, 'Continue');
  await expect(title(page)).toHaveText('When do you travel?');
});

test('"Book This Trip Again" fills in the trip and starts at the dates', async ({ page }) => {
  await page.route('**/api/booking/get*', (r) => r.fulfill({ json: { journey_type: 'To Airport', airport: 'Liverpool Airport', pickup_location: '1 High St, Blackpool', return_journey: false, passengers: 2, luggage: '2 pieces' } }));
  await page.goto('/book?rebook=abc');
  await expect(title(page)).toHaveText('When do you travel?');
  await field(page, 'Flight date').fill(day(20).iso);
  await field(page, 'Flight departs').fill('12:00');
  await tap(page, 'Continue');
  // Everything else is known, so it goes straight to the last screen.
  await expect(title(page)).toHaveText('Check and book');
  await expect(form(page)).toContainText('1 High St, Blackpool');
});

// ── Signed-in, returning customers ───────────────────────────────────────────

const PAST = { id: 'b1', direction: 'to', trip: 'return', airport: 'Manchester Airport', address: '1 Example Road, Blackpool FY1 1AA', passengers: 2, bags: 1, stops: [], times: 3 };
const HOME = { label: 'Home', address: '1 Example Road, Blackpool FY1 1AA' };
let savedBody: any = null;
async function signedIn(page: Page, prefill: Record<string, unknown> = {}, path = '/book') {
  savedBody = null;
  await page.addInitScript(() => localStorage.setItem('sb-test-auth-token', '{}'));
  await page.route('**/api/config*', (r) => r.fulfill({ json: { ...CONFIG, supabaseUrl: 'https://x.test', supabaseAnon: 'a' } }));
  await page.route(/cdn\.jsdelivr\.net/, (r) => r.fulfill({ contentType: 'text/javascript', body: "window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{access_token:'t',user:{email:'jo@example.test',user_metadata:{}}}}})}})}" }));
  await page.route('**/api/account/booking-prefill*', (r) => r.fulfill({ json: { regular: [PAST], trip: null, address: HOME.address, addresses: [HOME], name: 'Jo Customer', phone: '07700 900123', ...prefill } }));
  await page.route('**/api/account/addresses', (r) => { savedBody = JSON.parse(r.request().postData() || '{}'); return r.fulfill({ json: { address: {} } }); });
  await page.goto(path);
}

test('a returning customer books a regular trip with one tap and the dates', async ({ page }) => {
  await signedIn(page);
  const again = form(page).getByRole('region', { name: 'Book again' }).getByRole('button');
  await expect(again).toContainText('Home to Manchester');
  await expect(again).toContainText('Return, 2 passengers');
  await expect(again).toContainText('£170');
  await again.click();
  await expect(title(page)).toHaveText('When do you travel?');
  await field(page, 'Flight date').first().fill(day(20).iso);
  await field(page, 'Flight departs').fill('07:00');
  await field(page, 'Flight date').last().fill(day(27).iso);
  await field(page, 'Landing time').fill('15:00');
  await tap(page, 'Continue');
  await expect(title(page)).toHaveText('Check and book');
  await expect(field(page, 'Full name')).toHaveValue('Jo Customer');
  await expect(field(page, 'Mobile number')).toHaveValue('07700 900123');
  await expect(field(page, /Email/)).toHaveValue('jo@example.test');
  await form(page).getByRole('checkbox').check();
  await page.locator('#cbSubmit').click();
  await expect(title(page)).toHaveText('Booking request received');
  expect(lastBody).toMatchObject({ journey_type: 'To Airport', pickup_location: PAST.address, airport: 'Manchester Airport', return_journey: true, passengers: 2, luggage: '1 piece', customer_name: 'Jo Customer', travel_date: day(20).iso, travel_time: '03:30', return_date: day(27).iso });
  await expect(form(page).getByRole('button', { name: 'Save Address' })).toHaveCount(0);
});

test('a new trip has the home address filled in, and it can be changed', async ({ page }) => {
  await signedIn(page, { addresses: [HOME, { label: 'Work', address: '5 Office Park, Preston PR1 1AA' }] });
  await tap(page, 'To the airport');
  await tap(page, /^Liverpool/);
  await field(page, 'Flight date').fill(day(20).iso);
  await field(page, 'Flight departs').fill('12:00');
  await tap(page, 'Continue');
  await expect(field(page, 'Pickup address')).toHaveValue(HOME.address);
  await expect(form(page).getByRole('button', { name: 'Home', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await tap(page, 'Work');
  await expect(field(page, 'Pickup address')).toHaveValue('5 Office Park, Preston PR1 1AA');
});

test('a new address can be saved after booking; what was typed is never overwritten', async ({ page }) => {
  await signedIn(page, { regular: [], address: null, addresses: [] });
  await expect(form(page).getByRole('region', { name: 'Book again' })).toHaveCount(0);
  await toConfirm(page);
  await form(page).getByRole('checkbox').check();
  await page.locator('#cbSubmit').click();
  await expect(field(page, 'Name for this address')).toHaveValue('Home');
  await tap(page, 'Save Address');
  await expect(form(page)).toContainText("Saved. We'll offer it next time you book.");
  expect(savedBody).toEqual({ label: 'Home', address: '1 Promenade, Blackpool FY1 1AA' });
});

test('"Book Again" in My Account keeps the extra stops, and asks only for what is missing', async ({ page }) => {
  await signedIn(page, { trip: { ...PAST, trip: 'oneway', passengers: null, stops: ['4 High St, Blackpool'] } }, '/book?rebook=b1');
  await expect(title(page)).toHaveText('When do you travel?');
  await field(page, 'Flight date').fill(day(20).iso);
  await field(page, 'Flight departs').fill('07:00');
  await tap(page, 'Continue');
  await expect(title(page)).toHaveText('Where and who?');
  await expect(field(page, 'Extra stop 1 address')).toHaveValue('4 High St, Blackpool');
  await num(page, 'Passengers', '3');
  await tap(page, 'Continue');
  await expect(title(page)).toHaveText('Check and book');
});

test('if the account details cannot be loaded, booking works as normal', async ({ page }) => {
  await signedIn(page);
  await page.unroute('**/api/account/booking-prefill*');
  await page.route('**/api/account/booking-prefill*', (r) => r.fulfill({ status: 500, json: {} }));
  await page.reload();
  await toConfirm(page);
});

// ── EV Executive or Standard ─────────────────────────────────────────────────

test('vehicle: the customer compares, chooses Standard and books it at its own price', async ({ page }) => {
  await offerStandard(page);
  await expect(form(page)).toContainText('1 of 5');
  await expect(form(page).getByRole('button', { name: /^Manchester/ })).toContainText('from £61');
  await expect(form(page).getByRole('button', { name: /^Newcastle/ })).toHaveText(/Newcastle£250/); // Standard has no price there
  await toVehicle(page, /^Manchester/, '2', '1');
  const exec = form(page).getByRole('button', { name: /EV Executive.*Premium/ }), std = form(page).getByRole('button', { name: /Standard.*lower price/ });
  await expect(exec).toContainText('£90');
  await expect(std).toContainText('£61');
  await expect(std).toContainText('Save £29');
  await tap(page, 'Continue');
  await expect(form(page).getByText('Please choose a vehicle.')).toBeVisible(); // never chosen for them
  await exec.click();
  await expect(form(page).locator('.cb-foot-price')).toContainText('£90');
  await std.click();
  await expect(form(page).locator('.cb-foot-price')).toHaveText(/^£61/);
  await tap(page, 'Continue');
  await expect(title(page)).toHaveText('Check and book');
  await expect(form(page).locator('.cb-rows')).toContainText('Standard');
  await expect(form(page).locator('#cbOrderLine')).toContainText('£61');
  await field(page, 'Full name').fill('Sam Smith');
  await field(page, 'Mobile number').fill('07700 900123');
  await form(page).getByRole('checkbox').check();
  await form(page).locator('#cbSubmit').click();
  await expect(title(page)).toHaveText('Booking request received');
  expect(lastBody.vehicle_class).toBe('standard');
});

test('vehicle: a bigger party is offered the larger Standard vehicle and told why not EV Executive', async ({ page }) => {
  await offerStandard(page);
  await toVehicle(page, /^Manchester/, '6', '2');
  const exec = form(page).getByRole('button', { name: /EV Executive.*Premium/ });
  await expect(exec).toBeDisabled();
  await expect(exec).toContainText('up to 4 passengers');
  await expect(form(page).getByRole('button', { name: /Standard.*lower price/ })).toContainText('£101');
});

test('vehicle: where Standard has no price it says so and offers EV Executive', async ({ page }) => {
  await offerStandard(page);
  await toVehicle(page, /^Newcastle/, '2', '1');
  const std = form(page).getByRole('button', { name: /Standard.*lower price/ });
  await expect(std).toBeDisabled();
  await expect(std).toContainText('not available for one way to Newcastle Airport');
  await form(page).getByRole('button', { name: /EV Executive.*Premium/ }).click();
  await tap(page, 'Continue');
  await expect(form(page).locator('#cbOrderLine')).toContainText('£250');
});

test('vehicle: changing the party later asks again if the car no longer fits', async ({ page }) => {
  await offerStandard(page);
  await toVehicle(page, /^Manchester/, '2', '1');
  await form(page).getByRole('button', { name: /EV Executive.*Premium/ }).click();
  await tap(page, 'Continue');
  await tap(page, 'Change travelling');
  await num(page, 'Passengers', '6');
  await tap(page, 'Continue');
  await expect(title(page)).toHaveText('Choose your vehicle');
});

test('vehicle: a Standard link starts with Standard chosen; with no Standard it changes nothing', async ({ page }) => {
  await offerStandard(page, '/book?vehicle=standard');
  await toVehicle(page, /^Manchester/, '2', '1');
  await expect(form(page).getByRole('button', { name: /Standard.*lower price/ })).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => sessionStorage.clear());
  await page.route('**/api/config*', (r) => r.fulfill({ json: CONFIG }));
  await page.goto('/book?vehicle=standard');
  await expect(form(page)).toContainText('1 of 4');
  await toConfirm(page);
  await form(page).getByRole('checkbox').check();
  await form(page).locator('#cbSubmit').click();
  await expect(title(page)).toHaveText('Booking request received');
  expect('vehicle_class' in lastBody).toBe(false);
});
