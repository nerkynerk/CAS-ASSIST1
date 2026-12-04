-- ISOLATED DATABASE ONLY. Requires migrations through 202611280006_knowledge_base.sql.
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
  not has_table_privilege('authenticated', 'public.knowledge_documents', 'INSERT,UPDATE,DELETE')
  and not has_table_privilege('authenticated', 'public.knowledge_chunks', 'SELECT,INSERT,UPDATE,DELETE')
  and not has_function_privilege('authenticated', 'public.consume_rate_limit(text,text,integer,integer)', 'EXECUTE'),
  'knowledge is written and retrieved only by the backend');

-- Fixtures ----------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
insert into auth.users (id, email, raw_user_meta_data)
select ('b7000000-0000-4000-8000-' || lpad(to_hex(n), 12, '0'))::uuid,
       'knowledge-' || n || '@neu.edu.ph', jsonb_build_object('display_name', 'Knowledge fixture ' || n)
from generate_series(1, 3) n;
update public.users_account_registry set verification_status = 'verified'
  where id::text like 'b7000000-0000-4000-8000-%';
update public.users_account_registry
set role = (jsonb_populate_record(null::public.users_account_registry, jsonb_build_object('role', case
  when id = 'b7000000-0000-4000-8000-000000000002' then 'staff'
  when id = 'b7000000-0000-4000-8000-000000000003' then 'super_admin'
  else 'student' end))).role
where id::text like 'b7000000-0000-4000-8000-%';
insert into public.cas_programs (code, name, is_active) values ('KB-SYNTHETIC', 'Synthetic test program only', true);
insert into public.student_program_memberships (student_id, program_code, year_level)
values ('b7000000-0000-4000-8000-000000000001', 'KB-SYNTHETIC', 1);

insert into public.knowledge_documents (id, slug, title, category, source_type, status, body, audience_roles)
values
  ('b8000000-0000-4000-8000-000000000001', 'kb-test-provisional', 'Office hours guidance', 'office',
   'provisional_reference', 'provisional', repeat('Most college offices open on weekdays. ', 3), array['student']::text[]),
  ('b8000000-0000-4000-8000-000000000002', 'kb-test-draft', 'Draft memo', 'office',
   'official_memo', 'draft', repeat('A draft memo that is not ready. ', 3), array['student']::text[]),
  ('b8000000-0000-4000-8000-000000000003', 'kb-test-guide', 'Using CAS Assist', 'app',
   'app_guide', 'approved', repeat('Open My requests to submit a request. ', 3), array['student', 'staff']::text[]);
select pg_temp.expect_sqlstate(
  $q$insert into public.knowledge_documents (slug, title, category, source_type, status, body)
     values ('kb-test-bad', 'Provisional as approved', 'office', 'provisional_reference', 'approved', repeat('Not allowed here. ', 4))$q$,
  '23514', 'provisional reference material can never be marked approved CAS policy');
select pg_temp.expect_sqlstate(
  $q$insert into public.knowledge_documents (slug, title, category, source_type, status, body)
     values ('kb-test-unsigned', 'Unsigned handbook', 'office', 'official_handbook', 'approved', repeat('Needs an approver. ', 4))$q$,
  '23514', 'official sources need a named approver to be approved');

-- Versioning ------------------------------------------------------------------------------
update public.knowledge_documents set body = repeat('Most college offices open from 8 AM to 5 PM. ', 2),
  updated_by = 'b7000000-0000-4000-8000-000000000003'
  where id = 'b8000000-0000-4000-8000-000000000001';
update public.knowledge_documents set status = 'archived' where id = 'b8000000-0000-4000-8000-000000000002';
select pg_temp.assert_true((
  select version = 2 from public.knowledge_documents where id = 'b8000000-0000-4000-8000-000000000001'
) and (
  select version = 1 from public.knowledge_documents where id = 'b8000000-0000-4000-8000-000000000002'
), 'content edits bump the version; status changes do not');
select pg_temp.assert_true((
  select count(*) = 2 and max(version) = 2 and bool_or(changed_by = 'b7000000-0000-4000-8000-000000000003')
  from public.knowledge_document_versions where document_id = 'b8000000-0000-4000-8000-000000000001'
), 'every change is kept in the version history with its author');
select pg_temp.expect_sqlstate($q$delete from public.knowledge_document_versions$q$, '42501', 'version history cannot be deleted');

-- Who can read what ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"b7000000-0000-4000-8000-000000000001"}', true);
select pg_temp.assert_true((
  select array_agg(slug order by slug) = array['kb-test-guide', 'kb-test-provisional']
  from public.knowledge_documents where slug like 'kb-test-%'
), 'students read provisional and approved documents for their role, never drafts or archives');
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"b7000000-0000-4000-8000-000000000002"}', true);
select pg_temp.assert_true((
  select array_agg(slug) = array['kb-test-guide'] from public.knowledge_documents where slug like 'kb-test-%'
), 'documents are limited to their audience roles');
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"b7000000-0000-4000-8000-000000000003"}', true);
select pg_temp.assert_true((
  select count(*) = 3 from public.knowledge_documents where slug like 'kb-test-%'
), 'super administrators see every document, including drafts and archives');
reset role;

-- Feedback semantics ------------------------------------------------------------------------------
insert into public.ai_query_logs (id, student_id, query_text, outcome) values
  ('b9000000-0000-4000-8000-000000000001', 'b7000000-0000-4000-8000-000000000001', 'Answered question', 'answered'),
  ('b9000000-0000-4000-8000-000000000002', 'b7000000-0000-4000-8000-000000000001', 'Unanswered question', 'low_confidence');
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select pg_temp.assert_true(
  public.record_ai_feedback('b7000000-0000-4000-8000-000000000001', 'b9000000-0000-4000-8000-000000000001', true) ->> 'outcome' = 'deflected',
  'a confirmed helpful answer becomes a deflection');
select pg_temp.assert_true(
  public.record_ai_feedback('b7000000-0000-4000-8000-000000000001', 'b9000000-0000-4000-8000-000000000002', true) ->> 'outcome' = 'low_confidence',
  'saying an abstention helped never counts as a deflection');
select pg_temp.expect_sqlstate(
  $q$select public.record_ai_feedback('b7000000-0000-4000-8000-000000000002', 'b9000000-0000-4000-8000-000000000001', false)$q$,
  'P0002', 'people can only give feedback on their own questions');

-- Shared rate limit ----------------------------------------------------------------------------------
select public.consume_rate_limit('ai_query', 'subject-1', 2, 600);
select public.consume_rate_limit('ai_query', 'subject-1', 2, 600);
select pg_temp.assert_true(
  (public.consume_rate_limit('ai_query', 'subject-1', 2, 600) ->> 'allowed')::boolean = false
  and (public.consume_rate_limit('ai_query', 'subject-2', 2, 600) ->> 'allowed')::boolean,
  'the limit applies per subject within a window');

rollback;
