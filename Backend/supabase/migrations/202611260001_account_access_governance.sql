-- Account access governance (approved 2026-11-26).
-- Super administrators can make a former student read-only, revoke access for any
-- non-primary account, and (primary only) restore access. Every change is atomic
-- with an immutable audit row. Additive only; run the preflight file first.
--
-- Read-only (`archived_read_only` + `verified`) keeps the history access defined by
-- `has_cas_history_access()`. It is limited to students: personnel read access comes
-- from role-based policies, so former faculty, staff or administrators must be revoked
-- (`archived_read_only` + `rejected`), which removes all CAS data access.
begin;

create table public.account_audit_events (
  id bigint generated always as identity primary key,
  target_id uuid not null references public.users_account_registry(id) on delete restrict,
  actor_id uuid not null references public.users_account_registry(id) on delete restrict,
  action text not null check (action in ('make_read_only', 'revoke_access', 'restore_access')),
  reason text not null check (char_length(btrim(reason)) between 5 and 500),
  old_values jsonb not null,
  new_values jsonb not null,
  created_at timestamptz not null default now()
);

create index account_audit_events_target_idx on public.account_audit_events (target_id, created_at desc);

create trigger account_audit_immutable
before update or delete on public.account_audit_events
for each row execute function public.prevent_audit_mutation();

alter table public.account_audit_events enable row level security;

-- Clients may only read, and only as an active super administrator. Writes happen
-- exclusively inside admin_set_account_access(). TRUNCATE bypasses row triggers.
revoke all on public.account_audit_events from public, anon, authenticated;
revoke update, delete, truncate, references, trigger on public.account_audit_events from service_role;
grant select on public.account_audit_events to authenticated;

create policy account_audit_admin_read on public.account_audit_events
for select to authenticated
using (public.current_profile_role() = 'super_admin' and public.has_active_cas_access());

create function public.admin_set_account_access(
  p_actor_id uuid,
  p_target_id uuid,
  p_action text,
  p_reason text
) returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  actor_level text;
  target_level text;
  target public.users_account_registry%rowtype;
  previous jsonb;
  current jsonb;
begin
  if p_action is null or p_action not in ('make_read_only', 'revoke_access', 'restore_access') then
    raise exception 'Invalid account access action' using errcode = '22023';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 5 and 500 then
    raise exception 'A reason of 5 to 500 characters is required' using errcode = '22023';
  end if;
  if p_actor_id is null or p_target_id is null or p_actor_id = p_target_id then
    raise exception 'Invalid actor or target' using errcode = '22023';
  end if;

  -- The backend authorizes with get_admin_authority_context() first. Re-check the
  -- actor's current authority inside the same transaction as the change.
  select a.level::text into actor_level
  from cas_admin.authorities a
  join public.users_account_registry u on u.id = a.user_id
  where a.user_id = p_actor_id
    and u.role = 'super_admin' and u.state = 'active' and u.verification_status = 'verified';
  if actor_level is null then
    raise exception 'Administrative authority required' using errcode = '42501';
  end if;
  if p_action = 'restore_access' and actor_level <> 'primary' then
    raise exception 'Only the primary administrator can restore access' using errcode = '42501';
  end if;

  select * into target from public.users_account_registry where id = p_target_id for update;
  if not found then
    raise exception 'Account not found' using errcode = 'P0002';
  end if;

  select a.level::text into target_level from cas_admin.authorities a where a.user_id = p_target_id;
  if target_level = 'primary' then
    raise exception 'The primary administrator cannot be changed here' using errcode = '42501';
  end if;
  if actor_level = 'delegated' and (target.role = 'super_admin' or target_level is not null) then
    raise exception 'Delegated administrators cannot change administrator accounts' using errcode = '42501';
  end if;

  previous := jsonb_build_object('role', target.role, 'state', target.state, 'verification_status', target.verification_status);

  if p_action = 'make_read_only' then
    if target.role <> 'student' then
      raise exception 'Read-only applies to students; revoke access for personnel' using errcode = '55000';
    end if;
    if target.state <> 'active' or target.verification_status <> 'verified' then
      raise exception 'Only an active, verified student can be made read-only' using errcode = '55000';
    end if;
    update public.users_account_registry
      set state = 'archived_read_only', updated_at = now()
      where id = p_target_id;
  elsif p_action = 'revoke_access' then
    if target.state = 'archived_read_only' and target.verification_status = 'rejected' then
      raise exception 'Access is already revoked' using errcode = '55000';
    end if;
    update public.users_account_registry
      set state = 'archived_read_only', verification_status = 'rejected',
          rejection_reason = btrim(p_reason), updated_at = now()
      where id = p_target_id;
  else
    if target.state = 'active' and target.verification_status = 'verified' then
      raise exception 'Access is already active' using errcode = '55000';
    end if;
    update public.users_account_registry
      set state = 'active', verification_status = 'verified', rejection_reason = null,
          verified_at = now(), verified_by = p_actor_id, updated_at = now()
      where id = p_target_id;
  end if;

  select jsonb_build_object('role', u.role, 'state', u.state, 'verification_status', u.verification_status)
    into current from public.users_account_registry u where u.id = p_target_id;

  insert into public.account_audit_events (target_id, actor_id, action, reason, old_values, new_values)
  values (p_target_id, p_actor_id, p_action, btrim(p_reason), previous, current);

  return jsonb_build_object('id', p_target_id, 'action', p_action) || current;
end $$;

revoke all on function public.admin_set_account_access(uuid, uuid, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_set_account_access(uuid, uuid, text, text) to service_role;

comment on function public.admin_set_account_access(uuid, uuid, text, text) is
  'Backend-only. Actor UUID must come from a freshly validated Auth token and authorizeAdminAction(). Changes access state and writes an immutable account_audit_events row in one transaction.';

commit;
