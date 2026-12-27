-- Driver marketplace: the office offers a job, the first driver to accept gets it.
-- Design: docs/superpowers/specs/2026-12-27-driver-marketplace-design.md
--
-- Adds two tables, functions and triggers. Changes no existing table, row or
-- function. Safe to run twice.
--
-- Rollback:
--   select cron.unschedule('job-offer-sweep');
--   alter table public.bookings disable trigger trg_close_job_offer;
--   (the tables can stay; nothing else reads them)

create table if not exists public.job_offers (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id),
  booking_id  uuid not null references public.bookings (id) on delete cascade,
  driver_pay  numeric(8,2) not null check (driver_pay > 0 and driver_pay <= 10000),
  note        text check (length(note) <= 300),
  -- open: drivers can take it. taken: claimed_by has the job.
  -- withdrawn: the office took it back. assigned: the office gave it to someone while open.
  -- moved: was taken, then the office took the job off that driver.
  -- closed: cancelled, finished, or the pickup time passed.
  status      text not null default 'open' check (status in ('open', 'taken', 'withdrawn', 'assigned', 'moved', 'closed')),
  offered_at  timestamptz not null default now(),
  offered_by  uuid,
  claimed_by  uuid references public.drivers (id) on delete set null,
  claimed_at  timestamptz,
  closed_at   timestamptz,
  notified    integer,                       -- phones reached; null until the push has run
  alerts_sent integer not null default 0     -- unclaimed alerts to the office: 1 = 24 h, 2 = 4 h
);
-- At most one live offer per job.
create unique index if not exists job_offers_one_live on public.job_offers (booking_id) where status in ('open', 'taken');
create index if not exists job_offers_open on public.job_offers (tenant_id) where status = 'open';
create index if not exists job_offers_claimed on public.job_offers (claimed_by) where status = 'taken';

create table if not exists public.job_offer_passes (
  offer_id   uuid not null references public.job_offers (id) on delete cascade,
  driver_id  uuid not null references public.drivers (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (offer_id, driver_id)
);

alter table public.job_offers enable row level security;
alter table public.job_offer_passes enable row level security;
revoke all on public.job_offers, public.job_offer_passes from public, anon, authenticated;
grant select on public.job_offers to authenticated;
grant all on public.job_offers, public.job_offer_passes to service_role;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'job_offers' and policyname = 'job_offers_staff_select') then
    create policy job_offers_staff_select on public.job_offers for select to authenticated
      using (private.staff_for_tenant(tenant_id));
  end if;
  -- A driver reads only the offers they hold (their pay). Open jobs come from
  -- available_jobs(), which leaves out the customer's details.
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'job_offers' and policyname = 'job_offers_driver_select') then
    create policy job_offers_driver_select on public.job_offers for select to authenticated
      using (claimed_by = (select auth.uid()) and status = 'taken');
  end if;
end $$;

-- ── Helpers ──────────────────────────────────────────────────────────────────

/* When a job starts: the stored time, or the UK date and time typed on it. */
create or replace function private.job_start(b public.bookings)
returns timestamptz language sql stable set search_path to '' as $$
  select coalesce(b.pickup_time,
    case when b.travel_date is not null and b.travel_time ~ '^([01]?[0-9]|2[0-3]):[0-5][0-9]'
         then (b.travel_date::text || ' ' || substring(b.travel_time from '^[0-9]{1,2}:[0-9]{2}'))::timestamp at time zone 'Europe/London' end)
$$;

/* 'to' the airport, 'from' it, or null: same rules as prevent_driver_double_booking. */
create or replace function private.job_direction(b public.bookings)
returns text language sql immutable set search_path to '' as $$
  select case
    when lower(coalesce(b.journey_type, '')) like '%to airport%'   then 'to'
    when lower(coalesce(b.journey_type, '')) like '%from airport%' then 'from'
    when lower(coalesce(b.direction, ''))    like 'destination%'   then 'to'
    when lower(coalesce(b.direction, ''))    like 'airport%'       then 'from'
    when lower(coalesce(b.direction, ''))    like 'from airport%'  then 'from' end
$$;

/* An address cut down to what a driver may see before accepting: the airport's
   name, or the town and first half of the postcode. Null when neither is clear:
   better no area than somebody's street. */
create or replace function private.job_area(p_address text)
returns text language plpgsql immutable set search_path to '' as $$
declare
  c_postcode constant text := '\m([A-Z]{1,2}[0-9][A-Z0-9]?)(\s*[0-9][A-Z]{2})?\s*$';
  parts text[] := regexp_split_to_array(btrim(coalesce(p_address, '')), '\s*,\s*');
  part text; town text; code text; n integer := coalesce(array_length(parts, 1), 0);
begin
  for i in reverse n..1 loop
    if parts[i] ~* '^[^0-9]*\mairport(\s*\([A-Z]{3}\))?(\s+(terminal|t)\s*[0-9])?$' then
      return btrim(regexp_replace(parts[i], '\s*\([A-Z]{3}\)|\s+(terminal|t)\s*[0-9]$', '', 'gi'));
    end if;
  end loop;
  for i in reverse n..1 loop
    part := parts[i];
    if code is null then
      code := upper((regexp_match(part, c_postcode, 'i'))[1]);
      if code is not null then part := btrim(regexp_replace(part, c_postcode, '', 'i')); end if;
    end if;
    -- Never the first part (the house or street), never anything with a number in it.
    if town is null and i > 1 and part <> '' and part !~ '[0-9]'
       and part !~* '^(uk|united kingdom|gb|great britain|england|scotland|wales|lancashire|lancs)$' then
      town := part;
    end if;
  end loop;
  return case when town is not null and code is not null then town || ' (' || code || ')' else coalesce(town, code) end;
end $$;

/* Whether a driver may be offered a job: same business, uses the app, and the
   vehicle details the office entered (if any) suit it. An unlabelled booking is
   an EV Executive one. Nothing about licences or insurance is checked. */
create or replace function private.driver_suits_job(d public.drivers, b public.bookings)
returns boolean language sql immutable set search_path to '' as $$
  select d.tenant_id = b.tenant_id and d.kind = 'driver'
     and not (coalesce(d.vehicle_class, 'executive') = 'standard' and coalesce(b.vehicle_class, 'executive') = 'executive')
     and coalesce(d.vehicle_seats, 99) >= coalesce(b.passengers, 1)
     and coalesce(d.vehicle_bags, 99) >= coalesce(substring(b.luggage from '[0-9]{1,2}')::integer, 0)
$$;

/* Whether the driver already has a job too close to this one. */
create or replace function private.driver_has_clash(p_driver uuid, b public.bookings)
returns boolean language sql stable security definer set search_path to 'public', 'pg_temp' as $$
  select exists (
    select 1 from public.bookings o
     where o.assigned_driver_id = p_driver and o.id <> b.id
       and lower(o.status) not in ('completed', 'cancelled', 'no show', 'rejected')
       and private.job_start(o) between private.job_start(b) - interval '3 hours' and private.job_start(b) + interval '3 hours'
       -- To the airport, then back from it, is one round trip.
       and not (coalesce(private.job_direction(o) <> private.job_direction(b), false)
                and private.job_start(o) <> private.job_start(b)))
$$;

/* One line about a job for notifications. No customer details. */
create or replace function private.job_line(b public.bookings)
returns text language sql stable set search_path to '' as $$
  select concat_ws(' · ',
    nullif(concat_ws(' ', left(b.travel_time, 5), to_char(b.travel_date, 'DD/MM/YYYY')), ''),
    nullif(concat_ws(' → ', private.job_area(coalesce(nullif(b.pickup_location, ''), b.airport)),
                            private.job_area(coalesce(nullif(b.dropoff_address, ''), nullif(b.destination, ''), b.airport))), ''))
$$;

revoke all on function private.job_start(public.bookings), private.job_direction(public.bookings), private.job_area(text),
  private.driver_suits_job(public.drivers, public.bookings), private.driver_has_clash(uuid, public.bookings),
  private.job_line(public.bookings) from public, anon, authenticated;

-- ── Notifications ────────────────────────────────────────────────────────────

/* A notice to every office device of the business. Never stops the caller. */
create or replace function private.push_office(p_tenant uuid, p_title text, p_body text, p_ref text, p_tag text)
returns void language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare v_secret text;
begin
  select webhook_secret into v_secret from public.push_config where id = true;
  if v_secret is null then return; end if;
  perform net.http_post(
    url := 'https://evexecoperator.vercel.app/api/push/dispatch',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', v_secret),
    body := jsonb_build_object('tenant_id', p_tenant, 'notification', jsonb_build_object(
      'title', p_title, 'body', p_body, 'url', '/operator/bookings?q=' || p_ref, 'tag', p_tag)));
exception when others then null;
end $$;

/* Asks the job-offer-push function to notify drivers. Never stops the caller. */
create or replace function private.push_drivers(p_offer uuid, p_event text)
returns void language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
begin
  perform net.http_post(
    url := 'https://yoltkmhtxwluqxxpewbl.supabase.co/functions/v1/job-offer-push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret',
      (select s.decrypted_secret from vault.decrypted_secrets s where s.name = 'driver_alert_webhook_secret' limit 1)),
    body := jsonb_build_object('offer_id', p_offer, 'event', p_event));
exception when others then null;
end $$;

/* What to send and to which phones. Read by the job-offer-push function only. */
create or replace function public.job_offer_push(p_offer_id uuid, p_event text)
returns jsonb language plpgsql stable security definer set search_path to 'public', 'pg_temp' as $$
declare o public.job_offers; b public.bookings; v_drivers uuid[]; v_pay text;
begin
  select * into o from public.job_offers where id = p_offer_id;
  if not found then return null; end if;
  select * into b from public.bookings where id = o.booking_id;
  if p_event = 'offered' and o.status = 'open' then
    select array_agg(d.id) into v_drivers from public.drivers d
     where private.driver_suits_job(d, b)
       and not exists (select 1 from public.job_offer_passes p where p.offer_id = o.id and p.driver_id = d.id)
       and not exists (select 1 from public.driver_unavailable_dates u where u.driver_id = d.id and u.date = b.travel_date);
    v_pay := '£' || regexp_replace(to_char(o.driver_pay, 'FM99990.00'), '\.00$', '');
    return jsonb_build_object(
      'title', 'Job available: ' || v_pay, 'body', private.job_line(b), 'url', '/available', 'tag', 'offer-' || o.id,
      'subscriptions', private.driver_push_subscriptions(v_drivers));
  elsif p_event = 'moved' and o.status = 'moved' and o.claimed_by is not null then
    return jsonb_build_object(
      'title', 'Job taken off you', 'body', concat_ws(' · ', private.job_line(b), 'The office has moved this job. Do not travel.'),
      'url', '/jobs', 'tag', 'offer-' || o.id, 'subscriptions', private.driver_push_subscriptions(array[o.claimed_by]));
  end if;
  return null;
end $$;

create or replace function private.driver_push_subscriptions(p_drivers uuid[])
returns jsonb language sql stable security definer set search_path to 'public', 'pg_temp' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth_key', s.auth_key)), '[]'::jsonb)
    from public.push_subscriptions s where s.driver_id = any (p_drivers)
$$;

revoke all on function private.push_office(uuid, text, text, text, text), private.push_drivers(uuid, text),
  private.driver_push_subscriptions(uuid[]) from public, anon, authenticated;
revoke all on function public.job_offer_push(uuid, text) from public, anon, authenticated;
grant execute on function public.job_offer_push(uuid, text) to service_role;

-- ── Office ───────────────────────────────────────────────────────────────────

/* Puts a job in the marketplace, or changes the pay or note of one already there
   (which offers it again to everyone). Returns how many drivers it suits. */
create or replace function public.offer_job(p_booking_id uuid, p_driver_pay numeric, p_note text default null)
returns jsonb language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare b public.bookings; v_offer uuid; v_drivers integer; v_pay numeric := round(p_driver_pay, 2); v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select * into b from public.bookings where id = p_booking_id for update;
  if not found or not private.staff_for_tenant(b.tenant_id) then
    raise exception 'Only the office can send a job to the marketplace.' using errcode = '42501';
  end if;
  if v_pay is null or v_pay <= 0 or v_pay > 10000 then
    raise exception 'Enter what the driver will be paid, up to £10,000.' using errcode = '22023';
  end if;
  if length(v_note) > 300 then raise exception 'Keep the note to 300 characters.' using errcode = '22023'; end if;
  if b.status not in ('Unassigned', 'Unassigned / Missed Call Recovery', 'CRITICAL_UNALLOCATED', 'Dispatched', 'pending', 'accepted', 'confirmed') then
    raise exception 'This job is %, so it can''t go to the marketplace.', lower(b.status) using errcode = '22023';
  end if;
  if b.assigned_driver_id is not null or b.driver_id is not null then
    raise exception 'This job already has a driver. Take them off it first.' using errcode = '22023';
  end if;
  if b.source = 'website' and b.operator_response is null then
    raise exception 'Accept the booking for the customer first.' using errcode = '22023';
  end if;
  if private.job_start(b) is null then
    raise exception 'Add the pickup date and time first.' using errcode = '22023';
  end if;
  if private.job_start(b) <= now() then
    raise exception 'The pickup time has passed.' using errcode = '22023';
  end if;

  select count(*) into v_drivers from public.drivers d
   where private.driver_suits_job(d, b) and exists (select 1 from auth.users u where u.id = d.id);

  update public.job_offers
     set driver_pay = v_pay, note = v_note, offered_at = now(), offered_by = auth.uid(), notified = null, alerts_sent = 0
   where booking_id = b.id and status = 'open' returning id into v_offer;
  if v_offer is null then
    insert into public.job_offers (tenant_id, booking_id, driver_pay, note, offered_by)
    values (b.tenant_id, b.id, v_pay, v_note, auth.uid()) returning id into v_offer;
  else
    delete from public.job_offer_passes where offer_id = v_offer; -- new terms: everyone sees it again
  end if;
  perform private.push_drivers(v_offer, 'offered');
  return jsonb_build_object('offer_id', v_offer, 'drivers', v_drivers);
end $$;

create or replace function public.withdraw_job_offer(p_booking_id uuid)
returns boolean language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare b public.bookings;
begin
  select * into b from public.bookings where id = p_booking_id for update;
  if not found or not private.staff_for_tenant(b.tenant_id) then
    raise exception 'Only the office can take a job back.' using errcode = '42501';
  end if;
  update public.job_offers set status = 'withdrawn', closed_at = now() where booking_id = b.id and status = 'open';
  return found; -- false: a driver got there first, or it was not on offer
end $$;

-- ── Drivers ──────────────────────────────────────────────────────────────────

/* The jobs the signed-in driver can take, soonest first. */
create or replace function public.available_jobs()
returns table (offer_id uuid, travel_date date, travel_time text, from_area text, to_area text, passengers integer,
  luggage text, stops integer, vehicle_class text, driver_pay numeric, note text, cash_to_collect numeric, clash boolean)
language sql stable security definer set search_path to 'public', 'pg_temp' as $$
  select o.id, b.travel_date, left(b.travel_time, 5),
    private.job_area(coalesce(nullif(b.pickup_location, ''), b.airport)),
    private.job_area(coalesce(nullif(b.dropoff_address, ''), nullif(b.destination, ''), b.airport)),
    b.passengers, b.luggage,
    (select count(*)::integer from regexp_split_to_table(coalesce(b.notes, ''), '\n') l where l ~* '^Stop [0-9]+:'),
    b.vehicle_class, o.driver_pay, o.note,
    case when lower(coalesce(b.payment_method, '')) = 'cash' and lower(coalesce(b.payment_status, '')) not in ('paid', 'invoiced')
         then nullif(b.quoted_price, 0) end,
    private.driver_has_clash(d.id, b)
  from public.drivers d
  join public.job_offers o on o.tenant_id = d.tenant_id and o.status = 'open'
  join public.bookings b on b.id = o.booking_id
  where d.id = auth.uid() and private.driver_suits_job(d, b) and private.job_start(b) > now()
    and not exists (select 1 from public.job_offer_passes p where p.offer_id = o.id and p.driver_id = d.id)
  order by private.job_start(b)
$$;

/* Takes a job. The booking is locked first, so only one driver can win. */
create or replace function public.accept_job_offer(p_offer_id uuid)
returns uuid language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare d public.drivers; b public.bookings; o public.job_offers;
begin
  select * into d from public.drivers where id = auth.uid();
  if not found then raise exception 'Only a registered driver can accept a job.' using errcode = '42501'; end if;
  -- Two jobs accepted by one driver at the same moment go one after the other.
  perform pg_advisory_xact_lock(hashtextextended('driver-jobs:' || d.id::text, 0));
  select bk.* into b from public.bookings bk
   where bk.id = (select booking_id from public.job_offers where id = p_offer_id and tenant_id = d.tenant_id) for update;
  select * into o from public.job_offers where id = p_offer_id and tenant_id = d.tenant_id for update;
  if o.id is null or b.id is null or o.status <> 'open' or b.assigned_driver_id is not null or private.job_start(b) <= now() then
    raise exception 'Sorry, this job has gone.' using errcode = 'P0001';
  end if;
  if not private.driver_suits_job(d, b) then
    raise exception 'This job doesn''t suit the vehicle on your record. Ask the office.' using errcode = 'P0001';
  end if;
  if private.driver_has_clash(d.id, b) then
    raise exception 'You already have a job within 3 hours of this one.' using errcode = 'P0001';
  end if;

  -- Marked taken before the booking changes, so trg_close_job_offer knows who won.
  update public.job_offers set status = 'taken', claimed_by = d.id, claimed_at = now() where id = o.id;
  update public.bookings set driver_id = d.id, assigned_driver_id = d.id, status = 'Dispatched' where id = b.id;
  perform private.push_office(b.tenant_id, 'Job taken: ' || coalesce(nullif(d.full_name, ''), d.name),
    concat_ws(' · ', private.job_line(b), 'Ref ' || b.ref), b.ref, 'offer-' || o.id);
  return b.id;
end $$;

create or replace function public.pass_job_offer(p_offer_id uuid)
returns void language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
begin
  insert into public.job_offer_passes (offer_id, driver_id)
  select o.id, d.id from public.job_offers o join public.drivers d on d.tenant_id = o.tenant_id
   where o.id = p_offer_id and o.status = 'open' and d.id = auth.uid()
  on conflict do nothing;
end $$;

revoke all on function public.offer_job(uuid, numeric, text), public.withdraw_job_offer(uuid), public.available_jobs(),
  public.accept_job_offer(uuid), public.pass_job_offer(uuid) from public, anon;
grant execute on function public.offer_job(uuid, numeric, text), public.withdraw_job_offer(uuid), public.available_jobs(),
  public.accept_job_offer(uuid), public.pass_job_offer(uuid) to authenticated;

-- ── Keeping offers in step with the booking ──────────────────────────────────

/* The office assigning, moving, cancelling or finishing a job settles its offer. */
create or replace function private.close_job_offer()
returns trigger language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare v_moved uuid;
begin
  if new.assigned_driver_id is distinct from old.assigned_driver_id then
    update public.job_offers set status = 'moved', closed_at = now()
     where booking_id = new.id and status = 'taken' and claimed_by is distinct from new.assigned_driver_id
    returning id into v_moved;
    if v_moved is not null and lower(new.status) not in ('completed', 'cancelled', 'no show') then
      perform private.push_drivers(v_moved, 'moved');
    end if;
    if new.assigned_driver_id is not null then
      update public.job_offers set status = 'assigned', closed_at = now() where booking_id = new.id and status = 'open';
    end if;
  end if;
  if lower(new.status) in ('completed', 'cancelled', 'no show', 'rejected', 'en route', 'arrived', 'passenger on board') then
    update public.job_offers set status = 'closed', closed_at = now() where booking_id = new.id and status = 'open';
  end if;
  return new;
end $$;
revoke all on function private.close_job_offer() from public, anon, authenticated;

drop trigger if exists trg_close_job_offer on public.bookings;
create trigger trg_close_job_offer after update of driver_id, assigned_driver_id, status on public.bookings
  for each row when (old.assigned_driver_id is distinct from new.assigned_driver_id or old.status is distinct from new.status)
  execute function private.close_job_offer();

/* Every 15 minutes: tell the office about jobs nobody has taken, close ones whose time has passed. */
create or replace function private.sweep_job_offers()
returns void language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare r record;
begin
  update public.job_offers o set status = 'closed', closed_at = now()
    from public.bookings b where b.id = o.booking_id and o.status = 'open' and private.job_start(b) <= now();
  for r in
    select o.id, o.driver_pay, b.tenant_id, b.ref, private.job_line(b) as line,
           case when private.job_start(b) <= now() + interval '4 hours' then 2 else 1 end as stage
      from public.job_offers o join public.bookings b on b.id = o.booking_id
     where o.status = 'open' and o.offered_at <= now() - interval '30 minutes' -- give drivers a chance first
       and private.job_start(b) <= now() + interval '24 hours'
       and o.alerts_sent < case when private.job_start(b) <= now() + interval '4 hours' then 2 else 1 end
     for update of o skip locked
  loop
    update public.job_offers set alerts_sent = r.stage where id = r.id;
    perform private.push_office(r.tenant_id, case r.stage when 2 then 'Still no driver, pickup within 4 hours' else 'Nobody has taken this job yet' end,
      concat_ws(' · ', r.line, 'Pay £' || r.driver_pay, 'Ref ' || r.ref), r.ref, 'offer-' || r.id);
  end loop;
end $$;
revoke all on function private.sweep_job_offers() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('job-offer-sweep', '*/15 * * * *', 'select private.sweep_job_offers()');
  end if;
end $$;

select 'Driver marketplace is ready' as result;
