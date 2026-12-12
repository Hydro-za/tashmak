create or replace function public.purchase_order_receive(p_order uuid,p_lines jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
declare me uuid:=auth.uid(); po public.purchase_orders%rowtype; line jsonb; item public.purchase_order_items%rowtype; stock public.stock_items%rowtype; add_qty numeric; received_all boolean;
begin
 if me is null or not (public.is_owner() or public.has_perm('stock.manage')) then raise exception 'forbidden' using errcode='42501'; end if;
 select * into po from public.purchase_orders where id=p_order for update;
 if not found or po.status not in ('ordered','part_received') then raise exception 'purchase_order_not_receivable'; end if;
 if jsonb_typeof(p_lines)<>'array' or jsonb_array_length(p_lines)=0 then raise exception 'invalid_receipt'; end if;
 for line in select * from jsonb_array_elements(p_lines) loop
  select * into item from public.purchase_order_items where id=(line->>'item_id')::uuid and purchase_order_id=p_order for update;
  if not found then raise exception 'purchase_order_item_not_found'; end if;
  add_qty:=coalesce((line->>'quantity')::numeric,0);
  if add_qty<=0 or item.quantity_received+add_qty>item.quantity_ordered then raise exception 'receipt_exceeds_ordered_quantity'; end if;
  select * into stock from public.stock_items where id=item.stock_item_id for update;
  update public.stock_items
    set quantity=quantity+add_qty,supplier=po.supplier,updated_at=now(),updated_by=me
    where id=stock.id returning * into stock;
  update public.purchase_order_items set quantity_received=quantity_received+add_qty where id=item.id;
  insert into public.stock_movements(stock_item_id,movement_type,quantity_change,quantity_after,supplier,reference,note,performed_by)
  values(stock.id,'received',add_qty,stock.quantity,po.supplier,po.number,'Purchase order receipt',me);
 end loop;
 select bool_and(quantity_received=quantity_ordered) into received_all from public.purchase_order_items where purchase_order_id=p_order;
 update public.purchase_orders set status=case when received_all then 'received' else 'part_received' end,updated_at=now() where id=p_order;
 return jsonb_build_object('id',p_order,'status',case when received_all then 'received' else 'part_received' end);
end $$;