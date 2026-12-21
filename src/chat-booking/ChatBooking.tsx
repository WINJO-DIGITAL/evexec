// The chat booking. The whole conversation is drawn from the answers so far:
// each answered step shows the question and the customer's reply (tap the
// reply to change it), then the next question with its buttons.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Airport } from './config';
import { FALLBACK_AIRPORTS, FALLBACK_EXTRA_STOP, PHONE_DISPLAY, PHONE_TEL, QUOTE_URL, WHATSAPP_URL } from './config';
import type { Answers, StepId } from './logic';
import { buildPayload, nextStep, priceFor, rewindTo, stepsFor } from './logic';
import { getSession, loadPlaces, loadPricing, loadRebook, loadSavedAddresses, submitBooking } from './site';
import type { Ctx } from './steps';
import { answerLabel, Controls, question } from './steps';
import { IconBack } from './icons';

type Props = {
  preselectAirport?: string;
  rebookId?: string;
  /** 'page': the dedicated /book page (the chat fills the screen and scrolls inside itself). */
  mode?: 'inline' | 'page';
  /** Told about every change, for the "Your journey" card on /book. */
  onChange?: (a: Answers, info: { airports: Airport[]; extraStop: number; done: boolean }) => void;
};

// Progress is kept for this browser tab, so a refresh, the back button or a
// phone call does not lose a half-finished booking. Cleared once it is sent.
const SAVE_KEY = 'evx_book_v1';
const SAVE_HOURS = 6;
function loadSaved(): Answers | null {
  try {
    const raw = sessionStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (!d || !d.a || Date.now() - d.t > SAVE_HOURS * 3600e3) return null;
    return d.a as Answers;
  } catch { return null; }
}
function save(a: Answers) {
  try {
    if (a.intent === 'yes') sessionStorage.setItem(SAVE_KEY, JSON.stringify({ a, t: Date.now() }));
    else sessionStorage.removeItem(SAVE_KEY);
  } catch { /* private mode */ }
}
function clearSaved() { try { sessionStorage.removeItem(SAVE_KEY); } catch { /* ignore */ } }

/** Google Analytics event, only when the visitor accepted analytics (consent.js). */
function track(name: string, params: Record<string, unknown>) {
  try { if (typeof (window as any).gtag === 'function') (window as any).gtag('event', name, params); } catch { /* ignore */ }
}

export function ChatBooking({ preselectAirport, rebookId, mode = 'inline', onChange }: Props) {
  const page = mode === 'page';
  const [a, setA] = useState<Answers>(() => (page && !rebookId && loadSaved()) || {});
  const [airports, setAirports] = useState<Airport[]>(FALLBACK_AIRPORTS);
  const [extraStop, setExtraStop] = useState(FALLBACK_EXTRA_STOP);
  const [saved, setSaved] = useState<{ label: string; address: string }[]>([]);
  const [interacted, setInteracted] = useState(false);
  const [prefill, setPrefill] = useState<Ctx['prefill']>({});
  const [previous, setPrevious] = useState<Answers>({});
  const [done, setDone] = useState<{ bookingId: string | null } | null>(null);
  const log = useRef<HTMLDivElement>(null);
  const current = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadPricing().then(async (p) => {
      setAirports(p.airports);
      setExtraStop(p.extraStop);
      if (rebookId) {
        const r = await loadRebook(rebookId, p.airports);
        if (r) setA(r as Answers);
        try { history.replaceState(null, '', location.pathname + location.hash); } catch { /* ignore */ }
      }
    });
    loadSavedAddresses().then(setSaved);
  }, [rebookId]);

  // Signed-in customer's details for the contact step (sign-in loads late, so
  // look again when that step is reached).
  const atContact = nextStep(a) === 'contact';
  useEffect(() => {
    getSession().then((s) => {
      if (!s || !s.user) return;
      const m = (s.user.user_metadata || {}) as Record<string, unknown>;
      setPrefill({ name: typeof m.full_name === 'string' ? m.full_name : undefined, phone: typeof m.phone === 'string' ? m.phone : undefined, email: s.user.email });
    });
  }, [atContact]);

  useEffect(() => { if (page && !done) save(a); }, [a, page, done]);
  // Also save as the page closes or refreshes, in case that comes straight after a tap.
  const latest = useRef({ a, done });
  latest.current = { a, done };
  useEffect(() => {
    if (!page) return;
    const flush = () => { if (!latest.current.done) save(latest.current.a); };
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, [page]);
  useEffect(() => { if (onChange) onChange(a, { airports, extraStop, done: Boolean(done) }); }, [a, airports, extraStop, done, onChange]);

  const ctx: Ctx = { airports, extraStop, preselect: preselectAirport, saved, interacted, prefill, previous };
  const step = done ? null : nextStep(a);
  const steps = stepsFor(a);
  const past = steps.slice(0, step ? steps.indexOf(step) : steps.length);
  const ended = !step && a.intent === 'no';

  // A short "typing" pause before each new question feels like a conversation.
  // `typing` is worked out during render (not set afterwards by an effect), so
  // a new question never flashes up and then disappears behind the dots.
  const [shownStep, setShownStep] = useState<StepId | null>(step);
  const typing = interacted && step !== null && step !== shownStep;
  useEffect(() => {
    if (!typing) return;
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t = setTimeout(() => setShownStep(step), reduced ? 0 : 420);
    return () => clearTimeout(t);
  }, [typing, step]);
  // Before the first tap (initial load, "Book again") show questions at once.
  useEffect(() => { if (!interacted) setShownStep(step); }, [interacted, step]);

  // Keep the newest question and its buttons in view.
  // Desktop: the chat window scrolls by itself and the page stays still.
  // Phones: there is no scroll box inside the page (it fights the finger), so
  // the page moves just enough to show the new question and its buttons.
  useLayoutEffect(() => {
    const box = log.current;
    const q = current.current;
    if (!box) return;
    if (!interacted) {
      // A booking picked up again after a refresh: open at the latest question.
      if (page && past.length) box.scrollTop = box.scrollHeight;
      return;
    }
    if (!page && window.matchMedia && window.matchMedia('(max-width: 640px)').matches) {
      if (!q) return;
      const header = document.getElementById('siteHeader');
      const topLimit = (header ? header.getBoundingClientRect().bottom : 0) + 12;
      const screen = window.visualViewport ? window.visualViewport.height : window.innerHeight;
      const r = q.getBoundingClientRect();
      const below = r.bottom + 16 - screen; // how far the new turn runs off the screen
      const by = Math.min(below, r.top - topLimit); // never push the question under the header
      if (below > 0 && by > 0) window.scrollBy({ top: by, behavior: 'smooth' });
      return;
    }
    const top = q ? q.offsetTop - box.offsetTop - 12 : box.scrollHeight;
    box.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, typing, done, ended, interacted]);

  useEffect(() => { if (step && interacted && !typing) track('booking_step', { step }); }, [step, typing, interacted]);

  function answer(patch: Partial<Answers>) {
    setInteracted(true);
    if (patch.intent === 'yes') loadPlaces(); // start loading address suggestions early
    setA((prev) => ({ ...prev, ...patch }));
  }
  function edit(s: StepId) {
    if (done) return;
    setInteracted(true);
    setPrevious(a);
    setA(rewindTo(a, s));
  }
  function restart() { clearSaved(); setInteracted(true); setDone(null); setPrevious({}); setA({}); }

  const total = stepsFor({ ...a, intent: 'yes' }).length - 1;
  const progress = done ? 1 : Math.min(1, past.length / total);

  return (
    <div className={page ? 'cb cb-page' : 'cb'}>
      <div className="cb-head">
        <h2 className="cb-title">Book Your <span>Transfer</span></h2>
        <div className="cb-progress" role="progressbar" aria-label="Booking progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
          <span style={{ width: `${progress * 100}%` }} />
        </div>
      </div>
      <div className="cb-log" ref={log} role="log" aria-live="polite" aria-relevant="additions">
        {past.map((s) => (
          <div className="cb-pair" key={s}>
            <Bot q={question(s, a, ctx)} />
            <button type="button" className="cb-me" onClick={() => edit(s)} disabled={Boolean(done)} aria-label={`${answerLabel(s, a)}. Change this answer`}>
              <span>{answerLabel(s, a)}</span>
              {!done && <svg className="cb-me-edit" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>}
            </button>
          </div>
        ))}

        <div ref={current}>
          {typing && <div className="cb-bot cb-typing" aria-label="Typing"><i /><i /><i /></div>}
          {!typing && step && step !== 'summary' && (
            <div className="cb-turn">
              <Bot q={question(step, a, ctx)} />
              <div className="cb-controls"><Controls key={step} step={step} a={a} ctx={ctx} answer={answer} /></div>
            </div>
          )}
          {!typing && step === 'summary' && (
            <div className="cb-turn">
              <Bot q={question('summary', a, ctx)} />
              <Summary a={a} ctx={ctx} onEdit={edit} onBooked={(bookingId) => { clearSaved(); track('booking_submitted', { airport: a.airport, trip: a.trip }); setDone({ bookingId }); }} />
            </div>
          )}
          {ended && <NoThanks onRestart={restart} />}
          {done && <Done a={a} bookingId={done.bookingId} onRestart={restart} />}
        </div>
      </div>
      {past.length > 0 && !done && !ended && (
        <div className="cb-foot">
          <button type="button" className="cb-link" onClick={() => edit(past[past.length - 1])}><IconBack /> Back</button>
          <span className="cb-muted">Tap any answer to change it</span>
        </div>
      )}
    </div>
  );
}

function Bot({ q }: { q: { lead?: string; text: string; hint?: string } }) {
  return (
    <div className="cb-bot">
      {q.lead && <p className="cb-lead">{q.lead}</p>}
      <p>{q.text}</p>
      {q.hint && <p className="cb-hint">{q.hint}</p>}
    </div>
  );
}

function NoThanks({ onRestart }: { onRestart: () => void }) {
  return (
    <div className="cb-turn">
      <div className="cb-bot">
        <p>No problem. We also do private hire, corporate travel, events and long-distance journeys.</p>
        <p className="cb-hint">Ask for a quote and we'll reply with a price, or give us a call.</p>
      </div>
      <div className="cb-controls cb-grid cb-grid-2">
        <a className="cb-opt cb-opt-link" href={QUOTE_URL}>Get a Quote</a>
        <a className="cb-opt cb-opt-link" href={'tel:' + PHONE_TEL}>Call {PHONE_DISPLAY}</a>
        <button type="button" className="cb-opt cb-span-2" onClick={onRestart}>Actually, I'm booking an airport transfer</button>
      </div>
    </div>
  );
}

function Summary({ a, ctx, onEdit, onBooked }: { a: Answers; ctx: Ctx; onEdit: (s: StepId) => void; onBooked: (id: string | null) => void }) {
  const [terms, setTerms] = useState(false);
  const [honey, setHoney] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const price = priceFor(a, ctx.airports, ctx.extraStop);
  const stops = (a.stops || []).filter((s) => s.trim()).length;
  const rows: [string, string, StepId][] = [
    ['Journey', `${answerLabel('direction', a)}, ${answerLabel('trip', a).toLowerCase()}`, 'direction'],
    ['Airport', answerLabel('airport', a), 'airport'],
    [a.direction === 'to' ? 'Pickup' : 'Drop-off', answerLabel('address', a), 'address'],
    ...(a.direction === 'from' ? [['Flight', answerLabel('flight', a), 'flight'] as [string, string, StepId]] : []),
    [a.direction === 'to' ? 'Pickup time' : 'Landing time', answerLabel('when', a), 'when'],
    ...(a.trip === 'return' ? [[a.direction === 'to' ? 'Return landing' : 'Return pickup', answerLabel('retWhen', a), 'retWhen'] as [string, string, StepId]] : []),
    ...(a.trip === 'return' && a.direction === 'to' ? [['Return flight', answerLabel('retFlight', a), 'retFlight'] as [string, string, StepId]] : []),
    ['Passengers', String(a.passengers), 'passengers'],
    ['Suitcases', String(a.bags || 0), 'bags'],
    ['Extra stops', stops ? (a.stops || []).join('; ') : 'None', 'stops'],
    ['Name', a.name || '', 'contact'],
    ['Phone', a.phone || '', 'contact'],
    ...(a.email ? [['Email', a.email, 'contact'] as [string, string, StepId]] : []),
  ];

  async function send() {
    if (!terms) { setError('Please tick the box to accept the cancellation policy.'); return; }
    setBusy(true);
    setError(null);
    const r = await submitBooking(buildPayload(a, honey));
    setBusy(false);
    if (r.ok) onBooked(r.bookingId); else setError(r.error);
  }

  return (
    <div className="cb-summary">
      <dl className="cb-rows">
        {rows.map(([k, v, s]) => (
          <div key={k}><dt>{k}</dt><dd>{v}</dd><button type="button" className="cb-link" onClick={() => onEdit(s)} aria-label={`Change ${k.toLowerCase()}`}>Change</button></div>
        ))}
      </dl>
      <div className="cb-terms">
        <p className="cb-terms-title">Before you book: cancellations</p>
        <p>Free more than 48 hours before pickup. 25% of the fare from 48 hours before, 50% from 24 hours before, and the full fare from 2 hours before, once the driver has set off, or if no one is there to be picked up. If someone you booked for cancels, it counts as your cancellation. Changing flight details or the passenger's name is free. If we cancel, you get a full refund.</p>
        <label className="cb-check">
          <input type="checkbox" checked={terms} onChange={(e: any) => { setTerms(e.currentTarget.checked); setError(null); }} />
          <span>I have read and accept the <a href="/terms#cancellation" target="_blank" rel="noopener">Booking, Payment, Changes and Cancellation Policy</a> and the <a href="/terms" target="_blank" rel="noopener">Terms &amp; Conditions</a>, including the cancellation charges above. I understand that if my booking is confirmed I must pay the price and any cancellation charge due under these terms.</span>
        </label>
      </div>
      <div className="cb-hp" aria-hidden="true"><label>Leave this empty<input tabIndex={-1} autoComplete="off" value={honey} onChange={(e: any) => setHoney(e.currentTarget.value)} /></label></div>
      {error && <p className="cb-error" role="alert">{error}</p>}
      {/* The total price sits directly before the order button (consumer contract rules). */}
      <div className="cb-price" id="cbOrderLine">
        {price != null ? (
          <><strong>£{price}</strong><span>Fixed price for {a.trip === 'return' ? 'your return journey' : 'this journey'}{stops ? `, including ${stops} extra stop${stops > 1 ? 's' : ''}` : ''}. Nothing extra unless you agree it first. You pay once we confirm.</span></>
        ) : (
          <span>We'll confirm the price before your booking is confirmed. You pay once we confirm.</span>
        )}
      </div>
      <button type="button" className="cb-btn cb-btn-wide cb-btn-big" id="cbSubmit" onClick={send} disabled={busy} aria-busy={busy}>
        {busy ? <><span className="cb-spin" aria-hidden="true" /> Sending…</> : 'Request Transfer · I Agree to Pay if Confirmed'}
      </button>
    </div>
  );
}

function Done({ a, bookingId, onRestart }: { a: Answers; bookingId: string | null; onRestart: () => void }) {
  const first = (a.name || '').split(' ')[0];
  const [ref, setRef] = useState<string | null>(null);
  useEffect(() => {
    if (!bookingId) return;
    fetch('/api/booking/get?id=' + encodeURIComponent(bookingId)).then((r) => (r.ok ? r.json() : null)).then((d) => { if (d && d.ref) setRef(String(d.ref)); }).catch(() => { /* the link below still works */ });
  }, [bookingId]);
  return (
    <div className="cb-turn">
      <div className="cb-bot cb-success">
        <p className="cb-lead">Booking request received</p>
        {ref && <p className="cb-ref">Your reference <strong>{ref}</strong></p>}
        <p>Thank you{first ? `, ${first}` : ''}. Here's what happens next:</p>
        <ol>
          <li>Our team checks availability for your journey.</li>
          <li>{a.email ? `Once it's confirmed, we email you at ${a.email}.` : "Once it's confirmed, we let you know."} We may also text you.</li>
          <li>Then you choose how to pay, by card online or cash on the day, from your booking page.</li>
        </ol>
      </div>
      <div className="cb-controls">
        <a className="cb-btn cb-btn-wide cb-btn-big" href={bookingId ? `/booking?id=${encodeURIComponent(bookingId)}` : '/booking'}>View My Booking Status</a>
        <p className="cb-muted cb-mt">Questions? <a className="cb-a" href={WHATSAPP_URL} target="_blank" rel="noopener">WhatsApp us</a> or call <a className="cb-a" href={'tel:' + PHONE_TEL}>{PHONE_DISPLAY}</a>.</p>
        <button type="button" className="cb-link cb-mt" onClick={onRestart}>Make another booking</button>
      </div>
    </div>
  );
}
