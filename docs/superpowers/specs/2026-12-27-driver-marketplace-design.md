# Driver marketplace: design

Approved by the owner 27/12/2026 ("Yes make the changes using your recommendation").

**Why:** the office should not have to pick a driver for every job. It can put a job out to all registered drivers and the first to accept takes it, or assign it by hand exactly as before.

## How it works

1. The office accepts the booking for the customer, as now. In the booking it then assigns a driver, or taps **Send to Marketplace** and types what the driver is paid (and an optional note, such as a child seat).
2. Every registered driver whose car suits the job gets a notification and sees it under **Available** in the Driver App.
3. **Not for Me** hides it for that driver only. **Accept** asks first: "Are you sure? Once you accept this job, it's your responsibility to get it covered."
4. The first to confirm gets the job. It then behaves like any assigned job, and the office is told.
5. It stays available until someone accepts it, the office takes it back, assigns someone, or the pickup time passes.
6. The office can assign or move the job at any time. That always wins. A driver who loses an accepted job is notified.
7. The office is alerted once when a job is still unclaimed 24 hours before pickup, and once at 4 hours.

## Rules

- **Committed means committed.** A driver can't hand a job back or pass it to anyone in the app: they ring the office. (Whoever turns up must be licensed, and only the office can check that.)
- **Privacy.** Before accepting, a driver sees the date, time, town and first half of the postcode, airport, passengers, suitcases, extra stops, vehicle class, pay, the note, and cash to collect if the customer chose cash. Never the name, phone, email, full address, flight, booking notes or reference.
- **Pay** is kept in `job_offers`, not on the booking, because a signed-in customer can read their own booking row. A marketplace job shows the driver their pay instead of the customer's price. Jobs assigned by hand are unchanged.
- **Vehicles.** The office only gets advice when it assigns by hand, but nobody checks a driver who picks their own job, and the customer has been promised a class. So a driver recorded with a Standard car is not offered EV Executive jobs, and a car recorded as too small is not offered the job. A driver with no vehicle details entered is offered everything. Licences and insurance are never checked by the software.
- **Clashes.** Accepting is refused when the driver has another job within 3 hours, with the same exception the database already makes (a run to the airport followed by one from it). This check works out the time itself: `prevent_driver_double_booking` skips any booking with no `pickup_time`, which is every website booking.
- **Partners** (no Driver App) are never offered marketplace jobs.
- Free: uses the existing push notifications. No Twilio.

## Parts

- **Database** (`20261227120000_driver_marketplace.sql`): `job_offers`, `job_offer_passes`; staff functions `offer_job`, `withdraw_job_offer`; driver functions `available_jobs`, `accept_job_offer`, `pass_job_offer`; triggers that close an offer when the job is assigned, moved, cancelled or finished; the 15-minute sweep. All writes go through the functions.
- **Edge function** `job-offer-push` (Driver App repo): sends the notifications. Called only by the database, with the existing trigger secret. Records how many phones were reached, so the office can see if notifications are not working.
- **Operator app:** one switch, "Choose a Driver | Send to Marketplace", in the booking drawer, the Bookings list, Today and the New Booking form (`DriverChoice.jsx`); marketplace tags in the lists.
- **Driver App:** the Available screen, with a count on the bottom bar.
- **Website:** the driver's emails show their pay on a marketplace job.

## Order to go live

1. Owner runs the SQL. 2. Owner deploys `job-offer-push` (JWT verification off: it checks its own secret). 3. Merge the website, Operator app and Driver App. If the database part is missing, the Operator app hides the marketplace and the Driver App's Available screen says jobs could not be loaded; everything else works as before.

## Not included

Drivers bidding a price, sending a job to chosen drivers only, and automatic sending of every new job. Paying drivers is still done outside the app.
