-- Privilege Points were removed on 23/12/2026 (owner's decision).
-- Stops new points being awarded. Deletes nothing: existing rows are kept, and
-- both steps can be undone:
--   alter table public.bookings enable trigger award_journey_points;
--   grant execute on function public.sync_my_points() to authenticated;
begin;
alter table public.bookings disable trigger award_journey_points;
revoke execute on function public.sync_my_points() from public, anon, authenticated;
commit;
