-- The office can be given a "please leave us a Google review" text to send
-- (Today, Texts to Send) for a customer with no email. Adds one allowed kind;
-- existing rows and every other rule are unchanged.
-- Undo: the same two statements without 'review', once no such rows remain.
alter table public.operator_sms_tasks drop constraint if exists operator_sms_tasks_kind_check;
alter table public.operator_sms_tasks add constraint operator_sms_tasks_kind_check
  check (kind in ('confirmation', 'rejection', 'cancellation', 'quote', 'review'));

select 'Review texts are ready' as result;
