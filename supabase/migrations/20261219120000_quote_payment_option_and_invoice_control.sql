-- Quote payment option (deposit % or full payment), a deposit invoice made from an accepted
-- quote before its job exists (moved onto the job at Start job), accepted quotes reopened for
-- changes until an invoice is sent, and editable invoice number / due date / email recipient.
-- Additive only: new nullable columns, job_id becomes nullable for quote-stage deposits, and
-- functions replaced with the same signatures (plus three new ones). No data is changed.

alter table public.quotes
  add column if not exists payment_option text,
  add column if not exists deposit_percent numeric(5,2);
alter table public.quotes drop constraint if exists quotes_payment_option_check;
alter table public.quotes add constraint quotes_payment_option_check check (payment_option is null or payment_option in ('deposit','full'));
alter table public.quotes drop constraint if exists quotes_deposit_percent_check;
alter table public.quotes add constraint quotes_deposit_percent_check check (deposit_percent is null or (deposit_percent >= 1 and deposit_percent <= 99));

alter table public.job_invoices alter column job_id drop not null;
alter table public.job_invoices add column if not exists recipient_email text;
alter table public.job_invoices drop constraint if exists job_invoices_job_or_deposit_check;
alter table public.job_invoices add constraint job_invoices_job_or_deposit_check check (job_id is not null or kind = 'deposit');
alter table public.job_invoice_events alter column job_id drop not null;
alter table public.job_invoice_events drop constraint if exists job_invoice_events_event_type_check;
alter table public.job_invoice_events add constraint job_invoice_events_event_type_check
  check (event_type in ('prepared','needs_review','corrected','marked_sent','cancelled','emailed','edited'));

-- An accepted quote's figures in the same shape as invoice_job_snapshot, with the job fields
-- empty; customer_name matches what start_job will put on the job.
create or replace function public.invoice_quote_snapshot(p_quote_id uuid)
 returns jsonb language plpgsql stable security definer set search_path to ''
as $function$
declare out jsonb;
begin
 if not public.is_owner() then raise exception 'forbidden' using errcode='42501'; end if;
 select jsonb_build_object(
   'job_id',null,'job_number','','job_title','',
   'customer_name',coalesce(nullif(trim(c.name || coalesce(' (' || nullif(c.company,'') || ')','')),''),c.name),
   'quote_id',q.id,'quote_number',q.number,
   'sales_amount',nullif(q.totals->>'revenue','')::numeric,
   'vat_treatment',case when coalesce((q.totals->>'vatEnabled')::boolean,false)
      then upper(coalesce(q.totals->>'vatMode',''))||' VAT @ '||coalesce(q.totals->>'vatRate','')||'%'
      else 'No VAT' end,
   'vat_amount',nullif(q.totals->>'vat','')::numeric,
   'materials_cost',coalesce((select sum(coalesce(nullif(qi.item #>> '{calc,groups,material}','')::numeric,0)) from public.quote_items qi where qi.quote_id=q.id),0),
   'labour_cost',coalesce((select sum(coalesce(nullif(qi.item #>> '{calc,groups,labour}','')::numeric,0)) from public.quote_items qi where qi.quote_id=q.id),0),
   'invoice_total',nullif(q.totals->>'total','')::numeric,
   'quote_totals',q.totals,
   'items',coalesce((select jsonb_agg(jsonb_build_object('product_name',qi.product_name,'category_name',qi.category_name,'profile',qi.profile,'description',qi.description,'quantity',qi.quantity,'unit_price',qi.unit_price,'line_total',qi.line_total,'item',qi.item) order by qi.position) from public.quote_items qi where qi.quote_id=q.id),'[]'::jsonb),
   'item_count',(select count(*) from public.quote_items qi where qi.quote_id=q.id),
   'items_valid',coalesce((select bool_and(coalesce((qi.item #>> '{calc,ok}')::boolean,false) and jsonb_typeof(qi.item #> '{calc,groups}')='object') from public.quote_items qi where qi.quote_id=q.id),false)
 ) into out
 from public.quotes q join public.customers c on c.id=q.customer_id
 where q.id=p_quote_id;
 return out;
end $function$;

-- The figures an invoice must still match: its job's, or its quote's before the job exists.
create or replace function public.invoice_source_snapshot(p_job_id uuid, p_quote_id uuid)
 returns jsonb language plpgsql stable security definer set search_path to ''
as $function$
begin
 if not public.is_owner() then raise exception 'forbidden' using errcode='42501'; end if;
 if p_job_id is not null then return public.invoice_job_snapshot(p_job_id); end if;
 return public.invoice_quote_snapshot(p_quote_id);
end $function$;

-- Next invoice number that no live invoice already uses (a number can be typed in by hand).
create or replace function public.next_free_invoice_number()
 returns text language plpgsql security definer set search_path to ''
as $function$
declare n text; tries int := 0;
begin
 loop
   n := public.next_number('invoice');
   exit when not exists (select 1 from public.job_invoices where lower(trim(invoice_number)) = lower(trim(n)) and status in ('ready_for_invoice','needs_review','invoice_sent'));
   tries := tries + 1;
   if tries > 500 then raise exception 'invoice_number_taken'; end if;
 end loop;
 return n;
end $function$;

-- Same as before, plus: numbers skip ones typed in by hand, and an update keeps the invoice's
-- due date and email recipient as well as its number.
create or replace function public.create_job_invoice(p_job_id uuid, p_kind text, p_percent numeric default null)
 returns uuid language plpgsql security definer set search_path to ''
as $function$
declare
  s jsonb; cfg jsonb; j record; prev public.job_invoices%rowtype; has_prev boolean;
  v_total numeric; v_sales numeric; v_vat numeric; v_amount numeric; v_pct numeric; v_deducted numeric := 0;
  d_sales numeric := 0; d_vat numeric := 0; v_mat numeric := 0; v_lab numeric := 0;
  v_number text; v_version int; new_id uuid; v_due date;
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

  if has_prev and prev.status = 'ready_for_invoice' and prev.source_snapshot = s and prev.verified_total = v_amount and prev.deducted = v_deducted then
    return prev.id;
  end if;

  if has_prev then
    update public.job_invoices set status = 'superseded' where id = prev.id;
    v_number := prev.invoice_number;
    v_due := prev.due_date;
  else
    v_number := public.next_free_invoice_number();
  end if;
  v_due := coalesce(v_due, (now() at time zone 'Africa/Johannesburg')::date + greatest(0, coalesce(nullif(cfg->>'dueDays','')::int, 7)));
  select coalesce(max(version),0) + 1 into v_version from public.job_invoices where job_id = p_job_id;

  insert into public.job_invoices(job_id, quote_id, version, invoice_number, status, kind, customer_name, job_number, job_description, quote_number,
    sales_amount, vat_treatment, vat_amount, materials_cost, labour_cost, invoice_total, verified_total, deducted, deposit_percent, due_date,
    recipient_email, source_snapshot, supersedes_id, prepared_by)
  values (p_job_id, (s->>'quote_id')::uuid, v_version, v_number, 'ready_for_invoice', p_kind, s->>'customer_name', s->>'job_number', nullif(s->>'job_title',''), s->>'quote_number',
    d_sales, s->>'vat_treatment', d_vat, v_mat, v_lab, v_total, v_amount, v_deducted, v_pct, v_due,
    case when has_prev then prev.recipient_email end, s, case when has_prev then prev.id end, (select auth.uid()))
  returning id into new_id;

  insert into public.job_invoice_events(invoice_id, job_id, event_type, event_detail, performed_by)
  values (new_id, p_job_id, case when has_prev then 'corrected' else 'prepared' end,
    jsonb_build_object('kind', p_kind, 'version', v_version, 'invoice_number', v_number, 'verified_total', v_amount, 'status', 'ready_for_invoice'), (select auth.uid()));
  return new_id;
end $function$;

-- Deposit invoice from an accepted quote whose job has not been started yet. Start job moves
-- it onto the job, where the final invoice deducts it as usual.
create or replace function public.create_quote_deposit_invoice(p_quote_id uuid, p_percent numeric default null)
 returns uuid language plpgsql security definer set search_path to ''
as $function$
declare
  s jsonb; cfg jsonb; q public.quotes%rowtype; prev public.job_invoices%rowtype; has_prev boolean;
  v_total numeric; v_sales numeric; v_vat numeric; v_amount numeric; v_pct numeric;
  v_number text; v_version int; new_id uuid; v_due date;
begin
  if not public.is_owner() then raise exception 'forbidden' using errcode='42501'; end if;
  select * into q from public.quotes where id = p_quote_id for update;
  if not found then raise exception 'quote_not_found'; end if;
  if q.job_id is not null then raise exception 'quote_has_job'; end if;
  if q.status <> 'accepted' then raise exception 'quote_not_accepted'; end if;

  s := public.invoice_quote_snapshot(p_quote_id);
  if s is null then raise exception 'invoice_source_missing'; end if;
  v_total := nullif(s->>'invoice_total','')::numeric;
  if v_total is null or v_total <= 0 then raise exception 'invoice_total_missing'; end if;
  if coalesce(s->>'customer_name','') = '' then raise exception 'customer_or_job_missing'; end if;
  if coalesce((s->'quote_totals'->>'errors')::text,'[]') not in ('[]','null') or coalesce((s->>'items_valid')::boolean,false) = false or coalesce((s->>'item_count')::int,0) = 0 then
    raise exception 'invoice_quote_needs_review';
  end if;
  v_sales := coalesce(nullif(s->>'sales_amount','')::numeric, 0);
  v_vat := coalesce(nullif(s->>'vat_amount','')::numeric, 0);
  select value into cfg from public.system_settings where key = 'invoices';
  if cfg is null then raise exception 'numbering_not_configured'; end if;

  select * into prev from public.job_invoices
   where quote_id = p_quote_id and job_id is null and kind = 'deposit' and status in ('ready_for_invoice','needs_review','invoice_sent')
   order by version desc limit 1 for update;
  has_prev := found;
  if has_prev and prev.status = 'invoice_sent' then raise exception 'invoice_already_sent'; end if;

  v_pct := round(coalesce(p_percent, case when has_prev then prev.deposit_percent end, q.deposit_percent, nullif(cfg->>'depositPercent','')::numeric, 50), 2);
  if v_pct <= 0 or v_pct >= 100 then raise exception 'invalid_deposit_percent'; end if;
  v_amount := round(v_total * v_pct / 100, 2);

  if has_prev and prev.status = 'ready_for_invoice' and prev.source_snapshot = s and prev.verified_total = v_amount then
    return prev.id;
  end if;

  if has_prev then
    update public.job_invoices set status = 'superseded' where id = prev.id;
    v_number := prev.invoice_number;
    v_due := prev.due_date;
  else
    v_number := public.next_free_invoice_number();
  end if;
  v_due := coalesce(v_due, (now() at time zone 'Africa/Johannesburg')::date + greatest(0, coalesce(nullif(cfg->>'dueDays','')::int, 7)));
  select coalesce(max(version),0) + 1 into v_version from public.job_invoices where quote_id = p_quote_id and job_id is null;

  insert into public.job_invoices(job_id, quote_id, version, invoice_number, status, kind, customer_name, job_number, job_description, quote_number,
    sales_amount, vat_treatment, vat_amount, materials_cost, labour_cost, invoice_total, verified_total, deducted, deposit_percent, due_date,
    recipient_email, source_snapshot, supersedes_id, prepared_by)
  values (null, p_quote_id, v_version, v_number, 'ready_for_invoice', 'deposit', s->>'customer_name', '', null, s->>'quote_number',
    round(v_sales * v_pct / 100, 2), s->>'vat_treatment', round(v_vat * v_pct / 100, 2), 0, 0, v_total, v_amount, 0, v_pct, v_due,
    case when has_prev then prev.recipient_email end, s, case when has_prev then prev.id end, (select auth.uid()))
  returning id into new_id;

  insert into public.job_invoice_events(invoice_id, job_id, event_type, event_detail, performed_by)
  values (new_id, null, case when has_prev then 'corrected' else 'prepared' end,
    jsonb_build_object('kind', 'deposit', 'version', v_version, 'invoice_number', v_number, 'verified_total', v_amount, 'status', 'ready_for_invoice', 'quote_id', p_quote_id), (select auth.uid()));
  return new_id;
end $function$;

-- Invoice number, due date (both only before it is sent) and the email address it goes to.
create or replace function public.update_job_invoice_details(p_invoice_id uuid, p_number text, p_due date, p_recipient text)
 returns void language plpgsql security definer set search_path to ''
as $function$
declare inv public.job_invoices%rowtype; v_num text; v_due date; v_to text;
begin
  if not public.is_owner() then raise exception 'forbidden' using errcode='42501'; end if;
  select * into inv from public.job_invoices where id = p_invoice_id for update;
  if not found then raise exception 'invoice_not_found'; end if;
  if inv.status not in ('ready_for_invoice','needs_review','invoice_sent') then raise exception 'invoice_not_ready'; end if;
  v_num := trim(coalesce(p_number, inv.invoice_number));
  v_due := coalesce(p_due, inv.due_date);
  v_to := nullif(trim(coalesce(p_recipient, '')), '');
  if v_to is not null and (length(v_to) > 320 or v_to !~ '^[^[:space:]@,;<>"]+@[^[:space:]@,;<>"]+\.[^[:space:]@,;<>"]+$') then raise exception 'invalid_email'; end if;
  if (v_num <> inv.invoice_number or v_due is distinct from inv.due_date) and inv.status = 'invoice_sent' then raise exception 'invoice_already_sent'; end if;
  if length(v_num) < 1 or length(v_num) > 30 then raise exception 'invalid_invoice_number'; end if;
  if lower(v_num) <> lower(trim(inv.invoice_number)) and exists (select 1 from public.job_invoices
      where id <> p_invoice_id and lower(trim(invoice_number)) = lower(v_num) and status in ('ready_for_invoice','needs_review','invoice_sent')) then
    raise exception 'invoice_number_taken';
  end if;
  if v_due is not null and v_due < (inv.prepared_at at time zone 'Africa/Johannesburg')::date then raise exception 'due_before_invoice_date'; end if;
  if v_num = inv.invoice_number and v_due is not distinct from inv.due_date and v_to is not distinct from inv.recipient_email then return; end if;
  update public.job_invoices set invoice_number = v_num, due_date = v_due, recipient_email = v_to where id = p_invoice_id;
  insert into public.job_invoice_events(invoice_id, job_id, event_type, event_detail, performed_by)
  values (p_invoice_id, inv.job_id, 'edited', jsonb_build_object(
    'invoice_number', jsonb_build_object('from', inv.invoice_number, 'to', v_num),
    'due_date', jsonb_build_object('from', inv.due_date, 'to', v_due),
    'recipient_email', jsonb_build_object('from', inv.recipient_email, 'to', v_to)), (select auth.uid()));
end $function$;

-- Same as before; checks the invoice against its job, or its quote before the job exists.
create or replace function public.mark_job_invoice_sent(p_invoice_id uuid)
 returns void language plpgsql security definer set search_path to ''
as $function$
declare inv public.job_invoices%rowtype;
begin
 if not public.is_owner() then raise exception 'forbidden' using errcode='42501'; end if;
 select * into inv from public.job_invoices where id=p_invoice_id for update;
 if not found then raise exception 'invoice_not_found'; end if;
 if inv.status='invoice_sent' then raise exception 'invoice_already_sent'; end if;
 if inv.status<>'ready_for_invoice' then raise exception 'invoice_not_ready'; end if;
 if inv.source_snapshot is distinct from public.invoice_source_snapshot(inv.job_id, inv.quote_id) then raise exception 'invoice_source_changed'; end if;
 update public.job_invoices set status='invoice_sent',sent_at=now(),sent_by=(select auth.uid()) where id=p_invoice_id;
 insert into public.job_invoice_events(invoice_id,job_id,event_type,event_detail,performed_by)
 values(p_invoice_id,inv.job_id,'marked_sent',jsonb_build_object('invoice_number',inv.invoice_number,'confirmed_at',now()),(select auth.uid()));
end $function$;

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
    if inv.source_snapshot is distinct from public.invoice_source_snapshot(inv.job_id, inv.quote_id) then raise exception 'invoice_source_changed'; end if;
    update public.job_invoices set status = 'invoice_sent', sent_at = now(), sent_by = (select auth.uid()), emailed_at = now(), emailed_to = trim(p_to) where id = p_invoice_id;
  elsif inv.status = 'invoice_sent' then
    update public.job_invoices set emailed_at = now(), emailed_to = trim(p_to) where id = p_invoice_id;
  else
    raise exception 'invoice_not_ready';
  end if;
  insert into public.job_invoice_events(invoice_id, job_id, event_type, event_detail, performed_by)
  values (p_invoice_id, inv.job_id, 'emailed', jsonb_build_object('invoice_number', inv.invoice_number, 'to', trim(p_to)), (select auth.uid()));
end $function$;

-- Quote lines of accepted/converted quotes stay frozen, except while save_quote reopens one.
create or replace function public.freeze_quote_items()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
declare qid uuid := coalesce(new.quote_id, old.quote_id); st text;
begin
  select status into st from public.quotes where id = qid;
  if st in ('accepted','converted') and coalesce(current_setting('tashmak.quote_edit', true), '') <> 'on' then
    raise exception 'quote_locked: accepted quotes cannot be changed';
  end if;
  return coalesce(new, old);
end $function$;

-- Same as before, plus: the payment option, accepted/converted quotes can be changed until one
-- of their invoices is sent, and lines are updated in place (by id) so job items keep their link.
create or replace function public.save_quote(p_quote jsonb, p_items jsonb)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare me uuid := (select auth.uid()); q public.quotes%rowtype; qid uuid; num text; it jsonb; pos int := 0;
  cust public.customers%rowtype; req text := nullif(p_quote ->> 'client_request_id', ''); dup public.quotes%rowtype; tot numeric;
  v_opt text := nullif(p_quote ->> 'payment_option', ''); v_pct numeric; kid uuid; used uuid[] := '{}'; reopened boolean := false;
begin
  if not public.is_owner() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'quote_needs_items'; end if;
  select * into cust from public.customers where id = (p_quote ->> 'customer_id')::uuid and archived_at is null;
  if not found then raise exception 'customer_required'; end if;
  tot := coalesce((p_quote -> 'totals' ->> 'total')::numeric, 0);
  if tot < 0 then raise exception 'invalid_total'; end if;
  if v_opt is not null and v_opt not in ('deposit','full') then raise exception 'invalid_payment_option'; end if;
  if v_opt = 'deposit' then
    v_pct := nullif(p_quote ->> 'deposit_percent', '')::numeric;
    if v_pct is null or v_pct < 1 or v_pct > 99 then raise exception 'invalid_deposit_percent'; end if;
  end if;
  qid := nullif(p_quote ->> 'id', '')::uuid;
  if qid is null then
    if req is not null then
      select * into dup from public.quotes where client_request_id = req;
      if found then return jsonb_build_object('id', dup.id, 'number', dup.number, 'version', dup.version, 'duplicate', true); end if;
    end if;
    num := public.next_number('quote');
    insert into public.quotes(number, customer_id, quote_date, valid_until, reference, notes, terms, payment_terms, payment_option, deposit_percent, discount, pricing_snapshot, totals, total, copied_from, client_request_id, created_by)
    values (num, cust.id, coalesce((p_quote ->> 'quote_date')::date, current_date), nullif(p_quote ->> 'valid_until', '')::date, p_quote ->> 'reference', p_quote ->> 'notes', p_quote ->> 'terms', p_quote ->> 'payment_terms',
      v_opt, v_pct, coalesce(p_quote -> 'discount', '{}'::jsonb), p_quote -> 'pricing_snapshot', p_quote -> 'totals', tot, nullif(p_quote ->> 'copied_from', '')::uuid, req, me)
    returning id into qid;
    perform public.log_activity(null, qid, cust.id, 'quote_created', format('Quote %s created by %s', num, public.person_name(me)));
  else
    select * into q from public.quotes where id = qid for update;
    if not found then raise exception 'quote_not_found'; end if;
    if q.status not in ('draft', 'sent') then
      if q.status not in ('accepted', 'converted') then raise exception 'quote_locked'; end if;
      if exists (select 1 from public.job_invoices where quote_id = qid and status = 'invoice_sent') then raise exception 'quote_invoice_sent'; end if;
      if q.job_id is not null and exists (select 1 from public.jobs where id = q.job_id and status in ('job_done', 'cancelled')) then raise exception 'quote_locked'; end if;
      reopened := true;
    end if;
    if p_quote ? 'expected_version' and (p_quote ->> 'expected_version')::int <> q.version then raise exception 'version_conflict'; end if;
    update public.quotes set customer_id = case when q.job_id is not null then customer_id else cust.id end, quote_date = coalesce((p_quote ->> 'quote_date')::date, quote_date), valid_until = nullif(p_quote ->> 'valid_until', '')::date,
      reference = p_quote ->> 'reference', notes = p_quote ->> 'notes', terms = p_quote ->> 'terms', payment_terms = p_quote ->> 'payment_terms',
      payment_option = case when p_quote ? 'payment_option' then v_opt else payment_option end,
      deposit_percent = case when p_quote ? 'payment_option' then v_pct else deposit_percent end,
      discount = coalesce(p_quote -> 'discount', '{}'::jsonb), pricing_snapshot = p_quote -> 'pricing_snapshot', totals = p_quote -> 'totals', total = tot, version = version + 1
    where id = qid returning number into num;
    perform set_config('tashmak.quote_edit', 'on', true);
    -- move existing lines out of the way of the (quote_id, position) key, drop the removed ones
    update public.quote_items set position = position + 1000000 where quote_id = qid;
    delete from public.quote_items where quote_id = qid and id not in (
      select (x ->> 'quote_item_id')::uuid from jsonb_array_elements(p_items) x where nullif(x ->> 'quote_item_id', '') is not null);
    perform public.log_activity(q.job_id, qid, cust.id, 'quote_edited', format(case when reopened then 'Quote %s changed after acceptance by %s' else 'Quote %s edited by %s' end, num, public.person_name(me)));
  end if;
  for it in select * from jsonb_array_elements(p_items) loop
    pos := pos + 1;
    kid := nullif(it ->> 'quote_item_id', '')::uuid;
    if kid is not null and not (kid = any(used)) and exists (select 1 from public.quote_items where id = kid and quote_id = qid) then
      update public.quote_items set position = pos, product_id = it ->> 'product_id', product_name = it ->> 'product_name', category_name = it ->> 'category_name', profile = it ->> 'profile',
        description = it ->> 'description', quantity = (it ->> 'quantity')::numeric, unit_price = (it ->> 'unit_price')::numeric, line_total = (it ->> 'line_total')::numeric, item = it -> 'item'
      where id = kid;
      used := used || kid;
    else
      insert into public.quote_items(quote_id, position, product_id, product_name, category_name, profile, description, quantity, unit_price, line_total, item)
      values (qid, pos, it ->> 'product_id', it ->> 'product_name', it ->> 'category_name', it ->> 'profile', it ->> 'description',
        (it ->> 'quantity')::numeric, (it ->> 'unit_price')::numeric, (it ->> 'line_total')::numeric, it -> 'item');
    end if;
  end loop;
  perform set_config('tashmak.quote_edit', '', true);
  return jsonb_build_object('id', qid, 'number', num, 'version', (select version from public.quotes where id = qid), 'reopened', reopened);
end $function$;

-- Same as before, plus: an accepted quote with a live invoice cannot be cancelled.
create or replace function public.set_quote_status(p_quote uuid, p_status text, p_note text default null)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare q public.quotes%rowtype; me uuid := (select auth.uid()); allowed boolean; lbl text;
begin
  if not public.is_owner() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into q from public.quotes where id = p_quote for update;
  if not found then raise exception 'quote_not_found'; end if;
  if q.status = p_status then return jsonb_build_object('ok', true, 'noop', true, 'status', q.status); end if;
  allowed := case q.status
    when 'draft' then p_status in ('sent', 'accepted', 'declined', 'cancelled')
    when 'sent' then p_status in ('draft', 'accepted', 'declined', 'cancelled')
    when 'accepted' then p_status = 'cancelled' and q.job_id is null
    when 'declined' then p_status = 'draft'
    when 'cancelled' then p_status = 'draft'
    else false end;
  if not allowed then raise exception 'invalid_transition: % to %', q.status, p_status; end if;
  if p_status = 'cancelled' and exists (select 1 from public.job_invoices where quote_id = p_quote and status in ('ready_for_invoice','needs_review','invoice_sent')) then
    raise exception 'quote_has_invoice';
  end if;
  update public.quotes set status = p_status, version = version + 1,
    sent_at = case when p_status = 'sent' then now() else sent_at end,
    accepted_by = case p_status when 'accepted' then me when 'draft' then null else accepted_by end,
    accepted_at = case p_status when 'accepted' then now() when 'draft' then null else accepted_at end,
    declined_by = case p_status when 'declined' then me when 'draft' then null else declined_by end,
    declined_at = case p_status when 'declined' then now() when 'draft' then null else declined_at end
  where id = p_quote;
  lbl := initcap(p_status);
  perform public.log_activity(null, p_quote, q.customer_id, 'quote_' || p_status, format('Quote %s marked %s by %s', q.number, lbl, public.person_name(me)), p_note);
  if p_status = 'accepted' then
    perform public.notify_owners('quote_accepted', format('Quote %s accepted', q.number), 'Ready to start the job.', null, p_quote, 'quote:' || p_quote::text || ':accepted');
  end if;
  return jsonb_build_object('ok', true, 'status', p_status);
end $function$;

-- Same as before, plus: deposit invoices made from the quote move onto the new job.
create or replace function public.start_job(p_quote uuid, p_due date, p_priority text, p_design_required boolean, p_design_approval boolean, p_designer uuid, p_production uuid[], p_items jsonb, p_instructions text default null)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare q public.quotes%rowtype; me uuid := (select auth.uid()); jid uuid; jnum text; cust public.customers%rowtype; it jsonb; pos int := 0; u uuid; dup public.jobs%rowtype;
begin
  if not public.is_owner() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into q from public.quotes where id = p_quote for update;
  if not found then raise exception 'quote_not_found'; end if;
  select * into dup from public.jobs where quote_id = p_quote;
  if found then return jsonb_build_object('id', dup.id, 'number', dup.number, 'duplicate', true); end if;
  if q.status <> 'accepted' then raise exception 'quote_not_accepted'; end if;
  if p_priority not in ('low', 'normal', 'high', 'urgent') then raise exception 'invalid_priority'; end if;
  if p_due is not null and p_due < (now() at time zone 'Africa/Johannesburg')::date then raise exception 'due_date_in_past'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'job_needs_items'; end if;
  if p_design_required then
    if p_designer is null or not public.user_can_stage(p_designer, 'design') then raise exception 'designer_required'; end if;
  elsif coalesce(array_length(p_production, 1), 0) = 0 then
    raise exception 'production_employee_required';
  end if;
  foreach u in array coalesce(p_production, '{}'::uuid[]) loop
    if not public.user_can_stage(u, 'production') then raise exception 'invalid_production_employee'; end if;
  end loop;
  select * into cust from public.customers where id = q.customer_id;
  jnum := public.next_number('job');
  insert into public.jobs(number, customer_id, customer_name, quote_id, status, priority, due_date, design_required, design_approval_required, instructions, created_by)
  values (jnum, q.customer_id, cust.name || coalesce(' (' || nullif(cust.company, '') || ')', ''), p_quote, case when p_design_required then 'design' else 'queued' end, p_priority, p_due,
    coalesce(p_design_required, false), coalesce(p_design_approval, false) and coalesce(p_design_required, false), nullif(trim(coalesce(p_instructions, '')), ''), me)
  returning id into jid;
  for it in select * from jsonb_array_elements(p_items) loop
    if not exists (select 1 from public.quote_items where id = (it ->> 'quote_item_id')::uuid and quote_id = p_quote) then raise exception 'invalid_item'; end if;
    pos := pos + 1;
    insert into public.job_items(job_id, position, quote_item_id, product_name, category_name, profile, qty_ordered, spec, instructions, requires_qc, stock_usage)
    values (jid, pos, (it ->> 'quote_item_id')::uuid, it ->> 'product_name', it ->> 'category_name', it ->> 'profile', (it ->> 'qty_ordered')::numeric,
      coalesce(it -> 'spec', '[]'::jsonb), it ->> 'instructions', coalesce((it ->> 'requires_qc')::boolean, false), coalesce(it -> 'stock_usage', '[]'::jsonb));
  end loop;
  if p_design_required then insert into public.job_assignments(job_id, user_id, stage, assigned_by) values (jid, p_designer, 'design', me); end if;
  foreach u in array coalesce(p_production, '{}'::uuid[]) loop
    insert into public.job_assignments(job_id, user_id, stage, assigned_by) values (jid, u, 'production', me);
  end loop;
  update public.quotes set status = 'converted', job_id = jid, version = version + 1 where id = p_quote;
  -- the job snapshot of the same quote differs only in these job fields
  update public.job_invoices set job_id = jid, job_number = jnum, job_description = (select nullif(title, '') from public.jobs where id = jid),
    source_snapshot = source_snapshot || jsonb_build_object('job_id', jid, 'job_number', jnum, 'job_title', (select coalesce(title, '') from public.jobs where id = jid))
  where quote_id = p_quote and job_id is null;
  update public.job_invoice_events e set job_id = jid from public.job_invoices i where e.invoice_id = i.id and i.job_id = jid and e.job_id is null;
  perform public.log_activity(jid, p_quote, q.customer_id, 'job_created', format('Job %s created from quote %s by %s', jnum, q.number, public.person_name(me)));
  perform public.log_activity(null, p_quote, q.customer_id, 'quote_converted', format('Quote %s converted to job %s', q.number, jnum));
  if p_design_required then
    perform public.log_activity(jid, p_quote, q.customer_id, 'assigned', format('Job %s assigned to %s for design', jnum, public.person_name(p_designer)));
    perform public.notify(p_designer, 'assigned', format('New job %s to design', jnum), cust.name, jid, null, 'assign:' || jid::text || ':design:' || p_designer::text);
  end if;
  foreach u in array coalesce(p_production, '{}'::uuid[]) loop
    perform public.log_activity(jid, p_quote, q.customer_id, 'assigned', format('Job %s assigned to %s for production', jnum, public.person_name(u)));
    perform public.notify(u, 'assigned', format('New job %s for production', jnum), cust.name, jid, null, 'assign:' || jid::text || ':production:' || u::text);
  end loop;
  perform public.notify_managers('new_job', format('Job %s created', jnum), cust.name, jid, p_quote, 'job:' || jid::text || ':created');
  return jsonb_build_object('id', jid, 'number', jnum);
end $function$;

revoke all on function public.invoice_quote_snapshot(uuid) from public, anon;
revoke all on function public.invoice_source_snapshot(uuid, uuid) from public, anon;
revoke all on function public.next_free_invoice_number() from public, anon, authenticated;
revoke all on function public.create_quote_deposit_invoice(uuid, numeric) from public, anon;
revoke all on function public.update_job_invoice_details(uuid, text, date, text) from public, anon;
grant execute on function public.invoice_quote_snapshot(uuid) to authenticated;
grant execute on function public.invoice_source_snapshot(uuid, uuid) to authenticated;
grant execute on function public.create_quote_deposit_invoice(uuid, numeric) to authenticated;
grant execute on function public.update_job_invoice_details(uuid, text, date, text) to authenticated;
