-- Direct invoice creation from the product calculator, with an immutable options and price snapshot.
alter table public.job_invoices add column if not exists manual_request_id text;
create unique index if not exists job_invoices_manual_request_id_uidx
  on public.job_invoices(manual_request_id) where manual_request_id is not null;

create or replace function public.create_manual_invoice_from_calculator(
  p_customer_id uuid,
  p_request_id text,
  p_totals jsonb,
  p_items jsonb,
  p_reference text default null,
  p_notes text default null
) returns jsonb
language plpgsql security definer set search_path to ''
as $function$
declare
  me uuid := (select auth.uid());
  cust public.customers%rowtype;
  cfg jsonb;
  line jsonb;
  clean_items jsonb := '[]'::jsonb;
  totals jsonb := p_totals;
  subtotal numeric(14,2);
  vat numeric(14,2);
  total numeric(14,2);
  vat_rate numeric(8,4);
  vat_enabled boolean;
  qty numeric;
  unit_price numeric;
  line_total numeric;
  item_count integer := 0;
  materials numeric(14,2) := 0;
  labour numeric(14,2) := 0;
  v_number text;
  v_due date;
  v_snapshot jsonb;
  new_id uuid;
  clean_reference text := nullif(trim(coalesce(p_reference,'')), '');
  clean_notes text := nullif(trim(coalesce(p_notes,'')), '');
begin
  if me is null or not public.is_owner() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_request_id is null or length(p_request_id) not between 8 and 80 then raise exception 'invalid_request_id'; end if;
  select id, invoice_number into new_id, v_number from public.job_invoices where manual_request_id=p_request_id;
  if found then return jsonb_build_object('id',new_id,'number',v_number,'duplicate',true); end if;
  if p_items is null or pg_column_size(p_items)>900000 or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)<1 or jsonb_array_length(p_items)>50 then raise exception 'invoice_needs_lines'; end if;
  if totals is null or jsonb_typeof(totals)<>'object' then raise exception 'invalid_invoice_totals'; end if;
  begin
    subtotal := (totals->>'subtotal')::numeric;
    vat := (totals->>'vat')::numeric;
    total := (totals->>'total')::numeric;
    vat_rate := coalesce((totals->>'vatRate')::numeric,0);
    vat_enabled := coalesce((totals->>'vatEnabled')::boolean,false);
  exception when others then raise exception 'invalid_invoice_totals'; end;
  if subtotal<0 or vat<0 or total<=0 or total>999999999999.99 or vat_rate<0 or vat_rate>100 or abs(total-subtotal-vat)>0.02 or (not vat_enabled and vat<>0) then raise exception 'invalid_invoice_totals'; end if;
  select * into cust from public.customers where id=p_customer_id and archived_at is null;
  if not found then raise exception 'customer_required'; end if;
  if length(coalesce(clean_reference,''))>160 or length(coalesce(clean_notes,''))>2000 then raise exception 'invalid_invoice_details'; end if;
  select value into cfg from public.system_settings where key='invoices';
  if cfg is null then raise exception 'numbering_not_configured'; end if;

  for line in select value from jsonb_array_elements(p_items) loop
    if length(trim(coalesce(line->>'product_name','')))=0 or length(trim(coalesce(line->>'product_name','')))>240
       or length(coalesce(line->>'description',''))>500 or jsonb_typeof(line->'item')<>'object'
       or jsonb_typeof(line->'item'->'calc')<>'object' or coalesce(line->'item'->'calc'->>'ok','false')<>'true' then
      raise exception 'invalid_invoice_line';
    end if;
    if not exists(select 1 from public.products p where p.id=line->>'product_id' and p.active is true) then raise exception 'invoice_product_unavailable'; end if;
    begin
      qty := (line->>'quantity')::numeric;
      unit_price := (line->>'unit_price')::numeric;
      line_total := (line->>'line_total')::numeric;
    exception when others then raise exception 'invalid_invoice_line'; end;
    if qty is null or qty<=0 or qty>1000000 or unit_price is null or unit_price<0 or unit_price>100000000 or line_total is null or line_total<0 or line_total>999999999999.99 then raise exception 'invalid_invoice_line'; end if;
    materials := materials + coalesce(nullif(line->'item'->'calc'->'groups'->>'material','')::numeric,0);
    labour := labour + coalesce(nullif(line->'item'->'calc'->'groups'->>'labour','')::numeric,0);
    clean_items := clean_items || jsonb_build_array(line);
    item_count := item_count+1;
  end loop;
  v_number := public.next_free_invoice_number();
  v_due := (now() at time zone 'Africa/Johannesburg')::date + greatest(0,coalesce(nullif(cfg->>'dueDays','')::int,7));
  v_snapshot := jsonb_build_object(
    'customer_name',coalesce(nullif(trim(cust.name),''),cust.company),
    'job_number',null,'job_title',clean_reference,'quote_id',null,'quote_number',null,
    'sales_amount',subtotal,'vat_treatment',case when vat_enabled then 'STANDARD VAT @ '||vat_rate||'% ('||case when totals->>'vatMode'='inclusive' then 'inclusive' else 'exclusive' end||')' else 'No VAT' end,
    'vat_amount',vat,'materials_cost',materials,'labour_cost',labour,'invoice_total',total,
    'quote_totals',totals,'items',clean_items,'item_count',item_count,'items_valid',true,'manual_invoice',true,
    'calculator_invoice',true,'reference',clean_reference,'notes',clean_notes
  );
  insert into public.job_invoices(customer_id,manual_request_id,version,invoice_number,status,kind,customer_name,job_description,
    sales_amount,vat_treatment,vat_amount,materials_cost,labour_cost,invoice_total,verified_total,deducted,due_date,
    recipient_email,source_snapshot,prepared_by)
  values(p_customer_id,p_request_id,1,v_number,'ready_for_invoice','manual',coalesce(nullif(trim(cust.name),''),cust.company),
    clean_reference,subtotal,v_snapshot->>'vat_treatment',vat,materials,labour,total,total,0,v_due,cust.email,v_snapshot,me)
  returning id into new_id;
  insert into public.job_invoice_events(invoice_id,job_id,event_type,event_detail,performed_by)
  values(new_id,null,'manual_invoice_created',jsonb_build_object('invoice_number',v_number,'customer_id',p_customer_id,'total',total,'calculator',true),me);
  return jsonb_build_object('id',new_id,'number',v_number,'duplicate',false);
end
$function$;

revoke all on function public.create_manual_invoice_from_calculator(uuid,text,jsonb,jsonb,text,text) from public, anon, authenticated;
grant execute on function public.create_manual_invoice_from_calculator(uuid,text,jsonb,jsonb,text,text) to authenticated;
