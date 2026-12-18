create or replace function public.activity_immutable()
returns trigger language plpgsql set search_path to ''
as $function$
begin
  if current_setting('app.tashmak_data_cleanup', true) = 'on'
     and auth.uid() = 'e90cdcef-3a98-4c10-afd5-eada0129210d' then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;
  raise exception 'activity_immutable: the activity log cannot be edited or deleted';
end
$function$;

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

create or replace function public.normal_data_cleanup_execute()
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare v_user uuid:=auth.uid(); v_owner uuid:='e90cdcef-3a98-4c10-afd5-eada0129210d'; v_q int:=0; v_j int:=0; v_i int:=0; v_p int:=0; v_f int:=0; v_a int:=0;
begin
 if v_user is null or v_user<>v_owner then raise exception 'owner_only'; end if;
 perform set_config('app.tashmak_data_cleanup','on',true);
 perform pg_advisory_xact_lock(hashtext('tashmak_normal_data_cleanup'));
 create temporary table _normal_jobs on commit drop as select j.id from public.jobs j where not j.is_test and not exists(select 1 from public.jobs child where child.source_job_id=j.id);
 create temporary table _normal_quotes on commit drop as select q.id from public.quotes q where not q.is_test and not exists(select 1 from public.jobs j where j.quote_id=q.id and (j.is_test or not exists(select 1 from _normal_jobs n where n.id=j.id)));
 create temporary table _normal_invoices on commit drop as select i.id from public.job_invoices i join public.jobs j on j.id=i.job_id where j.id in(select id from _normal_jobs);
 select count(*) into v_i from _normal_invoices;
 select count(*) into v_p from public.job_invoice_payments p where p.invoice_id in(select id from _normal_invoices);
 select count(*) into v_f from public.file_attachments f where f.job_id in(select id from _normal_jobs) or f.quote_id in(select id from _normal_quotes) or f.job_item_id in(select ji.id from public.job_items ji where ji.job_id in(select id from _normal_jobs));
 select count(*) into v_a from public.job_activity where job_id in(select id from _normal_jobs) or quote_id in(select id from _normal_quotes);
 delete from public.job_invoice_payments p where p.invoice_id in(select id from _normal_invoices);
 delete from public.job_invoice_events e where e.invoice_id in(select id from _normal_invoices) or e.job_id in(select id from _normal_jobs);
 update public.job_invoices set supersedes_id=null where id in(select id from _normal_invoices);
 delete from public.job_invoices where id in(select id from _normal_invoices);
 delete from public.file_attachments f where f.job_id in(select id from _normal_jobs) or f.quote_id in(select id from _normal_quotes) or f.job_item_id in(select ji.id from public.job_items ji where ji.job_id in(select id from _normal_jobs));
 delete from public.job_activity where job_id in(select id from _normal_jobs) or quote_id in(select id from _normal_quotes);
 delete from public.job_accounting_completions where job_id in(select id from _normal_jobs);
 delete from public.customer_supplied_items where job_id in(select id from _normal_jobs);
 update public.jobs set quote_id=null,source_job_id=null where id in(select id from _normal_jobs);
 update public.quotes set job_id=null,copied_from=null where id in(select id from _normal_quotes);
 update public.quotes set copied_from=null where copied_from in(select id from _normal_quotes);
 delete from public.jobs where id in(select id from _normal_jobs); get diagnostics v_j=row_count;
 delete from public.quotes where id in(select id from _normal_quotes); get diagnostics v_q=row_count;
 insert into public.normal_data_cleanup_audit(performed_by,deleted_quotes,deleted_jobs,deleted_invoices,deleted_payments,deleted_attachment_records,deleted_activity) values(v_user,v_q,v_j,v_i,v_p,v_f,v_a);
 return jsonb_build_object('quotes',v_q,'jobs',v_j,'invoices',v_i,'payments',v_p,'files',v_f,'activity',v_a);
end $function$;