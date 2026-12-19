-- Direct owner-created invoices that do not require a quote, job, or production workflow.
alter table public.job_invoices add column if not exists customer_id uuid references public.customers(id) on delete restrict;
alter table public.job_invoices drop constraint if exists job_invoices_kind_check;
alter table public.job_invoices add constraint job_invoices_kind_check check (kind = any(array['deposit','final','manual']::text[]));
alter table public.job_invoices drop constraint if exists job_invoices_job_or_deposit_check;
alter table public.job_invoices add constraint job_invoices_job_or_deposit_check check (job_id is not null or kind in ('deposit','manual'));

create index if not exists job_invoices_customer_idx on public.job_invoices(customer_id, prepared_at desc) where customer_id is not null;

create or replace function public.create_manual_invoice(
  p_customer_id uuid,
  p_lines jsonb,
  p_vat_enabled boolean,
  p_vat_rate numeric,
  p_due_date date default null,
  p_reference text default null,
  p_notes text default null
) returns uuid
language plpgsql security definer set search_path to ''
as $function$
declare
  me uuid := (select auth.uid());
  cust public.customers%rowtype;
  cfg jsonb;
  line jsonb;
  clean_lines jsonb := '[]'::jsonb;
  subtotal numeric(14,2) := 0;
  vat numeric(14,2) := 0;
  total numeric(14,2) := 0;
  qty numeric;
  unit_price numeric;
  line_total numeric;
  item_count integer := 0;
  v_number text;
  v_due date;
  v_snapshot jsonb;
  new_id uuid;
  clean_reference text := nullif(trim(coalesce(p_reference,'')), '');
  clean_notes text := nullif(trim(coalesce(p_notes,'')), '');
begin
  if me is null or not public.is_owner() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_lines is null or pg_column_size(p_lines) > 900000 or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) < 1 or jsonb_array_length(p_lines) > 50 then
    raise exception 'invoice_needs_lines';
  end if;
  if p_vat_enabled is null or p_vat_rate is null or p_vat_rate < 0 or p_vat_rate > 100 or (not p_vat_enabled and p_vat_rate <> 0) then
    raise exception 'invalid_vat_rate';
  end if;
  select * into cust from public.customers where id=p_customer_id and archived_at is null;
  if not found then raise exception 'customer_required'; end if;
  if length(coalesce(clean_reference,'')) > 160 or length(coalesce(clean_notes,'')) > 2000 then raise exception 'invalid_invoice_details'; end if;
  select value into cfg from public.system_settings where key='invoices';
  if cfg is null then raise exception 'numbering_not_configured'; end if;

  for line in select value from jsonb_array_elements(p_lines) loop
    if length(trim(coalesce(line->>'description',''))) not between 1 and 240 or length(coalesce(line->>'details','')) > 500 then raise exception 'invalid_invoice_line'; end if;
    begin
      qty := (line->>'quantity')::numeric;
      unit_price := (line->>'unit_price')::numeric;
    exception when others then raise exception 'invalid_invoice_line'; end;
    if qty <= 0 or qty > 1000000 or unit_price < 0 or unit_price > 100000000 then raise exception 'invalid_invoice_line'; end if;
    line_total := round(qty * unit_price, 2);
    subtotal := subtotal + line_total;
    item_count := item_count + 1;
    clean_lines := clean_lines || jsonb_build_array(jsonb_build_object(
      'product_name', trim(line->>'description'),
      'description', nullif(trim(coalesce(line->>'details','')), ''),
      'quantity', qty, 'unit_price', unit_price, 'line_total', line_total,
      'item', jsonb_build_object('calc', jsonb_build_object('ok', true, 'productSubtotal', line_total, 'groups', jsonb_build_object()))
    ));
  end loop;
  subtotal := round(subtotal,2);
  if subtotal <= 0 then raise exception 'invoice_total_missing'; end if;
  vat := case when p_vat_enabled then round(subtotal * p_vat_rate / 100, 2) else 0 end;
  total := subtotal + vat;
  v_number := public.next_free_invoice_number();
  v_due := coalesce(p_due_date, (now() at time zone 'Africa/Johannesburg')::date + greatest(0, coalesce(nullif(cfg->>'dueDays','')::int,7)));
  if v_due < (now() at time zone 'Africa/Johannesburg')::date then raise exception 'due_before_invoice_date'; end if;

  v_snapshot := jsonb_build_object(
    'customer_name', coalesce(nullif(trim(cust.name),''), cust.company),
    'job_number', null, 'job_title', clean_reference, 'quote_id', null, 'quote_number', null,
    'sales_amount', subtotal, 'vat_treatment', case when p_vat_enabled then 'STANDARD VAT @ '||p_vat_rate||'%' else 'No VAT' end,
    'vat_amount', vat, 'materials_cost', 0, 'labour_cost', 0, 'invoice_total', total,
    'quote_totals', jsonb_build_object('gross',subtotal,'subtotal',subtotal,'vat',vat,'vatEnabled',p_vat_enabled,'vatRate',p_vat_rate,'total',total,'lineDiscounts',0,'quoteDiscount',0,'minOrderAdjustment',0),
    'items', clean_lines, 'item_count', item_count, 'items_valid', true, 'manual_invoice', true,
    'reference', clean_reference, 'notes', clean_notes
  );

  insert into public.job_invoices(customer_id,version,invoice_number,status,kind,customer_name,job_description,
    sales_amount,vat_treatment,vat_amount,materials_cost,labour_cost,invoice_total,verified_total,deducted,due_date,
    recipient_email,source_snapshot,prepared_by)
  values(p_customer_id,1,v_number,'ready_for_invoice','manual',coalesce(nullif(trim(cust.name),''),cust.company),
    clean_reference,subtotal,v_snapshot->>'vat_treatment',vat,0,0,total,total,0,v_due,cust.email,v_snapshot,me)
  returning id into new_id;

  insert into public.job_invoice_events(invoice_id,job_id,event_type,event_detail,performed_by)
  values(new_id,null,'manual_invoice_created',jsonb_build_object('invoice_number',v_number,'customer_id',p_customer_id,'total',total),me);
  return new_id;
end
$function$;

revoke all on function public.create_manual_invoice(uuid,jsonb,boolean,numeric,date,text,text) from public, anon, authenticated;
grant execute on function public.create_manual_invoice(uuid,jsonb,boolean,numeric,date,text,text) to authenticated;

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
 if inv.kind <> 'manual' and inv.source_snapshot is distinct from public.invoice_source_snapshot(inv.job_id,inv.quote_id) then raise exception 'invoice_source_changed'; end if;
 update public.job_invoices set status='invoice_sent',sent_at=now(),sent_by=(select auth.uid()) where id=p_invoice_id;
 insert into public.job_invoice_events(invoice_id,job_id,event_type,event_detail,performed_by)
 values(p_invoice_id,inv.job_id,'marked_sent',jsonb_build_object('invoice_number',inv.invoice_number,'confirmed_at',now()),(select auth.uid()));
end
$function$;

create or replace function public.record_job_invoice_email(p_invoice_id uuid,p_to text)
 returns void language plpgsql security definer set search_path to ''
as $function$
declare inv public.job_invoices%rowtype;
begin
 if not public.is_owner() then raise exception 'forbidden' using errcode='42501'; end if;
 if length(trim(coalesce(p_to,''))) not between 3 and 320 then raise exception 'invalid_email'; end if;
 select * into inv from public.job_invoices where id=p_invoice_id for update;
 if not found then raise exception 'invoice_not_found'; end if;
 if inv.status='ready_for_invoice' then
   if inv.kind <> 'manual' and inv.source_snapshot is distinct from public.invoice_source_snapshot(inv.job_id,inv.quote_id) then raise exception 'invoice_source_changed'; end if;
   update public.job_invoices set status='invoice_sent',sent_at=now(),sent_by=(select auth.uid()),emailed_at=now(),emailed_to=trim(p_to) where id=p_invoice_id;
 elsif inv.status='invoice_sent' then
   update public.job_invoices set emailed_at=now(),emailed_to=trim(p_to) where id=p_invoice_id;
 else raise exception 'invoice_not_ready';
 end if;
 insert into public.job_invoice_events(invoice_id,job_id,event_type,event_detail,performed_by)
 values(p_invoice_id,inv.job_id,'emailed',jsonb_build_object('invoice_number',inv.invoice_number,'to',trim(p_to)),(select auth.uid()));
end
$function$;
