-- ISOLATED DATABASE ONLY. Requires migrations through 202611280003_classes_and_rooms.sql.
-- Run as the migration owner with cas_assist.isolated_test = 'true'. Everything rolls back.
begin;

do $$ begin
  if current_setting('cas_assist.isolated_test', true) is distinct from 'true' then
    raise exception 'Refusing fixtures: explicitly select an isolated test database';
  end if;
end $$;

create function pg_temp.assert_true(condition boolean, message text)
returns void language plpgsql as $$ begin
  if condition is distinct from true then raise exception 'FAIL: %', message; end if;
  raise notice 'PASS: %', message;
end $$;

create function pg_temp.expect_sqlstate(statement text, expected text, message text)
returns void language plpgsql as $$
declare got text; detail text;
begin
  begin
    execute statement;
  exception when others then
    get stacked diagnostics got = returned_sqlstate, detail = message_text;
    if got = expected then raise notice 'PASS: %', message; return; end if;
    raise exception 'FAIL: % (expected SQLSTATE %, got %: %)', message, expected, got, detail;
  end;
  raise exception 'FAIL: % (statement succeeded)', message;
end $$;

do $$ declare temporary_schema text; begin
  select nspname into temporary_schema from pg_namespace where oid = pg_my_temp_schema();
  execute format('grant usage on schema %I to authenticated, anon, service_role', temporary_schema);
end $$;
grant execute on function pg_temp.assert_true(boolean, text), pg_temp.expect_sqlstate(text, text, text)
to authenticated, anon, service_role;

-- Day patterns ------------------------------------------------------------------
select pg_temp.assert_true(
  public.parse_day_pattern('MWF') = '{1,3,5}'::smallint[]
  and public.parse_day_pattern('TTh') = '{2,4}'::smallint[]
  and public.parse_day_pattern('Daily') = '{1,2,3,4,5}'::smallint[]
  and public.parse_day_pattern('Sat') = '{6}'::smallint[]
  and public.parse_day_pattern('M/Th') = '{1,4}'::smallint[]
  and public.parse_day_pattern('Tuesday and Thursday') = '{2,4}'::smallint[]
  and public.parse_day_pattern('') is null,
  'Philippine timetable notation is parsed into ISO weekdays');

-- Fixtures -------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
insert into auth.users (id, email, raw_user_meta_data)
select ('e1000000-0000-4000-8000-' || lpad(to_hex(n), 12, '0'))::uuid,
       'rooms-' || n || '@neu.edu.ph', jsonb_build_object('display_name', 'Rooms fixture ' || n)
from generate_series(1, 5) n;
update public.users_account_registry set verification_status = 'verified'
  where id::text like 'e1000000-0000-4000-8000-%';
update public.users_account_registry
set role = (jsonb_populate_record(null::public.users_account_registry, jsonb_build_object('role', case
  when id in ('e1000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000002') then 'faculty'
  when id = 'e1000000-0000-4000-8000-000000000005' then 'staff'
  else 'student' end))).role
where id::text like 'e1000000-0000-4000-8000-%';
insert into public.cas_programs (code, name, is_active) values ('ROOMS-SYNTHETIC', 'Synthetic test program only', true);
insert into public.student_program_memberships (student_id, program_code, year_level)
values ('e1000000-0000-4000-8000-000000000003', 'ROOMS-SYNTHETIC', 2),
       ('e1000000-0000-4000-8000-000000000004', 'ROOMS-SYNTHETIC', 2);
insert into public.faculty_assignments (id, faculty_id, subject_code, subject_title, section_code, room, day_pattern, meeting_days, starts_at, ends_at, term_code)
values ('e3000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000001', 'BIO 101', 'General Biology', '1A',
        'CAS 101', 'MWF', '{1,3,5}', '09:00', '10:30', 'SYNTH-TERM'),
       ('e3000000-0000-4000-8000-000000000002', 'e1000000-0000-4000-8000-000000000002', 'CHEM 101', 'General Chemistry', '1B',
        'CAS 102', 'TTh', '{2,4}', '13:00', '14:30', 'SYNTH-TERM');
insert into public.student_enrollments (student_id, assignment_id)
values ('e1000000-0000-4000-8000-000000000003', 'e3000000-0000-4000-8000-000000000001');

-- Staff maintain the verified room list ------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"e1000000-0000-4000-8000-000000000005"}', true);
select public.save_campus_room('CAS 101', 'CAS Building Room 101', 'CAS Building', true);
select public.save_campus_room('LIB 2F', 'Main Library, 2nd floor reading room', 'Main Library', true);
select public.save_campus_room('GYM', 'Gymnasium', null, true);
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"e1000000-0000-4000-8000-000000000003"}', true);
select pg_temp.expect_sqlstate($q$select public.save_campus_room('X1', 'Student room', null, true)$q$,
  '42501', 'students cannot change the room list');
select pg_temp.assert_true(
  (select count(*) = 1 from public.faculty_assignments where id = 'e3000000-0000-4000-8000-000000000001')
  and (select count(*) = 0 from public.faculty_assignments where id = 'e3000000-0000-4000-8000-000000000002'),
  'students read only the classes they are enrolled in');
select pg_temp.expect_sqlstate(
  $q$select public.publish_room_change('e3000000-0000-4000-8000-000000000001', 'LIB 2F', 'temporary')$q$,
  '42501', 'students cannot publish room changes');

-- Faculty publish a temporary change ------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"e1000000-0000-4000-8000-000000000001"}', true);
select pg_temp.expect_sqlstate(
  $q$select public.publish_room_change('e3000000-0000-4000-8000-000000000001', 'Somewhere Else', 'temporary')$q$,
  '22023', 'rooms outside the verified list are rejected');
select pg_temp.expect_sqlstate(
  $q$select public.publish_room_change('e3000000-0000-4000-8000-000000000002', 'LIB 2F', 'temporary')$q$,
  '42501', 'faculty cannot change rooms for another faculty member''s class');
select pg_temp.expect_sqlstate(
  $q$select public.publish_room_change('e3000000-0000-4000-8000-000000000001', 'CAS 101', 'temporary')$q$,
  '22023', 'a change to the room the class already uses is rejected');
select pg_temp.assert_true(
  (public.publish_room_change('e3000000-0000-4000-8000-000000000001', 'LIB 2F', 'temporary', now(), null, 'Aircon repair') ->> 'recipients')::int = 1,
  'publishing reports how many enrolled students are notified');
select pg_temp.assert_true((
  select original_room = 'CAS 101' and room_code = 'LIB 2F' and change_kind = 'temporary'
    and expires_at = ((date_trunc('day', now() at time zone 'Asia/Manila') + interval '1 day' - interval '1 minute') at time zone 'Asia/Manila')
  from public.spatial_logs where assignment_id = 'e3000000-0000-4000-8000-000000000001' and reason = 'Aircon repair'
), 'the original room comes from the schedule and a temporary change ends with the local day');
select pg_temp.expect_sqlstate(
  $q$update public.spatial_logs set new_room = 'GYM' where assignment_id = 'e3000000-0000-4000-8000-000000000001'$q$,
  '42501', 'room changes cannot be edited in place');

-- A future permanent change is shown as upcoming without changing today's room.
select public.publish_room_change('e3000000-0000-4000-8000-000000000001', 'GYM', 'permanent', now() + interval '2 days', null, 'New lab assignment');

-- An older client's direct insert gets server values and still notifies.
insert into public.spatial_logs (faculty_id, assignment_id, original_room, new_room, reason, created_at)
values ('e1000000-0000-4000-8000-000000000002', 'e3000000-0000-4000-8000-000000000001', 'Forged', 'CAS 101', 'Legacy client', '2020-01-01');
select pg_temp.assert_true((
  select faculty_id = 'e1000000-0000-4000-8000-000000000001' and original_room = 'LIB 2F'
    and created_at >= now() and expires_at is not null and change_kind = 'temporary'
  from public.spatial_logs where reason = 'Legacy client'
), 'direct inserts cannot forge the author, original room or timing');

-- Students see their notices and the class's current room ----------------------------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"e1000000-0000-4000-8000-000000000003"}', true);
select pg_temp.assert_true((
  select count(*) = 3 and bool_and(kind = 'room_change') and bool_and(link = '/')
  from public.user_notifications
), 'the enrolled student is notified of each published change');
select pg_temp.assert_true((
  select (s -> 0 ->> 'current_room') = 'CAS 101'
    and (s -> 0 ->> 'faculty_name') = 'Rooms fixture 1'
    and (s -> 0 -> 'meeting_days') = '[1, 3, 5]'::jsonb
    and (s -> 0 -> 'upcoming_change' ->> 'new_room') = 'GYM'
  from (select public.get_my_class_schedule() as s) schedule
), 'the schedule shows the room in effect now and the upcoming permanent change');
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"e1000000-0000-4000-8000-000000000004"}', true);
select pg_temp.assert_true(
  (select count(*) = 0 from public.user_notifications), 'students outside the class are not notified');
select pg_temp.assert_true(
  public.get_my_class_schedule() = '[]'::jsonb, 'an unenrolled student has no classes listed');

-- Cancelling a change notifies the class and restores the earlier room -----------------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"e1000000-0000-4000-8000-000000000001"}', true);
select public.cancel_room_change((select id from public.spatial_logs where reason = 'Legacy client'), 'Posted by mistake');
select pg_temp.expect_sqlstate(
  $q$select public.cancel_room_change((select id from public.spatial_logs where reason = 'Legacy client'), null)$q$,
  '55000', 'a change cannot be cancelled twice');
select pg_temp.assert_true((
  select (s -> 0 ->> 'current_room') = 'LIB 2F' and (s -> 0 ->> 'enrolled_count')::int = 1
  from (select public.get_my_class_schedule() as s) schedule
), 'after cancelling, the class is back in the room of the earlier active change');
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"e1000000-0000-4000-8000-000000000003"}', true);
select pg_temp.assert_true((
  select count(*) = 1 from public.user_notifications where title like 'Room change cancelled%'
), 'students are told when a change is cancelled');

rollback;
