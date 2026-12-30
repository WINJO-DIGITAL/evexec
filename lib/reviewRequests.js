'use strict';

// Asks each customer once for a Google review, the morning after their journey.
// Run by the daily reminder cron (api/reminders/trigger.js); no cron of its own.
//
// - The day after a Completed journey. Up to seven days back, so a job the
//   office marks Completed late is still asked about.
// - Out and back is one trip: nothing until the return journey is done.
// - By email when there is one, otherwise as a two-tap text for the office
//   (Operator app, Today, Texts to Send). Never both: twice is nagging.
// - Each person once, ever, matched by email or phone. The message says so,
//   which is why there is no unsubscribe list to keep.
// - Everyone is asked, in the same neutral words, with nothing offered in
//   return: Google and UK consumer law forbid picking only happy customers or
//   rewarding reviews. Do not add a "how was it?" step that filters people.
// - Only a business with a review link (brand.review_url) asks at all.

const { greetingName } = require('./greetingName');
const { brandFor } = require('./brand');
const E = require('./emailContent');
const { sendEmail, handOffSmsToOperator } = require('./notify');
const { sendOrQueue } = require('./notificationQueue');

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://yoltkmhtxwluqxxpewbl.supabase.co';
const LOG_TYPE = 'review_request';
const TEXT_KIND = 'review';
const DAYS_BACK = 7;

function dbHeaders(extra = {}) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}`, ...extra };
}
async function getRows(path) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: dbHeaders() });
  if (!res.ok) throw new Error(`review requests: ${path.split('?')[0]} lookup failed (${res.status})`);
  return res.json();
}

function addDays(dateStr, days) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// How a person is recognised: "+44 7700 900001", "0044…" and "07700900001" are one phone.
const emailKey = (e) => String(e || '').trim().toLowerCase();
function phoneKey(p) {
  const digits = String(p || '').replace(/\D/g, '').replace(/^00/, '').replace(/^44(?=\d{10}$)/, '0').replace(/^440(?=\d{10}$)/, '0');
  return digits.length >= 7 ? digits : '';
}
const keysOf = (b) => [emailKey(b.customer_email), phoneKey(b.customer_phone)].filter(Boolean);

function reviewText(b) {
  const brand = brandFor(b.tenant_id);
  const first = greetingName(b.customer_name);
  return [
    `Hi ${first}, thank you for travelling with ${brand.name}.`,
    `If you have a minute, would you leave us an honest Google review?\n${brand.reviewUrl}`,
    `We only ask once. Thank you, ${brand.name}`,
  ].join('\n\n');
}

// Bookings to ask about: newest journey per person, return trips finished.
function dueForReview(bookings, today) {
  const seen = new Set();
  return bookings
    .filter((b) => b.status === 'Completed' && b.travel_date < today && brandFor(b.tenant_id).reviewUrl)
    .filter((b) => !(b.return_journey && b.return_date && b.return_date >= today))
    .sort((x, y) => String(y.travel_date).localeCompare(String(x.travel_date)))
    .filter((b) => {
      const keys = keysOf(b).map((k) => `${b.tenant_id || ''}|${k}`);
      if (!keys.length || keys.some((k) => seen.has(k))) return false;
      keys.forEach((k) => seen.add(k));
      return true;
    });
}

// People already asked, as "tenant|email or phone". Throws if it cannot tell:
// then nobody is asked today, rather than somebody twice.
async function alreadyAsked(bookings) {
  const keys = [...new Set(bookings.flatMap(keysOf))];
  if (!keys.length) return new Set();
  const list = keys.map((k) => `"${k.replace(/["\\]/g, '\\$&')}"`).join(',');
  const rows = await getRows(`notification_log?type=eq.${LOG_TYPE}&recipient=in.(${encodeURIComponent(list)})&select=recipient,tenant_id`);
  return new Set(rows.map((r) => `${r.tenant_id || ''}|${r.recipient}`));
}

// One row per way of recognising the person, so a later booking made with only
// their phone (or only their email) still counts as asked.
async function recordAsked(b, channel) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/notification_log`, {
    method: 'POST',
    headers: dbHeaders({ Prefer: 'return=minimal' }),
    body: JSON.stringify(keysOf(b).map((recipient) => ({ booking_id: b.id, tenant_id: b.tenant_id, type: LOG_TYPE, channel, recipient }))),
  });
  return res.ok;
}

async function ask(b) {
  if (emailKey(b.customer_email)) {
    // Recorded first: a crash after this means one missed request, never two.
    if (!(await recordAsked(b, 'email'))) throw new Error(`could not record the review request for booking ${b.id}`);
    const mail = E.reviewRequest(b);
    // A failed send is queued for the next run by sendOrQueue, which then throws.
    await sendOrQueue(
      () => sendEmail({ to: b.customer_email, subject: mail.subject, html: mail.html, text: mail.text, tenantId: b.tenant_id }),
      { booking_id: b.id, type: LOG_TYPE, channel: 'email', recipient: b.customer_email, subject: mail.subject, html: mail.html, body: mail.text, meta: { label: LOG_TYPE } }
    );
    return 'email';
  }
  // One text per booking and kind in the database, so this order cannot repeat it.
  if (!(await handOffSmsToOperator(b, reviewText(b), TEXT_KIND))) throw new Error(`could not queue the review text for booking ${b.id}`);
  await recordAsked(b, 'two_tap_operator_sms');
  return 'text';
}

// today = UK date, YYYY-MM-DD.
async function sendReviewRequests(today) {
  const out = { emails: 0, texts: 0, failed: 0 };
  const completed = await getRows(`bookings?status=eq.Completed&travel_date=gte.${addDays(today, -DAYS_BACK)}&travel_date=lt.${today}&select=*`);
  const due = dueForReview(completed, today);
  if (!due.length) return out;
  const asked = await alreadyAsked(due);
  for (const b of due) {
    if (keysOf(b).some((k) => asked.has(`${b.tenant_id || ''}|${k}`))) continue;
    try {
      if ((await ask(b)) === 'email') out.emails++; else out.texts++;
    } catch (err) {
      out.failed++;
      console.error('Review request:', err.message || err);
    }
  }
  return out;
}

module.exports = { sendReviewRequests, dueForReview, reviewText, phoneKey };
