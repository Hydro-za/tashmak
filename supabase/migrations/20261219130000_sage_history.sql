-- Read-only history imported from Sage (invoices, credit notes, quotes, customer receipts).
-- Totals only, kept apart from Tashmak's own quotes and invoices so numbering, dashboards and
-- reports are not affected. Shown on the customer page to owners. Rows are loaded by import.
create table if not exists public.sage_history (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('invoice','credit_note','quote','receipt')),
  number text not null,
  doc_date date not null,
  due_date date,
  customer_id uuid references public.customers(id) on delete set null,
  customer_name text not null,
  reference text,
  sales_rep text,
  exclusive numeric(14,2),
  vat numeric(14,2),
  total numeric(14,2) not null,
  outstanding numeric(14,2),
  status text,
  description text,
  imported_at timestamptz not null default now(),
  unique (kind, number)
);
create index if not exists sage_history_customer_idx on public.sage_history (customer_id, doc_date desc);

alter table public.sage_history enable row level security;
drop policy if exists sage_history_owner_read on public.sage_history;
create policy sage_history_owner_read on public.sage_history for select to authenticated using ((select public.is_owner()));
grant select on public.sage_history to authenticated;
revoke insert, update, delete on public.sage_history from anon, authenticated;
revoke all on public.sage_history from anon;
