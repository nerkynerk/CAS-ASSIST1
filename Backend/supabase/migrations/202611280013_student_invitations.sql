-- Invitation-based onboarding and Admin1 approval (specification sections 11-13).
--
-- student_invitations tracks delivery separately from the account and the enrollment:
--   queued -> sending -> sent | failed (retried) -> accepted | revoked; a sent invitation past expires_at is expired.
-- The activation token is created by the backend at send time; only its SHA-256 is stored. A resend
-- replaces it, so an older link stops working; after acceptance, revocation or expiry the fingerprint is kept
-- only so a reused link can be told apart, and the status forbids any further use. Accepting proves control of the institutional mailbox, links the
-- registry identity to the account and copies the registrar's student number to it. Access still needs Admin1:
-- registry_approval_queue cross-checks every invited student deterministically, and registry_approve_students
-- re-checks each one under lock before granting the student role and the current-term membership.
-- Additive: one new table, one new nullable column, service-only functions.
begin;

alter table public.users_account_registry add column if not exists profile_completed_at timestamptz;

create table public.student_invitations (
  id uuid primary key default gen_random_uuid(),
  registry_id uuid not null references public.student_registry(id),
  email text not null check (email = lower(email) and email ~ '^[^@[:space:]]+@neu[.]edu[.]ph$'),
  status text not null default 'queued'
    check (status in ('queued', 'sending', 'sent', 'failed', 'accepted', 'expired', 'revoked')),
  token_hash text unique check (token_hash is null or token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz,
  attempts integer not null default 0 check (attempts >= 0),
  last_error text check (last_error is null or char_length(last_error) <= 200),
  claimed_at timestamptz,
  sent_at timestamptz,
  accepted_at timestamptz,
  accepted_account_id uuid references public.users_account_registry(id),
  revoked_at timestamptz,
  created_by uuid not null references public.users_account_registry(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'sent' or (token_hash is not null and expires_at is not null))
);
-- At most one invitation in flight per registry student; resends reuse it.
create unique index student_invitations_one_open on public.student_invitations (registry_id)
  where status in ('queued', 'sending', 'sent', 'failed');
create index student_invitations_queue on public.student_invitations (status, claimed_at);

alter table public.student_invitations enable row level security;
revoke all on table public.student_invitations from public, anon, authenticated;
grant select on table public.student_invitations to service_role;
create trigger student_invitations_updated_at before update on public.student_invitations
  for each row execute function public.set_updated_at();

alter table public.audit_events drop constraint audit_events_entity_type_check;
alter table public.audit_events add constraint audit_events_entity_type_check check (entity_type in
  ('document_request', 'announcement', 'calendar_event', 'campus_room', 'spatial_log', 'knowledge_document',
   'academic_term', 'roster_import', 'student_invitation'));

-- Helpers ---------------------------------------------------------------------------------------
create or replace function cas_internal.invitation_audit(p_actor uuid, p_invitation uuid, p_action text, p_old text, p_new text, p_reason text default null)
returns void language sql
set search_path = pg_catalog, pg_temp
as $$
  insert into public.audit_events (entity_type, entity_id, action, actor_id, old_data, new_data)
  values ('student_invitation', p_invitation::text, p_action, p_actor,
          case when p_old is null then null else jsonb_build_object('status', p_old) end,
          jsonb_strip_nulls(jsonb_build_object('status', p_new, 'reason', p_reason)))
$$;

-- Readiness for approval, from current facts only (section 13).
create or replace function cas_internal.registry_readiness(p_registry_id uuid)
returns jsonb language plpgsql stable
set search_path = pg_catalog, pg_temp
as $$
declare
  student public.student_registry%rowtype;
  account public.users_account_registry%rowtype;
  enrollment public.student_term_enrollments%rowtype;
  program_active boolean;
  invitation public.student_invitations%rowtype;
  has_membership boolean;
  readiness text;
  reason text;
begin
  select * into student from public.student_registry where id = p_registry_id;
  select * into account from public.users_account_registry where id = student.account_id;
  select e.* into enrollment from public.student_term_enrollments e
    join public.academic_terms t on t.id = e.term_id and t.is_current where e.registry_id = p_registry_id;
  select p.is_active into program_active from public.cas_programs p where p.code = enrollment.program_code;
  select * into invitation from public.student_invitations where registry_id = p_registry_id
    order by created_at desc limit 1;
  has_membership := exists (select 1 from public.student_program_memberships m
                            where m.student_id = account.id and m.is_current);

  if account.id is not null and account.deleted_at is not null then
    readiness := 'manual_review'; reason := 'The linked account was deleted';
  elsif account.id is not null and account.verification_status = 'verified' and account.state = 'active' and has_membership then
    readiness := 'approved';
  elsif account.id is not null and (account.role <> 'student' or lower(account.email) <> student.institutional_email
        or (account.student_number is not null and account.student_number <> student.student_number)) then
    readiness := 'identity_conflict'; reason := 'The account does not match the registrar identity';
  elsif enrollment.id is null or enrollment.enrollment_status <> 'enrolled' then
    readiness := 'enrollment_conflict'; reason := 'Not enrolled in the current term';
  elsif not coalesce(program_active, false) then
    readiness := 'invalid_membership'; reason := 'The program is no longer active';
  elsif account.id is null then
    readiness := 'awaiting_email_verification';
    reason := case when invitation.id is null then 'Not invited yet'
                   when invitation.status = 'sent' and invitation.expires_at < now() then 'Invitation expired'
                   else 'Invitation not accepted yet' end;
  elsif account.profile_completed_at is null and account.verification_status <> 'verified' then
    readiness := 'awaiting_profile';
    reason := 'The student has not accepted the invitation and confirmed their details';
  elsif account.verification_status = 'rejected' then
    readiness := 'manual_review'; reason := 'The account was declined before';
  elsif account.verification_status = 'verified' then
    -- A former student who is back on the roster: approval restores access with the new membership.
    readiness := 'ready'; reason := 'Returning student';
  else
    readiness := 'ready';
  end if;
  return jsonb_build_object('readiness', readiness, 'reason', reason);
end $$;

-- Queue, resend, revoke (Admin1) -------------------------------------------------------------------
create or replace function public.registry_queue_invitations(p_actor_id uuid, p_registry_ids uuid[], p_batch_id uuid)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare queued integer := 0; candidates integer; current_term uuid; invitation uuid; candidate record;
begin
  perform cas_internal.require_primary_admin(p_actor_id, 'Only the primary administrator can invite students');
  select id into current_term from public.academic_terms where is_current;
  if current_term is null then
    raise exception 'Set a current term before inviting students' using errcode = '55000';
  end if;
  -- Expired invitations free their slot so a new one can be queued.
  update public.student_invitations set status = 'expired'
    where status = 'sent' and expires_at < now();

  select count(*) into candidates from public.student_registry s
    where (p_registry_ids is null or s.id = any(p_registry_ids))
      and (p_batch_id is null or exists (select 1 from public.roster_import_rows r
                                         where r.batch_id = p_batch_id and r.registry_id = s.id and r.applied));

  for candidate in
    select s.id, s.institutional_email from public.student_registry s
    join public.student_term_enrollments e on e.registry_id = s.id and e.term_id = current_term and e.enrollment_status = 'enrolled'
    join public.cas_programs p on p.code = e.program_code and p.is_active
    left join public.users_account_registry u on u.id = s.account_id
    where (p_registry_ids is null or s.id = any(p_registry_ids))
      and (p_batch_id is null or exists (select 1 from public.roster_import_rows r
                                         where r.batch_id = p_batch_id and r.registry_id = s.id and r.applied))
      and (u.id is null or (u.profile_completed_at is null and u.verification_status <> 'verified' and u.deleted_at is null))
      and not exists (select 1 from public.student_invitations i
                      where i.registry_id = s.id and i.status in ('queued', 'sending', 'sent', 'failed'))
    order by s.last_name, s.first_name
  loop
    insert into public.student_invitations (registry_id, email, created_by)
    values (candidate.id, candidate.institutional_email, p_actor_id)
    returning id into invitation;
    perform cas_internal.invitation_audit(p_actor_id, invitation, 'insert', null, 'queued');
    queued := queued + 1;
  end loop;
  return jsonb_build_object('queued', queued, 'skipped', candidates - queued);
end $$;

create or replace function public.registry_resend_invitation(p_actor_id uuid, p_invitation_id uuid)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare invitation public.student_invitations%rowtype; previous text;
begin
  perform cas_internal.require_primary_admin(p_actor_id, 'Only the primary administrator can resend invitations');
  select * into invitation from public.student_invitations where id = p_invitation_id for update;
  if invitation.id is null then raise exception 'Invitation not found' using errcode = 'P0002'; end if;
  if invitation.status in ('accepted', 'revoked', 'expired') then
    raise exception 'This invitation is closed; invite the student again' using errcode = '55000';
  end if;
  previous := invitation.status;
  update public.student_invitations
    set status = 'queued', token_hash = null, expires_at = null, attempts = 0, last_error = null, claimed_at = null
    where id = invitation.id;
  perform cas_internal.invitation_audit(p_actor_id, invitation.id, 'update', previous, 'queued');
  return jsonb_build_object('id', invitation.id, 'status', 'queued');
end $$;

create or replace function public.registry_revoke_invitation(p_actor_id uuid, p_invitation_id uuid, p_reason text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare invitation public.student_invitations%rowtype;
begin
  perform cas_internal.require_primary_admin(p_actor_id, 'Only the primary administrator can revoke invitations');
  if p_reason is null or char_length(btrim(p_reason)) not between 5 and 500 then
    raise exception 'A reason of 5 to 500 characters is required' using errcode = '22023';
  end if;
  select * into invitation from public.student_invitations where id = p_invitation_id for update;
  if invitation.id is null then raise exception 'Invitation not found' using errcode = 'P0002'; end if;
  if invitation.status not in ('queued', 'sending', 'sent', 'failed') then
    raise exception 'Only an invitation that has not been accepted can be revoked' using errcode = '55000';
  end if;
  update public.student_invitations set status = 'revoked', revoked_at = now() where id = invitation.id;
  perform cas_internal.invitation_audit(p_actor_id, invitation.id, 'update', invitation.status, 'revoked', btrim(p_reason));
  return jsonb_build_object('id', invitation.id, 'status', 'revoked');
end $$;

-- Delivery worker (backend only) --------------------------------------------------------------------
-- Claims invitations to send now: new ones, failed ones after a growing wait (at most 5 attempts), and ones
-- left in "sending" by an interrupted worker. Concurrent workers never claim the same row.
create or replace function public.registry_claim_invitations(p_limit integer, p_daily_limit integer)
returns table (id uuid, email text, first_name text, last_name text)
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare allowance integer;
begin
  allowance := least(greatest(coalesce(p_limit, 20), 1), 100);
  if p_daily_limit is not null then
    allowance := least(allowance, greatest(p_daily_limit - (select count(*)::int from public.student_invitations i
                                                            where i.sent_at > now() - interval '24 hours'), 0));
  end if;
  return query
  with claimable as (
    select i.id from public.student_invitations i
    where i.status = 'queued'
       or (i.status = 'failed' and i.attempts < 5 and i.claimed_at < now() - make_interval(mins => 5 * i.attempts))
       or (i.status = 'sending' and i.claimed_at < now() - interval '10 minutes')
    order by i.created_at
    limit allowance
    for update skip locked
  ), claimed as (
    update public.student_invitations i
      set status = 'sending', claimed_at = now(), attempts = i.attempts + 1
      from claimable c where i.id = c.id
      returning i.id, i.email, i.registry_id
  )
  select c.id, c.email, s.first_name, s.last_name
  from claimed c join public.student_registry s on s.id = c.registry_id;
end $$;

create or replace function public.registry_record_invitation_delivery(p_invitation_id uuid, p_token_hash text, p_error text)
returns text language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare outcome text;
begin
  if p_error is null then
    if coalesce(p_token_hash, '') !~ '^[0-9a-f]{64}$' then
      raise exception 'A token fingerprint is required' using errcode = '22023';
    end if;
    update public.student_invitations
      set status = 'sent', token_hash = p_token_hash, sent_at = now(), expires_at = now() + interval '7 days', last_error = null
      where id = p_invitation_id and status = 'sending'
      returning status into outcome;
  else
    update public.student_invitations
      set status = 'failed', token_hash = null, last_error = left(p_error, 200)
      where id = p_invitation_id and status = 'sending'
      returning status into outcome;
  end if;
  -- A revoke or resend while sending wins; the email's link is then not valid.
  return coalesce(outcome, 'superseded');
end $$;

-- Activation (public endpoints call these with a token fingerprint) ----------------------------------
create or replace function public.invitation_inspect(p_token_hash text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare invitation public.student_invitations%rowtype; student public.student_registry%rowtype;
        enrollment public.student_term_enrollments%rowtype; existing_account uuid; state text;
begin
  select * into invitation from public.student_invitations where token_hash = p_token_hash;
  if invitation.id is null then
    return jsonb_build_object('state', 'invalid');
  end if;
  state := case when invitation.status = 'sent' and invitation.expires_at > now() then 'valid'
                when invitation.status in ('sent', 'expired') then 'expired'
                when invitation.status = 'accepted' then 'used'
                when invitation.status = 'revoked' then 'revoked'
                else 'invalid' end;
  if state <> 'valid' then
    return jsonb_build_object('state', state);
  end if;
  select * into student from public.student_registry where id = invitation.registry_id;
  select e.* into enrollment from public.student_term_enrollments e
    join public.academic_terms t on t.id = e.term_id and t.is_current where e.registry_id = student.id;
  select u.id into existing_account from public.users_account_registry u
    where lower(u.email) = invitation.email and u.deleted_at is null;
  return jsonb_build_object(
    'state', 'valid',
    'expires_at', invitation.expires_at,
    'existing_account_id', existing_account,
    'student', jsonb_build_object(
      'first_name', student.first_name, 'middle_name', student.middle_name, 'last_name', student.last_name,
      'student_number', student.student_number, 'email', student.institutional_email,
      'program_code', enrollment.program_code,
      'program_name', (select name from public.cas_programs where code = enrollment.program_code),
      'year_level', enrollment.year_level, 'block_code', enrollment.block_code,
      'term', (select cas_internal.term_label(t.academic_year, t.semester) from public.academic_terms t where t.id = enrollment.term_id)));
end $$;

create or replace function public.invitation_accept(p_token_hash text, p_account_id uuid, p_display_name text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare invitation public.student_invitations%rowtype; student public.student_registry%rowtype;
        account public.users_account_registry%rowtype; display text;
begin
  select * into invitation from public.student_invitations where token_hash = p_token_hash for update;
  if invitation.id is null or invitation.status <> 'sent' then
    raise exception 'This invitation link is no longer valid' using errcode = '55000';
  end if;
  if invitation.expires_at <= now() then
    raise exception 'This invitation has expired' using errcode = '55000';
  end if;
  select * into student from public.student_registry where id = invitation.registry_id for update;
  select * into account from public.users_account_registry where id = p_account_id for update;
  if account.id is null or lower(account.email) <> invitation.email or account.deleted_at is not null then
    raise exception 'The account does not belong to this invitation' using errcode = '42501';
  end if;
  if account.role <> 'student' then
    raise exception 'A faculty, staff or administrator account cannot accept a student invitation' using errcode = '42501';
  end if;
  if student.account_id is not null and student.account_id <> account.id then
    raise exception 'This registry student is linked to another account' using errcode = '55000';
  end if;
  if account.student_number is not null and account.student_number <> student.student_number then
    raise exception 'The account has a different student number; ask the CAS office to review it' using errcode = '55000';
  end if;
  if exists (select 1 from public.users_account_registry u
             where u.student_number = student.student_number and u.id <> account.id and u.deleted_at is null) then
    raise exception 'This student number belongs to another account; ask the CAS office to review it' using errcode = '55000';
  end if;

  display := nullif(left(regexp_replace(btrim(coalesce(p_display_name, '')), '\s+', ' ', 'g'), 120), '');
  update public.student_registry set account_id = account.id where id = student.id;
  update public.users_account_registry
    set student_number = student.student_number,
        display_name = coalesce(display, account.display_name),
        profile_completed_at = now(), updated_at = now()
    where id = account.id;
  update public.student_invitations
    set status = 'accepted', accepted_at = now(), accepted_account_id = account.id
    where id = invitation.id;
  perform cas_internal.invitation_audit(account.id, invitation.id, 'update', 'sent', 'accepted');
  return jsonb_build_object('state', 'accepted', 'account_id', account.id);
end $$;

-- Lists and approval (Admin1 and Admin2 read; Admin1 approves) --------------------------------------------
create or replace function public.registry_list_invitations(
  p_actor_id uuid, p_status text, p_query text, p_limit integer, p_offset integer
) returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare page_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
        page_offset integer := greatest(coalesce(p_offset, 0), 0);
        wanted text := nullif(btrim(coalesce(p_status, '')), '');
        pattern text := '%' || replace(replace(replace(btrim(coalesce(p_query, '')), '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  perform cas_internal.require_admin_authority(p_actor_id);
  update public.student_invitations set status = 'expired'
    where status = 'sent' and expires_at < now();
  return (
    with listed as (
      select i.*, s.first_name, s.last_name, s.student_number from public.student_invitations i
      join public.student_registry s on s.id = i.registry_id
      where (wanted is null or i.status = wanted)
        and (btrim(coalesce(p_query, '')) = '' or s.student_number ilike pattern or i.email ilike pattern
             or (s.first_name || ' ' || s.last_name) ilike pattern)
    )
    select jsonb_build_object(
      'total', (select count(*) from listed), 'limit', page_limit, 'offset', page_offset,
      'counts', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb)
                 from (select status, count(*) n from public.student_invitations group by status) c),
      'items', coalesce((select jsonb_agg(jsonb_build_object(
          'id', l.id, 'registry_id', l.registry_id, 'email', l.email, 'first_name', l.first_name, 'last_name', l.last_name,
          'student_number', l.student_number, 'status', l.status, 'attempts', l.attempts, 'last_error', l.last_error,
          'sent_at', l.sent_at, 'expires_at', l.expires_at, 'accepted_at', l.accepted_at, 'created_at', l.created_at)
          order by l.created_at desc)
        from (select * from listed order by created_at desc limit page_limit offset page_offset) l), '[]'::jsonb)));
end $$;

create or replace function public.registry_approval_queue(
  p_actor_id uuid, p_readiness text, p_limit integer, p_offset integer
) returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp
as $$
declare page_limit integer := least(greatest(coalesce(p_limit, 25), 1), 200);
        page_offset integer := greatest(coalesce(p_offset, 0), 0);
        wanted text := nullif(btrim(coalesce(p_readiness, '')), '');
begin
  perform cas_internal.require_admin_authority(p_actor_id);
  return (
    with evaluated as (
      select s.id, s.first_name, s.middle_name, s.last_name, s.student_number, s.institutional_email, s.account_id,
             cas_internal.registry_readiness(s.id) as r
      from public.student_registry s
      where exists (select 1 from public.student_invitations i where i.registry_id = s.id) or s.account_id is not null
    ), open_items as (
      select * from evaluated where r ->> 'readiness' <> 'approved'
    ), wanted_items as (
      select * from open_items where wanted is null or r ->> 'readiness' = wanted
    )
    select jsonb_build_object(
      'total', (select count(*) from wanted_items), 'limit', page_limit, 'offset', page_offset,
      'counts', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb)
                 from (select r ->> 'readiness' k, count(*) n from open_items group by 1) c),
      'items', coalesce((select jsonb_agg(jsonb_build_object(
          'registry_id', w.id, 'first_name', w.first_name, 'middle_name', w.middle_name, 'last_name', w.last_name,
          'student_number', w.student_number, 'email', w.institutional_email, 'account_id', w.account_id,
          'readiness', w.r ->> 'readiness', 'reason', w.r ->> 'reason') order by w.last_name, w.first_name)
        from (select * from wanted_items order by last_name, first_name limit page_limit offset page_offset) w), '[]'::jsonb)));
end $$;

create or replace function public.registry_approve_students(p_actor_id uuid, p_registry_ids uuid[], p_reason text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare student public.student_registry%rowtype; enrollment public.student_term_enrollments%rowtype;
        readiness jsonb; previous jsonb; current jsonb; approved integer := 0; skipped jsonb := '[]'::jsonb;
        candidate_id uuid;
begin
  perform cas_internal.require_primary_admin(p_actor_id, 'Only the primary administrator can approve students');
  if p_reason is null or char_length(btrim(p_reason)) not between 5 and 500 then
    raise exception 'A reason of 5 to 500 characters is required' using errcode = '22023';
  end if;
  if p_registry_ids is null or cardinality(p_registry_ids) = 0 or cardinality(p_registry_ids) > 500 then
    raise exception 'Choose between 1 and 500 students' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('cas_assist.student_registry'));
  foreach candidate_id in array (select array_agg(distinct x) from unnest(p_registry_ids) x) loop
    select * into student from public.student_registry where id = candidate_id for update;
    if student.id is null then
      skipped := skipped || jsonb_build_object('registry_id', candidate_id, 'reason', 'Not in the registry');
      continue;
    end if;
    -- Revalidate now: a stale approval list cannot grant access.
    perform 1 from public.users_account_registry where id = student.account_id for update;
    readiness := cas_internal.registry_readiness(student.id);
    if readiness ->> 'readiness' <> 'ready' or student.account_id = p_actor_id then
      skipped := skipped || jsonb_build_object('registry_id', student.id,
        'reason', coalesce(readiness ->> 'reason', 'Not ready for approval'));
      continue;
    end if;
    select e.* into enrollment from public.student_term_enrollments e
      join public.academic_terms t on t.id = e.term_id and t.is_current where e.registry_id = student.id;
    perform set_config('cas_assist.actor_id', p_actor_id::text, true);
    previous := cas_internal.account_snapshot(student.account_id);
    perform cas_internal.apply_account_role(student.account_id, 'student', enrollment.program_code,
      enrollment.year_level, enrollment.block_code);
    update public.users_account_registry
      set verification_status = 'verified', verified_at = now(), verified_by = p_actor_id, rejection_reason = null,
          state = 'active', student_number = coalesce(student_number, student.student_number), updated_at = now()
      where id = student.account_id;
    current := cas_internal.account_snapshot(student.account_id);
    insert into public.account_audit_events (target_id, actor_id, action, reason, old_values, new_values)
    values (student.account_id, p_actor_id, 'approve_access', btrim(p_reason), previous,
            current || jsonb_build_object('registry_id', student.id, 'term_id', enrollment.term_id,
                                          'source_batch_id', enrollment.source_batch_id));
    perform cas_internal.notify(student.account_id, 'account', 'Your CAS Assist access is approved',
      'You can now use CAS Assist as a student.', '/', 'account', student.account_id);
    approved := approved + 1;
  end loop;
  return jsonb_build_object('approved', approved, 'skipped', skipped);
end $$;

-- Grants ------------------------------------------------------------------------------------------------
revoke all on function cas_internal.invitation_audit(uuid, uuid, text, text, text, text) from public;
revoke all on function cas_internal.registry_readiness(uuid) from public;
do $$
declare signature text;
begin
  foreach signature in array array[
    'public.registry_queue_invitations(uuid,uuid[],uuid)',
    'public.registry_resend_invitation(uuid,uuid)',
    'public.registry_revoke_invitation(uuid,uuid,text)',
    'public.registry_claim_invitations(integer,integer)',
    'public.registry_record_invitation_delivery(uuid,text,text)',
    'public.invitation_inspect(text)',
    'public.invitation_accept(text,uuid,text)',
    'public.registry_list_invitations(uuid,text,text,integer,integer)',
    'public.registry_approval_queue(uuid,text,integer,integer)',
    'public.registry_approve_students(uuid,uuid[],text)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', signature);
    execute format('grant execute on function %s to service_role', signature);
  end loop;
end $$;

commit;
