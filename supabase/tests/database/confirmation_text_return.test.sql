-- The confirmation text for an office-made booking names the return journey.
-- Rolls back; creates its own fixtures.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

insert into public.bookings (tenant_id, ref, customer_name, customer_phone, customer_email, travel_date, travel_time, status, payment_status, source, return_journey, return_date, return_time, notes)
select '00000000-0000-0000-0000-000000000001', ref, 'Jo Customer', '07000000001', email, date '2030-01-14', '06:05', 'Unassigned', 'Unpaid', 'operator', ret, rd, rt, notes
from (values
  ('EVX-RT1', null, false, null::date, null, null),
  ('EVX-RT2', null, true, date '2030-01-28', '23:30', null),
  ('EVX-RT3', null, true, date '2030-01-28', null, null),
  ('EVX-RT4', null, true, null, null, null),
  ('EVX-RT5', 'jo@return.invalid', true, date '2030-01-28', '23:30', null),
  ('EVX-RT6', null, false, null, null, 'Return leg created automatically from return booking. Outbound ref: EVX-RT2')) v(ref, email, ret, rd, rt, notes);

create function pg_temp.txt(p_ref text) returns text language sql as $$
  select t.message from public.operator_sms_tasks t join public.bookings b on b.id = t.booking_id where b.ref = p_ref and t.kind = 'confirmation' $$;

select is(pg_temp.txt('EVX-RT1'), 'EV Exec: Hi Jo Customer, your airport transfer (14/01/2030 06:05) is booked. Ref EVX-RT1.', 'one way: exactly as before');
select is(pg_temp.txt('EVX-RT2'), 'EV Exec: Hi Jo Customer, your airport transfer (14/01/2030 06:05) and return (28/01/2030 23:30) are booked. Ref EVX-RT2.', 'a return names both journeys');
select is(pg_temp.txt('EVX-RT3'), 'EV Exec: Hi Jo Customer, your airport transfer (14/01/2030 06:05) and return (28/01/2030) are booked. Ref EVX-RT3.', 'no return time yet');
select is(pg_temp.txt('EVX-RT4'), 'EV Exec: Hi Jo Customer, your airport transfer (14/01/2030 06:05) and return journey are booked. Ref EVX-RT4.', 'no return date yet');
select ok((select body like '%and return (28/01/2030 23:30) are booked.%' from public.notification_queue q join public.bookings b on b.id = q.booking_id where b.ref = 'EVX-RT5' and q.type = 'received'), 'the email body says the same');
select is(pg_temp.txt('EVX-RT6'), null, 'the return leg still gets no text of its own');

select * from finish();
rollback;
