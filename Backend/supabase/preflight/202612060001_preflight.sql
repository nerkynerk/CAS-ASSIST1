-- READ-ONLY preflight for 202612060001 (class removal and current-term schedules).
-- Run it in the Supabase SQL Editor of the project you will migrate. It changes nothing.
--
-- kind = 'problem'  : resolve before applying. No problem rows = ready.
-- kind = 'current term' and 'effect' : what the update will do to schedules, for you to check. Classes of any term
--   other than the current one leave faculty and student schedules (they stay in the database). If no term is
--   marked current, nothing leaves.
with prerequisites(signature) as (
  values ('public.get_my_class_schedule()'),
         ('public.publish_room_change(uuid,text,text,timestamptz,timestamptz,text)'),
         ('public.class_roster_overview(uuid,uuid)'),
         ('public.class_roster_import(uuid,uuid,text,text,jsonb,boolean)'),
         ('cas_internal.require_primary_admin(uuid,text)'),
         ('cas_internal.require_admin_authority(uuid)'),
         ('cas_internal.term_label(text,smallint)'),
         ('cas_internal.room_at(uuid,timestamptz)'),
         ('cas_internal.end_of_local_day(timestamptz)')
),
expected_audit(entity_type) as (
  values ('document_request'), ('announcement'), ('calendar_event'), ('campus_room'), ('spatial_log'),
         ('knowledge_document'), ('academic_term'), ('roster_import'), ('student_invitation'), ('registry_correction')
),
hosted_audit(entity_type) as (
  select m[1] from pg_constraint c, regexp_matches(pg_get_constraintdef(c.oid), '''([a-z_]+)''', 'g') m
  where c.conname = 'audit_events_entity_type_check' and c.conrelid = 'public.audit_events'::regclass
),
current_term as (
  select academic_year || '-' || semester as code from public.academic_terms where is_current
),
results(sort, kind, detail, classes) as (
  select 1, 'problem', 'Missing before this update: ' || signature, null::bigint
  from prerequisites where to_regprocedure(signature) is null
  union all
  select 1, 'problem', 'Audit entry type allowed on this project but not in the migration''s list (it would be dropped): ' || entity_type, null
  from hosted_audit where entity_type not in (select entity_type from expected_audit)
  union all
  select 1, 'problem', 'Audit entry type in the migration''s list but not allowed on this project yet: ' || entity_type, null
  from expected_audit where entity_type not in (select entity_type from hosted_audit)
  union all
  select 1, 'problem', 'Already applied: public.class_roster_remove_class exists', null
  where to_regprocedure('public.class_roster_remove_class(uuid,uuid,text)') is not null
  union all
  select 2, 'current term', coalesce((select code from current_term), 'none marked current: schedules keep every active class'), null
  union all
  select 3, 'effect', fa.term_code || case
      when not exists (select 1 from current_term) or fa.term_code = (select code from current_term) then ': stays on schedules'
      else ': leaves schedules' end,
    count(*)
  from public.faculty_assignments fa where fa.is_active group by fa.term_code
)
select kind, detail, classes from results order by sort, detail;
