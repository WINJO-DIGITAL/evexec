-- A booking created from an accepted quote request (the customer said yes).
-- Additive only. The unique index means a quote can produce at most one booking,
-- so a repeated tap or a retry can never create a second one.
alter table public.bookings
  add column if not exists quote_request_id uuid references public.quote_requests(id);

create unique index if not exists bookings_quote_request_key
  on public.bookings (quote_request_id) where quote_request_id is not null;
