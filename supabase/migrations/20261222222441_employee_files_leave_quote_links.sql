-- Employee file, leave and dated records (owners only), a scorecard, and customer links for quotes.

create table public.employee_files (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  job_title text check (length(job_title) <= 120),
  start_date date,
  birthday date,
  id_number text check (length(id_number) <= 40),
  address text check (length(address) <= 500),
  emergency_name text check (length(emergency_name) <= 120),
  emergency_phone text check (length(emergency_phone) <= 40),
  annual_leave_days numeric(4,1) not null default 15 check (annual_leave_days between 0 and 100),
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);
create table public.employee_leave (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('annual', 'sick', 'family', 'unpaid', 'other')),
  start_date date not null,
  end_date date not null,
  days numeric(4,1) not null check (days > 0 and days <= 366),
  note text check (length(note) <= 500),
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  check (end_date >= start_date and end_date - start_date <= 366 and days <= end_date - start_date + 1)
);
create index employee_leave_user_start_idx on public.employee_leave (user_id, start_date);
create index employee_leave_end_idx on public.employee_leave (end_date);
create table public.employee_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('note', 'praise', 'warning', 'training')),
  record_date date not null,
  body text not null check (length(trim(body)) between 1 and 2000),
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index employee_records_user_idx on public.employee_records (user_id, record_date desc);
create table public.quote_links (
  quote_id uuid primary key references public.quotes(id) on delete cascade,
  token text not null unique check (length(token) >= 32),
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);

alter table public.employee_files enable row level security;
alter table public.employee_leave enable row level security;
alter table public.employee_records enable row level security;
alter table public.quote_links enable row level security;
revoke all on public.employee_files, public.employee_leave, public.employee_records, public.quote_links from anon, authenticated;
grant select, insert, update, delete on public.employee_files, public.employee_leave, public.employee_records to authenticated;
grant select, insert, delete on public.quote_links to authenticated;
grant all on public.employee_files, public.employee_leave, public.employee_records, public.quote_links to service_role;
create policy employee_files_owner on public.employee_files for all to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
create policy employee_leave_owner on public.employee_leave for all to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
create policy employee_records_owner on public.employee_records for all to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
create policy quote_links_sales on public.quote_links for all to authenticated using ((select public.has_perm('sales.manage'))) with check ((select public.has_perm('sales.manage')));

-- Who is away soon: only names' ids and dates, never the kind of leave, for people who hand out work.
create function public.staff_away() returns table (user_id uuid, start_date date, end_date date)
language plpgsql stable security definer set search_path to '' as $function$
declare t date := (now() at time zone 'Africa/Johannesburg')::date;
begin
  if not (public.has_perm('sales.manage') or public.has_perm('jobs.manage')) then raise exception 'forbidden' using errcode = '42501'; end if;
  return query select l.user_id, l.start_date, l.end_date from public.employee_leave l where l.end_date >= t and l.start_date <= t + 30 order by l.start_date;
end $function$;

create function public.employee_scorecard(p_from date, p_to date)
returns table (user_id uuid, full_name text, active_jobs int, designs int, produced int, with_due int, late int, redo int, leave_days numeric)
language plpgsql stable security definer set search_path to '' as $function$
begin
  if not public.is_owner() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
  with work as (
    select a.user_id u, a.stage, j.id, j.status, j.due_date, j.archived_at,
      (j.design_completed_at at time zone 'Africa/Johannesburg')::date d_done, (j.production_completed_at at time zone 'Africa/Johannesburg')::date p_done
    from public.job_assignments a join public.jobs j on j.id = a.job_id where a.active and j.status <> 'cancelled'
  ), redone as (
    -- once per event and person: a failed quality check counts for production, a design sent back counts for the designer
    select a.user_id u, count(*)::int n from public.job_activity e
      join public.job_assignments a on a.job_id = e.job_id and a.active and a.stage = case e.action when 'qc_failed' then 'production' else 'design' end
    where e.action in ('qc_failed', 'design_reject') and (e.created_at at time zone 'Africa/Johannesburg')::date between p_from and p_to group by a.user_id
  )
  select p.id, p.full_name,
    (count(distinct w.id) filter (where w.status <> 'job_done' and w.archived_at is null))::int,
    (count(distinct w.id) filter (where w.stage = 'design' and w.d_done between p_from and p_to))::int,
    (count(distinct w.id) filter (where w.stage = 'production' and w.p_done between p_from and p_to))::int,
    (count(distinct w.id) filter (where w.stage = 'production' and w.p_done between p_from and p_to and w.due_date is not null))::int,
    (count(distinct w.id) filter (where w.stage = 'production' and w.p_done between p_from and p_to and w.p_done > w.due_date))::int,
    coalesce((select r.n from redone r where r.u = p.id), 0),
    coalesce((select sum(l.days) from public.employee_leave l where l.user_id = p.id and l.start_date between p_from and p_to), 0)
  from public.profiles p left join work w on w.u = p.id
  where p.active and p.deleted_at is null and p.role <> 'owner'
  group by p.id, p.full_name order by p.full_name;
end $function$;

-- The customer's answer from the link. Only the server calls this, after finding the quote by its secret token.
create function public.quote_link_answer(p_token text, p_version int, p_status text, p_name text, p_note text default null) returns jsonb
language plpgsql security definer set search_path to '' as $function$
declare q public.quotes%rowtype; who text := trim(coalesce(p_name, '')); note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if p_status not in ('accepted', 'declined') then raise exception 'invalid_status'; end if;
  if length(who) not between 2 and 80 then raise exception 'quote_link_name'; end if;
  if length(note) > 500 then raise exception 'quote_link_note'; end if;
  select x.* into q from public.quotes x join public.quote_links l on l.quote_id = x.id where l.token = p_token for update of x;
  if not found or q.archived_at is not null then raise exception 'quote_link_gone'; end if;
  if q.status = p_status then return jsonb_build_object('ok', true, 'noop', true, 'quote_id', q.id); end if;
  if q.status <> 'sent' then raise exception 'quote_link_closed'; end if;
  if q.version <> p_version then raise exception 'quote_link_changed'; end if;
  if q.valid_until < (now() at time zone 'Africa/Johannesburg')::date then raise exception 'quote_link_expired'; end if;
  update public.quotes set status = p_status, version = version + 1,
    accepted_at = case when p_status = 'accepted' then now() end, accepted_by = null,
    declined_at = case when p_status = 'declined' then now() end, declined_by = null
  where id = q.id;
  perform public.log_activity(null, q.id, q.customer_id, 'quote_' || p_status, format('Quote %s %s by the customer through the quote link (%s)', q.number, p_status, who), note);
  perform public.notify_owners('quote_' || p_status, format('%s %s quote %s', who, p_status, q.number), coalesce(note, case when p_status = 'accepted' then 'Ready to start the job.' else 'Declined through the quote link.' end),
    null, q.id, 'quote:' || q.id::text || ':link:' || (q.version + 1)::text);
  return jsonb_build_object('ok', true, 'quote_id', q.id);
end $function$;

revoke all on function public.staff_away() from public, anon;
revoke all on function public.employee_scorecard(date, date) from public, anon;
revoke all on function public.quote_link_answer(text, int, text, text, text) from public, anon, authenticated;
grant execute on function public.staff_away() to authenticated, service_role;
grant execute on function public.employee_scorecard(date, date) to authenticated, service_role;
grant execute on function public.quote_link_answer(text, int, text, text, text) to service_role;
