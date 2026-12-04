-- Read-only. Run in the Supabase SQL Editor after
-- migrations/202611260001_account_access_governance.sql. Every column must be true.
select
  to_regclass('public.account_audit_events') is not null as audit_table_present,
  (select relrowsecurity from pg_class where oid = 'public.account_audit_events'::regclass) as audit_rls_enabled,
  exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'account_audit_events' and policyname = 'account_audit_admin_read'
  ) as audit_read_policy_present,
  exists (
    select 1 from pg_trigger
    where tgrelid = 'public.account_audit_events'::regclass and tgname = 'account_audit_immutable'
  ) as audit_immutable_trigger_present,
  not has_table_privilege('authenticated', 'public.account_audit_events', 'INSERT')
    and not has_table_privilege('authenticated', 'public.account_audit_events', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.account_audit_events', 'DELETE')
    and not has_table_privilege('authenticated', 'public.account_audit_events', 'TRUNCATE') as clients_cannot_write_audit,
  not has_table_privilege('anon', 'public.account_audit_events', 'SELECT') as anon_cannot_read_audit,
  has_function_privilege('service_role', 'public.admin_set_account_access(uuid,uuid,text,text)', 'EXECUTE') as backend_can_execute,
  not has_function_privilege('authenticated', 'public.admin_set_account_access(uuid,uuid,text,text)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.admin_set_account_access(uuid,uuid,text,text)', 'EXECUTE') as clients_cannot_execute,
  (select prosecdef from pg_proc where oid = 'public.admin_set_account_access(uuid,uuid,text,text)'::regprocedure) as function_security_definer;
