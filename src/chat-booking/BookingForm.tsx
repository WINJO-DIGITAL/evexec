// The booking form: four short screens (trip, when, where, confirm), or five
// when there is a choice of vehicle, with the
// fixed price in view from the first. This file moves between the screens,
// keeps progress and sends the booking; the screens are in screens.tsx.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { VehicleClass } from './config';
import { FALLBACK_AIRPORTS, FALLBACK_EXTRA_STOP, PHONE_DISPLAY, PHONE_TEL, WHATSAPP_NUMBER } from './config';
import type { Answers, Offer, Problems, Screen } from './logic';
import { buildPayload, changeTrip, emptyAnswers, fromPast, fullAddress, headline, isComplete, missingFlightNumber, problems, sameAddress, SCREENS, screensFor } from './logic';
import type { Customer, PastTrip } from './site';
import { loadCustomer, loadPlaces, loadPricing, loadRebook, saveAddress, submitBooking } from './site';
import { gbp, recap, TripScreen, VehicleScreen, WhenScreen, WhereScreen } from './screens';
import { IconBack } from './icons';
import { greetingName } from '../../lib/greetingName';

type Props = {
  preselectAirport?: string;
  rebookId?: string;
  /** From a Standard or EV Executive link: that vehicle starts chosen. */
  preselectVehicle?: VehicleClass;
  /** Told about every change, for the "Your journey" card. */
  onChange?: (a: Answers, info: Offer & { done: boolean }) => void;
};

const TITLES: Record<Screen, string> = { trip: 'Where are you going?', when: 'When do you travel?', where: 'Where and who?', vehicle: 'Choose your vehicle', confirm: 'Check and book' };

// Progress is kept for this browser tab, so a refresh, the back button or a
// phone call does not lose a half-finished booking. Cleared once it is sent.
const SAVE_KEY = 'evx_book_v2';
const SAVE_HOURS = 6;
type Saved = { a: Answers; screen: Screen };
function loadSaved(): Saved | null {
  try {
    const d = JSON.parse(sessionStorage.getItem(SAVE_KEY) || 'null');
    if (!d || !d.a || !d.a.out || !SCREENS.includes(d.screen) || Date.now() - d.t > SAVE_HOURS * 3600e3) return null;
    return { a: { ...emptyAnswers(), ...d.a }, screen: d.screen };
  } catch { return null; }
}
function save(s: Saved) { try { sessionStorage.setItem(SAVE_KEY, JSON.stringify({ ...s, t: Date.now() })); } catch { /* private mode */ } }
function clearSaved() { try { sessionStorage.removeItem(SAVE_KEY); } catch { /* ignore */ } }

/** Google Analytics event, only when the visitor accepted analytics (consent.js). */
function track(name: string, params: Record<string, unknown>) {
  try { if (typeof (window as any).gtag === 'function') (window as any).gtag('event', name, params); } catch { /* ignore */ }
}

/** Contact details: what they typed, else what their account holds. */
function contact(p: Answers, c: Customer | null) {
  return { name: p.name || (c && c.name) || undefined, phone: p.phone || (c && c.phone) || undefined, email: p.email || (c && c.email) || undefined };
}

/** The first screen that still needs something, never past `limit`. */
function firstOpen(a: Answers, limit: Screen, offer?: Offer): Screen {
  for (const s of screensFor(offer ? offer.standard : null)) if (s === limit || !isComplete(s, a, undefined, offer)) return s;
  return limit;
}

export function BookingForm({ preselectAirport, rebookId, preselectVehicle, onChange }: Props) {
  const [start] = useState<Saved | null>(() => {
    const s = rebookId ? null : loadSaved();
    // Arriving from another airport's page: keep what they had typed, change the airport.
    return s && preselectAirport ? { a: changeTrip(s.a, { airport: preselectAirport }), screen: 'trip' } : s;
  });
  const [a, setA] = useState<Answers>(() => {
    const from = start ? start.a : { ...emptyAnswers(), airport: preselectAirport };
    return preselectVehicle ? { ...from, vehicle: preselectVehicle } : from;
  });
  const [at, setScreen] = useState<Screen>(() => (start ? firstOpen(start.a, start.screen) : 'trip'));
  const [errs, setErrs] = useState<Problems>({});
  const [offer, setOffer] = useState<Offer>({ airports: FALLBACK_AIRPORTS, extraStop: FALLBACK_EXTRA_STOP, standard: null });
  const screens = screensFor(offer.standard);
  // Coming back to the vehicle screen before the prices have loaded (or once there is no choice any more).
  const screen: Screen = screens.includes(at) ? at : 'where';
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [filled, setFilled] = useState(0);
  const [done, setDone] = useState<{ bookingId: string | null } | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  // Once every screen has been filled in, changing one goes straight back to "Check and book".
  const reviewed = useRef(start ? start.screen === 'confirm' : false);
  const doneRef = useRef(false);
  const latest = useRef(a);
  latest.current = a;
  doneRef.current = Boolean(done);

  useEffect(() => {
    const pricing = loadPricing();
    pricing.then(setOffer);
    // Fill in what we know about a signed-in customer. Anything they have
    // already typed or chosen is left alone.
    loadCustomer(rebookId).then(async (c) => {
      if (c) setCustomer(c);
      setA((p) => ({ ...p, ...contact(p, c) }));
      if (rebookId) {
        const past = c && c.trip;
        const r = past ? null : await loadRebook(rebookId, (await pricing).airports);
        if (past) again(past);
        else if (r) { reviewed.current = true; setA((p) => ({ ...emptyAnswers(), ...contact(p, c), ...r })); setScreen('when'); }
        else if (c && c.address) useAddress(c.address);
      } else if (c && c.address) useAddress(c.address);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rebookId]);

  function useAddress(address: string) {
    // Never while they have something in the box: it would interrupt their typing.
    if ((latest.current.address || '').trim()) return;
    setA((p) => ({ ...p, address }));
    setFilled((n) => n + 1);
  }
  /** One tap on a trip they have made before: straight to the dates, then the last screen. */
  function again(t: PastTrip) {
    reviewed.current = true;
    setA((p) => fromPast(p, t));
    track('booking_again', { airport: t.airport, trip: t.trip });
    go('when');
  }

  useEffect(() => { if (!done) save({ a, screen }); }, [a, screen, done]);
  useEffect(() => { if (onChange) onChange(a, { ...offer, done: Boolean(done) }); }, [a, offer, done, onChange]);

  // The phone's own back button goes back a screen, not off the page.
  useEffect(() => {
    try { history.replaceState({ evxBook: screen, depth: 0 }, '', location.pathname); } catch { /* ignore */ }
    const onPop = (e: PopStateEvent) => {
      if (doneRef.current) { location.href = '/'; return; }
      const s = e.state && e.state.evxBook;
      if (SCREENS.includes(s)) { moved.current = true; setErrs({}); setScreen(s); }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function go(s: Screen) {
    moved.current = true;
    setErrs({});
    if (s === 'confirm') reviewed.current = true;
    try { history.pushState({ evxBook: s, depth: ((history.state && history.state.depth) || 0) + 1 }, '', location.pathname); } catch { /* ignore */ }
    setScreen(s);
  }
  function back() {
    if (history.state && history.state.depth > 0) { history.back(); return; }
    moved.current = true;
    setErrs({});
    setScreen(screens[Math.max(0, screens.indexOf(screen) - 1)]);
  }
  function next(from: Answers = a) {
    const p = problems(screen, from, undefined, offer);
    if (Object.keys(p).length) { showErrors(p); return; }
    if (screen === 'when') loadPlaces();
    go(reviewed.current ? firstOpen(from, 'confirm', offer) : screens[screens.indexOf(screen) + 1]);
  }
  function showErrors(p: Problems) {
    setErrs(p);
    setTimeout(() => { const e = body.current && body.current.querySelector('[data-err]'); if (e) e.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 30);
  }
  function change(n: Answers) {
    setA(n);
    // Clear messages for what has just been put right; never add new ones while typing.
    if (Object.keys(errs).length) { const now = problems(screen, n, undefined, offer); setErrs(Object.fromEntries(Object.entries(errs).filter(([k]) => now[k]))); }
  }

  // A new screen starts at the top, with the heading announced to screen readers.
  useLayoutEffect(() => {
    if (!moved.current) return;
    if (body.current) body.current.scrollTop = 0;
    if (heading.current) heading.current.focus({ preventScroll: true });
  }, [screen, done]);
  useEffect(() => { if (!done) track('booking_step', { step: screen, step_number: screens.indexOf(screen) + 1 }); }, [screen, done]);

  function restart() { clearSaved(); reviewed.current = false; setDone(null); setA({ ...emptyAnswers(), name: a.name, phone: a.phone, email: a.email, address: (customer && customer.address) || undefined }); go('trip'); }

  const i = screens.indexOf(screen);
  const { price, from } = headline(a, offer);
  const props = { a, set: change, errs, ctx: { ...offer, saved: customer ? customer.addresses : [], regular: customer ? customer.regular : [], onRegular: again, filled }, next };

  if (done) return (
    <div className="cb">
      <div className="cb-body" ref={body}><Done a={a} bookingId={done.bookingId} customer={customer} headingRef={heading} onRestart={restart} /></div>
    </div>
  );

  return (
    <div className="cb">
      <div className="cb-head">
        {i > 0 ? <button type="button" className="cb-back" onClick={back} aria-label="Back"><IconBack /></button> : null}
        <h1 className="cb-title" ref={heading} tabIndex={-1}>{TITLES[screen]}</h1>
        <span className="cb-count">{i + 1} of {screens.length}</span>
      </div>
      <div className="cb-progress" style={{ gridTemplateColumns: `repeat(${screens.length}, 1fr)` }} role="progressbar" aria-label="Booking progress" aria-valuemin={1} aria-valuemax={screens.length} aria-valuenow={i + 1}>
        {screens.map((s, n) => <span key={s} className={n <= i ? 'cb-on' : ''} />)}
      </div>
      <div className="cb-body" ref={body} key={screen}>
        {screen === 'trip' && <TripScreen {...props} />}
        {screen === 'when' && <WhenScreen {...props} />}
        {screen === 'where' && <WhereScreen {...props} />}
        {screen === 'vehicle' && <VehicleScreen {...props} />}
        {screen === 'confirm' && (
          <Confirm a={a} set={change} errs={errs} price={from ? null : price} offer={offer} onEdit={go} onErrors={showErrors}
            onBooked={(bookingId) => { clearSaved(); track('booking_submitted', { airport: a.airport, trip: a.trip, ...(offer.standard && a.vehicle ? { vehicle: a.vehicle } : {}) }); moved.current = true; setDone({ bookingId }); }} />
        )}
      </div>
      {screen !== 'confirm' && (
        <div className="cb-foot">
          <div className="cb-foot-price" aria-live="polite">
            {price != null
              ? <><strong>{from && <small>from </small>}{gbp(price)}</strong><span>{a.trip === 'return' ? 'Fixed, both ways' : 'Fixed, one way'}</span></>
              : <span>{a.airport ? 'We confirm the price before you pay' : 'Fixed prices, no surge'}</span>}
          </div>
          <button type="button" className="cb-btn" onClick={() => next()}>Continue</button>
        </div>
      )}
    </div>
  );
}

function Confirm({ a, set, errs, price, offer, onEdit, onErrors, onBooked }: { a: Answers; set: (n: Answers) => void; errs: Problems; price: number | null; offer: Offer; onEdit: (s: Screen) => void; onErrors: (p: Problems) => void; onBooked: (id: string | null) => void }) {
  const [terms, setTerms] = useState(false);
  const [honey, setHoney] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stops = a.stops.filter((s) => s.trim()).length;

  async function send() {
    if (busy) return;
    // The outward time may have passed while the page was open.
    for (const s of screensFor(offer.standard)) if (s !== 'confirm' && !isComplete(s, a, undefined, offer)) { onEdit(s); return; }
    const p = problems('confirm', a);
    if (!terms) p.terms = 'Please tick the box to accept the cancellation policy.';
    if (Object.keys(p).length) { onErrors(p); return; }
    setBusy(true);
    setError(null);
    const r = await submitBooking(buildPayload(a, honey, Boolean(offer.standard)));
    setBusy(false);
    if (r.ok) onBooked(r.bookingId); else setError(r.error);
  }

  const field = (id: 'name' | 'phone' | 'email', label: string, props: Record<string, unknown>) => (
    <div className="cb-field">
      <label htmlFor={'cb-' + id}>{label}</label>
      <input id={'cb-' + id} className="cb-input" value={a[id] || ''} aria-invalid={errs[id] ? 'true' : undefined} {...props} onInput={(e: any) => set({ ...a, [id]: e.currentTarget.value })} />
      {errs[id] && <p className="cb-error" role="alert" data-err={id}>{errs[id]}</p>}
    </div>
  );

  return (
    <form className="cb-confirm" noValidate onSubmit={(e: any) => { e.preventDefault(); send(); }}>
      <dl className="cb-rows">
        {recap(a, offer.standard).map((r) => (
          <div key={r.k}><dt>{r.k}</dt><dd>{r.v}</dd><button type="button" className="cb-link" onClick={() => onEdit(r.screen)} aria-label={`Change ${r.k.toLowerCase()}`}>Change</button></div>
        ))}
      </dl>
      {field('name', 'Full name', { autoComplete: 'name', autoCapitalize: 'words' })}
      {field('phone', 'Mobile number', { type: 'tel', inputMode: 'tel', autoComplete: 'tel', placeholder: '07700 900123' })}
      {field('email', 'Email (recommended)', { type: 'email', inputMode: 'email', autoComplete: 'email', placeholder: 'For your booking confirmation' })}
      <div className="cb-terms">
        <p className="cb-terms-title">Before you book: cancellations</p>
        <p>Free more than 48 hours before pickup. 25% of the fare from 48 hours before, 50% from 24 hours before, and the full fare from 2 hours before, once the driver has set off, or if no one is there to be picked up. If someone you booked for cancels, it counts as your cancellation. Changing flight details or the passenger's name is free. If we cancel, you get a full refund.</p>
        <label className="cb-check">
          <input type="checkbox" checked={terms} onChange={(e: any) => setTerms(e.currentTarget.checked)} />
          <span>I have read and accept the <a href="/terms#cancellation" target="_blank" rel="noopener">Booking, Payment, Changes and Cancellation Policy</a> and the <a href="/terms" target="_blank" rel="noopener">Terms &amp; Conditions</a>, including the cancellation charges above. I understand that if my booking is confirmed I must pay the price and any cancellation charge due under these terms.</span>
        </label>
        {errs.terms && !terms && <p className="cb-error" role="alert" data-err="terms">{errs.terms}</p>}
      </div>
      <div className="cb-hp" aria-hidden="true"><label>Leave this empty<input tabIndex={-1} autoComplete="off" value={honey} onInput={(e: any) => setHoney(e.currentTarget.value)} /></label></div>
      {/* The total price sits directly before the order button (consumer contract rules). */}
      <div className="cb-price" id="cbOrderLine">
        {price != null ? (
          <><strong>{gbp(price)}</strong><span>Fixed price for {a.trip === 'return' ? 'your return journey' : 'this journey'}{stops ? `, including ${stops} extra stop${stops > 1 ? 's' : ''}` : ''}. Nothing extra unless you agree it first. You pay once we confirm.</span></>
        ) : (
          <span>We'll confirm the price before your booking is confirmed. You pay once we confirm.</span>
        )}
      </div>
      <button type="submit" className="cb-btn cb-btn-wide cb-btn-big" id="cbSubmit" disabled={busy} aria-busy={busy}>
        {busy ? <><span className="cb-spin" aria-hidden="true" /> Sending…</> : 'Request Transfer · I Agree to Pay if Confirmed'}
      </button>
      {error && <p className="cb-error" role="alert">{error}</p>}
    </form>
  );
}

function Done({ a, bookingId, customer, headingRef, onRestart }: { a: Answers; bookingId: string | null; customer: Customer | null; headingRef: any; onRestart: () => void }) {
  const first = greetingName(a.name, '');
  const [ref, setRef] = useState<string | null>(null);
  useEffect(() => {
    if (!bookingId) return;
    fetch('/api/booking/get?id=' + encodeURIComponent(bookingId)).then((r) => (r.ok ? r.json() : null)).then((d) => { if (d && d.ref) setRef(String(d.ref)); }).catch(() => { /* the link below still works */ });
  }, [bookingId]);
  const wa = (text: string) => `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;
  const about = ref ? ` for booking ${ref}` : '';
  return (
    <div className="cb-done">
      <h1 className="cb-title" ref={headingRef} tabIndex={-1}>Booking request received</h1>
      {ref && <p className="cb-ref">Your reference <strong>{ref}</strong></p>}
      <p>Thank you{first ? `, ${first}` : ''}. Here's what happens next:</p>
      <ol>
        <li>Our team checks availability for your journey.</li>
        <li>{(a.email || '').trim() ? `Once it's confirmed, we email you at ${a.email!.trim()}.` : "Once it's confirmed, we let you know."} We may also text you.</li>
        <li>Then you choose how to pay, by card online or cash on the day, from your booking page.</li>
      </ol>
      {missingFlightNumber(a) && (
        <div className="cb-note">
          <p>We don't have your flight number yet. Please send it when you have it, so we can watch for delays.</p>
          <a className="cb-opt cb-opt-link" href={wa(`Hi EV Exec, my flight number${about} is `)} target="_blank" rel="noopener">Send It on WhatsApp</a>
        </div>
      )}
      {customer && !customer.addresses.some((s) => sameAddress(s.address, fullAddress(a))) && <SaveAddress address={fullAddress(a)} first={customer.addresses.length === 0} />}
      <a className="cb-btn cb-btn-wide cb-btn-big" href={bookingId ? `/booking?id=${encodeURIComponent(bookingId)}` : '/booking'}>View My Booking Status</a>
      <p className="cb-muted">Questions? <a href={wa(`Hi EV Exec, I have a question${about}.`)} target="_blank" rel="noopener">WhatsApp us</a> or call <a href={'tel:' + PHONE_TEL}>{PHONE_DISPLAY}</a>.</p>
      <button type="button" className="cb-link" onClick={onRestart}>Make another booking</button>
    </div>
  );
}

/** Offered once, after booking, to a signed-in customer using an address we have not saved. */
function SaveAddress({ address, first }: { address: string; first: boolean }) {
  const [label, setLabel] = useState(first ? 'Home' : '');
  const [state, setState] = useState<'ask' | 'busy' | 'saved' | 'failed'>('ask');
  async function send(e: any) {
    e.preventDefault();
    if (state === 'busy' || !label.trim()) return;
    setState('busy');
    setState((await saveAddress(label.trim(), address)) ? 'saved' : 'failed');
  }
  if (state === 'saved') return <p className="cb-note" role="status">Saved. We'll offer it next time you book.</p>;
  return (
    <form className="cb-note cb-save" onSubmit={send}>
      <p>Save <strong>{address}</strong> for next time?</p>
      <div className="cb-save-row">
        <input className="cb-input" aria-label="Name for this address" value={label} placeholder="e.g. Home" maxLength={30} autoComplete="off" onInput={(e: any) => setLabel(e.currentTarget.value)} />
        <button type="submit" className="cb-opt" disabled={state === 'busy' || !label.trim()}>Save Address</button>
      </div>
      {state === 'failed' && <p className="cb-error" role="alert">That didn't save. You can add it in My Account.</p>}
    </form>
  );
}
