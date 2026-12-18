alter table public.quotes add column if not exists is_test boolean not null default false;
alter table public.jobs add column if not exists is_test boolean not null default false;
create table if not exists public.test_data_cleanup_audit(id bigint generated always as identity primary key,performed_by uuid not null,deleted_quotes integer not null default 0,deleted_jobs integer not null default 0,deleted_invoices integer not null default 0,created_at timestamptz not null default now());
alter table public.test_data_cleanup_audit enable row level security;
create or replace function public.test_data_cleanup_preview() returns jsonb language plpgsql security definer set search_path to '' as $function$
declare v_user uuid:=auth.uid(); v_owner uuid:='e90cdcef-3a98-4c10-afd5-eada0129210d'; v_quotes int; v_jobs int; v_invoices int; v_blocked int;
begin
if v_user is null or v_user<>v_owner then raise exception 'owner_only'; end if;
select count(*) into v_quotes from public.quotes q where q.is_test and not exists(select 1 from public.jobs j where j.quote_id=q.id and not j.is_test);
select count(*) into v_jobs from public.jobs j where j.is_test and not exists(select 1 from public.jobs child where child.source_job_id=j.id and not child.is_test);
select count(*) into v_invoices from public.job_invoices i join public.jobs j on j.id=i.job_id where j.is_test;
select count(*) into v_blocked from public.jobs j where j.is_test and exists(select 1 from public.jobs child where child.source_job_id=j.id and not child.is_test);
return jsonb_build_object('quotes',v_quotes,'jobs',v_jobs,'invoices',v_invoices,'blocked_jobs',v_blocked);
end $function$;
create or replace function public.test_data_cleanup_execute() returns jsonb language plpgsql security definer set search_path to '' as $function$
declare v_user uuid:=auth.uid(); v_owner uuid:='e90cdcef-3a98-4c10-afd5-eada0129210d'; v_q int:=0; v_j int:=0; v_i int:=0;
begin
if v_user is null or v_user<>v_owner then raise exception 'owner_only'; end if;
perform pg_advisory_xact_lock(hashtext('tashmak_test_data_cleanup'));
create temporary table _test_jobs on commit drop as select j.id from public.jobs j where j.is_test and not exists(select 1 from public.jobs child where child.source_job_id=j.id and not child.is_test);
create temporary table _test_quotes on commit drop as select q.id from public.quotes q where q.is_test and not exists(select 1 from public.jobs j where j.quote_id=q.id and not j.is_test);
select count(*) into v_i from public.job_invoices i join _test_jobs j on j.id=i.job_id;
delete from public.job_invoice_payments p using public.job_invoices i,_test_jobs j where p.invoice_id=i.id and i.job_id=j.id;
delete from public.job_invoice_events e using _test_jobs j where e.job_id=j.id;
delete from public.job_invoices i using _test_jobs j where i.job_id=j.id;
delete from public.job_accounting_completions a using _test_jobs j where a.job_id=j.id;
delete from public.job_activity a using _test_jobs j where a.job_id=j.id;
delete from public.job_activity a using _test_quotes q where a.quote_id=q.id and a.job_id is null;
delete from public.file_attachments f using _test_jobs j where f.job_id=j.id;
delete from public.file_attachments f using _test_quotes q where f.quote_id=q.id;
update public.quotes q set job_id=null where q.job_id in(select id from _test_jobs);
update public.jobs j set quote_id=null,source_job_id=null where j.id in(select id from _test_jobs);
delete from public.jobs j using _test_jobs t where j.id=t.id; get diagnostics v_j=row_count;
delete from public.quotes q using _test_quotes t where q.id=t.id; get diagnostics v_q=row_count;
insert into public.test_data_cleanup_audit(performed_by,deleted_quotes,deleted_jobs,deleted_invoices) values(v_user,v_q,v_j,v_i);
return jsonb_build_object('quotes',v_q,'jobs',v_j,'invoices',v_i);
end $function$;
revoke all on function public.test_data_cleanup_preview() from public,anon;
revoke all on function public.test_data_cleanup_execute() from public,anon;
grant execute on function public.test_data_cleanup_preview() to authenticated;
grant execute on function public.test_data_cleanup_execute() to authenticated;