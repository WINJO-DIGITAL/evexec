'use strict';

// The one EV Exec site chrome: header (with dropdowns), full-screen mobile
// menu and footer. Modelled on the original homepage header (floating pill
// nav, gold underline links, gold gradient Book button, full-screen overlay
// menu with a gold close button) so every page looks like the same site.
//
// build.js writes it into the generated pages and injects it between
// <!-- evx:header --> / <!-- evx:footer --> markers in the hand-maintained
// pages (homepage, terms, privacy, blog, articles, my booking). Styles live in
// public/css/chrome.css, behaviour in public/js/site.js.

const { BUSINESS, RATING, AREAS, PRICES, FLEET, REVIEWS, STANDARD } = require('./data');

const chevron = '<svg class="evx-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
const userIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1.6-4 4.2-6 8-6s6.4 2 8 6"/></svg>';
// Google's "G" mark, used wherever the site mentions Google reviews.
const GOOGLE_G_PATHS = '<path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>';
const googleG = (cls) => `<svg class="${cls}" viewBox="0 0 48 48" aria-hidden="true">${GOOGLE_G_PATHS}</svg>`;

// Navigation structure (user-specified, 2026-10-03).
const MENU = [
  {
    key: 'services', label: 'Services', items: [
      { label: 'Airport Transfers', href: '/airport-transfers', sub: 'Fixed prices, door to door', img: 'airport' },
      { label: 'Corporate Travel', href: '/corporate-travel', sub: 'Business and executive travel, invoiced', img: 'corporate' },
      { label: 'Private Hire', href: '/private-hire', sub: 'Pre-booked journeys across the North West', img: 'private-hire' },
      { label: 'Event & Concert Transfers', href: '/event-transfers', sub: 'There and back, with the ride home booked', img: 'events' },
    ],
    more: { label: 'Long-Distance Transfers', href: '/long-distance-transfers', sub: 'Door to door, anywhere in the UK', img: 'long-distance' },
  },
  {
    key: 'prices', label: 'Prices', items: [
      { label: 'Prices', href: '/prices', sub: 'Fixed airport prices from the Fylde Coast' },
      { label: 'How Pricing Works', href: '/prices#how-pricing-works', sub: 'What is included, returns and payment' },
      { label: 'Get a Quote', href: '/quote', sub: 'For any journey not on the price list' },
    ],
  },
  { key: 'fleet', label: 'Fleet', href: '/fleet' },
  {
    key: 'areas', label: 'Areas', items: [
      { label: 'Blackpool', href: '/areas#blackpool', sub: 'Bispham, North Shore, South Shore, Marton' },
      { label: 'Fylde Coast', href: '/areas', sub: 'Every area we cover' },
      ...AREAS.filter((a) => a.slug).map((a) => ({ label: a.name, href: `/${a.slug}` })),
    ],
  },
  { key: 'reviews', label: 'Reviews', href: '/reviews' },
];

// Desktop menus open as wide panels under the header (Apple-style): large
// primary links on the left, related links and real facts (prices, fleet,
// rating) beside them, and the next step on the right. Phones keep the
// full-screen menu built from MENU below.
const megaCol = (title, body, cls = '') => `<div class="evx-mega-col${cls}"><p class="evx-mega-h">${title}</p>${body}</div>`;
const ext = (href) => (/^https?:/.test(href) ? ' target="_blank" rel="noopener"' : '');
const megaBig = (links) => `<ul class="evx-mega-big">${links.map(([label, href]) => `<li><a href="${href}"${ext(href)}>${label}</a></li>`).join('')}</ul>`;
const megaList = (rows) => `<ul class="evx-mega-list">${rows.map(([label, href, note]) => `<li><a href="${href}"${ext(href)}><span>${label}</span>${note ? `<em>${note}</em>` : ''}</a></li>`).join('')}</ul>`;
const airportRows = Object.values(PRICES).map((p) => [p.short || p.name, p.slug ? `/${p.slug}` : '/prices', `£${p.oneWay}`]);
function megaNext(book) {
  return megaCol('Next step', megaList([
    ['Book a transfer', book],
    ['Get a quote', '/quote'],
    [`Call ${BUSINESS.phone}`, `tel:${BUSINESS.phoneIntl}`],
    ['WhatsApp us', BUSINESS.whatsapp],
  ]), ' evx-mega-next');
}
const MEGA = {
  services: (book) => megaCol('Services', megaBig([
    ['Airport Transfers', '/airport-transfers'],
    ['Corporate Travel', '/corporate-travel'],
    ['Private Hire', '/private-hire'],
    ['Event &amp; Concert Transfers', '/event-transfers'],
    ['Long-Distance Transfers', '/long-distance-transfers'],
  ])) + megaCol('Airports', megaList([...airportRows.slice(0, 3), ['All airports', '/airport-transfers']])) + megaNext(book),
  prices: (book) => megaCol('Prices', megaBig([
    ['All Prices', '/prices'],
    ['How Pricing Works', '/prices#how-pricing-works'],
    ['Cancellations', '/prices#cancellations'],
    ['Get a Quote', '/quote'],
  ])) + megaCol('Fixed prices, one way', megaList(airportRows)) + megaNext(book),
  fleet: (book) => megaCol('Fleet', megaBig([['Explore the Fleet', '/fleet'], ['Prices', '/prices'], ...(STANDARD.live ? [['Standard Cars', '/standard']] : [])])) +
    megaCol('The cars', megaList(FLEET.map((v) => [v.name, '/fleet', `${v.pax} passengers &middot; ${v.cases} cases`]))) + megaNext(book),
  areas: (book) => megaCol('Areas', megaBig([['All Areas', '/areas'], ['Blackpool', '/areas#blackpool']])) +
    megaCol('Towns', megaList(AREAS.filter((a) => a.slug).map((a) => [a.name, `/${a.slug}`]))) + megaNext(book),
  reviews: (book) => megaCol('Reviews', megaBig([['Read Reviews', '/reviews'], ['Leave a Review', BUSINESS.googleReview]])) +
    megaCol('Rated on Google', `<a class="evx-mega-rating" href="${BUSINESS.googleProfile}" target="_blank" rel="noopener">${googleG('evx-g')}<span class="evx-stars" aria-hidden="true">★★★★★</span> ${RATING.value} &middot; ${RATING.count} reviews</a><blockquote class="evx-mega-quote">&ldquo;${REVIEWS[0].text}&rdquo;<cite>${REVIEWS[0].name}, Google review</cite></blockquote>`) + megaNext(book),
};

// Phone menu: the main pages in large type with a real fact beside each, and
// photos, prices or towns inside the ones that open.
const mIcon = (d) => `<svg class="evx-mi" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const M_ICONS = {
  booking: mIcon('<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2.8h6V4M9 10h6M9 14h6"/>'),
  account: mIcon('<path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1.6-4 4.2-6 8-6s6.4 2 8 6"/>'),
  help: mIcon('<circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.6 2.3c-.8.4-1.2.9-1.2 1.8M12 16.8v.1"/>'),
  call: mIcon('<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>'),
  whatsapp: mIcon('<path d="M20.5 11.7a8.5 8.5 0 0 1-12.6 7.4L3.5 20.5l1.4-4.3a8.5 8.5 0 1 1 15.6-4.5z"/>'),
};
const mRow = (label, href, note) => `<a href="${href}"><span>${label}</span>${note ? `<em>${note}</em>` : ''}</a>`;
const M_BODY = {
  services: (m) => [...m.items, m.more].map((i) => `<a class="evx-mm-photo" href="${i.href}"><img src="/public/images/opt/ev-exec-menu-${i.img}-168.webp" alt="" width="56" height="56" loading="lazy" decoding="async"><span><b>${i.label}</b><small>${i.sub}</small></span></a>`).join(''),
  prices: () => Object.values(PRICES).map((p) => mRow(p.short || p.name, p.slug ? `/${p.slug}` : '/prices', `£${p.oneWay}`)).join('') +
    mRow('All prices and returns', '/prices') + mRow('How pricing works', '/prices#how-pricing-works'),
  areas: (m) => m.items.map((i) => mRow(i.label === 'Fylde Coast' ? 'All areas' : i.label.replace(/&(?!amp;)/g, '&amp;'), i.href)).join(''),
};
const M_FACT = {
  prices: `from £${Math.min(...Object.values(PRICES).map((p) => p.oneWay))}`,
  fleet: STANDARD.live ? 'Electric or Standard' : 'All electric',
  reviews: `<i aria-hidden="true">★</i> ${RATING.value} on Google`,
};
function mobileMenu(book) {
  const main = MENU.map((m) => {
    const fact = M_FACT[m.key] ? `<em>${M_FACT[m.key]}</em>` : '';
    return m.href
      ? `<a class="evx-mm-top" href="${m.href}"><span>${m.label}</span>${fact}</a>`
      : `<details name="evx-mm"><summary class="evx-mm-top"><span>${m.label}</span>${fact}${chevron}</summary><div class="evx-mm-sub">${M_BODY[m.key](m)}</div></details>`;
  }).join('\n');
  return `<div class="evx-mmenu" id="mobileMenu" role="dialog" aria-modal="true" aria-label="Navigation menu">
<div class="evx-mmenu-top"><a class="evx-brand" href="/" aria-label="EV Exec home"><img src="/public/images/opt/ev-exec-logo-160.jpg" alt="" width="48" height="48" loading="lazy" decoding="async"><span class="evx-brand-name">EV EXEC</span></a><button id="menuClose" type="button" aria-label="Close menu"><svg viewBox="0 0 18 18" aria-hidden="true"><path d="M2.5 2.5l13 13M15.5 2.5l-13 13"/></svg></button></div>
<nav class="evx-mmenu-links" aria-label="Mobile">
${main}
<div class="evx-mm-quick"><a href="/booking">${M_ICONS.booking}My Booking</a><a href="/account">${M_ICONS.account}Sign In</a><a href="/faq" id="mobileSupportBtn">${M_ICONS.help}Help</a></div>
</nav>
<div class="evx-mmenu-foot"><a class="evx-btn evx-btn-gold" href="${book}">Book Now</a><a class="evx-btn evx-btn-dark" href="/quote">Get a Quote</a><a class="evx-mm-contact" href="tel:${BUSINESS.phoneIntl}">${M_ICONS.call}${BUSINESS.phone}</a><a class="evx-mm-contact" href="${BUSINESS.whatsapp}" target="_blank" rel="noopener">${M_ICONS.whatsapp}WhatsApp</a></div>
</div>`;
}

function header({ current = '', book = '/book' } = {}) {
  const items = MENU.map((m) => {
    const cur = m.key === current ? ' is-current' : '';
    return `<li class="evx-has-dd evx-mega-li"><button class="evx-navlink${cur}" type="button" aria-expanded="false" aria-controls="evx-dd-${m.key}"${cur ? ' aria-current="page"' : ''}>${m.label}${chevron}</button><div class="evx-dd evx-mega" id="evx-dd-${m.key}" role="region" aria-label="${m.label}">${MEGA[m.key](book)}</div></li>`;
  }).join('');
  return `<!-- evx:header -->
<header class="evx-header" id="siteHeader">
<nav class="evx-nav" aria-label="Main">
<a class="evx-brand" href="/" aria-label="EV Exec home"><img src="/public/images/opt/ev-exec-logo-160.jpg" alt="EV Exec logo" width="64" height="64" decoding="async"><span class="evx-brand-text"><span class="evx-brand-name">EV EXEC</span><span class="evx-brand-motto">Exclusive<i aria-hidden="true"></i>Executive<i aria-hidden="true"></i>Electric</span></span></a>
<ul class="evx-menu">${items}</ul>
<div class="evx-actions">
<a class="evx-phone" href="tel:${BUSINESS.phoneIntl}" aria-label="Call EV Exec on ${BUSINESS.phone}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>${BUSINESS.phone}</a>
<a class="evx-btn evx-btn-dark evx-hide-sm" href="/quote">Get a Quote</a>
<a class="evx-btn evx-btn-gold evx-hide-xs" href="${book}">Book Now</a>
<div class="evx-has-dd evx-account"><button class="evx-icon-btn" type="button" aria-label="Account and help" aria-expanded="false" aria-controls="evx-dd-account">${userIcon}</button>
<div class="evx-dd evx-dd-right" id="evx-dd-account"><a id="navSignInBtn" href="/account"><b>Sign in</b><span>Your trips and invoices</span></a><a id="navAccountBtn" href="/account" style="display:none"><b>My account</b></a><a href="/booking"><b>My booking</b><span>Check a booking with your reference</span></a><a id="navSupportBtn" href="/faq"><b>Help &amp; FAQ</b></a><a href="tel:${BUSINESS.phoneIntl}"><b>Call ${BUSINESS.phone}</b></a></div></div>
<button class="evx-menu-btn" id="menuToggle" type="button" aria-label="Open menu" aria-expanded="false" aria-controls="mobileMenu"><span id="menuToggleLabel">Menu</span></button>
</div>
</nav>
</header>
${mobileMenu(book)}
<!-- /evx:header -->`;
}

// Footer social icons (simple-icons, CC0) and the ways a customer can pay.
// The checkout is Stripe cards only (api/payment, payment_method_types card),
// which covers these cards and wallets. Don't add PayPal, Klarna etc. unless
// the checkout really takes them. Badges: public/images/pay/*.svg.
const SOCIAL = [
  ['Facebook', BUSINESS.facebook, 'M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z'],
  ['Instagram', BUSINESS.instagram, 'M12 0C8.74 0 8.333.015 7.053.072 5.775.132 4.905.333 4.14.63c-.789.306-1.459.717-2.126 1.384S.935 3.35.63 4.14C.333 4.905.131 5.775.072 7.053.012 8.333 0 8.74 0 12s.015 3.667.072 4.947c.06 1.277.261 2.148.558 2.913.306.788.717 1.459 1.384 2.126.667.666 1.336 1.079 2.126 1.384.766.296 1.636.499 2.913.558C8.333 23.988 8.74 24 12 24s3.667-.015 4.947-.072c1.277-.06 2.148-.262 2.913-.558.788-.306 1.459-.718 2.126-1.384.666-.667 1.079-1.335 1.384-2.126.296-.765.499-1.636.558-2.913.06-1.28.072-1.687.072-4.947s-.015-3.667-.072-4.947c-.06-1.277-.262-2.149-.558-2.913-.306-.789-.718-1.459-1.384-2.126C21.319 1.347 20.651.935 19.86.63c-.765-.297-1.636-.499-2.913-.558C15.667.012 15.26 0 12 0zm0 2.16c3.203 0 3.585.016 4.85.071 1.17.055 1.805.249 2.227.415.562.217.96.477 1.382.896.419.42.679.819.896 1.381.164.422.36 1.057.413 2.227.057 1.266.07 1.646.07 4.85s-.015 3.585-.074 4.85c-.061 1.17-.256 1.805-.421 2.227-.224.562-.479.96-.899 1.382-.419.419-.824.679-1.38.896-.42.164-1.065.36-2.235.413-1.274.057-1.649.07-4.859.07-3.211 0-3.586-.015-4.859-.074-1.171-.061-1.816-.256-2.236-.421-.569-.224-.96-.479-1.379-.899-.421-.419-.69-.824-.9-1.38-.165-.42-.359-1.065-.42-2.235-.045-1.26-.061-1.649-.061-4.844 0-3.196.016-3.586.061-4.861.061-1.17.255-1.814.42-2.234.21-.57.479-.96.9-1.381.419-.419.81-.689 1.379-.898.42-.166 1.051-.361 2.221-.421 1.275-.045 1.65-.06 4.859-.06l.045.03zm0 3.678c-3.405 0-6.162 2.76-6.162 6.162 0 3.405 2.76 6.162 6.162 6.162 3.405 0 6.162-2.76 6.162-6.162 0-3.405-2.76-6.162-6.162-6.162zM12 16c-2.21 0-4-1.79-4-4s1.79-4 4-4 4 1.79 4 4-1.79 4-4 4zm7.846-10.405c0 .795-.646 1.44-1.44 1.44-.795 0-1.44-.646-1.44-1.44 0-.794.646-1.439 1.44-1.439.793-.001 1.44.645 1.44 1.439z'],
];
const PAYMENTS = [['visa', 'Visa'], ['mastercard', 'Mastercard'], ['amex', 'American Express'], ['apple-pay', 'Apple Pay'], ['google-pay', 'Google Pay'], ['stripe', 'Stripe']];

function footer() {
  const areas = AREAS.filter((a) => a.slug).map((a) => `<li><a href="/${a.slug}">${a.name}</a></li>`).join('');
  return `<!-- evx:footer -->
<footer class="evx-footer" id="contact">
<div class="evx-foot-grid">
<div class="evx-foot-brand">
<a class="evx-brand" href="/"><img src="/public/images/opt/ev-exec-logo-160.jpg" alt="EV Exec logo" width="56" height="56" loading="lazy"><span class="evx-brand-name evx-gold">EV EXEC</span></a>
<p>Premium airport transfers and private hire from Blackpool &amp; the Fylde Coast, ${STANDARD.live ? 'in premium electric or lower-priced Standard cars' : 'in a fully electric fleet'}.</p>
<p class="evx-foot-rating"><a href="${BUSINESS.googleProfile}" target="_blank" rel="noopener">${googleG('evx-g')}<span class="evx-stars" aria-hidden="true">★★★★★</span> ${RATING.value} on Google &middot; ${RATING.count} reviews</a></p>
<address class="evx-nap"><strong>EV Exec</strong><span>${BUSINESS.address.street}, ${BUSINESS.address.locality} ${BUSINESS.address.postcode}</span><span>Serving Blackpool, Fylde &amp; Wyre</span><a href="tel:${BUSINESS.phoneIntl}">${BUSINESS.phone}</a><a href="mailto:${BUSINESS.email}">${BUSINESS.email}</a><a href="${BUSINESS.whatsapp}" target="_blank" rel="noopener">WhatsApp us</a><a href="${BUSINESS.messenger}" target="_blank" rel="noopener">Message us on Facebook</a></address>
</div>
<div><p class="evx-foot-h">Services</p><ul><li><a href="/airport-transfers">Airport Transfers</a></li><li><a href="/corporate-travel">Corporate Travel</a></li><li><a href="/private-hire">Private Hire</a></li><li><a href="/event-transfers">Event &amp; Concert Transfers</a></li><li><a href="/long-distance-transfers">Long-Distance Transfers</a></li><li><a href="/fleet">Our Fleet</a></li></ul></div>
<div><p class="evx-foot-h">Airports &amp; Prices</p><ul><li><a href="/manchester-airport-transfer-blackpool">Manchester Airport</a></li><li><a href="/liverpool-airport-transfer-blackpool">Liverpool Airport</a></li><li><a href="/leeds-bradford-airport-transfer-blackpool">Leeds Bradford Airport</a></li><li><a href="/prices">All prices</a></li><li><a href="/quote">Get a quote</a></li></ul></div>
<div><p class="evx-foot-h">Areas</p><ul><li><a href="/areas#blackpool">Blackpool</a></li>${areas}<li><a href="/areas">All areas</a></li></ul></div>
<div><p class="evx-foot-h">Company</p><ul><li><a href="/booking">My booking</a></li><li><a href="/reviews">Reviews</a></li><li><a href="/faq">FAQ</a></li><li><a href="/blog">Travel guides</a></li><li><a href="/terms">Terms</a></li><li><a href="/privacy">Privacy</a></li><li><a href="/privacy#cookies" onclick="if(window.evxCookieSettings){evxCookieSettings();return false}">Cookie settings</a></li></ul></div>
</div>
<div class="evx-social">${SOCIAL.map(([name, href, d]) => `<a href="${href}" target="_blank" rel="noopener me" aria-label="EV Exec on ${name}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg></a>`).join('')}</div>
<div class="evx-foot-base"><ul class="evx-pay" aria-label="Ways to pay">${PAYMENTS.map(([file, name]) => `<li><img src="/public/images/pay/${file}.svg" alt="${name}" width="48" height="30" loading="lazy" decoding="async"></li>`).join('')}</ul><p>&copy; ${new Date().getFullYear()} EV Exec. Licensed private hire operator, licence ${BUSINESS.licence}.</p></div>
</footer>
<!-- /evx:footer -->`;
}

function mobileCta({ book = '/book', bookLabel = 'Book Now' } = {}) {
  // Book (or quote) first, then one-tap Call and WhatsApp so a phone visitor can always reach a person.
  return `<!-- evx:cta -->
<div class="evx-mobile-cta" id="evxMobileCta"><a class="evx-btn evx-btn-gold" href="${book}">${bookLabel}</a><a class="evx-btn evx-btn-dark" href="tel:${BUSINESS.phoneIntl}" aria-label="Call EV Exec on ${BUSINESS.phone}">Call</a><a class="evx-btn evx-btn-dark" href="${BUSINESS.whatsapp}" target="_blank" rel="noopener">WhatsApp</a></div>
<!-- /evx:cta -->`;
}

const HEAD = '<link rel="stylesheet" href="/public/css/chrome.css">';
const SCRIPT = '<script defer src="/public/js/site.js"></script>';

module.exports = { header, footer, mobileCta, HEAD, SCRIPT, MENU, googleG };
