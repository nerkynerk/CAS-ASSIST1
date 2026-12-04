-- ISOLATED DATABASE ONLY. Requires migrations through 202611280009.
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

select pg_temp.assert_true(
  not has_table_privilege('authenticated', 'public.ticket_attachments', 'INSERT,UPDATE,DELETE'),
  'attachment records are added only through the registration function');

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
insert into auth.users (id, email, raw_user_meta_data)
select ('d8000000-0000-4000-8000-' || lpad(to_hex(n), 12, '0'))::uuid,
       'files-' || n || '@neu.edu.ph', jsonb_build_object('display_name', 'Files fixture ' || n)
from generate_series(1, 3) n;
update public.users_account_registry set verification_status = 'verified'
  where id::text like 'd8000000-0000-4000-8000-%';
update public.users_account_registry
set role = (jsonb_populate_record(null::public.users_account_registry, jsonb_build_object('role', case
  when id = 'd8000000-0000-4000-8000-000000000003' then 'staff' else 'student' end))).role
where id::text like 'd8000000-0000-4000-8000-%';
insert into public.cas_programs (code, name, is_active) values ('FILES-SYNTHETIC', 'Synthetic test program only', true);
insert into public.student_program_memberships (student_id, program_code, year_level)
values ('d8000000-0000-4000-8000-000000000001', 'FILES-SYNTHETIC', 2),
       ('d8000000-0000-4000-8000-000000000002', 'FILES-SYNTHETIC', 2);
insert into public.advising_ticket_pipeline (id, student_id, category, description)
values ('d9000000-0000-4000-8000-000000000001', 'd8000000-0000-4000-8000-000000000001', 'academic_advising',
        'Synthetic request that needs a checklist');

-- The owner uploads and registers a file ---------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"d8000000-0000-4000-8000-000000000001"}', true);
insert into storage.objects (bucket_id, name, owner)
values ('ticket-attachments', 'd9000000-0000-4000-8000-000000000001/da000000-0000-4000-8000-000000000001-checklist.pdf', auth.uid());
select public.register_ticket_attachment('d9000000-0000-4000-8000-000000000001',
  'd9000000-0000-4000-8000-000000000001/da000000-0000-4000-8000-000000000001-checklist.pdf',
  'Curriculum checklist.pdf', 'application/pdf', 120000);
select pg_temp.assert_true(
  (select count(*) = 1 from public.ticket_attachments where ticket_id = 'd9000000-0000-4000-8000-000000000001'),
  'the owner can attach a file to an open request');
select pg_temp.expect_sqlstate(
  $q$select public.register_ticket_attachment('d9000000-0000-4000-8000-000000000001',
     'd9000000-0000-4000-8000-000000000001/da000000-0000-4000-8000-000000000002-script.exe', 'script.exe', 'application/x-msdownload', 100)$q$,
  '22023', 'unsupported file types are rejected');
select pg_temp.expect_sqlstate(
  $q$select public.register_ticket_attachment('d9000000-0000-4000-8000-000000000001',
     'd9000000-0000-4000-8000-000000000001/da000000-0000-4000-8000-000000000003-missing.pdf', 'missing.pdf', 'application/pdf', 100)$q$,
  'P0002', 'a file must exist in storage before it is registered');
select pg_temp.expect_sqlstate(
  $q$select public.register_ticket_attachment('d9000000-0000-4000-8000-000000000001',
     'other-folder/da000000-0000-4000-8000-000000000001-checklist.pdf', 'checklist.pdf', 'application/pdf', 100)$q$,
  '42501', 'the storage path must belong to the request');

-- Another student can neither upload nor read --------------------------------------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"d8000000-0000-4000-8000-000000000002"}', true);
select pg_temp.expect_sqlstate(
  $q$insert into storage.objects (bucket_id, name, owner)
     values ('ticket-attachments', 'd9000000-0000-4000-8000-000000000001/da000000-0000-4000-8000-000000000009-intrude.pdf', auth.uid())$q$,
  '42501', 'another student cannot upload to the request');
select pg_temp.expect_sqlstate(
  $q$insert into storage.objects (bucket_id, name, owner)
     values ('ticket-attachments', 'not-a-ticket/da000000-0000-4000-8000-000000000009-file.pdf', auth.uid())$q$,
  '42501', 'uploads outside a request folder are refused without errors from bad ids');
select pg_temp.assert_true(
  (select count(*) = 0 from storage.objects where bucket_id = 'ticket-attachments')
  and (select count(*) = 0 from public.ticket_attachments),
  'another student cannot see the files');

-- Staff can read the file -----------------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"d8000000-0000-4000-8000-000000000003"}', true);
select pg_temp.assert_true(
  (select count(*) = 1 from storage.objects where bucket_id = 'ticket-attachments'),
  'staff can read the files of a request');
reset role;
select pg_temp.expect_sqlstate($q$delete from public.ticket_attachments$q$, '42501', 'attachment records are never deleted');

rollback;
