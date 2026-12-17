-- Index every foreign key column that had no covering index (Supabase performance advisor: unindexed_foreign_keys).
-- Add-only: no data or behaviour changes. Speeds up joins and lookups such as notifications by job,
-- and deletes/updates on the referenced rows. Skips tables/columns that do not exist (older local databases).
do $$
declare t text; c text; n text;
begin
  for t, c in select * from (values
    ('customer_supplied_items', 'job_item_id'),
    ('customer_supplied_items', 'received_by'),
    ('customers', 'created_by'),
    ('employee_pay', 'updated_by'),
    ('employee_pay_history', 'changed_by'),
    ('employee_recovery', 'updated_by'),
    ('file_attachments', 'customer_id'),
    ('file_attachments', 'job_item_id'),
    ('file_attachments', 'quote_id'),
    ('file_attachments', 'uploaded_by'),
    ('finishing_options', 'updated_by'),
    ('job_accounting_completions', 'completed_by'),
    ('job_activity', 'customer_id'),
    ('job_activity', 'user_id'),
    ('job_assignments', 'assigned_by'),
    ('job_invoice_events', 'job_id'),
    ('job_invoice_events', 'performed_by'),
    ('job_invoice_payments', 'recorded_by'),
    ('job_invoices', 'prepared_by'),
    ('job_invoices', 'quote_id'),
    ('job_invoices', 'sent_by'),
    ('job_invoices', 'supersedes_id'),
    ('job_items', 'quote_item_id'),
    ('job_notes', 'user_id'),
    ('jobs', 'created_by'),
    ('jobs', 'design_completed_by'),
    ('jobs', 'design_started_by'),
    ('jobs', 'fulfilled_by'),
    ('jobs', 'invoice_ready_by'),
    ('jobs', 'production_completed_by'),
    ('jobs', 'production_started_by'),
    ('jobs', 'qc_checked_by'),
    ('jobs', 'source_job_id'),
    ('labour_types', 'updated_by'),
    ('machines', 'updated_by'),
    ('materials', 'updated_by'),
    ('notifications', 'job_id'),
    ('notifications', 'quote_id'),
    ('password_reset_codes', 'user_id'),
    ('pricing_settings', 'updated_by'),
    ('product_categories', 'updated_by'),
    ('products', 'updated_by'),
    ('profile_roles', 'role_id'),
    ('profiles', 'created_by'),
    ('profiles', 'role_id'),
    ('purchase_order_items', 'stock_item_id'),
    ('purchase_orders', 'created_by'),
    ('qc_checks', 'checked_by'),
    ('qc_checks', 'job_item_id'),
    ('quotes', 'accepted_by'),
    ('quotes', 'copied_from'),
    ('quotes', 'created_by'),
    ('quotes', 'declined_by'),
    ('quotes', 'job_id'),
    ('roles', 'created_by'),
    ('stock_items', 'created_by'),
    ('stock_items', 'updated_by'),
    ('stock_movements', 'performed_by'),
    ('system_settings', 'updated_by')
  ) v(t, c) loop
    if to_regclass('public.' || t) is not null
       and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = t and column_name = c) then
      n := left('idx_' || t || '_' || c, 63);
      execute format('create index if not exists %I on public.%I (%I)', n, t, c);
    end if;
  end loop;
end $$;
