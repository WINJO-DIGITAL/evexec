-- The confirmation text (and email body) the database writes for a booking the
-- office makes said only the outbound date. It now names the return too.
-- Text patch of one line of the live function, so nothing else in it changes.
-- Fails loudly if that line is not as expected. Safe to run twice.
-- One-way bookings read exactly as before.

do $patch$
declare
  v_src text := pg_get_functiondef('public.enqueue_operator_customer_notifications()'::regprocedure);
  v_new text;
begin
  if position('new.return_journey' in v_src) > 0 then return; end if;
  v_new := replace(v_src,
$a$ || coalesce(' (' || v_timetxt || ')','') || ' is booked. Ref ' || new.ref || '.';$a$,
$b$ || coalesce(' (' || v_timetxt || ')','')
                || case when new.return_journey then ' and return'
                     || coalesce(' (' || to_char(new.return_date, 'DD/MM/YYYY') || coalesce(' ' || nullif(left(btrim(new.return_time), 5), ''), '') || ')', ' journey')
                     || ' are booked. Ref ' else ' is booked. Ref ' end || new.ref || '.';$b$);
  if v_new = v_src then raise exception 'Confirmation text not found: nothing was changed.'; end if;
  execute v_new;
end $patch$;

select 'Return journey texts are ready' as result;
