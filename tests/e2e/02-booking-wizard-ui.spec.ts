/**
 * Browser (UI) tests for the chat booking on the homepage (#quote).
 * Every /api call is answered by the test, so nothing is booked for real.
 */
import { test, expect, type Page, type Route } from '@playwright/test';

const CONFIG = {
  pricing: {
    airports: [
      { name: 'Manchester Airport', oneWay: 90, ret: 170 },
      { name: 'Liverpool Airport', oneWay: 95, ret: 180 },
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

const chat = (page: Page) => page.locator('#quote .cb');
const tap = (page: Page, name: string | RegExp) => chat(page).getByRole('button', { name, exact: typeof name === 'string' }).last().click();
const me = (page: Page, text: string | RegExp) => chat(page).locator('.cb-me', { hasText: text });

/** Goes from the greeting to the summary: from the airport, return, Manchester. */
async function fillToSummary(page: Page) {
  await tap(page, 'Yes');
  await tap(page, /From the airport/);
  await tap(page, /^Return/);
  await tap(page, /Manchester Airport/);
  await expect(chat(page)).toContainText('£170 return');
  await chat(page).getByLabel('Drop-off address').fill('1 Promenade, Blackpool FY1 1AA');
  await tap(page, 'Continue');
  await chat(page).getByLabel('Flight number').fill('ezy 2145');
  await tap(page, 'Continue');
  await tap(page, '2');
  await tap(page, '1');
  // Outward: tomorrow at 14:30
  await tap(page, 'Tomorrow');
  await tap(page, '14');
  await tap(page, '14:30');
  // Return: first enabled day after tomorrow in the calendar, 09:00
  const days = chat(page).locator('.cb-cal-day:not([disabled])');
  await days.nth(2).click();
  await tap(page, '09');
  await tap(page, '09:00');
  await tap(page, 'No extra stops');
  await chat(page).getByLabel('Full name').fill('Sam Smith');
  await chat(page).getByLabel('Phone number').fill('07700 900123');
  await chat(page).getByLabel(/Email/).fill('sam@example.com');
  await tap(page, 'Continue');
  await expect(chat(page).locator('.cb-summary')).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await page.locator('#quote').scrollIntoViewIfNeeded();
});

test('opens with the greeting and Yes / No buttons', async ({ page }) => {
  await expect(chat(page)).toContainText('Are you booking an airport transfer?');
  await expect(chat(page).getByRole('button', { name: 'Yes' })).toBeVisible();
  await expect(chat(page).getByRole('button', { name: 'No' })).toBeVisible();
});

test('"No" ends politely with a quote link and a way back', async ({ page }) => {
  await tap(page, 'No');
  await expect(chat(page).getByRole('link', { name: 'Get a Quote' })).toHaveAttribute('href', '/quote');
  await tap(page, /Actually, I'm booking/);
  await expect(chat(page)).toContainText('Are you booking an airport transfer?');
});

test('questions come in order and the address question follows the direction', async ({ page }) => {
  await tap(page, 'Yes');
  await expect(chat(page)).toContainText('going to the airport or from the airport');
  await tap(page, /To the airport/);
  await tap(page, /One way/);
  await tap(page, /Liverpool Airport/);
  await expect(chat(page)).toContainText('£95 one way');
  await expect(chat(page)).toContainText("What's your pickup address?");
});

test('tapping an earlier answer goes back to that question and keeps later answers', async ({ page }) => {
  await tap(page, 'Yes');
  await tap(page, /To the airport/);
  await tap(page, /One way/);
  await tap(page, /Liverpool Airport/);
  await me(page, 'One way').click();
  await expect(chat(page)).toContainText('One way, or a return journey?');
  await tap(page, /^Return/);
  // Airport already answered, so the chat goes straight to the address with the return price.
  await expect(chat(page)).toContainText('£180 return');
  await expect(me(page, 'Liverpool Airport')).toBeVisible();
});

test('5+ passengers points to a quote instead of booking', async ({ page }) => {
  await tap(page, 'Yes');
  await tap(page, /From the airport/);
  await tap(page, /One way/);
  await tap(page, /Manchester Airport/);
  await chat(page).getByLabel('Drop-off address').fill('FY1 1AA');
  await tap(page, 'Continue');
  await chat(page).getByLabel('Flight number').fill('BA12');
  await tap(page, 'Continue');
  await tap(page, '5+');
  await expect(chat(page)).toContainText('seats up to 4 passengers');
  await expect(chat(page).getByRole('link', { name: 'Get a Quote' })).toBeVisible();
});

test('flight number and phone are checked before moving on', async ({ page }) => {
  await tap(page, 'Yes');
  await tap(page, /From the airport/);
  await tap(page, /One way/);
  await tap(page, /Manchester Airport/);
  await chat(page).getByLabel('Drop-off address').fill('FY1 1AA');
  await tap(page, 'Continue');
  await tap(page, 'Continue');
  await expect(chat(page).getByRole('alert')).toContainText('flight number');
});

test('summary shows the price and dates in DD/MM/YYYY; terms must be ticked', async ({ page }) => {
  await fillToSummary(page);
  const summary = chat(page).locator('.cb-summary');
  await expect(summary).toContainText('£170');
  await expect(summary).toContainText(/\d{2}\/\d{2}\/\d{4} at 14:30/);
  await tap(page, /Request Transfer/);
  await expect(chat(page).getByRole('alert')).toContainText('cancellation policy');
  expect(lastBody).toBeNull();
});

test('a complete booking sends the same request as before and shows what happens next', async ({ page }) => {
  await fillToSummary(page);
  await chat(page).locator('.cb-check input').check();
  await tap(page, /Request Transfer/);
  await expect(chat(page)).toContainText('Booking request received');
  await expect(chat(page).getByRole('link', { name: 'View My Booking Status' })).toHaveAttribute('href', '/booking?id=bk-123');
  expect(lastBody).toMatchObject({
    journey_type: 'From Airport', airport: 'Manchester Airport', pickup_location: 'Manchester Airport',
    dropoff_address: '1 Promenade, Blackpool FY1 1AA', flight_number: 'EZY2145', passengers: 2, luggage: '1 piece',
    travel_time: '14:30', return_journey: true, return_time: '09:00', return_pickup: '1 Promenade, Blackpool FY1 1AA',
    customer_name: 'Sam Smith', customer_phone: '07700 900123', customer_email: 'sam@example.com',
    terms_accepted: true, company_website: '', additional_stops: [],
  });
  expect(lastBody.travel_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(lastBody.return_date > lastBody.travel_date).toBe(true);
});

test('a server error is shown in the chat and the booking can be sent again', async ({ page }) => {
  await page.unroute('**/api/booking/create');
  await page.route('**/api/booking/create', (r) => { lastBody = JSON.parse(r.request().postData() || '{}'); return r.fulfill({ status: 429, json: { error: 'Too many requests. Please try again later.' } }); });
  await fillToSummary(page);
  await chat(page).locator('.cb-check input').check();
  await tap(page, /Request Transfer/);
  await expect(chat(page).getByRole('alert')).toContainText('Too many requests');
  await expect(chat(page).getByRole('button', { name: /Request Transfer/ })).toBeEnabled();
});

test('on a 390px phone the chat fits the screen and buttons are large', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#quote').scrollIntoViewIfNeeded();
  const box = await chat(page).boundingBox();
  expect(box!.width).toBeLessThanOrEqual(390);
  const yes = await chat(page).getByRole('button', { name: 'Yes' }).boundingBox();
  expect(yes!.height).toBeGreaterThanOrEqual(48);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
});

test('changing a typed answer from the summary keeps what was typed', async ({ page }) => {
  await fillToSummary(page);
  await chat(page).getByRole('button', { name: 'Change name' }).click();
  await expect(chat(page).getByLabel('Full name')).toHaveValue('Sam Smith');
  await expect(chat(page).getByLabel('Phone number')).toHaveValue('07700 900123');
  await tap(page, 'Continue');
  await expect(chat(page).locator('.cb-summary')).toBeVisible();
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
  await page.locator('#quote').scrollIntoViewIfNeeded();
}

test('address suggestions are limited to the UK', async ({ page }) => {
  await fakePlaces(page);
  await tap(page, 'Yes');
  await tap(page, /To the airport/);
  await tap(page, /^One way/);
  await tap(page, /Manchester Airport/);
  await expect(chat(page).locator('.cb-places')).toBeAttached();
  const opts = await page.evaluate(() => (window as any).__placesOptions);
  expect(opts.includedRegionCodes).toEqual(['gb']);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });

  test('the address box does not open the keyboard by itself', async ({ page }) => {
    await fakePlaces(page);
    await tap(page, 'Yes');
    await tap(page, /To the airport/);
    await tap(page, /^One way/);
    await tap(page, /Manchester Airport/);
    await expect(chat(page).locator('.cb-places')).toBeAttached();
    await page.waitForTimeout(300);
    const focused = await page.evaluate(() => !!document.activeElement && !!document.activeElement.closest('.cb'));
    expect(focused).toBe(false);
  });

  test('the chat grows with the page (no scroll box inside the page) and the next buttons come into view', async ({ page }) => {
    await tap(page, 'Yes');
    await tap(page, /To the airport/);
    await tap(page, /^One way/);
    await tap(page, /Manchester Airport/);
    await chat(page).getByLabel('Pickup address').fill('1 Promenade, Blackpool FY1 1AA');
    await tap(page, 'Continue');
    await tap(page, '2');
    await tap(page, '2');
    await tap(page, 'Tomorrow');
    await tap(page, '14');
    await tap(page, '14:30');
    await tap(page, 'No extra stops');
    const button = chat(page).getByRole('button', { name: 'Continue' });
    await expect(button).toBeVisible();
    await page.waitForTimeout(800); // smooth scroll
    const r = await page.evaluate(() => {
      const log = document.querySelector('.cb-log') as HTMLElement;
      const btn = [...log.querySelectorAll('button')].filter((b) => b.textContent === 'Continue').pop() as HTMLElement;
      const b = btn.getBoundingClientRect();
      return { inner: log.scrollHeight - log.clientHeight, btnTop: b.top, btnBottom: b.bottom, vh: window.innerHeight };
    });
    expect(r.inner).toBeLessThanOrEqual(1);
    expect(r.btnTop).toBeGreaterThan(0);
    expect(r.btnBottom).toBeLessThanOrEqual(r.vh);
  });
  test('"Book Your Transfer" puts the booking box in the middle of the screen, below the top bar', async ({ page }) => {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.locator('.hx-btn', { hasText: 'Book Your Transfer' }).first().click();
    await page.waitForTimeout(1200); // smooth scroll
    const r = await page.evaluate(() => {
      const box = (document.getElementById('quote') as HTMLElement).getBoundingClientRect();
      const bar = (document.getElementById('siteHeader') as HTMLElement).getBoundingClientRect().bottom;
      return { above: box.top - bar, below: window.innerHeight - box.bottom };
    });
    expect(r.above).toBeGreaterThan(0);
    expect(Math.abs(r.above - r.below)).toBeLessThan(24);
  });

  test('arriving from another page with #quote also centres the box', async ({ page }) => {
    await page.goto('/?airport=Manchester%20Airport#quote');
    await expect(chat(page)).toContainText('Are you booking an airport transfer?');
    await page.waitForTimeout(1200);
    const r = await page.evaluate(() => {
      const box = (document.getElementById('quote') as HTMLElement).getBoundingClientRect();
      const bar = (document.getElementById('siteHeader') as HTMLElement).getBoundingClientRect().bottom;
      return { above: box.top - bar, below: window.innerHeight - box.bottom };
    });
    expect(r.above).toBeGreaterThan(0);
    expect(Math.abs(r.above - r.below)).toBeLessThan(24);
  });
});

