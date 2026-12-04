-- Classes, rooms and room changes (review finding H6, paper §3.8.2).
--
-- * campus_rooms is the verified room list a faculty member picks from. It is
--   seeded from rooms already recorded and maintained by CAS staff.
-- * faculty_assignments is the single class schedule model: structured meeting
--   days are parsed from day_pattern and merged from the older schedules table.
-- * Room changes are temporary (with an end) or permanent (from a date onward),
--   can be cancelled, and notify exactly the actively enrolled students.
-- * Students read their enrolled classes; get_my_class_schedule() returns each
--   class with the room it meets in right now.
begin;

-- 1. Verified rooms -----------------------------------------------------------
create table public.campus_rooms (
  code text primary key check (char_length(code) between 1 and 40 and code = btrim(code)),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  building text check (building is null or char_length(building) <= 80),
  is_active boolean not null default true,
  created_by uuid references public.users_account_registry(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.campus_rooms (code, name)
select distinct left(btrim(room), 40), left(btrim(room), 120)
from (
  select room from public.faculty_assignments
  union all select new_room from public.spatial_logs
  union all select original_room from public.spatial_logs
  union all select room from public.schedules
) recorded
where nullif(btrim(room), '') is not null
on conflict (code) do nothing;

alter table public.campus_rooms enable row level security;
revoke all on table public.campus_rooms from anon, authenticated;
grant select on table public.campus_rooms to authenticated;
create policy campus_rooms_read on public.campus_rooms
  for select to authenticated using (public.has_cas_history_access());

create or replace function public.save_campus_room(p_code text, p_name text, p_building text, p_is_active boolean)
returns text language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare code text := btrim(coalesce(p_code, ''));
begin
  if not public.has_active_cas_access() or coalesce(public.current_profile_role() not in ('staff', 'super_admin'), true) then
    raise exception 'Verified active CAS staff access required' using errcode = '42501';
  end if;
  if char_length(code) not between 1 and 40 or char_length(btrim(coalesce(p_name, ''))) not between 1 and 120 then
    raise exception 'Enter a room code of up to 40 characters and a name' using errcode = '22023';
  end if;
  insert into public.campus_rooms (code, name, building, is_active, created_by)
  values (code, btrim(p_name), nullif(btrim(coalesce(p_building, '')), ''), coalesce(p_is_active, true), auth.uid())
  on conflict on constraint campus_rooms_pkey do update
    set name = excluded.name, building = excluded.building, is_active = excluded.is_active, updated_at = now();
  return code;
end $$;

-- 2. One schedule model ---------------------------------------------------------
alter table public.faculty_assignments add column if not exists meeting_days smallint[];
alter table public.faculty_assignments drop constraint if exists faculty_assignments_meeting_days_check;
alter table public.faculty_assignments add constraint faculty_assignments_meeting_days_check
  check (meeting_days is null or meeting_days <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]);

-- Philippine timetable notation: M T W Th F S/Sa Su, compact forms such as MWF
-- and TTh, full day names, "Daily"/"Weekdays" (Monday to Friday). ISO weekdays.
create or replace function public.parse_day_pattern(p_pattern text)
returns smallint[] language plpgsql immutable
set search_path = pg_catalog, pg_temp
as $$
declare
  rest text := lower(btrim(coalesce(p_pattern, '')));
  days smallint[] := '{}';
begin
  if rest = '' then return null; end if;
  if rest ~ '(daily|weekdays?|mon(day)?\s*(-|to)\s*fri(day)?)' then return '{1,2,3,4,5}'; end if;
  if rest ~ '\m(mon|tue|wed|thu|fri|sat|sun)[a-z]*\M' then
    if rest ~ '\mmon' then days := days || 1::smallint; end if;
    if rest ~ '\mtue' then days := days || 2::smallint; end if;
    if rest ~ '\mwed' then days := days || 3::smallint; end if;
    if rest ~ '\mthu' then days := days || 4::smallint; end if;
    if rest ~ '\mfri' then days := days || 5::smallint; end if;
    if rest ~ '\msat' then days := days || 6::smallint; end if;
    if rest ~ '\msun' then days := days || 7::smallint; end if;
  else
    while rest <> '' loop
      if rest like 'th%' then days := days || 4::smallint; rest := substr(rest, 3);
      elsif rest like 'tu%' then days := days || 2::smallint; rest := substr(rest, 3);
      elsif rest like 'su%' then days := days || 7::smallint; rest := substr(rest, 3);
      elsif rest like 'sa%' then days := days || 6::smallint; rest := substr(rest, 3);
      elsif left(rest, 1) = 'm' then days := days || 1::smallint; rest := substr(rest, 2);
      elsif left(rest, 1) = 't' then days := days || 2::smallint; rest := substr(rest, 2);
      elsif left(rest, 1) = 'w' then days := days || 3::smallint; rest := substr(rest, 2);
      elsif left(rest, 1) = 'f' then days := days || 5::smallint; rest := substr(rest, 2);
      elsif left(rest, 1) = 's' then days := days || 6::smallint; rest := substr(rest, 2);
      elsif left(rest, 1) = 'h' then days := days || 4::smallint; rest := substr(rest, 2);
      else rest := substr(rest, 2);
      end if;
    end loop;
  end if;
  if cardinality(days) = 0 then return null; end if;
  return (select array_agg(distinct d order by d) from unnest(days) d);
end $$;

update public.faculty_assignments
  set meeting_days = public.parse_day_pattern(day_pattern)
  where meeting_days is null and day_pattern is not null;

-- Merge the older schedules rows into the matching assignment.
do $$
declare legacy record; weekday smallint;
begin
  for legacy in select * from public.schedules where state = 'active' loop
    weekday := array_position(array['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'], legacy.day::text);
    update public.faculty_assignments fa set
      meeting_days = (select array_agg(distinct d order by d) from unnest(coalesce(fa.meeting_days, '{}') || weekday) d),
      starts_at = coalesce(fa.starts_at, legacy.time_start),
      ends_at = coalesce(fa.ends_at, legacy.time_end),
      room = coalesce(fa.room, legacy.room)
    where fa.faculty_id = legacy.faculty_id and fa.subject_code = legacy.subject_code
      and fa.section_code = legacy.section and fa.is_active;
  end loop;
end $$;

comment on table public.schedules is
  'Superseded by faculty_assignments (meeting_days, starts_at, ends_at, room) as of 202611280003. Read-only legacy data.';

-- Students can read the classes they are actively enrolled in. The enrollment
-- policy already looks at faculty_assignments, so the check runs with owner
-- privileges to avoid policy recursion. It only answers for the caller.
create or replace function public.is_enrolled_in_class(p_assignment_id uuid)
returns boolean language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select exists (
    select 1 from public.student_enrollments se
    where se.assignment_id = p_assignment_id and se.student_id = auth.uid() and se.state = 'active'
  )
$$;
revoke all on function public.is_enrolled_in_class(uuid) from public, anon;
grant execute on function public.is_enrolled_in_class(uuid) to authenticated, service_role;

drop policy if exists assignments_enrolled_student_read on public.faculty_assignments;
create policy assignments_enrolled_student_read on public.faculty_assignments
  for select to authenticated using (public.is_enrolled_in_class(id));

-- 3. Room change model ------------------------------------------------------------
alter table public.spatial_logs
  add column if not exists change_kind text not null default 'temporary',
  add column if not exists room_code text references public.campus_rooms(code),
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancelled_by uuid references public.users_account_registry(id),
  add column if not exists cancel_reason text;
alter table public.spatial_logs drop constraint if exists spatial_logs_change_kind_check;
alter table public.spatial_logs add constraint spatial_logs_change_kind_check
  check (change_kind in ('temporary', 'permanent'));
alter table public.spatial_logs drop constraint if exists spatial_logs_expiry_check;
alter table public.spatial_logs add constraint spatial_logs_expiry_check
  check (expires_at is null or expires_at > effective_at) not valid;
create index if not exists spatial_logs_assignment_idx on public.spatial_logs (assignment_id, effective_at desc);

-- The room a class meets in at a moment: the latest active change, else the scheduled room.
create or replace function cas_internal.room_at(p_assignment_id uuid, p_at timestamptz)
returns text language sql stable
set search_path = pg_catalog, pg_temp
as $$
  select coalesce(
    (select sl.new_room from public.spatial_logs sl
      where sl.assignment_id = p_assignment_id and sl.cancelled_at is null
        and sl.effective_at <= p_at and (sl.expires_at is null or sl.expires_at > p_at)
      order by sl.effective_at desc, sl.created_at desc limit 1),
    (select fa.room from public.faculty_assignments fa where fa.id = p_assignment_id)
  )
$$;

-- End of the local (Asia/Manila) day that contains a moment.
create or replace function cas_internal.end_of_local_day(p_at timestamptz)
returns timestamptz language sql stable
set search_path = pg_catalog, pg_temp
as $$
  select ((date_trunc('day', p_at at time zone 'Asia/Manila') + interval '1 day' - interval '1 minute') at time zone 'Asia/Manila')
$$;

-- Direct inserts from older faculty clients get server-owned values.
create or replace function public.normalize_new_room_change()
returns trigger language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  new.faculty_id := auth.uid();
  new.change_kind := 'temporary';
  new.cancelled_at := null;
  new.cancelled_by := null;
  new.cancel_reason := null;
  -- Actual write time, so changes made in one transaction keep their order.
  new.created_at := clock_timestamp();
  new.updated_at := clock_timestamp();
  new.effective_at := coalesce(new.effective_at, now());
  -- Default end: the end of the local (Asia/Manila) day the change starts.
  new.expires_at := coalesce(new.expires_at,
    (date_trunc('day', new.effective_at at time zone 'Asia/Manila') + interval '1 day' - interval '1 minute') at time zone 'Asia/Manila');
  -- Runs as the faculty member: these reads see only their own classes and changes.
  select fa.subject_code, fa.section_code,
    coalesce((select sl.new_room from public.spatial_logs sl
                where sl.assignment_id = fa.id and sl.cancelled_at is null
                  and sl.effective_at <= new.effective_at
                  and (sl.expires_at is null or sl.expires_at > new.effective_at)
                order by sl.effective_at desc, sl.created_at desc limit 1),
             fa.room, new.original_room)
    into new.subject_code, new.section_code, new.original_room
    from public.faculty_assignments fa where fa.id = new.assignment_id;
  return new;
end $$;

drop trigger if exists spatial_logs_normalize_insert on public.spatial_logs;
create trigger spatial_logs_normalize_insert
before insert on public.spatial_logs
for each row execute function public.normalize_new_room_change();

-- Room changes are corrected by cancelling, never edited in place.
revoke update, delete, truncate on table public.spatial_logs from anon, authenticated;
drop policy if exists spatial_faculty_update on public.spatial_logs;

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

create or replace function public.cancel_room_change(p_spatial_log_id uuid, p_reason text default null)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare room_change public.spatial_logs%rowtype;
begin
  if not public.has_active_cas_access() or public.current_profile_role()::text is distinct from 'faculty' then
    raise exception 'Verified active CAS faculty access required' using errcode = '42501';
  end if;
  select * into room_change from public.spatial_logs where id = p_spatial_log_id and faculty_id = auth.uid() for update;
  if not found then
    raise exception 'Room change not found' using errcode = 'P0002';
  end if;
  if room_change.cancelled_at is not null then
    raise exception 'This room change is already cancelled' using errcode = '55000';
  end if;
  if room_change.expires_at is not null and room_change.expires_at <= now() then
    raise exception 'This room change has already ended' using errcode = '55000';
  end if;
  update public.spatial_logs
    set cancelled_at = now(), cancelled_by = auth.uid(),
        cancel_reason = nullif(left(btrim(coalesce(p_reason, '')), 300), ''), updated_at = now()
    where id = room_change.id;
  return jsonb_build_object('id', room_change.id, 'cancelled', true);
end $$;

-- 4. Notifications to the affected cohort ----------------------------------------
create or replace function public.notify_room_change()
returns trigger language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  label text := coalesce(new.subject_code, 'Class') || ' ' || coalesce(new.section_code, '');
  window_text text;
  student record;
begin
  if tg_op = 'INSERT' then
    window_text := to_char(new.effective_at at time zone 'Asia/Manila', 'Dy, Mon FMDD, FMHH12:MI AM')
      || case
           when new.expires_at is null then ' onward'
           when (new.expires_at at time zone 'Asia/Manila')::date = (new.effective_at at time zone 'Asia/Manila')::date
             then ' until ' || to_char(new.expires_at at time zone 'Asia/Manila', 'FMHH12:MI AM')
           else ' until ' || to_char(new.expires_at at time zone 'Asia/Manila', 'Dy, Mon FMDD, FMHH12:MI AM')
         end;
    for student in
      select se.student_id from public.student_enrollments se
      where se.assignment_id = new.assignment_id and se.state = 'active'
    loop
      perform cas_internal.notify(student.student_id, 'room_change', 'Room change: ' || btrim(label),
        'Meets in ' || new.new_room || ' instead of ' || coalesce(new.original_room, 'the usual room') || ', ' || window_text || '.',
        '/', 'spatial_log', new.id);
    end loop;
  elsif new.cancelled_at is not null and old.cancelled_at is null then
    for student in
      select se.student_id from public.student_enrollments se
      where se.assignment_id = new.assignment_id and se.state = 'active'
    loop
      perform cas_internal.notify(student.student_id, 'room_change', 'Room change cancelled: ' || btrim(label),
        'The class goes back to ' || coalesce(cas_internal.room_at(new.assignment_id, now()), new.original_room, 'its usual room') || '.',
        '/', 'spatial_log', new.id);
    end loop;
  end if;
  return null;
end $$;

drop trigger if exists spatial_logs_notify on public.spatial_logs;
create trigger spatial_logs_notify
after insert or update of cancelled_at on public.spatial_logs
for each row execute function public.notify_room_change();

-- 5. Schedule views ------------------------------------------------------------------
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

-- 6. Privileges ------------------------------------------------------------------------
revoke all on function cas_internal.room_at(uuid, timestamptz) from public;
revoke all on function cas_internal.end_of_local_day(timestamptz) from public;
revoke all on function public.normalize_new_room_change() from public, anon, authenticated, service_role;
revoke all on function public.notify_room_change() from public, anon, authenticated, service_role;
revoke all on function public.parse_day_pattern(text) from public, anon;
grant execute on function public.parse_day_pattern(text) to authenticated, service_role;

do $$
declare signature text;
begin
  foreach signature in array array[
    'public.save_campus_room(text,text,text,boolean)',
    'public.publish_room_change(uuid,text,text,timestamptz,timestamptz,text)',
    'public.cancel_room_change(uuid,text)',
    'public.get_my_class_schedule()'
  ] loop
    execute format('revoke all on function %s from public, anon, service_role', signature);
    execute format('grant execute on function %s to authenticated', signature);
  end loop;
end $$;

commit;
