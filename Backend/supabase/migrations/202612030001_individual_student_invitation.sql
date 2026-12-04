-- Individual student onboarding without a CSV (late enrollees).
--
-- Admin1 looks a student up by student number and institutional email, and when the
-- Registrar-verified student is missing from the registry, enters their details once.
-- The entry is not a second registry: it is staged as a one-row roster batch marked
-- 'manual' and runs through the same registry_stage_import -> classify_roster_batch ->
-- registry_confirm_import path as a CSV, so identity matching, account linking, conflict
-- rules and the one-enrollment-per-term upsert are exactly the roster's. A later CSV
-- that lists the same student classifies the row as matched or update, never new.
-- The invitation is the existing registry_queue_invitations, so there is still one open
-- invitation per student and the existing delivery, resend and approval steps apply.
--
-- Additive: one column with a default, three functions. Service role only; Admin1 writes
-- (rechecked here), Admin1 and Admin2 may look up.
begin;

alter table public.roster_import_batches
  add column if not exists source text not null default 'csv' check (source in ('csv', 'manual'));

-- Where one registry student stands: details, current-term enrollment, account, latest invitation, readiness.
create or replace function cas_internal.registry_student_status(p_registry_id uuid)
returns jsonb language sql stable
set search_path = pg_catalog, pg_temp
as $$
  select jsonb_build_object(
    'id', s.id, 'student_number', s.student_number, 'institutional_email', s.institutional_email,
    'first_name', s.first_name, 'middle_name', s.middle_name, 'last_name', s.last_name,
    'enrollment', case when e.id is null then null else jsonb_build_object(
      'program_code', e.program_code, 'year_level', e.year_level, 'block_code', e.block_code,
      'enrollment_status', e.enrollment_status) end,
    'account', case when u.id is null then null else jsonb_build_object(
      'id', u.id, 'verification_status', u.verification_status, 'state', u.state,
      'deleted', u.deleted_at is not null) end,
    'invitation', (select jsonb_build_object('id', i.id, 'status',
                     case when i.status = 'sent' and i.expires_at < now() then 'expired' else i.status end,
                     'sent_at', i.sent_at, 'expires_at', i.expires_at, 'accepted_at', i.accepted_at,
                     'attempts', i.attempts, 'last_error', i.last_error)
                   from public.student_invitations i where i.registry_id = s.id
                   order by i.created_at desc limit 1),
    'readiness', cas_internal.registry_readiness(s.id))
  from public.student_registry s
  left join public.academic_terms t on t.is_current
  left join public.student_term_enrollments e on e.registry_id = s.id and e.term_id = t.id
  left join public.users_account_registry u on u.id = s.account_id
  where s.id = p_registry_id
$$;

-- Lookup before adding (Admin1 and Admin2). Read only; the write re-checks everything.
create or replace function public.registry_lookup_student(p_actor_id uuid, p_student_number text, p_email text)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  number_value text := regexp_replace(coalesce(p_student_number, ''), '\s', '', 'g');
  email_value text := lower(btrim(coalesce(p_email, '')));
  by_number public.student_registry%rowtype;
  by_email public.student_registry%rowtype;
  account_by_email public.users_account_registry%rowtype;
  account_by_number public.users_account_registry%rowtype;
begin
  perform cas_internal.require_admin_authority(p_actor_id);
  if number_value = '' or email_value = '' then
    raise exception 'Enter both the student number and the institutional email' using errcode = '22023';
  end if;
  select * into by_number from public.student_registry where student_number = number_value;
  select * into by_email from public.student_registry where institutional_email = email_value;

  if by_number.id is not null and by_number.id is not distinct from by_email.id then
    return jsonb_build_object('result', 'found', 'student', cas_internal.registry_student_status(by_number.id));
  end if;
  if by_number.id is not null or by_email.id is not null then
    return jsonb_build_object('result', 'conflict', 'reason', case
      when by_email.id is null then 'This student number is already registered to ' || by_number.institutional_email || '.'
      when by_number.id is null then 'This email is already registered to student number ' || by_email.student_number || '.'
      else 'The student number and the email belong to two different registry students.' end);
  end if;

  -- Not in the registry. A sign-in account may already exist; say whether it can be reused.
  select * into account_by_email from public.users_account_registry where lower(email) = email_value and deleted_at is null;
  select * into account_by_number from public.users_account_registry where student_number = number_value and deleted_at is null;
  if account_by_email.id is not null and account_by_email.role <> 'student' then
    return jsonb_build_object('result', 'conflict', 'reason', 'This email belongs to a faculty, staff or administrator account.');
  end if;
  if account_by_email.id is not null and account_by_email.student_number is not null
     and account_by_email.student_number <> number_value then
    return jsonb_build_object('result', 'conflict', 'reason', 'The sign-in account with this email has a different student number.');
  end if;
  if account_by_number.id is not null and account_by_number.id is distinct from account_by_email.id then
    return jsonb_build_object('result', 'conflict', 'reason', 'This student number belongs to a sign-in account with a different email.');
  end if;
  return jsonb_build_object('result', 'not_found', 'existing_account', account_by_email.id is not null,
    'current_term', (select cas_internal.term_json(t) from public.academic_terms t where t.is_current));
end $$;

-- Adds (or re-confirms) one Registrar-verified student for the current term and queues their invitation.
-- Safe to repeat: the same entry is the same batch, and an open invitation is never duplicated.
create or replace function public.registry_invite_student(p_actor_id uuid, p_student jsonb, p_enrollment_confirmed boolean)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  term public.academic_terms%rowtype;
  entry jsonb;
  fingerprint text;
  staged jsonb;
  entry_batch uuid;
  row_result public.roster_import_rows%rowtype;
  batch_status text;
  queued jsonb;
  outcome text;
begin
  perform cas_internal.require_primary_admin(p_actor_id, 'Only the primary administrator can add or invite students');
  if p_enrollment_confirmed is distinct from true then
    raise exception 'Confirm that the Registrar enrollment was checked before adding the student' using errcode = '22023';
  end if;
  if p_student is null or jsonb_typeof(p_student) <> 'object' then
    raise exception 'Enter the student''s details' using errcode = '22023';
  end if;
  -- One registry writer at a time (the same lock as roster confirmation), so repeated clicks serialise.
  perform pg_advisory_xact_lock(hashtext('cas_assist.student_registry'));
  select * into term from public.academic_terms where is_current;
  if term.id is null then
    raise exception 'Set a current term before adding students' using errcode = '55000';
  end if;

  -- The same fields a roster row carries; an individual entry is always an enrolled student this term.
  entry := jsonb_build_object(
    'row_number', 1,
    'student_number', coalesce(p_student ->> 'student_number', ''),
    'first_name', coalesce(p_student ->> 'first_name', ''),
    'middle_name', coalesce(p_student ->> 'middle_name', ''),
    'last_name', coalesce(p_student ->> 'last_name', ''),
    'institutional_email', coalesce(p_student ->> 'institutional_email', ''),
    'program_code', coalesce(p_student ->> 'program_code', ''),
    'year_level', coalesce(p_student ->> 'year_level', ''),
    'block_code', coalesce(p_student ->> 'block_code', ''),
    'academic_year', term.academic_year,
    'semester', term.semester::text,
    'enrollment_status', 'enrolled');
  fingerprint := encode(sha256(convert_to('manual:' || entry::text, 'UTF8')), 'hex');

  staged := public.registry_stage_import(p_actor_id, term.id,
    'Individual entry ' || left(regexp_replace(entry ->> 'student_number', '\s', '', 'g'), 24), fingerprint, jsonb_build_array(entry));
  entry_batch := (staged ->> 'id')::uuid;
  update public.roster_import_batches set source = 'manual' where id = entry_batch and source <> 'manual';

  select status into batch_status from public.roster_import_batches where id = entry_batch;
  select * into row_result from public.roster_import_rows where roster_import_rows.batch_id = entry_batch;

  if batch_status = 'previewed' then
    if row_result.classification not in ('new', 'update', 'matched') then
      -- Held: nothing in the registry or any account changes. The cancelled batch keeps the reasons.
      perform public.registry_cancel_import(p_actor_id, entry_batch);
      return jsonb_build_object('result', 'held', 'classification', row_result.classification, 'issues', to_jsonb(row_result.issues));
    end if;
    perform public.registry_confirm_import(p_actor_id, entry_batch);
    select * into row_result from public.roster_import_rows where roster_import_rows.batch_id = entry_batch;
    outcome := case row_result.classification when 'new' then 'added' else 'updated' end;
  else
    outcome := 'already_added';
  end if;
  if not row_result.applied or row_result.registry_id is null then
    raise exception 'The student could not be added; try again' using errcode = '55000';
  end if;

  queued := public.registry_queue_invitations(p_actor_id, array[row_result.registry_id], null);
  insert into public.audit_events (entity_type, entity_id, action, actor_id, new_data)
  values ('roster_import', entry_batch::text, 'update', p_actor_id, jsonb_build_object(
    'source', 'manual', 'action', 'individual_invitation', 'outcome', outcome,
    'registry_id', row_result.registry_id, 'term_id', term.id, 'enrollment_confirmed', true,
    'invitation_queued', (queued ->> 'queued')::int > 0));
  return jsonb_build_object('result', outcome, 'invitation_queued', (queued ->> 'queued')::int > 0,
    'student', cas_internal.registry_student_status(row_result.registry_id));
end $$;

-- Import lists show where a batch came from.
create or replace function cas_internal.roster_batch_json(p_batch_id uuid)
returns jsonb language sql stable
set search_path = pg_catalog, pg_temp
as $$
  select jsonb_build_object(
    'id', b.id, 'term', cas_internal.term_json(t), 'file_name', b.file_name, 'row_count', b.row_count,
    'status', b.status, 'summary', b.summary, 'uploaded_at', b.uploaded_at, 'decided_at', b.decided_at,
    'uploaded_by', uploader.display_name, 'decided_by', decider.display_name, 'source', b.source)
  from public.roster_import_batches b
  join public.academic_terms t on t.id = b.term_id
  left join public.users_account_registry uploader on uploader.id = b.uploaded_by
  left join public.users_account_registry decider on decider.id = b.decided_by
  where b.id = p_batch_id
$$;

revoke all on function cas_internal.registry_student_status(uuid) from public;
revoke all on function cas_internal.roster_batch_json(uuid) from public;
revoke all on function public.registry_lookup_student(uuid, text, text) from public, anon, authenticated;
revoke all on function public.registry_invite_student(uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.registry_lookup_student(uuid, text, text) to service_role;
grant execute on function public.registry_invite_student(uuid, jsonb, boolean) to service_role;

commit;
