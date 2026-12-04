-- ISOLATED DATABASE ONLY. Requires migrations through 202611280012_student_registry.sql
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

do $$ declare temporary_schema text; begin
  select nspname into temporary_schema from pg_namespace where oid = pg_my_temp_schema();
  execute format('grant usage on schema %I to authenticated, anon, service_role', temporary_schema);
end $$;
grant execute on function pg_temp.assert_true(boolean, text), pg_temp.expect_sqlstate(text, text, text)
to authenticated, anon, service_role;

-- Privileges ------------------------------------------------------------------------------
select pg_temp.assert_true((
  select bool_and(has_function_privilege('service_role', signature, 'EXECUTE')
    and not has_function_privilege('authenticated', signature, 'EXECUTE')
    and not has_function_privilege('anon', signature, 'EXECUTE'))
  from unnest(array[
    'public.registry_save_term(uuid,text,smallint,date,date,boolean)',
    'public.registry_stage_import(uuid,uuid,text,text,jsonb)',
    'public.registry_confirm_import(uuid,uuid)',
    'public.registry_cancel_import(uuid,uuid)',
    'public.registry_overview(uuid)',
    'public.registry_list_imports(uuid,integer,integer)',
    'public.registry_get_import(uuid,uuid,text,integer,integer)',
    'public.registry_search_students(uuid,text,uuid,integer,integer)'
  ]) signature
), 'registry functions are backend-only');
select pg_temp.assert_true((
  select bool_and(not has_table_privilege('authenticated', t, 'SELECT') and not has_table_privilege('anon', t, 'SELECT'))
  from unnest(array['public.academic_terms', 'public.student_registry', 'public.student_term_enrollments',
                    'public.roster_import_batches', 'public.roster_import_rows']) t
), 'registry tables are not readable by app clients');

-- Fixtures --------------------------------------------------------------------------------
-- 1 = Admin1, 2 = Admin2, 3 = staff, 4 = existing student account (matching student number),
-- 5 = existing student account with a different student number
insert into public.cas_programs (code, name, is_active) values
  ('BSPSY-SYN', 'Synthetic psychology program', true),
  ('BSOLD-SYN', 'Synthetic retired program', false);
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
insert into auth.users (id, email, raw_user_meta_data)
select ('b1000000-0000-4000-8000-' || lpad(to_hex(n), 12, '0'))::uuid,
       'registry-' || n || '@neu.edu.ph',
       case n when 4 then '{"display_name":"Existing Student","student_number":"21-00004-111"}'::jsonb
              when 5 then '{"display_name":"Other Student","student_number":"21-00005-111"}'::jsonb
              else jsonb_build_object('display_name', 'Registry fixture ' || n) end
from generate_series(1, 5) n;
update public.users_account_registry set verification_status = 'verified'
  where id in ('b1000000-0000-4000-8000-000000000001', 'b1000000-0000-4000-8000-000000000002',
               'b1000000-0000-4000-8000-000000000003');
update public.users_account_registry
set role = (jsonb_populate_record(null::public.users_account_registry, jsonb_build_object('role', case
  when id in ('b1000000-0000-4000-8000-000000000001', 'b1000000-0000-4000-8000-000000000002') then 'super_admin'
  when id = 'b1000000-0000-4000-8000-000000000003' then 'staff'
  else 'student' end))).role
where id::text like 'b1000000-0000-4000-8000-%';
insert into cas_admin.authorities (user_id, level) values
  ('b1000000-0000-4000-8000-000000000001', 'primary'),
  ('b1000000-0000-4000-8000-000000000002', 'delegated');

create function pg_temp.roster_row(n int, student_number text, email text, last_name text,
  program text default 'BSPSY-SYN', year text default '1', status text default 'enrolled',
  academic_year text default '', semester text default '', block text default 'A')
returns jsonb language sql as $$
  select jsonb_build_object('row_number', n, 'student_number', student_number, 'first_name', 'Synthetic',
    'middle_name', '', 'last_name', last_name, 'institutional_email', email, 'program_code', program,
    'year_level', year, 'block_code', block, 'academic_year', academic_year, 'semester', semester,
    'enrollment_status', status)
$$;
grant execute on function pg_temp.roster_row(int, text, text, text, text, text, text, text, text, text) to service_role;

set local role service_role;

-- Terms -------------------------------------------------------------------------------------
select pg_temp.expect_sqlstate(
  $q$select public.registry_save_term('b1000000-0000-4000-8000-000000000002', '2026-2027', 1::smallint, null, null, true)$q$,
  '42501', 'Admin2 cannot manage academic terms');
select pg_temp.expect_sqlstate(
  $q$select public.registry_save_term('b1000000-0000-4000-8000-000000000003', '2026-2027', 1::smallint, null, null, true)$q$,
  '42501', 'staff cannot manage academic terms');
select pg_temp.expect_sqlstate(
  $q$select public.registry_save_term('b1000000-0000-4000-8000-000000000001', '2026-2028', 1::smallint, null, null, true)$q$,
  '22023', 'an academic year must span two consecutive years');
select pg_temp.assert_true((
  select (public.registry_save_term('b1000000-0000-4000-8000-000000000001', '2026-2027', 1::smallint,
    '2026-08-10', '2026-12-18', true)) ->> 'label' = '1st Semester 2026-2027'
), 'Admin1 creates the current term');
select pg_temp.assert_true((
  select (public.registry_save_term('b1000000-0000-4000-8000-000000000001', '2026-2027', 2::smallint,
    '2027-01-11', '2027-05-21', false)) ->> 'is_current' = 'false'
), 'Admin1 creates a later term without making it current');
select pg_temp.assert_true(
  (select count(*) = 1 from public.academic_terms where is_current), 'exactly one term is current');

create temporary table ids (name text primary key, value uuid);
create temporary table outcomes (name text primary key, value jsonb);
insert into ids select 'term1', id from public.academic_terms where semester = 1;
insert into ids select 'term2', id from public.academic_terms where semester = 2;

-- Stage: every classification -------------------------------------------------------------
select pg_temp.expect_sqlstate(
  format($q$select public.registry_stage_import('b1000000-0000-4000-8000-000000000002', %L, 'roster.csv', %L, '[{}]'::jsonb)$q$,
    (select value from ids where name = 'term1'), repeat('a', 64)),
  '42501', 'Admin2 cannot import a registrar roster');

insert into ids select 'batch1', ((public.registry_stage_import('b1000000-0000-4000-8000-000000000001',
  (select value from ids where name = 'term1'), 'roster-term1.csv', repeat('1', 64), jsonb_build_array(
    pg_temp.roster_row(1, '26-10001-001', 'new-one@neu.edu.ph', 'One'),
    pg_temp.roster_row(2, '21-00004-111', 'registry-4@neu.edu.ph', 'Existing', year => '3'),
    pg_temp.roster_row(3, '26-10003-003', 'registry-3@neu.edu.ph', 'Staffer'),
    pg_temp.roster_row(4, '26-10004-004', 'someone@gmail.com', 'Outsider'),
    pg_temp.roster_row(5, '26-10005-005', 'no-last-name@neu.edu.ph', ''),
    pg_temp.roster_row(6, '26-10006-006', 'bad-program@neu.edu.ph', 'Program', program => 'NOPE'),
    pg_temp.roster_row(7, '26-10007-007', 'retired@neu.edu.ph', 'Retired', program => 'BSOLD-SYN'),
    pg_temp.roster_row(8, '26-10008-008', 'not-enrolled@neu.edu.ph', 'Absent', status => 'leave of absence'),
    pg_temp.roster_row(9, '26-10009-009', 'twin-a@neu.edu.ph', 'TwinA'),
    pg_temp.roster_row(10, '26-10009-009', 'twin-b@neu.edu.ph', 'TwinB'),
    pg_temp.roster_row(11, '26-10011-011', 'wrong-year@neu.edu.ph', 'Year', academic_year => '2025-2026'),
    pg_temp.roster_row(12, '21-00099-999', 'registry-5@neu.edu.ph', 'Mismatch'),
    pg_temp.roster_row(13, '26-10013-013', ' Mixed.Case@NEU.edu.ph ', 'Spaces', semester => '1', block => 'b-2')
  ))) ->> 'id')::uuid;

select pg_temp.assert_true((
  select summary = jsonb_build_object('new', 3, 'matched', 0, 'update', 0, 'duplicate', 2, 'invalid', 4,
    'conflict', 2, 'ineligible', 2, 'review', 0, 'total', 13, 'linkable_accounts', 1)
  from public.roster_import_batches where id = (select value from ids where name = 'batch1')
), 'the preview counts every classification');
select pg_temp.assert_true((
  select bool_and(case row_number
    when 1 then classification = 'new'
    when 2 then classification = 'new' and account_id = 'b1000000-0000-4000-8000-000000000004'
    when 3 then classification = 'conflict' and issues @> array['Email belongs to a faculty, staff or administrator account']
    when 4 then classification = 'invalid' and issues @> array['Email must be an @neu.edu.ph address']
    when 5 then classification = 'invalid' and issues @> array['Last name is missing']
    when 6 then classification = 'invalid' and issues @> array['Program code is not a CAS program']
    when 7 then classification = 'ineligible' and issues @> array['Program is no longer active']
    when 8 then classification = 'ineligible' and enrollment_status = 'leave_of_absence'
    when 9 then classification = 'duplicate'
    when 10 then classification = 'duplicate'
    when 11 then classification = 'invalid'
    when 12 then classification = 'conflict' and issues @> array['The existing account with this email has a different student number']
    when 13 then classification = 'new' and institutional_email = 'mixed.case@neu.edu.ph' and block_code = 'B-2'
  end)
  from public.roster_import_rows where batch_id = (select value from ids where name = 'batch1')
), 'each row has the expected classification and reason');
select pg_temp.assert_true(
  (select count(*) = 0 from public.student_registry), 'a preview never changes the registry');

select pg_temp.assert_true((
  select (r ->> 'id')::uuid = (select value from ids where name = 'batch1') and (r ->> 'duplicate_upload')::boolean
  from (select public.registry_stage_import('b1000000-0000-4000-8000-000000000001',
    (select value from ids where name = 'term1'), 'renamed.csv', repeat('1', 64), '[{"student_number":"x"}]'::jsonb) r) s
), 'uploading the same file for the same term returns the same batch');

-- Reads ------------------------------------------------------------------------------------------
select pg_temp.assert_true((
  select (o ->> 'can_manage')::boolean = false and (o ->> 'pending_imports')::int = 1
     and o -> 'current_term' ->> 'label' = '1st Semester 2026-2027'
  from (select public.registry_overview('b1000000-0000-4000-8000-000000000002') o) s
), 'Admin2 can read the registry overview but cannot manage it');
select pg_temp.expect_sqlstate(
  $q$select public.registry_overview('b1000000-0000-4000-8000-000000000003')$q$,
  '42501', 'staff cannot read the registry');
select pg_temp.assert_true((
  select (g -> 'rows' ->> 'total')::int = 4 and jsonb_array_length(g -> 'rows' -> 'items') = 2
  from (select public.registry_get_import('b1000000-0000-4000-8000-000000000002',
    (select value from ids where name = 'batch1'), 'invalid', 2, 0) g) s
), 'import rows can be filtered and paged');

-- Confirm --------------------------------------------------------------------------------------------
select pg_temp.expect_sqlstate(
  format($q$select public.registry_confirm_import('b1000000-0000-4000-8000-000000000002', %L)$q$,
    (select value from ids where name = 'batch1')),
  '42501', 'Admin2 cannot confirm a roster');
select pg_temp.assert_true((
  select (c ->> 'status') = 'confirmed' and (c -> 'summary' ->> 'applied')::int = 3
  from (select public.registry_confirm_import('b1000000-0000-4000-8000-000000000001',
    (select value from ids where name = 'batch1')) c) s
), 'Admin1 confirms the roster and only eligible rows are applied');
select pg_temp.assert_true(
  (select count(*) = 3 from public.student_registry)
  and (select account_id = 'b1000000-0000-4000-8000-000000000004' from public.student_registry
       where student_number = '21-00004-111')
  and (select count(*) = 3 from public.student_term_enrollments where term_id = (select value from ids where name = 'term1'))
  and (select year_level = 3 from public.student_term_enrollments e join public.student_registry s on s.id = e.registry_id
       where s.student_number = '21-00004-111'),
  'confirmed rows create registry students, term enrollments and the account link');
insert into outcomes select 'again', public.registry_confirm_import('b1000000-0000-4000-8000-000000000001',
  (select value from ids where name = 'batch1'));
select pg_temp.assert_true((
  select (value ->> 'already_confirmed')::boolean from outcomes where name = 'again'
) and (select count(*) = 3 from public.student_registry), 'confirming twice changes nothing');
select pg_temp.assert_true(
  (select count(*) = 2 from public.audit_events where entity_type = 'roster_import')
  and (select count(*) = 2 from public.audit_events where entity_type = 'academic_term'),
  'term changes, previews and confirmations are audited');
select pg_temp.assert_true((
  select bool_and(new_data::text not like '%new-one@neu.edu.ph%') from public.audit_events where entity_type = 'roster_import'
), 'audit records hold counts, not student details');

-- Same students again: matched, and conflicts against the registry --------------------------------
insert into ids select 'batch2', ((public.registry_stage_import('b1000000-0000-4000-8000-000000000001',
  (select value from ids where name = 'term1'), 'roster-term1-again.csv', repeat('2', 64), jsonb_build_array(
    pg_temp.roster_row(1, '26-10001-001', 'new-one@neu.edu.ph', 'One'),
    pg_temp.roster_row(2, '26-10001-001', 'someone-else@neu.edu.ph', 'Clash'),
    pg_temp.roster_row(3, '26-99999-999', 'new-one-dup@neu.edu.ph', 'Fresh')
  ))) ->> 'id')::uuid;
select pg_temp.assert_true((
  select bool_and(case row_number
    when 1 then classification = 'duplicate'
    when 2 then classification = 'duplicate'
    when 3 then classification = 'new' end)
  from public.roster_import_rows where batch_id = (select value from ids where name = 'batch2')
), 'a repeated student number in one file is a duplicate even when one row is already registered');
select public.registry_cancel_import('b1000000-0000-4000-8000-000000000001', (select value from ids where name = 'batch2'));
select pg_temp.expect_sqlstate(
  format($q$select public.registry_confirm_import('b1000000-0000-4000-8000-000000000001', %L)$q$,
    (select value from ids where name = 'batch2')),
  '55000', 'a cancelled roster cannot be confirmed');

insert into ids select 'batch3', ((public.registry_stage_import('b1000000-0000-4000-8000-000000000001',
  (select value from ids where name = 'term1'), 'roster-term1-third.csv', repeat('3', 64), jsonb_build_array(
    pg_temp.roster_row(1, '26-10001-001', 'new-one@neu.edu.ph', 'One'),
    pg_temp.roster_row(2, '26-10001-001', 'someone-else@neu.edu.ph', 'Clash', year => '2'),
    pg_temp.roster_row(3, '26-55555-555', 'new-one@neu.edu.ph', 'Clash2')
  ))) ->> 'id')::uuid;
select pg_temp.assert_true((
  select bool_and(case row_number
    when 1 then classification = 'duplicate'
    when 2 then classification = 'duplicate'
    when 3 then classification = 'duplicate' end)
  from public.roster_import_rows where batch_id = (select value from ids where name = 'batch3')
), 'rows sharing a student number or email are all held back');
select public.registry_cancel_import('b1000000-0000-4000-8000-000000000001', (select value from ids where name = 'batch3'));

insert into ids select 'batch4', ((public.registry_stage_import('b1000000-0000-4000-8000-000000000001',
  (select value from ids where name = 'term1'), 'roster-term1-fourth.csv', repeat('4', 64), jsonb_build_array(
    pg_temp.roster_row(1, '26-10001-001', 'new-one@neu.edu.ph', 'One'),
    pg_temp.roster_row(2, '26-10001-001', 'x' || '@neu.edu.ph', 'Clash') - 'student_number'
      || '{"student_number":"26-77777-777","institutional_email":"new-one-other@neu.edu.ph"}'::jsonb,
    pg_temp.roster_row(3, '26-10001-001', 'another@neu.edu.ph', 'Clash')
      || '{"student_number":"26-88888-888"}'::jsonb,
    pg_temp.roster_row(4, '26-66666-666', 'mixed.case@neu.edu.ph', 'Spaces')
  ))) ->> 'id')::uuid;
select pg_temp.assert_true((
  select bool_and(case row_number
    when 1 then classification = 'matched'
    when 2 then classification = 'new'
    when 3 then classification = 'new'
    when 4 then classification = 'conflict' and issues @> array['Email is registered to a different student number'] end)
  from public.roster_import_rows where batch_id = (select value from ids where name = 'batch4')
), 'unchanged students match and a reused email is a conflict');
select public.registry_cancel_import('b1000000-0000-4000-8000-000000000001', (select value from ids where name = 'batch4'));

-- Confirmation revalidates: two previews of the same new student cannot both insert it ----------
insert into ids select 'batchA', ((public.registry_stage_import('b1000000-0000-4000-8000-000000000001',
  (select value from ids where name = 'term1'), 'a.csv', repeat('a', 64),
  jsonb_build_array(pg_temp.roster_row(1, '26-20000-001', 'race@neu.edu.ph', 'Race')))) ->> 'id')::uuid;
insert into ids select 'batchB', ((public.registry_stage_import('b1000000-0000-4000-8000-000000000001',
  (select value from ids where name = 'term1'), 'b.csv', repeat('b', 64),
  jsonb_build_array(pg_temp.roster_row(1, '26-20000-001', 'race@neu.edu.ph', 'Race', year => '2')))) ->> 'id')::uuid;
select public.registry_confirm_import('b1000000-0000-4000-8000-000000000001', (select value from ids where name = 'batchA'));
insert into outcomes select 'batchB', public.registry_confirm_import('b1000000-0000-4000-8000-000000000001',
  (select value from ids where name = 'batchB'));
select pg_temp.assert_true((
  select (value -> 'summary' ->> 'update')::int = 1 and (value -> 'summary' ->> 'new')::int = 0
  from outcomes where name = 'batchB'
) and (select count(*) = 1 from public.student_registry where student_number = '26-20000-001')
  and (select e.year_level = 2 from public.student_term_enrollments e join public.student_registry s on s.id = e.registry_id
       where s.student_number = '26-20000-001'),
  'a stale preview is re-classified at confirmation instead of duplicating a student');

-- Next semester: continuing students keep one identity -----------------------------------------
insert into ids select 'batchT2', ((public.registry_stage_import('b1000000-0000-4000-8000-000000000001',
  (select value from ids where name = 'term2'), 'roster-term2.csv', repeat('1', 64), jsonb_build_array(
    pg_temp.roster_row(1, '26-10001-001', 'new-one@neu.edu.ph', 'One', year => '2', semester => '2'),
    pg_temp.roster_row(2, '21-00004-111', 'registry-4@neu.edu.ph', 'Existing', status => 'graduated', year => '4'),
    pg_temp.roster_row(3, '26-10001-001', 'x@neu.edu.ph', 'One', semester => '1') - 'student_number'
      || '{"student_number":"26-30000-003","institutional_email":"later@neu.edu.ph"}'::jsonb
  ))) ->> 'id')::uuid;
select pg_temp.assert_true((
  select bool_and(case row_number
    when 1 then classification = 'update'
    when 2 then classification = 'update'
    when 3 then classification = 'invalid' and issues @> array['Row is for a different semester than the selected term'] end)
  from public.roster_import_rows where batch_id = (select value from ids where name = 'batchT2')
), 'the same file content for another term is a separate batch and continuing students are updates');
select public.registry_confirm_import('b1000000-0000-4000-8000-000000000001', (select value from ids where name = 'batchT2'));
select pg_temp.assert_true(
  (select count(*) = 4 from public.student_registry)
  and (select count(*) = 2 from public.student_term_enrollments e join public.student_registry s on s.id = e.registry_id
       where s.student_number = '26-10001-001')
  and (select enrollment_status = 'graduated' from public.student_term_enrollments e
       join public.student_registry s on s.id = e.registry_id
       where s.student_number = '21-00004-111' and e.term_id = (select value from ids where name = 'term2')),
  'a new term adds enrollment history without creating new identities');

-- Lookup ------------------------------------------------------------------------------------------------
select pg_temp.assert_true((
  select (r ->> 'total')::int = 1 and r -> 'items' -> 0 -> 'account' ->> 'id' = 'b1000000-0000-4000-8000-000000000004'
     and r -> 'items' -> 0 -> 'enrollment' ->> 'year_level' = '3'
  from (select public.registry_search_students('b1000000-0000-4000-8000-000000000002', 'exist', null, 10, 0) r) s
), 'lookup shows the current-term enrollment and linked account');
select pg_temp.assert_true((
  select (r ->> 'total')::int = 0
  from (select public.registry_search_students('b1000000-0000-4000-8000-000000000001', '%', null, 10, 0) r) s
), 'search wildcards are matched literally');

-- 1,000-row synthetic roster ------------------------------------------------------------------------------
insert into ids select 'large', ((public.registry_stage_import('b1000000-0000-4000-8000-000000000001',
  (select value from ids where name = 'term1'), 'synthetic-1000.csv', repeat('c', 64),
  (select jsonb_agg(pg_temp.roster_row(n, '27-' || lpad(n::text, 5, '0') || '-000',
     'synthetic-' || n || '@neu.edu.ph', 'Synthetic' || n, year => ((n % 4) + 1)::text)) from generate_series(1, 1000) n)
  )) ->> 'id')::uuid;
insert into outcomes select 'large', public.registry_confirm_import('b1000000-0000-4000-8000-000000000001',
  (select value from ids where name = 'large'));
select pg_temp.assert_true((
  select (value -> 'summary' ->> 'applied')::int = 1000 from outcomes where name = 'large'
) and (select count(*) = 1004 from public.student_registry), 'a 1,000-row roster is previewed and confirmed');

rollback;
