-- Two vehicle categories: EV Executive (the existing electric service) and
-- Standard (a lower-priced car). Additive only: nothing existing is changed,
-- and Standard stays off until an admin enters its prices and switches it on.
--
-- bookings.vehicle_type is NOT used for this: it defaults to 'Standard' on
-- every row, so all past electric jobs already say "Standard" there.
--
--   vehicle_class null       a booking made before the choice existed (EV Executive)
--   vehicle_class executive  EV Executive
--   vehicle_class standard   Standard
alter table public.bookings add column if not exists vehicle_class text;
alter table public.quote_requests add column if not exists vehicle_class text;

-- What a driver's own car is, as the office records it. Used only to point out
-- a mismatch when a job is assigned. It is not a licence or insurance check.
alter table public.drivers add column if not exists vehicle_class text;
alter table public.drivers add column if not exists vehicle_seats integer;
alter table public.drivers add column if not exists vehicle_bags integer;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'bookings_vehicle_class_check') then
    alter table public.bookings add constraint bookings_vehicle_class_check
      check (vehicle_class in ('executive', 'standard'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'quote_requests_vehicle_class_check') then
    alter table public.quote_requests add constraint quote_requests_vehicle_class_check
      check (vehicle_class in ('executive', 'standard'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'drivers_vehicle_class_check') then
    alter table public.drivers add constraint drivers_vehicle_class_check
      check (vehicle_class in ('executive', 'standard'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'drivers_vehicle_capacity_check') then
    alter table public.drivers add constraint drivers_vehicle_capacity_check
      check (vehicle_seats between 1 and 16 and vehicle_bags between 0 and 30);
  end if;
end $$;

-- Standard's prices, kept apart from tenants.pricing (EV Executive) because
-- update_tenant_pricing() rebuilds that value from the fields it knows: an
-- office device still running the old app would otherwise wipe them.
--   { "enabled": true,
--     "car":   { "passengers": 4, "bags": 3 },
--     "large": { "passengers": 8, "bags": 8 },          -- optional: MPV or larger
--     "airports": [ { "name": "Manchester Airport", "one_way": 1, "return_fare": 1,
--                     "large_one_way": 1, "large_return_fare": 1 } ] }
-- A missing price means Standard is not offered for that journey.
alter table public.tenants add column if not exists standard_pricing jsonb;

create or replace function public.update_tenant_standard_pricing(
  p_tenant_id uuid,
  p_pricing jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_airports jsonb := '[]'::jsonb;
  v_result jsonb;
  v_item jsonb;
  v_row jsonb;
  v_size jsonb;
  v_key text;
  v_name text;
  v_names text[] := '{}';
  v_amount numeric;
  v_pax integer;
  v_bags integer;
  v_car_pax integer;
  v_priced boolean := false;
  v_enabled boolean;
begin
  if not exists (
    select 1 from public.tenant_users tu
    where tu.user_id = auth.uid()
      and (tu.role = 'super_admin'
           or (tu.tenant_id = p_tenant_id and tu.role = 'operator_admin'))
  ) then
    raise exception 'Only an operator admin can change prices' using errcode = '42501';
  end if;

  if p_pricing is null or jsonb_typeof(p_pricing) <> 'object'
     or jsonb_typeof(p_pricing->'airports') is distinct from 'array'
     or jsonb_typeof(p_pricing->'enabled') is distinct from 'boolean' then
    raise exception 'Standard prices must say whether they are on and list the destinations' using errcode = '22023';
  end if;
  if jsonb_array_length(p_pricing->'airports') > 30 then
    raise exception 'At most 30 destinations' using errcode = '22023';
  end if;
  v_enabled := (p_pricing->>'enabled')::boolean;
  v_result := jsonb_build_object('enabled', v_enabled);

  foreach v_key in array array['car', 'large'] loop
    v_size := p_pricing->v_key;
    continue when v_size is null or jsonb_typeof(v_size) = 'null';
    if jsonb_typeof(v_size) <> 'object'
       or jsonb_typeof(v_size->'passengers') is distinct from 'number'
       or jsonb_typeof(v_size->'bags') is distinct from 'number' then
      raise exception 'Vehicle sizes need passengers and suitcases as numbers' using errcode = '22023';
    end if;
    v_pax := (v_size->>'passengers')::numeric::integer;
    v_bags := (v_size->>'bags')::numeric::integer;
    if v_pax < 1 or v_pax > 16 or v_bags < 0 or v_bags > 30 then
      raise exception 'Passengers must be 1 to 16 and suitcases 0 to 30' using errcode = '22023';
    end if;
    if v_key = 'car' then v_car_pax := v_pax;
    elsif v_car_pax is not null and v_pax <= v_car_pax then
      raise exception 'The larger vehicle must seat more than the standard car' using errcode = '22023';
    end if;
    v_result := v_result || jsonb_build_object(v_key, jsonb_build_object('passengers', v_pax, 'bags', v_bags));
  end loop;

  for v_item in select * from jsonb_array_elements(p_pricing->'airports') loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'Each destination must be an object' using errcode = '22023';
    end if;
    v_name := nullif(btrim(coalesce(v_item->>'name', '')), '');
    if v_name is null or length(v_name) > 80 then
      raise exception 'Each destination needs a name (max 80 characters)' using errcode = '22023';
    end if;
    if lower(v_name) = any (v_names) then
      raise exception '"%" is listed twice', v_name using errcode = '22023';
    end if;
    v_names := v_names || lower(v_name);
    v_row := jsonb_build_object('name', v_name);

    foreach v_key in array array['one_way', 'return_fare', 'large_one_way', 'large_return_fare'] loop
      continue when v_item->v_key is null or jsonb_typeof(v_item->v_key) = 'null';
      if jsonb_typeof(v_item->v_key) <> 'number' then
        raise exception 'Prices for % must be numbers', v_name using errcode = '22023';
      end if;
      v_amount := round((v_item->>v_key)::numeric, 2);
      if v_amount <= 0 or v_amount > (case when v_key like '%return%' then 20000 else 10000 end) then
        raise exception 'Prices for % must be between £0.01 and £10,000 one way (£20,000 return)', v_name using errcode = '22023';
      end if;
      if v_key like 'large%' and not (v_result ? 'large') then
        raise exception 'Add the larger vehicle''s size before its prices' using errcode = '22023';
      end if;
      if v_key not like 'large%' then v_priced := true; end if;
      v_row := v_row || jsonb_build_object(v_key, v_amount);
    end loop;
    v_airports := v_airports || jsonb_build_array(v_row);
  end loop;
  v_result := v_result || jsonb_build_object('airports', v_airports);

  if v_enabled and not (v_result ? 'car' and v_priced) then
    raise exception 'Enter the car size and at least one price before switching Standard on' using errcode = '22023';
  end if;

  update public.tenants t
     set standard_pricing = v_result, updated_at = now()
   where t.id = p_tenant_id;
  if not found then
    raise exception 'Unknown tenant' using errcode = 'P0002';
  end if;
  return v_result;
end;
$$;

revoke all on function public.update_tenant_standard_pricing(uuid, jsonb) from public, anon;
grant execute on function public.update_tenant_standard_pricing(uuid, jsonb) to authenticated;
