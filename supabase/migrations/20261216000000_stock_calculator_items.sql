-- Lightweight owner-only stock lookup for calculator initialization.
-- Avoids loading stock movement history when the Products & Pricing page opens.
create or replace function public.stock_calculator_items()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare result jsonb;
begin
  if auth.uid() is null or not public.is_owner() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select coalesce(
    jsonb_agg(jsonb_build_object(
      'material_id', s.material_id,
      'quantity', s.quantity,
      'minimum_quantity', s.minimum_quantity,
      'unit', s.unit
    )),
    '[]'::jsonb
  )
  into result
  from public.stock_items s
  where s.active;

  return result;
end
$$;

revoke all on function public.stock_calculator_items() from public, anon, authenticated;
grant execute on function public.stock_calculator_items() to authenticated;
