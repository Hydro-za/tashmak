-- Product lines of Sage invoices and credit notes (Sales By Customer report), so owners can see
-- what a customer was charged for a product last time. Amounts exclude VAT. Read-only history,
-- each line belongs to a document already in sage_history. Rows are loaded by import.
create table if not exists public.sage_sales_lines (
  id uuid primary key default gen_random_uuid(),
  sage_id uuid not null references public.sage_history(id) on delete cascade,
  line_no int not null,
  customer_id uuid references public.customers(id) on delete set null,
  doc_date date not null,
  number text not null,
  item_code text not null default '',
  description text not null,
  qty numeric(14,2) not null,
  total numeric(14,2) not null,
  imported_at timestamptz not null default now(),
  unique (sage_id, line_no)
);
create index if not exists sage_sales_lines_customer_idx on public.sage_sales_lines (customer_id, doc_date desc);

alter table public.sage_sales_lines enable row level security;
drop policy if exists sage_sales_lines_owner_read on public.sage_sales_lines;
create policy sage_sales_lines_owner_read on public.sage_sales_lines for select to authenticated using ((select public.is_owner()));
grant select on public.sage_sales_lines to authenticated;
revoke insert, update, delete on public.sage_sales_lines from anon, authenticated;
revoke all on public.sage_sales_lines from anon;
