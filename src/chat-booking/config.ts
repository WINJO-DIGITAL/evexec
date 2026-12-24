// Settings for the booking form. The airports and prices normally come from
// the operator's own price list (Operator app, Settings → Prices) via
// /api/config; this list is only used if that cannot be loaded.

export type Airport = { name: string; oneWay: number | null; ret: number | null };

/** Standard, the lower-priced vehicle: its sizes and its own prices. Null when it is not on offer. */
export type Size = { passengers: number; bags: number };
export type Standard = {
  car: Size;
  /** An MPV or larger, for bigger parties. */
  large: Size | null;
  airports: { name: string; oneWay: number | null; ret: number | null; largeOneWay: number | null; largeRet: number | null }[];
};
export type VehicleClass = 'executive' | 'standard';
export const CLASS_NAME: Record<VehicleClass, string> = { executive: 'EV Executive', standard: 'Standard' };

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

/** Seats in one EV Executive car. More passengers than any car on offer takes go to Get a Quote. */
export const MAX_PASSENGERS = 4;
/** The most suitcases one EV Executive car takes (Škoda Enyaq). */
export const MAX_BAGS = 5;
export const MAX_STOPS = 5;

/**
 * How long before a European flight we suggest picking up, in minutes. These
 * are the times already published on the airport pages (scripts/site/pages);
 * keep the two in step. An airport that is not listed asks for a pickup time.
 */
export const PICKUP_LEAD: Record<string, number> = {
  'Manchester Airport': 210,
  'Liverpool Airport': 195,
  'Leeds Bradford Airport': 240,
  'Birmingham Airport': 300,
};
export const LONG_HAUL_EXTRA = 30;
/** Pickups sooner than this get a "call us" note, as the FAQ advises. */
export const SHORT_NOTICE_MINS = 180;

export const PHONE_DISPLAY = '07721 070370';
export const PHONE_TEL = '+447721070370';
export const QUOTE_URL = '/quote';
export const WHATSAPP_NUMBER = '447721070370';
