-- ISOLATED DATABASE ONLY. Requires migrations through 202612040003_class_rosters.sql and an empty
-- cas_admin.authorities table. All data is synthetic. Everything rolls back.
--
-- Admin1 imports one CSV row per student per class for a registry term. A preview changes nothing;
-- applying creates the classes and enrollments, and a faculty room change then reaches exactly the
-- imported students. A re-import ends enrollments the file no longer lists.
begin;

do $$ begin
  if current_setting('cas_assist.isolated_test', true) is distinct from 'true' then
    raise exception 'Refusing fixtures: explicitly select an isolated test database';
  end if;
  if exists (select 1 from cas_admin.authorities) then
    raise exception 'Refusing fixtures: authority table must be empty on the isolated test target';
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
-- One CSV row as the API sends it.
create function pg_temp.class_row(n int, subject text, section text, faculty text, days text, starts text, ends text,
  room text, student text, title text default 'Synthetic Subject')
returns jsonb language sql immutable as $$
  select jsonb_build_object('row_number', n, 'subject_code', subject, 'subject_title', title, 'section_code', section,
    'block_code', 'A', 'faculty_email', faculty, 'days', days, 'start_time', starts, 'end_time', ends, 'room', room,
    'student_number', student)
$$;
create temporary table outcomes (name text primary key, value jsonb);
create function pg_temp.v(p_name text) returns jsonb language sql stable as $$ select value from outcomes where name = p_name $$;
do $$ declare temporary_schema text; begin
  select nspname into temporary_schema from pg_namespace where oid = pg_my_temp_schema();
  execute format('grant usage on schema %I to authenticated, anon, service_role', temporary_schema);
end $$;
grant execute on function pg_temp.assert_true(boolean, text), pg_temp.expect_sqlstate(text, text, text),
  pg_temp.class_row(int, text, text, text, text, text, text, text, text, text), pg_temp.v(text) to authenticated, service_role;
grant all on outcomes to authenticated, service_role;

select pg_temp.assert_true(
  has_function_privilege('service_role', 'public.class_roster_import(uuid,uuid,text,text,jsonb,boolean)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.class_roster_import(uuid,uuid,text,text,jsonb,boolean)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.class_roster_import(uuid,uuid,text,text,jsonb,boolean)', 'EXECUTE')
  and has_function_privilege('service_role', 'public.class_roster_overview(uuid,uuid)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.class_roster_overview(uuid,uuid)', 'EXECUTE')
  and not has_table_privilege('authenticated', 'public.class_roster_imports', 'SELECT,INSERT,UPDATE,DELETE'),
  'class rosters are imported only through the operations API, never directly by a signed-in client');
select pg_temp.assert_true(
  cas_internal.day_pattern_is_clear('MWF') and cas_internal.day_pattern_is_clear('TTh')
  and cas_internal.day_pattern_is_clear('TuTh') and cas_internal.day_pattern_is_clear('M W F')
  and cas_internal.day_pattern_is_clear('Monday, Wednesday') and cas_internal.day_pattern_is_clear('Tues and Thurs')
  and cas_internal.day_pattern_is_clear('Mon-Fri') and cas_internal.day_pattern_is_clear('S')
  and not cas_internal.day_pattern_is_clear('someday') and not cas_internal.day_pattern_is_clear('TBA')
  and not cas_internal.day_pattern_is_clear('') and not cas_internal.day_pattern_is_clear(null),
  'an import accepts day names, Mon-Fri and letter codes, and refuses anything else rather than guessing');

-- Fixtures ------------------------------------------------------------------------------------------------------
-- 1 Admin1, 2 Admin2, 3 staff, 4 faculty (verified), 5 faculty (pending), 6-9 students
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
insert into auth.users (id, email, raw_user_meta_data)
select ('ca000000-0000-4000-8000-' || lpad(to_hex(n), 12, '0'))::uuid, 'roster-' || n || '@neu.edu.ph',
       jsonb_build_object('display_name', 'Roster fixture ' || n)
from generate_series(1, 9) n;
update public.users_account_registry set verification_status = 'verified'
  where id::text like 'ca000000-0000-4000-8000-%' and id <> 'ca000000-0000-4000-8000-000000000005';
update public.users_account_registry
set role = (jsonb_populate_record(null::public.users_account_registry, jsonb_build_object('role', case
  when id in ('ca000000-0000-4000-8000-000000000001', 'ca000000-0000-4000-8000-000000000002') then 'super_admin'
  when id = 'ca000000-0000-4000-8000-000000000003' then 'staff'
  when id in ('ca000000-0000-4000-8000-000000000004', 'ca000000-0000-4000-8000-000000000005') then 'faculty'
  else 'student' end))).role
where id::text like 'ca000000-0000-4000-8000-%';
insert into cas_admin.authorities (user_id, level) values
  ('ca000000-0000-4000-8000-000000000001', 'primary'),
  ('ca000000-0000-4000-8000-000000000002', 'delegated');
insert into public.cas_programs (code, name, is_active) values ('ROSTER-SYN', 'Synthetic roster program', true);
insert into public.campus_rooms (code, name) values ('CAS 101', 'CAS 101'), ('CAS 205', 'CAS 205');
insert into public.academic_terms (id, academic_year, semester, is_current)
  values ('ca100000-0000-4000-8000-000000000001', '2026-2027', 1, false);
insert into public.roster_import_batches (id, term_id, file_name, file_sha256, row_count, status, uploaded_by)
  values ('ca200000-0000-4000-8000-000000000001', 'ca100000-0000-4000-8000-000000000001', 'registrar.csv', repeat('a', 64), 4,
          'confirmed', 'ca000000-0000-4000-8000-000000000001');
-- Students: 6 and 7 enrolled with accounts; 8 enrolled without an account; 9 has an account but is not enrolled this term.
insert into public.student_registry (id, student_number, institutional_email, first_name, last_name, account_id) values
  ('ca300000-0000-4000-8000-000000000006', '26-00006-001', 'roster-6@neu.edu.ph', 'Synthetic', 'Six', 'ca000000-0000-4000-8000-000000000006'),
  ('ca300000-0000-4000-8000-000000000007', '26-00007-001', 'roster-7@neu.edu.ph', 'Synthetic', 'Seven', 'ca000000-0000-4000-8000-000000000007'),
  ('ca300000-0000-4000-8000-000000000008', '26-00008-001', 'roster-8-pending@neu.edu.ph', 'Synthetic', 'Eight', null),
  ('ca300000-0000-4000-8000-000000000009', '26-00009-001', 'roster-9@neu.edu.ph', 'Synthetic', 'Nine', 'ca000000-0000-4000-8000-000000000009');
insert into public.student_term_enrollments (registry_id, term_id, program_code, year_level, block_code, enrollment_status, source_batch_id)
select r.id, 'ca100000-0000-4000-8000-000000000001', 'ROSTER-SYN', 2, 'A',
       case when r.student_number = '26-00009-001' then 'not_enrolled' else 'enrolled' end, 'ca200000-0000-4000-8000-000000000001'
from public.student_registry r where r.id::text like 'ca300000-%';
insert into public.student_program_memberships (student_id, program_code, year_level)
select ('ca000000-0000-4000-8000-' || lpad(to_hex(n), 12, '0'))::uuid, 'ROSTER-SYN', 2 from generate_series(6, 9) n;

create temporary table files (name text primary key, rows jsonb);
grant all on files to service_role;
insert into files values
  ('good', jsonb_build_array(
    pg_temp.class_row(2, 'psy 101', 'a', 'Roster-4@neu.edu.ph', 'MWF', '09:00', '10:00', 'cas 101', '26-00006-001'),
    pg_temp.class_row(3, 'PSY 101', 'A', 'roster-4@neu.edu.ph', 'MWF', '09:00', '10:00', 'CAS 101', '26-00007-001'),
    pg_temp.class_row(4, 'PSY 101', 'A', 'roster-4@neu.edu.ph', 'MWF', '09:00', '10:00', 'CAS 101', '26-00008-001'),
    pg_temp.class_row(5, 'PSY 101', 'A', 'roster-4@neu.edu.ph', 'MWF', '09:00', '10:00', 'CAS 101', '26-00009-001'),
    pg_temp.class_row(6, 'PSY 101', 'A', 'roster-4@neu.edu.ph', 'MWF', '09:00', '10:00', 'CAS 101', '26-99999-001'),
    pg_temp.class_row(7, 'PSY 101', 'A', 'roster-4@neu.edu.ph', 'MWF', '09:00', '10:00', 'CAS 101', '26-00006-001'),
    pg_temp.class_row(8, 'PSY 102', 'B', 'roster-4@neu.edu.ph', 'TTh', '1:00 PM', '2:30 PM', '', '26-00006-001'))),
  ('broken', jsonb_build_array(
    pg_temp.class_row(2, 'PSY 103', 'A', 'roster-4@neu.edu.ph', 'someday', '09:00', '10:00', '', '26-00006-001'),
    pg_temp.class_row(3, 'PSY 104', 'A', 'roster-4@neu.edu.ph', 'MWF', '09:00', '10:00', 'MOON 1', '26-00006-001'),
    pg_temp.class_row(4, 'PSY 105', 'A', 'roster-5@neu.edu.ph', 'MWF', '09:00', '10:00', '', '26-00006-001'),
    pg_temp.class_row(5, 'PSY 106', 'A', 'roster-4@neu.edu.ph', 'MWF', '09:00', '10:00', '', '26-00006-001'),
    pg_temp.class_row(6, 'PSY 106', 'A', 'roster-4@neu.edu.ph', 'MWF', '10:00', '11:00', '', '26-00007-001'),
    pg_temp.class_row(7, 'PSY 107', 'A', 'roster-4@neu.edu.ph', 'MWF', '11:00', '10:00', '', '26-00006-001'))),
  ('reimport', jsonb_build_array(
    pg_temp.class_row(2, 'PSY 101', 'A', 'roster-4@neu.edu.ph', 'MWF', '09:00', '10:00', 'CAS 101', '26-00006-001')));

set local role service_role;

select pg_temp.expect_sqlstate(
  $q$select public.class_roster_import('ca000000-0000-4000-8000-000000000002', 'ca100000-0000-4000-8000-000000000001', 'classes.csv', repeat('b', 64), (select rows from files where name = 'good'), false)$q$,
  '42501', 'the delegated administrator cannot import class rosters');
select pg_temp.expect_sqlstate(
  $q$select public.class_roster_import('ca000000-0000-4000-8000-000000000003', 'ca100000-0000-4000-8000-000000000001', 'classes.csv', repeat('b', 64), (select rows from files where name = 'good'), false)$q$,
  '42501', 'office staff cannot import class rosters');

-- Preview -----------------------------------------------------------------------------------------------------
insert into outcomes select 'preview', public.class_roster_import('ca000000-0000-4000-8000-000000000001',
  'ca100000-0000-4000-8000-000000000001', 'classes.csv', repeat('b', 64), (select rows from files where name = 'good'), false);
select pg_temp.assert_true(
  not (pg_temp.v('preview') ->> 'applied')::boolean
  and (pg_temp.v('preview') ->> 'rows')::int = 7 and (pg_temp.v('preview') ->> 'ready')::int = 3
  and (pg_temp.v('preview') ->> 'blocking')::int = 0 and (pg_temp.v('preview') ->> 'skipped')::int = 4
  and pg_temp.v('preview') -> 'byStatus' = '{"ready": 3, "no_account": 1, "not_enrolled": 1, "unknown_student": 1, "duplicate": 1}'::jsonb
  and pg_temp.v('preview') -> 'term' ->> 'code' = '2026-2027-1',
  'the preview classifies every row: three ready, and a student without an account, one not enrolled this term, an unknown number and a repeat');
select pg_temp.assert_true(
  jsonb_array_length(pg_temp.v('preview') -> 'classes') = 2
  and pg_temp.v('preview') -> 'classes' -> 0 @> '{"subject_code": "PSY 101", "section_code": "A", "room": "CAS 101", "students": 2, "existing": false, "starts_at": "09:00"}'
  and pg_temp.v('preview') -> 'classes' -> 1 @> '{"subject_code": "PSY 102", "section_code": "B", "students": 1, "starts_at": "13:00", "ends_at": "14:30"}'
  and (select count(*) from public.faculty_assignments where term_code = '2026-2027-1') = 0,
  'codes, emails and rooms are matched without regard to case, and a preview writes nothing');

insert into outcomes select 'broken', public.class_roster_import('ca000000-0000-4000-8000-000000000001',
  'ca100000-0000-4000-8000-000000000001', 'broken.csv', repeat('c', 64), (select rows from files where name = 'broken'), false);
select pg_temp.assert_true(
  (pg_temp.v('broken') ->> 'blocking')::int = 6
  and pg_temp.v('broken') -> 'byStatus' = '{"invalid": 2, "unknown_room": 1, "unknown_faculty": 1, "conflict": 2}'::jsonb
  and pg_temp.v('broken') -> 'problems' -> 0 ->> 'message' like 'Days are not recognised%'
  and pg_temp.v('broken') -> 'problems' -> 5 ->> 'message' = 'The class must end after it starts',
  'unreadable days, a room not in the list, an unverified faculty member, disagreeing rows and an impossible time are each explained');
select pg_temp.expect_sqlstate(
  $q$select public.class_roster_import('ca000000-0000-4000-8000-000000000001', 'ca100000-0000-4000-8000-000000000001', 'broken.csv', repeat('c', 64), (select rows from files where name = 'broken'), true)$q$,
  '55000', 'a file with class problems cannot be applied');

-- Apply ---------------------------------------------------------------------------------------------------------
insert into outcomes select 'applied', public.class_roster_import('ca000000-0000-4000-8000-000000000001',
  'ca100000-0000-4000-8000-000000000001', 'classes.csv', repeat('b', 64), (select rows from files where name = 'good'), true);
select pg_temp.assert_true(
  (pg_temp.v('applied') ->> 'applied')::boolean and (pg_temp.v('applied') ->> 'enrolled')::int = 3
  and (pg_temp.v('applied') ->> 'dropped')::int = 0
  and (select count(*) from public.faculty_assignments where term_code = '2026-2027-1' and is_active) = 2
  and (select meeting_days = '{1,3,5}' and room = 'CAS 101' and starts_at = '09:00' and faculty_id = 'ca000000-0000-4000-8000-000000000004'
       from public.faculty_assignments where term_code = '2026-2027-1' and subject_code = 'PSY 101')
  and (select count(*) from public.student_enrollments se join public.faculty_assignments fa on fa.id = se.assignment_id
       where fa.term_code = '2026-2027-1' and se.state = 'active') = 3
  and (select row_count = 7 and class_count = 2 and enrolled_count = 3 and skipped_count = 4
       from public.class_roster_imports where id = (pg_temp.v('applied') ->> 'importId')::uuid),
  'applying creates both classes for the faculty member, enrolls the three ready rows and records the import');
reset role;

-- The point of the data: a room change reaches exactly the imported students ------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"ca000000-0000-4000-8000-000000000004"}', true);
select pg_temp.assert_true((
  select (public.publish_room_change(fa.id, 'CAS 205', 'temporary', null, null, 'Synthetic projector repair') ->> 'recipients')::int = 2
  from public.faculty_assignments fa where fa.term_code = '2026-2027-1' and fa.subject_code = 'PSY 101'
), 'the faculty member can move the imported class, and exactly its two enrolled students are notified');
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"ca000000-0000-4000-8000-000000000006"}', true);
select pg_temp.assert_true(
  (select jsonb_array_length(c) = 2 and c -> 0 ->> 'subject_code' = 'PSY 101' and c -> 0 ->> 'scheduled_room' = 'CAS 101'
     and c -> 1 ->> 'subject_code' = 'PSY 102' and c -> 1 -> 'meeting_days' = '[2, 4]'::jsonb
   from (select public.get_my_class_schedule() as c) s),
  'an imported student sees both classes on their schedule');
reset role;

-- Re-import ends enrollments the file no longer lists, only in the classes it lists ------------------------------
set local role service_role;
insert into outcomes select 'reimport', public.class_roster_import('ca000000-0000-4000-8000-000000000001',
  'ca100000-0000-4000-8000-000000000001', 'classes-v2.csv', repeat('d', 64), (select rows from files where name = 'reimport'), true);
select pg_temp.assert_true(
  (pg_temp.v('reimport') ->> 'dropped')::int = 1 and (pg_temp.v('reimport') ->> 'enrolled')::int = 0
  and (select se.state = 'dropped' from public.student_enrollments se join public.faculty_assignments fa on fa.id = se.assignment_id
       where fa.subject_code = 'PSY 101' and se.student_id = 'ca000000-0000-4000-8000-000000000007')
  and (select se.state = 'active' from public.student_enrollments se join public.faculty_assignments fa on fa.id = se.assignment_id
       where fa.subject_code = 'PSY 102' and se.student_id = 'ca000000-0000-4000-8000-000000000006'),
  'a re-import ends the enrollment of a student it no longer lists, and leaves classes it does not mention alone');
insert into outcomes select 'again', public.class_roster_import('ca000000-0000-4000-8000-000000000001',
  'ca100000-0000-4000-8000-000000000001', 'classes-v2.csv', repeat('d', 64), (select rows from files where name = 'reimport'), true);
select pg_temp.assert_true(
  (pg_temp.v('again') ->> 'enrolled')::int = 0 and (pg_temp.v('again') ->> 'dropped')::int = 0,
  'importing the same file again changes nothing');

select pg_temp.assert_true((
  select (r ->> 'classes')::int = 2 and (r ->> 'faculty')::int = 1 and (r ->> 'enrollments')::int = 2
    and jsonb_array_length(r -> 'imports') = 3
  from (select public.class_roster_overview('ca000000-0000-4000-8000-000000000002', 'ca100000-0000-4000-8000-000000000001') r) o
), 'both administrators can see the term''s classes, enrollments and recent imports');
select pg_temp.expect_sqlstate(
  $q$select public.class_roster_overview('ca000000-0000-4000-8000-000000000003', 'ca100000-0000-4000-8000-000000000001')$q$,
  '42501', 'office staff cannot read the class roster overview');
reset role;

rollback;
