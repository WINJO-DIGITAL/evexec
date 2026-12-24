'use strict';

// Standard, the lower-priced vehicle choice. Built only when STANDARD.live is
// true in data.js. It is a plain, good-value service: never describe it as
// executive, premium or chauffeur, and never as second best.

module.exports = ({ quoteHref, BUSINESS, PRICES, STANDARD, gbp }) => {
  if (!STANDARD.live) return [];
  const listed = Object.keys(PRICES).filter((k) => STANDARD.prices[k] && STANDARD.prices[k].oneWay > 0);
  const priceRows = listed.map((k) => {
    const p = STANDARD.prices[k];
    return `<tr><td>${PRICES[k].name}</td><td class="num">${gbp(p.oneWay)}</td><td class="num">${p.ret ? gbp(p.ret) : 'On request'}</td></tr>`;
  }).join('');
  return [{
    slug: 'standard',
    navKey: 'fleet',
    priority: '0.8',
    bookHref: '/book?vehicle=standard',
    title: 'Standard Cars | Lower-Price Transfers from Blackpool | EV Exec',
    description: 'Lower-priced airport transfers and private hire from Blackpool and the Fylde Coast in a comfortable Standard car. Fixed price, flight monitoring included.',
    eyebrow: 'Standard',
    h1: 'Comfortable travel, <span>at a lower price</span>',
    crumb: 'Standard',
    lead: 'A reliable, comfortable car for everyday journeys, booked the same way and with the same fixed-price promise. You see the price before you book.',
    hero: { secondary: { label: 'Get a Quote', href: '/quote?vehicle=standard' } },
    service: { name: 'Standard private hire', type: 'Private hire' },
    sections: [
      {
        type: 'cards', cols: 3, eyebrow: 'What you get', title: 'Good value, done properly',
        items: [
          { icon: 'pound', title: 'A lower fixed price', text: 'No meter and no surge pricing. The price is agreed before you travel.' },
          { icon: 'clock', title: 'There when we say', text: 'Booked in advance for the time you need, not whoever happens to be nearby.' },
          { icon: 'car', title: 'A comfortable car', text: 'A saloon or estate, or a larger vehicle where one is available. It may be petrol, diesel or hybrid.' },
          { icon: 'plane', title: 'Flight monitoring', text: 'On every airport pickup, we follow your flight and move your pickup if it is late.' },
          { icon: 'user', title: 'Licensed drivers', text: `EV Exec is a licensed private hire operator, licence ${BUSINESS.licence}.` },
          { icon: 'calendar', title: 'Same free cancellation', text: 'Free more than 48 hours before pickup. <a class="gold" href="/prices#cancellations">See the full table</a>.' },
        ],
      },
      ...(priceRows ? [{
        type: 'prose', id: 'prices', eyebrow: 'Prices', title: 'Standard airport prices',
        html: `<div class="price-card"><table class="price-table"><thead><tr><th scope="col">Airport</th><th scope="col">One way</th><th scope="col">Return</th></tr></thead><tbody>${priceRows}</tbody></table><p class="price-note">Per car, from any address on the Fylde Coast${STANDARD.car ? `, for up to ${STANDARD.car.pax} passengers and ${STANDARD.car.cases} suitcases` : ''}. Airport drop-off and pickup charges are included.</p></div>`,
      }] : []),
      {
        type: 'cards', alt: true, cols: 4, eyebrow: 'Where people go', title: 'For everyday journeys',
        items: [
          { icon: 'plane', title: 'Airports', text: 'Manchester, Liverpool, Leeds Bradford and more.' },
          { icon: 'map', title: 'Local journeys', text: 'Around Blackpool, Fylde, Wyre and Preston.' },
          { icon: 'case', title: 'Hotels and cruises', text: 'To your hotel, or to Liverpool’s cruise terminal.' },
          { icon: 'route', title: 'Stations and appointments', text: 'Preston station, hospitals and regular trips.' },
        ],
      },
      { type: 'classes', id: 'compare', eyebrow: 'Compare', title: 'Two ways to travel', intro: 'Same booking, same team, same terms. Pick the car that suits the journey.' },
      { type: 'faq' },
      { type: 'cta', title: 'See your price', text: 'Tell us where and when, and choose Standard on the vehicle screen.' },
    ],
    faqs: [
      { q: 'What car will I get?', a: 'A comfortable saloon or estate, or a larger vehicle if your group needs one and it is available. It may be petrol, diesel or hybrid. We tell you which car is coming before you travel.' },
      { q: 'How is Standard different from EV Executive?', a: 'The car and the price. EV Executive is always one of our premium electric cars. Standard is a comfortable everyday car that costs less. Booking, flight monitoring and cancellation are the same.' },
      { q: 'What if Standard is not available for my journey?', a: 'The booking form tells you before you book and offers EV Executive instead. You can also ask us for a quote.' },
      { q: 'Can I ask for an electric car?', a: 'Choose EV Executive. Every EV Executive car is fully electric.' },
    ],
  }];
};
