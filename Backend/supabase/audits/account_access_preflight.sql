-- Read-only. Run in the Supabase SQL Editor before
-- migrations/202611260001_account_access_governance.sql. Every column must be true.
select
  to_regclass('cas_admin.authorities') is not null as authority_table_present,
  (select count(*) from cas_admin.authorities where level = 'primary') = 1 as exactly_one_primary,
  to_regprocedure('public.get_admin_authority_context(uuid,uuid)') is not null as authority_context_present,
  to_regprocedure('public.prevent_audit_mutation()') is not null as audit_guard_present,
  to_regprocedure('public.has_active_cas_access()') is not null as cas_access_helper_present,
  to_regprocedure('public.current_profile_role()') is not null as role_helper_present,
  exists (
    select 1 from pg_trigger
    where tgrelid = 'public.users_account_registry'::regclass and tgname = 'protect_profile_governance'
  ) as governance_trigger_present,
  to_regclass('public.account_audit_events') is null as audit_table_absent,
  to_regprocedure('public.admin_set_account_access(uuid,uuid,text,text)') is null as function_absent;
