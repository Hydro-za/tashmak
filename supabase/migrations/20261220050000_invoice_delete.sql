-- Main owner only: delete an invoice for good (this version, the older versions it replaced, their payments and history).
-- Deleting a job's final invoice puts a finished job back to "ready for invoice" (the reopen trigger clears its accounting tick).
-- Invoice numbers are never reused.
create or replace function public.invoice_delete(p_invoice uuid)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare v_user uuid := auth.uid(); v_owner uuid := 'e90cdcef-3a98-4c10-afd5-eada0129210d';
  inv public.job_invoices%rowtype; v_ids uuid[]; v_p int := 0; v_reopened int := 0;
begin
  if v_user is null or v_user <> v_owner then raise exception 'owner_only'; end if;
  select * into inv from public.job_invoices where id = p_invoice for update;
  if not found then raise exception 'invoice_not_found'; end if;

  with recursive c(id) as (
    select p_invoice
    union select i.supersedes_id from public.job_invoices i join c on i.id = c.id where i.supersedes_id is not null
  ) select array_agg(id) into v_ids from c;

  select count(*) into v_p from public.job_invoice_payments where invoice_id = any(v_ids);
  update public.job_invoices set supersedes_id = null where supersedes_id = any(v_ids) or id = any(v_ids);
  delete from public.job_invoice_payments where invoice_id = any(v_ids);
  delete from public.job_invoice_events where invoice_id = any(v_ids);
  delete from public.job_invoices where id = any(v_ids);

  if coalesce(inv.kind, 'final') = 'final' and inv.job_id is not null then
    update public.jobs set status = 'ready_invoice' where id = inv.job_id and status = 'job_done';
    get diagnostics v_reopened = row_count;
  end if;

  return jsonb_build_object('invoice', inv.invoice_number, 'versions', coalesce(array_length(v_ids, 1), 0), 'payments', v_p, 'job_reopened', v_reopened > 0);
end $function$;
revoke all on function public.invoice_delete(uuid) from public, anon;
grant execute on function public.invoice_delete(uuid) to authenticated;
