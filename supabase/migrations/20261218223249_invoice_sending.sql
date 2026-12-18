-- Invoices made and sent from Tashmak: optional deposit invoice, then a final invoice
-- that deducts it. Numbers continue the Sage sequence (01791 onward). Additive only:
-- existing invoices become kind 'final' and keep every value.

alter table public.job_invoices
  add column if not exists kind text not null default 'final',
  add column if not exists due_date date,
  add column if not exists deposit_percent numeric(5,2),
  add column if not exists deducted numeric(14,2) not null default 0,
  add column if not exists emailed_at timestamptz,
  add column if not exists emailed_to text;
alter table public.job_invoices drop constraint if exists job_invoices_kind_check;
alter table public.job_invoices add constraint job_invoices_kind_check check (kind in ('deposit','final'));
alter table public.job_invoices drop constraint if exists job_invoices_deducted_check;
alter table public.job_invoices add constraint job_invoices_deducted_check check (deducted >= 0);

alter table public.job_invoice_events drop constraint if exists job_invoice_events_event_type_check;
alter table public.job_invoice_events add constraint job_invoice_events_event_type_check
  check (event_type in ('prepared','needs_review','corrected','marked_sent','cancelled','emailed'));

alter table public.counters drop constraint if exists counters_kind_check;
alter table public.counters add constraint counters_kind_check check (kind in ('quote','job','invoice'));

alter table public.system_settings drop constraint if exists system_settings_key_check;
alter table public.system_settings add constraint system_settings_key_check
  check (key in ('business','quotes','jobs','workflow','notifications','stock','invoices'));
insert into public.system_settings(key, value) values ('invoices', jsonb_build_object(
  'prefix','', 'separator','', 'length',5, 'startNumber',1791, 'resetYearly',false, 'yearFormat','none',
  'dueDays',7, 'depositPercent',50,
  'bankName','', 'accountHolder','', 'accountNumber','', 'branchCode','', 'accountType',''))
on conflict (key) do nothing;

create or replace function public.next_number(p_kind text)
 returns text language plpgsql security definer set search_path to ''
as $function$
declare cfg jsonb; yr int := extract(year from (now() at time zone 'Africa/Johannesburg'))::int; start_n int; do_reset boolean; s int; ys text; sep text; len int; pre text;
begin
  select value into cfg from public.system_settings where key = case p_kind when 'quote' then 'quotes' when 'invoice' then 'invoices' else 'jobs' end;
  if cfg is null then raise exception 'numbering_not_configured'; end if;
  start_n := greatest(1, coalesce((cfg ->> 'startNumber')::int, 1));
  do_reset := coalesce((cfg ->> 'resetYearly')::boolean, false);
  insert into public.counters(kind, year, seq) values (p_kind, yr, start_n)
  on conflict (kind) do update set
    seq = case when do_reset and public.counters.year <> excluded.year then excluded.seq else greatest(public.counters.seq + 1, excluded.seq) end,
    year = excluded.year
  returning seq into s;
  ys := case coalesce(cfg ->> 'yearFormat', 'none') when 'YYYY' then yr::text when 'YY' then right(yr::text, 2) else '' end;
  sep := coalesce(cfg ->> 'separator', '-'); len := greatest(1, coalesce((cfg ->> 'length')::int, 4)); pre := coalesce(cfg ->> 'prefix', '');
  return array_to_string(array_remove(array[pre, ys, lpad(s::text, len, '0')], ''), sep);
end $function$;

-- Creates (or refreshes, keeping its number) the deposit or final invoice from the saved quote.
-- A deposit is only allowed before a final exists, so the final always has the highest
-- version and job completion (latest version must be the sent final) keeps working.
create or replace function public.create_job_invoice(p_job_id uuid, p_kind text, p_percent numeric default null)
 returns uuid language plpgsql security definer set search_path to ''
as $function$
declare
  s jsonb; cfg jsonb; j record; prev public.job_invoices%rowtype; has_prev boolean;
  v_total numeric; v_sales numeric; v_vat numeric; v_amount numeric; v_pct numeric; v_deducted numeric := 0;
  d_sales numeric := 0; d_vat numeric := 0; v_mat numeric := 0; v_lab numeric := 0;
  v_number text; v_version int; new_id uuid;
begin
  if not public.is_owner() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_kind not in ('deposit','final') then raise exception 'invalid_invoice_kind'; end if;
  select id, status into j from public.jobs where id = p_job_id and archived_at is null for update;
  if not found then raise exception 'job_not_found'; end if;
  if p_kind = 'final' and j.status <> 'ready_invoice' then raise exception 'job_not_ready_for_invoice'; end if;
  if p_kind = 'deposit' and j.status in ('job_done','cancelled') then raise exception 'job_not_ready_for_invoice'; end if;

  s := public.invoice_job_snapshot(p_job_id);
  if s is null or s->>'quote_id' is null then raise exception 'invoice_source_missing'; end if;
  v_total := nullif(s->>'invoice_total','')::numeric;
  if v_total is null or v_total <= 0 then raise exception 'invoice_total_missing'; end if;
  if coalesce(s->>'customer_name','') = '' or coalesce(s->>'job_number','') = '' then raise exception 'customer_or_job_missing'; end if;
  if coalesce((s->'quote_totals'->>'errors')::text,'[]') not in ('[]','null') or coalesce((s->>'items_valid')::boolean,false) = false or coalesce((s->>'item_count')::int,0) = 0 then
    raise exception 'invoice_quote_needs_review';
  end if;
  v_sales := coalesce(nullif(s->>'sales_amount','')::numeric, 0);
  v_vat := coalesce(nullif(s->>'vat_amount','')::numeric, 0);
  select value into cfg from public.system_settings where key = 'invoices';
  if cfg is null then raise exception 'numbering_not_configured'; end if;

  select * into prev from public.job_invoices
   where job_id = p_job_id and kind = p_kind and status in ('ready_for_invoice','needs_review','invoice_sent')
   order by version desc limit 1 for update;
  has_prev := found;
  if has_prev and prev.status = 'invoice_sent' then raise exception 'invoice_already_sent'; end if;

  if p_kind = 'deposit' then
    if exists (select 1 from public.job_invoices where job_id = p_job_id and kind = 'final' and status in ('ready_for_invoice','needs_review','invoice_sent')) then
      raise exception 'deposit_after_final';
    end if;
    v_pct := round(coalesce(p_percent, nullif(cfg->>'depositPercent','')::numeric, 50), 2);
    if v_pct <= 0 or v_pct >= 100 then raise exception 'invalid_deposit_percent'; end if;
    v_amount := round(v_total * v_pct / 100, 2);
    d_sales := round(v_sales * v_pct / 100, 2);
    d_vat := round(v_vat * v_pct / 100, 2);
  else
    -- deduct every live deposit; its share of sales and VAT comes off this invoice too
    select coalesce(sum(verified_total),0), coalesce(sum(sales_amount),0), coalesce(sum(vat_amount),0)
      into v_deducted, d_sales, d_vat
      from public.job_invoices where job_id = p_job_id and kind = 'deposit' and status in ('ready_for_invoice','invoice_sent');
    v_amount := round(v_total - v_deducted, 2);
    if v_amount <= 0 then raise exception 'deposit_exceeds_total'; end if;
    d_sales := greatest(v_sales - d_sales, 0);
    d_vat := greatest(v_vat - d_vat, 0);
    v_mat := coalesce(nullif(s->>'materials_cost','')::numeric, 0);
    v_lab := coalesce(nullif(s->>'labour_cost','')::numeric, 0);
  end if;

  -- nothing changed: keep the invoice as it is
  if has_prev and prev.status = 'ready_for_invoice' and prev.source_snapshot = s and prev.verified_total = v_amount and prev.deducted = v_deducted then
    return prev.id;
  end if;

  if has_prev then
    update public.job_invoices set status = 'superseded' where id = prev.id;
    v_number := prev.invoice_number; -- never sent, so the corrected invoice keeps its number
  else
    v_number := public.next_number('invoice');
  end if;
  select coalesce(max(version),0) + 1 into v_version from public.job_invoices where job_id = p_job_id;

  insert into public.job_invoices(job_id, quote_id, version, invoice_number, status, kind, customer_name, job_number, job_description, quote_number,
    sales_amount, vat_treatment, vat_amount, materials_cost, labour_cost, invoice_total, verified_total, deducted, deposit_percent, due_date,
    source_snapshot, supersedes_id, prepared_by)
  values (p_job_id, (s->>'quote_id')::uuid, v_version, v_number, 'ready_for_invoice', p_kind, s->>'customer_name', s->>'job_number', nullif(s->>'job_title',''), s->>'quote_number',
    d_sales, s->>'vat_treatment', d_vat, v_mat, v_lab, v_total, v_amount, v_deducted, v_pct,
    (now() at time zone 'Africa/Johannesburg')::date + greatest(0, coalesce(nullif(cfg->>'dueDays','')::int, 7)),
    s, case when has_prev then prev.id end, (select auth.uid()))
  returning id into new_id;

  insert into public.job_invoice_events(invoice_id, job_id, event_type, event_detail, performed_by)
  values (new_id, p_job_id, case when has_prev then 'corrected' else 'prepared' end,
    jsonb_build_object('kind', p_kind, 'version', v_version, 'invoice_number', v_number, 'verified_total', v_amount, 'status', 'ready_for_invoice'), (select auth.uid()));
  return new_id;
end $function$;

-- Called after the invoice email went out: records who it went to and marks a new invoice as sent.
create or replace function public.record_job_invoice_email(p_invoice_id uuid, p_to text)
 returns void language plpgsql security definer set search_path to ''
as $function$
declare inv public.job_invoices%rowtype;
begin
  if not public.is_owner() then raise exception 'forbidden' using errcode='42501'; end if;
  if length(trim(coalesce(p_to,''))) not between 3 and 320 then raise exception 'invalid_email'; end if;
  select * into inv from public.job_invoices where id = p_invoice_id for update;
  if not found then raise exception 'invoice_not_found'; end if;
  if inv.status = 'ready_for_invoice' then
    if inv.source_snapshot is distinct from public.invoice_job_snapshot(inv.job_id) then raise exception 'invoice_source_changed'; end if;
    update public.job_invoices set status = 'invoice_sent', sent_at = now(), sent_by = (select auth.uid()), emailed_at = now(), emailed_to = trim(p_to) where id = p_invoice_id;
  elsif inv.status = 'invoice_sent' then
    update public.job_invoices set emailed_at = now(), emailed_to = trim(p_to) where id = p_invoice_id;
  else
    raise exception 'invoice_not_ready';
  end if;
  insert into public.job_invoice_events(invoice_id, job_id, event_type, event_detail, performed_by)
  values (p_invoice_id, inv.job_id, 'emailed', jsonb_build_object('invoice_number', inv.invoice_number, 'to', trim(p_to)), (select auth.uid()));
end $function$;

-- Same as before, plus: a deposit cannot be cancelled while a final invoice deducts it.
create or replace function public.cancel_job_invoice(p_invoice_id uuid, p_reason text)
 returns void language plpgsql security definer set search_path to ''
as $function$
declare inv public.job_invoices%rowtype;
begin
 if not public.is_owner() then raise exception 'forbidden' using errcode='42501'; end if;
 select * into inv from public.job_invoices where id=p_invoice_id for update;
 if not found then raise exception 'invoice_not_found'; end if;
 if inv.status='cancelled' then return; end if;
 if length(trim(coalesce(p_reason,'')))<3 then raise exception 'cancellation_reason_required'; end if;
 if inv.kind='deposit' and exists (select 1 from public.job_invoices f where f.job_id=inv.job_id and f.kind='final' and f.status in ('ready_for_invoice','needs_review','invoice_sent')) then
   raise exception 'deposit_has_final';
 end if;
 update public.job_invoices set status='cancelled',review_reason=trim(p_reason) where id=p_invoice_id;
 insert into public.job_invoice_events(invoice_id,job_id,event_type,event_detail,performed_by)
 values(p_invoice_id,inv.job_id,'cancelled',jsonb_build_object('reason',trim(p_reason),'invoice_number',inv.invoice_number),(select auth.uid()));
end $function$;

revoke all on function public.create_job_invoice(uuid, text, numeric) from public, anon;
revoke all on function public.record_job_invoice_email(uuid, text) from public, anon;
grant execute on function public.create_job_invoice(uuid, text, numeric) to authenticated;
grant execute on function public.record_job_invoice_email(uuid, text) to authenticated;
