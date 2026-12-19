// Dates for the chat booking. House style: DD/MM/YYYY and 24-hour HH:MM,
// UK time. Plain YYYY-MM-DD values are handled as strings / UTC dates so no
// timezone can shift the day.

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function pad(n: number): string { return String(n).padStart(2, '0'); }

/** The UK calendar date and time right now (Europe/London). */
export function ukNow(now: Date = new Date()): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const get = (t: string) => (parts.find((p) => p.type === t) || { value: '' }).value;
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}` };
}

/** Today's date in the UK, YYYY-MM-DD. */
export function ukToday(now: Date = new Date()): string { return ukNow(now).date; }

/** YYYY-MM-DD plus n days. */
export function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** 0 = Sunday … 6 = Saturday. */
export function weekday(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** YYYY-MM-DD → DD/MM/YYYY (rearranged, never parsed). */
export function fmtDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

/** "Sat 26/12/2026 at 14:30" */
export function fmtWhen(iso: string, hhmm: string): string {
  return `${WEEKDAYS[weekday(iso)]} ${fmtDate(iso)} at ${hhmm}`;
}

/** UK date and time `mins` from now, rounded up to the next 5 minutes. */
export function ukNowPlus(mins: number, now: Date = new Date()): { date: string; time: string } {
  const n = ukNow(now);
  const [h, mi] = n.time.split(':').map(Number);
  let total = h * 60 + mi + mins;
  total = Math.ceil(total / 5) * 5;
  const days = Math.floor(total / 1440);
  total %= 1440;
  return { date: addDays(n.date, days), time: `${pad(Math.floor(total / 60))}:${pad(total % 60)}` };
}

/**
 * Checks a chosen date and time. Returns a message, or null when it is fine.
 * `after` is the outbound journey when checking a return.
 */
export function validateWhen(date: string, time: string, now: Date = new Date(), after?: { date: string; time: string }): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return 'Please choose a date.';
  if (!/^\d{2}:\d{2}$/.test(time || '')) return 'Please choose a time.';
  const n = ukNow(now);
  if (date < n.date) return 'That date has passed. Please choose another.';
  if (date === n.date && time <= n.time) return 'That time has already passed today. Please choose a later time.';
  if (after && `${date} ${time}` <= `${after.date} ${after.time}`) return 'Your return needs to be after your outward journey.';
  return null;
}
