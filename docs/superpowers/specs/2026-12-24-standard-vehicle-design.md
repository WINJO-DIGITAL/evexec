# Standard vehicle option: design and launch steps

Owner request, 24/12/2026: keep EV Exec's premium electric service and add a lower-priced **Standard** choice in the same website, booking form, Operator app and Driver App.

## State

Built and tested, **off everywhere**. Not merged, not deployed, and the database change is not applied. With Standard off the booking form, emails and marketing pages are the same as before.

## How it works

- **Two classes:** `executive` (EV Executive: Tesla Model Y, Model Y Juniper, Škoda Enyaq) and `standard` (a comfortable car that may be petrol, diesel or hybrid). Stored in `bookings.vehicle_class`. Empty means the job was made before there was a choice. The old `bookings.vehicle_type` says "Standard" on every row, Tesla jobs included, so it is no longer shown.
- **Prices:** Operator app, Settings, Prices, Standard. Admins enter the sizes and prices by destination, one way and return, for the Standard car and (optional) a larger vehicle. Nothing is worked out from the EV Executive prices. A blank price means Standard is not available there. Stored in `tenants.standard_pricing`, apart from `tenants.pricing`, so saving one can never wipe the other.
- **Booking form:** a "Choose your vehicle" screen after passengers and suitcases. Neither is chosen for the customer. Each card shows capacity and the fixed price for that journey. If one cannot be booked (party too big, or no price for that airport) it says why and points to the other.
- **The server decides the price** (`standardFare` in `lib/pricing.js`), never the browser. A Standard job with no price is quoted; it never falls back to the EV Executive price.
- **Operator app:** vehicle choice and price suggestion in New Booking, shown and editable in the booking, "Standard" tag in the list. Each driver can have a type, passengers and suitcases. A job that does not suit the assigned vehicle gets a "Check Vehicle" note. Notes only: assigning is never blocked.
- **Licences and insurance are not checked by the software** (owner rule 12/11/2026). The operator confirms them for every vehicle and driver.
- **Marketing pages:** one switch, `STANDARD.live` in `scripts/site/data.js`. On, it adds `/standard`, a comparison on the homepage and `/fleet`, a vehicle question on the quote form, and changes "fully electric fleet" to wording that is true for both. `STANDARD_PREVIEW=1 node scripts/site/build.js` shows it (use a copy of the folder, then rebuild without it).

## Launch, in this order

1. Owner: confirm with the council and the insurer that every Standard vehicle and driver is licensed and insured for private hire under licence PHO0079.
2. Owner approves; apply `supabase/pending/20261224150000_vehicle_classes.sql` to the live database, move it to `supabase/migrations/`, rebuild the baseline (`supabase/baseline/README.md`).
3. Merge and deploy the three apps (each works before or after step 2; Standard only appears after it).
4. Publish new terms (below) as version 5, archiving the current page.
5. Operator app: enter each driver's vehicle details, then Standard's sizes and prices, and switch it on. Customers can book it from that moment.
6. Copy the sizes and prices into `STANDARD` in `scripts/site/data.js`, set `live: true`, add photos if there are any, run `npm run build:pages`, deploy.

To stop taking Standard bookings, switch it off in Settings, Prices.

## Terms wording to approve (not published)

Section 17 today says EV Exec operates "a fleet of electric vehicles". Once Standard is on sale that is untrue. Suggested:

> We offer two vehicle classes. EV Executive is a fully electric car (currently a Tesla Model Y, a Tesla Model Y Juniper or a Škoda Enyaq). Standard is a comfortable licensed car, which may be petrol, diesel or hybrid. The class you chose is shown on your booking. If we cannot provide it, we will tell you before the journey. If we offer EV Executive in place of Standard, you pay no more. If we offer Standard in place of EV Executive, you can accept it at the Standard price for that journey, and we refund any difference, or cancel for a full refund.

Section 12 ("up to 4 passengers") should say "up to the number shown for the vehicle you booked". This wording has **not** been checked against the CMA guidance or consumer law yet; do that, and record it in `docs/legal/audit-2026-11-12.md`, before publishing.

## Known limits

- Fixed prices cover the listed airports. Local, hotel and cruise journeys still go through a quote, with the vehicle preference on the quote form.
- Availability is one on/off switch plus blank prices. The form does not know whether a particular car is free at a particular time; the office still confirms every booking.
- The class names are EV Exec's, so the Settings section only appears for EV Exec.
