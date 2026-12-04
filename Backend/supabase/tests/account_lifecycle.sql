-- ISOLATED DATABASE ONLY. Requires migrations through 202611280005_account_lifecycle.sql
-- and an empty cas_admin.authorities table. Everything rolls back.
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
    and not has_function_privilege('authenticated', signature, 'EXECUTE'))
  from unnest(array[
    'public.admin_approve_cas_access(uuid,uuid,text,text,smallint,text,text)',
    'public.admin_decline_registration(uuid,uuid,text)',
    'public.admin_change_account_role(uuid,uuid,text,text,smallint,text,text)',
    'public.admin_delete_account(uuid,uuid,text)'
  ]) signature
), 'account lifecycle changes are backend-only');
select pg_temp.assert_true(
  not exists (select 1 from pg_constraint where conrelid = 'public.users_account_registry'::regclass
    and contype = 'f' and confrelid = 'auth.users'::regclass),
  'profiles no longer depend on a sign-in identity existing');

-- Fixtures ------------------------------------------------------------------------
insert into public.cas_programs (code, name, is_active) values ('BSPSY-SYN', 'Synthetic psychology program', true);
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
insert into auth.users (id, email, raw_user_meta_data)
select ('a5000000-0000-4000-8000-' || lpad(to_hex(n), 12, '0'))::uuid,
       'lifecycle-' || n || '@neu.edu.ph',
       case when n = 3 then '{"display_name":"Pending Student","student_number":"21-12345-678","program_code":"bspsy-syn","year_level":"2"}'::jsonb
            when n = 4 then '{"display_name":"Pending Bad Program","program_code":"NOPE","year_level":"12"}'::jsonb
            else jsonb_build_object('display_name', 'Lifecycle fixture ' || n) end
from generate_series(1, 9) n;
select pg_temp.assert_true((
  select program_code = 'BSPSY-SYN' and year_level = 2 and student_number = '21-12345-678' and verification_status = 'pending'
  from public.users_account_registry where id = 'a5000000-0000-4000-8000-000000000003'
) and (
  select program_code is null and year_level is null
  from public.users_account_registry where id = 'a5000000-0000-4000-8000-000000000004'
), 'self-reported program and year are kept only when valid');

-- 1 = Admin1 (primary), 2 = Admin2 (delegated), 3/4/5 = pending, 6 = staff, 7 = student, 8 = super_admin without authority, 9 = scratch
update public.users_account_registry set verification_status = 'verified'
  where id in ('a5000000-0000-4000-8000-000000000001', 'a5000000-0000-4000-8000-000000000002',
               'a5000000-0000-4000-8000-000000000006', 'a5000000-0000-4000-8000-000000000007',
               'a5000000-0000-4000-8000-000000000008', 'a5000000-0000-4000-8000-000000000009');
update public.users_account_registry
set role = (jsonb_populate_record(null::public.users_account_registry, jsonb_build_object('role', case
  when id in ('a5000000-0000-4000-8000-000000000001', 'a5000000-0000-4000-8000-000000000002', 'a5000000-0000-4000-8000-000000000008') then 'super_admin'
  when id = 'a5000000-0000-4000-8000-000000000006' then 'staff'
  else 'student' end))).role
where id::text like 'a5000000-0000-4000-8000-%';
insert into cas_admin.authorities (user_id, level) values
  ('a5000000-0000-4000-8000-000000000001', 'primary'),
  ('a5000000-0000-4000-8000-000000000002', 'delegated');
insert into public.student_program_memberships (student_id, program_code, year_level)
values ('a5000000-0000-4000-8000-000000000007', 'BSPSY-SYN', 3);
insert into public.advising_ticket_pipeline (id, student_id, category, description, assigned_to)
values ('a6000000-0000-4000-8000-000000000001', 'a5000000-0000-4000-8000-000000000007', 'grades',
        'Synthetic ticket assigned to the staff fixture', 'a5000000-0000-4000-8000-000000000006');

-- Identity protections ----------------------------------------------------------------
select pg_temp.expect_sqlstate(
  $q$delete from auth.users where id = 'a5000000-0000-4000-8000-000000000001'$q$,
  '23001', 'an authority holder''s sign-in identity cannot be deleted');
delete from auth.users where id = 'a5000000-0000-4000-8000-000000000009';
select pg_temp.assert_true(
  exists (select 1 from public.users_account_registry where id = 'a5000000-0000-4000-8000-000000000009'),
  'removing a sign-in identity keeps the CAS profile and its records');

set local role service_role;
-- Approve ---------------------------------------------------------------------------------
select pg_temp.expect_sqlstate(
  $q$select public.admin_approve_cas_access('a5000000-0000-4000-8000-000000000002', 'a5000000-0000-4000-8000-000000000003', 'student', 'BSPSY-SYN', 2::smallint, null, 'Verified student number')$q$,
  '42501', 'Admin2 cannot grant CAS access');
select pg_temp.expect_sqlstate(
  $q$select public.admin_approve_cas_access('a5000000-0000-4000-8000-000000000001', 'a5000000-0000-4000-8000-000000000003', 'student', null, 2::smallint, null, 'Verified student number')$q$,
  '22023', 'a student approval needs an active CAS program');
select pg_temp.expect_sqlstate(
  $q$select public.admin_approve_cas_access('a5000000-0000-4000-8000-000000000001', 'a5000000-0000-4000-8000-000000000003', 'super_admin', null, null, null, 'Escalation attempt')$q$,
  '22023', 'approval cannot create administrators');
select public.admin_approve_cas_access('a5000000-0000-4000-8000-000000000001', 'a5000000-0000-4000-8000-000000000003',
  'student', 'bspsy-syn', 2::smallint, '2a', 'Student number checked against the class list');
select pg_temp.assert_true((
  select u.verification_status = 'verified' and u.verified_by = 'a5000000-0000-4000-8000-000000000001'
    and m.program_code = 'BSPSY-SYN' and m.block_code = '2A' and m.is_current
  from public.users_account_registry u join public.student_program_memberships m on m.student_id = u.id
  where u.id = 'a5000000-0000-4000-8000-000000000003'
), 'Admin1 approval verifies the account and creates the program membership');
select pg_temp.expect_sqlstate(
  $q$select public.admin_approve_cas_access('a5000000-0000-4000-8000-000000000001', 'a5000000-0000-4000-8000-000000000003', 'student', 'BSPSY-SYN', 2::smallint, null, 'Second approval')$q$,
  '55000', 'an already verified account cannot be approved again');
select public.admin_approve_cas_access('a5000000-0000-4000-8000-000000000001', 'a5000000-0000-4000-8000-000000000005',
  'faculty', null, null, null, 'Confirmed with the department chair');
reset role;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"a5000000-0000-4000-8000-000000000003"}', true);
set local role authenticated;
select pg_temp.assert_true(public.has_active_cas_access(), 'the approved student now has CAS access');
select pg_temp.assert_true((
  select count(*) = 1 from public.user_notifications where kind = 'account'
), 'the person is told their access is approved');
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;

-- Decline ---------------------------------------------------------------------------------
select public.admin_decline_registration('a5000000-0000-4000-8000-000000000002', 'a5000000-0000-4000-8000-000000000004',
  'Not enrolled in a CAS program this term');
select pg_temp.expect_sqlstate(
  $q$select public.admin_decline_registration('a5000000-0000-4000-8000-000000000002', 'a5000000-0000-4000-8000-000000000004', 'Declining twice')$q$,
  '55000', 'only pending registrations can be declined');

-- Change role -------------------------------------------------------------------------------
select pg_temp.expect_sqlstate(
  $q$select public.admin_change_account_role('a5000000-0000-4000-8000-000000000002', 'a5000000-0000-4000-8000-000000000007', 'staff', null, null, null, 'Hired as clerk')$q$,
  '42501', 'Admin2 cannot change roles');
select public.admin_change_account_role('a5000000-0000-4000-8000-000000000001', 'a5000000-0000-4000-8000-000000000007',
  'staff', null, null, null, 'Hired as an office clerk');
select pg_temp.assert_true((
  select u.role = 'staff' and not exists (select 1 from public.student_program_memberships m where m.student_id = u.id and m.is_current)
  from public.users_account_registry u where u.id = 'a5000000-0000-4000-8000-000000000007'
), 'leaving the student role ends the program membership');

-- Delete ------------------------------------------------------------------------------------
select pg_temp.expect_sqlstate(
  $q$select public.admin_delete_account('a5000000-0000-4000-8000-000000000002', 'a5000000-0000-4000-8000-000000000008', 'Stale administrator account')$q$,
  '42501', 'Admin2 cannot delete an administrator account');
select pg_temp.expect_sqlstate(
  $q$select public.admin_delete_account('a5000000-0000-4000-8000-000000000002', 'a5000000-0000-4000-8000-000000000001', 'Remove the primary')$q$,
  '42501', 'nobody can delete Admin1 through this path');
select pg_temp.expect_sqlstate(
  $q$select public.admin_delete_account('a5000000-0000-4000-8000-000000000001', 'a5000000-0000-4000-8000-000000000001', 'Delete myself')$q$,
  '22023', 'administrators cannot delete their own account');
select pg_temp.expect_sqlstate(
  $q$select public.admin_delete_account('a5000000-0000-4000-8000-000000000002', 'a5000000-0000-4000-8000-000000000006', 'Clerk left the CAS office')$q$,
  '42501', 'Admin2 cannot delete accounts (section 15.1)');
select pg_temp.assert_true(
  (public.admin_delete_account('a5000000-0000-4000-8000-000000000001', 'a5000000-0000-4000-8000-000000000006', 'Clerk left the CAS office') ->> 'already_deleted') = 'false',
  'Admin1 can delete a staff account');
select pg_temp.assert_true(
  (public.admin_delete_account('a5000000-0000-4000-8000-000000000001', 'a5000000-0000-4000-8000-000000000006', 'Retry identity removal') ->> 'already_deleted') = 'true',
  'deleting again is safe and reports the earlier deletion');
select public.admin_delete_account('a5000000-0000-4000-8000-000000000001', 'a5000000-0000-4000-8000-000000000008', 'Stale administrator account');
reset role;
select pg_temp.assert_true((
  select display_name = 'Deleted account' and email like 'deleted-%@accounts.invalid' and student_number is null
    and state = 'archived_read_only' and verification_status = 'rejected' and deleted_by = 'a5000000-0000-4000-8000-000000000001'
  from public.users_account_registry where id = 'a5000000-0000-4000-8000-000000000006'
), 'deletion erases personal data and keeps a de-identified record');
select pg_temp.assert_true((
  select assigned_to is null from public.advising_ticket_pipeline where id = 'a6000000-0000-4000-8000-000000000001'
) and (
  select count(*) = 1 from public.ticket_routing_history
  where ticket_id = 'a6000000-0000-4000-8000-000000000001' and reason = 'Assignee account deleted'
), 'open requests assigned to a deleted account return to the queue');
select pg_temp.assert_true((
  select count(*) = 6 from public.account_audit_events where target_id::text like 'a5000000-0000-4000-8000-%'
), 'two approvals, the decline, the role change and two deletions are audited; a repeated delete adds nothing');

-- Account list ------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"a5000000-0000-4000-8000-000000000001"}', true);
select pg_temp.assert_true((
  select (r ->> 'pending')::int = 0 and (r -> 'items' -> 0 ->> 'account_status') is not null
  from (select public.admin_list_accounts('all', null, 'lifecycle-', 25, 0) as r) list
), 'super administrators can list and filter accounts');
select pg_temp.assert_true((
  select (public.admin_list_accounts('deleted', null, null, 25, 0) ->> 'total')::int = 2
), 'deleted accounts are listed only when asked for');
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"a5000000-0000-4000-8000-000000000003"}', true);
select pg_temp.expect_sqlstate(
  $q$select public.admin_list_accounts('all', null, null, 25, 0)$q$,
  '42501', 'other roles cannot list accounts');

-- Registration program list -------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select pg_temp.assert_true(
  exists (select 1 from public.list_registration_programs() where code = 'BSPSY-SYN')
  and not exists (select 1 from public.list_registration_programs() p join public.cas_programs c using (code) where not c.is_active),
  'the registration form can list active programs before sign-in');

rollback;
