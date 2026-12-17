-- Owner deletes a stock material: the stock item, its movement history, the linked catalogue material
-- and that material's lines inside products. One transaction; refused while a purchase order uses it.
-- The catalogue audit trigger keeps a copy of the deleted material and of each product before the change.
create or replace function public.stock_delete_item(p_item uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare item public.stock_items%rowtype; n_products int := 0;
begin
  if auth.uid() is null or not public.is_owner() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into item from public.stock_items where id = p_item for update;
  if not found then raise exception 'stock_item_not_found'; end if;
  if exists (select 1 from public.purchase_order_items where stock_item_id = p_item) then raise exception 'stock_item_on_purchase_order'; end if;

  delete from public.stock_movements where stock_item_id = p_item;
  delete from public.stock_items where id = p_item;

  update public.products p
     set data = jsonb_set(p.data, '{components}', coalesce((select jsonb_agg(c) from jsonb_array_elements(p.data->'components') c where c->>'materialId' is distinct from item.material_id), '[]'::jsonb))
   where jsonb_typeof(p.data->'components') = 'array'
     and exists (select 1 from jsonb_array_elements(p.data->'components') c where c->>'materialId' = item.material_id);
  get diagnostics n_products = row_count;

  delete from public.materials where id = item.material_id;
  return jsonb_build_object('name', item.name, 'material_id', item.material_id, 'products_updated', n_products);
end $$;

revoke all on function public.stock_delete_item(uuid) from public, anon, authenticated;
grant execute on function public.stock_delete_item(uuid) to authenticated;
