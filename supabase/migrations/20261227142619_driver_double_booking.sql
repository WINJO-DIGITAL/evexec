-- One double-booking rule for every booking.
--
-- Before: prevent_driver_double_booking skipped any booking with no pickup_time,
-- which is every website booking, so assigning by hand could double-book a driver.
-- It also ran on every change, so a clash could block a payment or a status update.
--
-- Now: the rule the marketplace uses (3 hours either side; out to an airport and
-- back from one is allowed) is the only rule, worked out from pickup_time or, when
-- that is empty, the UK date and time on the booking. It is checked only when the
-- driver, date, time or direction changes, or a closed job is reopened.
-- Partners are other firms with their own drivers, so they are not checked.
-- Safe to run twice. Changes no bookings.

begin;

/* The driver's nearest job too close to this one, or null. */
create or replace function private.clashing_job(p_driver uuid, b public.bookings)
returns uuid language sql stable security definer set search_path to 'public', 'pg_temp' as $$
  select o.id from public.bookings o
   where o.assigned_driver_id = p_driver and o.id <> b.id
     and lower(o.status) not in ('completed', 'cancelled', 'no show', 'rejected')
     and private.job_start(o) between private.job_start(b) - interval '3 hours' and private.job_start(b) + interval '3 hours'
     -- To the airport, then back from it, is one round trip.
     and not (coalesce(private.job_direction(o) <> private.job_direction(b), false)
              and private.job_start(o) <> private.job_start(b))
   order by abs(extract(epoch from private.job_start(o) - private.job_start(b))), o.id
   limit 1
$$;

create or replace function private.driver_has_clash(p_driver uuid, b public.bookings)
returns boolean language sql stable security definer set search_path to 'public', 'pg_temp' as $$
  select private.clashing_job(p_driver, b) is not null
$$;

create or replace function public.prevent_driver_double_booking()
returns trigger language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare
  c_closed constant text[] := array['completed', 'cancelled', 'no show', 'rejected'];
  -- This runs before the two driver columns are matched up, so read either.
  v_driver uuid := coalesce(new.driver_id, new.assigned_driver_id);
  d public.drivers; o public.bookings;
begin
  if v_driver is null or lower(coalesce(new.status, '')) = any (c_closed) then return new; end if;
  if tg_op = 'UPDATE'
     and v_driver is not distinct from coalesce(old.driver_id, old.assigned_driver_id)
     and private.job_start(new) is not distinct from private.job_start(old)
     and private.job_direction(new) is not distinct from private.job_direction(old)
     and not lower(coalesce(old.status, '')) = any (c_closed) then
    return new;
  end if;

  select * into d from public.drivers where id = v_driver;
  if d.kind = 'partner' then return new; end if;
  select * into o from public.bookings where id = private.clashing_job(v_driver, new);
  if o.id is not null then
    raise exception '% already has job % at %, within 3 hours of this one. Choose another driver, or change that job first.',
      coalesce(nullif(d.full_name, ''), nullif(d.name, ''), 'This driver'), o.ref,
      to_char(private.job_start(o) at time zone 'Europe/London', 'HH24:MI "on" DD/MM/YYYY') using errcode = 'P0001';
  end if;
  return new;
end $$;

revoke all on function private.clashing_job(uuid, public.bookings) from public, anon, authenticated;
revoke all on function public.prevent_driver_double_booking() from public, anon, authenticated;

commit;

select 'Double-booking check is ready' as result;
