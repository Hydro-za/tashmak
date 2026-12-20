-- Employee pay drives calculator labour cost: weekly pay, hours per week, and a rate list for quoting.
-- The pay tables already exist live; the create statements only matter for fresh databases.
create table if not exists public.employee_pay (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  pay_type text not null,
  amount numeric not null check (amount > 0 and amount <= 10000000),
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);
create table if not exists public.employee_pay_history (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  pay_type text not null,
  amount numeric not null,
  changed_by uuid references public.profiles(id),
  effective_from timestamptz not null default now()
);
alter table public.employee_pay enable row level security;
alter table public.employee_pay_history enable row level security;
do $$ begin
  if not exists (select 1 from pg_policy where polrelid = 'public.employee_pay'::regclass and polname = 'pay_r') then
    create policy pay_r on public.employee_pay for select using ((select public.has_perm('salary.view')));
  end if;
  if not exists (select 1 from pg_policy where polrelid = 'public.employee_pay_history'::regclass and polname = 'pay_hist_r') then
    create policy pay_hist_r on public.employee_pay_history for select using ((select public.has_perm('salary.view')));
  end if;
end $$;

alter table public.employee_pay drop constraint if exists employee_pay_pay_type_check;
alter table public.employee_pay add constraint employee_pay_pay_type_check check (pay_type in ('hourly', 'daily', 'weekly', 'monthly'));
alter table public.employee_pay add column if not exists hours_per_week numeric(5,2) not null default 45;
alter table public.employee_pay drop constraint if exists employee_pay_hours_check;
alter table public.employee_pay add constraint employee_pay_hours_check check (hours_per_week > 0 and hours_per_week <= 100);
alter table public.employee_pay_history add column if not exists hours_per_week numeric(5,2);

-- Cost of one working hour. Monthly pay is spread over 52/12 weeks; a day is a fifth of the week.
create or replace function public.employee_hourly_cost(p_type text, p_amount numeric, p_hours numeric) returns numeric
language sql immutable set search_path to '' as $$
  select round(case p_type
    when 'hourly' then p_amount
    when 'daily' then p_amount / (p_hours / 5)
    when 'weekly' then p_amount / p_hours
    when 'monthly' then p_amount * 12 / 52 / p_hours
  end, 2)
$$;

drop function if exists public.set_employee_pay(uuid, text, numeric);
create function public.set_employee_pay(p_user uuid, p_type text, p_amount numeric, p_hours numeric default 45) returns void
language plpgsql security definer set search_path to '' as $function$
begin
  if not public.has_perm('salary.manage') then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_type not in ('hourly', 'daily', 'weekly', 'monthly') then raise exception 'invalid_pay_type'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 10000000 then raise exception 'invalid_pay_amount'; end if;
  if p_hours is null or p_hours <= 0 or p_hours > 100 then raise exception 'invalid_pay_hours'; end if;
  if not exists (select 1 from public.profiles where id = p_user and deleted_at is null) then raise exception 'not_an_employee'; end if;
  insert into public.employee_pay(user_id, pay_type, amount, hours_per_week, updated_by) values (p_user, p_type, round(p_amount, 2), round(p_hours, 2), (select auth.uid()))
  on conflict (user_id) do update set pay_type = excluded.pay_type, amount = excluded.amount, hours_per_week = excluded.hours_per_week, updated_by = excluded.updated_by, updated_at = now();
  insert into public.employee_pay_history(user_id, pay_type, amount, hours_per_week, changed_by) values (p_user, p_type, round(p_amount, 2), round(p_hours, 2), (select auth.uid()));
  perform public.audit_event('employee_pay', p_user::text, 'PAY_CHANGED', jsonb_build_object('pay_type', p_type));
end $function$;
revoke all on function public.set_employee_pay(uuid, text, numeric, numeric) from public, anon;
grant execute on function public.set_employee_pay(uuid, text, numeric, numeric) to authenticated;

-- Pay of one employee, for the employee page.
create or replace function public.get_employee_pay(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $function$
declare r public.employee_pay%rowtype;
begin
  if not public.has_perm('salary.view') then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into r from public.employee_pay where user_id = p_user;
  if not found then return null; end if;
  return jsonb_build_object('pay_type', r.pay_type, 'amount', r.amount, 'hours_per_week', r.hours_per_week,
    'hourly', public.employee_hourly_cost(r.pay_type, r.amount, r.hours_per_week), 'updated_at', r.updated_at);
end $function$;
revoke all on function public.get_employee_pay(uuid) from public, anon;
grant execute on function public.get_employee_pay(uuid) to authenticated;

-- Active staff with their hourly cost, for "Done by" in the calculator. Empty without pay access.
create or replace function public.labour_staff_rates() returns jsonb
language plpgsql stable security definer set search_path to '' as $function$
begin
  if not public.has_perm('salary.view') then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name,
      'hourly', case when ep.user_id is null then null else public.employee_hourly_cost(ep.pay_type, ep.amount, ep.hours_per_week) end) order by p.full_name)
    from public.profiles p left join public.employee_pay ep on ep.user_id = p.id
    where p.deleted_at is null and p.active), '[]'::jsonb);
end $function$;
revoke all on function public.labour_staff_rates() from public, anon;
grant execute on function public.labour_staff_rates() to authenticated;
