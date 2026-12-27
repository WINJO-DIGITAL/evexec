'use strict';

// Terms version 5: EV Exec with two vehicle classes. Wording approved by the
// owner on 24/12/2026; NOT published. It is published only at launch (see
// docs/superpowers/specs/2026-12-24-standard-vehicle-design.md), after the owner
// has confirmed the operator responsibilities statement, which is why that
// confirmation is not set here. Terms only: the privacy policy is unchanged.

const EV = require('./ev-exec-tenant');

module.exports = {
  ...EV,
  brand: {
    ...EV.brand,
    legal: {
      ...EV.brand.legal,
      service: 'airport transfers and private hire',
      vehicle_classes: [
        { name: 'EV Executive', is: 'a fully electric car (currently a Tesla Model Y, a Tesla Model Y Juniper or a Škoda Enyaq)' },
        { name: 'Standard', is: 'a comfortable car, which may be petrol, diesel or hybrid' },
      ],
      luggage: 'up to the number of suitcases shown for the vehicle you booked, alongside cabin bags',
      price_includes: ['The number of passengers and suitcases shown for the vehicle you booked', 'Live flight monitoring on all inbound transfers', 'Airport drop-off and pickup charges', 'All fuel, charging and running costs', 'Any extra stops you booked'],
    },
  },
};
