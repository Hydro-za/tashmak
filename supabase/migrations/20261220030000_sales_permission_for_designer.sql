-- New permission 'sales.manage': quotes, invoices, payments, credit notes, products & pricing, and the
-- owner tools around them. Owners still pass every check (has_perm is always true for owners).
-- Employee admin, owner accounts, roles, the settings change log and the main-owner quote delete stay owner-only.

create or replace function public.valid_permissions()
 returns text[]
 language sql
 immutable
 set search_path to ''
as $function$
  select array[
    'jobs.view_all','jobs.manage','jobs.work_design','jobs.work_production',
    'customers.view','customers.manage','employees.view','employees.manage','roles.manage',
    'qc.perform','salary.view','salary.manage','labour.manage','settings.manage',
    'notifications.manage','reports.view','stock.manage','sales.manage'
  ]::text[]
$function$;

-- Swap the owner check for the new permission inside each listed function, keeping the rest of its body as deployed.
do $migration$
declare f regprocedure; def text; nd text;
begin
  foreach f in array array[
    'public.archive_record(text,uuid,boolean)', 'public.cancel_job_invoice(uuid,text)', 'public.create_job_invoice(uuid,text,numeric)',
    'public.create_job_invoice_credit_note(uuid,numeric,numeric,text)', 'public.create_manual_invoice(uuid,jsonb,boolean,numeric,date,text,text)',
    'public.create_manual_invoice_from_calculator(uuid,text,jsonb,jsonb,text,text)', 'public.create_quote_deposit_invoice(uuid,numeric)',
    'public.customer_delete(uuid)', 'public.global_search(text)', 'public.invoice_job_snapshot(uuid)', 'public.invoice_quote_snapshot(uuid)',
    'public.invoice_source_snapshot(uuid,uuid)', 'public.job_action(uuid,text,text,text)', 'public.mark_job_invoice_sent(uuid)',
    'public.owner_invoice_queue()', 'public.pricing_catalogue_snapshot()', 'public.record_job_invoice_email(uuid,text)',
    'public.record_job_invoice_payment(uuid,numeric,text,text,text)', 'public.save_job_invoice(uuid,text,numeric)', 'public.save_quote(jsonb,jsonb)',
    'public.set_quote_status(uuid,text,text)', 'public.start_job(uuid,date,text,boolean,boolean,uuid,uuid[],jsonb,text)',
    'public.stock_calculator_items()', 'public.stock_delete_item(uuid)', 'public.update_job_invoice_details(uuid,text,date,text)',
    'public.void_job_invoice_credit_note(uuid,text)'
  ]::regprocedure[] loop
    def := pg_get_functiondef(f);
    nd := replace(def, 'public.is_owner()', 'public.has_perm(''sales.manage'')');
    if nd = def then raise exception 'no owner check found in %', f; end if;
    execute nd;
  end loop;
end
$migration$;

-- Same swap in the read/write policies of the sales tables.
do $migration$
declare p record; q text; c text; n int := 0;
begin
  for p in select tablename, policyname, qual, with_check from pg_policies where schemaname = 'public' and (tablename, policyname) in (
    ('finishing_options','finishing_options_r'),('finishing_options','finishing_options_i'),('finishing_options','finishing_options_u'),('finishing_options','finishing_options_d'),
    ('labour_types','labour_types_r'),('labour_types','labour_types_i'),('labour_types','labour_types_u'),('labour_types','labour_types_d'),
    ('machines','machines_r'),('machines','machines_i'),('machines','machines_u'),('machines','machines_d'),
    ('materials','materials_r'),('materials','materials_i'),('materials','materials_u'),('materials','materials_d'),
    ('product_categories','product_categories_r'),('product_categories','product_categories_i'),('product_categories','product_categories_u'),('product_categories','product_categories_d'),
    ('products','products_i'),('products','products_u'),('products','products_d'),
    ('pricing_settings','pricing_r'),('pricing_settings','pricing_u'),
    ('quotes','quotes_r'),('quote_items','quote_items_r'),
    ('job_invoices','job_invoices_owner_read'),('job_invoice_events','job_invoice_events_owner_read'),('job_invoice_payments','job_invoice_payments_owner_read'),
    ('job_invoice_credit_notes','job_invoice_credit_notes_owner_read'),
    ('job_accounting_completions','job_accounting_completions_owner_read'),('job_accounting_completions','job_accounting_completions_owner_insert'),('job_accounting_completions','job_accounting_completions_owner_update'),
    ('sage_history','sage_history_owner_read'),('sage_sales_lines','sage_sales_lines_owner_read'),
    ('file_attachments','files_r'),('job_activity','job_activity_r')
  ) loop
    q := replace(p.qual, 'is_owner()', 'has_perm(''sales.manage''::text)');
    c := replace(p.with_check, 'is_owner()', 'has_perm(''sales.manage''::text)');
    if q is not distinct from p.qual and c is not distinct from p.with_check then raise exception 'no owner check found in policy %.%', p.tablename, p.policyname; end if;
    execute format('alter policy %I on public.%I', p.policyname, p.tablename)
      || case when q is not null then format(' using (%s)', q) else '' end
      || case when c is not null then format(' with check (%s)', c) else '' end;
    n := n + 1;
  end loop;
  if n <> 38 then raise exception 'expected 38 policies, changed %', n; end if;
end
$migration$;

-- Designer: everything except managing employees, roles and reports. Salary stays off; tick it in Roles & permissions if wanted.
insert into public.role_permissions(role_id, permission)
select r.id, p from public.roles r, unnest(array[
  'jobs.view_all','jobs.manage','jobs.work_design','jobs.work_production','qc.perform',
  'customers.view','customers.manage','employees.view','labour.manage','settings.manage',
  'notifications.manage','stock.manage','sales.manage'
]) p
where r.name = 'Designer' and r.is_system and not r.is_owner
on conflict do nothing;
