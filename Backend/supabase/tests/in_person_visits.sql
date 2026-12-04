-- ISOLATED DATABASE ONLY. Requires migrations through 202612030002_in_person_visits.sql.
-- All data is synthetic. Everything rolls back.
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

select pg_temp.assert_true((
  select bool_and(has_function_privilege('authenticated', signature, 'EXECUTE')
    and not has_function_privilege('anon', signature, 'EXECUTE'))
  from unnest(array['public.staff_queue_visit(uuid,smallint)', 'public.staff_call_next_visit(smallint,uuid)',
    'public.acknowledge_visit_call(uuid)', 'public.staff_update_visit(uuid,text)',
    'public.staff_desk_queue(smallint)', 'public.my_open_visits(uuid)']) signature
) and not has_table_privilege('authenticated', 'public.advising_visits', 'INSERT,UPDATE,DELETE'),
'visit functions are for signed-in users only, and visits have no direct client writes');

-- Fixtures: students A (1) and B (2), staff S (3) and T (4) ---------------------------------------------
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
insert into auth.users (id, email, raw_user_meta_data)
select ('c7000000-0000-4000-8000-' || lpad(to_hex(n), 12, '0'))::uuid, 'visit-' || n || '@neu.edu.ph',
       jsonb_build_object('display_name', 'Visit fixture ' || n)
from generate_series(1, 4) n;
update public.users_account_registry set verification_status = 'verified' where id::text like 'c7000000-0000-4000-8000-%';
update public.users_account_registry
set role = (jsonb_populate_record(null::public.users_account_registry, jsonb_build_object('role',
  case when id in ('c7000000-0000-4000-8000-000000000003', 'c7000000-0000-4000-8000-000000000004') then 'staff' else 'student' end))).role
where id::text like 'c7000000-0000-4000-8000-%';
insert into public.cas_programs (code, name, is_active) values ('VISIT-SYN', 'Synthetic visit program', true);
insert into public.student_program_memberships (student_id, program_code, year_level)
values ('c7000000-0000-4000-8000-000000000001', 'VISIT-SYN', 2), ('c7000000-0000-4000-8000-000000000002', 'VISIT-SYN', 2);
insert into public.advising_ticket_pipeline (id, student_id, category, description, created_at) values
  ('c7100000-0000-4000-8000-0000000000a1', 'c7000000-0000-4000-8000-000000000001', 'grades', 'Synthetic request A needing a visit', now() - interval '2 hours'),
  ('c7100000-0000-4000-8000-0000000000b1', 'c7000000-0000-4000-8000-000000000002', 'grades', 'Synthetic request B needing a visit', now() - interval '1 hour'),
  ('c7100000-0000-4000-8000-0000000000c1', 'c7000000-0000-4000-8000-000000000002', 'grades', 'Synthetic digital-only request', now());
create temporary table outcomes (name text primary key, value jsonb);
grant all on outcomes to authenticated;

-- Student A has push enabled on a phone; student B does not.
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c7000000-0000-4000-8000-000000000001"}', true);
select public.register_device_push_token('ExponentPushToken[visit-synthetic-a]', 'visit-device-a', 'android');
select pg_temp.expect_sqlstate($q$select public.staff_queue_visit('c7100000-0000-4000-8000-0000000000a1', 1::smallint)$q$,
  '42501', 'a student cannot put requests in the desk line');
select pg_temp.expect_sqlstate($q$select public.staff_call_next_visit(1::smallint, gen_random_uuid())$q$,
  '42501', 'a student cannot call the next student');

-- Staff S queues A then B at Desk 1 -------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c7000000-0000-4000-8000-000000000003"}', true);
select public.staff_queue_visit('c7100000-0000-4000-8000-0000000000a1', 1::smallint);
select public.staff_queue_visit('c7100000-0000-4000-8000-0000000000b1', 1::smallint);
select public.staff_queue_visit('c7100000-0000-4000-8000-0000000000b1', 1::smallint);
select pg_temp.assert_true(
  (select count(*) = 2 from public.advising_visits)
  and (select jsonb_array_length(public.staff_desk_queue(1::smallint) -> 'waiting') = 2)
  and (select status = 'submitted' from public.advising_ticket_pipeline where id = 'c7100000-0000-4000-8000-0000000000a1'),
  'two students wait at Desk 1, queueing again adds nothing, and the request status is unchanged');
select pg_temp.assert_true(
  (select count(*) = 0 from public.advising_visits where ticket_id = 'c7100000-0000-4000-8000-0000000000c1'),
  'a digital-only request is not in any desk line');
select pg_temp.assert_true(
  (select count(*) = 0 from public.user_notifications where kind = 'visit_call'),
  'being placed in the line does not tell anyone to come to the desk');

-- Call next: one press, then a retry of the same press ----------------------------------------------------------
insert into outcomes select 'call1', public.staff_call_next_visit(1::smallint, 'c7200000-0000-4000-8000-000000000001');
insert into outcomes select 'call1_retry', public.staff_call_next_visit(1::smallint, 'c7200000-0000-4000-8000-000000000001');
select pg_temp.assert_true((
  select o.value -> 'called' ->> 'reference' = cas_internal_label and o.value -> 'called' ->> 'desk_name' = 'CAS Advising Desk 1'
     and o.value -> 'called' ->> 'status' = 'called'
  from outcomes o, (select 'REQ-' || lpad(reference_no::text, 5, '0') as cas_internal_label
                    from public.advising_ticket_pipeline where id = 'c7100000-0000-4000-8000-0000000000a1') r
  where o.name = 'call1'
), 'Call next selects the oldest waiting student and shows staff the reference and desk');
select pg_temp.assert_true(
  (select (value ->> 'repeated')::boolean and value -> 'called' ->> 'ticket_id' = 'c7100000-0000-4000-8000-0000000000a1'
   from outcomes where name = 'call1_retry')
  and (select status = 'waiting' from public.advising_visits where ticket_id = 'c7100000-0000-4000-8000-0000000000b1'),
  'a double click or retry returns the same call and the second student keeps waiting');
select pg_temp.assert_true(
  (select called_by = 'c7000000-0000-4000-8000-000000000003' and desk_id = 1 and called_at is not null
   from public.advising_visits where ticket_id = 'c7100000-0000-4000-8000-0000000000a1'),
  'the call records the staff member, desk and time');

reset role;
select pg_temp.assert_true((select count(*) = 1 from public.user_notifications where kind = 'visit_call'),
  'the call and its retry created exactly one notification event');
select pg_temp.assert_true((
  select n.user_id = 'c7000000-0000-4000-8000-000000000001' and n.push_status = 'pending'
     and n.title = 'REQ-' || lpad(t.reference_no::text, 5, '0') || ' — It''s your turn'
     and n.body = 'Please proceed to the CAS Advising Desk 1 now.'
     and n.link = '/ticket/c7100000-0000-4000-8000-0000000000a1'
     and n.body not like '%Visit fixture%' and n.title not like '%Synthetic%'
  from public.user_notifications n join public.advising_ticket_pipeline t on t.id = 'c7100000-0000-4000-8000-0000000000a1'
  where n.kind = 'visit_call'
), 'one private notification with only the reference and desk is queued for push and opens the request');

-- Push failure and retry never touch the line ------------------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select public.claim_push_notifications(50);
select public.complete_push_notification((select id from public.user_notifications where kind = 'visit_call'),
  jsonb_build_array(jsonb_build_object('channel', 'expo', 'target_id',
    (select id from public.device_push_tokens where device_key = 'visit-device-a'), 'status', 'failed', 'error_code', 'synthetic')));
reset role;
update public.user_notifications set push_status = 'pending' where kind = 'visit_call';
set local role service_role;
select public.claim_push_notifications(50);
reset role;
select pg_temp.assert_true(
  (select count(*) = 1 from public.user_notifications where kind = 'visit_call')
  and (select status = 'waiting' from public.advising_visits where ticket_id = 'c7100000-0000-4000-8000-0000000000b1')
  and (select status = 'called' from public.advising_visits where ticket_id = 'c7100000-0000-4000-8000-0000000000a1'),
  'a failed push and its retry are recorded on the notification and never advance the line');

-- The student sees the instruction in the app regardless of push ------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c7000000-0000-4000-8000-000000000001"}', true);
select pg_temp.assert_true(
  (select jsonb_array_length(v) = 1 and v -> 0 ->> 'status' = 'called' and v -> 0 ->> 'desk_name' = 'CAS Advising Desk 1'
   from (select public.my_open_visits() v) s),
  'the called student can read the desk instruction in the app');
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c7000000-0000-4000-8000-000000000002"}', true);
select pg_temp.assert_true(
  (select v -> 0 ->> 'status' = 'waiting' and (v -> 0 ->> 'position')::int = 1 from (select public.my_open_visits() v) s)
  and (select count(*) = 1 from public.advising_visits),
  'the second student sees they are next in line, not called, and cannot see the other student''s visit');
select pg_temp.expect_sqlstate(
  format($q$select public.acknowledge_visit_call(%L)$q$, (select id from public.advising_visits where ticket_id = 'c7100000-0000-4000-8000-0000000000b1')),
  '55000', 'a waiting student cannot say "I''m here" before being called');

-- "I'm here", then serving and completed ---------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c7000000-0000-4000-8000-000000000001"}', true);
select public.acknowledge_visit_call((select id from public.advising_visits where ticket_id = 'c7100000-0000-4000-8000-0000000000a1'));
select public.acknowledge_visit_call((select id from public.advising_visits where ticket_id = 'c7100000-0000-4000-8000-0000000000a1'));
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c7000000-0000-4000-8000-000000000003"}', true);
select pg_temp.assert_true(
  (select public.staff_desk_queue(1::smallint) -> 'open' -> 0 ->> 'status' = 'arrived'),
  'staff see the student''s acknowledgment');
select pg_temp.expect_sqlstate(
  format($q$select public.staff_update_visit(%L, 'complete')$q$, (select id from public.advising_visits where ticket_id = 'c7100000-0000-4000-8000-0000000000a1')),
  '55000', 'a visit cannot be completed before serving starts');
select public.staff_update_visit((select id from public.advising_visits where ticket_id = 'c7100000-0000-4000-8000-0000000000a1'), 'serve');
select public.staff_update_visit((select id from public.advising_visits where ticket_id = 'c7100000-0000-4000-8000-0000000000a1'), 'complete');
select public.staff_update_visit((select id from public.advising_visits where ticket_id = 'c7100000-0000-4000-8000-0000000000a1'), 'complete');
select pg_temp.assert_true(
  (select status = 'completed' and serving_at is not null and closed_at is not null from public.advising_visits
   where ticket_id = 'c7100000-0000-4000-8000-0000000000a1')
  and (select status = 'submitted' from public.advising_ticket_pipeline where id = 'c7100000-0000-4000-8000-0000000000a1'),
  'the visit is served and completed while the request keeps its own academic status');

-- Two staff calling: each call selects a different student; an empty desk calls nobody -----------------------------
select public.staff_queue_visit('c7100000-0000-4000-8000-0000000000a1', 1::smallint);
insert into outcomes select 'call_s', public.staff_call_next_visit(1::smallint, 'c7200000-0000-4000-8000-000000000002');
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c7000000-0000-4000-8000-000000000004"}', true);
insert into outcomes select 'call_t', public.staff_call_next_visit(1::smallint, 'c7200000-0000-4000-8000-000000000003');
insert into outcomes select 'call_empty', public.staff_call_next_visit(1::smallint, 'c7200000-0000-4000-8000-000000000004');
select pg_temp.assert_true(
  (select value -> 'called' ->> 'ticket_id' = 'c7100000-0000-4000-8000-0000000000b1' from outcomes where name = 'call_s')
  and (select value -> 'called' ->> 'ticket_id' = 'c7100000-0000-4000-8000-0000000000a1' from outcomes where name = 'call_t')
  and (select value -> 'called' = 'null'::jsonb from outcomes where name = 'call_empty')
  and (select count(*) = 0 from public.advising_visits where status = 'waiting'),
  'two staff calls take two different students in order, and calling an empty desk calls nobody');
reset role;
select pg_temp.assert_true(
  (select push_status = 'skipped' from public.user_notifications
   where kind = 'visit_call' and user_id = 'c7000000-0000-4000-8000-000000000002'),
  'a student without push still gets the in-app call; delivery is recorded as skipped');

rollback;
