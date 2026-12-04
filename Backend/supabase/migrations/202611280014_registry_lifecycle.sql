-- Registrar data corrections and semester reconciliation (specification sections 12.1, 14).
--
-- Students cannot edit registrar-supplied fields; they report what is wrong and Admin1 resolves it after the
-- registrar corrects the source roster. Each term, Admin1 sees who still has student access but is missing from,
-- or no longer enrolled in, that term's roster. Nothing changes for those students until Admin1 confirms the
-- roster is complete; only then can their access be ended, and only for students the reconciliation lists.
-- Ending access keeps history: the membership ends and the account becomes read-only.
-- Additive: one new table, new functions.
begin;

create table public.registry_correction_requests (
  id uuid primary key default gen_random_uuid(),
  registry_id uuid not null references public.student_registry(id),
  account_id uuid not null references public.users_account_registry(id),
  fields text[] not null check (cardinality(fields) between 1 and 7
    and fields <@ array['name', 'student_number', 'email', 'program', 'year_level', 'block', 'enrollment_status']),
  details text not null check (char_length(details) between 10 and 1000),
  status text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  resolution text check (resolution is null or char_length(resolution) between 5 and 1000),
  resolved_by uuid references public.users_account_registry(id),
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index registry_correction_requests_one_open on public.registry_correction_requests (registry_id) where status = 'open';
alter table public.registry_correction_requests enable row level security;
revoke all on table public.registry_correction_requests from public, anon, authenticated;
grant select on table public.registry_correction_requests to service_role;

alter table public.audit_events drop constraint audit_events_entity_type_check;
alter table public.audit_events add constraint audit_events_entity_type_check check (entity_type in
  ('document_request', 'announcement', 'calendar_event', 'campus_room', 'spatial_log', 'knowledge_document',
   'academic_term', 'roster_import', 'student_invitation', 'registry_correction'));

-- Student self-service (authenticated) -----------------------------------------------------------
create or replace function public.my_registry_record()
returns jsonb language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select jsonb_build_object(
    'student_number', s.student_number, 'first_name', s.first_name, 'middle_name', s.middle_name,
    'last_name', s.last_name, 'institutional_email', s.institutional_email,
    'enrollment', (select jsonb_build_object('program_code', e.program_code, 'program_name', p.name,
                     'year_level', e.year_level, 'block_code', e.block_code, 'enrollment_status', e.enrollment_status,
                     'term', cas_internal.term_label(t.academic_year, t.semester))
                   from public.student_term_enrollments e
                   join public.academic_terms t on t.id = e.term_id and t.is_current
                   join public.cas_programs p on p.code = e.program_code
                   where e.registry_id = s.id),
    'correction', (select jsonb_build_object('status', c.status, 'fields', c.fields, 'created_at', c.created_at,
                     'resolution', c.resolution, 'resolved_at', c.resolved_at)
                   from public.registry_correction_requests c where c.registry_id = s.id
                   order by c.created_at desc limit 1))
  from public.student_registry s where s.account_id = auth.uid()
$$;

create or replace function public.report_registry_correction(p_fields text[], p_details text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare student public.student_registry%rowtype; request_id uuid;
begin
  select * into student from public.student_registry where account_id = auth.uid();
  if student.id is null then
    raise exception 'Your account is not linked to a registrar record' using errcode = 'P0002';
  end if;
  if p_fields is null or cardinality(p_fields) = 0
     or not (p_fields <@ array['name', 'student_number', 'email', 'program', 'year_level', 'block', 'enrollment_status']) then
    raise exception 'Choose which details are wrong' using errcode = '22023';
  end if;
  if p_details is null or char_length(btrim(p_details)) not between 10 and 1000 then
    raise exception 'Describe what is wrong in 10 to 1,000 characters' using errcode = '22023';
  end if;
  begin
    insert into public.registry_correction_requests (registry_id, account_id, fields, details)
    values (student.id, auth.uid(), (select array_agg(distinct f order by f) from unnest(p_fields) f), btrim(p_details))
    returning id into request_id;
  exception when unique_violation then
    raise exception 'You already have a report waiting for the CAS office' using errcode = '55000';
  end;
  insert into public.audit_events (entity_type, entity_id, action, actor_id, new_data)
  values ('registry_correction', request_id::text, 'insert', auth.uid(), jsonb_build_object('status', 'open'));
  return jsonb_build_object('id', request_id, 'status', 'open');
end $$;

-- Administration ---------------------------------------------------------------------------------
create or replace function public.registry_list_corrections(p_actor_id uuid, p_status text, p_limit integer, p_offset integer)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp
as $$
declare page_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
        page_offset integer := greatest(coalesce(p_offset, 0), 0);
        wanted text := coalesce(nullif(btrim(coalesce(p_status, '')), ''), 'open');
begin
  perform cas_internal.require_admin_authority(p_actor_id);
  return jsonb_build_object(
    'total', (select count(*) from public.registry_correction_requests where status = wanted),
    'open', (select count(*) from public.registry_correction_requests where status = 'open'),
    'limit', page_limit, 'offset', page_offset,
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'id', c.id, 'registry_id', c.registry_id, 'student_number', s.student_number, 'first_name', s.first_name,
        'last_name', s.last_name, 'email', s.institutional_email, 'fields', c.fields, 'details', c.details,
        'status', c.status, 'resolution', c.resolution, 'created_at', c.created_at, 'resolved_at', c.resolved_at)
        order by c.created_at)
      from (select * from public.registry_correction_requests where status = wanted
            order by created_at limit page_limit offset page_offset) c
      join public.student_registry s on s.id = c.registry_id), '[]'::jsonb));
end $$;

create or replace function public.registry_resolve_correction(p_actor_id uuid, p_request_id uuid, p_outcome text, p_note text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare request public.registry_correction_requests%rowtype;
begin
  perform cas_internal.require_primary_admin(p_actor_id, 'Only the primary administrator can resolve registrar corrections');
  if p_outcome not in ('resolved', 'dismissed') then
    raise exception 'Choose resolved or dismissed' using errcode = '22023';
  end if;
  if p_note is null or char_length(btrim(p_note)) not between 5 and 1000 then
    raise exception 'Explain the outcome to the student in 5 to 1,000 characters' using errcode = '22023';
  end if;
  select * into request from public.registry_correction_requests where id = p_request_id for update;
  if request.id is null then raise exception 'Report not found' using errcode = 'P0002'; end if;
  if request.status <> 'open' then raise exception 'This report was already closed' using errcode = '55000'; end if;
  update public.registry_correction_requests
    set status = p_outcome, resolution = btrim(p_note), resolved_by = p_actor_id, resolved_at = now()
    where id = request.id;
  insert into public.audit_events (entity_type, entity_id, action, actor_id, old_data, new_data)
  values ('registry_correction', request.id::text, 'update', p_actor_id, jsonb_build_object('status', 'open'),
          jsonb_build_object('status', p_outcome));
  perform cas_internal.notify(request.account_id, 'account',
    case p_outcome when 'resolved' then 'Your registrar details report was resolved' else 'Your registrar details report was reviewed' end,
    'Open your profile to read the CAS office''s reply.', '/profile', 'account', request.account_id);
  return jsonb_build_object('id', request.id, 'status', p_outcome);
end $$;

-- Semester reconciliation ---------------------------------------------------------------------------
-- Students who currently have student access but are not enrolled in the given term's roster, including
-- approved accounts that predate the registry and so have no registrar record at all.
create or replace function cas_internal.term_access_gaps(p_term_id uuid)
returns table (account_id uuid, registry_id uuid, gap text, enrollment_status text)
language sql stable
set search_path = pg_catalog, pg_temp
as $$
  select u.id, s.id,
         case when s.id is null then 'not_in_registry' when e.id is null then 'missing' else 'not_enrolled' end,
         e.enrollment_status
  from public.users_account_registry u
  left join public.student_registry s on s.account_id = u.id
  left join public.student_term_enrollments e on e.registry_id = s.id and e.term_id = p_term_id
  where u.role = 'student' and u.state = 'active' and u.verification_status = 'verified' and u.deleted_at is null
    and exists (select 1 from public.student_program_memberships m where m.student_id = u.id and m.is_current)
    and (e.id is null or e.enrollment_status <> 'enrolled')
$$;

create or replace function public.registry_term_reconciliation(p_actor_id uuid, p_term_id uuid, p_limit integer)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp
as $$
declare term public.academic_terms%rowtype; page_limit integer := least(greatest(coalesce(p_limit, 200), 1), 1000);
begin
  perform cas_internal.require_admin_authority(p_actor_id);
  select * into term from public.academic_terms where id = p_term_id;
  if term.id is null then raise exception 'Term not found' using errcode = 'P0002'; end if;
  return jsonb_build_object(
    'term', cas_internal.term_json(term),
    'confirmed_imports', (select count(*) from public.roster_import_batches where term_id = term.id and status = 'confirmed'),
    'pending_imports', (select count(*) from public.roster_import_batches where term_id = term.id and status = 'previewed'),
    'enrolled', (select count(*) from public.student_term_enrollments where term_id = term.id and enrollment_status = 'enrolled'),
    'gap_counts', (select coalesce(jsonb_object_agg(gap, n), '{}'::jsonb)
                   from (select g.gap, count(*) n from cas_internal.term_access_gaps(term.id) g group by g.gap) c),
    'gaps', coalesce((select jsonb_agg(jsonb_build_object(
        'account_id', g.account_id, 'registry_id', g.registry_id, 'gap', g.gap, 'enrollment_status', g.enrollment_status,
        'student_number', coalesce(s.student_number, u.student_number),
        'name', coalesce(s.first_name || ' ' || s.last_name, u.display_name),
        'email', coalesce(s.institutional_email, lower(u.email))) order by coalesce(s.last_name, u.display_name))
      from (select * from cas_internal.term_access_gaps(term.id) limit page_limit) g
      join public.users_account_registry u on u.id = g.account_id
      left join public.student_registry s on s.id = g.registry_id), '[]'::jsonb));
end $$;

create or replace function public.registry_confirm_roster_complete(p_actor_id uuid, p_term_id uuid, p_reason text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare term public.academic_terms%rowtype;
begin
  perform cas_internal.require_primary_admin(p_actor_id, 'Only the primary administrator can confirm a roster is complete');
  if p_reason is null or char_length(btrim(p_reason)) not between 5 and 500 then
    raise exception 'A reason of 5 to 500 characters is required' using errcode = '22023';
  end if;
  select * into term from public.academic_terms where id = p_term_id for update;
  if term.id is null then raise exception 'Term not found' using errcode = 'P0002'; end if;
  if term.roster_complete_at is not null then
    return cas_internal.term_json(term) || jsonb_build_object('already_complete', true);
  end if;
  if not exists (select 1 from public.roster_import_batches where term_id = term.id and status = 'confirmed') then
    raise exception 'Confirm at least one roster for this term first' using errcode = '55000';
  end if;
  if exists (select 1 from public.roster_import_batches where term_id = term.id and status = 'previewed') then
    raise exception 'Confirm or cancel the roster imports still waiting for this term first' using errcode = '55000';
  end if;
  update public.academic_terms set roster_complete_at = now(), roster_complete_by = p_actor_id
    where id = term.id returning * into term;
  insert into public.audit_events (entity_type, entity_id, action, actor_id, old_data, new_data)
  values ('academic_term', term.id::text, 'update', p_actor_id, jsonb_build_object('roster_complete', false),
          jsonb_build_object('roster_complete', true, 'reason', btrim(p_reason),
            'gaps', (select count(*) from cas_internal.term_access_gaps(term.id))));
  return cas_internal.term_json(term) || jsonb_build_object('already_complete', false);
end $$;

create or replace function public.registry_end_student_access(p_actor_id uuid, p_term_id uuid, p_account_ids uuid[], p_reason text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare term public.academic_terms%rowtype; target record; previous jsonb; current jsonb;
        ended integer := 0; requested integer;
begin
  perform cas_internal.require_primary_admin(p_actor_id, 'Only the primary administrator can end student access');
  if p_reason is null or char_length(btrim(p_reason)) not between 5 and 500 then
    raise exception 'A reason of 5 to 500 characters is required' using errcode = '22023';
  end if;
  if p_account_ids is null or cardinality(p_account_ids) = 0 or cardinality(p_account_ids) > 1000 then
    raise exception 'Choose between 1 and 1,000 students' using errcode = '22023';
  end if;
  select * into term from public.academic_terms where id = p_term_id;
  if term.id is null then raise exception 'Term not found' using errcode = 'P0002'; end if;
  if term.roster_complete_at is null then
    raise exception 'Confirm the roster for this term is complete before ending anyone''s access' using errcode = '55000';
  end if;
  perform pg_advisory_xact_lock(hashtext('cas_assist.student_registry'));
  requested := (select count(distinct x) from unnest(p_account_ids) x);
  perform set_config('cas_assist.actor_id', p_actor_id::text, true);

  -- Only students the reconciliation lists right now; anyone else in the request is skipped.
  for target in select g.* from cas_internal.term_access_gaps(term.id) g where g.account_id = any(p_account_ids) loop
    perform 1 from public.users_account_registry where id = target.account_id for update;
    previous := cas_internal.account_snapshot(target.account_id);
    update public.student_program_memberships set is_current = false, ended_at = coalesce(ended_at, current_date)
      where student_id = target.account_id and is_current;
    update public.users_account_registry set state = 'archived_read_only', updated_at = now() where id = target.account_id;
    current := cas_internal.account_snapshot(target.account_id);
    insert into public.account_audit_events (target_id, actor_id, action, reason, old_values, new_values)
    values (target.account_id, p_actor_id, 'make_read_only', btrim(p_reason), previous,
            current || jsonb_build_object('registry_id', target.registry_id, 'term_id', term.id, 'gap', target.gap));
    perform cas_internal.notify(target.account_id, 'account', 'Your CAS Assist access is now read-only',
      'You are not enrolled on this term''s CAS roster. Contact the CAS office if this is a mistake.', '/', 'account', target.account_id);
    ended := ended + 1;
  end loop;
  return jsonb_build_object('ended', ended, 'skipped', requested - ended);
end $$;

-- Grants -------------------------------------------------------------------------------------------------
revoke all on function cas_internal.term_access_gaps(uuid) from public;
revoke all on function public.my_registry_record() from public, anon;
revoke all on function public.report_registry_correction(text[], text) from public, anon;
grant execute on function public.my_registry_record() to authenticated;
grant execute on function public.report_registry_correction(text[], text) to authenticated;
do $$
declare signature text;
begin
  foreach signature in array array[
    'public.registry_list_corrections(uuid,text,integer,integer)',
    'public.registry_resolve_correction(uuid,uuid,text,text)',
    'public.registry_term_reconciliation(uuid,uuid,integer)',
    'public.registry_confirm_roster_complete(uuid,uuid,text)',
    'public.registry_end_student_access(uuid,uuid,uuid[],text)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', signature);
    execute format('grant execute on function %s to service_role', signature);
  end loop;
end $$;

commit;
