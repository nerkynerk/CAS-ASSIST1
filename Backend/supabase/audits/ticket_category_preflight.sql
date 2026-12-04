-- SQL Editor as postgres on rueukwztuflgpuvopmlu. Catalogs and one history version only.
-- Expect true for the checks, false for version_recorded and zero existing_overloads.
-- Review the listed category constraints and UPDATE triggers before approval.
with ticket as (select to_regclass('public.advising_ticket_pipeline') as id),
cols as (
  select a.* from pg_attribute a, ticket t where a.attrelid = t.id and a.attnum > 0 and not a.attisdropped
), helpers(signature, body_md5) as (values
  ('public.has_active_cas_access()', '156712391e52691c0e976a7db502cf47'),
  ('public.current_profile_role()', '8bdfcd45487d1bbfb3f63c33c4b6fc0b'),
  ('public.audit_ticket_changes()', '5c1120d3083d3d84eeb5098fcf4d3f78')
)
select current_user = 'postgres' as migration_owner,
  (select count(*) = 2 from pg_class where oid in (t.id, to_regclass('public.ticket_audit_logs'))
    and relkind = 'r' and relrowsecurity and relowner = 'postgres'::regrole) as protected_tables,
  (select count(*) = 5 from cols where attnotnull and (
    (attname = 'id' and atttypid = 'uuid'::regtype)
    or (attname in ('category','status') and atttypid = 'text'::regtype)
    or (attname = 'state' and (atttypid = 'text'::regtype or exists
      (select 1 from pg_enum where enumtypid = atttypid and enumlabel = 'active')))
    or (attname = 'updated_at' and atttypid = 'timestamptz'::regtype and atttypmod in (-1,6))
  )) as ticket_columns,
  exists (select 1 from pg_index i join cols c on c.attname = 'id'
    where i.indrelid = t.id and i.indisprimary and i.indisvalid and i.indnkeyatts = 1
      and i.indkey[0] = c.attnum) as ticket_id_key,
  to_regprocedure('auth.uid()') is not null and (select count(*) = 3 from helpers h
    join pg_proc p on p.oid = to_regprocedure(h.signature) where p.prosecdef
      and p.proowner = 'postgres'::regrole and 'search_path=pg_catalog, pg_temp' = any(p.proconfig)
      and md5(replace(p.prosrc, chr(13), '')) = h.body_md5) as reviewed_helpers,
  exists (select 1 from pg_trigger where tgrelid = t.id and not tgisinternal
    and tgfoid = to_regprocedure('public.audit_ticket_changes()') and tgenabled in ('O','A')
    and (tgtype & 19) = 17 and (tgtype & 64) = 0 and tgattr = ''::int2vector and tgqual is null) as audit_on_every_update,
  not exists (select 1 from unnest(array['anon','authenticated','service_role']) r
    where has_schema_privilege(r,'public','CREATE')) as public_schema_locked,
  not exists (select 1 from unnest(array['anon','authenticated']) r
    where has_any_column_privilege(r,t.id,'UPDATE')) as direct_updates_revoked,
  (select count(*) from pg_proc where pronamespace = 'public'::regnamespace
    and proname = 'correct_advising_ticket_category') as existing_overloads,
  exists (select 1 from supabase_migrations.schema_migrations where version = '202611240001') as version_recorded,
  array(select attname from cols where attnotnull and not atthasdef and attidentity = '' and attgenerated = ''
    and attname not in ('student_id','category','description','status','priority')) as omitted_required_insert_columns,
  array(select pg_get_constraintdef(oid) from pg_constraint where conrelid = t.id and contype = 'c'
    and (select attnum from cols where attname = 'category') = any(conkey)) as category_checks,
  array(select pg_get_triggerdef(oid) from pg_trigger where tgrelid = t.id and not tgisinternal
    and (tgtype & 16) <> 0 and tgenabled in ('O','A') order by tgname) as update_triggers
from ticket t;
