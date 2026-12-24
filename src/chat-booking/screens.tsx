// The screens of the booking form. Each draws its fields from the
// answers and reports changes; the rules live in logic.ts.

import { useState } from 'react';
import type { Airport, Standard, VehicleClass } from './config';
import { CLASS_NAME, MAX_BAGS, MAX_PASSENGERS, MAX_STOPS, OTHER_AIRPORT, PHONE_DISPLAY, PHONE_TEL, QUOTE_URL, SHORT_NOTICE_MINS } from './config';
import { fmtWhen, ukNow, ukNowPlus } from './dates';
import type { Answers, Leg, Problems, Screen } from './logic';
import { changeTrip, fareFor, fullAddress, headline, isDirect, largestParty, legKind, legWhen, leadFor, needsHouse, pickupWarning, sameAddress, shortAddress, suggestion } from './logic';
import type { PastTrip } from './site';
import { AddressInput } from './AddressInput';
import { CarLarge, CarStandard, IconArrive, IconBag, IconClose, IconDepart, IconPeople } from './icons';

export type Ctx = {
  airports: Airport[];
  extraStop: number;
  /** Standard cars' sizes and prices, or null when only EV Executive is on offer. */
  standard: Standard | null;
  saved: { label: string; address: string }[];
  /** A signed-in customer's own trips, most booked first. */
  regular: PastTrip[];
  onRegular: (t: PastTrip) => void;
  /** Goes up when the address is filled in for the customer, so the box starts again from it. */
  filled: number;
};

export type ScreenProps = {
  a: Answers;
  set: (next: Answers) => void;
  errs: Problems;
  ctx: Ctx;
  /** Moves on to the next screen with these answers. */
  next: (a: Answers) => void;
};

export const gbp = (n: number) => '£' + (Number.isInteger(n) ? n : n.toFixed(2));
export const shortAirport = (name?: string) => (name || '').replace(/ Airport$/, '');

function Err({ id, errs }: { id: string; errs: Problems }) {
  return errs[id] ? <p className="cb-error" role="alert" data-err={id}>{errs[id]}</p> : null;
}

/** A label with its input. `error` ties the message to the field. */
function Field({ id, label, optional, errs, children }: { id: string; label: string; optional?: boolean; errs: Problems; children: any }) {
  return (
    <div className="cb-field">
      <label htmlFor={'cb-' + id}>{label}{optional && <span className="cb-optional"> (optional)</span>}</label>
      {children}
      <Err id={id} errs={errs} />
    </div>
  );
}

/** The phone's own date or time picker. A click anywhere on the box opens it on a computer too. */
function Picker({ id, type, value, min, errs, onChange }: { id: string; type: 'date' | 'time'; value?: string; min?: string; errs: Problems; onChange: (v: string) => void }) {
  return (
    <input id={'cb-' + id} className="cb-input cb-native" type={type} value={value || ''} min={min} aria-invalid={errs[id] ? 'true' : undefined}
      onClick={(e: any) => { try { e.currentTarget.showPicker && e.currentTarget.showPicker(); } catch { /* the box still takes typing */ } }}
      onInput={(e: any) => onChange(e.currentTarget.value)} />
  );
}

function Pick({ label, sub, selected, onClick, icon, className = '' }: { label: string; sub?: string; selected: boolean; onClick: () => void; icon?: any; className?: string }) {
  return (
    <button type="button" className={`cb-opt ${className}${selected ? ' cb-selected' : ''}`} aria-pressed={selected} onClick={onClick}>
      {icon && <span className="cb-opt-icon" aria-hidden="true">{icon}</span>}
      <span className="cb-opt-text"><span className="cb-opt-label">{label}</span>{sub && <span className="cb-opt-sub">{sub}</span>}</span>
    </button>
  );
}

// ── 1. Trip ──────────────────────────────────────────────────────────────────

/** "Home" when they saved it under a name, otherwise the first line of the address. */
function placeName(address: string, saved: Ctx['saved']): string {
  const s = saved.find((x) => sameAddress(x.address, address));
  return s ? s.label : shortAddress(address);
}

function RegularTrips({ ctx }: { ctx: Ctx }) {
  return (
    <section className="cb-regular" aria-label="Book again">
      <p className="cb-label">Book again <span>just add your dates</span></p>
      {ctx.regular.map((t) => {
        const place = placeName(t.address, ctx.saved);
        const [from, to] = t.direction === 'to' ? [place, shortAirport(t.airport)] : [shortAirport(t.airport), place];
        const cls: VehicleClass = ctx.standard && t.vehicle === 'standard' ? 'standard' : 'executive';
        const price = fareFor({ airport: t.airport, trip: t.trip, stops: t.stops, passengers: t.passengers || undefined, bags: t.bags || undefined }, cls, ctx).price;
        const bits = [t.trip === 'return' ? 'Return' : 'One way', t.passengers ? `${t.passengers} passenger${t.passengers === 1 ? '' : 's'}` : '', t.stops.length ? `${t.stops.length} extra stop${t.stops.length === 1 ? '' : 's'}` : '', ctx.standard ? CLASS_NAME[cls] : ''];
        return (
          <button type="button" className="cb-opt cb-again" key={t.id} onClick={() => ctx.onRegular(t)}>
            <span className="cb-opt-text"><span className="cb-opt-label">{from} to {to}</span><span className="cb-opt-sub">{bits.filter(Boolean).join(', ')}</span></span>
            {price != null && <strong>{gbp(price)}</strong>}
          </button>
        );
      })}
      <p className="cb-or"><span>or book a new trip</span></p>
    </section>
  );
}

export function TripScreen({ a, set, errs, ctx, next }: ScreenProps) {
  const listed = ctx.airports.filter((x) => x.name !== OTHER_AIRPORT);
  const isOther = Boolean(a.airport) && !listed.some((x) => x.name === a.airport);
  const ret = a.trip === 'return';
  const typed = isOther && a.airport !== OTHER_AIRPORT ? a.airport : '';

  function choose(name: string) {
    const n = changeTrip(a, { airport: name });
    set(n);
    if (n.direction) next(n); // everything on this screen is answered
  }

  return (
    <>
      {ctx.regular.length > 0 && <RegularTrips ctx={ctx} />}
      <div className="cb-group" role="group" aria-label="Direction">
        <div className="cb-grid cb-grid-2">
          <Pick icon={<IconDepart />} label="To the airport" selected={a.direction === 'to'} onClick={() => set(changeTrip(a, { direction: 'to' }))} />
          <Pick icon={<IconArrive />} label="From the airport" selected={a.direction === 'from'} onClick={() => set(changeTrip(a, { direction: 'from' }))} />
        </div>
        <Err id="direction" errs={errs} />
      </div>
      <div className="cb-seg" role="group" aria-label="One way or return">
        <button type="button" aria-pressed={!ret} className={ret ? '' : 'cb-on'} onClick={() => set(changeTrip(a, { trip: 'oneway' }))}>One way</button>
        <button type="button" aria-pressed={ret} className={ret ? 'cb-on' : ''} onClick={() => set(changeTrip(a, { trip: 'return' }))}>Return</button>
      </div>
      <div className="cb-group" role="group" aria-label="Airport">
        <p className="cb-label">Which airport? <span>Fixed price per car, {ret ? 'both ways' : 'one way'}</span></p>
        <div className="cb-grid cb-grid-2">
          {listed.map((ap) => {
            // Before the party and the vehicle are known: the lowest price on offer.
            const p = headline({ ...a, airport: ap.name, vehicle: undefined, passengers: undefined, bags: undefined, stops: [] }, ctx);
            return <Pick key={ap.name} className="cb-airport" label={shortAirport(ap.name)} sub={p.price != null ? (p.from ? 'from ' : '') + gbp(p.price) : 'Price on request'} selected={a.airport === ap.name} onClick={() => choose(ap.name)} />;
          })}
          <Pick className="cb-airport" label="Another airport" sub="Price on request" selected={isOther} onClick={() => { if (!isOther) set(changeTrip(a, { airport: OTHER_AIRPORT })); }} />
        </div>
        {isOther && (
          <div className="cb-mt">
            <Field id="airport" label="Airport name" errs={errs}>
              <input id="cb-airport" className="cb-input" value={typed} placeholder="e.g. Glasgow Airport" autoComplete="off" autoCapitalize="words" maxLength={80}
                onInput={(e: any) => set(changeTrip(a, { airport: e.currentTarget.value.trimStart() || OTHER_AIRPORT }))} />
            </Field>
          </div>
        )}
        {!isOther && <Err id="airport" errs={errs} />}
      </div>
    </>
  );
}

// ── 2. When ──────────────────────────────────────────────────────────────────

function LegFields({ which, a, set, errs }: ScreenProps & { which: 'out' | 'back' }) {
  const leg = a[which];
  const arrive = legKind(a, which) === 'arrive';
  const direct = isDirect(a, which);
  const change = (patch: Partial<Leg>) => set({ ...a, [which]: { ...leg, ...patch } });
  const when = legWhen(a, which);
  const suggested = suggestion(a, which);
  const own = !direct && leg.pickupTime !== undefined;
  const warn = pickupWarning(a, which);
  const first = which === 'out' ? null : legWhen(a, 'out');
  const min = first ? first.date : ukNow().date;
  const soon = which === 'out' && when ? (() => { const s = ukNowPlus(SHORT_NOTICE_MINS); return `${when.date} ${when.time}` < `${s.date} ${s.time}`; })() : false;

  return (
    <>
      <div className="cb-two">
        <Field id={which + 'Date'} label={direct ? 'Pickup date' : 'Flight date'} errs={errs}>
          <Picker id={which + 'Date'} type="date" value={leg.date} min={min} errs={errs} onChange={(v) => change({ date: v || undefined })} />
        </Field>
        {direct ? (
          <Field id={which + 'Pickup'} label="Pickup time" errs={errs}>
            <Picker id={which + 'Pickup'} type="time" value={leg.pickupTime} errs={errs} onChange={(v) => change({ pickupTime: v || undefined })} />
          </Field>
        ) : (
          <Field id={which + 'Flight'} label={arrive ? 'Landing time' : 'Flight departs'} errs={errs}>
            <Picker id={which + 'Flight'} type="time" value={leg.flightTime} errs={errs} onChange={(v) => change({ flightTime: v || undefined })} />
          </Field>
        )}
      </div>

      {!arrive && !direct && (
        <label className="cb-tick">
          <input type="checkbox" checked={Boolean(a.longHaul)} onChange={(e: any) => set({ ...a, longHaul: e.currentTarget.checked })} />
          <span>It's a long-haul flight</span>
        </label>
      )}

      {suggested && !own && (
        <div className="cb-suggest" aria-live="polite">
          <div>
            <span className="cb-suggest-k">We suggest picking you up</span>
            <strong>{fmtWhen(suggested.date, suggested.time)}</strong>
            <span className="cb-suggest-s">Time for the drive, traffic and check-in.</span>
          </div>
          <button type="button" className="cb-link" onClick={() => change({ pickupTime: suggested.time })} aria-label="Change pickup time">Change</button>
        </div>
      )}
      {own && (
        <div className="cb-suggest cb-suggest-own">
          <Field id={which + 'Pickup'} label="Your pickup time" errs={errs}>
            <Picker id={which + 'Pickup'} type="time" value={leg.pickupTime} errs={errs} onChange={(v) => change({ pickupTime: v })} />
          </Field>
          {when && <p className="cb-when" aria-live="polite">Pickup: <strong>{fmtWhen(when.date, when.time)}</strong></p>}
          {warn && <p className="cb-warn" role="status">{warn}</p>}
          {suggested && <button type="button" className="cb-link" onClick={() => change({ pickupTime: undefined })}>Use our suggestion ({suggested.time})</button>}
        </div>
      )}
      {!arrive && leadFor(a) != null && (
        <button type="button" className="cb-link cb-quiet" onClick={() => change({ direct: !leg.direct, pickupTime: undefined })}>
          {leg.direct ? 'Use my flight time instead' : "I don't know my flight time"}
        </button>
      )}

      {when && (arrive || direct) && <p className="cb-when" aria-live="polite">{arrive ? 'Landing' : 'Pickup'}: <strong>{fmtWhen(when.date, when.time)}</strong></p>}
      {arrive && (
        <Field id={which + 'Number'} label="Flight number" optional errs={errs}>
          <input id={`cb-${which}Number`} className="cb-input" value={leg.flight || ''} placeholder="e.g. EZY2145" autoComplete="off" autoCapitalize="characters" maxLength={12}
            aria-invalid={errs[which + 'Number'] ? 'true' : undefined} onInput={(e: any) => change({ flight: e.currentTarget.value })} />
          <p className="cb-hint">So we can watch for delays. Don't have it yet? Send it to us later.</p>
        </Field>
      )}
      <Err id={which + 'When'} errs={errs} />
      {soon && !errs[which + 'When'] && (
        <p className="cb-warn" role="status">That's very soon. Please also call <a href={'tel:' + PHONE_TEL}>{PHONE_DISPLAY}</a> so we can check a car is free.</p>
      )}
    </>
  );
}

export function WhenScreen(props: ScreenProps) {
  const { a, set, ctx } = props;
  const ret = a.trip === 'return';
  const { price: one, from } = headline({ ...a, trip: 'oneway', stops: [] }, ctx);
  const { price: both } = headline({ ...a, trip: 'return', stops: [] }, ctx);
  const saving = !from && one != null && both != null ? one * 2 - both : 0;
  return (
    <>
      <section className={ret ? 'cb-leg' : 'cb-group'} aria-label="Outward journey">
        {ret && <h3>{a.direction === 'to' ? 'Going' : 'Arriving'}</h3>}
        <LegFields {...props} which="out" />
      </section>
      {ret ? (
        <section className="cb-leg" aria-label="Return journey">
          <h3>{a.direction === 'to' ? 'Coming home' : 'Going back'}</h3>
          <LegFields {...props} which="back" />
          <button type="button" className="cb-link cb-quiet" onClick={() => set({ ...changeTrip(a, { trip: 'oneway' }), back: {} })}>Remove the return</button>
        </section>
      ) : (
        <button type="button" className="cb-add" onClick={() => set(changeTrip(a, { trip: 'return' }))}>
          <strong>+ Add a return journey</strong>
          {both != null && <span>{from ? 'From ' : ''}{gbp(both)} for both ways{saving > 0 ? `, saves ${gbp(saving)}` : ''}</span>}
        </button>
      )}
    </>
  );
}

// ── 3. Where ─────────────────────────────────────────────────────────────────

function Numbers({ id, label, from, to, value, more, moreText, errs, onPick }: { id: string; label: string; from: number; to: number; value?: number; more: string; moreText: any; errs: Problems; onPick: (n?: number) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="cb-group" role="group" aria-label={label}>
      <p className="cb-label">{label}</p>
      <div className={'cb-nums' + (to - from > 5 ? ' cb-nums-wrap' : '')}>
        {Array.from({ length: to - from + 1 }, (_, i) => i + from).map((n) => (
          <button type="button" key={n} className={'cb-opt cb-num' + (value === n && !open ? ' cb-selected' : '')} aria-pressed={value === n && !open} onClick={() => { setOpen(false); onPick(n); }}>{n}</button>
        ))}
        <button type="button" className={'cb-opt cb-num' + (open ? ' cb-selected' : '')} aria-expanded={open} onClick={() => { setOpen(true); onPick(undefined); }}>{more}</button>
      </div>
      <Err id={id} errs={errs} />
      {open && (
        <div className="cb-note">
          <p>{moreText}</p>
          <div className="cb-grid cb-grid-2">
            <a className="cb-opt cb-opt-link" href={QUOTE_URL}>Get a Quote</a>
            <a className="cb-opt cb-opt-link" href={'tel:' + PHONE_TEL}>Call Us</a>
          </div>
        </div>
      )}
    </div>
  );
}

export function WhereScreen({ a, set, errs, ctx }: ScreenProps) {
  const to = a.direction === 'to';
  const most = largestParty(ctx.standard);
  const label = to ? 'Pickup address' : 'Drop-off address';
  // A saved address replaces what is in the box: a new key makes the box start again from it.
  const [boxKey, setBoxKey] = useState(0);
  const setStop = (i: number, v: string) => set({ ...a, stops: a.stops.map((s, j) => (j === i ? v : s)) });
  return (
    <>
      <div className="cb-group">
        <p className="cb-label" id="cb-address-label">{label}</p>
        {ctx.saved.length > 0 && (
          <div className="cb-chips" role="group" aria-label="Saved addresses">
            {ctx.saved.map((s) => <button type="button" key={s.label + s.address} className={'cb-chip' + (sameAddress(s.address, a.address) ? ' cb-selected' : '')} aria-pressed={sameAddress(s.address, a.address)} onClick={() => { set({ ...a, address: s.address, house: undefined }); setBoxKey(boxKey + 1); }}>{s.label}</button>)}
          </div>
        )}
        <AddressInput key={boxKey + '/' + ctx.filled} value={a.address || ''} label={label} placeholder="Start typing your address" onChange={(v) => set({ ...a, address: v })} />
        <Err id="address" errs={errs} />
        {needsHouse(a.address) && (
          <div className="cb-mt">
            <Field id="house" label="House number or name" errs={errs}>
              <input id="cb-house" className="cb-input" value={a.house || ''} placeholder="e.g. 12 or Rose Cottage" autoComplete="off" maxLength={60}
                aria-invalid={errs.house ? 'true' : undefined} onInput={(e: any) => set({ ...a, house: e.currentTarget.value })} />
            </Field>
          </div>
        )}
        {needsHouse(a.address) && (a.house || '').trim() && <p className="cb-when cb-mt">{to ? 'Pickup' : 'Drop-off'}: <strong>{fullAddress(a)}</strong></p>}
        {a.stops.map((s, i) => (
          <div className="cb-row cb-mt" key={i}>
            <AddressInput value={s} label={`Extra stop ${i + 1} address`} placeholder={`Extra stop ${i + 1}`} onChange={(v) => setStop(i, v)} />
            <button type="button" className="cb-icon-btn" aria-label={`Remove extra stop ${i + 1}`} onClick={() => set({ ...a, stops: a.stops.filter((_, j) => j !== i) })}><IconClose /></button>
          </div>
        ))}
        <Err id="stops" errs={errs} />
        {a.stops.length < MAX_STOPS && (
          <button type="button" className="cb-link cb-quiet" onClick={() => set({ ...a, stops: [...a.stops, ''] })}>+ Add {a.stops.length ? 'another' : 'an extra'} stop ({gbp(ctx.extraStop)})</button>
        )}
      </div>
      <Numbers id="passengers" label="Passengers" from={1} to={most.passengers} value={a.passengers} more={`${most.passengers + 1}+`} errs={errs} onPick={(n) => set({ ...a, passengers: n })}
        moreText={`${ctx.standard ? 'Our largest vehicle seats' : 'Each car seats up to'} ${most.passengers}. For more, ask for a quote and we'll arrange a second car.`} />
      <Numbers id="bags" label="Suitcases" from={0} to={most.bags} value={a.bags} more={`${most.bags + 1}+`} errs={errs} onPick={(n) => set({ ...a, bags: n })}
        moreText={`Our largest ${ctx.standard ? 'vehicle' : 'car'} takes ${most.bags} suitcases. For more, ask for a quote and we'll find the right car.`} />
    </>
  );
}

// ── 4. Vehicle, when there is a choice ───────────────────────────────────────

const size = (s: { passengers: number; bags: number }) => (
  <span className="cb-car-size">
    <span><IconPeople />Up to {s.passengers} passengers</span>
    <span><IconBag />Up to {s.bags} suitcase{s.bags === 1 ? '' : 's'}</span>
  </span>
);

export function VehicleScreen({ a, set, errs, ctx }: ScreenProps) {
  const std = ctx.standard;
  if (!std) return null;
  const exec = fareFor(a, 'executive', ctx);
  const cheap = fareFor(a, 'standard', ctx);
  const where = a.airport ? `${a.trip === 'return' ? 'a return' : 'one way'} ${a.direction === 'from' ? 'from' : 'to'} ${a.airport}` : 'this journey';
  const saving = !exec.no && !cheap.no && exec.price != null && cheap.price != null ? exec.price - cheap.price : 0;
  // Which car the party needs. With no fit at all, show the biggest we have.
  const need = cheap.large && std.large ? std.large : std.car;

  const card = (v: VehicleClass, f: typeof exec, body: any, why: string | null) => {
    const on = a.vehicle === v && !f.no;
    return (
      <button type="button" key={v} className={`cb-car cb-car-${v}${on ? ' cb-selected' : ''}`} aria-pressed={on} disabled={Boolean(f.no)} onClick={() => set({ ...a, vehicle: v })}>
        {body}
        <span className="cb-car-price">
          {f.no ? <span className="cb-car-no">{why}</span>
            : f.price != null ? <><strong>{gbp(f.price)}</strong><span>Fixed price, {a.trip === 'return' ? 'both ways' : 'one way'}</span></>
              : <><strong className="cb-car-ask">Price on request</strong><span>We confirm it before you pay</span></>}
          {v === 'standard' && saving > 0 && <em>Save {gbp(saving)}</em>}
        </span>
      </button>
    );
  };

  return (
    <div className="cb-group" role="group" aria-label="Vehicle">
      <p className="cb-label">Two ways to travel <span>price per vehicle</span></p>
      <div className="cb-cars">
        {card('executive', exec, <>
          <img src="/public/images/opt/ev-exec-tesla-model-y-navy-1000.webp" width={1000} height={787} alt="Navy Tesla Model Y" />
          <span className="cb-car-text">
            <span className="cb-car-name">{CLASS_NAME.executive}</span>
            <span className="cb-car-tag">Premium electric travel</span>
            <span className="cb-car-sub">Tesla Model Y, Tesla Model Y Juniper or Škoda Enyaq. Quiet, premium and always electric.</span>
          </span>
          {size({ passengers: MAX_PASSENGERS, bags: MAX_BAGS })}
        </>, `Our electric cars take up to ${MAX_PASSENGERS} passengers and ${MAX_BAGS} suitcases.${cheap.no ? '' : ' Choose Standard for a larger vehicle.'}`)}
        {card('standard', cheap, <>
          <span className="cb-car-art">{cheap.large && std.large ? <CarLarge /> : <CarStandard />}</span>
          <span className="cb-car-text">
            <span className="cb-car-name">{CLASS_NAME.standard}</span>
            <span className="cb-car-tag">Comfortable travel at a lower price</span>
            <span className="cb-car-sub">{cheap.large && std.large ? 'An MPV or larger vehicle' : 'A saloon or estate car'}, which may be petrol, diesel or hybrid. Comfortable, reliable and straightforward.</span>
          </span>
          {size(need)}
        </>, cheap.no === 'size' ? 'This is more than our Standard vehicles take.' : `Standard is not available for ${where} at the moment.${exec.no ? '' : ' You can still travel in EV Executive.'}`)}
      </div>
      <Err id="vehicle" errs={errs} />
      <p className="cb-hint">Both come with a licensed driver, flight monitoring on airport pickups and the same free cancellation. We'll tell you which car is coming before you travel.</p>
      {exec.no && cheap.no && (
        <div className="cb-note">
          <p>We can't price this journey online for your group. Ask us and we'll find the right vehicle.</p>
          <div className="cb-grid cb-grid-2">
            <a className="cb-opt cb-opt-link" href={QUOTE_URL}>Get a Quote</a>
            <a className="cb-opt cb-opt-link" href={'tel:' + PHONE_TEL}>Call Us</a>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Recap, on the confirm screen and the side card ───────────────────────────

export type RecapRow = { k: string; v: string; screen: Screen };

export function recap(a: Answers, standard: Standard | null = null): RecapRow[] {
  const to = a.direction !== 'from';
  const out = legWhen(a, 'out');
  const back = legWhen(a, 'back');
  const flight = (l: Leg) => (l.flight && l.flight.trim() ? ` (${l.flight.replace(/\s+/g, '').toUpperCase()})` : '');
  const stops = a.stops.filter((s) => s.trim());
  const rows: RecapRow[] = [
    { k: 'Journey', v: a.direction && a.airport && a.airport !== OTHER_AIRPORT ? `${to ? 'To' : 'From'} ${a.airport}${a.trip === 'return' ? ', return' : ', one way'}` : '', screen: 'trip' },
    { k: to ? 'Pickup' : 'Landing', v: out ? fmtWhen(out.date, out.time) + flight(to ? {} : a.out) : '', screen: 'when' },
  ];
  if (a.trip === 'return') rows.push({ k: to ? 'Return landing' : 'Return pickup', v: back ? fmtWhen(back.date, back.time) + flight(to ? a.back : {}) : '', screen: 'when' });
  rows.push({ k: to ? 'From' : 'To', v: fullAddress(a), screen: 'where' });
  if (stops.length) rows.push({ k: stops.length > 1 ? 'Extra stops' : 'Extra stop', v: stops.join('; '), screen: 'where' });
  rows.push({ k: 'Travelling', v: a.passengers ? `${a.passengers} passenger${a.passengers === 1 ? '' : 's'}${a.bags != null ? `, ${a.bags || 'no'} suitcase${a.bags === 1 ? '' : 's'}` : ''}` : '', screen: 'where' });
  if (standard) rows.push({ k: 'Vehicle', v: a.vehicle ? CLASS_NAME[a.vehicle] : '', screen: 'vehicle' });
  return rows;
}

