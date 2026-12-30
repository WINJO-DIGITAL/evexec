-- The two texts the database writes for the office to send (booking confirmed for
-- an office-made booking, booking cancelled) were one block. They now have a
-- blank line between sections, like every other customer text.
-- Text patch of the live function, so nothing else in it changes. Both texts must
-- be exactly as expected, or it stops and changes nothing. Safe to run twice.
-- The live copy had Windows line endings in the confirmation text; they are removed first.
-- Texts already waiting in Texts to Send keep their old layout.

do $patch$
declare
  v_src text := replace(pg_get_functiondef('public.enqueue_operator_customer_notifications()'::regprocedure), chr(13), '');
  v_mid text;
  v_new text;
begin
  if position('airport transfer is booked.'' || e''\n\n''' in v_src) > 0 then return; end if;

  v_mid := replace(v_src,
$a$      v_conf := v_pre || 'Hi ' || v_name || ', your airport transfer' || coalesce(' (' || v_timetxt || ')','')
                || case when new.return_journey then ' and return'
                     || coalesce(' (' || to_char(new.return_date, 'DD/MM/YYYY') || coalesce(' ' || nullif(left(btrim(new.return_time), 5), ''), '') || ')', ' journey')
                     || ' are booked. Ref ' else ' is booked. Ref ' end || new.ref || '.';$a$,
$b$      v_conf := 'Hi ' || v_name || ', your ' || v_bn || 'airport transfer is booked.' || e'\n\n'
                || case when new.return_journey then 'Outbound: ' else 'Pickup: ' end
                || coalesce(replace(v_timetxt, ' ', ' at '), 'date to be confirmed')
                || case when new.return_journey then e'\nReturn: '
                     || coalesce(to_char(new.return_date, 'DD/MM/YYYY') || coalesce(' at ' || nullif(left(btrim(new.return_time), 5), ''), ', time to be confirmed'), 'date to be confirmed')
                     else '' end
                || e'\n\nBooking reference: ' || new.ref;$b$);
  if v_mid = v_src then raise exception 'Confirmation text not found: nothing was changed.'; end if;

  v_new := replace(v_mid,
$a$v_msg := v_pre||'your booking '||new.ref||' has been cancelled. Please contact us if this is unexpected.';$a$,
$b$v_msg := v_pre||'your booking '||new.ref||' has been cancelled.'||e'\n\nPlease contact us if this is unexpected.';$b$);
  if v_new = v_mid then raise exception 'Cancellation text not found: nothing was changed.'; end if;

  execute v_new;
end $patch$;

select 'Customer texts are spaced' as result;
