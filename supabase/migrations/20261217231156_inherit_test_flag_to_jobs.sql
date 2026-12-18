create or replace function public.inherit_test_flag_from_quote() returns trigger language plpgsql security definer set search_path to '' as $function$
begin
if new.quote_id is not null then select q.is_test into new.is_test from public.quotes q where q.id=new.quote_id; end if;
return new;
end $function$;
drop trigger if exists jobs_inherit_test_flag_from_quote on public.jobs;
create trigger jobs_inherit_test_flag_from_quote before insert or update of quote_id on public.jobs for each row execute function public.inherit_test_flag_from_quote();