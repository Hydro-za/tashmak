-- Brings the repo in line with the live database: these functions existed in production but were never saved as migrations
-- (employee / role management and two financial / stock functions whose bodies had changed). Definitions copied from production
-- with pg_get_functiondef; applying this to production is a no-op replacement.

create or replace function public.assert_can_assign_role(p_role uuid) returns void language plpgsql security definer set search_path to '' as $function$
declare r public.roles%rowtype; perm text;
begin
  select * into r from public.roles where id = p_role;
  if not found then raise exception 'role_not_found'; end if;
  if r.is_owner then raise exception 'owner_role_locked'; end if;
  for perm in select permission from public.role_permissions where role_id = p_role loop
    if not public.user_has_perm((select auth.uid()), perm) then raise exception 'cannot_grant: you can only assign roles whose permissions you hold yourself (%)', perm; end if;
  end loop;
end $function$;

create or replace function public.audit_event(p_table text, p_record text, p_action text, p_data jsonb default null::jsonb) returns void language plpgsql security definer set search_path to '' as $function$
begin insert into public.config_audit(table_name, record_id, action, new_data, user_id) values (p_table, p_record, p_action, p_data, (select auth.uid())); end $function$;

create or replace function public.revoke_sessions(p_user uuid) returns void language plpgsql security definer set search_path to '' as $function$
begin
  delete from auth.refresh_tokens where user_id = p_user::text;
  delete from auth.sessions where user_id = p_user;
end $function$;

create or replace function public.notify_orphaned_jobs(p_user uuid, p_what text) returns void language plpgsql security definer set search_path to '' as $function$
declare n int; nm text;
begin
  select count(*) into n from public.job_assignments a join public.jobs j on j.id = a.job_id
    where a.user_id = p_user and a.active and j.archived_at is null and j.status not in ('completed','ready_collection','ready_delivery','collected','delivered','ready_invoice','cancelled');
  if n > 0 then
    nm := public.person_name(p_user);
    perform public.notify_perm('jobs.manage', 'staff_change', format('%s was %s but still has %s active job%s', nm, p_what, n, case when n > 1 then 's' else '' end), 'Reassign those jobs from the Jobs page.', null, null, 'staff:' || p_user::text || ':' || p_what || ':' || to_char(now(), 'YYYYMMDDHH24MI'));
  end if;
end $function$;

create or replace function public.profile_role_consistency() returns trigger language plpgsql set search_path to '' as $function$
declare o boolean;
begin
  select is_owner into o from public.roles where id = new.role_id;
  if new.role = 'owner' and coalesce(o, false) is not true then raise exception 'owner_must_have_owner_role'; end if;
  if new.role <> 'owner' and coalesce(o, false) then raise exception 'staff_cannot_have_owner_role'; end if;
  return new;
end $function$;

create or replace function public.create_employee(p_username text, p_full_name text, p_role_id uuid, p_password text, p_recovery_email text default null::text, p_phone text default null::text) returns uuid language plpgsql security definer set search_path to '' as $function$
declare uid uuid := gen_random_uuid(); em text; uname text := lower(trim(coalesce(p_username, ''))); rec text := nullif(lower(trim(coalesce(p_recovery_email, ''))), '');
begin
  if not public.has_perm('employees.manage') then raise exception 'forbidden' using errcode = '42501'; end if;
  perform public.assert_can_assign_role(p_role_id);
  if uname !~ '^[a-z0-9._-]{3,32}$' then raise exception 'invalid_username'; end if;
  if length(trim(coalesce(p_full_name, ''))) < 1 then raise exception 'name_required'; end if;
  if length(coalesce(p_password, '')) < 8 then raise exception 'password_too_short'; end if;
  if exists (select 1 from public.profiles where username = uname) then raise exception 'username_taken'; end if;
  em := uname || '@employees.invalid';
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current, phone_change, phone_change_token, reauthentication_token, is_sso_user)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em, extensions.crypt(p_password, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(),
    '', '', '', '', '', '', '', '', false);
  insert into auth.identities (id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid, jsonb_build_object('sub', uid::text, 'email', em, 'email_verified', true), 'email', uid::text, now(), now(), now());
  insert into public.profiles (id, username, full_name, role, role_id, active, must_change_password, phone, created_by)
  values (uid, uname, trim(p_full_name), 'staff', p_role_id, true, true, nullif(trim(coalesce(p_phone, '')), ''), (select auth.uid()));
  if rec is not null then insert into public.employee_recovery(user_id, email, updated_by) values (uid, rec, (select auth.uid())); end if;
  perform public.audit_event('profiles', uid::text, 'EMPLOYEE_CREATED', jsonb_build_object('username', uname, 'role_id', p_role_id, 'has_recovery_email', rec is not null));
  return uid;
end $function$;

create or replace function public.create_employee(p_username text, p_full_name text, p_role text, p_password text) returns uuid language plpgsql security definer set search_path to '' as $function$
begin
  return public.create_employee(p_username, p_full_name, (select id from public.roles where lower(name) = lower(p_role) and not is_owner), p_password, null, null);
end $function$;

create or replace function public.create_owner(p_email text, p_username text, p_full_name text, p_password text) returns uuid language plpgsql security definer set search_path to '' as $function$
declare uid uuid := gen_random_uuid(); em text := lower(trim(coalesce(p_email, ''))); uname text := lower(trim(coalesce(p_username, ''))); orole uuid;
begin
  if not public.is_owner() then raise exception 'forbidden' using errcode = '42501'; end if;
  if em !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' or em like '%@employees.invalid' then raise exception 'invalid_email'; end if;
  if uname !~ '^[a-z0-9._-]{3,32}$' then raise exception 'invalid_username'; end if;
  if length(trim(coalesce(p_full_name, ''))) < 1 then raise exception 'name_required'; end if;
  if length(coalesce(p_password, '')) < 8 then raise exception 'password_too_short'; end if;
  if exists (select 1 from public.profiles where username = uname) then raise exception 'username_taken'; end if;
  if exists (select 1 from auth.users where lower(email) = em) then raise exception 'email_taken'; end if;
  select id into orole from public.roles where is_owner;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current, phone_change, phone_change_token, reauthentication_token, is_sso_user)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em, extensions.crypt(p_password, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(),
    '', '', '', '', '', '', '', '', false);
  insert into auth.identities (id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid, jsonb_build_object('sub', uid::text, 'email', em, 'email_verified', true), 'email', uid::text, now(), now(), now());
  insert into public.profiles (id, username, full_name, role, role_id, active, must_change_password, created_by) values (uid, uname, trim(p_full_name), 'owner', orole, true, true, (select auth.uid()));
  perform public.audit_event('profiles', uid::text, 'OWNER_CREATED', jsonb_build_object('username', uname));
  return uid;
end $function$;

create or replace function public.delete_employee(p_user uuid) returns void language plpgsql security definer set search_path to '' as $function$
declare t public.profiles%rowtype;
begin
  if not public.has_perm('employees.manage') then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_user = (select auth.uid()) then raise exception 'cannot_change_own_account'; end if;
  select * into t from public.profiles where id = p_user for update;
  if not found or t.deleted_at is not null then raise exception 'not_an_employee'; end if;
  if t.role = 'owner' and not public.is_owner() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.profiles set active = false, deleted_at = now(), username = 'deleted_' || left(id::text, 8), must_change_password = false where id = p_user;
  delete from public.employee_recovery where user_id = p_user;
  update auth.users set banned_until = 'infinity'::timestamptz, encrypted_password = null, email = 'deleted-' || p_user::text || '@employees.invalid', updated_at = now() where id = p_user;
  delete from auth.identities where user_id = p_user;
  perform public.revoke_sessions(p_user);
  perform public.notify_orphaned_jobs(p_user, 'removed');
  perform public.audit_event('profiles', p_user::text, 'EMPLOYEE_DELETED', jsonb_build_object('name', t.full_name));
end $function$;

create or replace function public.delete_role(p_id uuid) returns void language plpgsql security definer set search_path to '' as $function$
declare r public.roles%rowtype;
begin
  if not public.has_perm('roles.manage') then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into r from public.roles where id = p_id for update;
  if not found then raise exception 'role_not_found'; end if;
  if r.is_owner or r.is_system then raise exception 'system_role_locked'; end if;
  if exists (select 1 from public.profiles where role_id = p_id and deleted_at is null) then raise exception 'role_in_use'; end if;
  delete from public.role_permissions where role_id = p_id;
  delete from public.roles where id = p_id;
  perform public.audit_event('roles', p_id::text, 'ROLE_DELETED', jsonb_build_object('name', r.name));
end $function$;

create or replace function public.list_employees() returns table(id uuid, username text, full_name text, kind text, role_id uuid, role_name text, active boolean, deleted boolean, phone text, created_at timestamp with time zone, recovery_email text, has_recovery_email boolean, pay_type text, pay_amount numeric, active_jobs integer)
language plpgsql stable security definer set search_path to '' as $function$
begin
  if not (public.has_perm('employees.view') or public.has_perm('employees.manage')) then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
  select p.id, p.username, p.full_name, p.role, p.role_id, coalesce(r.name, p.role), p.active and p.deleted_at is null, p.deleted_at is not null, p.phone, p.created_at,
    case when public.has_perm('employees.manage') then rc.email end, rc.user_id is not null,
    case when public.has_perm('salary.view') then ep.pay_type end, case when public.has_perm('salary.view') then ep.amount end,
    (select count(distinct a.job_id)::int from public.job_assignments a join public.jobs j on j.id = a.job_id where a.user_id = p.id and a.active and j.archived_at is null
       and j.status not in ('completed','ready_collection','ready_delivery','collected','delivered','ready_invoice','cancelled'))
  from public.profiles p left join public.roles r on r.id = p.role_id left join public.employee_recovery rc on rc.user_id = p.id left join public.employee_pay ep on ep.user_id = p.id
  order by (p.deleted_at is not null), p.role <> 'owner', p.full_name;
end $function$;

create or replace function public.record_job_invoice_payment(p_invoice_id uuid, p_amount numeric, p_method text, p_reference text default null::text, p_note text default null::text) returns jsonb language plpgsql security definer set search_path to '' as $function$
declare
  me uuid := auth.uid();
  invoice_row public.job_invoices%rowtype;
  paid_before numeric(14,2);
  paid_after numeric(14,2);
  balance_after numeric(14,2);
  payment_id uuid;
begin
  if me is null or not public.is_owner() then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'invalid_payment_amount'; end if;
  if p_method not in ('cash','eft','card','other') then raise exception 'invalid_payment_method'; end if;

  select * into invoice_row
  from public.job_invoices
  where id = p_invoice_id
  for update;

  if not found then raise exception 'invoice_not_found'; end if;
  if invoice_row.status <> 'invoice_sent' then raise exception 'invoice_not_sent_for_payment'; end if;

  select coalesce(sum(amount),0)::numeric(14,2)
  into paid_before
  from public.job_invoice_payments
  where invoice_id = p_invoice_id;

  if paid_before + p_amount > invoice_row.verified_total + 0.01 then
    raise exception 'payment_exceeds_invoice_balance';
  end if;

  insert into public.job_invoice_payments(invoice_id,amount,method,reference,note,recorded_by)
  values(p_invoice_id,round(p_amount,2),p_method,nullif(trim(coalesce(p_reference,'')),''),nullif(trim(coalesce(p_note,'')),''),me)
  returning id into payment_id;

  paid_after := paid_before + round(p_amount,2);
  balance_after := greatest(invoice_row.verified_total - paid_after,0);

  return jsonb_build_object(
    'payment_id',payment_id,
    'paid_total',paid_after,
    'balance',balance_after,
    'payment_status',case when balance_after <= 0.01 then 'paid' when paid_after > 0 then 'partially_paid' else 'unpaid' end
  );
end
$function$;

create or replace function public.reset_employee_password(p_user uuid, p_password text) returns void language plpgsql security definer set search_path to '' as $function$
begin
  if not public.has_perm('employees.manage') then raise exception 'forbidden' using errcode = '42501'; end if;
  if length(coalesce(p_password, '')) < 8 then raise exception 'password_too_short'; end if;
  if not exists (select 1 from public.profiles where id = p_user and role <> 'owner' and deleted_at is null) then raise exception 'not_an_employee'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = now() where id = p_user;
  update public.profiles set must_change_password = true where id = p_user;
  perform public.revoke_sessions(p_user);
  insert into public.config_audit(table_name, record_id, action, user_id) values ('profiles', p_user::text, 'EMPLOYEE_PASSWORD_RESET', (select auth.uid()));
end $function$;

create or replace function public.save_role(p_id uuid, p_name text, p_description text, p_perms text[]) returns uuid language plpgsql security definer set search_path to '' as $function$
declare me uuid := (select auth.uid()); r public.roles%rowtype; rid uuid; nm text := trim(coalesce(p_name, '')); perm text; mine uuid; perms text[];
begin
  if not public.has_perm('roles.manage') then raise exception 'forbidden' using errcode = '42501'; end if;
  if length(nm) < 1 or length(nm) > 60 then raise exception 'name_required'; end if;
  select coalesce(array_agg(distinct x), '{}') into perms from unnest(coalesce(p_perms, '{}')) x;
  foreach perm in array perms loop
    if not (perm = any (public.valid_permissions())) then raise exception 'unknown_permission: %', perm; end if;
  end loop;
  if p_id is null then
    foreach perm in array perms loop
      if not public.user_has_perm(me, perm) then raise exception 'cannot_grant: you can only give permissions you hold yourself (%)', perm; end if;
    end loop;
    insert into public.roles(name, description, created_by) values (nm, nullif(trim(coalesce(p_description, '')), ''), me) returning id into rid;
  else
    select * into r from public.roles where id = p_id for update;
    if not found then raise exception 'role_not_found'; end if;
    if r.is_owner then raise exception 'owner_role_locked'; end if;
    select role_id into mine from public.profiles where id = me;
    if p_id = mine and not public.is_owner() then raise exception 'cannot_edit_own_role'; end if;
    if r.is_system and lower(nm) <> lower(r.name) then raise exception 'system_role_name_locked'; end if;
    foreach perm in array perms loop
      if not exists (select 1 from public.role_permissions where role_id = p_id and permission = perm) and not public.user_has_perm(me, perm) then
        raise exception 'cannot_grant: you can only give permissions you hold yourself (%)', perm;
      end if;
    end loop;
    update public.roles set name = nm, description = nullif(trim(coalesce(p_description, '')), '') where id = p_id;
    delete from public.role_permissions where role_id = p_id and permission <> all (perms);
    rid := p_id;
  end if;
  insert into public.role_permissions(role_id, permission) select rid, x from unnest(perms) x on conflict do nothing;
  perform public.audit_event('roles', rid::text, case when p_id is null then 'ROLE_CREATED' else 'ROLE_UPDATED' end, jsonb_build_object('name', nm, 'permissions', perms));
  return rid;
end $function$;

create or replace function public.set_employee_active(p_user uuid, p_active boolean) returns void language plpgsql security definer set search_path to '' as $function$
declare t public.profiles%rowtype;
begin
  if not public.has_perm('employees.manage') then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_user = (select auth.uid()) then raise exception 'cannot_change_own_account'; end if;
  select * into t from public.profiles where id = p_user for update;
  if not found then raise exception 'not_an_employee'; end if;
  if t.deleted_at is not null then raise exception 'employee_deleted'; end if;
  if t.role = 'owner' and not public.is_owner() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.profiles set active = p_active where id = p_user;
  update auth.users set banned_until = case when p_active then null else 'infinity'::timestamptz end where id = p_user;
  if not p_active then perform public.revoke_sessions(p_user); perform public.notify_orphaned_jobs(p_user, 'deactivated'); end if;
  perform public.audit_event('profiles', p_user::text, case when p_active then 'EMPLOYEE_ACTIVATED' else 'EMPLOYEE_DEACTIVATED' end);
end $function$;

create or replace function public.set_employee_pay(p_user uuid, p_type text, p_amount numeric) returns void language plpgsql security definer set search_path to '' as $function$
begin
  if not public.has_perm('salary.manage') then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_type not in ('hourly', 'daily', 'monthly') then raise exception 'invalid_pay_type'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 10000000 then raise exception 'invalid_pay_amount'; end if;
  if not exists (select 1 from public.profiles where id = p_user and deleted_at is null) then raise exception 'not_an_employee'; end if;
  insert into public.employee_pay(user_id, pay_type, amount, updated_by) values (p_user, p_type, round(p_amount, 2), (select auth.uid()))
  on conflict (user_id) do update set pay_type = excluded.pay_type, amount = excluded.amount, updated_by = excluded.updated_by, updated_at = now();
  insert into public.employee_pay_history(user_id, pay_type, amount, changed_by) values (p_user, p_type, round(p_amount, 2), (select auth.uid()));
  perform public.audit_event('employee_pay', p_user::text, 'PAY_CHANGED', jsonb_build_object('pay_type', p_type));
end $function$;

create or replace function public.stock_validate_movement_balance() returns trigger language plpgsql security definer set search_path to '' as $function$
declare current_quantity numeric;
begin
  select quantity into current_quantity
  from public.stock_items
  where id = new.stock_item_id
  for update;

  if not found then
    raise exception 'stock_item_not_found' using errcode='23503';
  end if;

  if current_quantity <> new.quantity_after then
    raise exception 'stock_movement_balance_mismatch' using errcode='23514';
  end if;

  if new.movement_type = 'received' and new.quantity_change <= 0 then
    raise exception 'received_quantity_must_be_positive' using errcode='23514';
  end if;
  if new.movement_type = 'consumption' and new.quantity_change >= 0 then
    raise exception 'consumption_quantity_must_be_negative' using errcode='23514';
  end if;
  if new.quantity_after < 0 then
    raise exception 'stock_cannot_be_negative' using errcode='23514';
  end if;

  return new;
end;
$function$;

create or replace function public.update_employee(p_user uuid, p_full_name text, p_role_id uuid, p_phone text, p_recovery_email text default null::text, p_clear_recovery boolean default false) returns void language plpgsql security definer set search_path to '' as $function$
declare me uuid := (select auth.uid()); t public.profiles%rowtype; rec text := nullif(lower(trim(coalesce(p_recovery_email, ''))), '');
begin
  if not public.has_perm('employees.manage') then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into t from public.profiles where id = p_user and deleted_at is null for update;
  if not found then raise exception 'not_an_employee'; end if;
  if t.role = 'owner' and not public.is_owner() then raise exception 'forbidden' using errcode = '42501'; end if;
  if length(trim(coalesce(p_full_name, ''))) < 1 then raise exception 'name_required'; end if;
  if t.role <> 'owner' then
    if p_user = me and p_role_id is distinct from t.role_id then raise exception 'cannot_edit_own_role'; end if;
    if p_role_id is distinct from t.role_id then perform public.assert_can_assign_role(p_role_id); end if;
    update public.profiles set full_name = trim(p_full_name), role_id = p_role_id, role = 'staff', phone = nullif(trim(coalesce(p_phone, '')), '') where id = p_user;
  else
    update public.profiles set full_name = trim(p_full_name), phone = nullif(trim(coalesce(p_phone, '')), '') where id = p_user;
  end if;
  if p_clear_recovery then delete from public.employee_recovery where user_id = p_user;
  elsif rec is not null then
    insert into public.employee_recovery(user_id, email, updated_by) values (p_user, rec, me) on conflict (user_id) do update set email = excluded.email, updated_by = me, updated_at = now();
  end if;
  perform public.audit_event('profiles', p_user::text, 'EMPLOYEE_UPDATED', jsonb_build_object('role_id', p_role_id, 'recovery_email_changed', rec is not null or p_clear_recovery));
end $function$;

create or replace function public.update_employee(p_user uuid, p_full_name text, p_role text, p_phone text default null::text) returns void language plpgsql security definer set search_path to '' as $function$
begin
  perform public.update_employee(p_user, p_full_name, (select id from public.roles where lower(name) = lower(p_role) and not is_owner), p_phone, null, false);
end $function$;

-- Same access model as the other RPCs: signed-in users only; each function checks the caller's permission itself.
revoke execute on function public.create_employee(text,text,uuid,text,text,text), public.create_employee(text,text,text,text), public.create_owner(text,text,text,text),
  public.delete_employee(uuid), public.delete_role(uuid), public.list_employees(), public.save_role(uuid,text,text,text[]), public.set_employee_active(uuid,boolean),
  public.set_employee_pay(uuid,text,numeric), public.reset_employee_password(uuid,text), public.update_employee(uuid,text,uuid,text,text,boolean), public.update_employee(uuid,text,text,text),
  public.record_job_invoice_payment(uuid,numeric,text,text,text) from public, anon;
grant execute on function public.create_employee(text,text,uuid,text,text,text), public.create_employee(text,text,text,text), public.create_owner(text,text,text,text),
  public.delete_employee(uuid), public.delete_role(uuid), public.list_employees(), public.save_role(uuid,text,text,text[]), public.set_employee_active(uuid,boolean),
  public.set_employee_pay(uuid,text,numeric), public.reset_employee_password(uuid,text), public.update_employee(uuid,text,uuid,text,text,boolean), public.update_employee(uuid,text,text,text),
  public.record_job_invoice_payment(uuid,numeric,text,text,text) to authenticated;
revoke execute on function public.assert_can_assign_role(uuid), public.audit_event(text,text,text,jsonb), public.revoke_sessions(uuid), public.notify_orphaned_jobs(uuid,text) from public, anon, authenticated;
