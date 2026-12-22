-- What each customer owes (new and past invoices) and a record of every payment reminder.

create table public.payment_reminders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  sent_to text not null check (length(sent_to) <= 320),
  amount numeric(14,2) not null check (amount > 0),
  sent_by uuid references public.profiles(id) default auth.uid(),
  sent_at timestamptz not null default now()
);
create index payment_reminders_customer_idx on public.payment_reminders (customer_id, sent_at desc);
create index payment_reminders_sent_by_idx on public.payment_reminders (sent_by);
alter table public.payment_reminders enable row level security;
revoke all on public.payment_reminders from anon, authenticated;
grant select, delete on public.payment_reminders to authenticated;
grant all on public.payment_reminders to service_role;
create policy payment_reminders_read on public.payment_reminders for select to authenticated using ((select public.has_perm('sales.manage')));
-- only the app's own undo when the email could not be sent
create policy payment_reminders_undo on public.payment_reminders for delete to authenticated using (sent_by = (select auth.uid()) and sent_at > now() - interval '5 minutes');

-- balance is the whole account (credits and payments included), so a reminder never asks for more than is really owed.
-- Runs with the caller's own rights: row security decides what they may read.
create function public.customer_balances() returns table (customer_id uuid, name text, email text, balance numeric, late numeric, last_due date, invoices jsonb, reminded_at timestamptz, reminded_to text)
language sql stable security invoker set search_path to '' as $function$
  with app as (
    select coalesce(i.customer_id, j.customer_id, q.customer_id) cid, i.invoice_number num, i.due_date due,
      i.verified_total - coalesce((select sum(p.amount) from public.job_invoice_payments p where p.invoice_id = i.id), 0) owing
    from public.job_invoices i left join public.jobs j on j.id = i.job_id left join public.quotes q on q.id = i.quote_id
    where i.status = 'invoice_sent' and not coalesce(j.is_test, false) and not coalesce(q.is_test, false)
  ), past as (
    select s.customer_id cid, s.kind, regexp_replace(s.number, '^TMD INVOICE ', '', 'i') num, s.due_date due, s.total, coalesce(s.outstanding, 0) owing
    from public.sage_history s where s.kind in ('invoice', 'credit_note', 'receipt') and s.customer_id is not null
  ), account as (
    select x.cid, sum(x.amount) balance from (
      select cid, owing amount from app union all select cid, case when kind = 'receipt' then -total else total end from past
    ) x group by x.cid
  ), overdue as (
    select x.cid, sum(x.owing) late, max(x.due) last_due, jsonb_agg(jsonb_build_object('number', x.num, 'due', x.due, 'owing', x.owing) order by x.due, x.num) invoices
    from (select cid, num, due, owing from app union all select cid, num, due, owing from past where kind = 'invoice') x
    where x.owing > 0.01 and x.due < (now() at time zone 'Africa/Johannesburg')::date group by x.cid
  )
  select c.id, coalesce(nullif(trim(c.company), ''), c.name), nullif(trim(c.email), ''), a.balance, coalesce(o.late, 0), o.last_due, coalesce(o.invoices, '[]'), r.sent_at, r.sent_to
  from account a join public.customers c on c.id = a.cid left join overdue o on o.cid = a.cid
  left join lateral (select p.sent_at, p.sent_to from public.payment_reminders p where p.customer_id = c.id order by p.sent_at desc limit 1) r on true
  where a.balance > 0.01
  order by o.last_due desc nulls last, o.late desc
$function$;

-- Taken before the email goes out, so two people (or two taps) can never send the same customer two reminders in a week.
create function public.claim_payment_reminder(p_customer uuid, p_to text, p_amount numeric) returns uuid
language plpgsql security definer set search_path to '' as $function$
declare new_id uuid;
begin
  if not public.has_perm('sales.manage') then raise exception 'forbidden' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('payment_reminder:' || p_customer::text, 0));
  if exists (select 1 from public.payment_reminders where customer_id = p_customer
    and (sent_at at time zone 'Africa/Johannesburg')::date > (now() at time zone 'Africa/Johannesburg')::date - 7) then raise exception 'reminder_recent'; end if;
  insert into public.payment_reminders (customer_id, sent_to, amount, sent_by) values (p_customer, p_to, p_amount, auth.uid()) returning id into new_id;
  return new_id;
end $function$;

revoke all on function public.customer_balances() from public, anon;
revoke all on function public.claim_payment_reminder(uuid, text, numeric) from public, anon;
grant execute on function public.customer_balances() to authenticated, service_role;
grant execute on function public.claim_payment_reminder(uuid, text, numeric) to authenticated;
