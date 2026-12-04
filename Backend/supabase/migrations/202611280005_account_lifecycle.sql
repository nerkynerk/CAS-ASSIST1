-- Account lifecycle (review finding H3, M5; account deletion request).
--
-- Requires 202611260001_account_access_governance.sql.
--
-- * Approve: the primary administrator (Admin1) verifies a pending registration,
--   assigns its role and, for students, the CAS program membership that grants
--   access. Decline: either administrator rejects a pending registration with a
--   reason the person can read. Change role: Admin1 only.
-- * Delete: either administrator (Admin2 only for non-administrator accounts)
--   deletes an account. The sign-in identity is removed by the backend; this
--   function erases personal data from the profile and keeps a de-identified
--   tombstone, because requests, messages and audit logs are CAS records that
--   reference it and must stay intact.
-- * Profiles therefore no longer have a foreign key to auth.users. Removing the
--   identity of an authority holder is blocked by a trigger instead.
-- Every action is atomic with an append-only account_audit_events row and is
-- executed only by the backend after authorizeAdminAction().
begin;

alter table public.users_account_registry
  add column if not exists deleted_at timestamptz,
  add column if not exists deleted_by uuid;

do $$
declare constraint_name text;
begin
  for constraint_name in
    select con.conname from pg_constraint con
    where con.conrelid = 'public.users_account_registry'::regclass
      and con.contype = 'f' and con.confrelid = 'auth.users'::regclass
  loop
    execute format('alter table public.users_account_registry drop constraint %I', constraint_name);
  end loop;
end $$;

alter table public.users_account_registry
  drop constraint if exists users_account_registry_verified_by_registry_fkey,
  drop constraint if exists users_account_registry_deleted_by_fkey;
alter table public.users_account_registry
  add constraint users_account_registry_verified_by_registry_fkey
    foreign key (verified_by) references public.users_account_registry(id) not valid,
  add constraint users_account_registry_deleted_by_fkey
    foreign key (deleted_by) references public.users_account_registry(id);

create or replace function public.protect_authority_identity()
returns trigger language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  if exists (select 1 from cas_admin.authorities a where a.user_id = old.id) then
    raise exception 'An administrator authority holder cannot be deleted' using errcode = '23001';
  end if;
  return old;
end $$;

drop trigger if exists protect_authority_identity on auth.users;
create trigger protect_authority_identity
before delete on auth.users
for each row execute function public.protect_authority_identity();

alter table public.account_audit_events drop constraint if exists account_audit_events_action_check;
alter table public.account_audit_events add constraint account_audit_events_action_check
  check (action in ('make_read_only', 'revoke_access', 'restore_access', 'approve_access',
                    'decline_registration', 'change_role', 'delete_account'));

-- Self-reported program and year help the administrator who reviews a
-- registration; access still comes only from an approved membership.
create or replace function public.create_registry_profile()
returns trigger language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  normalized_student_number text;
  reported_program text;
  reported_year smallint;
begin
  if lower(new.email) not like '%@neu.edu.ph' then
    raise exception 'Institutional email required';
  end if;
  normalized_student_number := nullif(
    regexp_replace(coalesce(new.raw_user_meta_data->>'student_number', ''), '\s', '', 'g'), '');
  select p.code into reported_program from public.cas_programs p
    where p.is_active and p.code = upper(btrim(coalesce(new.raw_user_meta_data->>'program_code', '')));
  if coalesce(new.raw_user_meta_data->>'year_level', '') ~ '^[1-8]$' then
    reported_year := (new.raw_user_meta_data->>'year_level')::smallint;
  end if;
  insert into public.users_account_registry
    (id, email, display_name, student_number, program_code, year_level, role, state, verification_status)
  values
    (new.id, lower(new.email),
     coalesce(nullif(left(btrim(new.raw_user_meta_data->>'display_name'), 120), ''), split_part(new.email, '@', 1)),
     normalized_student_number, reported_program, reported_year, 'student', 'active', 'pending')
  on conflict (id) do nothing;
  return new;
end $$;

-- Internal helpers --------------------------------------------------------------
-- Current authority level of an actor, or an error.
create or replace function cas_internal.require_admin_authority(p_actor uuid)
returns text language plpgsql stable
set search_path = pg_catalog, pg_temp
as $$
declare level text;
begin
  select a.level into level
  from cas_admin.authorities a
  join public.users_account_registry u on u.id = a.user_id
  where a.user_id = p_actor and u.role = 'super_admin' and u.state = 'active'
    and u.verification_status = 'verified' and u.deleted_at is null;
  if level is null then
    raise exception 'Administrative authority required' using errcode = '42501';
  end if;
  return level;
end $$;

-- Locks a target account and applies the rules every account action shares.
create or replace function cas_internal.lock_account_target(p_actor uuid, p_target uuid, p_actor_level text)
returns public.users_account_registry language plpgsql
set search_path = pg_catalog, pg_temp
as $$
declare target public.users_account_registry%rowtype; target_level text;
begin
  if p_target is null or p_actor = p_target then
    raise exception 'Choose an account other than your own' using errcode = '22023';
  end if;
  select * into target from public.users_account_registry where id = p_target for update;
  if not found then
    raise exception 'Account not found' using errcode = 'P0002';
  end if;
  select a.level into target_level from cas_admin.authorities a where a.user_id = p_target;
  if target_level is not null then
    raise exception 'Administrator authority holders are changed through the controlled procedure' using errcode = '42501';
  end if;
  if p_actor_level = 'delegated' and target.role = 'super_admin' then
    raise exception 'Delegated administrators cannot change administrator accounts' using errcode = '42501';
  end if;
  return target;
end $$;

-- Sets an account's role and, for students, its single current CAS membership.
create or replace function cas_internal.apply_account_role(
  p_target uuid, p_role text, p_program_code text, p_year_level smallint, p_block_code text
) returns void language plpgsql
set search_path = pg_catalog, pg_temp
as $$
declare program text;
begin
  if p_role not in ('student', 'faculty', 'staff') then
    raise exception 'Choose student, faculty or staff' using errcode = '22023';
  end if;
  update public.student_program_memberships
    set is_current = false, ended_at = coalesce(ended_at, current_date)
    where student_id = p_target and is_current;
  if p_role = 'student' then
    select code into program from public.cas_programs where code = upper(btrim(coalesce(p_program_code, ''))) and is_active;
    if program is null then
      raise exception 'Choose an active CAS program for a student' using errcode = '22023';
    end if;
    if p_year_level is null or p_year_level not between 1 and 8 then
      raise exception 'Choose a year level from 1 to 8' using errcode = '22023';
    end if;
    insert into public.student_program_memberships (student_id, program_code, year_level, block_code, is_current, started_at)
    values (p_target, program, p_year_level, nullif(upper(btrim(coalesce(p_block_code, ''))), ''), true, current_date)
    on conflict (student_id, program_code, started_at) do update
      set year_level = excluded.year_level, block_code = excluded.block_code, is_current = true, ended_at = null;
    update public.users_account_registry set program_code = program, year_level = p_year_level where id = p_target;
  end if;
  -- The registry role column is app_role in the repository baseline and rbac_role_tier on the hosted project
  -- (same labels); populating from the row itself assigns the value in whichever type the column has.
  update public.users_account_registry u
    set role = (jsonb_populate_record(u, jsonb_build_object('role', p_role))).role, updated_at = now()
    where u.id = p_target;
end $$;

create or replace function cas_internal.account_snapshot(p_target uuid)
returns jsonb language sql stable
set search_path = pg_catalog, pg_temp
as $$
  select jsonb_build_object('role', u.role, 'state', u.state, 'verification_status', u.verification_status,
    'program_code', (select m.program_code from public.student_program_memberships m
                     where m.student_id = u.id and m.is_current order by m.started_at desc limit 1),
    'deleted', u.deleted_at is not null)
  from public.users_account_registry u where u.id = p_target
$$;

create or replace function cas_internal.role_label(p_role text)
returns text language sql immutable
set search_path = pg_catalog, pg_temp
as $$ select case p_role when 'student' then 'a student' when 'faculty' then 'faculty' when 'staff' then 'CAS staff' else p_role end $$;

-- Backend functions (service role) --------------------------------------------------
create or replace function public.admin_approve_cas_access(
  p_actor_id uuid, p_target_id uuid, p_role text, p_program_code text, p_year_level smallint,
  p_block_code text, p_reason text
) returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare level text; target public.users_account_registry%rowtype; previous jsonb; current jsonb;
begin
  perform set_config('cas_assist.actor_id', p_actor_id::text, true);
  level := cas_internal.require_admin_authority(p_actor_id);
  if level <> 'primary' then
    raise exception 'Only the primary administrator can approve CAS access' using errcode = '42501';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 5 and 500 then
    raise exception 'A reason of 5 to 500 characters is required' using errcode = '22023';
  end if;
  target := cas_internal.lock_account_target(p_actor_id, p_target_id, level);
  if target.deleted_at is not null or target.state <> 'active' or target.verification_status = 'verified' then
    raise exception 'Only a pending or declined registration can be approved' using errcode = '55000';
  end if;
  previous := cas_internal.account_snapshot(target.id);
  perform cas_internal.apply_account_role(target.id, p_role, p_program_code, p_year_level, p_block_code);
  update public.users_account_registry
    set verification_status = 'verified', verified_at = now(), verified_by = p_actor_id,
        rejection_reason = null, updated_at = now()
    where id = target.id;
  current := cas_internal.account_snapshot(target.id);
  insert into public.account_audit_events (target_id, actor_id, action, reason, old_values, new_values)
  values (target.id, p_actor_id, 'approve_access', btrim(p_reason), previous, current);
  perform cas_internal.notify(target.id, 'account', 'Your CAS Assist access is approved',
    'You can now use CAS Assist as ' || cas_internal.role_label(p_role) || '.', '/', 'account', target.id);
  return jsonb_build_object('id', target.id, 'action', 'approve_access') || current;
end $$;

create or replace function public.admin_decline_registration(p_actor_id uuid, p_target_id uuid, p_reason text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare level text; target public.users_account_registry%rowtype; previous jsonb; current jsonb;
begin
  perform set_config('cas_assist.actor_id', p_actor_id::text, true);
  level := cas_internal.require_admin_authority(p_actor_id);
  if p_reason is null or char_length(btrim(p_reason)) not between 5 and 500 then
    raise exception 'A reason of 5 to 500 characters is required' using errcode = '22023';
  end if;
  target := cas_internal.lock_account_target(p_actor_id, p_target_id, level);
  if target.deleted_at is not null or target.state <> 'active' or target.verification_status <> 'pending' then
    raise exception 'Only a pending registration can be declined' using errcode = '55000';
  end if;
  previous := cas_internal.account_snapshot(target.id);
  update public.users_account_registry
    set verification_status = 'rejected', rejection_reason = btrim(p_reason), updated_at = now()
    where id = target.id;
  current := cas_internal.account_snapshot(target.id);
  insert into public.account_audit_events (target_id, actor_id, action, reason, old_values, new_values)
  values (target.id, p_actor_id, 'decline_registration', btrim(p_reason), previous, current);
  return jsonb_build_object('id', target.id, 'action', 'decline_registration') || current;
end $$;

create or replace function public.admin_change_account_role(
  p_actor_id uuid, p_target_id uuid, p_role text, p_program_code text, p_year_level smallint,
  p_block_code text, p_reason text
) returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare level text; target public.users_account_registry%rowtype; previous jsonb; current jsonb;
begin
  perform set_config('cas_assist.actor_id', p_actor_id::text, true);
  level := cas_internal.require_admin_authority(p_actor_id);
  if level <> 'primary' then
    raise exception 'Only the primary administrator can change roles' using errcode = '42501';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 5 and 500 then
    raise exception 'A reason of 5 to 500 characters is required' using errcode = '22023';
  end if;
  target := cas_internal.lock_account_target(p_actor_id, p_target_id, level);
  if target.deleted_at is not null or target.state <> 'active' or target.verification_status <> 'verified' then
    raise exception 'Only an active, verified account can change role' using errcode = '55000';
  end if;
  if target.role = 'super_admin' then
    raise exception 'Administrator roles are changed through the controlled procedure' using errcode = '42501';
  end if;
  previous := cas_internal.account_snapshot(target.id);
  perform cas_internal.apply_account_role(target.id, p_role, p_program_code, p_year_level, p_block_code);
  current := cas_internal.account_snapshot(target.id);
  insert into public.account_audit_events (target_id, actor_id, action, reason, old_values, new_values)
  values (target.id, p_actor_id, 'change_role', btrim(p_reason), previous, current);
  perform cas_internal.notify(target.id, 'account', 'Your CAS Assist role changed',
    'Your account now uses CAS Assist as ' || cas_internal.role_label(p_role) || '.', '/', 'account', target.id);
  return jsonb_build_object('id', target.id, 'action', 'change_role') || current;
end $$;

-- Erases personal data and keeps a de-identified tombstone. Idempotent so the
-- backend can retry removing the sign-in identity.
create or replace function public.admin_delete_account(p_actor_id uuid, p_target_id uuid, p_reason text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare level text; target public.users_account_registry%rowtype; previous jsonb; ticket record;
begin
  perform set_config('cas_assist.actor_id', p_actor_id::text, true);
  level := cas_internal.require_admin_authority(p_actor_id);
  -- Permanent retirement of an account belongs to the primary administrator (specification section 15.1).
  if level <> 'primary' then
    raise exception 'Only the primary administrator can delete accounts' using errcode = '42501';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 5 and 500 then
    raise exception 'A reason of 5 to 500 characters is required' using errcode = '22023';
  end if;
  target := cas_internal.lock_account_target(p_actor_id, p_target_id, level);
  if target.deleted_at is not null then
    return jsonb_build_object('id', target.id, 'action', 'delete_account', 'already_deleted', true);
  end if;
  previous := cas_internal.account_snapshot(target.id);

  for ticket in
    select id, assigned_to from public.advising_ticket_pipeline
    where assigned_to = target.id and status <> 'resolved'
  loop
    update public.advising_ticket_pipeline set assigned_to = null, updated_at = now() where id = ticket.id;
    insert into public.ticket_routing_history (ticket_id, from_assignee, to_assignee, changed_by, reason)
    values (ticket.id, target.id, null, p_actor_id, 'Assignee account deleted');
  end loop;
  update public.student_program_memberships
    set is_current = false, ended_at = coalesce(ended_at, current_date)
    where student_id = target.id and is_current;
  update public.student_enrollments set state = 'dropped' where student_id = target.id and state = 'active';
  delete from public.web_push_subscriptions where user_id = target.id;
  delete from public.device_push_tokens where user_id = target.id;
  delete from public.user_notifications where user_id = target.id;

  update public.users_account_registry set
    display_name = 'Deleted account',
    email = 'deleted-' || target.id || '@accounts.invalid',
    student_number = null,
    program_code = null,
    year_level = null,
    state = 'archived_read_only',
    verification_status = 'rejected',
    rejection_reason = 'Account deleted',
    deleted_at = now(),
    deleted_by = p_actor_id,
    updated_at = now()
  where id = target.id;

  insert into public.account_audit_events (target_id, actor_id, action, reason, old_values, new_values)
  values (target.id, p_actor_id, 'delete_account', btrim(p_reason), previous, cas_internal.account_snapshot(target.id));
  return jsonb_build_object('id', target.id, 'action', 'delete_account', 'already_deleted', false);
end $$;

-- Account list for super administrators: server-side filtering and paging.
create or replace function public.admin_list_accounts(
  p_status text default 'all', p_role text default null, p_query text default null,
  p_limit integer default 25, p_offset integer default 0
) returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  page_size integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  page_offset integer := greatest(coalesce(p_offset, 0), 0);
  search text := nullif(lower(btrim(coalesce(p_query, ''))), '');
  result jsonb;
begin
  if not public.has_active_cas_access() or public.current_profile_role()::text is distinct from 'super_admin' then
    raise exception 'Super administrator access required' using errcode = '42501';
  end if;
  if coalesce(p_status, 'all') not in ('all', 'pending', 'active', 'read_only', 'revoked', 'declined', 'deleted') then
    raise exception 'Unknown account status filter' using errcode = '22023';
  end if;
  with filtered as (
    select u.*, a.level as authority_level,
      case
        when u.deleted_at is not null then 'deleted'
        when u.state = 'archived_read_only' and u.verification_status = 'rejected' then 'revoked'
        when u.state = 'archived_read_only' then 'read_only'
        when u.verification_status = 'pending' then 'pending'
        when u.verification_status = 'rejected' then 'declined'
        else 'active' end as account_status
    from public.users_account_registry u
    left join cas_admin.authorities a on a.user_id = u.id
    where (p_role is null or u.role::text = p_role)
      and (search is null
        or lower(u.display_name) like '%' || search || '%'
        or lower(u.email) like '%' || search || '%'
        or coalesce(u.student_number, '') like '%' || search || '%')
  ), scoped as (
    select * from filtered
    where coalesce(p_status, 'all') = 'all' and account_status <> 'deleted' or account_status = p_status
  )
  select jsonb_build_object(
    'total', (select count(*) from scoped),
    'pending', (select count(*) from filtered where account_status = 'pending'),
    'limit', page_size,
    'offset', page_offset,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'display_name', s.display_name, 'email', s.email, 'student_number', s.student_number,
        'role', s.role, 'state', s.state, 'verification_status', s.verification_status,
        'account_status', s.account_status, 'authority_level', s.authority_level,
        'reported_program', s.program_code, 'reported_year', s.year_level,
        'rejection_reason', s.rejection_reason, 'created_at', s.created_at, 'deleted_at', s.deleted_at,
        'membership', (select jsonb_build_object('program_code', m.program_code, 'year_level', m.year_level, 'block_code', m.block_code)
                       from public.student_program_memberships m
                       where m.student_id = s.id and m.is_current order by m.started_at desc limit 1)
      ) order by (s.account_status = 'pending') desc, s.created_at desc)
      from (select * from scoped order by (account_status = 'pending') desc, created_at desc
            limit page_size offset page_offset) s
    ), '[]'::jsonb)
  ) into result;
  return result;
end $$;

-- Program choices for the registration form, which runs before sign-in.
-- Only active program codes and names; the choice is self-reported and
-- access still comes only from an approved membership.
create or replace function public.list_registration_programs()
returns table (code text, name text) language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select p.code, p.name from public.cas_programs p where p.is_active order by p.name
$$;
revoke all on function public.list_registration_programs() from public;
grant execute on function public.list_registration_programs() to anon, authenticated;

-- Privileges ------------------------------------------------------------------------
revoke all on function public.protect_authority_identity() from public, anon, authenticated, service_role;
revoke all on function cas_internal.require_admin_authority(uuid) from public;
revoke all on function cas_internal.lock_account_target(uuid, uuid, text) from public;
revoke all on function cas_internal.apply_account_role(uuid, text, text, smallint, text) from public;
revoke all on function cas_internal.account_snapshot(uuid) from public;
revoke all on function cas_internal.role_label(text) from public;

do $$
declare signature text;
begin
  foreach signature in array array[
    'public.admin_approve_cas_access(uuid,uuid,text,text,smallint,text,text)',
    'public.admin_decline_registration(uuid,uuid,text)',
    'public.admin_change_account_role(uuid,uuid,text,text,smallint,text,text)',
    'public.admin_delete_account(uuid,uuid,text)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', signature);
    execute format('grant execute on function %s to service_role', signature);
  end loop;
end $$;
revoke all on function public.admin_list_accounts(text, text, text, integer, integer) from public, anon, service_role;
grant execute on function public.admin_list_accounts(text, text, text, integer, integer) to authenticated;

commit;
