// The booking page (/book): the four-screen form and, on wide screens, a
// "Your journey" card beside it that fills in as the customer answers, with
// the fixed price, why to trust us and the cancellation rules in plain words.

import { useCallback, useState } from 'react';
import type { VehicleClass } from './config';
import { FALLBACK_AIRPORTS, FALLBACK_EXTRA_STOP } from './config';
import { BookingForm } from './BookingForm';
import { IconCheck, IconShield, IconStar } from './icons';
import type { Answers, Offer } from './logic';
import { emptyAnswers, headline } from './logic';
import { gbp, recap } from './screens';

type Info = Offer & { done: boolean };

export function BookPage({ preselectAirport, rebookId, preselectVehicle }: { preselectAirport?: string; rebookId?: string; preselectVehicle?: VehicleClass }) {
  const [a, setA] = useState<Answers>(emptyAnswers);
  const [info, setInfo] = useState<Info>({ airports: FALLBACK_AIRPORTS, extraStop: FALLBACK_EXTRA_STOP, standard: null, done: false });
  const onChange = useCallback((next: Answers, i: Info) => { setA(next); setInfo(i); }, []);
  const { price, from } = headline(a, info);
  const quoted = Boolean(a.airport) && price == null;

  return (
    <div className="bk-grid">
      <div className="bk-formcol">
        <ul className="bk-trust" aria-label="Why book with us">
          <li><span className="bk-gold"><IconStar /></span>5.0 on Google</li>
          <li><IconCheck />Fixed price</li>
          <li><IconCheck />Free cancellation 48h+</li>
        </ul>
        <BookingForm preselectAirport={preselectAirport} rebookId={rebookId} preselectVehicle={preselectVehicle} onChange={onChange} />
      </div>
      <aside className="bk-side" aria-label="Your journey">
        <div className="bk-card">
          <p className="bk-eyebrow">Your journey</p>
          <dl className="bk-rows">
            {recap(a, info.standard).map((r) => (
              <div key={r.k} className={r.v ? '' : 'bk-empty'}><dt>{r.k}</dt><dd>{r.v || '\u2014'}</dd></div>
            ))}
          </dl>
          <div className="bk-total">
            <span>{a.trip === 'return' ? 'Fixed price, both ways' : 'Fixed price'}</span>
            <strong className={price != null ? '' : 'bk-total-wait'}>{price != null ? (from ? 'from ' : '') + gbp(price) : quoted ? 'We\u2019ll confirm' : 'Choose an airport'}</strong>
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
