/**
 * Browser tests for My Account (/account). The sign-in library and every /api
 * call are answered by the test: no real account or booking is touched.
 */
import { test, expect, type Page } from '@playwright/test';

const iso = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const uk = (d: string) => d.split('-').reverse().join('/');
const trip = (o: Record<string, unknown>) => ({
  ref: 'EVX-AAA111', journey_type: 'To Airport', pickup_location: '1 Example Road, Blackpool FY1 1AA', airport: 'Manchester Airport', dropoff_address: 'Manchester Airport',
  travel_date: iso(5), travel_time: '06:30', passengers: 2, luggage: '2 suitcases', return_journey: false, status: 'Unassigned', quoted_price: 90, payment_status: 'Unpaid',
  payment_method: null, created_at: '2026-12-01T10:00:00Z', flight_number: null, customer_status: 'Trip Confirmed', upcoming: true, return_leg: false, outbound_ref: null,
  stops: [], can_pay: false, cancel: null, driver: null, invoice: null, ...o,
});
const TRIPS = [
  trip({ id: 't-later', ref: 'EVX-LATER1', travel_date: iso(30), customer_status: 'Awaiting Approval', cancel: { url: '/api/booking/cancel?id=t-later&token=x', line: 'Free to cancel until we confirm it.' } }),
  trip({ id: 't-next', ref: 'EVX-NEXT01', can_pay: true, return_journey: true, quoted_price: 170, flight_number: 'LS123', customer_status: 'Driver Confirmed',
    driver: { name: 'Sam', vehicle: 'Tesla Model Y', registration: 'AB12 CDE' }, cancel: { url: '/api/booking/cancel?id=t-next&token=x', line: 'Free cancellation until 06:30 on 01/01/2099.' } }),
  trip({ id: 't-ret', ref: 'EVX-RET001', return_leg: true, outbound_ref: 'EVX-NEXT01', quoted_price: 0, travel_date: iso(12), pickup_location: 'Manchester Airport', dropoff_address: '1 Example Road, Blackpool FY1 1AA' }),
  trip({ id: 't-old', ref: 'EVX-OLD001', travel_date: '2026-06-01', upcoming: false, status: 'Completed', customer_status: 'Trip Completed', payment_status: 'Paid', payment_method: 'Cash', airport: 'Liverpool Airport', dropoff_address: 'Liverpool Airport',
    invoice: { id: 'inv-1', number: 'INV-0001', status: 'Paid', coversReturn: false } }),
];

type Opts = { trips?: unknown[]; signedIn?: boolean; event?: string; fail?: boolean };
let calls: string[] = [], claims: any[] = [];
async function open(page: Page, hash = '', o: Opts = {}) {
  calls = []; claims = [];
  const lib = `window.supabase={createClient(){const user={id:'u1',email:'jo@example.test',user_metadata:{full_name:'Jo Customer',phone:'07000000001'}};
    let s=${o.signedIn === false ? 'null' : "{access_token:'t',user}"},cb;window.__fire=e=>cb(e,s);
    return{auth:{getSession:async()=>({data:{session:s}}),onAuthStateChange(f){cb=f;setTimeout(()=>f('${o.event || 'INITIAL_SESSION'}',s),0)},
    signInWithPassword:async c=>{if(c.password!=='right1234')return{error:{message:'Invalid login credentials'}};s={access_token:'t',user};cb('SIGNED_IN',s);return{}},
    signOut:async()=>{s=null;cb('SIGNED_OUT',null)},updateUser:async()=>({}),resetPasswordForEmail:async()=>({})},storage:{from(){return{}}}}}}`;
  await page.route(/cdn\.jsdelivr\.net|js\.stripe\.com/, (r) => r.fulfill({ contentType: 'text/javascript', body: r.request().url().includes('supabase') ? lib : '' }));
  await page.route('**/api/**', (r) => {
    const p = new URL(r.request().url()).pathname; calls.push(p);
    if (p === '/api/config') return r.fulfill({ json: { supabaseUrl: 'https://x.test', supabaseAnon: 'a' } });
    if (p.endsWith('/profile')) return r.fulfill({ json: { profile: { id: 'u1', full_name: 'Jo Customer', phone: '07000000001' } } });
    if (p.endsWith('/journeys')) return o.fail ? r.fulfill({ status: 500, json: { error: 'x' } }) : r.fulfill({ json: { journeys: o.trips || TRIPS, regular: o.trips ? [] : [{ id: 't-old', direction: 'to', trip: 'oneway', airport: 'Liverpool Airport', address: '1 Example Road, Blackpool, FY1 1AA', passengers: 2, bags: 2, stops: [], times: 1 }] } });
    if (p.endsWith('/addresses')) return r.fulfill({ json: { addresses: [{ id: 'a1', label: 'Home', address: '1 Example Road, Blackpool FY1 1AA' }] } });
    if (p.endsWith('/invoices')) return r.fulfill({ json: { invoices: [{ id: 'inv-1', number: 'INV-0001', issueDate: '2026-06-01', status: 'Paid', total: 95, route: 'Blackpool → Liverpool Airport' }] } });
    if (p.endsWith('/claim-booking')) { const b = JSON.parse(r.request().postData() || '{}'); claims.push(b); return b.phone ? r.fulfill({ json: { ok: true } }) : r.fulfill({ status: 403, json: { error: 'phone_required', message: 'Enter the phone number used when booking, so we know it\'s yours.' } }); }
    return r.fulfill({ json: {} });
  });
  await page.goto('/account' + hash);
}
const view = (page: Page) => page.locator('#view');

test('home leads with the soonest trip, what is owed, the driver and the actions', async ({ page }) => {
  await open(page);
  const card = view(page).locator('.card').first();
  await expect(view(page).getByRole('heading', { name: 'Hello, Jo' })).toBeVisible();
  await expect(card).toContainText('In 5 days');
  await expect(card).toContainText('06:30');
  await expect(card).toContainText(uk(iso(5)));
  for (const [label, value] of [['Driver', 'Sam'], ['Car', 'AB12 CDE'], ['Flight', 'LS123'], ['Reference', 'EVX-NEXT01']])
    await expect(card.locator('.fact').filter({ has: page.locator('small', { hasText: new RegExp(`^${label}$`) }) })).toContainText(value);
  await expect(card.locator('.pay')).toContainText(/To pay\s*Both trips, there and back\s*£170\.00/);
  await expect(card.getByRole('link', { name: 'Choose Card or Cash' })).toHaveAttribute('href', '/booking?id=t-next');
  const again = view(page).getByRole('link', { name: /Home to Liverpool/ });
  await expect(again).toHaveAttribute('href', '/book?rebook=t-old');
  await expect(again).toContainText('One way · 2 passengers');
  expect(calls.filter((c) => c.endsWith('/journeys'))).toHaveLength(1);
});

test('Book is always one tap away', async ({ page, isMobile }) => {
  await open(page, '#account');
  await expect(page.locator(isMobile ? '#bottomNav' : '.top-nav').getByRole('link', { name: /^Book/ })).toBeVisible();
  await expect(page.locator(isMobile ? '.top-nav' : '#bottomNav')).toBeHidden();
});

test('trips are split into upcoming (soonest first) and past', async ({ page }) => {
  await open(page, '#trips');
  await expect(view(page).locator('.trip-row')).toHaveCount(3);
  await expect(view(page).locator('.trip-row').first()).toContainText('£170.00 to pay');
  await expect(view(page).locator('.trip-row').nth(1)).toContainText('Included in your outbound fare');
  await view(page).getByRole('button', { name: 'Past (1)' }).click();
  await expect(view(page).locator('.trip-row')).toHaveCount(1);
  await expect(view(page).locator('.trip-row')).toContainText('01/06/2026');
});

test('the search box keeps its cursor while typing', async ({ page }) => {
  await open(page, '#trips', { trips: [...TRIPS, ...[1, 2, 3].map((i) => trip({ id: 'x' + i, ref: 'EVX-X' + i, dropoff_address: 'Leeds Bradford Airport', airport: 'Leeds Bradford Airport' }))] });
  await page.getByLabel('Search trips').pressSequentially('leeds');
  await expect(page.getByLabel('Search trips')).toHaveValue('leeds');
  await expect(view(page).locator('.trip-row')).toHaveCount(3);
});

test('a trip has its own page: driver, return, cancel, calendar', async ({ page, isMobile }) => {
  await open(page, '#trips');
  await view(page).locator('.trip-row').first().click();
  await expect(page).toHaveURL(/#trip\/t-next$/);
  for (const t of ['AB12 CDE', 'LS123', 'EVX-NEXT01', 'Both trips, there and back', 'Free cancellation until 06:30 on 01/01/2099.']) await expect(view(page)).toContainText(t);
  await expect(view(page).getByRole('heading', { name: 'Return Trip' })).toBeVisible();
  await expect(view(page).getByRole('link', { name: 'Cancel This Trip' })).toHaveAttribute('href', /\/api\/booking\/cancel\?id=t-next/);
  const dl = page.waitForEvent('download');
  await view(page).getByRole('button', { name: 'Add to Calendar' }).click();
  const f = await dl; expect(f.suggestedFilename()).toBe('EV-Exec-EVX-NEXT01.ics');
  const text = (await import('node:fs')).readFileSync((await f.path())!, 'utf8');
  expect(text).toMatch(/DTSTART:\d{8}T\d{6}Z/);
  await page.getByRole('button', { name: 'Back' }).first().click();
  await expect(page).toHaveURL(/#trips$/);
});

test('a past trip offers to book again and shows its invoice, not cancel or pay', async ({ page }) => {
  await open(page, '#trip/t-old');
  await expect(view(page).getByRole('link', { name: 'Book This Trip Again' })).toHaveAttribute('href', '/book?rebook=t-old');
  await expect(view(page).getByRole('button', { name: 'View Invoice' })).toBeVisible();
  await expect(view(page).getByText(/Cancel This Trip|Choose Card or Cash/)).toHaveCount(0);
});

test('adding a phone booking opens the phone number box', async ({ page }) => {
  await open(page);
  await view(page).locator('#addBooking summary').click();
  await expect(page.getByLabel('Phone number used when booking')).toBeHidden();
  await page.getByLabel('Booking reference').fill('evx-abc123');
  await page.getByLabel('Booking reference').press('Enter');
  await page.getByLabel('Phone number used when booking').fill('07000000001');
  await view(page).getByRole('button', { name: 'Add Booking' }).click();
  await expect(page.getByText(/Booking added/)).toBeVisible();
  expect(claims).toEqual([{ ref: 'EVX-ABC123', phone: '' }, { ref: 'EVX-ABC123', phone: '07000000001' }]);
});

test('coming back to the tab does not reload the page or wipe what was typed', async ({ page }) => {
  await open(page, '#account/profile');
  await view(page).getByLabel('Full name').fill('Jo New');
  await page.evaluate(() => (window as any).__fire('SIGNED_IN'));
  await page.waitForTimeout(200);
  await expect(view(page).getByLabel('Full name')).toHaveValue('Jo New');
});

test('Enter signs in, and a wrong password is explained', async ({ page }) => {
  await open(page, '', { signedIn: false });
  await page.locator('#siEmail').fill('jo@example.test');
  await page.locator('#siPassword').fill('wrong');
  await page.locator('#siPassword').press('Enter');
  await expect(page.locator('#siMsg')).toContainText('do not match');
  await page.locator('#siPassword').fill('right1234');
  await page.locator('#siPassword').press('Enter');
  await expect(view(page).getByRole('heading', { name: 'Hello, Jo' })).toBeVisible();
  await page.goto('/account#account');
  await view(page).getByRole('button', { name: 'Sign Out' }).click();
  await page.locator('#cdConfirm').click();
  await expect(page.locator('#authGate')).toBeVisible();
  await expect(view(page)).toBeEmpty();
});

test('a password reset link opens the new-password screen', async ({ page }) => {
  await open(page, '#access_token=x&type=recovery', { event: 'PASSWORD_RECOVERY' });
  await expect(view(page).getByRole('heading', { name: 'Choose a new password' })).toBeVisible();
  await page.locator('#newPwd').fill('newpass12');
  await page.locator('#newPwd2').fill('newpass12');
  await page.locator('#newPwd2').press('Enter');
  await expect(view(page).getByRole('heading', { name: 'Hello, Jo' })).toBeVisible();
});

test('a failed load says so and offers to try again, not "no trips"', async ({ page }) => {
  await open(page, '', { fail: true });
  await expect(view(page)).toContainText('We could not load your trips');
  await expect(view(page).getByRole('button', { name: 'Try Again' })).toBeVisible();
  await expect(view(page)).not.toContainText('No trips booked');
});

test('no page scrolls sideways', async ({ page }) => {
  await open(page);
  for (const h of ['home', 'trips', 'trip/t-next', 'account', 'account/profile', 'account/addresses', 'account/invoices', 'account/notifications', 'account/security', 'account/payments']) {
    await page.goto('/account#' + h);
    await page.waitForTimeout(80);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), h).toBeLessThanOrEqual(0);
  }
});

test('missing details say so: no driver yet, and a flight number to send for an airport pickup', async ({ page }) => {
  await open(page, '#trip/t-x', { trips: [trip({ id: 't-x', journey_type: 'From Airport', pickup_location: 'Manchester Airport', dropoff_address: '1 Example Road' })] });
  await expect(view(page).locator('.fact', { hasText: 'Driver and car' })).toContainText('To be assigned');
  await expect(view(page).locator('.fact', { hasText: 'Flight' })).toContainText('Not given yet');
  await expect(view(page).getByRole('link', { name: 'Send It' })).toHaveAttribute('href', /wa\.me.*EVX-AAA111/);
});

test('on a phone, payment comes straight after the journey', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phone layout');
  await open(page, '#trip/t-next');
  const y = async (sel: string) => (await view(page).locator(sel).boundingBox())!.y;
  expect(await y('.s-main')).toBeLessThan(await y('.s-pay'));
  expect(await y('.s-pay')).toBeLessThan(await y('.s-driver'));
});

test('the points scheme is gone, and an old link to it opens Home', async ({ page }) => {
  await open(page, '#account/rewards');
  await expect(view(page)).toContainText('Hello, Jo');
  await expect(view(page)).not.toContainText(/points|tier|CO₂/i);
  await page.goto('/account#account');
  await expect(view(page)).toContainText('Saved Cards');
  await expect(view(page)).not.toContainText(/points|tier/i);
});

test('the account options are plain titles, with no line underneath', async ({ page }) => {
  await open(page, '#account');
  await expect(view(page).locator('.row-group .row')).toHaveText(['Profile', 'Saved Addresses', 'Password', 'Messages From Us', 'Invoices', 'Saved Cards', 'WhatsApp Us', 'Call Us', 'Common Questions']);
  await expect(view(page)).toContainText('jo@example.test');
});
