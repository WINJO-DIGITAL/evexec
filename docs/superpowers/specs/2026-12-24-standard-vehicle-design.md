# Standard vehicle option: design and launch steps

Owner request, 24/12/2026: keep EV Exec's premium electric service and add a lower-priced **Standard** choice in the same website, booking form, Operator app and Driver App.

## State

Live in all three apps and the database since 24/12/2026, but **switched off**: customers cannot see or book Standard until its prices are entered and it is switched on in the Operator app. With Standard off the booking form, emails and marketing pages are the same as before.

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
2. Done 24/12/2026: `20261224150000_vehicle_classes.sql` applied by the owner in the SQL editor.
3. Done 24/12/2026: the three apps merged and deployed (website #97, Operator app #63, Driver App #28).
4. Owner confirms the operator responsibilities statement; publish terms version 5 (approved, below), archiving the current page.
5. Operator app: enter each driver's vehicle details, then Standard's sizes and prices, and switch it on. Customers can book it from that moment.
6. Copy the sizes and prices into `STANDARD` in `scripts/site/data.js`, set `live: true`, add photos if there are any, run `npm run build:pages`, deploy.

To stop taking Standard bookings, switch it off in Settings, Prices.

## Terms wording (version 5): approved by the owner 24/12/2026, not published

Built into the template (`lib/legal/terms.js`, `vehicle_classes`) with EV Exec's version 5 details in `scripts/legal/ev-exec-v5.js`; tested in `tests/unit/legal.test.cjs`. The live page is still version 4. Publishing is blocked until the owner confirms the operator responsibilities statement (`docs/legal/operator-responsibilities.md`): that is theirs to give, so never set it for them. At launch: record the confirmation, follow "Changing the terms in future" in the audit document (archive version 4 as `/terms-v4`, bump both apps to version 5 with the same charges, set the effective date), and build.

Checked against the law on 24/12/2026; sources and reasons in `docs/legal/audit-2026-11-12.md`. Cancellation charges and times do not change.

- **Section 1:** "providing premium airport transfers and private hire" becomes "providing airport transfers and private hire".
- **Section 3 (what the price includes):** "Up to 4 passengers" becomes "The number of passengers and suitcases shown for the vehicle you booked". "All charging and running costs" becomes "All fuel, charging and running costs".
- **Section 6 (changes), added:** "You can ask to change to the other vehicle class. We will tell you the new price first, and the change applies only if you agree to it."
- **Section 9 (if we cannot provide the journey):** "offer another of our cars" becomes "offer another of our cars of the class you booked", and this is added:

> **Your vehicle class.** If we cannot provide the class you booked, we will tell you as soon as we can and before the journey. If you booked Standard and we send an EV Executive car, you pay no more. If you booked EV Executive and we can only offer Standard, it is your choice: travel in Standard at our Standard price for that journey, or a lower price we agree with you if there is none, and we refund the difference; or cancel and we refund everything you paid for that journey. We will not send Standard in place of EV Executive unless you agree. We make refunds within 14 days, to the payment method you used, with no fee. This does not affect your rights under the Consumer Rights Act 2015.

- **Section 12:** "Each of our vehicles can accommodate up to 4 passengers per journey" becomes "Each vehicle carries up to the number of passengers shown for it when you book".
- **Section 13 (luggage):** the allowance becomes "the number of suitcases shown for the vehicle you booked, alongside cabin bags".
- **Section 17:** the first sentence becomes "We offer two vehicle classes. **EV Executive** is a fully electric car (currently a Tesla Model Y, a Tesla Model Y Juniper or a Škoda Enyaq). **Standard** is a comfortable car, which may be petrol, diesel or hybrid. The class you chose is shown in your booking confirmation. Every vehicle is licensed for private hire, insured, and kept clean and well maintained." This must be true of every car before it is published.

To publish once approved: the steps under "Changing the terms in future" in the audit document, in the website and the Operator app's copy.

## Known limits

- Fixed prices cover the listed airports. Local, hotel and cruise journeys still go through a quote, with the vehicle preference on the quote form.
- Availability is one on/off switch plus blank prices. The form does not know whether a particular car is free at a particular time; the office still confirms every booking.
- The class names are EV Exec's, so the Settings section only appears for EV Exec.
