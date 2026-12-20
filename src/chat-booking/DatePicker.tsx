// Date and time picker for the chat. Monday-first calendar, dates shown as
// DD/MM/YYYY, times as 24-hour buttons (hour, then minutes in 5s). Nothing
// earlier than now (UK time) or than `after` can be chosen.

import { IconBack, IconNext } from './icons';
import { useState } from 'react';
import { addDays, fmtDate, ukNow, ukNowPlus, validateWhen, weekday } from './dates';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const pad = (n: number) => String(n).padStart(2, '0');

type Props = {
  /** Outbound journey, when this picks the return. */
  after?: { date: string; time: string };
  onPick: (date: string, time: string) => void;
};

export function DatePicker({ after, onPick }: Props) {
  const now = ukNow();
  const minDate = after && after.date > now.date ? after.date : now.date;
  const [date, setDate] = useState<string | null>(null);
  const [hour, setHour] = useState<number | null>(null);
  const [showCal, setShowCal] = useState(Boolean(after));
  const [error, setError] = useState<string | null>(null);

  function pickDate(d: string) { setDate(d); setHour(null); setError(null); }

  function pickMinute(m: number) {
    if (date == null || hour == null) return;
    const time = `${pad(hour)}:${pad(m)}`;
    const err = validateWhen(date, time, new Date(), after);
    if (err) { setError(err); return; }
    onPick(date, time);
  }

  // Earliest allowed time on the chosen day, "HH:MM" (exclusive).
  const floor = date === now.date ? now.time : '';
  const afterFloor = after && date === after.date ? after.time : '';
  const limit = floor > afterFloor ? floor : afterFloor;
  const hourOk = (h: number) => !limit || `${pad(h)}:55` > limit;
  const minuteOk = (m: number) => hour == null || !limit || `${pad(hour)}:${pad(m)}` > limit;

  if (date) {
    return (
      <div className="cb-picker">
        <div className="cb-picker-head">
          <button type="button" className="cb-link" onClick={() => { setDate(null); setHour(null); }}><IconBack /> {fmtDate(date)}</button>
          <span className="cb-muted">{hour == null ? 'Choose the hour' : 'Choose the minutes'}</span>
        </div>
        {hour == null ? (
          <div className="cb-grid cb-grid-6" role="group" aria-label="Hour">
            {Array.from({ length: 24 }, (_, h) => (
              <button type="button" key={h} className="cb-opt cb-opt-sm" disabled={!hourOk(h)} onClick={() => setHour(h)}>{pad(h)}</button>
            ))}
          </div>
        ) : (
          <>
            <button type="button" className="cb-link cb-mb" onClick={() => setHour(null)}>← {pad(hour)}:__ change hour</button>
            <div className="cb-grid cb-grid-6" role="group" aria-label="Minutes">
              {Array.from({ length: 12 }, (_, i) => i * 5).map((m) => (
                <button type="button" key={m} className="cb-opt cb-opt-sm" disabled={!minuteOk(m)} onClick={() => pickMinute(m)}>{pad(hour)}:{pad(m)}</button>
              ))}
            </div>
          </>
        )}
        {error && <p className="cb-error" role="alert">{error}</p>}
      </div>
    );
  }

  return (
    <div className="cb-picker">
      {!after && (
        <div className="cb-grid cb-grid-2 cb-mb">
          <button type="button" className="cb-opt" onClick={() => pickDate(now.date)}>Today</button>
          <button type="button" className="cb-opt" onClick={() => pickDate(addDays(now.date, 1))}>Tomorrow</button>
          <button type="button" className="cb-opt" onClick={() => { const t = ukNowPlus(120); onPick(t.date, t.time); }}>In 2 hours</button>
          <button type="button" className={'cb-opt' + (showCal ? ' cb-selected' : '')} aria-expanded={showCal} onClick={() => setShowCal(!showCal)}>Pick a date</button>
        </div>
      )}
      {showCal && <Calendar min={minDate} onPick={pickDate} />}
    </div>
  );
}

function Calendar({ min, onPick }: { min: string; onPick: (d: string) => void }) {
  const [y0, m0] = min.split('-').map(Number);
  const [ym, setYm] = useState({ y: y0, m: m0 });
  const first = `${ym.y}-${pad(ym.m)}-01`;
  const lead = (weekday(first) + 6) % 7; // Monday first
  const daysIn = new Date(Date.UTC(ym.y, ym.m, 0)).getUTCDate();
  const canBack = ym.y > y0 || (ym.y === y0 && ym.m > m0);
  const move = (n: number) => setYm(({ y, m }) => { const t = m - 1 + n; return { y: y + Math.floor(t / 12), m: ((t % 12) + 12) % 12 + 1 }; });
  const today = ukNow().date;

  return (
    <div className="cb-cal">
      <div className="cb-cal-head">
        <button type="button" className="cb-cal-nav" onClick={() => move(-1)} disabled={!canBack} aria-label="Previous month"><IconBack /></button>
        <span aria-live="polite">{pad(ym.m)}/{ym.y}</span>
        <button type="button" className="cb-cal-nav" onClick={() => move(1)} aria-label="Next month"><IconNext /></button>
      </div>
      <div className="cb-cal-grid" role="grid">
        {DAYS.map((d) => <span key={d} className="cb-cal-dow">{d}</span>)}
        {Array.from({ length: lead }, (_, i) => <span key={'x' + i} />)}
        {Array.from({ length: daysIn }, (_, i) => {
          const d = `${ym.y}-${pad(ym.m)}-${pad(i + 1)}`;
          return (
            <button type="button" key={d} className={'cb-cal-day' + (d === today ? ' cb-today' : '')} disabled={d < min}
              aria-label={fmtDate(d)} onClick={() => onPick(d)}>{i + 1}</button>
          );
        })}
      </div>
    </div>
  );
}
