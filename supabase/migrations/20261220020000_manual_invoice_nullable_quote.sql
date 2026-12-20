-- Manual invoices have no quote or job, but quote_id and job_number were still required, so every manual invoice insert failed.
alter table public.job_invoices alter column quote_id drop not null, alter column job_number drop not null;
alter table public.job_invoices add constraint job_invoices_source_check check (
  case when kind = 'manual' then customer_id is not null else quote_id is not null and job_number is not null end
);
-- create_manual_invoice*, create_/void_job_invoice_credit_note log these event types, which the check did not allow.
alter table public.job_invoice_events drop constraint job_invoice_events_event_type_check;
alter table public.job_invoice_events add constraint job_invoice_events_event_type_check check (event_type = any (array['prepared','needs_review','corrected','marked_sent','cancelled','emailed','edited','manual_invoice_created','credit_note_issued','credit_note_voided']));
