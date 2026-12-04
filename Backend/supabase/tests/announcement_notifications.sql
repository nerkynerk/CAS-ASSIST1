-- ISOLATED DATABASE ONLY. Requires migrations through 202612010001_announcement_notifications.sql.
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

-- Who received a notice, by the last digit of the fixture id, read as the owner.
create function pg_temp.reached(notice_title text) returns text language sql security definer as $$
  select coalesce(string_agg(right(user_id::text, 1), ',' order by user_id), '')
  from public.user_notifications where kind = 'announcement' and title = notice_title
$$;

do $$ declare temporary_schema text; begin
  select nspname into temporary_schema from pg_namespace where oid = pg_my_temp_schema();
  execute format('grant usage on schema %I to authenticated, anon, service_role', temporary_schema);
end $$;
grant execute on function pg_temp.assert_true(boolean, text), pg_temp.reached(text)
to authenticated, anon, service_role;

select pg_temp.assert_true(
  not has_table_privilege('authenticated', 'public.announcement_deliveries', 'SELECT,INSERT,UPDATE,DELETE')
  and not has_function_privilege('authenticated', 'cas_internal.notify_due_announcements()', 'EXECUTE')
  and not has_function_privilege('anon', 'cas_internal.notify_due_announcements()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.claim_push_notifications(integer)', 'EXECUTE')
  and has_function_privilege('service_role', 'public.claim_push_notifications(integer)', 'EXECUTE'),
  'announcement delivery is internal and the push dispatcher stays backend-only');

-- Fixtures: 1 and 2 are verified students, 3 is a pending student, 4 faculty, 5 and 6 staff,
-- 7 a student without a current membership.
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
insert into auth.users (id, email, raw_user_meta_data)
select ('e1000000-0000-4000-8000-' || lpad(to_hex(n), 12, '0'))::uuid,
       'announce-' || n || '@neu.edu.ph', jsonb_build_object('display_name', 'Announce fixture ' || n)
from generate_series(1, 7) n;
update public.users_account_registry set verification_status = 'verified'
  where id::text like 'e1000000-0000-4000-8000-%' and id <> 'e1000000-0000-4000-8000-000000000003';
update public.users_account_registry
set role = (jsonb_populate_record(null::public.users_account_registry, jsonb_build_object('role', case right(id::text, 1)
  when '4' then 'faculty' when '5' then 'staff' when '6' then 'staff' else 'student' end))).role
where id::text like 'e1000000-0000-4000-8000-%';
insert into public.cas_programs (code, name, is_active) values ('ANNOUNCE-SYNTHETIC', 'Synthetic test program only', true);
insert into public.student_program_memberships (student_id, program_code, year_level)
select ('e1000000-0000-4000-8000-' || lpad(to_hex(n), 12, '0'))::uuid, 'ANNOUNCE-SYNTHETIC', 1 from generate_series(1, 3) n;

-- Student 1 has a phone registered; student 2 does not.
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"e1000000-0000-4000-8000-000000000001"}', true);
select public.register_device_push_token('ExponentPushToken[announce-device-1]', 'device-1', 'android');

-- Publishing --------------------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"e1000000-0000-4000-8000-000000000005"}', true);
insert into public.announcements (id, created_by, title, body, audience_roles, state, publish_at) values
  ('e2000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000005', 'Students only',
   E'First line of the notice.\n\n' || repeat('Long body. ', 40), array['student']::public.app_role[], 'published', now());
select pg_temp.assert_true(pg_temp.reached('Students only') = '1,2',
  'a notice for students reaches verified students with a current membership, and nobody else');
reset role;
select pg_temp.assert_true((
  select bool_and(char_length(body) = 140 and body like 'First line of the notice. Long body.%…' and link = '/explore?show=announcements')
  from public.user_notifications where title = 'Students only'
), 'the text is one short running line and opens the notices');
select pg_temp.assert_true((
  select bool_and(push_status = case when right(user_id::text, 1) = '1' then 'pending' else 'skipped' end)
  from public.user_notifications where title = 'Students only'
), 'it is queued for the registered phone and stays in the inbox for everyone else');
select pg_temp.assert_true((
  select recipients = 2 from public.announcement_deliveries where announcement_id = 'e2000000-0000-4000-8000-000000000001'
), 'the number of people reached is recorded');

set local role authenticated;
insert into public.announcements (id, created_by, title, body, audience_roles, state, publish_at) values
  ('e2000000-0000-4000-8000-000000000002', 'e1000000-0000-4000-8000-000000000005', 'Everyone', 'Short notice for everyone.',
   array['student','faculty','staff','super_admin']::public.app_role[], 'published', now());
select pg_temp.assert_true(pg_temp.reached('Everyone') like '1,2,4,6%', 'a notice for everyone skips its author');

-- Once only ---------------------------------------------------------------------
update public.announcements set pinned = true, updated_at = now() where id = 'e2000000-0000-4000-8000-000000000001';
update public.announcements set state = 'archived' where id = 'e2000000-0000-4000-8000-000000000001';
update public.announcements set state = 'published' where id = 'e2000000-0000-4000-8000-000000000001';
select pg_temp.assert_true(pg_temp.reached('Students only') = '1,2', 'pinning, withdrawing and republishing never notify twice');

-- Drafts, schedules and expiry ---------------------------------------------------
insert into public.announcements (id, created_by, title, body, audience_roles, state, publish_at) values
  ('e2000000-0000-4000-8000-000000000003', 'e1000000-0000-4000-8000-000000000005', 'Draft', 'Not ready to be published.',
   array['student']::public.app_role[], 'draft', now()),
  ('e2000000-0000-4000-8000-000000000004', 'e1000000-0000-4000-8000-000000000005', 'Scheduled', 'Goes out later today.',
   array['student']::public.app_role[], 'published', now() + interval '1 hour');
select pg_temp.assert_true(pg_temp.reached('Draft') = '' and pg_temp.reached('Scheduled') = '',
  'drafts and notices scheduled for later notify nobody yet');
update public.announcements set state = 'published' where id = 'e2000000-0000-4000-8000-000000000003';
select pg_temp.assert_true(pg_temp.reached('Draft') = '1,2', 'publishing a draft notifies its audience');

reset role;
alter table public.announcements disable trigger announcements_notify;
insert into public.announcements (id, created_by, title, body, audience_roles, state, publish_at, expires_at) values
  ('e2000000-0000-4000-8000-000000000006', 'e1000000-0000-4000-8000-000000000005', 'Already expired', 'Ended before delivery.',
   array['student']::public.app_role[], 'published', now() - interval '2 hours', now() - interval '1 hour');
insert into public.announcements (id, created_by, title, body, audience_roles, audience_block_codes, state, publish_at) values
  ('e2000000-0000-4000-8000-000000000007', 'e1000000-0000-4000-8000-000000000005', 'One block', 'For a single block only.',
   array['student']::public.app_role[], array['2-A'], 'published', now());
update public.announcements set publish_at = now() - interval '1 minute' where id = 'e2000000-0000-4000-8000-000000000004';
alter table public.announcements enable trigger announcements_notify;
set local role service_role;
select pg_temp.assert_true(jsonb_array_length(public.claim_push_notifications(50)) >= 1, 'the dispatcher claims pending notifications');
reset role;
select pg_temp.assert_true(pg_temp.reached('Scheduled') = '1,2', 'a scheduled notice notifies people at the next delivery after its time');
select pg_temp.assert_true(pg_temp.reached('Already expired') = '' and pg_temp.reached('One block') = '',
  'expired notices and single-block notices notify nobody');

-- A failure never blocks publishing ----------------------------------------------
create or replace function cas_internal.notify(
  p_user uuid, p_kind text, p_title text, p_body text, p_link text, p_entity_type text, p_entity_id uuid
) returns uuid language plpgsql as $$ begin raise exception 'simulated outage'; end $$;
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"e1000000-0000-4000-8000-000000000005"}', true);
insert into public.announcements (id, created_by, title, body, audience_roles, state, publish_at) values
  ('e2000000-0000-4000-8000-000000000008', 'e1000000-0000-4000-8000-000000000005', 'During an outage', 'Still published on time.',
   array['student']::public.app_role[], 'published', now());
select pg_temp.assert_true(exists (select 1 from public.announcements where title = 'During an outage' and state = 'published'),
  'a notice publishes even when notifying fails');
reset role;
select pg_temp.assert_true(not exists (select 1 from public.announcement_deliveries where announcement_id = 'e2000000-0000-4000-8000-000000000008'),
  'and stays due, so the next delivery run tries again');

rollback;
