-- Run as the fixture owner in an isolated migrated database. All fixture writes roll back.
begin;
do $$ begin
  if current_setting('cas_assist.isolated_test', true) is distinct from 'true' then
    raise exception 'Requires an isolated test database';
  end if;
end $$;

-- Fixtures: 1 primary admin, 2 delegated admin, 3 student, 4 faculty, 5 staff, 6 second student.
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
insert into auth.users(id, email, raw_user_meta_data)
select ('eb000000-0000-4000-8000-00000000000' || n)::uuid, 'access-fixture-' || n || '@neu.edu.ph', '{}'::jsonb
from generate_series(1, 6) n;
update public.users_account_registry set
  role = (case right(id::text, 1) when '1' then 'super_admin' when '2' then 'super_admin'
    when '4' then 'faculty' when '5' then 'staff' else 'student' end)::public.app_role,
  verification_status = 'verified', state = 'active'
where id::text like 'eb000000-0000-4000-8000-00000000000%';
delete from cas_admin.authorities;
insert into cas_admin.authorities(user_id, level) values
  ('eb000000-0000-4000-8000-000000000001', 'primary'),
  ('eb000000-0000-4000-8000-000000000002', 'delegated');

create temporary table expectations(name text, passed boolean) on commit drop;

create or replace function pg_temp.raises(p_actor uuid, p_target uuid, p_action text, p_code text)
returns boolean language plpgsql as $$
begin
  perform public.admin_set_account_access(p_actor, p_target, p_action, 'Fixture reason text');
  return false;
exception when others then
  return sqlstate = p_code;
end $$;

insert into expectations values
  ('delegated cannot restore', pg_temp.raises('eb000000-0000-4000-8000-000000000002', 'eb000000-0000-4000-8000-000000000003', 'restore_access', '42501')),
  ('nobody can target the primary', pg_temp.raises('eb000000-0000-4000-8000-000000000002', 'eb000000-0000-4000-8000-000000000001', 'revoke_access', '42501')),
  ('no self-targeting', pg_temp.raises('eb000000-0000-4000-8000-000000000001', 'eb000000-0000-4000-8000-000000000001', 'revoke_access', '22023')),
  ('non-admin actor denied', pg_temp.raises('eb000000-0000-4000-8000-000000000005', 'eb000000-0000-4000-8000-000000000003', 'revoke_access', '42501')),
  ('read-only refused for faculty', pg_temp.raises('eb000000-0000-4000-8000-000000000001', 'eb000000-0000-4000-8000-000000000004', 'make_read_only', '55000')),
  ('restore refused when already active', pg_temp.raises('eb000000-0000-4000-8000-000000000001', 'eb000000-0000-4000-8000-000000000003', 'restore_access', '55000')),
  ('invalid action refused', pg_temp.raises('eb000000-0000-4000-8000-000000000001', 'eb000000-0000-4000-8000-000000000003', 'bogus', '22023'));

do $$ begin
  perform public.admin_set_account_access('eb000000-0000-4000-8000-000000000001', 'eb000000-0000-4000-8000-000000000003', 'revoke_access', 'no');
  insert into expectations values ('short reason refused', false);
exception when others then
  insert into expectations values ('short reason refused', sqlstate = '22023');
end $$;

-- Allowed changes.
select public.admin_set_account_access('eb000000-0000-4000-8000-000000000002', 'eb000000-0000-4000-8000-000000000003', 'make_read_only', 'Shifted to another college');
select public.admin_set_account_access('eb000000-0000-4000-8000-000000000002', 'eb000000-0000-4000-8000-000000000005', 'revoke_access', 'No longer CAS office staff');
insert into expectations values
  ('student is read-only and still verified', exists (select 1 from public.users_account_registry
    where id = 'eb000000-0000-4000-8000-000000000003' and state = 'archived_read_only' and verification_status = 'verified')),
  ('staff is revoked', exists (select 1 from public.users_account_registry
    where id = 'eb000000-0000-4000-8000-000000000005' and state = 'archived_read_only' and verification_status = 'rejected'
      and rejection_reason = 'No longer CAS office staff')),
  ('delegated cannot revoke an administrator', pg_temp.raises('eb000000-0000-4000-8000-000000000002', 'eb000000-0000-4000-8000-000000000001', 'revoke_access', '42501'));

select public.admin_set_account_access('eb000000-0000-4000-8000-000000000001', 'eb000000-0000-4000-8000-000000000005', 'restore_access', 'Rehired for the new term');
insert into expectations values
  ('primary restored staff', exists (select 1 from public.users_account_registry
    where id = 'eb000000-0000-4000-8000-000000000005' and state = 'active' and verification_status = 'verified'
      and verified_by = 'eb000000-0000-4000-8000-000000000001' and rejection_reason is null)),
  ('three audit rows with actors', (select count(*) from public.account_audit_events
    where target_id::text like 'eb000000-0000-4000-8000-00000000000%') = 3),
  ('audit rows keep before and after', exists (select 1 from public.account_audit_events
    where action = 'revoke_access' and old_values->>'verification_status' = 'verified' and new_values->>'verification_status' = 'rejected'));

do $$ begin
  update public.account_audit_events set reason = 'tampered' where target_id = 'eb000000-0000-4000-8000-000000000005';
  insert into expectations values ('audit is immutable', false);
exception when others then
  insert into expectations values ('audit is immutable', true);
end $$;

insert into expectations values
  ('authenticated cannot execute', not has_function_privilege('authenticated', 'public.admin_set_account_access(uuid,uuid,text,text)', 'EXECUTE')),
  ('authenticated cannot write audit', not has_table_privilege('authenticated', 'public.account_audit_events', 'INSERT'));

select name, passed from expectations order by passed, name;
do $$ begin
  if exists (select 1 from expectations where not passed) then raise exception 'Account access governance tests failed'; end if;
end $$;
rollback;
