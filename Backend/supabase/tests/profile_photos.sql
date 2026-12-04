-- ISOLATED DATABASE ONLY. Requires migrations through 202611290001.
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

-- Which profile fields people may change themselves ---------------------------------------
select pg_temp.assert_true(
  has_column_privilege('authenticated', 'public.users_account_registry', 'display_name', 'UPDATE')
  and has_column_privilege('authenticated', 'public.users_account_registry', 'avatar_path', 'UPDATE'),
  'people can change their display name and photo');
select pg_temp.assert_true(
  not has_column_privilege('authenticated', 'public.users_account_registry', 'email', 'UPDATE')
  and not has_column_privilege('authenticated', 'public.users_account_registry', 'student_number', 'UPDATE')
  and not has_column_privilege('authenticated', 'public.users_account_registry', 'role', 'UPDATE')
  and not has_column_privilege('authenticated', 'public.users_account_registry', 'avatar_updated_at', 'UPDATE')
  and not has_table_privilege('anon', 'public.users_account_registry', 'UPDATE'),
  'email, student number, role and the photo timestamp are not directly editable');
select pg_temp.assert_true(
  (select not public from storage.buckets where id = 'profile-photos'),
  'the photo bucket is private');

-- Fixtures: two active students, one pending student and one staff member ------------------
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
insert into auth.users (id, email, raw_user_meta_data)
select ('e8000000-0000-4000-8000-' || lpad(to_hex(n), 12, '0'))::uuid,
       'photos-' || n || '@neu.edu.ph', jsonb_build_object('display_name', 'Photo fixture ' || n)
from generate_series(1, 4) n;
update public.users_account_registry set verification_status = 'verified'
  where id::text like 'e8000000-0000-4000-8000-%' and id <> 'e8000000-0000-4000-8000-000000000003';
update public.users_account_registry
set role = (jsonb_populate_record(null::public.users_account_registry, jsonb_build_object('role', case
  when id = 'e8000000-0000-4000-8000-000000000004' then 'staff' else 'student' end))).role
where id::text like 'e8000000-0000-4000-8000-%';
insert into public.cas_programs (code, name, is_active) values ('PHOTO-SYNTHETIC', 'Synthetic test program only', true);
insert into public.student_program_memberships (student_id, program_code, year_level)
select id, 'PHOTO-SYNTHETIC', 1 from public.users_account_registry
where id in ('e8000000-0000-4000-8000-000000000001', 'e8000000-0000-4000-8000-000000000002',
             'e8000000-0000-4000-8000-000000000003');

-- The owner uploads a photo and sets it -------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"e8000000-0000-4000-8000-000000000001"}', true);
insert into storage.objects (bucket_id, name, owner)
values ('profile-photos', 'e8000000-0000-4000-8000-000000000001/1795911270329.jpg', auth.uid());
update public.users_account_registry set avatar_path = 'e8000000-0000-4000-8000-000000000001/1795911270329.jpg'
  where id = auth.uid();
select pg_temp.assert_true(
  (select avatar_path = 'e8000000-0000-4000-8000-000000000001/1795911270329.jpg' and avatar_updated_at is not null
     from public.users_account_registry where id = auth.uid()),
  'the owner sets their photo and the server records when');
update public.users_account_registry set display_name = 'Photo fixture one' where id = auth.uid();
select pg_temp.assert_true(
  (select display_name = 'Photo fixture one' from public.users_account_registry where id = auth.uid()),
  'the owner can still change their display name');

select pg_temp.expect_sqlstate(
  $q$insert into storage.objects (bucket_id, name, owner)
     values ('profile-photos', 'e8000000-0000-4000-8000-000000000002/1795911270330.jpg', auth.uid())$q$,
  '42501', 'nobody uploads into another person''s photo folder');
select pg_temp.expect_sqlstate(
  $q$update public.users_account_registry set avatar_path = 'e8000000-0000-4000-8000-000000000002/1795911270330.jpg'
     where id = auth.uid()$q$,
  '23514', 'a profile can only point at a photo in its own folder');
select pg_temp.expect_sqlstate(
  $q$update public.users_account_registry set avatar_path = 'e8000000-0000-4000-8000-000000000001/../x.jpg'
     where id = auth.uid()$q$,
  '23514', 'photo paths must be a plain generated file name');
select pg_temp.expect_sqlstate(
  $q$update public.users_account_registry set student_number = '00-00000-000' where id = auth.uid()$q$,
  '42501', 'students cannot change their student number');
select pg_temp.expect_sqlstate(
  $q$update public.users_account_registry set email = 'someone-else@neu.edu.ph' where id = auth.uid()$q$,
  '42501', 'people cannot change their email');
select pg_temp.expect_sqlstate(
  $q$update public.users_account_registry set avatar_updated_at = now() - interval '1 year' where id = auth.uid()$q$,
  '42501', 'people cannot set the photo timestamp');

-- Who can view it -------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"e8000000-0000-4000-8000-000000000002"}', true);
select pg_temp.assert_true(
  (select count(*) = 0 from storage.objects where bucket_id = 'profile-photos'),
  'another student cannot view the photo');
delete from storage.objects where bucket_id = 'profile-photos';

select set_config('request.jwt.claims', '{"role":"authenticated","sub":"e8000000-0000-4000-8000-000000000003"}', true);
select pg_temp.expect_sqlstate(
  $q$insert into storage.objects (bucket_id, name, owner)
     values ('profile-photos', 'e8000000-0000-4000-8000-000000000003/1795911270331.jpg', auth.uid())$q$,
  '42501', 'an account awaiting verification cannot upload a photo');

select set_config('request.jwt.claims', '{"role":"authenticated","sub":"e8000000-0000-4000-8000-000000000004"}', true);
select pg_temp.assert_true(
  (select count(*) = 1 from storage.objects where bucket_id = 'profile-photos'),
  'CAS office staff can view the photo, and another student could not delete it');

-- The owner removes it ------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"e8000000-0000-4000-8000-000000000001"}', true);
delete from storage.objects where bucket_id = 'profile-photos' and name = 'e8000000-0000-4000-8000-000000000001/1795911270329.jpg';
update public.users_account_registry set avatar_path = null where id = auth.uid();
select pg_temp.assert_true(
  (select avatar_path is null and avatar_updated_at is null from public.users_account_registry where id = auth.uid()),
  'the owner removes their photo');
reset role;
select pg_temp.assert_true(
  (select count(*) = 0 from storage.objects where bucket_id = 'profile-photos'),
  'the removed file is gone from storage');

rollback;
