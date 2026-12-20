// What the assistant asks at each step, how the customer's answer reads back
// in the chat, and the buttons / fields for answering. One entry per step.

import { useEffect, useState } from 'react';
import type { Airport } from './config';
import { MAX_BAGS, MAX_PASSENGERS, MAX_STOPS, OTHER_AIRPORT, PHONE_DISPLAY, PHONE_TEL, QUOTE_URL } from './config';
import { fmtWhen } from './dates';
import type { Answers, StepId } from './logic';
import { priceFor, validateEmail, validateFlight, validatePhone } from './logic';
import { AddressInput } from './AddressInput';
import { DatePicker } from './DatePicker';
import { IconArrive, IconClose, IconDepart } from './icons';

export type Ctx = {
  airports: Airport[];
  extraStop: number;
  preselect?: string;
  saved: { label: string; address: string }[];
  interacted: boolean;
  /** Details of a signed-in customer, to fill in the contact step. */
  prefill: { name?: string; phone?: string; email?: string };
  /** Answers from before the customer went back to change one: typed answers start from these. */
  previous: Answers;
};

export type Question = { lead?: string; text: string; hint?: string };

const gbp = (n: number) => '£' + (Number.isInteger(n) ? n : n.toFixed(2));
const isOther = (a: Answers, ctx: Ctx) => Boolean(a.airport) && !ctx.airports.some((x) => x.name === a.airport && x.name !== OTHER_AIRPORT);

export function question(step: StepId, a: Answers, ctx: Ctx): Question {
  const to = a.direction === 'to';
  switch (step) {
    case 'intent': return { text: 'Hello! Are you booking an airport transfer?' };
    case 'direction': return { text: 'Are you going to the airport or from the airport?' };
    case 'trip': return { text: 'One way, or a return journey?' };
    case 'airport': return { text: 'Which airport?' };
    case 'address': {
      const price = priceFor(a, ctx.airports, ctx.extraStop);
      const lead = price != null
        ? `${a.airport}: ${gbp(price)} ${a.trip === 'return' ? 'return' : 'one way'}. That's a fixed price.`
        : `We'll confirm the price for ${a.airport} before your booking is confirmed.`;
      return { lead, text: to ? "What's your pickup address?" : "What's your drop-off address?", hint: 'Start typing and pick your address, or enter a postcode.' };
    }
    case 'flight': return { text: "What's your flight number?", hint: 'We track your flight, so your driver knows if it lands early or late.' };
    case 'passengers': return { text: 'How many passengers?' };
    case 'bags': return { text: 'How many suitcases?' };
    case 'when': return to
      ? { text: 'When should we pick you up?', hint: 'Leave plenty of time for check-in.' }
      : { text: 'When does your flight land?', hint: 'Use the scheduled landing time.' };
    case 'retWhen': return to
      ? { lead: 'Now your return journey.', text: 'When does your return flight land?', hint: 'Use the scheduled landing time.' }
      : { lead: 'Now your return journey.', text: 'When should we pick you up to go back to the airport?' };
    case 'retFlight': return { text: "What's your return flight number?" };
    case 'stops': return { text: 'Any extra stops along the way?', hint: `Each extra stop is ${gbp(ctx.extraStop)}.` };
    case 'contact': return { text: 'Almost done. Just need your details.' };
    case 'summary': return { text: "Here's your booking. Please check it's all correct." };
  }
}

/** The customer's answer as it reads in their chat bubble. */
export function answerLabel(step: StepId, a: Answers): string {
  switch (step) {
    case 'intent': return a.intent === 'yes' ? 'Yes' : 'No';
    case 'direction': return a.direction === 'to' ? 'To the airport' : 'From the airport';
    case 'trip': return a.trip === 'return' ? 'Return' : 'One way';
    case 'airport': return a.airport || '';
    case 'address': return a.address || '';
    case 'flight': return (a.flight || '').toUpperCase();
    case 'passengers': return `${a.passengers} passenger${a.passengers === 1 ? '' : 's'}`;
    case 'bags': return a.bags ? `${a.bags} suitcase${a.bags === 1 ? '' : 's'}` : 'No suitcases';
    case 'when': return a.date && a.time ? fmtWhen(a.date, a.time) : '';
    case 'retWhen': return a.retDate && a.retTime ? fmtWhen(a.retDate, a.retTime) : '';
    case 'retFlight': return (a.retFlight || '').toUpperCase();
    case 'stops': {
      const s = (a.stops || []).filter((x) => x.trim());
      return s.length ? `${s.length} extra stop${s.length === 1 ? '' : 's'}: ${s.join('; ')}` : 'No extra stops';
    }
    case 'contact': return [a.name, a.phone, a.email].filter(Boolean).join(' · ');
    case 'summary': return '';
  }
}

type ControlProps = { a: Answers; ctx: Ctx; answer: (patch: Partial<Answers>) => void };

function Choice({ label, sub, selected, onClick, icon }: { label: string; sub?: string; selected?: boolean; onClick: () => void; icon?: any }) {
  return (
    <button type="button" className={'cb-opt' + (selected ? ' cb-selected' : '')} onClick={onClick}>
      {icon && <span className="cb-opt-icon" aria-hidden="true">{icon}</span>}
      <span className="cb-opt-text"><span className="cb-opt-label">{label}</span>{sub && <span className="cb-opt-sub">{sub}</span>}</span>
    </button>
  );
}

function TextStep({ initial, placeholder, label, validate, upper, onDone }: { initial?: string; placeholder: string; label: string; validate: (s: string) => string | null; upper?: boolean; onDone: (v: string) => void }) {
  const [v, setV] = useState(initial || '');
  const [err, setErr] = useState<string | null>(null);
  const go = () => { const e = validate(v); if (e) { setErr(e); return; } onDone(upper ? v.replace(/\s+/g, '').toUpperCase() : v.trim()); };
  return (
    <form className="cb-row" onSubmit={(e: any) => { e.preventDefault(); go(); }}>
      <input className="cb-input" value={v} placeholder={placeholder} aria-label={label} autoComplete="off" autoCapitalize={upper ? 'characters' : undefined}
        aria-invalid={err ? 'true' : undefined} onChange={(e: any) => { setV(e.currentTarget.value); setErr(null); }} />
      <button type="submit" className="cb-btn">Continue</button>
      {err && <p className="cb-error cb-full" role="alert">{err}</p>}
    </form>
  );
}

function NotForUs({ title }: { title: string }) {
  return (
    <div className="cb-note">
      <p>{title}</p>
      <div className="cb-grid cb-grid-2">
        <a className="cb-opt cb-opt-link" href={QUOTE_URL}>Get a Quote</a>
        <a className="cb-opt cb-opt-link" href={'tel:' + PHONE_TEL}>Call {PHONE_DISPLAY}</a>
      </div>
    </div>
  );
}

export function Controls({ step, a, ctx, answer }: ControlProps & { step: StepId }) {
  switch (step) {
    case 'intent': return (
      <div className="cb-grid cb-grid-2">
        <Choice label="Yes" onClick={() => answer({ intent: 'yes' })} />
        <Choice label="No" onClick={() => answer({ intent: 'no' })} />
      </div>
    );
    case 'direction': return (
      <div className="cb-grid cb-grid-2">
        <Choice icon={<IconDepart />} label="To the airport" sub="I'm flying out" onClick={() => answer({ direction: 'to' })} />
        <Choice icon={<IconArrive />} label="From the airport" sub="I'm landing" onClick={() => answer({ direction: 'from' })} />
      </div>
    );
    case 'trip': return (
      <div className="cb-grid cb-grid-2">
        <Choice label="One way" onClick={() => answer({ trip: 'oneway' })} />
        <Choice label="Return" sub="There and back" onClick={() => answer({ trip: 'return' })} />
      </div>
    );
    case 'airport': return <AirportStep a={a} ctx={ctx} answer={answer} />;
    case 'address': return <AddressStep a={a} ctx={ctx} answer={answer} />;
    case 'flight': return <TextStep initial={a.flight || ctx.previous.flight} placeholder="e.g. EZY2145" label="Flight number" upper validate={validateFlight} onDone={(v) => answer({ flight: v })} />;
    case 'retFlight': return <TextStep initial={a.retFlight || ctx.previous.retFlight} placeholder="e.g. EZY2146" label="Return flight number" upper validate={validateFlight} onDone={(v) => answer({ retFlight: v })} />;
    case 'passengers': return <PassengersStep answer={answer} />;
    case 'bags': return <BagsStep answer={answer} />;
    case 'when': return <DatePicker onPick={(date, time) => answer({ date, time })} />;
    case 'retWhen': return <DatePicker after={{ date: a.date!, time: a.time! }} onPick={(retDate, retTime) => answer({ retDate, retTime })} />;
    case 'stops': return <StopsStep a={a} ctx={ctx} answer={answer} />;
    case 'contact': return <ContactStep a={a} ctx={ctx} answer={answer} />;
    default: return null;
  }
}

function AirportStep({ a, ctx, answer }: ControlProps) {
  const [other, setOther] = useState(false);
  const ret = a.trip === 'return';
  return (
    <>
      <div className="cb-list">
        {ctx.airports.map((ap) => ap.name === OTHER_AIRPORT ? (
          <Choice key={ap.name} label="Another UK airport" sub="Price on request" selected={other} onClick={() => setOther(true)} />
        ) : (
          <Choice key={ap.name} label={ap.name} selected={ctx.preselect === ap.name}
            sub={(ret ? ap.ret : ap.oneWay) != null ? `${gbp((ret ? ap.ret : ap.oneWay) as number)} ${ret ? 'return' : 'one way'}` : 'Price on request'}
            onClick={() => answer({ airport: ap.name })} />
        ))}
      </div>
      {other && (
        <div className="cb-mt">
          <TextStep placeholder="e.g. Glasgow Airport" label="Which airport?" validate={(s) => (s.trim().length >= 3 ? null : 'Please tell us which airport.')}
            onDone={(v) => answer({ airport: /airport/i.test(v) ? v : `${v} Airport` })} />
        </div>
      )}
    </>
  );
}

function AddressStep({ a, ctx, answer }: ControlProps) {
  const [v, setV] = useState(a.address || ctx.previous.address || '');
  const [err, setErr] = useState<string | null>(null);
  const go = () => { if (v.trim().length < 4) { setErr('Please enter your address or postcode.'); return; } answer({ address: v.trim() }); };
  const to = a.direction === 'to';
  return (
    <div>
      {ctx.saved.length > 0 && (
        <div className="cb-chips" aria-label="Saved addresses">
          {ctx.saved.map((s) => <button type="button" key={s.label + s.address} className="cb-chip" onClick={() => answer({ address: s.address })}>{s.label}</button>)}
        </div>
      )}
      <div className="cb-row">
        <AddressInput value={v} onChange={(x) => { setV(x); setErr(null); }} onEnter={go} autoFocus={ctx.interacted}
          label={to ? 'Pickup address' : 'Drop-off address'} placeholder="Address or postcode" />
        <button type="button" className="cb-btn" onClick={go}>Continue</button>
      </div>
      {v.trim() && <p className="cb-muted cb-mt-sm">Selected: <strong>{v}</strong></p>}
      {err && <p className="cb-error" role="alert">{err}</p>}
    </div>
  );
}

function PassengersStep({ answer }: Pick<ControlProps, 'answer'>) {
  const [many, setMany] = useState(false);
  return (
    <>
      <div className="cb-grid cb-grid-5" role="group" aria-label="Passengers">
        {Array.from({ length: MAX_PASSENGERS }, (_, i) => i + 1).map((n) => (
          <button type="button" key={n} className="cb-opt cb-num" onClick={() => answer({ passengers: n })}>{n}</button>
        ))}
        <button type="button" className={'cb-opt cb-num' + (many ? ' cb-selected' : '')} onClick={() => setMany(true)}>{MAX_PASSENGERS + 1}+</button>
      </div>
      {many && <NotForUs title={`Each of our cars seats up to ${MAX_PASSENGERS} passengers. For ${MAX_PASSENGERS + 1} or more, get a quote or call us and we'll arrange a second car.`} />}
    </>
  );
}

function BagsStep({ answer }: Pick<ControlProps, 'answer'>) {
  const [more, setMore] = useState(false);
  const [n, setN] = useState(5);
  return (
    <>
      <div className="cb-grid cb-grid-6" role="group" aria-label="Suitcases">
        {[0, 1, 2, 3, 4].map((b) => <button type="button" key={b} className="cb-opt cb-num" onClick={() => answer({ bags: b })}>{b}</button>)}
        <button type="button" className={'cb-opt cb-num' + (more ? ' cb-selected' : '')} aria-expanded={more} onClick={() => setMore(true)}>More</button>
      </div>
      {more && (
        <div className="cb-row cb-mt">
          <div className="cb-stepper" role="group" aria-label="Number of suitcases">
            <button type="button" aria-label="One fewer" disabled={n <= 5} onClick={() => setN(n - 1)}>−</button>
            <input type="number" inputMode="numeric" min={5} max={MAX_BAGS} value={n} aria-label="Suitcases"
              onChange={(e: any) => { const x = parseInt(e.currentTarget.value, 10); if (x >= 0) setN(Math.min(MAX_BAGS, x)); }} />
            <button type="button" aria-label="One more" disabled={n >= MAX_BAGS} onClick={() => setN(n + 1)}>+</button>
          </div>
          <button type="button" className="cb-btn" onClick={() => answer({ bags: Math.max(5, Math.min(MAX_BAGS, n)) })}>Continue</button>
          <p className="cb-muted cb-full">More than {MAX_BAGS}? <a href={QUOTE_URL}>Get a quote</a> and we'll find the right car.</p>
        </div>
      )}
    </>
  );
}

function StopsStep({ a, ctx, answer }: ControlProps) {
  const [stops, setStops] = useState<string[]>(a.stops && a.stops.length ? a.stops : (ctx.previous.stops || []));
  const [err, setErr] = useState<string | null>(null);
  if (!stops.length) return (
    <div className="cb-grid cb-grid-2">
      <Choice label="No extra stops" onClick={() => answer({ stops: [] })} />
      <Choice label="Add a stop" sub={`+${gbp(ctx.extraStop)} each`} onClick={() => setStops([''])} />
    </div>
  );
  const done = () => {
    const clean = stops.map((s) => s.trim()).filter(Boolean);
    if (clean.length < stops.length) { setErr('Please fill in or remove the empty stop.'); return; }
    answer({ stops: clean });
  };
  return (
    <div className="cb-stops">
      {stops.map((s, i) => (
        <div className="cb-row" key={i}>
          <AddressInput value={s} autoFocus label={`Stop ${i + 1} address`} placeholder={`Stop ${i + 1} address or postcode`}
            onChange={(x) => { const n = stops.slice(); n[i] = x; setStops(n); setErr(null); }} />
          <button type="button" className="cb-icon-btn" aria-label={`Remove stop ${i + 1}`} onClick={() => setStops(stops.filter((_, j) => j !== i))}><IconClose /></button>
        </div>
      ))}
      {err && <p className="cb-error" role="alert">{err}</p>}
      <div className="cb-row">
        {stops.length < MAX_STOPS && <button type="button" className="cb-btn cb-btn-ghost" onClick={() => setStops([...stops, ''])}>+ Add another stop</button>}
        <button type="button" className="cb-btn" onClick={done}>Done</button>
      </div>
    </div>
  );
}

function ContactStep({ a, ctx, answer }: ControlProps) {
  const [name, setName] = useState(a.name || ctx.previous.name || ctx.prefill.name || '');
  const [phone, setPhone] = useState(a.phone || ctx.previous.phone || ctx.prefill.phone || '');
  const [email, setEmail] = useState(a.email || ctx.previous.email || ctx.prefill.email || '');
  const [errs, setErrs] = useState<Record<string, string>>({});
  // The sign-in may finish after this step appears: fill only empty fields.
  useEffect(() => {
    if (ctx.prefill.name) setName((v) => v || ctx.prefill.name || '');
    if (ctx.prefill.phone) setPhone((v) => v || ctx.prefill.phone || '');
    if (ctx.prefill.email) setEmail((v) => v || ctx.prefill.email || '');
  }, [ctx.prefill]);
  const go = () => {
    const e: Record<string, string> = {};
    if (name.trim().length < 2) e.name = 'Please enter your full name.';
    const p = validatePhone(phone); if (p) e.phone = p;
    const m = validateEmail(email); if (m) e.email = m;
    setErrs(e);
    if (!Object.keys(e).length) answer({ name: name.trim(), phone: phone.trim(), email: email.trim() });
  };
  const field = (id: string, label: string, value: string, set: (v: string) => void, props: Record<string, unknown>) => (
    <label className="cb-field">
      <span>{label}</span>
      <input className="cb-input" value={value} aria-invalid={errs[id] ? 'true' : undefined} {...props}
        onChange={(e: any) => { set(e.currentTarget.value); if (errs[id]) setErrs({ ...errs, [id]: '' }); }} />
      {errs[id] && <span className="cb-error" role="alert">{errs[id]}</span>}
    </label>
  );
  return (
    <form className="cb-form" onSubmit={(e: any) => { e.preventDefault(); go(); }} noValidate>
      {field('name', 'Full name', name, setName, { autoComplete: 'name', autoCapitalize: 'words' })}
      {field('phone', 'Phone number', phone, setPhone, { type: 'tel', inputMode: 'tel', autoComplete: 'tel', placeholder: '07700 900123' })}
      {field('email', 'Email (recommended)', email, setEmail, { type: 'email', inputMode: 'email', autoComplete: 'email', placeholder: 'For your booking confirmation' })}
      <button type="submit" className="cb-btn cb-btn-wide">Continue</button>
    </form>
  );
}
