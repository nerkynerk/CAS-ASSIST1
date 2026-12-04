-- Document requests and a general audit log (review finding M3, FR-09).
--
-- * audit_events is an append-only record of changes to operational content
--   (document requests, announcements, calendar events, rooms, room changes),
--   with the acting person. Tickets and accounts keep their dedicated logs.
-- * Document requests: a student cannot choose the status, remarks or handler;
--   staff may change only status and remarks, along an explicit workflow; every
--   status change notifies the student. Enforced by triggers, so all clients
--   follow the same rules.
begin;

create table public.audit_events (
  id bigint generated always as identity primary key,
  entity_type text not null check (entity_type in
    ('document_request', 'announcement', 'calendar_event', 'campus_room', 'spatial_log', 'knowledge_document')),
  entity_id text not null,
  action text not null check (action in ('insert', 'update', 'delete')),
  actor_id uuid references public.users_account_registry(id),
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default clock_timestamp()
);
create index audit_events_entity_idx on public.audit_events (entity_type, entity_id, created_at);
create index audit_events_created_idx on public.audit_events (created_at desc);

create trigger audit_events_append_only
before update or delete on public.audit_events
for each row execute function public.prevent_record_mutation();

alter table public.audit_events enable row level security;
revoke all on table public.audit_events from anon, authenticated;
grant select on table public.audit_events to authenticated;
create policy audit_events_admin_read on public.audit_events
  for select to authenticated
  using (public.current_profile_role() = 'super_admin' and public.has_active_cas_access());

-- TG_ARGV[0] = entity type, TG_ARGV[1] = key column.
create or replace function public.audit_row_change()
returns trigger language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare row_data jsonb := to_jsonb(coalesce(new, old));
begin
  insert into public.audit_events (entity_type, entity_id, action, actor_id, old_data, new_data)
  values (tg_argv[0], row_data ->> tg_argv[1], lower(tg_op), cas_internal.current_actor_id(),
    case when tg_op = 'INSERT' then null else to_jsonb(old) end,
    case when tg_op = 'DELETE' then null else to_jsonb(new) end);
  return null;
end $$;

create trigger document_requests_audit after insert or update or delete on public.document_requests
  for each row execute function public.audit_row_change('document_request', 'id');
create trigger announcements_audit after insert or update or delete on public.announcements
  for each row execute function public.audit_row_change('announcement', 'id');
create trigger academic_calendar_events_audit after insert or update or delete on public.academic_calendar_events
  for each row execute function public.audit_row_change('calendar_event', 'id');
create trigger campus_rooms_audit after insert or update or delete on public.campus_rooms
  for each row execute function public.audit_row_change('campus_room', 'code');
create trigger spatial_logs_audit after insert or update or delete on public.spatial_logs
  for each row execute function public.audit_row_change('spatial_log', 'id');

-- Document requests ----------------------------------------------------------------
create or replace function public.document_request_transition_allowed(p_from text, p_to text)
returns boolean language sql immutable
set search_path = pg_catalog, pg_temp
as $$
  select p_from = p_to or (p_from, p_to) in (
    ('submitted', 'under_evaluation'), ('submitted', 'rejected'),
    ('under_evaluation', 'action_required'), ('under_evaluation', 'processing'), ('under_evaluation', 'rejected'),
    ('action_required', 'under_evaluation'), ('action_required', 'processing'), ('action_required', 'rejected'),
    ('processing', 'ready_for_pickup'), ('processing', 'rejected'),
    ('ready_for_pickup', 'completed')
  )
$$;

create or replace function public.normalize_new_document_request()
returns trigger language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if not public.has_active_cas_access()
    or public.current_profile_role()::text is distinct from 'student'
    or new.student_id is distinct from auth.uid() then
    raise exception 'Verified active CAS student access required' using errcode = '42501';
  end if;
  new.status := 'submitted';
  new.remarks := null;
  new.handled_by := null;
  new.state := 'active';
  new.purpose := btrim(new.purpose);
  new.requested_at := now();
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists document_requests_normalize_insert on public.document_requests;
create trigger document_requests_normalize_insert
before insert on public.document_requests
for each row execute function public.normalize_new_document_request();

create or replace function public.guard_document_request_update()
returns trigger language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if (new.student_id, new.document_type, new.purpose, new.copies, new.requested_at, new.state)
     is distinct from (old.student_id, old.document_type, old.purpose, old.copies, old.requested_at, old.state) then
    raise exception 'Only the status and remarks of a document request can change' using errcode = '42501';
  end if;
  if not public.document_request_transition_allowed(old.status::text, new.status::text) then
    raise exception 'A % request cannot move to %', replace(old.status::text, '_', ' '), replace(new.status::text, '_', ' ')
      using errcode = '22023';
  end if;
  if new.status = 'rejected' and old.status <> 'rejected' and nullif(btrim(coalesce(new.remarks, '')), '') is null then
    raise exception 'Explain why the request is declined' using errcode = '22023';
  end if;
  new.remarks := nullif(btrim(coalesce(new.remarks, '')), '');
  new.handled_by := auth.uid();
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists document_requests_guard_update on public.document_requests;
create trigger document_requests_guard_update
before update on public.document_requests
for each row execute function public.guard_document_request_update();

create or replace function public.notify_document_request_status()
returns trigger language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare document_label text; status_text text;
begin
  if new.status is not distinct from old.status then
    return null;
  end if;
  document_label := case new.document_type::text
    when 'transcript_of_records' then 'Transcript of Records'
    when 'certificate_of_enrollment' then 'Certificate of Enrollment'
    when 'certificate_of_good_moral' then 'Certificate of Good Moral Character'
    when 'honorable_dismissal' then 'Honorable Dismissal'
    when 'diploma' then 'Diploma'
    else 'Document' end;
  status_text := case new.status::text
    when 'under_evaluation' then 'is under evaluation'
    when 'action_required' then 'needs something from you'
    when 'processing' then 'is being processed'
    when 'ready_for_pickup' then 'is ready for pickup'
    when 'completed' then 'is completed'
    when 'rejected' then 'was declined'
    else 'was updated' end;
  perform cas_internal.notify(new.student_id, 'document_update', document_label || ' request ' || status_text,
    case when new.status in ('action_required', 'rejected') then 'Open Document requests to read the note from CAS staff.'
         else 'Open Document requests for details.' end,
    '/documents', 'document_request', new.id);
  return null;
end $$;

drop trigger if exists document_requests_notify on public.document_requests;
create trigger document_requests_notify
after update of status on public.document_requests
for each row execute function public.notify_document_request_status();

revoke all on function public.audit_row_change() from public, anon, authenticated, service_role;
revoke all on function public.normalize_new_document_request() from public, anon, authenticated, service_role;
revoke all on function public.guard_document_request_update() from public, anon, authenticated, service_role;
revoke all on function public.notify_document_request_status() from public, anon, authenticated, service_role;
revoke all on function public.document_request_transition_allowed(text, text) from public, anon;
grant execute on function public.document_request_transition_allowed(text, text) to authenticated, service_role;

commit;
