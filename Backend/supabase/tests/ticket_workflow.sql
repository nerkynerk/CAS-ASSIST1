-- ISOLATED DATABASE ONLY. Requires migrations through 202611280001_ticket_workflow.sql.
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

-- Privileges -----------------------------------------------------------------
select pg_temp.assert_true((
  select bool_and(has_function_privilege('authenticated', signature, 'EXECUTE')
    and not has_function_privilege('anon', signature, 'EXECUTE'))
  from unnest(array[
    'public.create_advising_ticket(text,text,uuid)', 'public.start_ticket_evaluation(uuid)',
    'public.request_ticket_information(uuid,text)', 'public.reply_to_ticket(uuid,text)',
    'public.post_ticket_message(uuid,text)', 'public.resolve_advising_ticket(uuid,text)',
    'public.assign_advising_ticket(uuid,uuid,text)', 'public.set_advising_ticket_flag(uuid,boolean)',
    'public.staff_ticket_queue(text,text,text,boolean,text,text,integer,integer)',
    'public.list_ticket_assignees()'
  ]) signature
), 'workflow functions are callable by signed-in users only');
select pg_temp.assert_true(
  not has_function_privilege('authenticated', 'public.escalate_ai_query_to_ticket(uuid,uuid,text,text)', 'EXECUTE')
  and has_function_privilege('service_role', 'public.escalate_ai_query_to_ticket(uuid,uuid,text,text)', 'EXECUTE'),
  'AI escalation stays backend-only');
select pg_temp.assert_true(
  not has_table_privilege('authenticated', 'public.ticket_messages', 'INSERT,UPDATE,DELETE')
  and not has_table_privilege('authenticated', 'public.ticket_status_history', 'INSERT,UPDATE,DELETE')
  and not has_table_privilege('authenticated', 'public.ticket_internal_notes', 'UPDATE,DELETE'),
  'messages and history have no direct client writes; notes cannot be edited');
select pg_temp.assert_true(
  not has_schema_privilege('authenticated', 'cas_internal', 'USAGE')
  and not has_schema_privilege('service_role', 'cas_internal', 'USAGE'),
  'internal helpers are not reachable by API roles');

-- Fixtures (synthetic) -------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
insert into auth.users (id, email, raw_user_meta_data)
select ('c1000000-0000-4000-8000-' || lpad(to_hex(n), 12, '0'))::uuid,
       'ticket-workflow-' || n || '@neu.edu.ph', jsonb_build_object('display_name', 'Workflow fixture ' || n)
from generate_series(1, 7) n;
update public.users_account_registry set verification_status = 'verified'
  where id::text like 'c1000000-0000-4000-8000-%' and id <> 'c1000000-0000-4000-8000-000000000007';
update public.users_account_registry
set role = (jsonb_populate_record(null::public.users_account_registry, jsonb_build_object('role', case
  when id in ('c1000000-0000-4000-8000-000000000003', 'c1000000-0000-4000-8000-000000000004') then 'staff'
  when id = 'c1000000-0000-4000-8000-000000000005' then 'faculty'
  when id = 'c1000000-0000-4000-8000-000000000006' then 'super_admin'
  else 'student' end))).role
where id::text like 'c1000000-0000-4000-8000-%';
insert into public.cas_programs (code, name, is_active) values ('TICKET-SYNTHETIC', 'Synthetic test program only', true);
insert into public.student_program_memberships (student_id, program_code, year_level)
values ('c1000000-0000-4000-8000-000000000001', 'TICKET-SYNTHETIC', 2),
       ('c1000000-0000-4000-8000-000000000002', 'TICKET-SYNTHETIC', 3);
-- An older ticket by student B (owner insert keeps its own values).
insert into public.advising_ticket_pipeline (id, student_id, category, description, created_at)
values ('c2000000-0000-4000-8000-0000000000b1', 'c1000000-0000-4000-8000-000000000002', 'grades',
        'Older synthetic request from student B', now() - interval '3 days');
insert into public.ai_query_logs (id, student_id, query_text, outcome)
values ('c5000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000001', 'Synthetic escalated question', 'low_confidence');

-- Student A: direct insert cannot choose server-owned columns ----------------
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c1000000-0000-4000-8000-000000000001"}', true);
insert into public.advising_ticket_pipeline
  (id, student_id, category, description, status, priority, flagged, assigned_to, public_note, created_at, resolved_at, origin, reference_no)
values ('c2000000-0000-4000-8000-000000000001', auth.uid(), 'academic_advising',
        '  I failed MATH 101 and need advising on next semester.  ', 'resolved', 'urgent', true,
        'c1000000-0000-4000-8000-000000000003', 'Message from CAS staff: approved', '2020-01-01', now(), 'ai_escalation', 1);
select pg_temp.assert_true((
  select status = 'submitted' and priority = 'normal' and not flagged and assigned_to is null
    and public_note is null and resolved_at is null and origin = 'student_form'
    and created_at = now() and reference_no <> 1
    and description = 'I failed MATH 101 and need advising on next semester.'
  from public.advising_ticket_pipeline where id = 'c2000000-0000-4000-8000-000000000001'
), 'forged queue position, status, staff note and assignment are replaced by server values');
select pg_temp.expect_sqlstate(
  $q$insert into public.advising_ticket_pipeline (student_id, category, description) values (auth.uid(), 'made_up', 'A valid length description')$q$,
  '22023', 'unknown request types are rejected');
select pg_temp.expect_sqlstate(
  $q$insert into public.advising_ticket_pipeline (student_id, category, description) values ('c1000000-0000-4000-8000-000000000002', 'grades', 'Filing for someone else')$q$,
  '42501', 'a student cannot file a request for another student');

-- Idempotent creation
select pg_temp.assert_true(
  (public.create_advising_ticket('grades', 'Please verify my PE grade from last term.', 'c9000000-0000-4000-8000-000000000001') ->> 'duplicate') = 'false',
  'first creation succeeds');
select pg_temp.assert_true(
  (public.create_advising_ticket('grades', 'Please verify my PE grade from last term.', 'c9000000-0000-4000-8000-000000000001') ->> 'duplicate') = 'true',
  'a retried creation returns the same request');
select pg_temp.assert_true(
  (select count(*) = 1 from public.advising_ticket_pipeline where idempotency_key = 'c9000000-0000-4000-8000-000000000001'),
  'retries never create duplicates');
select pg_temp.expect_sqlstate(
  $q$select public.create_advising_ticket('grades', 'too short', 'c9000000-0000-4000-8000-000000000002')$q$,
  '22023', 'descriptions shorter than 10 characters are rejected');
select pg_temp.expect_sqlstate(
  $q$select public.start_ticket_evaluation('c2000000-0000-4000-8000-000000000001')$q$,
  '42501', 'students cannot use staff actions');

-- Staff S processes the request ----------------------------------------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c1000000-0000-4000-8000-000000000003"}', true);
select pg_temp.assert_true(
  (public.staff_ticket_queue(null, null, 'all', false, null, 'oldest', 25, 0) -> 'items' -> 0 ->> 'id') = 'c2000000-0000-4000-8000-0000000000b1',
  'the queue serves the oldest request first');
select pg_temp.assert_true((
  select (public.staff_ticket_queue(null, null, 'all', false, 'REQ-' || reference_no, 'oldest', 25, 0) ->> 'total')::int = 1
  from public.advising_ticket_pipeline where id = 'c2000000-0000-4000-8000-000000000001'
), 'staff can find a request by its reference number');
select public.start_ticket_evaluation('c2000000-0000-4000-8000-000000000001');
select pg_temp.assert_true((
  select status = 'under_evaluation' and assigned_to = 'c1000000-0000-4000-8000-000000000003'
  from public.advising_ticket_pipeline where id = 'c2000000-0000-4000-8000-000000000001'
), 'opening a request assigns it to the staff member');
select public.request_ticket_information('c2000000-0000-4000-8000-000000000001', 'Please send your curriculum checklist so we can review your back subjects.');
select pg_temp.assert_true((
  select t.status = 'action_required' and m.kind = 'info_request' and m.author_role = 'staff'
  from public.advising_ticket_pipeline t join public.ticket_messages m on m.ticket_id = t.id
  where t.id = 'c2000000-0000-4000-8000-000000000001'
), 'requesting information sets Action Required with a visible message');
select pg_temp.expect_sqlstate(
  $q$select public.request_ticket_information('c2000000-0000-4000-8000-000000000001', 'A second request while waiting on the student.')$q$,
  '55000', 'information cannot be requested twice while waiting on the student');
select pg_temp.expect_sqlstate(
  $q$select public.resolve_advising_ticket('c2000000-0000-4000-8000-000000000001', 'ok')$q$,
  '22023', 'a resolution needs an official response of at least 10 characters');
select pg_temp.expect_sqlstate(
  $q$select public.assign_advising_ticket('c2000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000005')$q$,
  '22023', 'requests can only be assigned to CAS staff');
select public.assign_advising_ticket('c2000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000004', 'Handles grade concerns');
select pg_temp.assert_true((
  select count(*) = 1 from public.ticket_routing_history
  where ticket_id = 'c2000000-0000-4000-8000-000000000001'
    and from_assignee = 'c1000000-0000-4000-8000-000000000003'
    and to_assignee = 'c1000000-0000-4000-8000-000000000004'
    and changed_by = 'c1000000-0000-4000-8000-000000000003'
), 'reassignment is recorded in the routing history');
insert into public.ticket_internal_notes (ticket_id, author_id, note, created_at)
values ('c2000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000004', '  Check the 2nd year prerequisites.  ', '2020-01-01');
select pg_temp.assert_true((
  select author_id = 'c1000000-0000-4000-8000-000000000003' and created_at = now() and note = 'Check the 2nd year prerequisites.'
  from public.ticket_internal_notes where ticket_id = 'c2000000-0000-4000-8000-000000000001'
), 'internal notes are attributed to their real author and time');
select pg_temp.expect_sqlstate(
  $q$update public.ticket_internal_notes set note = 'rewritten' where ticket_id = 'c2000000-0000-4000-8000-000000000001'$q$,
  '42501', 'internal notes cannot be edited');
select pg_temp.expect_sqlstate(
  $q$update public.ticket_messages set body = 'rewritten'$q$,
  '42501', 'staff cannot rewrite messages');

-- Student B cannot see or answer student A's request -------------------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c1000000-0000-4000-8000-000000000002"}', true);
select pg_temp.assert_true(
  (select count(*) = 0 from public.ticket_messages where ticket_id = 'c2000000-0000-4000-8000-000000000001'),
  'another student cannot read the thread');
select pg_temp.expect_sqlstate(
  $q$select public.reply_to_ticket('c2000000-0000-4000-8000-000000000001', 'Not my request')$q$,
  'P0002', 'another student cannot reply');

-- Student A replies ------------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c1000000-0000-4000-8000-000000000001"}', true);
select public.reply_to_ticket('c2000000-0000-4000-8000-000000000001', 'Uploaded my checklist. My back subjects are MATH 101 and PHYS 101.');
select pg_temp.assert_true((
  select status = 'under_evaluation' from public.advising_ticket_pipeline where id = 'c2000000-0000-4000-8000-000000000001'
), 'a reply to Action Required returns the request to Under Evaluation');
select pg_temp.assert_true(
  (select count(*) = 2 from public.ticket_messages where ticket_id = 'c2000000-0000-4000-8000-000000000001'),
  'the owner sees the whole thread');

-- Staff T resolves -------------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c1000000-0000-4000-8000-000000000004"}', true);
select public.resolve_advising_ticket('c2000000-0000-4000-8000-000000000001', 'You may enroll in MATH 102 after completing MATH 101 this term.');
select pg_temp.assert_true((
  select array_agg(status order by entered_at, id) = array['submitted', 'under_evaluation', 'action_required', 'under_evaluation', 'resolved']
    and count(*) filter (where left_at is null) = 1
  from public.ticket_status_history where ticket_id = 'c2000000-0000-4000-8000-000000000001'
), 'the status history records every interval with one open status');
select pg_temp.assert_true((
  select resolved_at is not null from public.advising_ticket_pipeline where id = 'c2000000-0000-4000-8000-000000000001'
), 'resolution time is stamped');

select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c1000000-0000-4000-8000-000000000001"}', true);
select pg_temp.expect_sqlstate(
  $q$select public.reply_to_ticket('c2000000-0000-4000-8000-000000000001', 'One more thing')$q$,
  '55000', 'resolved requests take no new replies');

-- The earlier transition RPC still works for clients that are not updated yet.
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c1000000-0000-4000-8000-000000000003"}', true);
select public.transition_advising_ticket_status('c2000000-0000-4000-8000-0000000000b1', 'under_evaluation');
select pg_temp.assert_true((
  select count(*) = 2 from public.ticket_status_history where ticket_id = 'c2000000-0000-4000-8000-0000000000b1'
), 'legacy transitions are tracked in the status history');
reset role;

-- AI escalation is idempotent and attributed ------------------------------------
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select pg_temp.assert_true(
  (public.escalate_ai_query_to_ticket('c1000000-0000-4000-8000-000000000001', 'c5000000-0000-4000-8000-000000000001',
    'academic_advising', 'Question: can I take MATH 102? The assistant could not answer.') ->> 'duplicate') = 'false',
  'first escalation creates a request');
select pg_temp.assert_true(
  (public.escalate_ai_query_to_ticket('c1000000-0000-4000-8000-000000000001', 'c5000000-0000-4000-8000-000000000001',
    'academic_advising', 'Question: can I take MATH 102? The assistant could not answer.') ->> 'duplicate') = 'true',
  'repeating an escalation returns the existing request');
reset role;
select pg_temp.assert_true((
  select t.origin = 'ai_escalation' and a.actor_id = 'c1000000-0000-4000-8000-000000000001'
  from public.ai_query_logs q
  join public.advising_ticket_pipeline t on t.id = q.escalated_ticket_id
  join public.ticket_audit_logs a on a.ticket_id = t.id and a.action = 'insert'
  where q.id = 'c5000000-0000-4000-8000-000000000001'
), 'escalated requests are audited to the student');

-- Records stay append-only even for the owner ----------------------------------
select pg_temp.expect_sqlstate(
  $q$update public.ticket_status_history set status = 'resolved' where ticket_id = 'c2000000-0000-4000-8000-0000000000b1'$q$,
  '42501', 'status history cannot be rewritten');
select pg_temp.expect_sqlstate(
  $q$delete from public.ticket_messages$q$,
  '42501', 'messages cannot be deleted');

rollback;
