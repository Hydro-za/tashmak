-- Route owner/manager broadcast notifications to the authenticated actor only.
-- Notifications addressed directly to assigned designers, production staff and QC staff
-- remain unchanged and continue to be sent to the people responsible for the work.

create or replace function public.notify_owners(
  p_type text, p_title text, p_body text, p_job uuid, p_quote uuid, p_dedupe text
) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
  if me is null then return; end if;
  perform public.notify(me, p_type, p_title, p_body, p_job, p_quote, p_dedupe || ':' || me::text);
end $$;

create or replace function public.notify_managers(
  p_type text, p_title text, p_body text, p_job uuid, p_quote uuid, p_dedupe text
) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
  if me is null then return; end if;
  perform public.notify(me, p_type, p_title, p_body, p_job, p_quote, p_dedupe || ':' || me::text);
end $$;

revoke execute on function public.notify_owners(text, text, text, uuid, uuid, text),
  public.notify_managers(text, text, text, uuid, uuid, text) from public, anon, authenticated;
