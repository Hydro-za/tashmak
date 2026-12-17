-- This RPC is intentionally SECURITY INVOKER: table RLS policies must still apply
-- to the signed-in caller. Owner access is checked by the function and existing RLS policies.
alter function public.pricing_catalogue_snapshot() security invoker;
revoke all on function public.pricing_catalogue_snapshot() from public, anon, authenticated;
grant execute on function public.pricing_catalogue_snapshot() to authenticated;
