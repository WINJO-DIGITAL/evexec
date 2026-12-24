// Talking to the rest of the site: shared config, the signed-in customer,
// Google Places and the booking API.

import type { Airport, Size, Standard, VehicleClass } from './config';
import { FALLBACK_AIRPORTS, FALLBACK_EXTRA_STOP, MAX_BAGS, OTHER_AIRPORT } from './config';
import type { Answers, Offer } from './logic';

export function getConfig(): Promise<Record<string, any>> {
  if (!window.evexecConfig) {
    let p: Promise<Record<string, any>> | null = null;
    window.evexecConfig = () => p || (p = fetch('/api/config').then((r) => (r.ok ? r.json() : {})).catch(() => ({})));
  }
  return window.evexecConfig().catch(() => ({}));
}

function readStandard(s: any): Standard | null {
  const size = (v: any): Size | null => (v && v.passengers >= 1 && v.bags >= 0 ? { passengers: Number(v.passengers), bags: Number(v.bags) } : null);
  const fare = (v: any): number | null => (typeof v === 'number' && v > 0 ? v : null);
  const car = s && size(s.car);
  if (!car || !Array.isArray(s.airports)) return null;
  return {
    car, large: size(s.large),
    airports: s.airports.filter((a: any) => a && a.name).map((a: any) => ({ name: String(a.name), oneWay: fare(a.oneWay), ret: fare(a.ret), largeOneWay: fare(a.largeOneWay), largeRet: fare(a.largeRet) })),
  };
}

/** The operator's own airports and prices (Operator app, Settings → Prices). */
export async function loadPricing(): Promise<Offer> {
  const cfg = await getConfig();
  const pr = cfg && cfg.pricing;
  const list: Airport[] = pr && Array.isArray(pr.airports)
    ? pr.airports.filter((a: any) => a && a.name && a.oneWay > 0 && a.ret > 0)
      .map((a: any) => ({ name: String(a.name), oneWay: Number(a.oneWay), ret: Number(a.ret) }))
    : [];
  if (!list.length) return { airports: FALLBACK_AIRPORTS, extraStop: FALLBACK_EXTRA_STOP, standard: null };
  list.push({ name: OTHER_AIRPORT, oneWay: null, ret: null });
  const extraStop = pr && typeof pr.extraStop === 'number' && pr.extraStop >= 0 ? pr.extraStop : FALLBACK_EXTRA_STOP;
  return { airports: list, extraStop, standard: readStandard(pr.standard) };
}

// On /book there is no sign-in script of the page's own. If this browser has a
// saved sign-in, load the sign-in library so the booking is linked to the
// account and the contact step is filled in. Anonymous visitors load nothing.
let authLoad: Promise<void> | null = null;
function hasSavedSignIn() {
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i) || ''; if (/^sb-.*-auth-token$/.test(k)) return true; } } catch { /* no storage */ }
  return false;
}
function ensureAuthClient(): Promise<void> {
  if (window._evexecSb || !hasSavedSignIn()) return Promise.resolve();
  if (authLoad) return authLoad;
  authLoad = (async () => {
    const cfg = await getConfig();
    if (!cfg.supabaseUrl || !cfg.supabaseAnon) return;
    const w = window as any;
    if (!w.supabase) {
      await new Promise<void>((resolve, reject) => {
        const sc = document.createElement('script');
        sc.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js';
        sc.async = true; sc.onload = () => resolve(); sc.onerror = reject;
        document.head.appendChild(sc);
      });
    }
    if (!window._evexecSb) window._evexecSb = w.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnon);
  })().catch(() => { /* booking still works without sign-in */ });
  return authLoad;
}

export async function getSession(): Promise<EvexecSession> {
  if (window._evexecSession) return window._evexecSession;
  await ensureAuthClient();
  try {
    if (window._evexecSb) return (await window._evexecSb.auth.getSession()).data.session || null;
  } catch { /* not signed in */ }
  return null;
}

/** A trip the customer has booked before, ready to book again. */
export type PastTrip = {
  id: string; direction: 'to' | 'from'; trip: 'oneway' | 'return'; airport: string; address: string;
  passengers: number | null; bags: number | null; stops: string[]; times?: number; vehicle?: VehicleClass | null;
};
export type Customer = {
  regular: PastTrip[]; trip: PastTrip | null; address: string | null;
  addresses: { label: string; address: string }[]; name: string | null; phone: string | null; email: string | null;
};

/** What we already know about a signed-in customer, or null when nobody is signed in. */
export async function loadCustomer(tripId?: string): Promise<Customer | null> {
  const s = await getSession();
  if (!s) return null;
  const m = ((s.user && s.user.user_metadata) || {}) as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null);
  let d: any = {};
  try {
    const r = await fetch('/api/account/booking-prefill' + (tripId ? '?trip=' + encodeURIComponent(tripId) : ''), { headers: { Authorization: 'Bearer ' + s.access_token } });
    if (r.ok) d = await r.json();
  } catch { /* they can still type everything */ }
  const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);
  return {
    regular: list(d.regular).filter((t) => t && t.airport && t.address),
    trip: d.trip || null,
    address: text(d.address),
    addresses: list(d.addresses).filter((x) => x && x.address),
    name: text(d.name) || text(m.full_name),
    phone: text(d.phone) || text(m.phone),
    email: (s.user && s.user.email) || null,
  };
}

/** Saves an address to the customer's account, so it is filled in next time. */
export async function saveAddress(label: string, address: string): Promise<boolean> {
  const s = await getSession();
  if (!s) return false;
  try {
    const r = await fetch('/api/account/addresses', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + s.access_token }, body: JSON.stringify({ label, address }) });
    return r.ok;
  } catch { return false; }
}

let placesPromise: Promise<any> | null = null;

/**
 * Google Places, loaded once and only when someone starts booking (it is a
 * large library). Resolves to the PlaceAutocompleteElement class, or null
 * when there is no key or it fails: the address box then works as plain text.
 */
export function loadPlaces(): Promise<any> {
  if (placesPromise) return placesPromise;
  placesPromise = (async () => {
    try {
      let key = window.EVEXEC_GOOGLE_MAPS_API_KEY || '';
      if (!key) { const cfg = await getConfig(); key = cfg.googleMapsApiKey || cfg.googleMapsKey || ''; }
      if (!key) return null;
      if (!(window.google && window.google.maps && window.google.maps.importLibrary)) {
        await new Promise<void>((resolve, reject) => {
          const existing = document.querySelector('script[data-google-places]');
          if (existing) { existing.addEventListener('load', () => resolve()); existing.addEventListener('error', reject); return; }
          window.__evExecMapsReady = resolve;
          const s = document.createElement('script');
          s.src = 'https://maps.googleapis.com/maps/api/js?key=' + encodeURIComponent(key) + '&loading=async&libraries=places&callback=__evExecMapsReady';
          s.async = true;
          s.dataset.googlePlaces = 'true';
          s.onerror = reject;
          document.head.appendChild(s);
        });
      }
      const lib = await window.google.maps.importLibrary('places');
      return lib.PlaceAutocompleteElement || null;
    } catch (e) {
      console.warn('Address suggestions unavailable', e);
      return null;
    }
  })();
  return placesPromise;
}

export type SubmitResult = { ok: true; bookingId: string | null } | { ok: false; error: string };

export async function submitBooking(payload: Record<string, unknown>): Promise<SubmitResult> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const s = await getSession();
  if (s) headers.Authorization = 'Bearer ' + s.access_token;
  if (!payload.customer_email && s && s.user && s.user.email) payload = { ...payload, customer_email: s.user.email };
  try {
    const res = await fetch('/api/booking/create', { method: 'POST', headers, body: JSON.stringify(payload) });
    const text = await res.text();
    let data: any = null;
    try { data = JSON.parse(text); } catch { /* not JSON */ }
    if (res.ok && data && data.success) {
      try { sessionStorage.setItem('evexec_submitted', Date.now().toString()); } catch { /* private mode */ }
      return { ok: true, bookingId: data.bookingId || null };
    }
    if (data && data.error) return { ok: false, error: String(data.error) };
    return { ok: false, error: `Something went wrong (${res.status}). Please try again, or call us.` };
  } catch {
    return { ok: false, error: 'We could not reach our booking system. Check your connection and try again, or call us.' };
  }
}

/** "Book This Trip Again" (?rebook=<booking id>) when nobody is signed in on this browser. */
export async function loadRebook(id: string, airports: Airport[]): Promise<Partial<Answers> | null> {
  try {
    const r = await fetch('/api/booking/get?id=' + encodeURIComponent(id));
    if (!r.ok) return null;
    const d = await r.json();
    const from = d.journey_type === 'From Airport';
    const bags = d.luggage && String(d.luggage).match(/\d+/);
    const vehicle: VehicleClass = d.vehicle_class === 'standard' ? 'standard' : 'executive';
    return {
      direction: from ? 'from' : 'to',
      trip: d.return_journey ? 'return' : 'oneway',
      airport: airports.some((a) => a.name === d.airport) ? d.airport : (d.airport || OTHER_AIRPORT),
      address: (from ? d.dropoff_address : d.pickup_location) || undefined,
      passengers: d.passengers >= 1 && (d.passengers <= 4 || vehicle === 'standard') ? d.passengers : undefined,
      vehicle,
      bags: bags ? (vehicle === 'standard' ? parseInt(bags[0], 10) : Math.min(MAX_BAGS, parseInt(bags[0], 10))) : 0,
    };
  } catch { return null; }
}
