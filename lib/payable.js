'use strict';

// When a booking can be paid online. One rule for the payment endpoint and My
// Account; booking.html and lib/tenantSite.js mirror it in the browser.

const { isReturnLeg } = require('./format');

const isUnpaid = (status) => status !== 'Paid' && status !== 'Invoiced';

// Confirmed = the operator accepted it (in the Operator app, which records
// operator_response, or from the email link, which also sets Dispatched), or
// the operator made it, and it hasn't been cancelled or completed.
function isConfirmed(b) {
  if (!b) return false;
  if (['Cancelled', 'Completed', 'No Show'].includes(b.status)) return false;
  if (b.operator_response === 'rejected') return false;
  // A booking the operator made in the Operator app needs no approval.
  return b.operator_response === 'accepted' || b.source === 'operator' || ['Dispatched', 'En Route', 'Arrived', 'Passenger On Board'].includes(b.status);
}

// Card or cash on the booking page. The return leg of a return booking (£0) is
// paid with its outbound booking, never on its own.
const readyForPayment = (b) => isConfirmed(b) && isUnpaid(b.payment_status) && !isReturnLeg(b);

// The office sent this customer a payment link (Operator app, "Send Payment
// Link", which sets the method to "Payment link"). That also makes a finished or
// invoiced job payable, by card only. Without a link those stay closed: an old
// job may have been paid in cash and never marked, and its page must not ask again.
function linkDue(b) {
  if (!b || String(b.payment_method || '').toLowerCase() !== 'payment link') return false;
  if (b.payment_status === 'Paid' || b.operator_response === 'rejected' || isReturnLeg(b)) return false;
  return isConfirmed(b) || b.status === 'Completed';
}

const readyForCard = (b) => readyForPayment(b) || linkDue(b);

module.exports = { isConfirmed, readyForPayment, linkDue, readyForCard };
