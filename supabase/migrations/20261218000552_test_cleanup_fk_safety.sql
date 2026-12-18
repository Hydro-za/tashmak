create or replace function public.test_data_cleanup_execute()
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare v_user uuid:=auth.uid(); v_owner uuid:='e90cdcef-3a98-4c10-afd5-eada0129210d'; v_q int:=0; v_j int:=0; v_i int:=0;
begin
if v_user is null or v_user<>v_owner then raise exception 'owner_only'; end if;
perform set_config('app.tashmak_data_cleanup','on',true);
perform pg_advisory_xact_lock(hashtext('tashmak_test_data_cleanup'));
create temporary table _test_jobs on commit drop as select j.id from public.jobs j where j.is_test and not exists(select 1 from public.jobs child where child.source_job_id=j.id and not child.is_test);
create temporary table _test_quotes on commit drop as select q.id from public.quotes q where q.is_test and not exists(select 1 from public.jobs j where j.quote_id=q.id and not j.is_test);
create temporary table _test_invoices on commit drop as select i.id from public.job_invoices i join _test_jobs j on j.id=i.job_id;
select count(*) into v_i from _test_invoices;
delete from public.job_invoice_payments p where p.invoice_id in(select id from _test_invoices);
delete from public.job_invoice_events e where e.invoice_id in(select id from _test_invoices) or e.job_id in(select id from _test_jobs);
update public.job_invoices set supersedes_id=null where id in(select id from _test_invoices) or supersedes_id in(select id from _test_invoices);
delete from public.job_invoices where id in(select id from _test_invoices);
delete from public.job_accounting_completions a where a.job_id in(select id from _test_jobs);
delete from public.job_activity a where a.job_id in(select id from _test_jobs);
delete from public.job_activity a where a.quote_id in(select id from _test_quotes) and a.job_id is null;
delete from public.file_attachments f where f.job_id in(select id from _test_jobs) or f.quote_id in(select id from _test_quotes) or f.job_item_id in(select ji.id from public.job_items ji where ji.job_id in(select id from _test_jobs));
update public.quotes set job_id=null where job_id in(select id from _test_jobs);
update public.jobs set quote_id=null,source_job_id=null where id in(select id from _test_jobs);
update public.quotes set copied_from=null where copied_from in(select id from _test_quotes);
delete from public.jobs where id in(select id from _test_jobs); get diagnostics v_j=row_count;
delete from public.quotes where id in(select id from _test_quotes); get diagnostics v_q=row_count;
insert into public.test_data_cleanup_audit(performed_by,deleted_quotes,deleted_jobs,deleted_invoices) values(v_user,v_q,v_j,v_i);
return jsonb_build_object('quotes',v_q,'jobs',v_j,'invoices',v_i);
end $function$;
revoke all on function public.test_data_cleanup_execute() from public,anon;
grant execute on function public.test_data_cleanup_execute() to authenticated;