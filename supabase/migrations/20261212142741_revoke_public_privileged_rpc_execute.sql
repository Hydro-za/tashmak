-- Remove default PUBLIC execute grants from privileged SECURITY DEFINER RPCs.
-- Keep authenticated access; each function performs its own owner/permission checks.
revoke execute on function public.assert_can_assign_roles(uuid[]) from public, anon;
revoke execute on function public.cancel_job_invoice(uuid,text) from public, anon;
revoke execute on function public.create_employee_multi(text,text,uuid[],text,text,text) from public, anon;
revoke execute on function public.invoice_job_snapshot(uuid) from public, anon;
revoke execute on function public.mark_job_invoice_sent(uuid) from public, anon;
revoke execute on function public.owner_invoice_queue() from public, anon;
revoke execute on function public.save_job_invoice(uuid,text,numeric) from public, anon;
revoke execute on function public.update_employee_multi(uuid,text,uuid[],text,text,boolean) from public, anon;

grant execute on function public.assert_can_assign_roles(uuid[]) to authenticated;
grant execute on function public.cancel_job_invoice(uuid,text) to authenticated;
grant execute on function public.create_employee_multi(text,text,uuid[],text,text,text) to authenticated;
grant execute on function public.invoice_job_snapshot(uuid) to authenticated;
grant execute on function public.mark_job_invoice_sent(uuid) to authenticated;
grant execute on function public.owner_invoice_queue() to authenticated;
grant execute on function public.save_job_invoice(uuid,text,numeric) to authenticated;
grant execute on function public.update_employee_multi(uuid,text,uuid[],text,text,boolean) to authenticated;
