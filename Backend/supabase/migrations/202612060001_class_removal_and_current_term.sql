-- Class removal and current-term schedules (owner decision 2026-12-06; research objective 3, PRD FR-13, FR-14, FR-23).
--
-- * Admin1 removes a class that was cancelled or entered by mistake. The class is archived (is_active = false) and
--   its active enrollments end; nothing is deleted, because room-change history points at the class. Importing the
--   class again in a class roster file brings it back. Each removal is written to the audit log with its reason.
--   Students are not notified (owner decision): the office or the faculty member announces a cancelled class.
-- * The class roster overview lists the term's classes, so an administrator can see what a removal affects.
-- * Schedules, and room changes, cover only the classes of the term marked current. When Admin1 marks the next term
--   current, last term's classes leave every schedule and can no longer be moved, so a room change cannot reach last
--   term's students. With no term marked current, every active class counts, exactly as before.
--
-- Replaces three function bodies (get_my_class_schedule, publish_room_change, class_roster_overview); each keeps every
-- earlier condition and output key. Undo: Backend/supabase/rollback/202612060001_down.sql.
begin;

alter table public.audit_events drop constraint audit_events_entity_type_check;
alter table public.audit_events add constraint audit_events_entity_type_check check (entity_type in
  ('document_request', 'announcement', 'calendar_event', 'campus_room', 'spatial_log', 'knowledge_document',
   'academic_term', 'roster_import', 'student_invitation', 'registry_correction', 'class_assignment'));

-- The code class rosters give the term marked current (academic year, dash, semester), or null when none is.
create or replace function cas_internal.current_term_code()
returns text language sql stable
set search_path = pg_catalog, pg_temp
as $$ select t.academic_year || '-' || t.semester from public.academic_terms t where t.is_current limit 1 $$;

-- 1. Remove a class ---------------------------------------------------------------------------------------------
create or replace function public.class_roster_remove_class(p_actor_id uuid, p_assignment_id uuid, p_reason text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_class public.faculty_assignments%rowtype;
  v_ended integer := 0;
begin
  perform cas_internal.require_primary_admin(p_actor_id, 'Only the primary administrator can remove classes');
  if p_reason is null or char_length(btrim(p_reason)) not between 5 and 500 then
    raise exception 'A reason of 5 to 500 characters is required' using errcode = '22023';
  end if;
  select * into v_class from public.faculty_assignments where id = p_assignment_id for update;
  if not found then raise exception 'Class not found' using errcode = 'P0002'; end if;

  if v_class.is_active then
    update public.faculty_assignments set is_active = false, updated_at = now() where id = v_class.id;
    update public.student_enrollments set state = 'dropped' where assignment_id = v_class.id and state = 'active';
    get diagnostics v_ended = row_count;
    insert into public.audit_events (entity_type, entity_id, action, actor_id, old_data, new_data)
    values ('class_assignment', v_class.id::text, 'update', p_actor_id,
      jsonb_build_object('subject_code', v_class.subject_code, 'section_code', v_class.section_code,
        'term_code', v_class.term_code, 'is_active', true),
      jsonb_build_object('subject_code', v_class.subject_code, 'section_code', v_class.section_code,
        'term_code', v_class.term_code, 'is_active', false, 'reason', btrim(p_reason), 'enrollments_ended', v_ended));
  end if;

  return jsonb_build_object('id', v_class.id, 'subject_code', v_class.subject_code, 'section_code', v_class.section_code,
    'removed', v_class.is_active, 'enrollments_ended', v_ended);
end $$;

-- 2. The overview lists the term's classes (earlier keys unchanged) ----------------------------------------------
create or replace function public.class_roster_overview(p_actor_id uuid, p_term_id uuid)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp
as $$
declare v_term public.academic_terms%rowtype; v_term_code text;
begin
  perform cas_internal.require_admin_authority(p_actor_id);
  select * into v_term from public.academic_terms where id = p_term_id;
  if not found then raise exception 'Choose an academic term' using errcode = 'P0002'; end if;
  v_term_code := v_term.academic_year || '-' || v_term.semester;
  return jsonb_build_object(
    'term', jsonb_build_object('id', v_term.id, 'label', cas_internal.term_label(v_term.academic_year, v_term.semester), 'code', v_term_code),
    'classes', (select count(*) from public.faculty_assignments where term_code = v_term_code and is_active),
    'faculty', (select count(distinct faculty_id) from public.faculty_assignments where term_code = v_term_code and is_active),
    'enrollments', (select count(*) from public.student_enrollments se join public.faculty_assignments fa on fa.id = se.assignment_id
                    where fa.term_code = v_term_code and fa.is_active and se.state = 'active'),
    'imports', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'file_name', i.file_name, 'imported_at', i.imported_at,
        'imported_by', u.display_name, 'rows', i.row_count, 'classes', i.class_count, 'enrolled', i.enrolled_count,
        'dropped', i.dropped_count, 'skipped', i.skipped_count) order by i.imported_at desc)
      from (select * from public.class_roster_imports where term_id = p_term_id order by imported_at desc limit 10) i
      left join public.users_account_registry u on u.id = i.imported_by), '[]'::jsonb),
    'class_list', coalesce((select jsonb_agg(jsonb_build_object(
        'id', fa.id, 'subject_code', fa.subject_code, 'section_code', fa.section_code, 'subject_title', fa.subject_title,
        'faculty_name', u.display_name, 'room', fa.room, 'days', fa.day_pattern,
        'starts_at', to_char(fa.starts_at, 'HH24:MI'), 'ends_at', to_char(fa.ends_at, 'HH24:MI'),
        'students', (select count(*) from public.student_enrollments se where se.assignment_id = fa.id and se.state = 'active'))
        order by fa.subject_code, fa.section_code)
      from (select * from public.faculty_assignments where term_code = v_term_code and is_active
            order by subject_code, section_code limit 500) fa
      left join public.users_account_registry u on u.id = fa.faculty_id), '[]'::jsonb)
  );
end $$;

-- 3. Schedules show the current term's classes (body otherwise as in 202611280003) ---------------------------------
create or replace function public.get_my_class_schedule()
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp
as $$
declare caller_role text := public.current_profile_role()::text; current_code text := cas_internal.current_term_code(); result jsonb;
begin
  if not public.has_cas_history_access() or caller_role is null or caller_role not in ('student', 'faculty') then
    raise exception 'Class schedules are available to students and faculty' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'assignment_id', fa.id,
    'subject_code', fa.subject_code,
    'subject_title', fa.subject_title,
    'section_code', fa.section_code,
    'block_code', fa.block_code,
    'term_code', fa.term_code,
    'day_pattern', fa.day_pattern,
    'meeting_days', to_jsonb(fa.meeting_days),
    'starts_at', fa.starts_at,
    'ends_at', fa.ends_at,
    'scheduled_room', fa.room,
    'current_room', cas_internal.room_at(fa.id, now()),
    'faculty_name', case when caller_role = 'student' then f.display_name end,
    'enrolled_count', case when caller_role = 'faculty' then
      (select count(*) from public.student_enrollments se where se.assignment_id = fa.id and se.state = 'active') end,
    'active_change', (
      select jsonb_build_object('id', sl.id, 'kind', sl.change_kind, 'new_room', sl.new_room,
        'original_room', sl.original_room, 'effective_at', sl.effective_at, 'expires_at', sl.expires_at, 'reason', sl.reason)
      from public.spatial_logs sl
      where sl.assignment_id = fa.id and sl.cancelled_at is null and sl.effective_at <= now()
        and (sl.expires_at is null or sl.expires_at > now())
      order by sl.effective_at desc, sl.created_at desc limit 1),
    'upcoming_change', (
      select jsonb_build_object('id', sl.id, 'kind', sl.change_kind, 'new_room', sl.new_room,
        'effective_at', sl.effective_at, 'expires_at', sl.expires_at, 'reason', sl.reason)
      from public.spatial_logs sl
      where sl.assignment_id = fa.id and sl.cancelled_at is null and sl.effective_at > now()
      order by sl.effective_at limit 1)
  ) order by fa.starts_at nulls last, fa.subject_code), '[]'::jsonb) into result
  from public.faculty_assignments fa
  left join public.users_account_registry f on f.id = fa.faculty_id
  where fa.is_active and (current_code is null or fa.term_code = current_code) and (
    (caller_role = 'faculty' and fa.faculty_id = auth.uid())
    or (caller_role = 'student' and exists (
      select 1 from public.student_enrollments se
      where se.assignment_id = fa.id and se.student_id = auth.uid() and se.state = 'active'))
  );
  return result;
end $$;

-- 4. Room changes only for current-term classes (body otherwise as in 202611280003) --------------------------------
create or replace function public.publish_room_change(
  p_assignment_id uuid, p_room_code text, p_kind text,
  p_effective_at timestamptz default null, p_expires_at timestamptz default null, p_reason text default null
) returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  faculty uuid := auth.uid();
  assignment public.faculty_assignments%rowtype;
  target_room public.campus_rooms%rowtype;
  effective timestamptz := coalesce(p_effective_at, now());
  expires timestamptz;
  current_room text;
  current_code text;
  change_id uuid;
  recipients integer;
begin
  if not public.has_active_cas_access() or public.current_profile_role()::text is distinct from 'faculty' then
    raise exception 'Verified active CAS faculty access required' using errcode = '42501';
  end if;
  select * into assignment from public.faculty_assignments
    where id = p_assignment_id and faculty_id = faculty and is_active;
  if not found then
    raise exception 'You can only change rooms for classes assigned to you' using errcode = '42501';
  end if;
  current_code := cas_internal.current_term_code();
  if current_code is not null and assignment.term_code is distinct from current_code then
    raise exception 'Only classes in the current term can change rooms' using errcode = '22023';
  end if;
  select * into target_room from public.campus_rooms where code = btrim(coalesce(p_room_code, '')) and is_active;
  if not found then
    raise exception 'Choose a room from the verified room list' using errcode = '22023';
  end if;
  if p_kind not in ('temporary', 'permanent') then
    raise exception 'Choose whether the change is temporary or permanent' using errcode = '22023';
  end if;
  if effective < now() - interval '1 hour' or effective > now() + interval '30 days' then
    raise exception 'The change must take effect within the next 30 days' using errcode = '22023';
  end if;
  if p_kind = 'temporary' then
    expires := coalesce(p_expires_at, cas_internal.end_of_local_day(effective));
    if expires <= effective or expires > effective + interval '14 days' then
      raise exception 'A temporary change must end after it starts and within 14 days' using errcode = '22023';
    end if;
  elsif p_expires_at is not null then
    raise exception 'A permanent change has no end date' using errcode = '22023';
  end if;
  current_room := cas_internal.room_at(assignment.id, effective);
  if current_room is not distinct from target_room.code then
    raise exception 'The class already meets in that room at that time' using errcode = '22023';
  end if;
  insert into public.spatial_logs
    (faculty_id, assignment_id, subject_code, section_code, original_room, new_room, room_code,
     reason, effective_at, expires_at, change_kind, created_at, updated_at)
  values (faculty, assignment.id, assignment.subject_code, assignment.section_code, coalesce(current_room, 'Unassigned room'),
          target_room.code, target_room.code, nullif(left(btrim(coalesce(p_reason, '')), 300), ''), effective, expires, p_kind,
          clock_timestamp(), clock_timestamp())
  returning id into change_id;
  select count(*)::int into recipients from public.student_enrollments
    where assignment_id = assignment.id and state = 'active';
  return jsonb_build_object('id', change_id, 'recipients', recipients, 'expires_at', expires);
end $$;

-- Privileges: create or replace keeps the earlier grants on the three replaced functions; these are the new ones.
revoke all on function cas_internal.current_term_code() from public;
revoke all on function public.class_roster_remove_class(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.class_roster_remove_class(uuid, uuid, text) to service_role;

commit;
