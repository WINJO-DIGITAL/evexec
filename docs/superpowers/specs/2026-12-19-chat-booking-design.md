# Chat-style booking on the homepage (design)

Approved by the owner 19/12/2026. Preview first; nothing goes to production until approved.

## Intent

Replace the homepage's 3-step booking form (`#quote` in `index.html`) with a messaging-style booking: one question at a time, answered with large buttons, typing only for the flight number, address search and contact details. Aim: more completed bookings from phone visitors.

## Goals

- Chat bubbles, smooth scroll, instant feedback on taps, any earlier answer can be edited (tap your reply → the chat rewinds to that question, later answers kept where still valid).
- Same booking result as today: same `/api/booking/create` payload, same price, same server checks.
- Mobile-first, keyboard accessible, house date style (DD/MM/YYYY, 24-hour HH:MM, UK time).

## Non-goals / anti-goals

- No change to the API, database, emails, other operators' sites (`lib/tenantSite.js`) or the `/quote` page.
- Never promise WhatsApp or an instant confirmation: a website booking is a request until the office accepts it.
- No date-picker library (they default to US formats); no heavy bundle on the homepage.

## Flow (strict order)

1. "Hello! Are you booking an airport transfer?" Yes / No. No → polite message + links to Get a Quote and the phone number; flow ends (with "Start again").
2. "Are you going to the airport or from the airport?" To / From.
3. "One way or return?" One way / Return.
4. "Which airport?" Buttons from the operator's own price list (`/api/config` `pricing.airports`, fallback built-in list), each showing one-way or return price, plus "Other UK airport" (price on request). `?airport=` preselects (highlighted), `?direction=` answers step 2 is NOT auto-skipped (customer still taps).
5. Address: "What's your pickup address?" (to) / "What's your drop-off address?" (from). Google Places autocomplete (UK only); a typed address/postcode without picking a suggestion is accepted. Signed-in customers see saved-address chips.
6. Flight number (From airport only): text field, required. Return trip that comes back via the airport (To airport + return): return flight number asked at step 9.
7. "How many passengers?" 1, 2, 3, 4, 5+ . 5+ → explain each car seats 4, offer Get a Quote / Call, or pick a smaller number.
8. "How many suitcases?" 0–4 + "More" (number input, 5–8).
9. "When do you need the transfer?" Quick buttons Today / Tomorrow / In 2 hours (sets date + time) / Pick a date (Monday-first calendar, past days disabled); then time: hour buttons 00–23 then minute buttons 00–55 in 5s. Shown as "Fri 26/12/2026 at 14:30". Time already passed today is refused. If Return: same picker for the return date/time (not before outbound), then return flight number when the return leg is an airport pickup.
10. "Any extra stops?" No / Add a stop (+£N each, from pricing). Up to 5 stop addresses, then Done.
11. "Almost done — just need your details." Full name, phone (required, UK check), email (optional, as today; hint that confirmation comes by email). Honeypot field kept.
12. Summary card: every answer, price ("£X fixed" or "price confirmed before booking"), cancellation policy box + unticked terms checkbox (same wording as today), **Request Booking** button. Loading state; server errors shown in the chat.
13. Success: "Request received" + what happens next (office reviews, confirmation email once accepted, pay by card or cash from the booking page) + View My Booking Status link.

"Book again" (`?rebook=<id>`) prefills airport, direction, return, passengers, bags, address and jumps to the date step.

## Approaches considered

- **A. React + TypeScript, bundled to one file with esbuild, Preact as the React runtime (chosen).** Source is standard React/TSX (drop-in for a React project); shipped bundle ~15–20 KB gz; no build change for the rest of the site (bundle committed, like `tw.min.css`).
- B. React + ReactDOM proper: ~60 KB gz extra on the homepage; rejected for page weight.
- C. Vanilla JS like the current wizard: smallest, but the owner asked for React + TypeScript.

## Builder's calls

- Files: `src/chat-booking/*.tsx|ts` (source), `public/js/chat-booking.js` (built), `public/css/chat-booking.css`; `npm run build:chat`. Config (airports fallback, steps) in `src/chat-booking/config.ts`; flow is a step list so new steps (vehicle, meet & greet) are one entry each.
- Mounts into `#quote` (keeps `data-evx-cta-zone` so the sticky bar still hides). Old wizard markup, CSS and JS removed from `index.html`; `booking-hardening.js` duplicate guard still wraps the request.
- Styles follow the site: navy/graphite, gold for the user's bubbles and selected states, Jost, 6–10px corners, calm gold buttons.
- Tests: unit tests for the pure logic (payload, price, dates, validation) with `node --test`; Playwright UI test updated to the chat; browser check at 390px and 1366px.
