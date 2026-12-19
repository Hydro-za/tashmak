-- Owner (Damian) only: delete one quote and everything made from it — its jobs (and their copies),
-- invoices, payments, activity and attachment rows — and put back stock those jobs used.
-- One transaction: either all of it goes, or nothing does.
create or replace function public.quote_delete_everything(p_quote uuid)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare v_user uuid:=auth.uid(); v_owner uuid:='e90cdcef-3a98-4c10-afd5-eada0129210d';
  v_j int:=0; v_i int:=0; v_p int:=0; v_s int:=0; v_number text;
begin
 if v_user is null or v_user<>v_owner then raise exception 'owner_only'; end if;
 select number into v_number from public.quotes where id=p_quote for update;
 if not found then raise exception 'quote_not_found'; end if;
 perform set_config('app.tashmak_data_cleanup','on',true); -- lets the owner delete activity rows
 perform set_config('tashmak.quote_edit','on',true);        -- lets accepted quote lines cascade away
 drop table if exists pg_temp._dq_jobs, pg_temp._dq_inv;

 -- jobs from this quote, plus any job copied from them (reprints/reworks), followed down the chain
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

 -- stock: add back what these jobs consumed, then drop those movement lines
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
