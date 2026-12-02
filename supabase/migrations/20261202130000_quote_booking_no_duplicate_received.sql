-- Bookings created from an accepted quote get their confirmation from the website
-- (sendBookingConfirmed: email with the payment link, or the two-tap text). This stops
-- enqueue_operator_customer_notifications() sending its own 'received' message for them.
-- Patches the live function body in place (one condition). Idempotent; fails loudly if
-- the expected text is not found exactly once.
do $$
declare
  d   text := pg_get_functiondef('public.enqueue_operator_customer_notifications'::regproc);
  v_old text := 'if v_is_operator and v_ch is not null';
  v_new text := 'if v_is_operator and v_ch is not null and new.quote_request_id is null';
begin
  if position('new.quote_request_id is null' in d) > 0 then
    return; -- already applied
  end if;
  if (length(d) - length(replace(d, v_old, ''))) / length(v_old) <> 1 then
    raise exception 'enqueue_operator_customer_notifications: expected condition not found exactly once';
  end if;
  execute replace(d, v_old, v_new);
end $$;
