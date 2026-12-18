create or replace function public.normal_data_cleanup_preview()
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
  v_user uuid := auth.uid(); v_owner uuid := 'e90cdcef-3a98-4c10-afd5-eada0129210d';
  v_quotes int; v_jobs int; v_invoices int; v_payments int; v_files int; v_activity int; v_blocked int;
begin
  if v_user is null or v_user <> v_owner then raise exception 'owner_only'; end if;
  select count(*) into v_jobs from public.jobs j where not j.is_test and not exists (select 1 from public.jobs child where child.source_job_id=j.id);
  select count(*) into v_blocked from public.jobs j where not j.is_test and exists (select 1 from public.jobs child where child.source_job_id=j.id);
  select count(*) into v_quotes from public.quotes q where not q.is_test and not exists (select 1 from public.jobs j where j.quote_id=q.id and (j.is_test or exists (select 1 from public.jobs child where child.source_job_id=j.id)));
  select count(*) into v_invoices from public.job_invoices i join public.jobs j on j.id=i.job_id where j.id in (select j2.id from public.jobs j2 where not j2.is_test and not exists (select 1 from public.jobs child where child.source_job_id=j2.id));
  select count(*) into v_payments from public.job_invoice_payments p where p.invoice_id in (select i.id from public.job_invoices i join public.jobs j on j.id=i.job_id where not j.is_test and not exists (select 1 from public.jobs child where child.source_job_id=j.id));
  select count(*) into v_files from public.file_attachments f where f.job_id in (select j.id from public.jobs j where not j.is_test and not exists (select 1 from public.jobs child where child.source_job_id=j.id)) or f.quote_id in (select q.id from public.quotes q where not q.is_test and not exists (select 1 from public.jobs j where j.quote_id=q.id and (j.is_test or exists (select 1 from public.jobs child where child.source_job_id=j.id)))) or f.job_item_id in (select ji.id from public.job_items ji join public.jobs j on j.id=ji.job_id where not j.is_test and not exists (select 1 from public.jobs child where child.source_job_id=j.id));
  select count(*) into v_activity from public.job_activity where job_id in (select j.id from public.jobs j where not j.is_test and not exists (select 1 from public.jobs child where child.source_job_id=j.id)) or quote_id in (select q.id from public.quotes q where not q.is_test and not exists (select 1 from public.jobs j where j.quote_id=q.id and (j.is_test or exists (select 1 from public.jobs child where child.source_job_id=j.id))));
  return jsonb_build_object('quotes',v_quotes,'jobs',v_jobs,'invoices',v_invoices,'payments',v_payments,'files',v_files,'activity',v_activity,'protected_jobs',v_blocked);
end
$function$;

create or replace function public.normal_data_cleanup_execute()
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
  v_user uuid := auth.uid(); v_owner uuid := 'e90cdcef-3a98-4c10-afd5-eada0129210d';
  v_q int := 0; v_j int := 0; v_i int := 0; v_p int := 0; v_f int := 0; v_a int := 0;
begin
  if v_user is null or v_user <> v_owner then raise exception 'owner_only'; end if;
  perform pg_advisory_xact_lock(hashtext('tashmak_normal_data_cleanup'));
  create temporary table _normal_jobs on commit drop as select j.id from public.jobs j where not j.is_test and not exists (select 1 from public.jobs child where child.source_job_id=j.id);
  create temporary table _normal_quotes on commit drop as select q.id from public.quotes q where not q.is_test and not exists (select 1 from public.jobs j where j.quote_id=q.id and (j.is_test or not exists (select 1 from _normal_jobs n where n.id=j.id)));
  create temporary table _normal_invoices on commit drop as select i.id from public.job_invoices i join public.jobs j on j.id=i.job_id where j.id in (select id from _normal_jobs);
  select count(*) into v_i from _normal_invoices;
  select count(*) into v_p from public.job_invoice_payments p where p.invoice_id in (select id from _normal_invoices);
  select count(*) into v_f from public.file_attachments f where f.job_id in (select id from _normal_jobs) or f.quote_id in (select id from _normal_quotes) or f.job_item_id in (select ji.id from public.job_items ji where ji.job_id in (select id from _normal_jobs));
  select count(*) into v_a from public.job_activity where job_id in (select id from _normal_jobs) or quote_id in (select id from _normal_quotes);
  delete from public.job_invoice_payments p where p.invoice_id in (select id from _normal_invoices);
  delete from public.job_invoice_events e where e.invoice_id in (select id from _normal_invoices) or e.job_id in (select id from _normal_jobs);
  update public.job_invoices set supersedes_id=null where id in (select id from _normal_invoices);
  delete from public.job_invoices where id in (select id from _normal_invoices);
  delete from public.file_attachments f where f.job_id in (select id from _normal_jobs) or f.quote_id in (select id from _normal_quotes) or f.job_item_id in (select ji.id from public.job_items ji where ji.job_id in (select id from _normal_jobs));
  delete from public.job_activity where job_id in (select id from _normal_jobs) or quote_id in (select id from _normal_quotes);
  delete from public.job_accounting_completions where job_id in (select id from _normal_jobs);
  delete from public.customer_supplied_items where job_id in (select id from _normal_jobs);
  update public.jobs set quote_id=null, source_job_id=null where id in (select id from _normal_jobs);
  update public.quotes set job_id=null, copied_from=null where id in (select id from _normal_quotes);
  update public.quotes set copied_from=null where copied_from in (select id from _normal_quotes);
  delete from public.jobs where id in (select id from _normal_jobs);
  get diagnostics v_j = row_count;
  delete from public.quotes where id in (select id from _normal_quotes);
  get diagnostics v_q = row_count;
  insert into public.normal_data_cleanup_audit(performed_by,deleted_quotes,deleted_jobs,deleted_invoices,deleted_payments,deleted_attachment_records,deleted_activity) values(v_user,v_q,v_j,v_i,v_p,v_f,v_a);
  return jsonb_build_object('quotes',v_q,'jobs',v_j,'invoices',v_i,'payments',v_p,'files',v_f,'activity',v_a);
end
$function$;