// The dedicated booking page (/book): the chat on the left, and on wide
// screens a "Your journey" card that fills in as the customer answers, with
// the fixed price, why to trust us and the cancellation rules in plain words.
// On phones the chat fills the screen and a slim bar shows the route and price.

import { useCallback, useState } from 'react';
import type { Airport } from './config';
import { FALLBACK_AIRPORTS, FALLBACK_EXTRA_STOP, OTHER_AIRPORT } from './config';
import { ChatBooking } from './ChatBooking';
import { IconCheck, IconShield, IconStar } from './icons';
import type { Answers } from './logic';
import { priceFor, stepsFor } from './logic';
import { answerLabel } from './steps';

type Info = { airports: Airport[]; extraStop: number; done: boolean };

export function BookPage({ preselectAirport, rebookId }: { preselectAirport?: string; rebookId?: string }) {
  const [a, setA] = useState<Answers>({});
  const [info, setInfo] = useState<Info>({ airports: FALLBACK_AIRPORTS, extraStop: FALLBACK_EXTRA_STOP, done: false });
  const onChange = useCallback((next: Answers, i: Info) => { setA(next); setInfo(i); }, []);
  const price = priceFor(a, info.airports, info.extraStop);
  const quoted = Boolean(a.airport) && price == null;

  return (
    <div className="bk-grid">
      <div className="bk-chatcol">
        <TrustStrip />
        {a.airport && (
          <div className="bk-bar" aria-live="polite">
            <span className="bk-bar-route">{routeLine(a)}</span>
            <span className="bk-bar-price">{price != null ? `£${price}` : 'Price on request'}</span>
          </div>
        )}
        <ChatBooking mode="page" preselectAirport={preselectAirport} rebookId={rebookId} onChange={onChange} />
      </div>
      <aside className="bk-side" aria-label="Your journey">
        <div className="bk-card">
          <p className="bk-eyebrow">Your journey</p>
          <dl className="bk-rows">
            {rows(a).map(([k, v]) => (
              <div key={k} className={v ? '' : 'bk-empty'}><dt>{k}</dt><dd>{v || '—'}</dd></div>
            ))}
          </dl>
          <div className="bk-total">
            <span>{a.trip === 'return' ? 'Fixed price, both ways' : 'Fixed price'}</span>
            <strong className={price != null ? '' : 'bk-total-wait'}>{price != null ? `£${price}` : quoted ? 'We\u2019ll confirm' : 'Choose an airport'}</strong>
          </div>
          <p className="bk-note">You pay once we confirm your booking: by card online or cash on the day.</p>
        </div>
        <div className="bk-card bk-why">
          <p className="bk-eyebrow">Why EV Exec</p>
          <ul>
            <li><span className="bk-ic bk-gold"><IconStar /></span>5.0 on Google from 18 reviews</li>
            <li><span className="bk-ic"><IconCheck /></span>Fixed price: no meter, no surge</li>
            <li><span className="bk-ic"><IconCheck /></span>Flight monitoring on airport pickups</li>
            <li><span className="bk-ic"><IconShield /></span>Licensed operator (PHO0079), DBS-checked drivers</li>
          </ul>
          <p className="bk-cancel"><strong>Free to cancel</strong> more than 48 hours before pickup. <a href="/terms#cancellation" target="_blank" rel="noopener">Cancellation policy</a></p>
        </div>
      </aside>
    </div>
  );
}

function TrustStrip() {
  return (
    <ul className="bk-trust" aria-label="Why book with us">
      <li><span className="bk-gold"><IconStar /></span>5.0 on Google</li>
      <li><IconCheck />Fixed price</li>
      <li><IconCheck />Free cancellation 48h+</li>
    </ul>
  );
}

function routeLine(a: Answers) {
  const airport = a.airport === OTHER_AIRPORT ? 'Other airport' : (a.airport || '').replace(/ Airport$/, '');
  const dir = a.direction === 'from' ? `From ${airport}` : `To ${airport}`;
  return [dir, a.trip === 'return' ? 'Return' : a.trip === 'oneway' ? 'One way' : ''].filter(Boolean).join(' · ');
}

function rows(a: Answers): [string, string][] {
  const has = (s: string) => stepsFor({ ...a, intent: 'yes' }).includes(s as any);
  const got = (s: any, ok: boolean) => (ok ? answerLabel(s, a) : '');
  const to = a.direction !== 'from';
  const out: [string, string][] = [
    ['Journey', a.direction ? got('direction', true) + (a.trip ? `, ${answerLabel('trip', a).toLowerCase()}` : '') : ''],
    ['Airport', got('airport', Boolean(a.airport))],
    [to ? 'Pickup' : 'Drop-off', got('address', Boolean(a.address))],
  ];
  if (a.direction === 'from') out.push(['Flight', got('flight', Boolean(a.flight))]);
  out.push([to ? 'Pickup time' : 'Landing time', got('when', Boolean(a.date && a.time))]);
  if (a.trip === 'return') out.push([to ? 'Return landing' : 'Return pickup', got('retWhen', Boolean(a.retDate && a.retTime))]);
  out.push(['Passengers', a.passengers ? String(a.passengers) : '']);
  out.push(['Suitcases', a.bags != null ? String(a.bags) : '']);
  if (has('stops') && a.stops && a.stops.length) out.push(['Extra stops', a.stops.join('; ')]);
  return out;
}
