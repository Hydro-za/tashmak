-- Store the designer's print-placement handover note against each job item.
alter table public.job_items
  add column if not exists design_print_note text
  check (design_print_note is null or length(design_print_note) <= 1000);

create or replace function public.save_designer_print_notes(p_job uuid, p_notes jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_user uuid := auth.uid();
  v_status text;
  v_count integer := 0;
  v_entry jsonb;
  v_item uuid;
  v_note text;
begin
  if v_user is null then raise exception 'authentication_required' using errcode = '42501'; end if;
  if jsonb_typeof(coalesce(p_notes, '[]'::jsonb)) <> 'array' then raise exception 'invalid_notes'; end if;
  select j.status into v_status from public.jobs j
  where j.id = p_job and exists (
    select 1 from public.job_assignments a where a.job_id = j.id
      and a.user_id = v_user and a.stage = 'design' and a.active = true
  ) for update;
  if not found or v_status <> 'design' then
    raise exception 'Only the assigned designer can add print notes while the job is in design.' using errcode = '42501';
  end if;
  if jsonb_array_length(coalesce(p_notes, '[]'::jsonb)) > 100 then raise exception 'too_many_notes'; end if;
  for v_entry in select value from jsonb_array_elements(coalesce(p_notes, '[]'::jsonb)) loop
    v_item := (v_entry->>'item_id')::uuid;
    v_note := left(trim(coalesce(v_entry->>'note', '')), 1000);
    if v_note <> '' then
      update public.job_items set design_print_note = v_note where id = v_item and job_id = p_job;
      if not found then raise exception 'Job item not found.' using errcode = '22023'; end if;
      v_count := v_count + 1;
    end if;
  end loop;
  if v_count > 0 then
    insert into public.job_activity(job_id,user_id,action,message,meta)
    values (p_job,v_user,'designer_print_notes','Designer added print placement notes for ' || v_count || ' item(s).',jsonb_build_object('items_updated',v_count));
  end if;
  return jsonb_build_object('saved',v_count);
end
$function$;
revoke all on function public.save_designer_print_notes(uuid,jsonb) from public, anon;
grant execute on function public.save_designer_print_notes(uuid,jsonb) to authenticated;
