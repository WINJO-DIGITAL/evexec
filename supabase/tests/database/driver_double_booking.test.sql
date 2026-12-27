-- One driver, two jobs too close together: refused however the bookings were made.
-- Rolls back; creates its own fixtures.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

insert into public.drivers (id, tenant_id, name, full_name, email, phone, kind) values
  ('dddddddd-0000-4000-8000-000000000051', '00000000-0000-0000-0000-000000000001', 'Dee', 'Dee Driver', 'dee@dbl.invalid', '07000000051', 'driver'),
  ('dddddddd-0000-4000-8000-000000000052', '00000000-0000-0000-0000-000000000001', 'Eve', 'Eve Driver', 'eve@dbl.invalid', '07000000052', 'driver'),
  ('dddddddd-0000-4000-8000-000000000053', '00000000-0000-0000-0000-000000000001', 'Firm', 'Partner Firm', 'firm@dbl.invalid', '07000000053', 'partner');

-- As the website saves them: a UK date and time, and no pickup_time.
create function pg_temp.job(p_ref text, p_time text, p_type text default 'To Airport', p_date date default '2030-01-14') returns void language sql as $$
  insert into public.bookings (tenant_id, ref, customer_name, customer_phone, travel_date, travel_time, journey_type, status, payment_status, source, operator_response)
  values ('00000000-0000-0000-0000-000000000001', p_ref, 'Jo Customer', '07000000001', p_date, p_time, p_type, 'Unassigned', 'Unpaid', 'website', 'accepted') $$;
-- As the Operator app assigns a driver.
create function pg_temp.assign(p_ref text, p_n int) returns void language sql as $$
  update public.bookings set driver_id = ('dddddddd-0000-4000-8000-0000000000' || p_n)::uuid,
    assigned_driver_id = ('dddddddd-0000-4000-8000-0000000000' || p_n)::uuid, status = 'Dispatched' where ref = p_ref $$;

select pg_temp.job('DBL-1', '10:00'), pg_temp.job('DBL-2', '12:59'), pg_temp.job('DBL-3', '13:01'), pg_temp.job('DBL-4', '12:00', 'From Airport'),
  pg_temp.job('DBL-5', '10:00', 'From Airport'), pg_temp.job('DBL-6', '23:30', 'Point to Point', '2030-02-01'), pg_temp.job('DBL-7', '00:30', 'Point to Point', '2030-02-02'),
  pg_temp.job('DBL-8', 'TBC'), pg_temp.job('DBL-9', '11:00');
select is((select count(*)::int from public.bookings where ref like 'DBL-%' and pickup_time is null), 9, 'website bookings hold no pickup_time');

select lives_ok($$select pg_temp.assign('DBL-1', 51)$$, 'the first job is assigned');
select throws_ok($$select pg_temp.assign('DBL-2', 51)$$, 'P0001',
  'Dee Driver already has job DBL-1 at 10:00 on 14/01/2030, within 3 hours of this one. Choose another driver, or change that job first.', 'a second website job within 3 hours is refused, naming the first');
select is((select assigned_driver_id from public.bookings where ref = 'DBL-2'), null, 'and stays without a driver');
select lives_ok($$select pg_temp.assign('DBL-2', 52)$$, 'another driver can take it');
select throws_ok($$update public.bookings set assigned_driver_id = 'dddddddd-0000-4000-8000-000000000051' where ref = 'DBL-9'$$, 'P0001', null, 'setting only one of the two driver columns is checked too');
select lives_ok($$select pg_temp.assign('DBL-3', 51)$$, 'more than 3 hours apart is fine');
select lives_ok($$select pg_temp.assign('DBL-8', 51)$$, 'a job with no time yet cannot be checked');

-- To the airport and back.
select throws_ok($$select pg_temp.assign('DBL-5', 51)$$, 'P0001', null, 'the same minute is always a clash');
select lives_ok($$select pg_temp.assign('DBL-4', 51)$$, 'out to the airport then back from it is allowed, as before');

-- Midnight.
select lives_ok($$select pg_temp.assign('DBL-6', 51)$$, 'a late job');
select throws_ok($$select pg_temp.assign('DBL-7', 51)$$, 'P0001', null, 'clashes with one just after midnight');

-- An office booking (stored pickup_time) against a website one.
insert into public.bookings (tenant_id, ref, customer_name, customer_phone, travel_date, travel_time, pickup_time, journey_type, status, payment_status, source)
values ('00000000-0000-0000-0000-000000000001', 'DBL-10', 'Jo Customer', '07000000001', '2030-01-14', '09:00', '2030-01-14 09:00+00', 'To Airport', 'Unassigned', 'Unpaid', 'operator');
select throws_ok($$select pg_temp.assign('DBL-10', 51)$$, 'P0001', null, 'an office job clashes with a website job');
select throws_ok($$insert into public.bookings (tenant_id, ref, customer_name, customer_phone, travel_date, travel_time, journey_type, status, payment_status, source, driver_id)
  values ('00000000-0000-0000-0000-000000000001', 'DBL-11', 'Jo', '07000000001', '2030-01-14', '10:30', 'To Airport', 'Dispatched', 'Unpaid', 'operator', 'dddddddd-0000-4000-8000-000000000051')$$, 'P0001', null, 'so does a new booking made with the driver on it');

-- Moving a job into a clash.
select throws_ok($$update public.bookings set travel_time = '10:15' where ref = 'DBL-3'$$, 'P0001', null, 'changing the time into a clash is refused');
select lives_ok($$update public.bookings set travel_time = '14:30' where ref = 'DBL-3'$$, 'changing it safely is fine');

-- Finished jobs do not count; reopening one is checked.
select lives_ok($$update public.bookings set status = 'Cancelled' where ref = 'DBL-1'$$, 'the first job is cancelled');
select lives_ok($$select pg_temp.assign('DBL-9', 51)$$, 'its time is free again');
select throws_ok($$update public.bookings set status = 'Dispatched' where ref = 'DBL-1'$$, 'P0001', null, 'it cannot be brought back on top of the new one');

-- A partner is another firm with its own drivers.
select pg_temp.job('DBL-12', '15:00', 'To Airport', '2030-03-01'), pg_temp.job('DBL-13', '15:00', 'To Airport', '2030-03-01');
select lives_ok($$select pg_temp.assign('DBL-12', 53), pg_temp.assign('DBL-13', 53)$$, 'a partner can be given two jobs at once');

-- A clash that is already there never blocks anything else.
select pg_temp.job('DBL-14', '15:00', 'To Airport', '2030-04-01'), pg_temp.job('DBL-15', '15:30', 'To Airport', '2030-04-01');
select pg_temp.assign('DBL-14', 52);
alter table public.bookings disable trigger driver_double_booking;
select pg_temp.assign('DBL-15', 52);
alter table public.bookings enable trigger driver_double_booking;
select lives_ok($$update public.bookings set payment_status = 'Paid', payment_method = 'Card' where ref = 'DBL-15'$$, 'the customer can still pay');
select lives_ok($$update public.bookings set status = 'En Route' where ref = 'DBL-15'$$, 'the driver can still set off');
select lives_ok($$update public.bookings set notes = 'x', travel_time = travel_time where ref = 'DBL-14'$$, 'the office can still save a note');
select lives_ok($$update public.bookings set driver_id = null, assigned_driver_id = null, status = 'Unassigned' where ref = 'DBL-14'$$, 'and can take the driver off to fix it');

-- As office staff, not as the database owner.
insert into auth.users (id, email) values ('dddddddd-0000-4000-8000-000000000050', 'office@dbl.invalid');
insert into public.tenant_users (tenant_id, user_id, role) values ('00000000-0000-0000-0000-000000000001', 'dddddddd-0000-4000-8000-000000000050', 'operator_admin');
select set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000050","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$select pg_temp.assign('DBL-2', 51)$$, 'P0001', null, 'signed-in staff get the same answer');
select lives_ok($$select pg_temp.assign('DBL-14', 51)$$, 'and can assign a free driver');

reset role;
select * from finish();
rollback;
