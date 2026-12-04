-- ISOLATED DATABASE ONLY. Requires migrations through 202611280004_documents_and_audit.sql.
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

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
insert into auth.users (id, email, raw_user_meta_data)
select ('f6000000-0000-4000-8000-' || lpad(to_hex(n), 12, '0'))::uuid,
       'documents-' || n || '@neu.edu.ph', jsonb_build_object('display_name', 'Documents fixture ' || n)
from generate_series(1, 3) n;
update public.users_account_registry set verification_status = 'verified'
  where id::text like 'f6000000-0000-4000-8000-%';
update public.users_account_registry
set role = (jsonb_populate_record(null::public.users_account_registry, jsonb_build_object('role', case
  when id = 'f6000000-0000-4000-8000-000000000002' then 'staff'
  when id = 'f6000000-0000-4000-8000-000000000003' then 'super_admin'
  else 'student' end))).role
where id::text like 'f6000000-0000-4000-8000-%';
insert into public.cas_programs (code, name, is_active) values ('DOCS-SYNTHETIC', 'Synthetic test program only', true);
insert into public.student_program_memberships (student_id, program_code, year_level)
values ('f6000000-0000-4000-8000-000000000001', 'DOCS-SYNTHETIC', 4);

-- A student cannot choose the outcome of their own request ------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"f6000000-0000-4000-8000-000000000001"}', true);
insert into public.document_requests (id, student_id, document_type, purpose, copies, status, remarks, handled_by, requested_at)
values ('f7000000-0000-4000-8000-000000000001', auth.uid(), 'transcript_of_records', '  Scholarship application  ', 2,
        'ready_for_pickup', 'Approved, claim anytime', 'f6000000-0000-4000-8000-000000000002', '2020-01-01');
select pg_temp.assert_true((
  select status = 'submitted' and remarks is null and handled_by is null and requested_at = now()
    and purpose = 'Scholarship application'
  from public.document_requests where id = 'f7000000-0000-4000-8000-000000000001'
), 'forged status, remarks and handler are replaced by server values');
with changed as (
  update public.document_requests set status = 'completed' where id = 'f7000000-0000-4000-8000-000000000001' returning id
)
select pg_temp.assert_true((select count(*) = 0 from changed), 'students cannot update their request');

-- Staff follow the workflow ----------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"f6000000-0000-4000-8000-000000000002"}', true);
select pg_temp.expect_sqlstate(
  $q$update public.document_requests set status = 'ready_for_pickup' where id = 'f7000000-0000-4000-8000-000000000001'$q$,
  '22023', 'a request cannot skip straight to ready for pickup');
select pg_temp.expect_sqlstate(
  $q$update public.document_requests set purpose = 'Changed by staff' where id = 'f7000000-0000-4000-8000-000000000001'$q$,
  '42501', 'staff cannot rewrite what the student asked for');
select pg_temp.expect_sqlstate(
  $q$update public.document_requests set status = 'rejected' where id = 'f7000000-0000-4000-8000-000000000001'$q$,
  '22023', 'declining a request needs a reason');
update public.document_requests set status = 'under_evaluation' where id = 'f7000000-0000-4000-8000-000000000001';
update public.document_requests set status = 'processing', remarks = '  Signed by the dean  ' where id = 'f7000000-0000-4000-8000-000000000001';
select pg_temp.assert_true((
  select status = 'processing' and handled_by = 'f6000000-0000-4000-8000-000000000002' and remarks = 'Signed by the dean'
  from public.document_requests where id = 'f7000000-0000-4000-8000-000000000001'
), 'staff changes record who handled the request');
insert into public.announcements (id, title, body, created_by, state, audience_roles)
values ('f8000000-0000-4000-8000-000000000001', 'Synthetic notice', 'Synthetic body', auth.uid(), 'published', array['student'::public.app_role]);

-- Students are told about each status change ---------------------------------------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"f6000000-0000-4000-8000-000000000001"}', true);
select pg_temp.assert_true((
  select count(*) = 2 and bool_and(link = '/documents')
  from public.user_notifications where kind = 'document_update'
), 'the student is notified for under evaluation and processing');
select pg_temp.assert_true((select count(*) = 0 from public.audit_events), 'students cannot read the audit log');

-- Super administrators read an attributed, append-only audit log ----------------------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"f6000000-0000-4000-8000-000000000003"}', true);
select pg_temp.assert_true((
  select count(*) = 3
    and count(*) filter (where action = 'insert' and actor_id = 'f6000000-0000-4000-8000-000000000001') = 1
    and count(*) filter (where action = 'update' and actor_id = 'f6000000-0000-4000-8000-000000000002') = 2
  from public.audit_events where entity_type = 'document_request' and entity_id = 'f7000000-0000-4000-8000-000000000001'
), 'document request changes are audited to the people who made them');
select pg_temp.assert_true((
  select count(*) = 1 from public.audit_events
  where entity_type = 'announcement' and actor_id = 'f6000000-0000-4000-8000-000000000002'
), 'announcements are audited');
reset role;
select pg_temp.expect_sqlstate($q$delete from public.audit_events$q$, '42501', 'audit entries cannot be deleted');

rollback;
