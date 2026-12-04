-- ISOLATED DATABASE ONLY. Requires migrations through 202611280002_notifications.sql.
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
  not has_table_privilege('authenticated', 'public.user_notifications', 'INSERT,UPDATE,DELETE')
  and not has_table_privilege('authenticated', 'public.web_push_subscriptions', 'INSERT,UPDATE,DELETE')
  and not has_table_privilege('authenticated', 'public.device_push_tokens', 'INSERT,UPDATE'),
  'inbox and push targets have no direct client writes');
select pg_temp.assert_true(
  has_function_privilege('service_role', 'public.claim_push_notifications(integer)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.claim_push_notifications(integer)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.complete_push_notification(uuid,jsonb)', 'EXECUTE'),
  'the push dispatcher is backend-only');

-- Fixtures -----------------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
insert into auth.users (id, email, raw_user_meta_data)
select ('d1000000-0000-4000-8000-' || lpad(to_hex(n), 12, '0'))::uuid,
       'notify-' || n || '@neu.edu.ph', jsonb_build_object('display_name', 'Notify fixture ' || n)
from generate_series(1, 3) n;
update public.users_account_registry set verification_status = 'verified'
  where id::text like 'd1000000-0000-4000-8000-%';
update public.users_account_registry
set role = (jsonb_populate_record(null::public.users_account_registry, jsonb_build_object('role', case
  when id = 'd1000000-0000-4000-8000-000000000003' then 'staff' else 'student' end))).role
where id::text like 'd1000000-0000-4000-8000-%';
insert into public.cas_programs (code, name, is_active) values ('NOTIFY-SYNTHETIC', 'Synthetic test program only', true);
insert into public.student_program_memberships (student_id, program_code, year_level)
values ('d1000000-0000-4000-8000-000000000001', 'NOTIFY-SYNTHETIC', 1),
       ('d1000000-0000-4000-8000-000000000002', 'NOTIFY-SYNTHETIC', 1);
insert into public.advising_ticket_pipeline (id, student_id, category, description)
values ('d2000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000001', 'grades',
        'Private grade concern that must not appear in a push'),
       ('d2000000-0000-4000-8000-000000000002', 'd1000000-0000-4000-8000-000000000001', 'academic_advising',
        'Second synthetic request');

-- Push subscriptions follow the signed-in person --------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"d1000000-0000-4000-8000-000000000001"}', true);
select public.register_web_push_subscription('https://push.example.test/e1', repeat('k', 40), repeat('a', 16), 'Fixture browser');
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"d1000000-0000-4000-8000-000000000002"}', true);
select public.register_web_push_subscription('https://push.example.test/e1', repeat('k', 40), repeat('a', 16), 'Fixture browser');
select pg_temp.assert_true(
  (select count(*) = 1 from public.web_push_subscriptions where endpoint = 'https://push.example.test/e1'),
  'a signed-in person sees their own subscription');
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"d1000000-0000-4000-8000-000000000001"}', true);
select pg_temp.assert_true(
  (select count(*) = 0 from public.web_push_subscriptions),
  'a browser re-registered by another account moves to that account');
select pg_temp.expect_sqlstate(
  $q$select public.register_device_push_token('not-a-token', 'device-1', 'android')$q$,
  '22023', 'malformed device tokens are rejected');
select public.register_device_push_token('ExponentPushToken[fixture-device-1]', 'device-1', 'android');
select pg_temp.assert_true(
  (select count(*) = 1 from public.device_push_tokens where expo_push_token = 'ExponentPushToken[fixture-device-1]'),
  'a phone registers its push token');
select public.unregister_device_push_token('ExponentPushToken[fixture-device-1]');
select pg_temp.assert_true(
  (select count(*) = 0 from public.device_push_tokens where expo_push_token = 'ExponentPushToken[fixture-device-1]'),
  'signing out removes the phone push token');

-- No push target yet: notifications are inbox-only.
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"d1000000-0000-4000-8000-000000000003"}', true);
select public.start_ticket_evaluation('d2000000-0000-4000-8000-000000000001');
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"d1000000-0000-4000-8000-000000000001"}', true);
select pg_temp.assert_true((
  select count(*) = 1 and bool_and(push_status = 'skipped') and bool_and(body not like '%Private grade%')
    and bool_and(link = '/ticket/d2000000-0000-4000-8000-000000000001')
  from public.user_notifications where kind <> 'queue_position'
), 'opening a request notifies the student in the inbox with generic text');
select pg_temp.assert_true((
  select count(*) = 1 and bool_and(title like 'You are next in line%') and bool_and(link = '/ticket/d2000000-0000-4000-8000-000000000002')
  from public.user_notifications where kind = 'queue_position'
), 'the next request in line gets one "almost up" notice (202611290002)');

-- With a push target, new notifications are queued for push.
select public.register_web_push_subscription('https://push.example.test/e3', repeat('p', 40), repeat('s', 16), null);
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"d1000000-0000-4000-8000-000000000003"}', true);
select public.request_ticket_information('d2000000-0000-4000-8000-000000000002', 'Please send your study plan for this term.');
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"d1000000-0000-4000-8000-000000000001"}', true);
select pg_temp.assert_true((
  select count(*) = 1 and bool_and(push_status = 'pending') and bool_and(title like 'CAS staff needs more information%')
  from public.user_notifications where entity_id = 'd2000000-0000-4000-8000-000000000002' and kind <> 'queue_position'
), 'requesting information on a new request sends one notice, queued for push');

select public.reply_to_ticket('d2000000-0000-4000-8000-000000000002', 'Here is my study plan.');
select pg_temp.assert_true((
  select count(*) = 1 from public.user_notifications where entity_id = 'd2000000-0000-4000-8000-000000000002' and kind <> 'queue_position'
), 'the student is not notified about their own reply');
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"d1000000-0000-4000-8000-000000000003"}', true);
select pg_temp.assert_true((
  select count(*) = 1 from public.user_notifications
  where user_id = auth.uid() and kind = 'ticket_message' and entity_id = 'd2000000-0000-4000-8000-000000000002'
), 'the assigned staff member is notified about the reply');
select public.post_ticket_message('d2000000-0000-4000-8000-000000000002', 'Thanks, reviewing it now.');
select public.resolve_advising_ticket('d2000000-0000-4000-8000-000000000002', 'Your study plan is approved for this term.');

-- Students see only their own inbox ---------------------------------------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"d1000000-0000-4000-8000-000000000002"}', true);
select pg_temp.assert_true((select count(*) = 0 from public.user_notifications), 'another student sees none of these notices');
select pg_temp.assert_true(
  public.mark_all_notifications_read() = 0, 'marking read only touches your own inbox');
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"d1000000-0000-4000-8000-000000000001"}', true);
select pg_temp.assert_true((
  select count(*) = 4 from public.user_notifications where kind <> 'queue_position'
), 'the student received notices for opened, information needed, new message and resolved');
select pg_temp.assert_true(public.mark_all_notifications_read() = 5, 'mark all as read (four updates and the queue notice)');
reset role;

-- Dispatcher ---------------------------------------------------------------------
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
create temporary table claimed on commit drop as select public.claim_push_notifications(10) as batch;
select pg_temp.assert_true((
  select jsonb_array_length(batch) = 3
    and batch -> 0 -> 'web_push' -> 0 ->> 'endpoint' = 'https://push.example.test/e3'
  from claimed
), 'the dispatcher claims queued notices with their push targets');
select pg_temp.assert_true(
  jsonb_array_length(public.claim_push_notifications(10)) = 0, 'claimed notices are not claimed twice');
select public.complete_push_notification((batch -> 0 ->> 'id')::uuid,
  jsonb_build_array(jsonb_build_object('channel', 'web_push', 'target_id', batch -> 0 -> 'web_push' -> 0 ->> 'id', 'status', 'sent', 'provider_id', '201')))
from claimed;
select public.complete_push_notification((batch -> 1 ->> 'id')::uuid,
  jsonb_build_array(jsonb_build_object('channel', 'web_push', 'target_id', batch -> 1 -> 'web_push' -> 0 ->> 'id', 'status', 'failed', 'error_code', '410', 'disable', true)))
from claimed;
reset role;
select pg_temp.assert_true((
  select array_agg(push_status order by created_at) @> array['sent', 'failed']
  from public.user_notifications where user_id = 'd1000000-0000-4000-8000-000000000001'
), 'delivery outcomes are recorded on each notice');
select pg_temp.assert_true((
  select count(*) = 2 from public.notification_delivery_logs where user_id = 'd1000000-0000-4000-8000-000000000001'
), 'each delivery attempt is logged');
select pg_temp.assert_true((
  select not enabled from public.web_push_subscriptions where endpoint = 'https://push.example.test/e3'
), 'an expired browser subscription is disabled');

rollback;
