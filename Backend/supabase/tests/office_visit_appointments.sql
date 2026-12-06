-- ISOLATED DATABASE ONLY. Requires migrations through 202612040001_office_visit_appointments.sql.
-- All data is synthetic. Everything rolls back.
--
-- Journey: a request -> staff ask for an office visit and offer times -> the student books -> both
-- sides read the same confirmation -> check-in puts the request in the existing desk line -> staff
-- call, serve and resolve with the existing functions. Also: a full time refuses a second student,
-- repeated presses are safe, a failed reschedule keeps the original booking, cancelling releases the
-- place and leaves the request open, and resolving releases an unused booking.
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

-- Office time on a weekday of next week (0 = Monday), so every slot is in the future and on an office day.
create function pg_temp.office_time(day_offset integer, hhmm text)
returns timestamptz language sql stable as $$
  select (date_trunc('week', now() at time zone 'Asia/Manila') + make_interval(days => 7 + day_offset) + hhmm::interval)
    at time zone 'Asia/Manila'
$$;

create temporary table outcomes (name text primary key, value jsonb);
create function pg_temp.v(p_name text) returns jsonb language sql stable as $$ select value from outcomes where name = p_name $$;
create function pg_temp.id(p_name text) returns uuid language sql stable as $$ select (value ->> 'id')::uuid from outcomes where name = p_name $$;

do $$ declare temporary_schema text; begin
  select nspname into temporary_schema from pg_namespace where oid = pg_my_temp_schema();
  execute format('grant usage on schema %I to authenticated, anon, service_role', temporary_schema);
end $$;
grant execute on function pg_temp.assert_true(boolean, text), pg_temp.expect_sqlstate(text, text, text),
  pg_temp.office_time(integer, text), pg_temp.v(text), pg_temp.id(text) to authenticated, anon, service_role;
grant all on outcomes to authenticated;

select pg_temp.assert_true((
  select bool_and(has_function_privilege('authenticated', signature, 'EXECUTE')
    and not has_function_privilege('anon', signature, 'EXECUTE'))
  from unnest(array['public.staff_add_appointment_slot(smallint,timestamptz,integer,integer)',
    'public.staff_list_appointment_slots(integer)', 'public.staff_cancel_appointment_slot(uuid,text)',
    'public.request_office_visit(uuid,text,text,text,uuid[],uuid)', 'public.withdraw_office_visit_request(uuid,text)',
    'public.office_visit_for_ticket(uuid)', 'public.book_office_visit(uuid,uuid,uuid)',
    'public.reschedule_office_visit(uuid,uuid,uuid)', 'public.cancel_office_visit_booking(uuid,text)',
    'public.check_in_office_visit(uuid)', 'public.staff_desk_queue(smallint)']) signature
) and not has_table_privilege('authenticated', 'public.office_visit_appointments', 'INSERT,UPDATE,DELETE')
  and not has_table_privilege('authenticated', 'public.appointment_slots', 'INSERT,UPDATE,DELETE')
  and not has_table_privilege('authenticated', 'public.office_visit_requests', 'INSERT,UPDATE,DELETE'),
'appointment functions are for signed-in users only, and bookings, slots and visit requests have no direct client writes');

-- Fixtures: students A (1), B (2), C (3), staff S (4), faculty F (5) ---------------------------------------------
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
insert into auth.users (id, email, raw_user_meta_data)
select ('c8000000-0000-4000-8000-' || lpad(to_hex(n), 12, '0'))::uuid, 'appointment-' || n || '@neu.edu.ph',
       jsonb_build_object('display_name', 'Appointment fixture ' || n)
from generate_series(1, 5) n;
update public.users_account_registry set verification_status = 'verified' where id::text like 'c8000000-0000-4000-8000-%';
update public.users_account_registry
set role = (jsonb_populate_record(null::public.users_account_registry, jsonb_build_object('role',
  case id when 'c8000000-0000-4000-8000-000000000004' then 'staff'
          when 'c8000000-0000-4000-8000-000000000005' then 'faculty' else 'student' end))).role
where id::text like 'c8000000-0000-4000-8000-%';
insert into public.cas_programs (code, name, is_active) values ('APPT-SYN', 'Synthetic appointment program', true);
insert into public.student_program_memberships (student_id, program_code, year_level)
select ('c8000000-0000-4000-8000-' || lpad(to_hex(n), 12, '0'))::uuid, 'APPT-SYN', 2 from generate_series(1, 3) n;
insert into public.advising_ticket_pipeline (id, student_id, category, description, created_at) values
  ('c8100000-0000-4000-8000-0000000000a1', 'c8000000-0000-4000-8000-000000000001', 'grades', 'Synthetic request A that needs an office visit', now() - interval '3 hours'),
  ('c8100000-0000-4000-8000-0000000000b1', 'c8000000-0000-4000-8000-000000000002', 'grades', 'Synthetic request B that needs an office visit', now() - interval '2 hours'),
  ('c8100000-0000-4000-8000-0000000000c1', 'c8000000-0000-4000-8000-000000000003', 'grades', 'Synthetic request C for withdrawal checks', now() - interval '90 minutes'),
  ('c8100000-0000-4000-8000-0000000000d1', 'c8000000-0000-4000-8000-000000000003', 'grades', 'Synthetic walk-in request W', now() - interval '1 hour');

set local role authenticated;

-- Staff offer bookable times ------------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c8000000-0000-4000-8000-000000000004"}', true);
insert into outcomes select 'slot1', public.staff_add_appointment_slot(1::smallint, pg_temp.office_time(0, '10:00'), 30, 1);
insert into outcomes select 'slot2', public.staff_add_appointment_slot(1::smallint, pg_temp.office_time(0, '10:30'), 30, 2);
insert into outcomes select 'slot3', public.staff_add_appointment_slot(2::smallint, pg_temp.office_time(0, '11:00'), 30, 1);
insert into outcomes select 'slot4', public.staff_add_appointment_slot(1::smallint, pg_temp.office_time(1, '09:00'), 30, 1);
insert into outcomes select 'slot5', public.staff_add_appointment_slot(1::smallint, pg_temp.office_time(1, '14:00'), 30, 1);
insert into outcomes select 'slot1_again', public.staff_add_appointment_slot(1::smallint, pg_temp.office_time(0, '10:00'), 30, 1);
select pg_temp.assert_true(
  pg_temp.id('slot1_again') = pg_temp.id('slot1') and (pg_temp.v('slot1_again') ->> 'existing')::boolean
  and (pg_temp.v('slot2') ->> 'remaining')::int = 2 and pg_temp.v('slot3') ->> 'desk_name' = 'CAS Advising Desk 2'
  and jsonb_array_length(public.staff_list_appointment_slots(30)) = 5,
  'staff add times at a desk with a capacity; adding the same desk and time again returns the existing time');
select pg_temp.expect_sqlstate(format($q$select public.staff_add_appointment_slot(1::smallint, %L, 30, 1)$q$, pg_temp.office_time(0, '12:15')),
  '22023', 'a time during the lunch break is refused');
select pg_temp.expect_sqlstate(format($q$select public.staff_add_appointment_slot(1::smallint, %L, 30, 1)$q$, pg_temp.office_time(5, '10:00')),
  '22023', 'a time on a non-office day is refused');
select pg_temp.expect_sqlstate(format($q$select public.staff_add_appointment_slot(1::smallint, %L, 30, 1)$q$, now() - interval '1 day'),
  '22023', 'a time in the past is refused');
select pg_temp.expect_sqlstate(format($q$select public.staff_add_appointment_slot(1::smallint, %L, 30, 0)$q$, pg_temp.office_time(2, '10:00')),
  '22023', 'a time must hold at least one student');

select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c8000000-0000-4000-8000-000000000001"}', true);
select pg_temp.expect_sqlstate(format($q$select public.staff_add_appointment_slot(1::smallint, %L, 30, 1)$q$, pg_temp.office_time(2, '10:00')),
  '42501', 'a student cannot add visit times');
select pg_temp.assert_true((select count(*) = 0 from public.appointment_slots), 'students cannot read the slot table directly');
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c8000000-0000-4000-8000-000000000005"}', true);
select pg_temp.expect_sqlstate(format($q$select public.staff_add_appointment_slot(1::smallint, %L, 30, 1)$q$, pg_temp.office_time(2, '10:00')),
  '42501', 'faculty cannot add visit times');
select pg_temp.expect_sqlstate(format($q$select public.request_office_visit('c8100000-0000-4000-8000-0000000000a1', 'Synthetic reason long enough', null, 'CAS office', array[%L]::uuid[], gen_random_uuid())$q$, pg_temp.id('slot1')),
  '42501', 'faculty cannot ask a student to visit');

-- Staff request an office visit on request A, offering slot1 and slot2 ------------------------------------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c8000000-0000-4000-8000-000000000004"}', true);
select pg_temp.expect_sqlstate(format($q$select public.request_office_visit('c8100000-0000-4000-8000-0000000000a1', 'short', null, 'CAS office', array[%L]::uuid[], gen_random_uuid())$q$, pg_temp.id('slot1')),
  '22023', 'the reason for the visit is required');
select pg_temp.expect_sqlstate($q$select public.request_office_visit('c8100000-0000-4000-8000-0000000000a1', 'Synthetic reason long enough', null, 'CAS office', '{}'::uuid[], gen_random_uuid())$q$,
  '22023', 'at least one time must be offered');
insert into outcomes select 'request_a', public.request_office_visit('c8100000-0000-4000-8000-0000000000a1',
  'Synthetic: bring the signed form so staff can check it with you.', 'Synthetic signed form and school ID',
  'CAS Office, ground floor', array[pg_temp.id('slot1'), pg_temp.id('slot2')], 'c8200000-0000-4000-8000-000000000001');
insert into outcomes select 'request_a_retry', public.request_office_visit('c8100000-0000-4000-8000-0000000000a1',
  'Synthetic: bring the signed form so staff can check it with you.', 'Synthetic signed form and school ID',
  'CAS Office, ground floor', array[pg_temp.id('slot1'), pg_temp.id('slot2')], 'c8200000-0000-4000-8000-000000000001');
select pg_temp.assert_true(
  (select status = 'action_required' and assigned_to = 'c8000000-0000-4000-8000-000000000004'
   from public.advising_ticket_pipeline where id = 'c8100000-0000-4000-8000-0000000000a1')
  and jsonb_array_length(pg_temp.v('request_a') -> 'slots') = 2
  and (pg_temp.v('request_a_retry') ->> 'repeated')::boolean
  and (select count(*) = 1 from public.ticket_messages where ticket_id = 'c8100000-0000-4000-8000-0000000000a1' and kind = 'visit_request'),
  'requesting a visit moves the request to Action Required, claims it, offers two times, and a retried press adds nothing');
insert into outcomes select 'request_b', public.request_office_visit('c8100000-0000-4000-8000-0000000000b1',
  'Synthetic: staff need to see the original document in person.', null, 'CAS Office, ground floor',
  array[pg_temp.id('slot1'), pg_temp.id('slot3')], gen_random_uuid());

reset role;
select pg_temp.assert_true(
  (select count(*) = 1 from public.user_notifications where user_id = 'c8000000-0000-4000-8000-000000000001' and kind = 'office_visit')
  and (select count(*) = 0 from public.user_notifications where user_id = 'c8000000-0000-4000-8000-000000000001' and kind = 'ticket_update'),
  'the student gets one office-visit notice instead of the generic status notices');
select pg_temp.assert_true(
  (select bool_and(body not like '%Synthetic%' and title not like '%fixture%') from public.user_notifications where kind = 'office_visit'),
  'office-visit notices carry the reference only, never the reason or names');
set local role authenticated;

-- Access: another student sees and books nothing -----------------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c8000000-0000-4000-8000-000000000003"}', true);
select pg_temp.expect_sqlstate($q$select public.office_visit_for_ticket('c8100000-0000-4000-8000-0000000000a1')$q$,
  'P0002', 'another student cannot read the visit on someone else''s request');
select pg_temp.expect_sqlstate(format($q$select public.book_office_visit(%L, %L, gen_random_uuid())$q$, pg_temp.v('request_a') -> 'request' ->> 'id', pg_temp.id('slot1')),
  'P0002', 'another student cannot book on someone else''s request');
select pg_temp.assert_true((select count(*) = 0 from public.office_visit_requests), 'another student cannot list visit requests');

-- Student A reads the request and books slot1 -------------------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c8000000-0000-4000-8000-000000000001"}', true);
select pg_temp.assert_true((
  select v -> 'request' ->> 'reason' like 'Synthetic: bring the signed form%' and v -> 'request' ->> 'bring' = 'Synthetic signed form and school ID'
     and v -> 'request' ->> 'location' = 'CAS Office, ground floor' and jsonb_array_length(v -> 'slots') = 2
     and v -> 'appointment' = 'null'::jsonb
  from (select public.office_visit_for_ticket('c8100000-0000-4000-8000-0000000000a1') v) s),
  'the student sees why, what to bring, where to go and the offered times');
insert into outcomes select 'book_a', public.book_office_visit((pg_temp.v('request_a') -> 'request' ->> 'id')::uuid, pg_temp.id('slot1'), 'c8300000-0000-4000-8000-000000000001');
insert into outcomes select 'book_a_retry', public.book_office_visit((pg_temp.v('request_a') -> 'request' ->> 'id')::uuid, pg_temp.id('slot1'), 'c8300000-0000-4000-8000-000000000001');
insert into outcomes select 'book_a_again', public.book_office_visit((pg_temp.v('request_a') -> 'request' ->> 'id')::uuid, pg_temp.id('slot1'), gen_random_uuid());
select pg_temp.assert_true(
  pg_temp.v('book_a') -> 'appointment' ->> 'status' = 'booked'
  and pg_temp.v('book_a') -> 'appointment' -> 'slot' ->> 'id' = pg_temp.id('slot1')::text
  and (pg_temp.v('book_a_retry') ->> 'repeated')::boolean and (pg_temp.v('book_a_again') ->> 'repeated')::boolean
  and (select count(*) = 1 from public.office_visit_appointments)
  and (select status = 'action_required' from public.advising_ticket_pipeline where id = 'c8100000-0000-4000-8000-0000000000a1'),
  'the student books a time; a retry and a second click with a new key return the same single booking');
select pg_temp.expect_sqlstate(format($q$select public.book_office_visit(%L, %L, gen_random_uuid())$q$, pg_temp.v('request_a') -> 'request' ->> 'id', pg_temp.id('slot2')),
  '55000', 'a student with a booking must use Change time instead of booking twice');
select pg_temp.expect_sqlstate(format($q$select public.book_office_visit(%L, %L, gen_random_uuid())$q$, pg_temp.v('request_a') -> 'request' ->> 'id', pg_temp.id('slot3')),
  '55000', 'booking twice is refused before anything else');

-- Staff see the same confirmation ---------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c8000000-0000-4000-8000-000000000004"}', true);
select pg_temp.assert_true((
  select v -> 'appointment' -> 'slot' ->> 'starts_at' = pg_temp.v('book_a') -> 'appointment' -> 'slot' ->> 'starts_at'
     and v -> 'appointment' -> 'slot' ->> 'desk_name' = 'CAS Advising Desk 1'
     and v -> 'request' ->> 'location' = 'CAS Office, ground floor'
  from (select public.office_visit_for_ticket('c8100000-0000-4000-8000-0000000000a1') v) s),
  'staff read the same date, time, desk and location as the student');
reset role;
select pg_temp.assert_true(
  (select count(*) = 1 from public.user_notifications where user_id = 'c8000000-0000-4000-8000-000000000004'
     and kind = 'office_visit' and title like '% — Office visit booked'),
  'the staff member handling the request is told the student booked');
set local role authenticated;

-- A second student cannot take the full time ---------------------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c8000000-0000-4000-8000-000000000002"}', true);
select pg_temp.expect_sqlstate(format($q$select public.book_office_visit(%L, %L, gen_random_uuid())$q$, pg_temp.v('request_b') -> 'request' ->> 'id', pg_temp.id('slot1')),
  '55000', 'a second student cannot take a time that is already full');
select pg_temp.assert_true((
  select (s -> 'full')::boolean and (s ->> 'remaining')::int = 0
  from jsonb_array_elements(public.office_visit_for_ticket('c8100000-0000-4000-8000-0000000000b1') -> 'slots') s
  where s ->> 'id' = pg_temp.id('slot1')::text), 'the second student sees that time as full');
insert into outcomes select 'book_b', public.book_office_visit((pg_temp.v('request_b') -> 'request' ->> 'id')::uuid, pg_temp.id('slot3'), gen_random_uuid());

-- Rescheduling releases the old place; a failed reschedule keeps the original booking -----------------------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c8000000-0000-4000-8000-000000000001"}', true);
insert into outcomes select 'move_a', public.reschedule_office_visit((pg_temp.v('book_a') -> 'appointment' ->> 'id')::uuid, pg_temp.id('slot2'), 'c8300000-0000-4000-8000-000000000002');
insert into outcomes select 'move_a_retry', public.reschedule_office_visit((pg_temp.v('book_a') -> 'appointment' ->> 'id')::uuid, pg_temp.id('slot2'), 'c8300000-0000-4000-8000-000000000002');
reset role;
select pg_temp.assert_true(
  (select status = 'rescheduled' and replaced_by is not null from public.office_visit_appointments where id = (pg_temp.v('book_a') -> 'appointment' ->> 'id')::uuid)
  and pg_temp.v('move_a') -> 'appointment' -> 'slot' ->> 'id' = pg_temp.id('slot2')::text
  and (pg_temp.v('move_a_retry') ->> 'repeated')::boolean
  and (select count(*) = 0 from public.office_visit_appointments where slot_id = pg_temp.id('slot1') and status in ('booked', 'checked_in'))
  and (select count(*) = 2 from public.office_visit_appointments where student_id = 'c8000000-0000-4000-8000-000000000001'),
  'Change time moves the booking to the new time, releases the old place, and a retry changes nothing');
set local role authenticated;

select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c8000000-0000-4000-8000-000000000002"}', true);
insert into outcomes select 'move_b', public.reschedule_office_visit((pg_temp.v('book_b') -> 'appointment' ->> 'id')::uuid, pg_temp.id('slot1'), gen_random_uuid());
select pg_temp.assert_true(pg_temp.v('move_b') -> 'appointment' -> 'slot' ->> 'id' = pg_temp.id('slot1')::text,
  'the released place can be taken by another student');

select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c8000000-0000-4000-8000-000000000001"}', true);
select pg_temp.expect_sqlstate(format($q$select public.reschedule_office_visit(%L, %L, gen_random_uuid())$q$, pg_temp.v('move_a') -> 'appointment' ->> 'id', pg_temp.id('slot1')),
  '55000', 'moving to a time that is now full is refused');
select pg_temp.expect_sqlstate(format($q$select public.reschedule_office_visit(%L, %L, gen_random_uuid())$q$, pg_temp.v('move_a') -> 'appointment' ->> 'id', pg_temp.id('slot3')),
  '22023', 'moving to a time that was not offered is refused');
reset role;
select pg_temp.assert_true(
  (select status = 'booked' and slot_id = pg_temp.id('slot2') from public.office_visit_appointments where id = (pg_temp.v('move_a') -> 'appointment' ->> 'id')::uuid)
  and (select count(*) = 2 from public.office_visit_appointments where student_id = 'c8000000-0000-4000-8000-000000000001'),
  'after a failed reschedule the original booking is unchanged and no extra booking exists');
set local role authenticated;

-- Cancelling releases the place and leaves the request open for follow-up ------------------------------------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c8000000-0000-4000-8000-000000000002"}', true);
insert into outcomes select 'cancel_b', public.cancel_office_visit_booking((pg_temp.v('move_b') -> 'appointment' ->> 'id')::uuid, null);
insert into outcomes select 'cancel_b_retry', public.cancel_office_visit_booking((pg_temp.v('move_b') -> 'appointment' ->> 'id')::uuid, null);
select pg_temp.assert_true(
  pg_temp.v('cancel_b') -> 'appointment' ->> 'status' = 'cancelled' and (pg_temp.v('cancel_b_retry') ->> 'repeated')::boolean
  and pg_temp.v('cancel_b') -> 'request' ->> 'status' = 'open'
  and (select (s ->> 'remaining')::int = 1 from jsonb_array_elements(pg_temp.v('cancel_b') -> 'slots') s where s ->> 'id' = pg_temp.id('slot1')::text)
  and (select status = 'action_required' and state = 'active' from public.advising_ticket_pipeline where id = 'c8100000-0000-4000-8000-0000000000b1'),
  'the student cancels: the place is released, the visit request stays open and the request is still active');
-- "None of these times work": the existing reply hands the request back to staff, who offer new times.
select public.reply_to_ticket('c8100000-0000-4000-8000-0000000000b1', 'Synthetic: none of these times work for me, could I come in the afternoon?');
select pg_temp.assert_true((select status = 'under_evaluation' from public.advising_ticket_pipeline where id = 'c8100000-0000-4000-8000-0000000000b1'),
  'a student reply asking for another time hands the request back to staff');
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c8000000-0000-4000-8000-000000000004"}', true);
insert into outcomes select 'request_b2', public.request_office_visit('c8100000-0000-4000-8000-0000000000b1',
  'Synthetic: staff need to see the original document in person.', null, 'CAS Office, ground floor',
  array[pg_temp.id('slot5')], gen_random_uuid());
select pg_temp.assert_true(
  pg_temp.v('request_b2') -> 'request' ->> 'id' = pg_temp.v('request_b') -> 'request' ->> 'id'
  and jsonb_array_length(pg_temp.v('request_b2') -> 'slots') = 1
  and (select status = 'action_required' from public.advising_ticket_pipeline where id = 'c8100000-0000-4000-8000-0000000000b1'),
  'staff offer a new time on the same visit request and the request is back with the student');

-- Check-in: not before the window; then the student joins the existing desk line behind a walk-in -----------------
select public.staff_queue_visit('c8100000-0000-4000-8000-0000000000d1', 1::smallint);
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c8000000-0000-4000-8000-000000000001"}', true);
select pg_temp.expect_sqlstate(format($q$select public.check_in_office_visit(%L)$q$, pg_temp.v('move_a') -> 'appointment' ->> 'id'),
  '55000', 'a student cannot check in days before the visit');
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c8000000-0000-4000-8000-000000000004"}', true);
select pg_temp.expect_sqlstate(format($q$select public.check_in_office_visit(%L)$q$, pg_temp.v('move_a') -> 'appointment' ->> 'id'),
  '55000', 'desk staff check in only on the day of the visit');
-- Fast-forward: the booked time is now.
reset role;
update public.appointment_slots set starts_at = now(), ends_at = now() + interval '30 minutes' where id = pg_temp.id('slot2');
set local role authenticated;
select pg_temp.assert_true((
  select bool_or(s ->> 'reference' = (select cas_internal_ref from (select 'REQ-' || lpad(reference_no::text, 5, '0') as cas_internal_ref
      from public.advising_ticket_pipeline where id = 'c8100000-0000-4000-8000-0000000000a1') r) and (s ->> 'today')::boolean)
  from jsonb_array_elements(public.staff_desk_queue(1::smallint) -> 'scheduled') s),
  'the desk panel lists the booked visit as scheduled for today before the student arrives');
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c8000000-0000-4000-8000-000000000003"}', true);
select pg_temp.expect_sqlstate(format($q$select public.check_in_office_visit(%L)$q$, pg_temp.v('move_a') -> 'appointment' ->> 'id'),
  'P0002', 'another student cannot check in someone else''s booking');
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c8000000-0000-4000-8000-000000000001"}', true);
insert into outcomes select 'checkin_a', public.check_in_office_visit((pg_temp.v('move_a') -> 'appointment' ->> 'id')::uuid);
insert into outcomes select 'checkin_a_retry', public.check_in_office_visit((pg_temp.v('move_a') -> 'appointment' ->> 'id')::uuid);
select pg_temp.assert_true(
  pg_temp.v('checkin_a') -> 'appointment' ->> 'status' = 'checked_in'
  and pg_temp.v('checkin_a') -> 'appointment' -> 'visit' ->> 'status' = 'waiting'
  and (pg_temp.v('checkin_a') -> 'appointment' -> 'visit' ->> 'position')::int = 2
  and pg_temp.v('checkin_a') -> 'request' ->> 'status' = 'completed'
  and (pg_temp.v('checkin_a_retry') ->> 'repeated')::boolean
  and (select status = 'under_evaluation' from public.advising_ticket_pipeline where id = 'c8100000-0000-4000-8000-0000000000a1'),
  'check-in puts the student in the desk line as waiting, behind the walk-in who arrived first, and hands the request to staff');
select pg_temp.expect_sqlstate(format($q$select public.cancel_office_visit_booking(%L, null)$q$, pg_temp.v('move_a') -> 'appointment' ->> 'id'),
  '55000', 'a checked-in visit is handled at the desk, not cancelled as a booking');

-- Staff call in the existing order, open the linked request, and finish with the existing workflow ---------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c8000000-0000-4000-8000-000000000004"}', true);
select pg_temp.assert_true((
  select q -> 'waiting' -> 1 ->> 'ticket_id' = 'c8100000-0000-4000-8000-0000000000a1'
     and q -> 'waiting' -> 1 ->> 'scheduled_for' is not null and q -> 'waiting' -> 0 ->> 'scheduled_for' is null
     and jsonb_array_length(q -> 'scheduled') = 0
  from (select public.staff_desk_queue(1::smallint) q) s),
  'in the desk line the checked-in student shows the booked time and is no longer listed as scheduled');
insert into outcomes select 'call_1', public.staff_call_next_visit(1::smallint, gen_random_uuid());
insert into outcomes select 'call_2', public.staff_call_next_visit(1::smallint, gen_random_uuid());
select pg_temp.assert_true(
  pg_temp.v('call_1') -> 'called' ->> 'ticket_id' = 'c8100000-0000-4000-8000-0000000000d1'
  and pg_temp.v('call_2') -> 'called' ->> 'ticket_id' = 'c8100000-0000-4000-8000-0000000000a1',
  'Call next keeps first-come order: the walk-in is called first, then the booked student, whose call links the request');
select public.staff_update_visit((pg_temp.v('call_2') -> 'called' ->> 'id')::uuid, 'serve');
select public.staff_update_visit((pg_temp.v('call_2') -> 'called' ->> 'id')::uuid, 'complete');
select public.resolve_advising_ticket('c8100000-0000-4000-8000-0000000000a1', 'Synthetic outcome recorded after the office visit.');
select pg_temp.assert_true(
  (select status = 'resolved' from public.advising_ticket_pipeline where id = 'c8100000-0000-4000-8000-0000000000a1')
  and (select status = 'checked_in' from public.office_visit_appointments where id = (pg_temp.v('move_a') -> 'appointment' ->> 'id')::uuid),
  'staff record the outcome with the existing resolve step; the checked-in booking stays as history');

-- Resolving releases a booking that was never used ------------------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c8000000-0000-4000-8000-000000000002"}', true);
select public.book_office_visit((pg_temp.v('request_b2') -> 'request' ->> 'id')::uuid, pg_temp.id('slot5'), gen_random_uuid());
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c8000000-0000-4000-8000-000000000004"}', true);
select public.resolve_advising_ticket('c8100000-0000-4000-8000-0000000000b1', 'Synthetic: handled by email instead, no visit needed.');
reset role;
select pg_temp.assert_true(
  (select status = 'cancelled' and close_reason = 'The request was resolved' from public.office_visit_appointments
   where request_id = (pg_temp.v('request_b2') -> 'request' ->> 'id')::uuid and slot_id = pg_temp.id('slot5'))
  and (select status = 'withdrawn' from public.office_visit_requests where id = (pg_temp.v('request_b2') -> 'request' ->> 'id')::uuid),
  'resolving a request cancels its unused booking and closes the visit request, releasing the place');
set local role authenticated;

-- Staff remove a booked time, then withdraw a visit request -----------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c8000000-0000-4000-8000-000000000004"}', true);
insert into outcomes select 'request_c', public.request_office_visit('c8100000-0000-4000-8000-0000000000c1',
  'Synthetic: a short in-person check is needed.', null, 'CAS Office, ground floor', array[pg_temp.id('slot4'), pg_temp.id('slot5')], gen_random_uuid());
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c8000000-0000-4000-8000-000000000003"}', true);
insert into outcomes select 'book_c', public.book_office_visit((pg_temp.v('request_c') -> 'request' ->> 'id')::uuid, pg_temp.id('slot4'), gen_random_uuid());
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c8000000-0000-4000-8000-000000000004"}', true);
select pg_temp.expect_sqlstate(format($q$select public.request_office_visit('c8100000-0000-4000-8000-0000000000c1', 'Synthetic: a short in-person check is needed.', null, 'CAS Office', array[%L]::uuid[], gen_random_uuid())$q$, pg_temp.id('slot5')),
  '55000', 'staff cannot replace the offered times while the student holds a booking');
select public.staff_cancel_appointment_slot(pg_temp.id('slot4'), null);
reset role;
select pg_temp.assert_true(
  (select status = 'cancelled' from public.office_visit_appointments where id = (pg_temp.v('book_c') -> 'appointment' ->> 'id')::uuid)
  and (select count(*) = 1 from public.user_notifications where user_id = 'c8000000-0000-4000-8000-000000000003'
         and kind = 'office_visit' and title like '% — Office visit time cancelled'),
  'removing a booked time cancels that booking and tells the student to choose again');
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c8000000-0000-4000-8000-000000000004"}', true);
insert into outcomes select 'withdraw_c', public.withdraw_office_visit_request((pg_temp.v('request_c') -> 'request' ->> 'id')::uuid, null);
select pg_temp.assert_true(
  pg_temp.v('withdraw_c') -> 'request' ->> 'status' = 'withdrawn'
  and (select status = 'under_evaluation' from public.advising_ticket_pipeline where id = 'c8100000-0000-4000-8000-0000000000c1'),
  'withdrawing the visit request hands the request back to staff');
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c8000000-0000-4000-8000-000000000003"}', true);
select pg_temp.expect_sqlstate(format($q$select public.book_office_visit(%L, %L, gen_random_uuid())$q$, pg_temp.v('request_c') -> 'request' ->> 'id', pg_temp.id('slot5')),
  '55000', 'a withdrawn visit request cannot be booked');

rollback;
