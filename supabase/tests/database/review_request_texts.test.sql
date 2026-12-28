-- A review text can be handed to the office once per booking. Rolls back.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

insert into public.bookings (id, tenant_id, ref, customer_name, customer_phone, travel_date, travel_time, status, payment_status, source)
values ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'EVX-RV1', 'Jo Customer', '07000000001', date '2030-01-14', '06:05', 'Unassigned', 'Unpaid', 'website');

select lives_ok($$ insert into public.operator_sms_tasks (booking_id, kind, customer_phone, message) values ('00000000-0000-4000-8000-0000000000a1', 'review', '07000000001', 'hello') $$, 'a review text is accepted');
select throws_ok($$ insert into public.operator_sms_tasks (booking_id, kind, customer_phone, message) values ('00000000-0000-4000-8000-0000000000a1', 'review', '07000000001', 'again') $$, '23505', null, 'but only one per booking');
select throws_ok($$ insert into public.operator_sms_tasks (booking_id, kind, customer_phone, message) values ('00000000-0000-4000-8000-0000000000a1', 'other', '07000000001', 'x') $$, '23514', null, 'unknown kinds are still refused');

select * from finish();
rollback;
