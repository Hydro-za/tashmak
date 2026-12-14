-- Consolidate product SELECT access into one policy.
-- has_perm('stock.manage') already returns true for owners, so this preserves
-- owner and stock-manager access while avoiding duplicate permissive policies.
drop policy if exists products_stock_read on public.products;
drop policy if exists products_r on public.products;
create policy products_r
  on public.products
  for select
  to authenticated
  using ((select public.has_perm('stock.manage')));
