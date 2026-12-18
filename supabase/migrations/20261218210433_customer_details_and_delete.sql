-- Customer details carried over from Sage (all additive, nullable). `address` stays the billing/postal address used on invoices.
alter table public.customers
  add column if not exists contact_name text,
  add column if not exists cell text,
  add column if not exists vat_number text,
  add column if not exists delivery_address text,
  add column if not exists opening_balance numeric(14,2),
  add column if not exists opening_balance_date date,
  add column if not exists credit_limit numeric(14,2),
  add column if not exists sales_rep text,
  add column if not exists statement_by text,
  add column if not exists accepts_einvoices boolean,
  add column if not exists vat_type text;

-- Owner deletes a customer that has no history. Customers with quotes, jobs, activity or files must be archived instead.
create or replace function public.customer_delete(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare c public.customers%rowtype;
begin
  if auth.uid() is null or not public.is_owner() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into c from public.customers where id = p_id for update;
  if not found then raise exception 'customer_not_found'; end if;
  if exists (select 1 from public.quotes where customer_id = p_id)
     or exists (select 1 from public.jobs where customer_id = p_id)
     or exists (select 1 from public.job_activity where customer_id = p_id)
     or exists (select 1 from public.file_attachments where customer_id = p_id) then
    raise exception 'customer_has_history';
  end if;
  delete from public.customers where id = p_id;
  return jsonb_build_object('name', c.name);
end $$;

revoke all on function public.customer_delete(uuid) from public, anon, authenticated;
grant execute on function public.customer_delete(uuid) to authenticated;
