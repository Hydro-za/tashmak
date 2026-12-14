-- Anonymous sessions should not be able to invoke privileged management RPCs.
-- Signed-in callers retain the existing function-level authorization checks.
revoke execute on function public.assert_can_assign_roles(uuid[]) from anon;
revoke execute on function public.cancel_job_invoice(uuid, text) from anon;
revoke execute on function public.create_employee_multi(text, text, uuid[], text, text, text) from anon;
revoke execute on function public.invoice_job_snapshot(uuid) from anon;
revoke execute on function public.mark_job_invoice_sent(uuid) from anon;
revoke execute on function public.owner_invoice_queue() from anon;
revoke execute on function public.save_job_invoice(uuid, text, numeric) from anon;
revoke execute on function public.update_employee_multi(uuid, text, uuid[], text, text, boolean) from anon;
