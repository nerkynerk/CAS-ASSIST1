-- ISOLATED DATABASE ONLY. Requires migrations through 202611280007_queue_model.sql.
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

-- Office calendar: Mon-Fri 08:00-17:00 Asia/Manila with a 12:00-13:00 break.
-- 2026-11-23 is a Monday.
select pg_temp.assert_true(
  public.cas_office_minutes('2026-11-23 08:00+08', '2026-11-23 17:00+08') = 480,
  'a full office day is eight hours of office time');
select pg_temp.assert_true(
  public.cas_office_minutes('2026-11-23 11:30+08', '2026-11-23 13:30+08') = 60,
  'the noon break is not counted');
select pg_temp.assert_true(
  public.cas_office_minutes('2026-11-27 16:00+08', '2026-11-30 09:00+08') = 120,
  'a weekend contributes no office time (Friday 16:00 to Monday 09:00 is two hours)');
select pg_temp.assert_true(
  public.cas_office_minutes('2026-11-23 18:00+08', '2026-11-23 20:00+08') = 0,
  'after-hours time is not office time');
select pg_temp.assert_true(
  public.cas_office_minutes('2026-11-23 10:00+08', '2026-11-23 09:00+08') = 0,
  'a reversed interval is zero');

-- Fixtures: a student with a waiting request behind two older ones, and a
-- resolved request with a known history.
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
insert into auth.users (id, email, raw_user_meta_data)
select ('c7000000-0000-4000-8000-' || lpad(to_hex(n), 12, '0'))::uuid,
       'queue-' || n || '@neu.edu.ph', jsonb_build_object('display_name', 'Queue fixture ' || n)
from generate_series(1, 2) n;
insert into public.advising_ticket_pipeline (id, student_id, category, description, created_at)
values ('c8000000-0000-4000-8000-000000000001', 'c7000000-0000-4000-8000-000000000002', 'grades', 'Older waiting request one', now() - interval '3 days'),
       ('c8000000-0000-4000-8000-000000000002', 'c7000000-0000-4000-8000-000000000002', 'grades', 'Older waiting request two', now() - interval '2 days'),
       ('c8000000-0000-4000-8000-000000000003', 'c7000000-0000-4000-8000-000000000001', 'grades', 'My waiting request', now() - interval '1 day'),
       ('c8000000-0000-4000-8000-000000000004', 'c7000000-0000-4000-8000-000000000002', 'academic_advising', 'Resolved request', now() - interval '10 days');
-- Give the resolved request a precise history: one office hour under evaluation.
-- History is append-only, so the fixture briefly lifts that guard as the owner.
alter table public.ticket_status_history disable trigger ticket_status_history_protect;
update public.ticket_status_history set left_at = '2026-11-23 09:00+08', entered_at = '2026-11-23 08:00+08'
  where ticket_id = 'c8000000-0000-4000-8000-000000000004';
alter table public.ticket_status_history enable trigger ticket_status_history_protect;
insert into public.ticket_status_history (ticket_id, status, entered_at, left_at)
values ('c8000000-0000-4000-8000-000000000004', 'under_evaluation', '2026-11-23 09:00+08', '2026-11-23 10:00+08'),
       ('c8000000-0000-4000-8000-000000000004', 'resolved', '2026-11-23 10:00+08', null);
alter table public.advising_ticket_pipeline disable trigger advising_ticket_transition;
alter table public.advising_ticket_pipeline disable trigger advising_ticket_status_history;
update public.advising_ticket_pipeline set status = 'resolved', resolved_at = now() - interval '1 day'
  where id = 'c8000000-0000-4000-8000-000000000004';
alter table public.advising_ticket_pipeline enable trigger advising_ticket_transition;
alter table public.advising_ticket_pipeline enable trigger advising_ticket_status_history;

select pg_temp.assert_true(
  not has_function_privilege('authenticated', 'public.get_queue_model_inputs(uuid,integer,text)', 'EXECUTE')
  and has_function_privilege('service_role', 'public.get_queue_model_inputs(uuid,integer,text)', 'EXECUTE'),
  'queue inputs are computed only for the backend');
select pg_temp.assert_true((
  select (r -> 'student' ->> 'position')::int = 3
    and (r -> 'counts' ->> 'submitted')::int = 3
    and (r ->> 'arrivals')::int = 4
    and (r ->> 'resolved')::int = 1
    and r -> 'serviceMinutes' = '[60]'::jsonb
  from (select public.get_queue_model_inputs('c7000000-0000-4000-8000-000000000001', 30, null) as r) inputs
), 'the student is third in line and service time counts only office time under evaluation');
select pg_temp.assert_true((
  select (r -> 'counts' ->> 'submitted')::int = 0 and jsonb_typeof(r -> 'student') = 'null'
  from (select public.get_queue_model_inputs(null, 30, 'academic_advising') as r) inputs
), 'inputs can be scoped to one request type');

rollback;
