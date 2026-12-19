// Settings for the chat booking. The airports and prices normally come from
// the operator's own price list (Operator app, Settings → Prices) via
// /api/config; this list is only used if that cannot be loaded.

export type Airport = { name: string; oneWay: number | null; ret: number | null };

export const OTHER_AIRPORT = 'Other UK Airport';

export const FALLBACK_AIRPORTS: Airport[] = [
  { name: 'Manchester Airport', oneWay: 90, ret: 170 },
  { name: 'Liverpool Airport', oneWay: 95, ret: 180 },
  { name: 'Leeds Bradford Airport', oneWay: 135, ret: 270 },
  { name: 'Birmingham Airport', oneWay: 215, ret: 430 },
  { name: 'Newcastle Airport', oneWay: 250, ret: 500 },
  { name: OTHER_AIRPORT, oneWay: null, ret: null },
];

export const FALLBACK_EXTRA_STOP = 5;

/** Seats in one car. More passengers than this go to Get a Quote. */
export const MAX_PASSENGERS = 4;
/** Luggage buttons 0..4, then "More" up to this. */
export const MAX_BAGS = 8;
export const MAX_STOPS = 5;

export const PHONE_DISPLAY = '07721 070370';
export const PHONE_TEL = '+447721070370';
export const QUOTE_URL = '/quote';
