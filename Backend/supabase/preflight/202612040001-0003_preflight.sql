-- READ-ONLY preflight for migrations 202612040001 (office visits), 202612040002 (estimate accuracy)
-- and 202612040003 (class rosters). Run it in the Supabase SQL Editor of the project you will migrate.
-- Generated from the repository's migrations up to 202612030002_in_person_visits.sql, the last one before these three. If the
-- project lacks an earlier migration these three rely on, its tables or functions show up below as missing.
-- It changes nothing. Every returned row is a problem to resolve BEFORE applying; no rows = ready.
-- Known, accepted drift: the hosted role and lifecycle types are named rbac_role_tier and lifecycle_state
-- (local: app_role and account_lifecycle). They have the same labels and are treated as equal here.
with expected_columns(schema_name, table_name, column_name, local_type) as (
  values
    ('public', 'academic_terms', 'id', 'uuid'),
    ('public', 'academic_terms', 'academic_year', 'text'),
    ('public', 'academic_terms', 'semester', 'int2'),
    ('public', 'academic_terms', 'starts_on', 'date'),
    ('public', 'academic_terms', 'ends_on', 'date'),
    ('public', 'academic_terms', 'is_current', 'bool'),
    ('public', 'academic_terms', 'roster_complete_at', 'timestamptz'),
    ('public', 'academic_terms', 'roster_complete_by', 'uuid'),
    ('public', 'academic_terms', 'created_by', 'uuid'),
    ('public', 'academic_terms', 'created_at', 'timestamptz'),
    ('public', 'academic_terms', 'updated_at', 'timestamptz'),
    ('public', 'advising_desks', 'id', 'int2'),
    ('public', 'advising_desks', 'name', 'text'),
    ('public', 'advising_desks', 'is_active', 'bool'),
    ('public', 'advising_desks', 'sort_order', 'int2'),
    ('public', 'advising_ticket_pipeline', 'id', 'uuid'),
    ('public', 'advising_ticket_pipeline', 'student_id', 'uuid'),
    ('public', 'advising_ticket_pipeline', 'category', 'text'),
    ('public', 'advising_ticket_pipeline', 'description', 'text'),
    ('public', 'advising_ticket_pipeline', 'status', 'text'),
    ('public', 'advising_ticket_pipeline', 'priority', 'text'),
    ('public', 'advising_ticket_pipeline', 'state', 'text'),
    ('public', 'advising_ticket_pipeline', 'created_at', 'timestamptz'),
    ('public', 'advising_ticket_pipeline', 'updated_at', 'timestamptz'),
    ('public', 'advising_ticket_pipeline', 'resolved_at', 'timestamptz'),
    ('public', 'advising_ticket_pipeline', 'public_note', 'text'),
    ('public', 'advising_ticket_pipeline', 'assigned_office', 'text'),
    ('public', 'advising_ticket_pipeline', 'assigned_to', 'uuid'),
    ('public', 'advising_ticket_pipeline', 'flagged', 'bool'),
    ('public', 'advising_ticket_pipeline', 'origin', 'text'),
    ('public', 'advising_ticket_pipeline', 'idempotency_key', 'uuid'),
    ('public', 'advising_ticket_pipeline', 'reference_no', 'int8'),
    ('public', 'advising_ticket_pipeline', 'student_outcome', 'text'),
    ('public', 'advising_ticket_pipeline', 'student_outcome_at', 'timestamptz'),
    ('public', 'advising_visits', 'id', 'uuid'),
    ('public', 'advising_visits', 'ticket_id', 'uuid'),
    ('public', 'advising_visits', 'student_id', 'uuid'),
    ('public', 'advising_visits', 'desk_id', 'int2'),
    ('public', 'advising_visits', 'status', 'text'),
    ('public', 'advising_visits', 'queued_by', 'uuid'),
    ('public', 'advising_visits', 'queued_at', 'timestamptz'),
    ('public', 'advising_visits', 'called_by', 'uuid'),
    ('public', 'advising_visits', 'called_at', 'timestamptz'),
    ('public', 'advising_visits', 'call_key', 'uuid'),
    ('public', 'advising_visits', 'call_notification_id', 'uuid'),
    ('public', 'advising_visits', 'arrived_at', 'timestamptz'),
    ('public', 'advising_visits', 'serving_by', 'uuid'),
    ('public', 'advising_visits', 'serving_at', 'timestamptz'),
    ('public', 'advising_visits', 'closed_by', 'uuid'),
    ('public', 'advising_visits', 'closed_at', 'timestamptz'),
    ('public', 'advising_visits', 'updated_at', 'timestamptz'),
    ('public', 'campus_rooms', 'code', 'text'),
    ('public', 'campus_rooms', 'name', 'text'),
    ('public', 'campus_rooms', 'building', 'text'),
    ('public', 'campus_rooms', 'is_active', 'bool'),
    ('public', 'campus_rooms', 'created_by', 'uuid'),
    ('public', 'campus_rooms', 'created_at', 'timestamptz'),
    ('public', 'campus_rooms', 'updated_at', 'timestamptz'),
    ('public', 'faculty_assignments', 'id', 'uuid'),
    ('public', 'faculty_assignments', 'faculty_id', 'uuid'),
    ('public', 'faculty_assignments', 'subject_code', 'text'),
    ('public', 'faculty_assignments', 'subject_title', 'text'),
    ('public', 'faculty_assignments', 'section_code', 'text'),
    ('public', 'faculty_assignments', 'block_code', 'text'),
    ('public', 'faculty_assignments', 'room', 'text'),
    ('public', 'faculty_assignments', 'day_pattern', 'text'),
    ('public', 'faculty_assignments', 'starts_at', 'time'),
    ('public', 'faculty_assignments', 'ends_at', 'time'),
    ('public', 'faculty_assignments', 'term_code', 'text'),
    ('public', 'faculty_assignments', 'is_active', 'bool'),
    ('public', 'faculty_assignments', 'created_at', 'timestamptz'),
    ('public', 'faculty_assignments', 'updated_at', 'timestamptz'),
    ('public', 'faculty_assignments', 'meeting_days', '_int2'),
    ('public', 'student_enrollments', 'id', 'uuid'),
    ('public', 'student_enrollments', 'student_id', 'uuid'),
    ('public', 'student_enrollments', 'assignment_id', 'uuid'),
    ('public', 'student_enrollments', 'enrolled_at', 'timestamptz'),
    ('public', 'student_enrollments', 'state', 'text'),
    ('public', 'student_registry', 'id', 'uuid'),
    ('public', 'student_registry', 'student_number', 'text'),
    ('public', 'student_registry', 'institutional_email', 'text'),
    ('public', 'student_registry', 'first_name', 'text'),
    ('public', 'student_registry', 'middle_name', 'text'),
    ('public', 'student_registry', 'last_name', 'text'),
    ('public', 'student_registry', 'account_id', 'uuid'),
    ('public', 'student_registry', 'created_at', 'timestamptz'),
    ('public', 'student_registry', 'updated_at', 'timestamptz'),
    ('public', 'student_term_enrollments', 'id', 'uuid'),
    ('public', 'student_term_enrollments', 'registry_id', 'uuid'),
    ('public', 'student_term_enrollments', 'term_id', 'uuid'),
    ('public', 'student_term_enrollments', 'program_code', 'text'),
    ('public', 'student_term_enrollments', 'year_level', 'int2'),
    ('public', 'student_term_enrollments', 'block_code', 'text'),
    ('public', 'student_term_enrollments', 'enrollment_status', 'text'),
    ('public', 'student_term_enrollments', 'source_batch_id', 'uuid'),
    ('public', 'student_term_enrollments', 'created_at', 'timestamptz'),
    ('public', 'student_term_enrollments', 'updated_at', 'timestamptz'),
    ('public', 'ticket_messages', 'id', 'uuid'),
    ('public', 'ticket_messages', 'ticket_id', 'uuid'),
    ('public', 'ticket_messages', 'author_id', 'uuid'),
    ('public', 'ticket_messages', 'author_role', 'text'),
    ('public', 'ticket_messages', 'kind', 'text'),
    ('public', 'ticket_messages', 'body', 'text'),
    ('public', 'ticket_messages', 'created_at', 'timestamptz'),
    ('public', 'ticket_status_history', 'id', 'int8'),
    ('public', 'ticket_status_history', 'ticket_id', 'uuid'),
    ('public', 'ticket_status_history', 'status', 'text'),
    ('public', 'ticket_status_history', 'entered_at', 'timestamptz'),
    ('public', 'ticket_status_history', 'left_at', 'timestamptz'),
    ('public', 'ticket_status_history', 'actor_id', 'uuid'),
    ('public', 'user_notifications', 'id', 'uuid'),
    ('public', 'user_notifications', 'user_id', 'uuid'),
    ('public', 'user_notifications', 'kind', 'text'),
    ('public', 'user_notifications', 'title', 'text'),
    ('public', 'user_notifications', 'body', 'text'),
    ('public', 'user_notifications', 'link', 'text'),
    ('public', 'user_notifications', 'entity_type', 'text'),
    ('public', 'user_notifications', 'entity_id', 'uuid'),
    ('public', 'user_notifications', 'created_at', 'timestamptz'),
    ('public', 'user_notifications', 'read_at', 'timestamptz'),
    ('public', 'user_notifications', 'push_status', 'text'),
    ('public', 'user_notifications', 'push_attempted_at', 'timestamptz'),
    ('public', 'users_account_registry', 'id', 'uuid'),
    ('public', 'users_account_registry', 'email', 'text'),
    ('public', 'users_account_registry', 'display_name', 'text'),
    ('public', 'users_account_registry', 'role', 'app_role'),
    ('public', 'users_account_registry', 'state', 'account_lifecycle'),
    ('public', 'users_account_registry', 'created_at', 'timestamptz'),
    ('public', 'users_account_registry', 'updated_at', 'timestamptz'),
    ('public', 'users_account_registry', 'verification_status', 'verification_status'),
    ('public', 'users_account_registry', 'program_code', 'text'),
    ('public', 'users_account_registry', 'year_level', 'int2'),
    ('public', 'users_account_registry', 'verified_at', 'timestamptz'),
    ('public', 'users_account_registry', 'verified_by', 'uuid'),
    ('public', 'users_account_registry', 'rejection_reason', 'text'),
    ('public', 'users_account_registry', 'student_number', 'text'),
    ('public', 'users_account_registry', 'deleted_at', 'timestamptz'),
    ('public', 'users_account_registry', 'deleted_by', 'uuid'),
    ('public', 'users_account_registry', 'profile_completed_at', 'timestamptz'),
    ('public', 'users_account_registry', 'avatar_path', 'text'),
    ('public', 'users_account_registry', 'avatar_updated_at', 'timestamptz')
),
expected_functions(schema_name, function_name, identity_args) as (
  values
    ('cas_internal', 'add_ticket_message', 'p_ticket_id uuid, p_author uuid, p_role text, p_kind text, p_body text, p_min_length integer'),
    ('cas_internal', 'claim_if_unassigned', 'p_ticket advising_ticket_pipeline, p_actor uuid'),
    ('cas_internal', 'current_actor_id', ''),
    ('cas_internal', 'lock_open_ticket', 'p_ticket_id uuid'),
    ('cas_internal', 'notify', 'p_user uuid, p_kind text, p_title text, p_body text, p_link text, p_entity_type text, p_entity_id uuid'),
    ('cas_internal', 'office_hours', ''),
    ('cas_internal', 'require_admin_authority', 'p_actor uuid'),
    ('cas_internal', 'require_primary_admin', 'p_actor uuid, p_message text'),
    ('cas_internal', 'require_ticket_staff', ''),
    ('cas_internal', 'term_label', 'p_academic_year text, p_semester smallint'),
    ('cas_internal', 'ticket_label', 'p_reference_no bigint'),
    ('cas_internal', 'visit_json', 'p_visit advising_visits'),
    ('public', 'cas_office_minutes', 'p_start timestamp with time zone, p_end timestamp with time zone'),
    ('public', 'current_profile_role', ''),
    ('public', 'has_active_cas_access', ''),
    ('public', 'has_cas_history_access', ''),
    ('public', 'is_staff_or_admin', ''),
    ('public', 'parse_day_pattern', 'p_pattern text'),
    ('public', 'set_updated_at', ''),
    ('public', 'staff_desk_queue', 'p_desk_id smallint')
),
created_by_these_migrations(schema_name, object_name) as (
  values
    ('cas_internal', 'appointment_json'),
    ('cas_internal', 'class_row_creates_class'),
    ('cas_internal', 'day_pattern_is_clear'),
    ('cas_internal', 'lock_bookable_slot'),
    ('cas_internal', 'office_time_label'),
    ('cas_internal', 'office_visit_staff'),
    ('cas_internal', 'office_visit_state'),
    ('cas_internal', 'office_zone'),
    ('cas_internal', 'require_student_owner'),
    ('cas_internal', 'slot_json'),
    ('cas_internal', 'try_time'),
    ('public', 'appointment_slots'),
    ('public', 'book_office_visit'),
    ('public', 'cancel_office_visit_booking'),
    ('public', 'check_in_office_visit'),
    ('public', 'class_roster_import'),
    ('public', 'class_roster_imports'),
    ('public', 'class_roster_overview'),
    ('public', 'close_office_visits_on_resolve'),
    ('public', 'get_queue_estimate_accuracy'),
    ('public', 'office_visit_appointments'),
    ('public', 'office_visit_for_ticket'),
    ('public', 'office_visit_request_slots'),
    ('public', 'office_visit_requests'),
    ('public', 'queue_estimate_snapshots'),
    ('public', 'record_queue_estimate'),
    ('public', 'request_office_visit'),
    ('public', 'reschedule_office_visit'),
    ('public', 'staff_add_appointment_slot'),
    ('public', 'staff_cancel_appointment_slot'),
    ('public', 'staff_list_appointment_slots'),
    ('public', 'withdraw_office_visit_request')
),
type_alias(local_type, hosted_type) as (
  values ('app_role', 'rbac_role_tier'), ('_app_role', '_rbac_role_tier'), ('account_lifecycle', 'lifecycle_state')
),
column_problems as (
  select 'missing column' as problem, e.schema_name || '.' || e.table_name || '.' || e.column_name as object,
         'expected type ' || e.local_type as detail
  from expected_columns e
  left join information_schema.columns c
    on c.table_schema = e.schema_name and c.table_name = e.table_name and c.column_name = e.column_name
  where c.column_name is null
  union all
  select 'different column type', e.schema_name || '.' || e.table_name || '.' || e.column_name,
         'repository ' || e.local_type || ', live ' || c.udt_name
  from expected_columns e
  join information_schema.columns c
    on c.table_schema = e.schema_name and c.table_name = e.table_name and c.column_name = e.column_name
  where c.udt_name <> e.local_type
    and not exists (select 1 from type_alias a where a.local_type = e.local_type and a.hosted_type = c.udt_name)
),
function_problems as (
  select 'missing function' as problem, f.schema_name || '.' || f.function_name || '(' || f.identity_args || ')' as object,
         'these migrations call it' as detail
  from expected_functions f
  where not exists (
    select 1 from pg_proc p join pg_namespace s on s.oid = p.pronamespace
    where s.nspname = f.schema_name and p.proname = f.function_name
      and replace(replace(pg_get_function_identity_arguments(p.oid), 'rbac_role_tier', 'app_role'), 'lifecycle_state', 'account_lifecycle') = f.identity_args)
),
already_present as (
  select 'already exists' as problem, c.schema_name || '.' || c.object_name as object,
         'these migrations create it; find out where it came from before applying' as detail
  from created_by_these_migrations c
  where exists (select 1 from pg_class r join pg_namespace s on s.oid = r.relnamespace where s.nspname = c.schema_name and r.relname = c.object_name)
     or exists (select 1 from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = c.schema_name and p.proname = c.object_name)
),
-- Migration 202612040001 replaces these two check constraints BY NAME to add one value each. If the live
-- constraint has another name, the old one would stay and keep refusing the new values.
kind_constraints as (
  select 'kind check constraint not found by name' as problem, t.tbl as object,
         'expected constraint ' || t.conname || '; live check constraints on kind: ' ||
         coalesce((select string_agg(c.conname, ', ') from pg_constraint c
                   where c.conrelid = to_regclass(t.tbl) and c.contype = 'c' and pg_get_constraintdef(c.oid) like '%kind%'), 'none') as detail
  from (values ('public.ticket_messages', 'ticket_messages_kind_check'), ('public.user_notifications', 'user_notifications_kind_check')) t(tbl, conname)
  where not exists (select 1 from pg_constraint c where c.conrelid = to_regclass(t.tbl) and c.conname = t.conname)
  union all
  select 'extra kind check constraint', c.conrelid::regclass::text, c.conname || ' would still refuse the new kinds'
  from pg_constraint c
  where c.conrelid in (to_regclass('public.ticket_messages'), to_regclass('public.user_notifications'))
    and c.contype = 'c' and pg_get_constraintdef(c.oid) like '%kind%'
    and c.conname not in ('ticket_messages_kind_check', 'user_notifications_kind_check')
)
select * from column_problems
union all select * from function_problems
union all select * from already_present
union all select * from kind_constraints
order by 1, 2;

-- For reference, the constraint definitions the repository expects before 202612040001:
--   ticket_messages.ticket_messages_kind_check: CHECK ((kind = ANY (ARRAY['message'::text, 'info_request'::text, 'reply'::text, 'resolution'::text])))
--   user_notifications.user_notifications_kind_check: CHECK ((kind = ANY (ARRAY['room_change'::text, 'ticket_update'::text, 'ticket_message'::text, 'document_update'::text, 'account'::text, 'document_message'::text, 'queue_position'::text, 'announcement'::text, 'visit_call'::text])))
