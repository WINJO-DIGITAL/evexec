-- Driver marketplace: offering, accepting, taking back, privacy and alerts.
-- Rolls back; creates its own fixtures.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

-- Areas shown before accepting: town and first half of the postcode, never the street.
select is(private.job_area(a), want, 'area: ' || coalesce(a, 'null')) from (values
  ('1 Promenade, Blackpool FY1 1AA, UK', 'Blackpool (FY1)'),
  ('12 Clifton Drive, Lytham St Annes, Lancashire, FY8 1AA', 'Lytham St Annes (FY8)'),
  ('12 Clifton Drive, FY8 1AA', 'FY8'), ('12 Clifton Drive fy81aa', 'FY8'),
  ('The Grand Hotel, North Promenade, Blackpool, UK', 'Blackpool'),
  ('Manchester Airport (MAN)', 'Manchester Airport'), ('Terminal 2, Manchester Airport', 'Manchester Airport'),
  ('Manchester Airport Terminal 2', 'Manchester Airport'),
  ('5 Airport Road, Blackpool FY4 2QS', 'Blackpool (FY4)'), ('5 Secret Street', null), ('Rose Cottage', null), (null, null)) t(a, want);

create temp table biz as select id from public.provision_tenant('market-test', 'Market Test Co');
create temp table other as select id from public.provision_tenant('market-other', 'Other Co');
grant select on biz, other to public;
insert into auth.users (id, email) select ('dddddddd-0000-4000-8000-0000000000' || n)::uuid, 'm' || n || '@market.invalid' from unnest(array[40,41,42,43,44,45,46]) n;
insert into public.tenant_users (tenant_id, user_id, role) values
  ((select id from biz), 'dddddddd-0000-4000-8000-000000000040', 'dispatcher'),
  ((select id from biz), 'dddddddd-0000-4000-8000-000000000041', 'driver'), ((select id from biz), 'dddddddd-0000-4000-8000-000000000042', 'driver'),
  ((select id from biz), 'dddddddd-0000-4000-8000-000000000043', 'driver'), ((select id from other), 'dddddddd-0000-4000-8000-000000000044', 'driver'),
  ((select id from other), 'dddddddd-0000-4000-8000-000000000046', 'operator_admin');
insert into public.drivers (id, name, tenant_id, kind, vehicle_class, vehicle_seats, vehicle_bags) values
  ('dddddddd-0000-4000-8000-000000000041', 'Ann', (select id from biz), 'driver', 'executive', 4, 5),
  ('dddddddd-0000-4000-8000-000000000042', 'Bob', (select id from biz), 'driver', null, null, null),
  ('dddddddd-0000-4000-8000-000000000043', 'Standard Sid', (select id from biz), 'driver', 'standard', 4, 3),
  ('dddddddd-0000-4000-8000-000000000044', 'Other Olly', (select id from other), 'driver', null, null, null),
  ('dddddddd-0000-4000-8000-000000000045', 'Partner Pat', (select id from biz), 'partner', null, null, null);
insert into public.push_subscriptions (driver_id, endpoint, p256dh, auth_key)
  select id, 'https://push.invalid/' || name, 'k', 'a' from public.drivers where name in ('Ann', 'Bob', 'Standard Sid', 'Other Olly');
update public.push_config set webhook_secret = 'office-secret' where id = true;
insert into public.push_config (id, vapid_public, vapid_private, webhook_secret) values (true, 'p', 'v', 'office-secret') on conflict (id) do nothing;

create function pg_temp.job(p_ref text, p_time text, p_class text default 'executive', p_type text default 'To Airport', p_extra jsonb default '{}')
returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into public.bookings (ref, customer_name, customer_phone, customer_email, tenant_id, status, payment_status, payment_method, travel_date, travel_time,
    journey_type, pickup_location, airport, dropoff_address, passengers, luggage, quoted_price, vehicle_class, source, operator_response, notes, user_id)
  values (p_ref, 'Secret Customer', '07999999999', 'secret@customer.invalid', (select id from biz), 'Unassigned', 'Unpaid', p_extra->>'method', date '2030-01-01', p_time,
    p_type, '1 Secret Street, Blackpool FY1 1AA', 'Manchester Airport', 'Manchester Airport', coalesce((p_extra->>'pax')::int, 2), '2 bags', 90, p_class,
    coalesce(p_extra->>'source', 'operator'), case when p_extra->>'reply' = 'none' then null else 'accepted' end, E'Private note\nStop 1: 9 Hidden Lane',
    'dddddddd-0000-4000-8000-000000000046')
  returning id into v;
  return v;
end $$;
create temp table j as select pg_temp.job('MKT-1', '10:00') a, pg_temp.job('MKT-2', '11:00') clash, pg_temp.job('MKT-3', '12:00', 'executive', 'From Airport') back,
  pg_temp.job('MKT-4', '20:00', 'standard', 'To Airport', '{"method":"Cash"}') std, pg_temp.job('MKT-5', '20:00', 'executive', 'To Airport', '{"source":"website","reply":"none"}') unanswered,
  pg_temp.job('MKT-6', '20:00', null, 'To Airport', '{"pax":"6"}') big;
grant select on j to public;
select is((select count(*)::int from public.bookings where ref like 'MKT-%' and pickup_time is not null), 0, 'like website bookings, these have no stored pickup_time');

create function pg_temp.act(n int) returns void language sql as $$
  select set_config('request.jwt.claims', format('{"sub":"dddddddd-0000-4000-8000-0000000000%s","role":"authenticated"}', n), true) $$;
grant execute on function pg_temp.act(int) to public;
create function pg_temp.offer(p uuid) returns uuid language sql security definer as $$ select id from public.job_offers where booking_id = p order by offered_at desc, status limit 1 $$;
grant execute on function pg_temp.offer(uuid) to public;
-- How many outgoing calls mention both.
create function pg_temp.sent(p text, q text default '') returns int language sql security definer as $$
  select count(*)::int from net._sent where url || body::text like '%' || p || '%' and url || body::text like '%' || q || '%' $$;
grant execute on function pg_temp.sent(text, text) to public;

-- ── The office offers a job ──
set local role authenticated;
select pg_temp.act(41);
select throws_ok($$select public.offer_job((select a from j), 55)$$, '42501', null, 'a driver cannot offer a job');
select pg_temp.act(46);
select throws_ok($$select public.offer_job((select a from j), 55)$$, '42501', null, 'nor can another business''s office');
select pg_temp.act(40);
select throws_ok($$select public.offer_job((select a from j), 0)$$, '22023', null, 'pay is needed');
select throws_ok($$select public.offer_job((select a from j), null)$$, '22023', null, 'blank pay is refused');
select throws_ok($$select public.offer_job((select unanswered from j), 55)$$, '22023', 'Accept the booking for the customer first.', 'a website request must be accepted first');
select is(public.offer_job((select a from j), 55.5, ' Child seat ') ->> 'drivers', '2', 'offered: two drivers suit it (not the Standard car, the partner or the other business)');
select is(pg_temp.sent('/job-offer-push', 'offered'), 1, 'drivers'' phones are asked for once');
select is((select note from public.job_offers where booking_id = (select a from j)), 'Child seat', 'the note is trimmed');

-- ── What drivers see ──
select pg_temp.act(41);
select is((select count(*)::int from public.available_jobs()), 1, 'Ann sees the job');
select is((select from_area || '|' || to_area || '|' || travel_time || '|' || stops || '|' || driver_pay from public.available_jobs()),
  'Blackpool (FY1)|Manchester Airport|10:00|1|55.50', 'areas, time, stops and pay');
select is((select cash_to_collect from public.available_jobs()), null, 'the customer''s price is not shown');
select ok((select (to_jsonb(x) - 'offer_id')::text !~* 'secret|hidden|private|0799|MKT-|90' from public.available_jobs() x), 'no customer details, address, notes, reference or price');
select is((select count(*)::int from public.bookings where ref = 'MKT-1'), 0, 'the booking itself stays unreadable');
select is((select count(*)::int from public.job_offers), 0, 'open offers are not readable directly');
select throws_ok($$update public.job_offers set driver_pay = 999$$, '42501', null, 'a driver cannot change pay');
select throws_ok($$insert into public.job_offer_passes (offer_id, driver_id) values (gen_random_uuid(), auth.uid())$$, '42501', null, 'nor write to the tables');
select pg_temp.act(43); select is((select count(*)::int from public.available_jobs()), 0, 'a Standard car is not offered an EV Executive job');
select throws_ok($$select public.accept_job_offer(pg_temp.offer((select a from j)))$$, 'P0001', null, 'and cannot accept it either');
select pg_temp.act(44); select is((select count(*)::int from public.available_jobs()), 0, 'another business''s driver sees nothing');
select throws_ok($$select public.accept_job_offer(pg_temp.offer((select a from j)))$$, 'P0001', 'Sorry, this job has gone.', 'and cannot accept it');
select pg_temp.act(45); select is((select count(*)::int from public.available_jobs()), 0, 'a partner sees nothing');
select pg_temp.act(46); select throws_ok($$select public.accept_job_offer(pg_temp.offer((select a from j)))$$, '42501', null, 'someone who is not a driver cannot accept');
-- The customer can read their booking row, but never the pay.
select is((select count(*)::int from public.bookings where ref = 'MKT-1'), 1, 'the customer reads their own booking');
select is((select count(*)::int from public.job_offers), 0, 'but not what the driver is paid');

-- ── Not for me, then new terms ──
select pg_temp.act(42);
select lives_ok($$select public.pass_job_offer(pg_temp.offer((select a from j)))$$, 'Bob says not for me');
select is((select count(*)::int from public.available_jobs()), 0, 'it is hidden for Bob');
select pg_temp.act(41); select is((select count(*)::int from public.available_jobs()), 1, 'and still there for Ann');
select pg_temp.act(40); select lives_ok($$select public.offer_job((select a from j), 60)$$, 'the office raises the pay');
select is((select count(*)::int from public.job_offers where booking_id = (select a from j)), 1, 'still one offer');
select pg_temp.act(42); select is((select driver_pay from public.available_jobs()), 60::numeric, 'Bob sees it again at the new pay');

-- ── Accepting ──
select is(public.accept_job_offer(pg_temp.offer((select a from j))), (select a from j), 'Bob accepts');
select is((select status || '|' || (assigned_driver_id = auth.uid()) || '|' || (driver_id = auth.uid()) from public.bookings where ref = 'MKT-1'), 'Dispatched|true|true', 'the job is his, with full details');
select is((select driver_pay from public.job_offers), 60::numeric, 'he can see his pay');
select is(pg_temp.sent('/api/push/dispatch', 'Job taken: Bob'), 1, 'the office is told');
select ok(pg_temp.sent('Job taken: Bob', 'Secret') = 0, 'without the customer''s details');
select throws_ok($$update public.bookings set assigned_driver_id = null, driver_id = null where ref = 'MKT-1'$$, '42501', null, 'he cannot hand it back');
select throws_ok($$update public.bookings set assigned_driver_id = 'dddddddd-0000-4000-8000-000000000041', driver_id = 'dddddddd-0000-4000-8000-000000000041' where ref = 'MKT-1'$$, '42501', null, 'or pass it on');
select pg_temp.act(41);
select throws_ok($$select public.accept_job_offer(pg_temp.offer((select a from j)))$$, 'P0001', 'Sorry, this job has gone.', 'Ann is too late');

-- ── Clashes ──
select pg_temp.act(40);
select lives_ok($$select public.offer_job((select clash from j), 55), public.offer_job((select back from j), 55)$$, 'two more jobs go out');
select pg_temp.act(42);
select results_eq($$select travel_time, clash from public.available_jobs()$$, $$values ('11:00', true), ('12:00', false)$$, 'a job an hour later clashes; the run back from the airport does not');
select throws_ok($$select public.accept_job_offer(pg_temp.offer((select clash from j)))$$, 'P0001', 'You already have a job within 3 hours of this one.', 'the clash is refused');
select lives_ok($$select public.accept_job_offer(pg_temp.offer((select back from j)))$$, 'the run back is allowed');

-- ── The office always wins ──
select pg_temp.act(40);
select lives_ok($$update public.bookings set assigned_driver_id = 'dddddddd-0000-4000-8000-000000000041', driver_id = 'dddddddd-0000-4000-8000-000000000041', status = 'Dispatched' where ref = 'MKT-2'$$, 'the office assigns an open job by hand');
select is((select status from public.job_offers where booking_id = (select clash from j)), 'assigned', 'which takes it out of the marketplace');
select lives_ok($$update public.bookings set assigned_driver_id = null, driver_id = null, status = 'Unassigned' where ref = 'MKT-3'$$, 'the office takes an accepted job off Bob');
select is((select status from public.job_offers where booking_id = (select back from j)), 'moved', 'his claim ends');
select is(pg_temp.sent('/job-offer-push', 'moved'), 1, 'and his phone is told');
select pg_temp.act(42); select is((select count(*)::int from public.job_offers), 1, 'he no longer sees that pay');
select pg_temp.act(40);
select lives_ok($$select public.offer_job((select back from j), 58)$$, 'it can be offered again');
select ok(public.withdraw_job_offer((select back from j)), 'and taken back');
select ok(not public.withdraw_job_offer((select back from j)), 'taking it back twice says it was not on offer');
select throws_ok($$select public.offer_job((select a from j), 60)$$, '22023', null, 'a job with a driver cannot be offered');

-- ── Standard jobs, cash, size ──
select is(public.offer_job((select std from j), 40) ->> 'drivers', '3', 'a Standard job suits every car');
select is(public.offer_job((select big from j), 40) ->> 'drivers', '1', 'six passengers suit only the driver with no size entered');
select pg_temp.act(43);
select is((select cash_to_collect from public.available_jobs()), 90::numeric, 'a cash job says how much to collect');
select pg_temp.act(40);
select lives_ok($$update public.bookings set status = 'Cancelled' where ref = 'MKT-4'$$, 'the job is cancelled');
select is((select status from public.job_offers where booking_id = (select std from j)), 'closed', 'so it leaves the marketplace');
select pg_temp.act(41); select is((select count(*)::int from public.available_jobs()), 0, 'and nobody can see it');

-- ── Notifications and the sweep (server side) ──
reset role;
select is((select count(*)::int from jsonb_array_elements(public.job_offer_push(pg_temp.offer((select big from j)), 'offered') -> 'subscriptions')), 1, 'only suitable drivers'' phones');
select ok(public.job_offer_push(pg_temp.offer((select big from j)), 'offered')::text !~* 'secret|hidden|0799', 'the notification has no customer details');
select is(public.job_offer_push(pg_temp.offer((select a from j)), 'offered'), null, 'a job already taken notifies nobody');
insert into public.driver_unavailable_dates (driver_id, date) values ('dddddddd-0000-4000-8000-000000000042', '2030-01-01');
select is(public.job_offer_push(pg_temp.offer((select big from j)), 'offered') -> 'subscriptions', '[]'::jsonb, 'nobody is woken on a day they marked unavailable');
select throws_ok($$set local role authenticated; select public.job_offer_push(gen_random_uuid(), 'offered')$$, '42501', null, 'app users cannot read phone addresses');
reset role;

create function pg_temp.start_in(p interval) returns void language sql as $$
  update public.bookings set travel_date = (now() at time zone 'Europe/London' + p)::date, travel_time = to_char(now() at time zone 'Europe/London' + p, 'HH24:MI') where ref = 'MKT-6' $$;
select pg_temp.start_in('30 hours'); update public.job_offers set offered_at = now() - interval '1 hour' where status = 'open';
select private.sweep_job_offers(); select is(pg_temp.sent('Nobody has taken'), 0, 'no alert more than a day ahead');
select pg_temp.start_in('20 hours'); select private.sweep_job_offers(); select private.sweep_job_offers();
select is(pg_temp.sent('Nobody has taken', 'MKT-6'), 1, 'one alert inside 24 hours');
select pg_temp.start_in('3 hours'); select private.sweep_job_offers(); select private.sweep_job_offers();
select is(pg_temp.sent('Still no driver', 'MKT-6'), 1, 'one more inside 4 hours');
select pg_temp.start_in('-1 hours'); select private.sweep_job_offers();
select is((select status from public.job_offers where booking_id = (select big from j)), 'closed', 'closed once the pickup time has passed');

select ok(not has_function_privilege('anon', 'public.' || f, 'execute'), 'not signed in: no ' || f) from unnest(array[
  'offer_job(uuid,numeric,text)', 'withdraw_job_offer(uuid)', 'available_jobs()', 'accept_job_offer(uuid)', 'pass_job_offer(uuid)', 'job_offer_push(uuid,text)']) f;
select ok(not has_table_privilege('anon', 'public.job_offers', 'select'), 'nor the offers');

select * from finish();
rollback;
