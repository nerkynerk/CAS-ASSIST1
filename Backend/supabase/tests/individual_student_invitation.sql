-- ISOLATED DATABASE ONLY. Requires migrations through 202612030001_individual_student_invitation.sql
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

select pg_temp.assert_true((
  select bool_and(has_function_privilege('service_role', signature, 'EXECUTE')
    and not has_function_privilege('authenticated', signature, 'EXECUTE')
    and not has_function_privilege('anon', signature, 'EXECUTE'))
  from unnest(array['public.registry_lookup_student(uuid,text,text)',
                    'public.registry_invite_student(uuid,jsonb,boolean)']) signature
), 'individual onboarding functions are backend-only');

-- Fixtures: Admin1 (1), Admin2 (2), staff (3), a student account that signed up earlier (4) --------------
insert into public.cas_programs (code, name, is_active) values ('BSBIO-SYN', 'Synthetic biology program', true);
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
insert into auth.users (id, email, raw_user_meta_data)
select ('c2000000-0000-4000-8000-' || lpad(to_hex(n), 12, '0'))::uuid, 'late-' || n || '@neu.edu.ph',
       jsonb_build_object('display_name', 'Late fixture ' || n)
from generate_series(1, 4) n;
update public.users_account_registry set verification_status = 'verified'
  where id in ('c2000000-0000-4000-8000-000000000001', 'c2000000-0000-4000-8000-000000000002', 'c2000000-0000-4000-8000-000000000003');
update public.users_account_registry
set role = (jsonb_populate_record(null::public.users_account_registry, jsonb_build_object('role', case
  when id in ('c2000000-0000-4000-8000-000000000001', 'c2000000-0000-4000-8000-000000000002') then 'super_admin'
  when id = 'c2000000-0000-4000-8000-000000000003' then 'staff' else 'student' end))).role
where id::text like 'c2000000-0000-4000-8000-%';
insert into cas_admin.authorities (user_id, level) values
  ('c2000000-0000-4000-8000-000000000001', 'primary'), ('c2000000-0000-4000-8000-000000000002', 'delegated');

create temporary table ids (name text primary key, value uuid);
create temporary table outcomes (name text primary key, value jsonb);
grant all on ids, outcomes to service_role;

set local role service_role;
insert into ids select 'term', ((public.registry_save_term('c2000000-0000-4000-8000-000000000001', '2026-2027', 1::smallint,
  null, null, true)) ->> 'id')::uuid;

-- The Registrar's first roster, before the late enrollee: one earlier student.
insert into ids select 'first_batch', ((public.registry_stage_import('c2000000-0000-4000-8000-000000000001',
  (select value from ids where name = 'term'), 'roster-week1.csv', repeat('a', 64), jsonb_build_array(
    jsonb_build_object('student_number', '26-50001-001', 'first_name', 'Early', 'last_name', 'Student',
      'institutional_email', 'early@neu.edu.ph', 'program_code', 'BSBIO-SYN', 'year_level', '1',
      'block_code', 'B1', 'enrollment_status', 'enrolled')))) ->> 'id')::uuid;
select public.registry_confirm_import('c2000000-0000-4000-8000-000000000001', (select value from ids where name = 'first_batch'));

-- Authority and confirmation ----------------------------------------------------------------------------
select pg_temp.expect_sqlstate($q$select public.registry_invite_student('c2000000-0000-4000-8000-000000000002',
  '{"student_number":"26-50002-002","first_name":"Late","last_name":"Enrollee","institutional_email":"late@neu.edu.ph",
    "program_code":"BSBIO-SYN","year_level":"1","block_code":"B1"}', true)$q$,
  '42501', 'Admin2 cannot add or invite a student');
select pg_temp.expect_sqlstate($q$select public.registry_invite_student('c2000000-0000-4000-8000-000000000003',
  '{"student_number":"26-50002-002","first_name":"Late","last_name":"Enrollee","institutional_email":"late@neu.edu.ph",
    "program_code":"BSBIO-SYN","year_level":"1","block_code":"B1"}', true)$q$,
  '42501', 'staff cannot add or invite a student');
select pg_temp.expect_sqlstate($q$select public.registry_invite_student('c2000000-0000-4000-8000-000000000001',
  '{"student_number":"26-50002-002","first_name":"Late","last_name":"Enrollee","institutional_email":"late@neu.edu.ph",
    "program_code":"BSBIO-SYN","year_level":"1","block_code":"B1"}', false)$q$,
  '22023', 'adding a student requires confirming the enrollment was checked');
select pg_temp.assert_true(
  (select count(*) = 1 from public.student_registry) and (select count(*) = 0 from public.student_invitations),
  'refused attempts change nothing');

-- Lookup -------------------------------------------------------------------------------------------------
select pg_temp.assert_true(
  (public.registry_lookup_student('c2000000-0000-4000-8000-000000000002', '26-50002-002', 'late@neu.edu.ph') ->> 'result') = 'not_found',
  'Admin2 may look up; a late enrollee is not in the registry yet');
select pg_temp.assert_true(
  (public.registry_lookup_student('c2000000-0000-4000-8000-000000000001', '26-50001-001', 'EARLY@neu.edu.ph ') ->> 'result') = 'found',
  'an existing registry student is found by number and email');
select pg_temp.assert_true(
  (public.registry_lookup_student('c2000000-0000-4000-8000-000000000001', '26-50001-001', 'someone-else@neu.edu.ph') ->> 'result') = 'conflict',
  'a student number registered to another email is reported as a conflict');
select pg_temp.assert_true(
  (public.registry_lookup_student('c2000000-0000-4000-8000-000000000001', '26-59999-999', 'late-3@neu.edu.ph') ->> 'result') = 'conflict',
  'a staff email cannot be used for a student');

-- A late enrollee, added and invited without a CSV ----------------------------------------------------------
insert into outcomes select 'late', public.registry_invite_student('c2000000-0000-4000-8000-000000000001',
  '{"student_number":"26-50002-002","first_name":"Late","last_name":"Enrollee","institutional_email":"Late@NEU.edu.ph",
    "program_code":"bsbio-syn","year_level":"1","block_code":"b1"}', true);
insert into ids select 'late', id from public.student_registry where student_number = '26-50002-002';
select pg_temp.assert_true((
  select value ->> 'result' = 'added' and (value ->> 'invitation_queued')::boolean
     and value -> 'student' -> 'invitation' ->> 'status' = 'queued'
     and value -> 'student' -> 'enrollment' ->> 'block_code' = 'B1'
  from outcomes where name = 'late'
), 'the late enrollee is added with the roster''s normalisation and an invitation is queued');
select pg_temp.assert_true(
  (select source = 'manual' and status = 'confirmed' and row_count = 1 from public.roster_import_batches
   where id in (select batch_id from public.roster_import_rows where registry_id = (select value from ids where name = 'late'))),
  'the individual entry is recorded as a confirmed manual batch');
select pg_temp.assert_true(
  (select count(*) = 1 from public.audit_events where entity_type = 'roster_import'
     and new_data ->> 'action' = 'individual_invitation' and actor_id = 'c2000000-0000-4000-8000-000000000001'),
  'the individual onboarding action is audited');

-- Repeated submission -------------------------------------------------------------------------------------------
insert into outcomes select 'late_again', public.registry_invite_student('c2000000-0000-4000-8000-000000000001',
  '{"student_number":"26-50002-002","first_name":"Late","last_name":"Enrollee","institutional_email":"Late@NEU.edu.ph",
    "program_code":"bsbio-syn","year_level":"1","block_code":"b1"}', true);
select pg_temp.assert_true(
  (select value ->> 'result' = 'already_added' and not (value ->> 'invitation_queued')::boolean from outcomes where name = 'late_again')
  and (select count(*) = 1 from public.student_registry where student_number = '26-50002-002')
  and (select count(*) = 1 from public.student_term_enrollments where registry_id = (select value from ids where name = 'late'))
  and (select count(*) = 1 from public.student_invitations where registry_id = (select value from ids where name = 'late')),
  'submitting again creates no second student, enrollment or invitation');

-- Delivery failure, then retry ------------------------------------------------------------------------------------
select count(*) from public.registry_claim_invitations(10, null);
select public.registry_record_invitation_delivery(
  (select id from public.student_invitations where registry_id = (select value from ids where name = 'late')), null, 'SMTP timeout');
select pg_temp.assert_true(
  (public.registry_lookup_student('c2000000-0000-4000-8000-000000000001', '26-50002-002', 'late@neu.edu.ph')
     -> 'student' -> 'invitation' ->> 'status') = 'failed',
  'a failed delivery is shown as failed');
select public.registry_resend_invitation('c2000000-0000-4000-8000-000000000001',
  (select id from public.student_invitations where registry_id = (select value from ids where name = 'late')));
select pg_temp.assert_true(
  (select count(*) = 1 and bool_and(status = 'queued') from public.student_invitations
   where registry_id = (select value from ids where name = 'late')),
  'retrying reuses the same invitation without re-entering the student');
select count(*) from public.registry_claim_invitations(10, null);
select public.registry_record_invitation_delivery(
  (select id from public.student_invitations where registry_id = (select value from ids where name = 'late')), repeat('1', 64), null);
select pg_temp.assert_true(
  (public.registry_lookup_student('c2000000-0000-4000-8000-000000000001', '26-50002-002', 'late@neu.edu.ph')
     -> 'student' -> 'invitation' ->> 'status') = 'sent',
  'a delivered invitation is shown as sent');

-- A later Registrar CSV that includes the same student ----------------------------------------------------------
insert into ids select 'second_batch', ((public.registry_stage_import('c2000000-0000-4000-8000-000000000001',
  (select value from ids where name = 'term'), 'roster-week3.csv', repeat('b', 64), jsonb_build_array(
    jsonb_build_object('student_number', '26-50001-001', 'first_name', 'Early', 'last_name', 'Student',
      'institutional_email', 'early@neu.edu.ph', 'program_code', 'BSBIO-SYN', 'year_level', '1',
      'block_code', 'B1', 'enrollment_status', 'enrolled'),
    jsonb_build_object('student_number', '26-50002-002', 'first_name', 'Late', 'last_name', 'Enrollee',
      'institutional_email', 'late@neu.edu.ph', 'program_code', 'BSBIO-SYN', 'year_level', '1',
      'block_code', 'B1', 'enrollment_status', 'enrolled')))) ->> 'id')::uuid;
select pg_temp.assert_true(
  (select bool_and(classification = 'matched') and count(*) = 2 from public.roster_import_rows
   where batch_id = (select value from ids where name = 'second_batch')),
  'the later roster matches the individually added student instead of creating a new one');
select public.registry_confirm_import('c2000000-0000-4000-8000-000000000001', (select value from ids where name = 'second_batch'));
select pg_temp.assert_true(
  (select count(*) = 2 from public.student_registry)
  and (select count(*) = 1 from public.student_term_enrollments
       where registry_id = (select value from ids where name = 'late') and term_id = (select value from ids where name = 'term'))
  and (select enrollment_status = 'enrolled' from public.student_term_enrollments e join public.student_registry s on s.id = e.registry_id
       where s.student_number = '26-50001-001')
  and (select count(*) = 1 from public.student_invitations where registry_id = (select value from ids where name = 'late')),
  'after the import there is one identity, one enrollment and one invitation; the earlier student stays enrolled');

-- The student activates and Admin1 approves -------------------------------------------------------------------------
reset role;
insert into auth.users (id, email) values ('c2000000-0000-4000-8000-000000000010', 'late@neu.edu.ph');
set local role service_role;
select public.invitation_accept(repeat('1', 64), 'c2000000-0000-4000-8000-000000000010', 'Late Enrollee');
select pg_temp.assert_true(
  (select account_id = 'c2000000-0000-4000-8000-000000000010' from public.student_registry where id = (select value from ids where name = 'late'))
  and (public.registry_lookup_student('c2000000-0000-4000-8000-000000000001', '26-50002-002', 'late@neu.edu.ph')
       -> 'student' -> 'readiness' ->> 'readiness') = 'ready',
  'the activated student is linked and ready for approval');
select public.registry_approve_students('c2000000-0000-4000-8000-000000000001',
  array[(select value from ids where name = 'late')], 'Late enrollee verified with the Registrar');
select pg_temp.assert_true(
  (public.registry_lookup_student('c2000000-0000-4000-8000-000000000001', '26-50002-002', 'late@neu.edu.ph')
     -> 'student' -> 'readiness' ->> 'readiness') = 'approved',
  'approval is shown as approved');
insert into outcomes select 'late_after_approval', public.registry_invite_student('c2000000-0000-4000-8000-000000000001',
  '{"student_number":"26-50002-002","first_name":"Late","last_name":"Enrollee","institutional_email":"late@neu.edu.ph",
    "program_code":"BSBIO-SYN","year_level":"1","block_code":"B1"}', true);
select pg_temp.assert_true(
  (select not (value ->> 'invitation_queued')::boolean from outcomes where name = 'late_after_approval')
  and (select count(*) = 1 from public.student_invitations where registry_id = (select value from ids where name = 'late')),
  'an activated student is never invited again');

-- A student who already has a sign-in account ------------------------------------------------------------------------
select pg_temp.assert_true(
  (public.registry_lookup_student('c2000000-0000-4000-8000-000000000001', '26-50004-004', 'late-4@neu.edu.ph') ->> 'existing_account')::boolean,
  'lookup says an existing sign-in account will be reused');
insert into outcomes select 'existing', public.registry_invite_student('c2000000-0000-4000-8000-000000000001',
  '{"student_number":"26-50004-004","first_name":"Has","last_name":"Account","institutional_email":"late-4@neu.edu.ph",
    "program_code":"BSBIO-SYN","year_level":"2"}', true);
select pg_temp.assert_true(
  (select value ->> 'result' = 'added' and value -> 'student' -> 'account' ->> 'id' = 'c2000000-0000-4000-8000-000000000004'
   from outcomes where name = 'existing')
  and (select count(*) = 1 from public.users_account_registry where lower(email) = 'late-4@neu.edu.ph'),
  'the existing account is linked, not duplicated');
select count(*) from public.registry_claim_invitations(10, null);
select public.registry_record_invitation_delivery(
  (select i.id from public.student_invitations i join public.student_registry s on s.id = i.registry_id
   where s.student_number = '26-50004-004'), repeat('4', 64), null);
select pg_temp.assert_true(
  (public.invitation_inspect(repeat('4', 64)) ->> 'existing_account_id') = 'c2000000-0000-4000-8000-000000000004',
  'activation recognises the existing account, so no new password is needed');
select public.invitation_accept(repeat('4', 64), 'c2000000-0000-4000-8000-000000000004', null);
select pg_temp.assert_true(
  (select student_number = '26-50004-004' and profile_completed_at is not null from public.users_account_registry
   where id = 'c2000000-0000-4000-8000-000000000004'),
  'the existing account completes onboarding and keeps its identity');

-- Conflicts are held and change nothing -----------------------------------------------------------------------------------
create temporary table before_conflict as select id, student_number, institutional_email, account_id from public.student_registry;
grant all on before_conflict to service_role;
insert into outcomes select 'conflict', public.registry_invite_student('c2000000-0000-4000-8000-000000000001',
  '{"student_number":"26-50002-002","first_name":"Other","last_name":"Person","institutional_email":"other@neu.edu.ph",
    "program_code":"BSBIO-SYN","year_level":"1"}', true);
insert into outcomes select 'staff_email', public.registry_invite_student('c2000000-0000-4000-8000-000000000001',
  '{"student_number":"26-50009-009","first_name":"Staff","last_name":"Email","institutional_email":"late-3@neu.edu.ph",
    "program_code":"BSBIO-SYN","year_level":"1"}', true);
select pg_temp.assert_true(
  (select bool_and(value ->> 'result' = 'held' and value ->> 'classification' = 'conflict' and jsonb_array_length(value -> 'issues') > 0)
   from outcomes where name in ('conflict', 'staff_email'))
  and (select count(*) = (select count(*) from before_conflict) from public.student_registry)
  and not exists (select 1 from public.student_registry s join before_conflict b using (id)
                  where s.student_number <> b.student_number or s.institutional_email <> b.institutional_email
                     or s.account_id is distinct from b.account_id)
  and (select count(*) = 0 from public.users_account_registry where email = 'other@neu.edu.ph'),
  'an email and student number that point to different people are held and nothing changes');
select pg_temp.assert_true(
  (select count(*) = 2 from public.roster_import_batches where source = 'manual' and status = 'cancelled'),
  'held entries are kept as cancelled manual batches with their reasons');
select pg_temp.assert_true(
  (select q ->> 'result' = 'held' and q ->> 'classification' = 'invalid'
   from (select public.registry_invite_student('c2000000-0000-4000-8000-000000000001',
     '{"student_number":"26-50011-011","first_name":"Bad","last_name":"Program","institutional_email":"bad@gmail.com",
       "program_code":"NOT-CAS","year_level":"9"}', true) q) s)
  and not exists (select 1 from public.student_registry where student_number = '26-50011-011'),
  'manual entry is validated with the roster rules');

reset role;
rollback;
