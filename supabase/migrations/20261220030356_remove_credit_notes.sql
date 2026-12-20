-- Credit notes are removed from the app. No credit notes existed in production when this ran.
-- Payments now settle an invoice on their own; quote delete no longer checks credit notes.
create or replace function public.record_job_invoice_payment(
  p_invoice_id uuid,
  p_amount numeric,
  p_method text,
  p_reference text default null,
  p_note text default null
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  me uuid := (select auth.uid());
  invoice_row public.job_invoices%rowtype;
  paid_before numeric(14,2);
  paid_after numeric(14,2);
  balance_after numeric(14,2);
  payment_id uuid;
  amount_to_pay numeric(14,2);
begin
  if me is null or not public.has_perm('sales.manage') then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'invalid_payment_amount'; end if;
  if p_method not in ('cash','eft','card','other') then raise exception 'invalid_payment_method'; end if;

  select * into invoice_row from public.job_invoices where id = p_invoice_id for update;
  if not found then raise exception 'invoice_not_found'; end if;
  if invoice_row.status <> 'invoice_sent' then raise exception 'invoice_not_sent_for_payment'; end if;

  amount_to_pay := round(p_amount, 2);
  if amount_to_pay <= 0 then raise exception 'invalid_payment_amount'; end if;
  select coalesce(sum(amount), 0)::numeric(14,2) into paid_before
    from public.job_invoice_payments where invoice_id = p_invoice_id;

  if paid_before + amount_to_pay > invoice_row.verified_total + 0.01 then
    raise exception 'payment_exceeds_invoice_balance';
  end if;

  insert into public.job_invoice_payments(invoice_id, amount, method, reference, note, recorded_by)
    values(p_invoice_id, amount_to_pay, p_method, nullif(trim(coalesce(p_reference, '')), ''), nullif(trim(coalesce(p_note, '')), ''), me)
    returning id into payment_id;

  paid_after := paid_before + amount_to_pay;
  balance_after := greatest(invoice_row.verified_total - paid_after, 0);

  return jsonb_build_object(
    'payment_id', payment_id,
    'paid_total', paid_after,
    'balance', balance_after,
    'payment_status', case when balance_after <= 0.01 then 'paid' when paid_after > 0 then 'partially_paid' else 'unpaid' end
  );
end
$function$;


create or replace function public.quote_delete_everything(p_quote uuid)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare v_user uuid:=auth.uid(); v_owner uuid:='e90cdcef-3a98-4c10-afd5-eada0129210d';
  v_j int:=0; v_i int:=0; v_p int:=0; v_s int:=0; v_number text;
begin
 if v_user is null or v_user<>v_owner then raise exception 'owner_only'; end if;
 select number into v_number from public.quotes where id=p_quote for update;
 if not found then raise exception 'quote_not_found'; end if;
 perform set_config('app.tashmak_data_cleanup','on',true);
 perform set_config('tashmak.quote_edit','on',true);
 drop table if exists pg_temp._dq_jobs, pg_temp._dq_inv;

 create temporary table _dq_jobs on commit drop as
  with recursive t(id) as (
   select j.id from public.jobs j where j.quote_id=p_quote
   union select q.job_id from public.quotes q where q.id=p_quote and q.job_id is not null
   union select c.id from public.jobs c join t on c.source_job_id=t.id
  ) select distinct id from t;
 create temporary table _dq_inv on commit drop as
  select i.id from public.job_invoices i where i.quote_id=p_quote or i.job_id in(select id from _dq_jobs);

 select count(*) into v_j from _dq_jobs;
 select count(*) into v_i from _dq_inv;
 select count(*) into v_p from public.job_invoice_payments where invoice_id in(select id from _dq_inv);

 update public.stock_items s set quantity=s.quantity+u.used, updated_at=now(), updated_by=v_user
  from (select m.stock_item_id, sum(-m.quantity_change) used from public.stock_movements m
        join _dq_jobs j on m.reference like 'job:'||j.id::text||':%'
        where m.movement_type='consumption' group by m.stock_item_id) u
  where s.id=u.stock_item_id;
 delete from public.stock_movements m using _dq_jobs j
  where m.movement_type='consumption' and m.reference like 'job:'||j.id::text||':%';
 get diagnostics v_s=row_count;

 delete from public.job_invoice_payments where invoice_id in(select id from _dq_inv);
 delete from public.job_invoice_events where invoice_id in(select id from _dq_inv) or job_id in(select id from _dq_jobs);
 update public.job_invoices set supersedes_id=null where id in(select id from _dq_inv) or supersedes_id in(select id from _dq_inv);
 delete from public.job_invoices where id in(select id from _dq_inv);
 delete from public.job_accounting_completions where job_id in(select id from _dq_jobs);
 delete from public.job_activity where job_id in(select id from _dq_jobs) or quote_id=p_quote;
 delete from public.file_attachments where job_id in(select id from _dq_jobs) or quote_id=p_quote
  or job_item_id in(select ji.id from public.job_items ji where ji.job_id in(select id from _dq_jobs));
 update public.quotes set job_id=null where job_id in(select id from _dq_jobs);
 update public.quotes set copied_from=null where copied_from=p_quote;
 update public.jobs set quote_id=null, source_job_id=null where id in(select id from _dq_jobs);
 delete from public.jobs where id in(select id from _dq_jobs);
 delete from public.quotes where id=p_quote;

 return jsonb_build_object('quote',v_number,'jobs',v_j,'invoices',v_i,'payments',v_p,'stock_lines',v_s);
end $function$;
revoke all on function public.quote_delete_everything(uuid) from public, anon;
grant execute on function public.quote_delete_everything(uuid) to authenticated;


drop function if exists public.create_job_invoice_credit_note(uuid,numeric,numeric,text);
drop function if exists public.void_job_invoice_credit_note(uuid,text);
drop table if exists public.job_invoice_credit_notes;

delete from public.job_invoice_events where event_type in ('credit_note_issued','credit_note_voided');
alter table public.job_invoice_events drop constraint if exists job_invoice_events_event_type_check;
alter table public.job_invoice_events add constraint job_invoice_events_event_type_check check (event_type = any (array['prepared','needs_review','corrected','marked_sent','cancelled','emailed','edited','manual_invoice_created']));
