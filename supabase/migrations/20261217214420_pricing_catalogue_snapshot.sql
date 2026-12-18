-- Single owner-checked read for the pricing calculator catalogue.
-- Returns existing records and settings together, reducing separate Data API round trips.
create or replace function public.pricing_catalogue_snapshot()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  result jsonb;
begin
  if auth.uid() is null or not public.is_owner() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'products', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'data', p.data) order by p.id)
      from public.products p
    ), '[]'::jsonb),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'data', c.data) order by c.id)
      from public.product_categories c
    ), '[]'::jsonb),
    'materials', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'data', m.data) order by m.id)
      from public.materials m
    ), '[]'::jsonb),
    'machines', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'data', m.data) order by m.id)
      from public.machines m
    ), '[]'::jsonb),
    'labour', coalesce((
      select jsonb_agg(jsonb_build_object('id', l.id, 'data', l.data) order by l.id)
      from public.labour_types l
    ), '[]'::jsonb),
    'finishing', coalesce((
      select jsonb_agg(jsonb_build_object('id', f.id, 'data', f.data) order by f.id)
      from public.finishing_options f
    ), '[]'::jsonb),
    'pricing', coalesce((
      select ps.data from public.pricing_settings ps where ps.id = 1
    ), '{}'::jsonb),
    'system', coalesce((
      select jsonb_agg(jsonb_build_object('key', s.key, 'value', s.value) order by s.key)
      from public.system_settings s
    ), '[]'::jsonb),
    'stock', public.stock_calculator_items()
  ) into result;

  return result;
end
$function$;

revoke all on function public.pricing_catalogue_snapshot() from public, anon, authenticated;
grant execute on function public.pricing_catalogue_snapshot() to authenticated;
