'use strict';

// EV Exec as it is in public.tenants (name, contact details, licence, brand.legal).
// The tests and scripts/legal/build.js both read this, so EV Exec's published
// terms and privacy pages are built from the same details the tests check.
// Keep it in step with EV Exec's tenants row.

module.exports = {
  name: 'EV Exec', contact_email: 'book@evexec.co.uk', contact_phone: '07721070370',
  brand: {
    licence: 'PHO0079',
    review_url: 'https://g.page/r/CVPMqDntIQ3xEAE/review', // built in (lib/brand.js EV_EXEC), not in the row
    legal: {
      status: 'sole trader', base: 'Blackpool, Lancashire', area: 'Blackpool and the Fylde Coast',
      service: 'premium airport transfers and private hire',
      fleet: 'a fleet of electric vehicles (currently a Tesla Model Y, a Tesla Model Y Juniper and a Škoda Enyaq)',
      price_includes: ['Up to 4 passengers', 'Standard luggage (see section 13)', 'Live flight monitoring on all inbound transfers', 'Airport drop-off and pickup charges', 'All charging and running costs', 'Any extra stops you booked'],
      insurance_confirmed: true,
    },
  },
  pricing: { extra_stop: 5 },
};
