-- DOWN-MIGRATION for 202612060001 (class removal and current-term schedules). Returns the three replaced
-- functions to their earlier bodies (202611280003 and 202612040003) and drops the two functions it added.
-- Use ONLY to undo 202612060001 after it was applied and something is wrong. Back up first.
--
-- What stays:
-- * Classes already removed stay removed (is_active = false) and their enrollments stay ended; import the class
--   again in a class roster file to bring it back. Nothing was deleted, so nothing needs restoring.
-- * The audit log keeps its removal rows, and "class_assignment" stays an allowed audit entry: the audit log is
--   append-only, so those rows cannot be deleted and the allowed list cannot shrink while they exist.
-- After this, schedules again show every active class of every term.
begin;

drop function if exists public.class_roster_remove_class(uuid, uuid, text);

-- From 202611280003_classes_and_rooms.sql.
create or replace function public.get_my_class_schedule()
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp
as $$
declare caller_role text := public.current_profile_role()::text; result jsonb;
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
  where fa.is_active and (
    (caller_role = 'faculty' and fa.faculty_id = auth.uid())
    or (caller_role = 'student' and exists (
      select 1 from public.student_enrollments se
      where se.assignment_id = fa.id and se.student_id = auth.uid() and se.state = 'active'))
  );
  return result;
end $$;

-- From 202611280003_classes_and_rooms.sql.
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

-- From 202612040003_class_rosters.sql.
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
      left join public.users_account_registry u on u.id = i.imported_by), '[]'::jsonb)
  );
end $$;

drop function if exists cas_internal.current_term_code();

commit;
