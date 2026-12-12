create or replace function public.purchase_order_create(p_supplier text,p_expected_date date,p_notes text,p_items jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
declare me uuid:=auth.uid(); po_id uuid; po_number text; total_cost numeric(14,2); line jsonb; stock_row public.stock_items%rowtype;
begin
 if me is null or not (public.is_owner() or public.has_perm('stock.manage')) then raise exception 'forbidden' using errcode='42501'; end if;
 if length(trim(coalesce(p_supplier,''))) not between 1 and 160 then raise exception 'invalid_supplier'; end if;
 if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 or jsonb_array_length(p_items)>100 then raise exception 'invalid_items'; end if;
 po_number := 'PO-' || to_char(now(),'YYMM') || '-' || lpad(nextval('public.purchase_order_number_seq')::text,5,'0');
 insert into public.purchase_orders(number,supplier,expected_date,notes,created_by) values(po_number,trim(p_supplier),p_expected_date,nullif(trim(coalesce(p_notes,'')),''),me) returning id into po_id;
 for line in select * from jsonb_array_elements(p_items) loop
  select * into stock_row from public.stock_items where id=(line->>'stock_item_id')::uuid and active for share;
  if not found then raise exception 'stock_item_not_found'; end if;
  if coalesce((line->>'quantity')::numeric,0)<=0 or coalesce((line->>'unit_cost')::numeric,0)<0 then raise exception 'invalid_line_values'; end if;
  insert into public.purchase_order_items(purchase_order_id,stock_item_id,item_name,unit,quantity_ordered,unit_cost)
  values(po_id,stock_row.id,stock_row.name,stock_row.unit,(line->>'quantity')::numeric,coalesce((line->>'unit_cost')::numeric,0));
 end loop;
 -- Sum the persisted generated line totals so quantity and currency rounding
 -- are identical in the order header and its displayed line items.
 select coalesce(sum(line_total),0) into total_cost
 from public.purchase_order_items where purchase_order_id=po_id;
 update public.purchase_orders set total=total_cost where id=po_id;
 return jsonb_build_object('id',po_id,'number',po_number);
end $$;