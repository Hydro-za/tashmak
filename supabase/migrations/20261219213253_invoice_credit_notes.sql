-- Owner-issued credit notes linked to sent Tashmak invoices.
-- Amount is the gross credit; VAT is entered separately from the item(s) being credited.
create table if not exists public.job_invoice_credit_notes (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.job_invoices(id) on delete restrict,
  sequence_no integer not null check (sequence_no > 0),
  credit_note_number text not null unique,
  amount numeric(14,2) not null check (amount > 0),
  vat_amount numeric(14,2) not null default 0 check (vat_amount >= 0 and vat_amount <= amount),
  reason text not null check (length(trim(reason)) between 3 and 500),
  issued_at timestamptz not null default now(),
  issued_by uuid not null references auth.users(id) on delete restrict,
  voided_at timestamptz,
  voided_by uuid references auth.users(id) on delete restrict,
  void_reason text,
  unique (invoice_id, sequence_no),
  check ((voided_at is null and voided_by is null and void_reason is null) or
         (voided_at is not null and voided_by is not null and length(trim(coalesce(void_reason, ''))) >= 3))
);

create index if not exists job_invoice_credit_notes_invoice_issued_idx
  on public.job_invoice_credit_notes(invoice_id, issued_at desc);

alter table public.job_invoice_credit_notes enable row level security;
drop policy if exists job_invoice_credit_notes_owner_read on public.job_invoice_credit_notes;
create policy job_invoice_credit_notes_owner_read
  on public.job_invoice_credit_notes for select to authenticated
  using (public.is_owner());

grant select on public.job_invoice_credit_notes to authenticated;
revoke insert, update, delete, truncate on public.job_invoice_credit_notes from anon, authenticated;

create or replace function public.create_job_invoice_credit_note(
  p_invoice_id uuid,
  p_amount numeric,
  p_vat_amount numeric,
  p_reason text
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  me uuid := (select auth.uid());
  invoice_row public.job_invoices%rowtype;
  amount_to_credit numeric(14,2);
  vat_to_credit numeric(14,2);
  paid_before numeric(14,2);
  credit_before numeric(14,2);
  vat_credit_before numeric(14,2);
  next_sequence integer;
  credit_number text;
  new_id uuid;
  clean_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if me is null or not public.is_owner() then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if clean_reason is null or length(clean_reason) < 3 or length(clean_reason) > 500 then
    raise exception 'credit_note_reason_required';
  end if;
  if p_amount is null or p_amount <= 0 or p_vat_amount is null or p_vat_amount < 0 or p_vat_amount > p_amount then
    raise exception 'invalid_credit_note_amount';
  end if;
  amount_to_credit := round(p_amount, 2);
  vat_to_credit := round(p_vat_amount, 2);
  if amount_to_credit <= 0 or vat_to_credit > amount_to_credit then raise exception 'invalid_credit_note_amount'; end if;

  select * into invoice_row from public.job_invoices where id = p_invoice_id for update;
  if not found then raise exception 'invoice_not_found'; end if;
  if invoice_row.status <> 'invoice_sent' then raise exception 'credit_note_invoice_not_sent'; end if;

  select coalesce(sum(amount), 0)::numeric(14,2) into paid_before
    from public.job_invoice_payments where invoice_id = p_invoice_id;
  select coalesce(sum(amount), 0)::numeric(14,2), coalesce(sum(vat_amount), 0)::numeric(14,2)
    into credit_before, vat_credit_before
    from public.job_invoice_credit_notes where invoice_id = p_invoice_id and voided_at is null;

  if credit_before + amount_to_credit > invoice_row.verified_total + 0.01 then
    raise exception 'credit_note_amount_exceeds_balance';
  end if;
  if vat_credit_before + vat_to_credit > coalesce(invoice_row.vat_amount, 0) + 0.01 then
    raise exception 'credit_note_vat_exceeds_invoice';
  end if;

  select coalesce(max(sequence_no), 0) + 1 into next_sequence
    from public.job_invoice_credit_notes where invoice_id = p_invoice_id;
  credit_number := 'CN-' || invoice_row.invoice_number || '-' || lpad(next_sequence::text, 2, '0');

  insert into public.job_invoice_credit_notes(invoice_id, sequence_no, credit_note_number, amount, vat_amount, reason, issued_by)
    values(p_invoice_id, next_sequence, credit_number, amount_to_credit, vat_to_credit, clean_reason, me)
    returning id into new_id;

  insert into public.job_invoice_events(invoice_id, job_id, event_type, event_detail, performed_by)
    values(p_invoice_id, invoice_row.job_id, 'credit_note_issued',
      jsonb_build_object('credit_note_number', credit_number, 'amount', amount_to_credit, 'vat_amount', vat_to_credit, 'reason', clean_reason), me);

  return jsonb_build_object('id', new_id, 'credit_note_number', credit_number, 'amount', amount_to_credit, 'vat_amount', vat_to_credit);
end
$function$;

create or replace function public.void_job_invoice_credit_note(
  p_credit_note_id uuid,
  p_reason text
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  me uuid := (select auth.uid());
  credit_row public.job_invoice_credit_notes%rowtype;
  parent_invoice_id uuid;
  clean_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if me is null or not public.is_owner() then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if clean_reason is null or length(clean_reason) < 3 or length(clean_reason) > 500 then
    raise exception 'reason_required';
  end if;

  select invoice_id into parent_invoice_id from public.job_invoice_credit_notes where id = p_credit_note_id;
  if not found then raise exception 'credit_note_not_found'; end if;
  perform 1 from public.job_invoices where id = parent_invoice_id for update;
  if not found then raise exception 'invoice_not_found'; end if;
  select * into credit_row from public.job_invoice_credit_notes where id = p_credit_note_id for update;
  if not found then raise exception 'credit_note_not_found'; end if;
  if credit_row.voided_at is not null then raise exception 'credit_note_already_voided'; end if;

  update public.job_invoice_credit_notes set voided_at = now(), voided_by = me, void_reason = clean_reason
    where id = p_credit_note_id;

  insert into public.job_invoice_events(invoice_id, job_id, event_type, event_detail, performed_by)
    select credit_row.invoice_id, ji.job_id, 'credit_note_voided',
      jsonb_build_object('credit_note_number', credit_row.credit_note_number, 'reason', clean_reason), me
    from public.job_invoices ji where ji.id = credit_row.invoice_id;

  return jsonb_build_object('ok', true, 'credit_note_number', credit_row.credit_note_number);
end
$function$;

create or replace function public.record_job_invoice_payment(
  p_invoice_id uuid,
  p_amount numeric,
  p_method text,
  p_reference text default null,
  p_note text default null
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  me uuid := (select auth.uid());
  invoice_row public.job_invoices%rowtype;
  paid_before numeric(14,2);
  credits_before numeric(14,2);
  paid_after numeric(14,2);
  balance_after numeric(14,2);
  payment_id uuid;
  amount_to_pay numeric(14,2);
begin
  if me is null or not public.is_owner() then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'invalid_payment_amount'; end if;
  if p_method not in ('cash','eft','card','other') then raise exception 'invalid_payment_method'; end if;

  select * into invoice_row from public.job_invoices where id = p_invoice_id for update;
  if not found then raise exception 'invoice_not_found'; end if;
  if invoice_row.status <> 'invoice_sent' then raise exception 'invoice_not_sent_for_payment'; end if;

  amount_to_pay := round(p_amount, 2);
  if amount_to_pay <= 0 then raise exception 'invalid_payment_amount'; end if;
  select coalesce(sum(amount), 0)::numeric(14,2) into paid_before
    from public.job_invoice_payments where invoice_id = p_invoice_id;
  select coalesce(sum(amount), 0)::numeric(14,2) into credits_before
    from public.job_invoice_credit_notes where invoice_id = p_invoice_id and voided_at is null;

  if paid_before + credits_before + amount_to_pay > invoice_row.verified_total + 0.01 then
    raise exception 'payment_exceeds_invoice_balance';
  end if;

  insert into public.job_invoice_payments(invoice_id, amount, method, reference, note, recorded_by)
    values(p_invoice_id, amount_to_pay, p_method, nullif(trim(coalesce(p_reference, '')), ''), nullif(trim(coalesce(p_note, '')), ''), me)
    returning id into payment_id;

  paid_after := paid_before + amount_to_pay;
  balance_after := greatest(invoice_row.verified_total - paid_after - credits_before, 0);

  return jsonb_build_object(
    'payment_id', payment_id,
    'paid_total', paid_after,
    'credited_total', credits_before,
    'balance', balance_after,
    'payment_status', case when balance_after <= 0.01 then 'paid' when paid_after > 0 then 'partially_paid' else 'unpaid' end
  );
end
$function$;

revoke all on function public.create_job_invoice_credit_note(uuid,numeric,numeric,text) from public, anon, authenticated;
grant execute on function public.create_job_invoice_credit_note(uuid,numeric,numeric,text) to authenticated;
revoke all on function public.void_job_invoice_credit_note(uuid,text) from public, anon, authenticated;
grant execute on function public.void_job_invoice_credit_note(uuid,text) to authenticated;

-- A credit note is an accounting record; keep its invoice and quote from being deleted.
create or replace function public.quote_delete_everything(p_quote uuid)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare v_user uuid:=auth.uid(); v_owner uuid:='e90cdcef-3a98-4c10-afd5-eada0129210d';
  v_j int:=0; v_i int:=0; v_p int:=0; v_s int:=0; v_number text;
begin
 if v_user is null or v_user<>v_owner then raise exception 'owner_only'; end if;
 select number into v_number from public.quotes where id=p_quote for update;
 if not found then raise exception 'quote_not_found'; end if;
 perform set_config('app.tashmak_data_cleanup','on',true);
 perform set_config('tashmak.quote_edit','on',true);
 drop table if exists pg_temp._dq_jobs, pg_temp._dq_inv;

 create temporary table _dq_jobs on commit drop as
  with recursive t(id) as (
   select j.id from public.jobs j where j.quote_id=p_quote
   union select q.job_id from public.quotes q where q.id=p_quote and q.job_id is not null
   union select c.id from public.jobs c join t on c.source_job_id=t.id
  ) select distinct id from t;
 create temporary table _dq_inv on commit drop as
  select i.id from public.job_invoices i where i.quote_id=p_quote or i.job_id in(select id from _dq_jobs);

 if exists (select 1 from public.job_invoice_credit_notes cn join _dq_inv i on i.id=cn.invoice_id) then
   raise exception 'quote_has_credit_notes';
 end if;

 select count(*) into v_j from _dq_jobs;
 select count(*) into v_i from _dq_inv;
 select count(*) into v_p from public.job_invoice_payments where invoice_id in(select id from _dq_inv);

 update public.stock_items s set quantity=s.quantity+u.used, updated_at=now(), updated_by=v_user
  from (select m.stock_item_id, sum(-m.quantity_change) used from public.stock_movements m
        join _dq_jobs j on m.reference like 'job:'||j.id::text||':%'
        where m.movement_type='consumption' group by m.stock_item_id) u
  where s.id=u.stock_item_id;
 delete from public.stock_movements m using _dq_jobs j
  where m.movement_type='consumption' and m.reference like 'job:'||j.id::text||':%';
 get diagnostics v_s=row_count;

 delete from public.job_invoice_payments where invoice_id in(select id from _dq_inv);
 delete from public.job_invoice_events where invoice_id in(select id from _dq_inv) or job_id in(select id from _dq_jobs);
 update public.job_invoices set supersedes_id=null where id in(select id from _dq_inv) or supersedes_id in(select id from _dq_inv);
 delete from public.job_invoices where id in(select id from _dq_inv);
 delete from public.job_accounting_completions where job_id in(select id from _dq_jobs);
 delete from public.job_activity where job_id in(select id from _dq_jobs) or quote_id=p_quote;
 delete from public.file_attachments where job_id in(select id from _dq_jobs) or quote_id=p_quote
  or job_item_id in(select ji.id from public.job_items ji where ji.job_id in(select id from _dq_jobs));
 update public.quotes set job_id=null where job_id in(select id from _dq_jobs);
 update public.quotes set copied_from=null where copied_from=p_quote;
 update public.jobs set quote_id=null, source_job_id=null where id in(select id from _dq_jobs);
 delete from public.jobs where id in(select id from _dq_jobs);
 delete from public.quotes where id=p_quote;

 return jsonb_build_object('quote',v_number,'jobs',v_j,'invoices',v_i,'payments',v_p,'stock_lines',v_s);
end $function$;
revoke all on function public.quote_delete_everything(uuid) from public, anon;
grant execute on function public.quote_delete_everything(uuid) to authenticated;

