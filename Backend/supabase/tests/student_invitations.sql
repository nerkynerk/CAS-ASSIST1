-- ISOLATED DATABASE ONLY. Requires migrations through 202611280013_student_invitations.sql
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
  from unnest(array[
    'public.registry_queue_invitations(uuid,uuid[],uuid)',
    'public.registry_resend_invitation(uuid,uuid)',
    'public.registry_revoke_invitation(uuid,uuid,text)',
    'public.registry_claim_invitations(integer,integer)',
    'public.registry_record_invitation_delivery(uuid,text,text)',
    'public.invitation_inspect(text)',
    'public.invitation_accept(text,uuid,text)',
    'public.registry_list_invitations(uuid,text,text,integer,integer)',
    'public.registry_approval_queue(uuid,text,integer,integer)',
    'public.registry_approve_students(uuid,uuid[],text)'
  ]) signature
) and not has_table_privilege('authenticated', 'public.student_invitations', 'SELECT'),
'invitation functions and data are backend-only');

-- Fixtures: Admin1 (1), Admin2 (2), staff (3), an existing student account (4) ------------------------
insert into public.cas_programs (code, name, is_active) values ('BSPSY-SYN', 'Synthetic psychology program', true);
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
insert into auth.users (id, email, raw_user_meta_data)
select ('c1000000-0000-4000-8000-' || lpad(to_hex(n), 12, '0'))::uuid, 'invite-' || n || '@neu.edu.ph',
       jsonb_build_object('display_name', 'Invitation fixture ' || n)
from generate_series(1, 4) n;
update public.users_account_registry set verification_status = 'verified'
  where id in ('c1000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000002', 'c1000000-0000-4000-8000-000000000003');
update public.users_account_registry
set role = (jsonb_populate_record(null::public.users_account_registry, jsonb_build_object('role', case
  when id in ('c1000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000002') then 'super_admin'
  when id = 'c1000000-0000-4000-8000-000000000003' then 'staff' else 'student' end))).role
where id::text like 'c1000000-0000-4000-8000-%';
insert into cas_admin.authorities (user_id, level) values
  ('c1000000-0000-4000-8000-000000000001', 'primary'), ('c1000000-0000-4000-8000-000000000002', 'delegated');

create temporary table ids (name text primary key, value uuid);
create temporary table outcomes (name text primary key, value jsonb);
grant all on ids, outcomes to service_role;

set local role service_role;
insert into ids select 'term', ((public.registry_save_term('c1000000-0000-4000-8000-000000000001', '2026-2027', 1::smallint,
  null, null, true)) ->> 'id')::uuid;
insert into ids select 'batch', ((public.registry_stage_import('c1000000-0000-4000-8000-000000000001',
  (select value from ids where name = 'term'), 'roster.csv', repeat('d', 64), jsonb_build_array(
    jsonb_build_object('row_number', 2, 'student_number', '26-40001-001', 'first_name', 'Alma', 'last_name', 'Santos',
      'institutional_email', 'alma@neu.edu.ph', 'program_code', 'BSPSY-SYN', 'year_level', '2', 'block_code', 'B',
      'enrollment_status', 'enrolled'),
    jsonb_build_object('row_number', 3, 'student_number', '26-40004-004', 'first_name', 'Existing', 'last_name', 'Account',
      'institutional_email', 'invite-4@neu.edu.ph', 'program_code', 'BSPSY-SYN', 'year_level', '1',
      'enrollment_status', 'enrolled'),
    jsonb_build_object('row_number', 4, 'student_number', '26-40005-005', 'first_name', 'Gradu', 'last_name', 'Ate',
      'institutional_email', 'graduate@neu.edu.ph', 'program_code', 'BSPSY-SYN', 'year_level', '4',
      'enrollment_status', 'enrolled'),
    jsonb_build_object('row_number', 5, 'student_number', '26-40006-006', 'first_name', 'Dana', 'last_name', 'Delay',
      'institutional_email', 'dana@neu.edu.ph', 'program_code', 'BSPSY-SYN', 'year_level', '3',
      'enrollment_status', 'enrolled')
  ))) ->> 'id')::uuid;
select public.registry_confirm_import('c1000000-0000-4000-8000-000000000001', (select value from ids where name = 'batch'));
insert into ids select 'alma', id from public.student_registry where student_number = '26-40001-001';
insert into ids select 'existing', id from public.student_registry where student_number = '26-40004-004';
insert into ids select 'graduate', id from public.student_registry where student_number = '26-40005-005';
insert into ids select 'dana', id from public.student_registry where student_number = '26-40006-006';
reset role;
update public.student_term_enrollments set enrollment_status = 'graduated'
  where registry_id = (select value from ids where name = 'graduate');
set local role service_role;

-- Queue ---------------------------------------------------------------------------------------------------
select pg_temp.expect_sqlstate(
  format($q$select public.registry_queue_invitations('c1000000-0000-4000-8000-000000000002', null, %L)$q$,
    (select value from ids where name = 'batch')),
  '42501', 'Admin2 cannot invite students');
select pg_temp.assert_true((
  select (q ->> 'queued')::int = 3 and (q ->> 'skipped')::int = 1
  from (select public.registry_queue_invitations('c1000000-0000-4000-8000-000000000001', null,
    (select value from ids where name = 'batch')) q) s
), 'inviting a batch queues enrolled students and skips the one no longer enrolled');
select pg_temp.assert_true((
  select (q ->> 'queued')::int = 0
  from (select public.registry_queue_invitations('c1000000-0000-4000-8000-000000000001', null,
    (select value from ids where name = 'batch')) q) s
) and (select count(*) = 3 from public.student_invitations), 'inviting again does not create duplicate invitations');

-- Delivery ----------------------------------------------------------------------------------------------------
select pg_temp.assert_true(
  (select count(*) = 1 from public.registry_claim_invitations(10, 1)),
  'the daily sending limit caps how many invitations are claimed');
reset role;
update public.student_invitations set status = 'queued', attempts = 0, claimed_at = null;
set local role service_role;
insert into outcomes select 'claim', jsonb_agg(to_jsonb(c)) from public.registry_claim_invitations(10, null) c;
select pg_temp.assert_true((
  select jsonb_array_length(value) = 3 from outcomes where name = 'claim'
) and (select count(*) = 0 from public.registry_claim_invitations(10, null)), 'claimed invitations cannot be claimed twice');

select pg_temp.expect_sqlstate(
  format($q$select public.registry_record_invitation_delivery(%L, null, null)$q$,
    (select id from public.student_invitations where registry_id = (select value from ids where name = 'alma'))),
  '22023', 'a sent invitation needs a token fingerprint');
select public.registry_record_invitation_delivery(
  (select id from public.student_invitations where registry_id = (select value from ids where name = 'alma')), repeat('1', 64), null);
select public.registry_record_invitation_delivery(
  (select id from public.student_invitations where registry_id = (select value from ids where name = 'existing')), repeat('4', 64), null);
select public.registry_record_invitation_delivery(
  (select id from public.student_invitations where registry_id = (select value from ids where name = 'dana')), null, 'SMTP 421 try later');
select pg_temp.assert_true((
  select bool_and(case registry_id
    when (select value from ids where name = 'alma') then status = 'sent' and expires_at > now() + interval '6 days'
    when (select value from ids where name = 'existing') then status = 'sent'
    when (select value from ids where name = 'dana') then status = 'failed' and token_hash is null and last_error = 'SMTP 421 try later'
  end) from public.student_invitations
), 'delivery results are recorded per invitation');
select pg_temp.assert_true(
  (select count(*) = 0 from public.registry_claim_invitations(10, null)), 'a failed invitation waits before it is retried');
reset role;
update public.student_invitations set claimed_at = now() - interval '6 minutes' where status = 'failed';
set local role service_role;
select pg_temp.assert_true((
  select count(*) = 1 and bool_and(email = 'dana@neu.edu.ph') from public.registry_claim_invitations(10, null)
), 'a failed invitation is retried after the wait');
select public.registry_record_invitation_delivery(
  (select id from public.student_invitations where registry_id = (select value from ids where name = 'dana')), repeat('6', 64), null);

-- Inspect, resend ---------------------------------------------------------------------------------------------
select pg_temp.assert_true((
  select i ->> 'state' = 'valid' and i -> 'student' ->> 'student_number' = '26-40001-001'
     and i -> 'student' ->> 'block_code' = 'B' and i -> 'student' ->> 'term' = '1st Semester 2026-2027'
     and i ->> 'existing_account_id' is null
  from (select public.invitation_inspect(repeat('1', 64)) i) s
), 'a valid link shows the registrar details and no existing account');
select pg_temp.assert_true((
  select (public.invitation_inspect(repeat('4', 64))) ->> 'existing_account_id' = 'c1000000-0000-4000-8000-000000000004'
), 'a link for someone who already has an account says so');
select pg_temp.assert_true((
  select (public.invitation_inspect(repeat('9', 64))) ->> 'state' = 'invalid'
), 'an unknown link is invalid');

select pg_temp.expect_sqlstate(
  format($q$select public.registry_resend_invitation('c1000000-0000-4000-8000-000000000002', %L)$q$,
    (select id from public.student_invitations where registry_id = (select value from ids where name = 'alma'))),
  '42501', 'Admin2 cannot resend invitations');
select public.registry_resend_invitation('c1000000-0000-4000-8000-000000000001',
  (select id from public.student_invitations where registry_id = (select value from ids where name = 'alma')));
select pg_temp.assert_true((
  select (public.invitation_inspect(repeat('1', 64))) ->> 'state' = 'invalid'
), 'a resend makes the earlier link invalid');
select count(*) from public.registry_claim_invitations(10, null);
select public.registry_record_invitation_delivery(
  (select id from public.student_invitations where registry_id = (select value from ids where name = 'alma')), repeat('2', 64), null);

-- Accept ------------------------------------------------------------------------------------------------------
reset role;
insert into auth.users (id, email, raw_user_meta_data)
values ('c1000000-0000-4000-8000-0000000000a1', 'alma@neu.edu.ph', '{"display_name":"alma"}');
set local role service_role;
select pg_temp.expect_sqlstate(
  $q$select public.invitation_accept(repeat('2', 64), 'c1000000-0000-4000-8000-000000000003', 'Staff')$q$,
  '42501', 'an account with a different email cannot accept the invitation');
select pg_temp.assert_true((
  select (public.invitation_accept(repeat('2', 64), 'c1000000-0000-4000-8000-0000000000a1', '  Alma  S. ')) ->> 'state' = 'accepted'
), 'the invited student accepts with their own account');
select pg_temp.assert_true((
  select u.student_number = '26-40001-001' and u.display_name = 'Alma S.' and u.profile_completed_at is not null
     and u.verification_status = 'pending'
  from public.users_account_registry u where u.id = 'c1000000-0000-4000-8000-0000000000a1'
) and (select account_id = 'c1000000-0000-4000-8000-0000000000a1' from public.student_registry
       where id = (select value from ids where name = 'alma')),
'accepting links the registry identity and copies the student number, but grants no access yet');
select pg_temp.assert_true((
  select (public.invitation_inspect(repeat('2', 64))) ->> 'state' = 'used'
), 'a used link says it was used');
select pg_temp.expect_sqlstate(
  $q$select public.invitation_accept(repeat('2', 64), 'c1000000-0000-4000-8000-0000000000a1', 'Again')$q$,
  '55000', 'a link cannot be used twice');

-- Approval ------------------------------------------------------------------------------------------------------
select pg_temp.assert_true((
  select (q -> 'counts' ->> 'ready')::int = 1 and (q -> 'counts' ->> 'awaiting_profile')::int = 1
     and (q -> 'counts' ->> 'awaiting_email_verification')::int = 1
  from (select public.registry_approval_queue('c1000000-0000-4000-8000-000000000002', null, 50, 0) q) s
), 'the approval queue sorts invited students by readiness (Admin2 can view it)');
select pg_temp.expect_sqlstate(
  format($q$select public.registry_approve_students('c1000000-0000-4000-8000-000000000002', array[%L]::uuid[], 'Matches the registrar roster')$q$,
    (select value from ids where name = 'alma')),
  '42501', 'Admin2 cannot approve students');
insert into outcomes select 'approve', public.registry_approve_students('c1000000-0000-4000-8000-000000000001',
  array[(select value from ids where name = 'alma'), (select value from ids where name = 'existing'),
        (select value from ids where name = 'dana')], 'Matches the registrar roster');
select pg_temp.assert_true((
  select (value ->> 'approved')::int = 1 and jsonb_array_length(value -> 'skipped') = 2 from outcomes where name = 'approve'
), 'bulk approval approves only students who are ready');
select pg_temp.assert_true((
  select u.verification_status = 'verified' and u.role = 'student' and u.verified_by = 'c1000000-0000-4000-8000-000000000001'
  from public.users_account_registry u where u.id = 'c1000000-0000-4000-8000-0000000000a1'
) and exists (select 1 from public.student_program_memberships m where m.student_id = 'c1000000-0000-4000-8000-0000000000a1'
              and m.is_current and m.program_code = 'BSPSY-SYN' and m.year_level = 2 and m.block_code = 'B')
  and exists (select 1 from public.account_audit_events a where a.target_id = 'c1000000-0000-4000-8000-0000000000a1'
              and a.action = 'approve_access' and a.new_values ->> 'registry_id' = (select value from ids where name = 'alma')::text)
  and exists (select 1 from public.user_notifications n where n.user_id = 'c1000000-0000-4000-8000-0000000000a1' and n.kind = 'account'),
'approval grants the student role with the registrar membership, audits it and notifies the student');
select pg_temp.assert_true((
  select (r ->> 'approved')::int = 0
  from (select public.registry_approve_students('c1000000-0000-4000-8000-000000000001',
    array[(select value from ids where name = 'alma')], 'Second approval attempt') r) s
), 'an approved student is not approved twice');

-- Revalidation: the registrar status changes before approval ------------------------------------------------------
reset role;
insert into auth.users (id, email, raw_user_meta_data)
values ('c1000000-0000-4000-8000-0000000000d1', 'dana@neu.edu.ph', '{"display_name":"dana"}');
set local role service_role;
select public.invitation_accept(repeat('6', 64), 'c1000000-0000-4000-8000-0000000000d1', null);
select pg_temp.assert_true((
  select q -> 'items' @> jsonb_build_array(jsonb_build_object('registry_id', (select value from ids where name = 'dana'), 'readiness', 'ready'))
  from (select public.registry_approval_queue('c1000000-0000-4000-8000-000000000001', 'ready', 50, 0) q) s
), 'a student who accepted is ready');
reset role;
update public.student_term_enrollments set enrollment_status = 'leave_of_absence'
  where registry_id = (select value from ids where name = 'dana');
set local role service_role;
select pg_temp.assert_true((
  select (r ->> 'approved')::int = 0 and r -> 'skipped' -> 0 ->> 'reason' = 'Not enrolled in the current term'
  from (select public.registry_approve_students('c1000000-0000-4000-8000-000000000001',
    array[(select value from ids where name = 'dana')], 'Approve from an old list') r) s
), 'approval re-checks enrollment instead of trusting an old list');

-- Revoke and expire ----------------------------------------------------------------------------------------------------
select pg_temp.expect_sqlstate(
  format($q$select public.registry_revoke_invitation('c1000000-0000-4000-8000-000000000001', %L, 'no')$q$,
    (select id from public.student_invitations where registry_id = (select value from ids where name = 'existing'))),
  '22023', 'revoking needs a reason');
select public.registry_revoke_invitation('c1000000-0000-4000-8000-000000000001',
  (select id from public.student_invitations where registry_id = (select value from ids where name = 'existing')),
  'Sent to the wrong cohort');
select pg_temp.assert_true((
  select (public.invitation_inspect(repeat('4', 64))) ->> 'state' = 'revoked'
), 'a revoked link says it was revoked');
select pg_temp.expect_sqlstate(
  $q$select public.invitation_accept(repeat('4', 64), 'c1000000-0000-4000-8000-000000000004', null)$q$,
  '55000', 'a revoked link cannot be accepted');

reset role;
update public.student_term_enrollments set enrollment_status = 'enrolled'
  where registry_id = (select value from ids where name = 'existing');
update public.student_invitations set expires_at = now() - interval '1 minute', sent_at = now() - interval '8 days'
  where registry_id = (select value from ids where name = 'existing') and status = 'revoked';
set local role service_role;
select pg_temp.assert_true((
  select (q ->> 'queued')::int = 1
  from (select public.registry_queue_invitations('c1000000-0000-4000-8000-000000000001',
    array[(select value from ids where name = 'existing')], null) q) s
), 'after a revoke the student can be invited again');
select count(*) from public.registry_claim_invitations(10, null);
select public.registry_record_invitation_delivery(
  (select id from public.student_invitations where registry_id = (select value from ids where name = 'existing') and status = 'sending'),
  repeat('5', 64), null);
reset role;
update public.student_invitations set expires_at = now() - interval '1 minute' where token_hash = repeat('5', 64);
set local role service_role;
select pg_temp.assert_true((
  select (public.invitation_inspect(repeat('5', 64))) ->> 'state' = 'expired'
), 'an expired link says it expired');
select pg_temp.expect_sqlstate(
  $q$select public.invitation_accept(repeat('5', 64), 'c1000000-0000-4000-8000-000000000004', null)$q$,
  '55000', 'an expired link cannot be accepted');
select pg_temp.assert_true((
  select (l -> 'counts' ->> 'expired')::int = 1
  from (select public.registry_list_invitations('c1000000-0000-4000-8000-000000000002', null, null, 50, 0) l) s
), 'the invitation list marks expired invitations');

rollback;
