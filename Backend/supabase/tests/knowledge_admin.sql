-- ISOLATED DATABASE ONLY. Requires migrations through 202611280011_knowledge_admin.sql.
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
  (select count(*) >= 35 from public.knowledge_documents),
  'the generated knowledge pack is seeded');
select pg_temp.assert_true(
  not exists (select 1 from public.knowledge_documents where source_type = 'provisional_reference' and status = 'approved'),
  'no seeded provisional reference is marked approved');

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
insert into auth.users (id, email, raw_user_meta_data)
select ('e9000000-0000-4000-8000-' || lpad(to_hex(n), 12, '0'))::uuid,
       'kbadmin-' || n || '@neu.edu.ph', jsonb_build_object('display_name', 'KB admin fixture ' || n)
from generate_series(1, 2) n;
update public.users_account_registry set verification_status = 'verified'
  where id::text like 'e9000000-0000-4000-8000-%';
update public.users_account_registry
set role = (jsonb_populate_record(null::public.users_account_registry, jsonb_build_object('role', case
  when id = 'e9000000-0000-4000-8000-000000000001' then 'super_admin' else 'staff' end))).role
where id::text like 'e9000000-0000-4000-8000-%';

set local role service_role;
select pg_temp.expect_sqlstate(
  $q$select public.admin_save_knowledge_document('e9000000-0000-4000-8000-000000000002', null, null, 'Staff draft',
     'office', 'official_memo', '', repeat('Body text long enough. ', 3), '{}', array['student']::text[], null)$q$,
  '42501', 'only super administrators manage knowledge');
create temporary table saved on commit drop as
select public.admin_save_knowledge_document('e9000000-0000-4000-8000-000000000001', null, null, 'CAS Memo 12: Advising week',
  'advising', 'official_memo', 'Advising week schedule.', repeat('Advising week runs from Monday to Friday. ', 3),
  array['advising week'], array['student']::text[], 'Memo signed by the dean') as result;
select pg_temp.assert_true((
  select result ->> 'status' = 'draft' and result ->> 'slug' = 'cas-memo-12-advising-week' from saved
), 'new documents start as drafts with a slug from the title');
select pg_temp.expect_sqlstate(
  $q$select public.admin_set_knowledge_status('e9000000-0000-4000-8000-000000000001', (select (result ->> 'id')::uuid from saved), 'provisional')$q$,
  '22023', 'official sources are approved, never provisional');
select public.admin_set_knowledge_status('e9000000-0000-4000-8000-000000000001', (result ->> 'id')::uuid, 'approved') from saved;
reset role;
select pg_temp.assert_true((
  select status = 'approved' and approved_by = 'e9000000-0000-4000-8000-000000000001' and approved_at is not null
  from public.knowledge_documents where id = (select (result ->> 'id')::uuid from saved)
), 'approval records who approved and when');

set local role service_role;
select public.admin_save_knowledge_document('e9000000-0000-4000-8000-000000000001', (result ->> 'id')::uuid, null,
  'CAS Memo 12: Advising week', 'advising', 'official_memo', 'Advising week schedule.',
  repeat('Advising week moves to the following Monday. ', 3), array['advising week'], array['student']::text[],
  'Memo signed by the dean') from saved;
reset role;
select pg_temp.assert_true((
  select status = 'draft' and approved_by is null and version = 2
  from public.knowledge_documents where id = (select (result ->> 'id')::uuid from saved)
), 'editing an approved official source returns it to draft for re-approval');
select pg_temp.assert_true((
  select count(*) >= 3 and bool_and(actor_id = 'e9000000-0000-4000-8000-000000000001')
  from public.audit_events where entity_type = 'knowledge_document' and entity_id = (select result ->> 'id' from saved)
), 'every knowledge change is audited to the administrator');

rollback;
