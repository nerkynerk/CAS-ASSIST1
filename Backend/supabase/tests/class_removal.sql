-- ISOLATED DATABASE ONLY. Requires migrations through 202612060001_class_removal_and_current_term.sql and an empty
-- cas_admin.authorities table. All data is synthetic. Everything rolls back.
--
-- Admin1 removes a class: it leaves every schedule, its enrollments end, it can no longer be moved, and the removal
-- is audited; importing it again brings it back. Schedules and room changes cover only the term marked current, and
-- every active class while no term is marked current.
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
create function pg_temp.class_row(n int, subject text, section text, room text, student text)
returns jsonb language sql immutable as $$
  select jsonb_build_object('row_number', n, 'subject_code', subject, 'subject_title', 'Synthetic Subject', 'section_code', section,
    'block_code', 'A', 'faculty_email', 'removal-4@neu.edu.ph', 'days', 'MWF', 'start_time', '09:00', 'end_time', '10:00',
    'room', room, 'student_number', student)
$$;
-- The subject codes on the signed-in user's schedule, in order.
create function pg_temp.schedule_for(p_user uuid) returns text language plpgsql as $$
declare codes text;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', p_user)::text, true);
  select coalesce(string_agg(c ->> 'subject_code', ',' order by c ->> 'subject_code'), '') into codes
  from jsonb_array_elements(public.get_my_class_schedule()) c;
  return codes;
end $$;
create temporary table outcomes (name text primary key, value jsonb);
create function pg_temp.v(p_name text) returns jsonb language sql stable as $$ select value from outcomes where name = p_name $$;
do $$ declare temporary_schema text; begin
  select nspname into temporary_schema from pg_namespace where oid = pg_my_temp_schema();
  execute format('grant usage on schema %I to authenticated, anon, service_role', temporary_schema);
end $$;
grant execute on function pg_temp.assert_true(boolean, text), pg_temp.expect_sqlstate(text, text, text),
  pg_temp.class_row(int, text, text, text, text), pg_temp.schedule_for(uuid), pg_temp.v(text) to authenticated, service_role;
grant all on outcomes to authenticated, service_role;

select pg_temp.assert_true(
  has_function_privilege('service_role', 'public.class_roster_remove_class(uuid,uuid,text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.class_roster_remove_class(uuid,uuid,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.class_roster_remove_class(uuid,uuid,text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.get_my_class_schedule()', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.publish_room_change(uuid,text,text,timestamptz,timestamptz,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.get_my_class_schedule()', 'EXECUTE'),
  'classes are removed only through the operations API, and schedules keep their earlier privileges');

-- Fixtures ------------------------------------------------------------------------------------------------------
-- 1 Admin1, 2 Admin2, 3 staff, 4 faculty, 6-7 students
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
insert into auth.users (id, email, raw_user_meta_data)
select ('cb000000-0000-4000-8000-' || lpad(to_hex(n), 12, '0'))::uuid, 'removal-' || n || '@neu.edu.ph',
       jsonb_build_object('display_name', 'Removal fixture ' || n)
from unnest(array[1, 2, 3, 4, 6, 7]) n;
update public.users_account_registry set verification_status = 'verified' where id::text like 'cb000000-0000-4000-8000-%';
update public.users_account_registry
set role = (jsonb_populate_record(null::public.users_account_registry, jsonb_build_object('role', case
  when id in ('cb000000-0000-4000-8000-000000000001', 'cb000000-0000-4000-8000-000000000002') then 'super_admin'
  when id = 'cb000000-0000-4000-8000-000000000003' then 'staff'
  when id = 'cb000000-0000-4000-8000-000000000004' then 'faculty'
  else 'student' end))).role
where id::text like 'cb000000-0000-4000-8000-%';
insert into cas_admin.authorities (user_id, level) values
  ('cb000000-0000-4000-8000-000000000001', 'primary'),
  ('cb000000-0000-4000-8000-000000000002', 'delegated');
insert into public.cas_programs (code, name, is_active) values ('REMOVAL-SYN', 'Synthetic removal program', true);
insert into public.campus_rooms (code, name) values ('CAS 101', 'CAS 101'), ('CAS 205', 'CAS 205');
insert into public.academic_terms (id, academic_year, semester, is_current) values
  ('cb100000-0000-4000-8000-000000000001', '2026-2027', 1, false),
  ('cb100000-0000-4000-8000-000000000002', '2026-2027', 2, false);
insert into public.roster_import_batches (id, term_id, file_name, file_sha256, row_count, status, uploaded_by)
  values ('cb200000-0000-4000-8000-000000000001', 'cb100000-0000-4000-8000-000000000001', 'registrar.csv', repeat('a', 64), 2,
          'confirmed', 'cb000000-0000-4000-8000-000000000001');
insert into public.student_registry (id, student_number, institutional_email, first_name, last_name, account_id) values
  ('cb300000-0000-4000-8000-000000000006', '26-00106-001', 'removal-6@neu.edu.ph', 'Synthetic', 'Six', 'cb000000-0000-4000-8000-000000000006'),
  ('cb300000-0000-4000-8000-000000000007', '26-00107-001', 'removal-7@neu.edu.ph', 'Synthetic', 'Seven', 'cb000000-0000-4000-8000-000000000007');
insert into public.student_term_enrollments (registry_id, term_id, program_code, year_level, block_code, enrollment_status, source_batch_id)
select r.id, 'cb100000-0000-4000-8000-000000000001', 'REMOVAL-SYN', 2, 'A', 'enrolled', 'cb200000-0000-4000-8000-000000000001'
from public.student_registry r where r.id::text like 'cb300000-%';
insert into public.student_program_memberships (student_id, program_code, year_level)
select ('cb000000-0000-4000-8000-' || lpad(to_hex(n), 12, '0'))::uuid, 'REMOVAL-SYN', 2 from unnest(array[6, 7]) n;

create temporary table files (name text primary key, rows jsonb);
grant all on files to service_role;
insert into files values
  ('first term', jsonb_build_array(
    pg_temp.class_row(2, 'PSY 101', 'A', 'CAS 101', '26-00106-001'),
    pg_temp.class_row(3, 'PSY 101', 'A', 'CAS 101', '26-00107-001'),
    pg_temp.class_row(4, 'PSY 102', 'B', 'CAS 101', '26-00106-001')));

set local role service_role;
insert into outcomes select 'import', public.class_roster_import('cb000000-0000-4000-8000-000000000001',
  'cb100000-0000-4000-8000-000000000001', 'first-term.csv', repeat('b', 64), (select rows from files where name = 'first term'), true);
reset role;
-- A class of the second term, which student 6 also takes.
insert into public.faculty_assignments (id, faculty_id, subject_code, subject_title, section_code, room, day_pattern, starts_at, ends_at, term_code)
  values ('cb400000-0000-4000-8000-000000000001', 'cb000000-0000-4000-8000-000000000004', 'PSY 201', 'Synthetic Second Term', 'A',
          'CAS 101', 'TTh', '13:00', '14:30', '2026-2027-2');
insert into public.student_enrollments (student_id, assignment_id)
  values ('cb000000-0000-4000-8000-000000000006', 'cb400000-0000-4000-8000-000000000001');
create temporary table classes as
  select subject_code, id from public.faculty_assignments where faculty_id = 'cb000000-0000-4000-8000-000000000004';
grant select on classes to authenticated, service_role;
create function pg_temp.class_id(p_subject text) returns uuid language sql stable as $$ select id from classes where subject_code = p_subject $$;
grant execute on function pg_temp.class_id(text) to authenticated, service_role;

select pg_temp.assert_true((pg_temp.v('import') ->> 'enrolled')::int = 3 and (select count(*) from classes) = 3,
  'fixtures: two first-term classes imported and one second-term class');

-- No term marked current: every active class, as before ------------------------------------------------------------
set local role authenticated;
select pg_temp.assert_true(
  pg_temp.schedule_for('cb000000-0000-4000-8000-000000000006') = 'PSY 101,PSY 102,PSY 201'
  and pg_temp.schedule_for('cb000000-0000-4000-8000-000000000004') = 'PSY 101,PSY 102,PSY 201',
  'with no term marked current, the student and the faculty member see every active class, exactly as before');
reset role;

-- The first term is current: only its classes ----------------------------------------------------------------------
update public.academic_terms set is_current = true where id = 'cb100000-0000-4000-8000-000000000001';
set local role authenticated;
select pg_temp.assert_true(
  pg_temp.schedule_for('cb000000-0000-4000-8000-000000000006') = 'PSY 101,PSY 102'
  and pg_temp.schedule_for('cb000000-0000-4000-8000-000000000004') = 'PSY 101,PSY 102',
  'once a term is current, schedules show only its classes');
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"cb000000-0000-4000-8000-000000000004"}', true);
select pg_temp.expect_sqlstate(
  $q$select public.publish_room_change(pg_temp.class_id('PSY 201'), 'CAS 205', 'temporary', null, null, 'Synthetic')$q$,
  '22023', 'a class outside the current term cannot change rooms, so last term''s students are not notified');
select pg_temp.assert_true(
  (public.publish_room_change(pg_temp.class_id('PSY 102'), 'CAS 205', 'temporary', null, null, 'Synthetic') ->> 'recipients')::int = 1,
  'a current-term class still changes rooms and reaches its student');
reset role;

set local role service_role;
insert into outcomes select 'overview', public.class_roster_overview('cb000000-0000-4000-8000-000000000002', 'cb100000-0000-4000-8000-000000000001');
select pg_temp.assert_true(
  (pg_temp.v('overview') ->> 'classes')::int = 2 and jsonb_array_length(pg_temp.v('overview') -> 'imports') = 1
  and jsonb_array_length(pg_temp.v('overview') -> 'class_list') = 2
  and pg_temp.v('overview') -> 'class_list' -> 0 @> jsonb_build_object('id', pg_temp.class_id('PSY 101'), 'subject_code', 'PSY 101',
      'section_code', 'A', 'faculty_name', 'Removal fixture 4', 'room', 'CAS 101', 'days', 'MWF', 'starts_at', '09:00', 'students', 2),
  'both administrators see the term''s classes, each with its faculty member, time, room and student count');

-- Removing a class -------------------------------------------------------------------------------------------------
select pg_temp.expect_sqlstate(
  $q$select public.class_roster_remove_class('cb000000-0000-4000-8000-000000000002', pg_temp.class_id('PSY 101'), 'Class cancelled by the dean')$q$,
  '42501', 'the delegated administrator cannot remove a class');
select pg_temp.expect_sqlstate(
  $q$select public.class_roster_remove_class('cb000000-0000-4000-8000-000000000003', pg_temp.class_id('PSY 101'), 'Class cancelled by the dean')$q$,
  '42501', 'office staff cannot remove a class');
select pg_temp.expect_sqlstate(
  $q$select public.class_roster_remove_class('cb000000-0000-4000-8000-000000000001', pg_temp.class_id('PSY 101'), 'no')$q$,
  '22023', 'a removal needs a reason');
select pg_temp.expect_sqlstate(
  $q$select public.class_roster_remove_class('cb000000-0000-4000-8000-000000000001', 'cb400000-0000-4000-8000-0000000000ff', 'Class cancelled by the dean')$q$,
  'P0002', 'an unknown class is reported as not found');
select pg_temp.assert_true(
  (select is_active from public.faculty_assignments where id = pg_temp.class_id('PSY 101'))
  and (select count(*) from public.audit_events where entity_type = 'class_assignment') = 0,
  'refused removals change nothing');

insert into outcomes select 'removed', public.class_roster_remove_class('cb000000-0000-4000-8000-000000000001',
  pg_temp.class_id('PSY 101'), '  Class cancelled by the dean  ');
select pg_temp.assert_true(
  (pg_temp.v('removed') ->> 'removed')::boolean and (pg_temp.v('removed') ->> 'enrollments_ended')::int = 2
  and pg_temp.v('removed') ->> 'subject_code' = 'PSY 101'
  and not (select is_active from public.faculty_assignments where id = pg_temp.class_id('PSY 101'))
  and (select count(*) from public.student_enrollments where assignment_id = pg_temp.class_id('PSY 101') and state = 'dropped') = 2
  and (select count(*) from public.student_enrollments where assignment_id = pg_temp.class_id('PSY 102') and state = 'active') = 1,
  'removing archives the class and ends its two enrollments, and leaves the other class alone');
select pg_temp.assert_true((
  select count(*) = 1 and bool_and(a.action = 'update' and a.actor_id = 'cb000000-0000-4000-8000-000000000001'
    and a.new_data @> '{"is_active": false, "reason": "Class cancelled by the dean", "enrollments_ended": 2, "subject_code": "PSY 101"}'
    and a.old_data @> '{"is_active": true}')
  from public.audit_events a where a.entity_type = 'class_assignment' and a.entity_id = pg_temp.class_id('PSY 101')::text
), 'the removal is written to the audit log with its reason and the number of enrollments ended');
insert into outcomes select 'after removal', public.class_roster_overview('cb000000-0000-4000-8000-000000000001', 'cb100000-0000-4000-8000-000000000001');
select pg_temp.assert_true(
  (pg_temp.v('after removal') ->> 'classes')::int = 1 and (pg_temp.v('after removal') ->> 'enrollments')::int = 1
  and jsonb_array_length(pg_temp.v('after removal') -> 'class_list') = 1
  and pg_temp.v('after removal') -> 'class_list' -> 0 ->> 'subject_code' = 'PSY 102',
  'the overview no longer counts or lists the removed class');
insert into outcomes select 'again', public.class_roster_remove_class('cb000000-0000-4000-8000-000000000001',
  pg_temp.class_id('PSY 101'), 'Class cancelled by the dean');
select pg_temp.assert_true(
  not (pg_temp.v('again') ->> 'removed')::boolean and (pg_temp.v('again') ->> 'enrollments_ended')::int = 0
  and (select count(*) from public.audit_events where entity_type = 'class_assignment') = 1,
  'removing a class that is already removed changes nothing and is not audited twice');
reset role;

set local role authenticated;
select pg_temp.assert_true(
  pg_temp.schedule_for('cb000000-0000-4000-8000-000000000006') = 'PSY 102'
  and pg_temp.schedule_for('cb000000-0000-4000-8000-000000000007') = ''
  and pg_temp.schedule_for('cb000000-0000-4000-8000-000000000004') = 'PSY 102',
  'the removed class leaves the schedules of its students and its faculty member');
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"cb000000-0000-4000-8000-000000000004"}', true);
select pg_temp.expect_sqlstate(
  $q$select public.publish_room_change(pg_temp.class_id('PSY 101'), 'CAS 205', 'temporary', null, null, 'Synthetic')$q$,
  '42501', 'a removed class can no longer change rooms');
reset role;

-- Importing the class again brings it back ---------------------------------------------------------------------------
set local role service_role;
insert into outcomes select 'restored', public.class_roster_import('cb000000-0000-4000-8000-000000000001',
  'cb100000-0000-4000-8000-000000000001', 'first-term.csv', repeat('b', 64), (select rows from files where name = 'first term'), true);
select pg_temp.assert_true(
  (pg_temp.v('restored') ->> 'enrolled')::int = 2
  and (select is_active from public.faculty_assignments where id = pg_temp.class_id('PSY 101'))
  and (select count(*) from public.student_enrollments where assignment_id = pg_temp.class_id('PSY 101') and state = 'active') = 2,
  'importing a removed class again restores it with its listed students');
reset role;

-- The next term becomes current: last term's classes leave every schedule --------------------------------------------
update public.academic_terms set is_current = false where id = 'cb100000-0000-4000-8000-000000000001';
update public.academic_terms set is_current = true where id = 'cb100000-0000-4000-8000-000000000002';
set local role authenticated;
select pg_temp.assert_true(
  pg_temp.schedule_for('cb000000-0000-4000-8000-000000000006') = 'PSY 201'
  and pg_temp.schedule_for('cb000000-0000-4000-8000-000000000007') = ''
  and pg_temp.schedule_for('cb000000-0000-4000-8000-000000000004') = 'PSY 201',
  'when the next term is marked current, last term''s classes leave every schedule without anyone removing them');
reset role;
select pg_temp.assert_true(
  (select count(*) from public.faculty_assignments where faculty_id = 'cb000000-0000-4000-8000-000000000004' and is_active) = 3,
  'last term''s classes stay in the database as history');

rollback;
