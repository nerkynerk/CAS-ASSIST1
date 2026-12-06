-- ISOLATED DATABASE ONLY. Requires migrations through 202612040002_queue_estimate_accuracy.sql.
-- All data is synthetic. Everything rolls back.
--
-- The first start estimate a student is shown is kept, and compared with when staff actually opened
-- the request (first Under Evaluation entry), in office minutes.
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
-- Last week's Monday at a Manila office time, so fixtures are recent and on an office day.
create function pg_temp.last_monday(hhmm text)
returns timestamptz language sql stable as $$
  select (date_trunc('week', now() at time zone 'Asia/Manila') - interval '7 days' + hhmm::interval) at time zone 'Asia/Manila'
$$;
do $$ declare temporary_schema text; begin
  select nspname into temporary_schema from pg_namespace where oid = pg_my_temp_schema();
  execute format('grant usage on schema %I to authenticated, anon, service_role', temporary_schema);
end $$;
grant execute on function pg_temp.assert_true(boolean, text), pg_temp.expect_sqlstate(text, text, text),
  pg_temp.last_monday(text) to authenticated, anon, service_role;

select pg_temp.assert_true(
  has_function_privilege('service_role', 'public.record_queue_estimate(uuid,uuid,integer,numeric,timestamptz,integer,jsonb)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.record_queue_estimate(uuid,uuid,integer,numeric,timestamptz,integer,jsonb)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.record_queue_estimate(uuid,uuid,integer,numeric,timestamptz,integer,jsonb)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.get_queue_estimate_accuracy(integer)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.get_queue_estimate_accuracy(integer)', 'EXECUTE')
  and not has_table_privilege('authenticated', 'public.queue_estimate_snapshots', 'SELECT,INSERT,UPDATE,DELETE')
  and not has_table_privilege('anon', 'public.queue_estimate_snapshots', 'SELECT,INSERT,UPDATE,DELETE'),
  'only the operations API records estimates; signed-in users read accuracy through the summary function only');

-- Fixtures: students A (1) and B (2), staff S (3), faculty F (4) -------------------------------------------------
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
insert into auth.users (id, email, raw_user_meta_data)
select ('c9000000-0000-4000-8000-' || lpad(to_hex(n), 12, '0'))::uuid, 'estimate-' || n || '@neu.edu.ph',
       jsonb_build_object('display_name', 'Estimate fixture ' || n)
from generate_series(1, 4) n;
update public.users_account_registry set verification_status = 'verified' where id::text like 'c9000000-0000-4000-8000-%';
update public.users_account_registry
set role = (jsonb_populate_record(null::public.users_account_registry, jsonb_build_object('role',
  case id when 'c9000000-0000-4000-8000-000000000003' then 'staff'
          when 'c9000000-0000-4000-8000-000000000004' then 'faculty' else 'student' end))).role
where id::text like 'c9000000-0000-4000-8000-%';
insert into public.cas_programs (code, name, is_active) values ('EST-SYN', 'Synthetic estimate program', true);
insert into public.student_program_memberships (student_id, program_code, year_level)
select ('c9000000-0000-4000-8000-' || lpad(to_hex(n), 12, '0'))::uuid, 'EST-SYN', 2 from generate_series(1, 2) n;
insert into public.advising_ticket_pipeline (id, student_id, category, description, created_at) values
  ('c9100000-0000-4000-8000-000000000001', 'c9000000-0000-4000-8000-000000000001', 'grades', 'Synthetic request one', pg_temp.last_monday('07:30')),
  ('c9100000-0000-4000-8000-000000000002', 'c9000000-0000-4000-8000-000000000002', 'grades', 'Synthetic request two', pg_temp.last_monday('07:40')),
  ('c9100000-0000-4000-8000-000000000003', 'c9000000-0000-4000-8000-000000000001', 'grades', 'Synthetic request closed without review', pg_temp.last_monday('07:50')),
  ('c9100000-0000-4000-8000-000000000004', 'c9000000-0000-4000-8000-000000000002', 'grades', 'Synthetic request still waiting', pg_temp.last_monday('07:55'));

-- The operations API records what each student was shown --------------------------------------------------------
set local role service_role;
select pg_temp.assert_true(
  public.record_queue_estimate('c9100000-0000-4000-8000-000000000001', 'c9000000-0000-4000-8000-000000000001', 1, 60, pg_temp.last_monday('09:00'), 30, '{"starts": 32}')
  and public.record_queue_estimate('c9100000-0000-4000-8000-000000000002', 'c9000000-0000-4000-8000-000000000002', 2, 90, pg_temp.last_monday('09:30'), 30)
  and public.record_queue_estimate('c9100000-0000-4000-8000-000000000003', 'c9000000-0000-4000-8000-000000000001', 3, 120, pg_temp.last_monday('10:00'), 30)
  and public.record_queue_estimate('c9100000-0000-4000-8000-000000000004', 'c9000000-0000-4000-8000-000000000002', 4, 150, pg_temp.last_monday('10:30'), 30),
  'the first estimate for each waiting request is kept');
select pg_temp.assert_true(
  not public.record_queue_estimate('c9100000-0000-4000-8000-000000000001', 'c9000000-0000-4000-8000-000000000001', 1, 5, pg_temp.last_monday('08:05'), 30)
  and (select expected_start_office_minutes = 60 and basis = '{"starts": 32}'::jsonb
       from public.queue_estimate_snapshots where ticket_id = 'c9100000-0000-4000-8000-000000000001'),
  'a later estimate for the same request does not replace the first one');
select pg_temp.assert_true(
  not public.record_queue_estimate('c9100000-0000-4000-8000-000000000002', 'c9000000-0000-4000-8000-000000000001', 1, 10, pg_temp.last_monday('08:10'), 30)
  and (select count(*) = 4 from public.queue_estimate_snapshots),
  'an estimate is kept only for the student who owns the request');
select pg_temp.expect_sqlstate(
  $q$select public.record_queue_estimate('c9100000-0000-4000-8000-000000000001', 'c9000000-0000-4000-8000-000000000001', 0, 10, now(), 30)$q$,
  '22023', 'an incomplete estimate is refused');
reset role;

-- History: fix the estimate times, then give the requests known outcomes (owner-only fixture changes) -----------
update public.queue_estimate_snapshots set estimated_at = pg_temp.last_monday('08:00') where ticket_id::text like 'c9100000-%';
alter table public.ticket_status_history disable trigger ticket_status_history_protect;
alter table public.advising_ticket_pipeline disable trigger advising_ticket_transition;
alter table public.advising_ticket_pipeline disable trigger advising_ticket_status_history;
-- Request one: opened at 10:00, two office hours after the estimate (estimated 60, actual 120).
-- Request two: opened at 09:00, one office hour after the estimate (estimated 90, actual 60).
update public.ticket_status_history h set left_at = o.opened
from (values ('c9100000-0000-4000-8000-000000000001'::uuid, pg_temp.last_monday('10:00')),
             ('c9100000-0000-4000-8000-000000000002'::uuid, pg_temp.last_monday('09:00'))) o(ticket_id, opened)
where h.ticket_id = o.ticket_id and h.status = 'submitted';
insert into public.ticket_status_history (ticket_id, status, entered_at, left_at) values
  ('c9100000-0000-4000-8000-000000000001', 'under_evaluation', pg_temp.last_monday('10:00'), null),
  ('c9100000-0000-4000-8000-000000000002', 'under_evaluation', pg_temp.last_monday('09:00'), null);
update public.advising_ticket_pipeline set status = 'under_evaluation'
  where id in ('c9100000-0000-4000-8000-000000000001', 'c9100000-0000-4000-8000-000000000002');
-- Request three: resolved straight from Submitted, so it was never opened for review.
update public.ticket_status_history set left_at = pg_temp.last_monday('11:00')
  where ticket_id = 'c9100000-0000-4000-8000-000000000003' and status = 'submitted';
insert into public.ticket_status_history (ticket_id, status, entered_at, left_at)
  values ('c9100000-0000-4000-8000-000000000003', 'resolved', pg_temp.last_monday('11:00'), null);
update public.advising_ticket_pipeline set status = 'resolved', resolved_at = pg_temp.last_monday('11:00')
  where id = 'c9100000-0000-4000-8000-000000000003';
alter table public.ticket_status_history enable trigger ticket_status_history_protect;
alter table public.advising_ticket_pipeline enable trigger advising_ticket_transition;
alter table public.advising_ticket_pipeline enable trigger advising_ticket_status_history;

-- Accuracy -----------------------------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c9000000-0000-4000-8000-000000000003"}', true);
select pg_temp.assert_true((
  select (r ->> 'estimates')::int = 4 and (r ->> 'measured')::int = 2
    and (r ->> 'stillWaiting')::int = 1 and (r ->> 'closedWithoutReview')::int = 1
  from (select public.get_queue_estimate_accuracy(30) as r) a
), 'staff see how many estimates were measured, are still waiting, or closed without review');
select pg_temp.assert_true((
  select (r ->> 'meanAbsoluteErrorMinutes')::numeric = 45 and (r ->> 'medianAbsoluteErrorMinutes')::numeric = 45
    and (r ->> 'meanSignedErrorMinutes')::numeric = 15
    and (r ->> 'meanEstimatedMinutes')::numeric = 75 and (r ->> 'meanActualMinutes')::numeric = 90
  from (select public.get_queue_estimate_accuracy(30) as r) a
), 'errors are in office minutes: |60-120| and |90-60| give a mean absolute error of 45; requests opened 15 minutes later than estimated on average');

select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c9000000-0000-4000-8000-000000000001"}', true);
select pg_temp.expect_sqlstate($q$select public.get_queue_estimate_accuracy(30)$q$, '42501', 'students cannot read estimate accuracy');
select pg_temp.expect_sqlstate($q$select * from public.queue_estimate_snapshots$q$, '42501', 'students cannot read the kept estimates');
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c9000000-0000-4000-8000-000000000004"}', true);
select pg_temp.expect_sqlstate($q$select public.get_queue_estimate_accuracy(30)$q$, '42501', 'faculty cannot read estimate accuracy');
reset role;

rollback;
