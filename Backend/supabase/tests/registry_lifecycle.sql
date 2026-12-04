-- ISOLATED DATABASE ONLY. Requires migrations through 202611280015_semester_access_gate.sql
-- and an empty cas_admin.authorities table. All data is synthetic. Everything rolls back.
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

-- Runs has_active_cas_access() as the given account, then returns to the superuser with service-role claims.
create function pg_temp.access_of(p_user uuid)
returns boolean language plpgsql as $$
declare result boolean;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', p_user)::text, true);
  execute 'set local role authenticated';
  result := public.has_active_cas_access();
  execute 'reset role';
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  return result;
end $$;

do $$ declare temporary_schema text; begin
  select nspname into temporary_schema from pg_namespace where oid = pg_my_temp_schema();
  execute format('grant usage on schema %I to authenticated, anon, service_role', temporary_schema);
end $$;
grant execute on function pg_temp.assert_true(boolean, text), pg_temp.expect_sqlstate(text, text, text)
to authenticated, anon, service_role;

select pg_temp.assert_true(
  has_function_privilege('authenticated', 'public.my_registry_record()', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.report_registry_correction(text[],text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.report_registry_correction(text[],text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.registry_end_student_access(uuid,uuid,uuid[],text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.registry_confirm_roster_complete(uuid,uuid,text)', 'EXECUTE'),
  'students can only read their own record and report problems; lifecycle changes are backend-only');

-- Fixtures: Admin1 (1), Admin2 (2), faculty (3), students S1 (4, enrolled), S2 (5, on leave), S3 (6, pre-registry) ----
insert into public.cas_programs (code, name, is_active) values ('BSPSY-SYN', 'Synthetic psychology program', true);
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
insert into auth.users (id, email, raw_user_meta_data)
select ('d1000000-0000-4000-8000-' || lpad(to_hex(n), 12, '0'))::uuid, 'lifecycle-' || n || '@neu.edu.ph',
       jsonb_build_object('display_name', 'Lifecycle fixture ' || n)
from generate_series(1, 6) n;
update public.users_account_registry set verification_status = 'verified' where id::text like 'd1000000-0000-4000-8000-%';
update public.users_account_registry
set role = (jsonb_populate_record(null::public.users_account_registry, jsonb_build_object('role', case
  when id in ('d1000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000002') then 'super_admin'
  when id = 'd1000000-0000-4000-8000-000000000003' then 'faculty' else 'student' end))).role
where id::text like 'd1000000-0000-4000-8000-%';
insert into cas_admin.authorities (user_id, level) values
  ('d1000000-0000-4000-8000-000000000001', 'primary'), ('d1000000-0000-4000-8000-000000000002', 'delegated');
insert into public.student_program_memberships (student_id, program_code, year_level)
select ('d1000000-0000-4000-8000-' || lpad(to_hex(n), 12, '0'))::uuid, 'BSPSY-SYN', 2 from generate_series(4, 6) n;

create temporary table ids (name text primary key, value uuid);
create temporary table outcomes (name text primary key, value jsonb);
grant all on ids, outcomes to service_role;

set local role service_role;
insert into ids select 'term', ((public.registry_save_term('d1000000-0000-4000-8000-000000000001', '2026-2027', 1::smallint,
  null, null, true)) ->> 'id')::uuid;
insert into ids select 'batch', ((public.registry_stage_import('d1000000-0000-4000-8000-000000000001',
  (select value from ids where name = 'term'), 'roster.csv', repeat('e', 64), jsonb_build_array(
    jsonb_build_object('row_number', 2, 'student_number', '26-50004-004', 'first_name', 'Sara', 'last_name', 'Enrolled',
      'institutional_email', 'lifecycle-4@neu.edu.ph', 'program_code', 'BSPSY-SYN', 'year_level', '2', 'enrollment_status', 'enrolled'),
    jsonb_build_object('row_number', 3, 'student_number', '26-50005-005', 'first_name', 'Leo', 'last_name', 'Leave',
      'institutional_email', 'lifecycle-5@neu.edu.ph', 'program_code', 'BSPSY-SYN', 'year_level', '2', 'enrollment_status', 'enrolled')
  ))) ->> 'id')::uuid;
select public.registry_confirm_import('d1000000-0000-4000-8000-000000000001', (select value from ids where name = 'batch'));
-- The registrar's corrected list puts S2 on leave for the term.
insert into ids select 'correction', ((public.registry_stage_import('d1000000-0000-4000-8000-000000000001',
  (select value from ids where name = 'term'), 'roster-corrected.csv', repeat('9', 64), jsonb_build_array(
    jsonb_build_object('row_number', 2, 'student_number', '26-50005-005', 'first_name', 'Leo', 'last_name', 'Leave',
      'institutional_email', 'lifecycle-5@neu.edu.ph', 'program_code', 'BSPSY-SYN', 'year_level', '2', 'enrollment_status', 'leave_of_absence')
  ))) ->> 'id')::uuid;
select public.registry_confirm_import('d1000000-0000-4000-8000-000000000001', (select value from ids where name = 'correction'));
reset role;

-- Student self-service ------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"d1000000-0000-4000-8000-000000000004"}', true);
set local role authenticated;
select pg_temp.assert_true((
  select r ->> 'student_number' = '26-50004-004' and r -> 'enrollment' ->> 'enrollment_status' = 'enrolled'
     and r -> 'enrollment' ->> 'term' = '1st Semester 2026-2027'
  from (select public.my_registry_record() r) s
), 'a student sees their own registrar record');
select pg_temp.expect_sqlstate($q$select public.report_registry_correction(array['grades'], 'My grades are missing here')$q$,
  '22023', 'only registrar fields can be reported');
select pg_temp.expect_sqlstate($q$select public.report_registry_correction(array['name'], 'short')$q$,
  '22023', 'a report needs a description');
select public.report_registry_correction(array['name', 'block', 'name'], 'My middle name is missing and my block is 2B.');
select pg_temp.expect_sqlstate($q$select public.report_registry_correction(array['program'], 'Another report while one is open')$q$,
  '55000', 'one open report at a time');
reset role;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"d1000000-0000-4000-8000-000000000006"}', true);
set local role authenticated;
select pg_temp.assert_true((select public.my_registry_record() is null), 'an account without a registrar record sees nothing');
select pg_temp.expect_sqlstate($q$select public.report_registry_correction(array['name'], 'I am not in the registry at all')$q$,
  'P0002', 'an account without a registrar record cannot report');
reset role;

set local role service_role;
select pg_temp.assert_true((
  select (l ->> 'open')::int = 1 and l -> 'items' -> 0 -> 'fields' = '["block", "name"]'::jsonb
  from (select public.registry_list_corrections('d1000000-0000-4000-8000-000000000002', 'open', 25, 0) l) s
), 'Admin2 can see open reports');
select pg_temp.expect_sqlstate(
  format($q$select public.registry_resolve_correction('d1000000-0000-4000-8000-000000000002', %L, 'resolved', 'Fixed by the Registrar')$q$,
    (select id from public.registry_correction_requests limit 1)),
  '42501', 'Admin2 cannot resolve reports');
select public.registry_resolve_correction('d1000000-0000-4000-8000-000000000001',
  (select id from public.registry_correction_requests limit 1), 'resolved', 'The Registrar corrected your record; it is updated in CAS Assist.');
reset role;
select pg_temp.assert_true(
  exists (select 1 from public.user_notifications where user_id = 'd1000000-0000-4000-8000-000000000004' and link = '/profile')
  and (select status = 'resolved' and resolved_by = 'd1000000-0000-4000-8000-000000000001' from public.registry_correction_requests limit 1),
  'resolving a report records who resolved it and tells the student');

-- Reconciliation and the semester access gate --------------------------------------------------------
select pg_temp.assert_true(
  pg_temp.access_of('d1000000-0000-4000-8000-000000000004') and pg_temp.access_of('d1000000-0000-4000-8000-000000000005')
  and pg_temp.access_of('d1000000-0000-4000-8000-000000000006'),
  'before the roster is confirmed complete, access is unchanged for everyone');
set local role service_role;
select pg_temp.assert_true((
  select r -> 'gap_counts' = '{"not_enrolled": 1, "not_in_registry": 1}'::jsonb and (r ->> 'enrolled')::int = 1
  from (select public.registry_term_reconciliation('d1000000-0000-4000-8000-000000000002', (select value from ids where name = 'term'), 50) r) s
), 'reconciliation lists the student on leave and the account that predates the registry');
select pg_temp.expect_sqlstate(
  format($q$select public.registry_end_student_access('d1000000-0000-4000-8000-000000000001', %L, array['d1000000-0000-4000-8000-000000000005']::uuid[], 'On leave this term')$q$,
    (select value from ids where name = 'term')),
  '55000', 'access cannot be ended before the roster is confirmed complete');
select pg_temp.expect_sqlstate(
  format($q$select public.registry_confirm_roster_complete('d1000000-0000-4000-8000-000000000002', %L, 'Registrar sent the final list')$q$,
    (select value from ids where name = 'term')),
  '42501', 'Admin2 cannot confirm a roster is complete');
insert into ids select 'pending', ((public.registry_stage_import('d1000000-0000-4000-8000-000000000001',
  (select value from ids where name = 'term'), 'late.csv', repeat('f', 64), jsonb_build_array(
    jsonb_build_object('row_number', 2, 'student_number', '26-50009-009', 'first_name', 'Late', 'last_name', 'Addition',
      'institutional_email', 'late@neu.edu.ph', 'program_code', 'BSPSY-SYN', 'year_level', '1', 'enrollment_status', 'enrolled')
  ))) ->> 'id')::uuid;
select pg_temp.expect_sqlstate(
  format($q$select public.registry_confirm_roster_complete('d1000000-0000-4000-8000-000000000001', %L, 'Registrar sent the final list')$q$,
    (select value from ids where name = 'term')),
  '55000', 'a roster cannot be complete while an import is still waiting');
select public.registry_cancel_import('d1000000-0000-4000-8000-000000000001', (select value from ids where name = 'pending'));
select public.registry_confirm_roster_complete('d1000000-0000-4000-8000-000000000001', (select value from ids where name = 'term'),
  'Registrar sent the final list for the term');
reset role;
select pg_temp.assert_true(
  pg_temp.access_of('d1000000-0000-4000-8000-000000000004')
  and not pg_temp.access_of('d1000000-0000-4000-8000-000000000005')
  and not pg_temp.access_of('d1000000-0000-4000-8000-000000000006')
  and pg_temp.access_of('d1000000-0000-4000-8000-000000000003'),
  'after confirmation, only students enrolled this term keep active access; faculty are unaffected');

set local role service_role;
insert into outcomes select 'end', public.registry_end_student_access('d1000000-0000-4000-8000-000000000001',
  (select value from ids where name = 'term'),
  array['d1000000-0000-4000-8000-000000000004', 'd1000000-0000-4000-8000-000000000005', 'd1000000-0000-4000-8000-000000000006']::uuid[],
  'Not enrolled on the confirmed roster');
select pg_temp.assert_true((
  select (value ->> 'ended')::int = 2 and (value ->> 'skipped')::int = 1 from outcomes where name = 'end'
), 'ending access applies only to students the reconciliation lists');
select pg_temp.assert_true(
  (select state = 'archived_read_only' from public.users_account_registry where id = 'd1000000-0000-4000-8000-000000000005')
  and not exists (select 1 from public.student_program_memberships where student_id = 'd1000000-0000-4000-8000-000000000005' and is_current)
  and (select state = 'active' from public.users_account_registry where id = 'd1000000-0000-4000-8000-000000000004')
  and (select count(*) = 2 from public.account_audit_events where action = 'make_read_only' and new_values ->> 'term_id' is not null),
  'ended students keep a read-only account and history; the change is audited');

-- A returning student is re-approved from the next roster ---------------------------------------------------
insert into ids select 'back', ((public.registry_stage_import('d1000000-0000-4000-8000-000000000001',
  (select value from ids where name = 'term'), 'back.csv', repeat('0', 64), jsonb_build_array(
    jsonb_build_object('row_number', 2, 'student_number', '26-50005-005', 'first_name', 'Leo', 'last_name', 'Leave',
      'institutional_email', 'lifecycle-5@neu.edu.ph', 'program_code', 'BSPSY-SYN', 'year_level', '3', 'enrollment_status', 'enrolled')
  ))) ->> 'id')::uuid;
select public.registry_confirm_import('d1000000-0000-4000-8000-000000000001', (select value from ids where name = 'back'));
select pg_temp.assert_true((
  select q -> 'items' -> 0 ->> 'readiness' = 'ready' and q -> 'items' -> 0 ->> 'reason' = 'Returning student'
  from (select public.registry_approval_queue('d1000000-0000-4000-8000-000000000001', 'ready', 10, 0) q) s
), 'a former student back on the roster is ready for re-approval');
select public.registry_approve_students('d1000000-0000-4000-8000-000000000001',
  array[(select id from public.student_registry where student_number = '26-50005-005')], 'Back on the roster this term');
reset role;
select pg_temp.assert_true(
  pg_temp.access_of('d1000000-0000-4000-8000-000000000005')
  and (select state = 'active' from public.users_account_registry where id = 'd1000000-0000-4000-8000-000000000005')
  and exists (select 1 from public.student_program_memberships where student_id = 'd1000000-0000-4000-8000-000000000005'
              and is_current and year_level = 3),
  're-approval restores active access with the new membership');

rollback;
