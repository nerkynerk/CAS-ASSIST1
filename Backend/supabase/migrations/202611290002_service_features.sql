-- Service features approved by the project owner on November 29, 2026
-- (docs/reviewer/PLAN_SERVICE_FEATURES.md):
--   1. Messages on document requests
--   2. "Document follow-up" advising type retired (document concerns go to Document requests)
--   3. "You're almost up" queue alerts
--   4. Overdue flags for staff (office-hour aging)
--   5. Acknowledgement of required announcements
--   6. Student confirmation after resolution, with reopening within 7 days
--   7. Office open/closed status for students
-- Additive only. Row-level security stays enabled on every table. Run once in the SQL Editor.
begin;

-- 0. Notification types ----------------------------------------------------------------
alter table public.user_notifications drop constraint if exists user_notifications_kind_check;
alter table public.user_notifications add constraint user_notifications_kind_check check (kind in (
  'room_change', 'ticket_update', 'ticket_message', 'document_update', 'account',
  'document_message', 'queue_position', 'announcement'));

-- 1. Messages on document requests -----------------------------------------------------
create table if not exists public.document_request_messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.document_requests(id) on delete cascade,
  author_id uuid not null references public.users_account_registry(id),
  author_role text not null check (author_role in ('student', 'staff')),
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists document_request_messages_request_idx
  on public.document_request_messages (request_id, created_at);

drop trigger if exists document_request_messages_append_only on public.document_request_messages;
create trigger document_request_messages_append_only
before update or delete on public.document_request_messages
for each row execute function public.prevent_record_mutation();

alter table public.document_request_messages enable row level security;
revoke all on table public.document_request_messages from anon, authenticated;
grant select on table public.document_request_messages to authenticated;
drop policy if exists document_request_messages_read on public.document_request_messages;
create policy document_request_messages_read on public.document_request_messages
  for select to authenticated using (
    public.has_cas_history_access() and (
      public.is_staff_or_admin()
      or exists (select 1 from public.document_requests r where r.id = request_id and r.student_id = auth.uid())
    )
  );

create or replace function cas_internal.document_label(p_type text)
returns text language sql immutable
set search_path = pg_catalog, pg_temp
as $$
  select case p_type
    when 'transcript_of_records' then 'Transcript of Records'
    when 'certificate_of_enrollment' then 'Certificate of Enrollment'
    when 'certificate_of_good_moral' then 'Certificate of Good Moral Character'
    when 'honorable_dismissal' then 'Honorable Dismissal'
    when 'diploma' then 'Diploma'
    else 'Document' end
$$;

-- Writes go through this function: the owner student or authorized CAS staff, open requests only.
create or replace function public.post_document_request_message(p_request_id uuid, p_message text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  actor uuid := auth.uid();
  actor_role text := public.current_profile_role()::text;
  request public.document_requests%rowtype;
  body text := btrim(coalesce(p_message, ''));
  message_id uuid;
begin
  if not public.has_active_cas_access() or actor_role not in ('student', 'staff', 'super_admin') then
    raise exception 'Verified active CAS access required' using errcode = '42501';
  end if;
  select * into request from public.document_requests where id = p_request_id and state = 'active' for update;
  if not found or (actor_role = 'student' and request.student_id is distinct from actor) then
    raise exception 'Document request not found' using errcode = 'P0002';
  end if;
  if request.status::text in ('completed', 'rejected') then
    raise exception 'This document request is closed. Submit a new request if you still need the document.' using errcode = '55000';
  end if;
  if char_length(body) not between 1 and 2000 then
    raise exception 'Write a message of 1 to 2000 characters' using errcode = '22023';
  end if;
  insert into public.document_request_messages (request_id, author_id, author_role, body)
  values (request.id, actor, case when actor_role = 'student' then 'student' else 'staff' end, body)
  returning id into message_id;
  -- A student's answer to "needs something from you" sends the request back to staff for evaluation.
  if actor_role = 'student' and request.status::text = 'action_required' then
    update public.document_requests set status = 'under_evaluation' where id = request.id;
  end if;
  return jsonb_build_object('id', message_id, 'request_id', request.id);
end $$;

-- The other side is told a message arrived; the notice never quotes the message.
create or replace function public.notify_document_request_message()
returns trigger language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare request public.document_requests%rowtype; label text;
begin
  select * into request from public.document_requests where id = new.request_id;
  label := cas_internal.document_label(request.document_type::text);
  if new.author_role = 'staff' then
    perform cas_internal.notify(request.student_id, 'document_message', 'New message about your ' || label || ' request',
      'CAS staff wrote to you. Open Document requests to read it.', '/documents', 'document_request', request.id);
  elsif request.handled_by is not null then
    perform cas_internal.notify(request.handled_by, 'document_message', 'Student replied on a ' || label || ' request',
      'Open Document requests to read the reply.', '/admin?tab=documents', 'document_request', request.id);
  end if;
  return null;
end $$;

drop trigger if exists document_request_messages_notify on public.document_request_messages;
create trigger document_request_messages_notify
after insert on public.document_request_messages
for each row execute function public.notify_document_request_message();

-- Status notices as before, except a change the student caused (replying to "needs something from you").
create or replace function public.notify_document_request_status()
returns trigger language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare status_text text;
begin
  if new.status is not distinct from old.status or cas_internal.current_actor_id() is not distinct from new.student_id then
    return null;
  end if;
  status_text := case new.status::text
    when 'under_evaluation' then 'is under evaluation'
    when 'action_required' then 'needs something from you'
    when 'processing' then 'is being processed'
    when 'ready_for_pickup' then 'is ready for pickup'
    when 'completed' then 'is completed'
    when 'rejected' then 'was declined'
    else 'was updated' end;
  perform cas_internal.notify(new.student_id, 'document_update',
    cas_internal.document_label(new.document_type::text) || ' request ' || status_text,
    case when new.status in ('action_required', 'rejected') then 'Open Document requests to read the note from CAS staff.'
         else 'Open Document requests for details.' end,
    '/documents', 'document_request', new.id);
  return null;
end $$;

-- 2. Retire the overlapping advising type ------------------------------------------------
-- Existing requests keep the category and stay readable; it is no longer offered for new requests.
update public.advising_categories set is_active = false where code = 'document_request';

-- 3. "You're almost up" ------------------------------------------------------------------
insert into public.system_settings (key, value, description)
values ('queue_near_front_position', '3'::jsonb,
  'Students are told once when their waiting advising request reaches this place in line or better.')
on conflict (key) do nothing;

create table if not exists public.ticket_queue_alerts (
  ticket_id uuid primary key references public.advising_ticket_pipeline(id) on delete cascade,
  position integer not null,
  notified_at timestamptz not null default now()
);
alter table public.ticket_queue_alerts enable row level security;
revoke all on table public.ticket_queue_alerts from anon, authenticated;

create or replace function public.notify_queue_near_front()
returns trigger language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  near integer := coalesce((select (value #>> '{}')::integer from public.system_settings where key = 'queue_near_front_position'), 3);
  waiting record;
begin
  if old.status <> 'submitted' or new.status = 'submitted' then
    return null;
  end if;
  for waiting in
    select w.id, w.student_id, w.reference_no, w.position from (
      select t.id, t.student_id, t.reference_no, row_number() over (order by t.created_at, t.reference_no) as position
      from public.advising_ticket_pipeline t
      where t.status = 'submitted' and t.state = 'active'
    ) w
    where w.position <= near
      and not exists (select 1 from public.ticket_queue_alerts a where a.ticket_id = w.id)
  loop
    insert into public.ticket_queue_alerts (ticket_id, position) values (waiting.id, waiting.position)
    on conflict (ticket_id) do nothing;
    perform cas_internal.notify(waiting.student_id, 'queue_position',
      case when waiting.position = 1 then 'You are next in line for ' || cas_internal.ticket_label(waiting.reference_no)
           else 'You are number ' || waiting.position || ' in line for ' || cas_internal.ticket_label(waiting.reference_no) end,
      'Open the request to see the estimated wait. Estimates can change.', '/ticket/' || waiting.id, 'ticket', waiting.id);
  end loop;
  return null;
end $$;

drop trigger if exists advising_ticket_queue_near_front on public.advising_ticket_pipeline;
create trigger advising_ticket_queue_near_front
after update of status on public.advising_ticket_pipeline
for each row execute function public.notify_queue_near_front();

-- 4. Overdue flags -------------------------------------------------------------------------
insert into public.system_settings (key, value, description)
values ('ticket_aging_thresholds', '{"amberOfficeMinutes":480,"redOfficeMinutes":1440}'::jsonb,
  'Office minutes a request may wait in Submitted or Under Evaluation before it is flagged amber, then red.')
on conflict (key) do nothing;

-- Office minutes each open request has spent in its current stage. Staff and administrators only.
-- Action Required waits on the student and is never flagged.
create or replace function public.staff_ticket_aging()
returns table (ticket_id uuid, status text, office_minutes numeric, level text)
language plpgsql stable security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  limits jsonb := coalesce((select value from public.system_settings where key = 'ticket_aging_thresholds'),
                           '{"amberOfficeMinutes":480,"redOfficeMinutes":1440}'::jsonb);
  amber numeric := (limits ->> 'amberOfficeMinutes')::numeric;
  red numeric := (limits ->> 'redOfficeMinutes')::numeric;
begin
  perform cas_internal.require_ticket_staff();
  return query
    select t.id, t.status::text, round(m.minutes, 1),
      case when m.minutes >= red then 'red' when m.minutes >= amber then 'amber' else 'ok' end
    from public.advising_ticket_pipeline t
    cross join lateral (
      select public.cas_office_minutes(
        coalesce((select h.entered_at from public.ticket_status_history h
                  where h.ticket_id = t.id and h.left_at is null order by h.entered_at desc limit 1), t.created_at),
        now()) as minutes
    ) m
    where t.state = 'active' and t.status in ('submitted', 'under_evaluation');
end $$;

-- 5. Required-announcement acknowledgement ------------------------------------------------
alter table public.announcements add column if not exists requires_acknowledgement boolean not null default false;

create table if not exists public.announcement_acknowledgements (
  announcement_id uuid not null references public.announcements(id) on delete cascade,
  user_id uuid not null references public.users_account_registry(id) on delete cascade,
  acknowledged_at timestamptz not null default now(),
  primary key (announcement_id, user_id)
);
alter table public.announcement_acknowledgements enable row level security;
revoke all on table public.announcement_acknowledgements from anon, authenticated;
grant select on table public.announcement_acknowledgements to authenticated;
drop policy if exists announcement_acknowledgements_own_read on public.announcement_acknowledgements;
create policy announcement_acknowledgements_own_read on public.announcement_acknowledgements
  for select to authenticated using (user_id = auth.uid());

create or replace function public.acknowledge_announcement(p_announcement_id uuid)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare item public.announcements%rowtype; role_now public.app_role := public.current_profile_role();
begin
  if not public.has_active_cas_access() then
    raise exception 'Verified active CAS access required' using errcode = '42501';
  end if;
  select * into item from public.announcements a
    where a.id = p_announcement_id and a.state = 'published' and a.requires_acknowledgement
      and (a.publish_at is null or a.publish_at <= now()) and (a.expires_at is null or a.expires_at > now())
      and role_now = any(a.audience_roles);
  if not found then
    raise exception 'Notice not found' using errcode = 'P0002';
  end if;
  insert into public.announcement_acknowledgements (announcement_id, user_id) values (item.id, auth.uid())
  on conflict (announcement_id, user_id) do nothing;
  return jsonb_build_object('announcement_id', item.id, 'acknowledged', true);
end $$;

-- Counts only (never a list of names): confirmed, and the active accounts in the notice's audience roles.
create or replace function public.announcement_acknowledgement_summary(p_announcement_ids uuid[])
returns table (announcement_id uuid, acknowledged bigint, audience bigint)
language plpgsql stable security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  perform cas_internal.require_ticket_staff();
  return query
    select a.id,
      (select count(*) from public.announcement_acknowledgements k where k.announcement_id = a.id),
      case when a.audience_block_codes is null or cardinality(a.audience_block_codes) = 0 then
        (select count(*) from public.users_account_registry u where u.role = any(a.audience_roles) and u.state = 'active')
      end
    from public.announcements a
    where a.id = any(p_announcement_ids) and a.requires_acknowledgement;
end $$;

-- 6. Confirm before closing ------------------------------------------------------------------
alter table public.advising_ticket_pipeline
  add column if not exists student_outcome text,
  add column if not exists student_outcome_at timestamptz;
alter table public.advising_ticket_pipeline drop constraint if exists advising_ticket_pipeline_student_outcome_check;
alter table public.advising_ticket_pipeline
  add constraint advising_ticket_pipeline_student_outcome_check check (student_outcome is null or student_outcome in ('solved', 'needs_help'));

-- The original transitions, plus Resolved -> Under Evaluation only when record_ticket_outcome reopens
-- the request. Reopening clears resolved_at; a new resolution clears the previous answer so the
-- student can confirm again.
create or replace function public.validate_ticket_transition()
returns trigger language plpgsql
as $$
begin
  if old.status = new.status then return new; end if;
  if not (
    (old.status = 'submitted' and new.status in ('under_evaluation', 'resolved')) or
    (old.status = 'under_evaluation' and new.status in ('action_required', 'resolved')) or
    (old.status = 'action_required' and new.status in ('under_evaluation', 'resolved')) or
    (old.status = 'resolved' and new.status = 'under_evaluation'
       and coalesce(current_setting('cas_assist.reopen_ticket', true), '') = new.id::text)
  ) then raise exception 'Invalid advising status transition'; end if;
  if new.status = 'resolved' then
    new.resolved_at = coalesce(new.resolved_at, now());
    new.student_outcome = null;
    new.student_outcome_at = null;
  end if;
  if old.status = 'resolved' then
    new.resolved_at = null;
  end if;
  return new;
end $$;

create or replace function public.record_ticket_outcome(p_ticket_id uuid, p_outcome text, p_note text default null)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare student uuid := auth.uid(); ticket public.advising_ticket_pipeline%rowtype; note text := btrim(coalesce(p_note, ''));
begin
  if not public.has_active_cas_access() or public.current_profile_role()::text is distinct from 'student' then
    raise exception 'Verified active CAS student access required' using errcode = '42501';
  end if;
  if p_outcome not in ('solved', 'needs_help') then
    raise exception 'Choose solved or needs help' using errcode = '22023';
  end if;
  ticket := cas_internal.lock_open_ticket(p_ticket_id);
  if ticket.student_id is distinct from student then
    raise exception 'Advising request not found' using errcode = 'P0002';
  end if;
  if ticket.status <> 'resolved' then
    raise exception 'Only a resolved request can be confirmed' using errcode = '55000';
  end if;
  if ticket.student_outcome is not null then
    raise exception 'You already answered for this resolution' using errcode = '55000';
  end if;
  if p_outcome = 'solved' then
    update public.advising_ticket_pipeline set student_outcome = 'solved', student_outcome_at = now() where id = ticket.id;
    return jsonb_build_object('id', ticket.id, 'status', 'resolved', 'outcome', 'solved');
  end if;
  if ticket.resolved_at is null or ticket.resolved_at < now() - interval '7 days' then
    raise exception 'This request was resolved more than 7 days ago. Submit a new request instead.' using errcode = '55000';
  end if;
  if char_length(note) not between 10 and 5000 then
    raise exception 'Tell CAS staff what is still needed in 10 to 5000 characters' using errcode = '22023';
  end if;
  perform cas_internal.add_ticket_message(ticket.id, student, 'student', 'message', note, 10);
  perform set_config('cas_assist.reopen_ticket', ticket.id::text, true);
  update public.advising_ticket_pipeline
    set status = 'under_evaluation', student_outcome = 'needs_help', student_outcome_at = now(), updated_at = now()
    where id = ticket.id;
  perform set_config('cas_assist.reopen_ticket', '', true);
  if ticket.assigned_to is not null then
    perform cas_internal.notify(ticket.assigned_to, 'ticket_update', 'Student reopened ' || cas_internal.ticket_label(ticket.reference_no),
      'The student still needs help. Open the request to read their note.', '/ticket/' || ticket.id, 'ticket', ticket.id);
  end if;
  return jsonb_build_object('id', ticket.id, 'status', 'under_evaluation', 'outcome', 'needs_help');
end $$;

-- 7. Office status ----------------------------------------------------------------------------
-- Open, on break or closed right now on the CAS office calendar, with today's holiday if any, and
-- the next change. Holidays come from published academic calendar entries.
create or replace function public.get_office_status()
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  hours jsonb := cas_internal.office_hours();
  tz text := coalesce(hours ->> 'timezone', 'Asia/Manila');
  local_now timestamp := now() at time zone tz;
  today date := local_now::date;
  office_days integer[] := array(select jsonb_array_elements_text(hours -> 'days')::integer);
  open_t time := (hours ->> 'open')::time;
  close_t time := (hours ->> 'close')::time;
  break_start time := nullif(hours ->> 'breakStart', '')::time;
  break_end time := nullif(hours ->> 'breakEnd', '')::time;
  holiday_title text;
  next_day date;
  i integer;
begin
  if auth.uid() is null then
    raise exception 'Sign in required' using errcode = '42501';
  end if;
  select e.title into holiday_title from public.academic_calendar_events e
    where e.category = 'holiday' and e.state = 'published'
      and (e.starts_at at time zone tz)::date <= today
      and (coalesce(e.ends_at, e.starts_at) at time zone tz)::date >= today
    order by e.starts_at limit 1;

  if holiday_title is null and extract(isodow from today)::integer = any(office_days) then
    if local_now::time >= open_t and local_now::time < close_t then
      if break_start is not null and local_now::time >= break_start and local_now::time < break_end then
        return jsonb_build_object('state', 'break', 'until', ((today + break_end) at time zone tz), 'timezone', tz, 'hours', hours);
      end if;
      return jsonb_build_object('state', 'open',
        'until', ((today + case when break_start is not null and local_now::time < break_start then break_start else close_t end) at time zone tz),
        'timezone', tz, 'hours', hours);
    end if;
  end if;

  -- Closed: find the next opening within two weeks, skipping non-office days and holidays.
  for i in 0..14 loop
    next_day := today + i;
    continue when not (extract(isodow from next_day)::integer = any(office_days));
    continue when i = 0 and (holiday_title is not null or local_now::time >= open_t);
    continue when exists (select 1 from public.academic_calendar_events e
      where e.category = 'holiday' and e.state = 'published'
        and (e.starts_at at time zone tz)::date <= next_day
        and (coalesce(e.ends_at, e.starts_at) at time zone tz)::date >= next_day);
    return jsonb_build_object('state', 'closed', 'holiday', holiday_title,
      'next_open', ((next_day + open_t) at time zone tz), 'timezone', tz, 'hours', hours);
  end loop;
  return jsonb_build_object('state', 'closed', 'holiday', holiday_title, 'next_open', null, 'timezone', tz, 'hours', hours);
end $$;

-- Privileges ------------------------------------------------------------------------------------
revoke all on function cas_internal.document_label(text) from public, anon, authenticated;
revoke all on function public.notify_document_request_message() from public, anon, authenticated, service_role;
revoke all on function public.notify_queue_near_front() from public, anon, authenticated, service_role;
revoke all on function public.post_document_request_message(uuid, text) from public, anon;
revoke all on function public.staff_ticket_aging() from public, anon;
revoke all on function public.acknowledge_announcement(uuid) from public, anon;
revoke all on function public.announcement_acknowledgement_summary(uuid[]) from public, anon;
revoke all on function public.record_ticket_outcome(uuid, text, text) from public, anon;
revoke all on function public.get_office_status() from public, anon;
grant execute on function public.post_document_request_message(uuid, text) to authenticated;
grant execute on function public.staff_ticket_aging() to authenticated;
grant execute on function public.acknowledge_announcement(uuid) to authenticated;
grant execute on function public.announcement_acknowledgement_summary(uuid[]) to authenticated;
grant execute on function public.record_ticket_outcome(uuid, text, text) to authenticated;
grant execute on function public.get_office_status() to authenticated;

commit;
