-- A job can have more than one designer: job_assign no longer refuses a second one.
do $$
declare d text := pg_get_functiondef('public.job_assign(uuid, text, uuid[])'::regprocedure);
  n text := replace(d, $q$  if p_stage = 'design' and coalesce(array_length(p_users, 1), 0) > 1 then raise exception 'one_designer_only'; end if;
$q$, '');
begin
  if n = d and position('one_designer_only' in d) > 0 then raise exception 'job_assign has changed; nothing was replaced'; end if;
  execute n;
end $$;
