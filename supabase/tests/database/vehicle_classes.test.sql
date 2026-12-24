-- EV Executive and Standard: the booking field and Standard's prices.
-- Rolls back; creates its own fixtures.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

create temp table biz as select id from public.provision_tenant('class-test', 'Class Test Co');
grant select on biz to public;
create temp table other as select id from public.provision_tenant('class-other', 'Other Co');
grant select on other to public;
insert into auth.users (id, email) values
  ('dddddddd-0000-4000-8000-000000000031', 'admin@class.invalid'),
  ('dddddddd-0000-4000-8000-000000000032', 'driver@class.invalid'),
  ('dddddddd-0000-4000-8000-000000000033', 'desk@class.invalid');
insert into public.tenant_users (tenant_id, user_id, role) values
  ((select id from biz), 'dddddddd-0000-4000-8000-000000000031', 'operator_admin'),
  ((select id from biz), 'dddddddd-0000-4000-8000-000000000032', 'driver'),
  ((select id from biz), 'dddddddd-0000-4000-8000-000000000033', 'dispatcher');
insert into public.drivers (id, name, tenant_id) values
  ('dddddddd-0000-4000-8000-000000000032', 'Class Driver', (select id from biz));

-- Bookings made before the choice existed stay unlabelled, whatever vehicle_type says.
insert into public.bookings (ref, customer_name, customer_phone, tenant_id, status, payment_status, travel_date, travel_time, driver_id, assigned_driver_id)
values ('CLS-OLD1', 'Old', '07000000000', (select id from biz), 'Dispatched', 'Unpaid', '2030-01-01', '10:00',
        'dddddddd-0000-4000-8000-000000000032', 'dddddddd-0000-4000-8000-000000000032');
select is((select vehicle_type from public.bookings where ref = 'CLS-OLD1'), 'Standard', 'the old vehicle_type default is still there');
select is((select vehicle_class from public.bookings where ref = 'CLS-OLD1'), null, 'an old-style booking has no class');
select throws_ok($$update public.bookings set vehicle_class = 'luxury' where ref = 'CLS-OLD1'$$, '23514', null, 'only the two classes are allowed');
select throws_ok($$update public.drivers set vehicle_seats = 0 where name = 'Class Driver'$$, '23514', null, 'a vehicle needs a seat');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000031","role":"authenticated"}', true);

create temp table good as select '{"enabled":true,"car":{"passengers":4,"bags":3},"large":{"passengers":8,"bags":8},
  "airports":[{"name":" Test Airport ","one_way":11.555,"return_fare":20,"large_one_way":30,"junk":1},{"name":"Unpriced Airport"}]}'::jsonb as p;
grant select on good to public;

select lives_ok($$select public.update_tenant_standard_pricing((select id from biz), (select p from good))$$, 'an admin can save Standard prices');
select is((select standard_pricing from public.tenants where id = (select id from biz)),
  '{"enabled":true,"car":{"passengers":4,"bags":3},"large":{"passengers":8,"bags":8},"airports":[{"name":"Test Airport","one_way":11.56,"return_fare":20.00,"large_one_way":30.00},{"name":"Unpriced Airport"}]}'::jsonb,
  'stored trimmed, rounded and without unknown fields');
select lives_ok($$select public.update_tenant_pricing((select id from biz), '{"airports":[{"name":"Test Airport","one_way":50,"return_fare":90}],"extra_stop":5}'::jsonb)$$, 'EV Executive prices save as before');
select is((select standard_pricing ->> 'enabled' from public.tenants where id = (select id from biz)), 'true', 'saving EV Executive prices leaves Standard alone');
select is((select pricing #>> '{airports,0,one_way}' from public.tenants where id = (select id from biz))::numeric, 50::numeric, 'and Standard never touches EV Executive prices');

select throws_ok($$select public.update_tenant_standard_pricing((select id from biz), '{"enabled":true,"airports":[]}'::jsonb)$$, '22023', null, 'cannot be switched on with no prices');
select throws_ok($$select public.update_tenant_standard_pricing((select id from biz), '{"enabled":true,"car":{"passengers":4,"bags":3},"airports":[{"name":"X"}]}'::jsonb)$$, '22023', null, 'nor with only blank prices');
select throws_ok($$select public.update_tenant_standard_pricing((select id from biz), '{"enabled":true,"airports":[{"name":"X","one_way":10}]}'::jsonb)$$, '22023', null, 'nor without the car size');
select throws_ok($$select public.update_tenant_standard_pricing((select id from biz), (select p || '{"airports":[{"name":"X","one_way":0}]}' from good))$$, '22023', null, 'a zero price is refused');
select throws_ok($$select public.update_tenant_standard_pricing((select id from biz), (select p || '{"airports":[{"name":"X","one_way":"10"}]}' from good))$$, '22023', null, 'text prices are refused');
select throws_ok($$select public.update_tenant_standard_pricing((select id from biz), (select p || '{"airports":[{"name":"X","one_way":10},{"name":"x"}]}' from good))$$, '22023', null, 'duplicates are refused');
select throws_ok($$select public.update_tenant_standard_pricing((select id from biz), (select p || '{"large":{"passengers":4,"bags":8}}' from good))$$, '22023', null, 'the larger vehicle must be larger');
select throws_ok($$select public.update_tenant_standard_pricing((select id from biz), (select (p - 'large') from good))$$, '22023', null, 'larger prices need the larger size');
select throws_ok($$select public.update_tenant_standard_pricing((select id from biz), null)$$, '22023', null, 'null is refused');
select lives_ok($$select public.update_tenant_standard_pricing((select id from biz), '{"enabled":false,"airports":[]}'::jsonb)$$, 'it can be off with nothing entered');
select throws_ok($$select public.update_tenant_standard_pricing((select id from other), (select p from good))$$, '42501', null, 'not another business''s');

select set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000033","role":"authenticated"}', true);
select throws_ok($$select public.update_tenant_standard_pricing((select id from biz), (select p from good))$$, '42501', null, 'a dispatcher cannot change prices');

select set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000032","role":"authenticated"}', true);
select throws_ok($$select public.update_tenant_standard_pricing((select id from biz), (select p from good))$$, '42501', null, 'a driver cannot change prices');
select throws_ok($$update public.bookings set vehicle_class = 'standard' where ref = 'CLS-OLD1'$$, '42501', null, 'a driver cannot change a job''s class');
select throws_ok($$update public.drivers set vehicle_class = 'executive' where id = 'dddddddd-0000-4000-8000-000000000032'$$, '42501', null, 'a driver cannot relabel their own car');

reset role;
set local role anon;
select throws_ok($$select public.update_tenant_standard_pricing('00000000-0000-0000-0000-000000000001', '{}'::jsonb)$$, '42501', null, 'visitors cannot call it');

select * from finish();
rollback;
