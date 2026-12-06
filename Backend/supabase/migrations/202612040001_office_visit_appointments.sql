-- Office-visit appointments for an existing advising request.
--
-- Staff decide that a request needs the student at the CAS office. On that request they say why,
-- what to bring and where to go, and offer bookable times. The student books one time on the same
-- request; both sides see the same confirmation. On the day, the student (or desk staff) checks in,
-- which puts the request in the existing desk line as "waiting" (FIFO by check-in time, no priority
-- over walk-ins). Calling, serving and resolving stay in the existing desk and request workflows.
--
-- Request status, using only the existing transitions:
--   request_office_visit: Submitted/Under Evaluation -> Action Required (the student must choose a time)
--   student reply ("none of these times work"): Action Required -> Under Evaluation (existing reply_to_ticket)
--   check-in: Action Required -> Under Evaluation (staff's turn; the student is at the office)
--   resolve: unchanged; it also cancels a booking that was never checked in.
--
-- Capacity is enforced here, not in the app: a booking locks its slot row and counts the active
-- bookings under that lock, so two students taking the last place at once cannot both succeed.
-- Lock order everywhere: request ticket -> visit request -> slots (by id) -> bookings.
begin;

alter table public.ticket_messages drop constraint if exists ticket_messages_kind_check;
alter table public.ticket_messages add constraint ticket_messages_kind_check
  check (kind in ('message', 'info_request', 'reply', 'resolution', 'visit_request'));

alter table public.user_notifications drop constraint if exists user_notifications_kind_check;
alter table public.user_notifications add constraint user_notifications_kind_check check (kind in (
  'room_change', 'ticket_update', 'ticket_message', 'document_update', 'account',
  'document_message', 'queue_position', 'announcement', 'visit_call', 'office_visit'));

-- Bookable times at an advising desk. Shared across requests; capacity counts active bookings.
create table public.appointment_slots (
  id uuid primary key default gen_random_uuid(),
  desk_id smallint not null references public.advising_desks(id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  capacity smallint not null default 1 check (capacity between 1 and 20),
  created_by uuid not null references public.users_account_registry(id),
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  cancelled_by uuid references public.users_account_registry(id),
  check (ends_at > starts_at and ends_at <= starts_at + interval '4 hours')
);
-- Adding the same desk and start time again returns the existing slot.
create unique index appointment_slots_desk_time on public.appointment_slots (desk_id, starts_at) where cancelled_at is null;
create index appointment_slots_upcoming on public.appointment_slots (starts_at) where cancelled_at is null;

-- Staff's request that the student visit the office, on one advising request.
create table public.office_visit_requests (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.advising_ticket_pipeline(id) on delete cascade,
  student_id uuid not null references public.users_account_registry(id),
  requested_by uuid not null references public.users_account_registry(id),
  reason text not null check (char_length(reason) between 10 and 1000),
  bring text check (bring is null or char_length(bring) between 1 and 500),
  location text not null check (char_length(location) between 3 and 200),
  status text not null default 'open' check (status in ('open', 'completed', 'withdrawn')),
  last_request_key uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz,
  closed_by uuid references public.users_account_registry(id),
  close_reason text check (close_reason is null or char_length(close_reason) <= 300)
);
create unique index office_visit_requests_one_open on public.office_visit_requests (ticket_id) where status = 'open';
create index office_visit_requests_ticket on public.office_visit_requests (ticket_id, created_at desc);
create trigger office_visit_requests_updated_at before update on public.office_visit_requests
  for each row execute function public.set_updated_at();

-- The times offered on one visit request.
create table public.office_visit_request_slots (
  request_id uuid not null references public.office_visit_requests(id) on delete cascade,
  slot_id uuid not null references public.appointment_slots(id),
  primary key (request_id, slot_id)
);
create index office_visit_request_slots_slot on public.office_visit_request_slots (slot_id);

-- A student's booking. 'rescheduled' and 'cancelled' rows stay as history and release the slot.
create table public.office_visit_appointments (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.office_visit_requests(id) on delete cascade,
  ticket_id uuid not null references public.advising_ticket_pipeline(id) on delete cascade,
  student_id uuid not null references public.users_account_registry(id),
  slot_id uuid not null references public.appointment_slots(id),
  status text not null default 'booked' check (status in ('booked', 'checked_in', 'cancelled', 'rescheduled')),
  booking_key uuid not null,
  booked_by uuid not null references public.users_account_registry(id),
  booked_at timestamptz not null default clock_timestamp(),
  checked_in_at timestamptz,
  checked_in_by uuid references public.users_account_registry(id),
  visit_id uuid references public.advising_visits(id) on delete set null,
  replaced_by uuid references public.office_visit_appointments(id),
  closed_at timestamptz,
  closed_by uuid references public.users_account_registry(id),
  close_reason text check (close_reason is null or char_length(close_reason) <= 300),
  updated_at timestamptz not null default now(),
  unique (student_id, booking_key),
  check (status <> 'checked_in' or checked_in_at is not null)
);
-- One active booking per visit request; active bookings per slot are what capacity counts.
create unique index office_visit_appointments_one_active on public.office_visit_appointments (request_id)
  where status in ('booked', 'checked_in');
create index office_visit_appointments_slot on public.office_visit_appointments (slot_id) where status in ('booked', 'checked_in');
create index office_visit_appointments_ticket on public.office_visit_appointments (ticket_id, booked_at desc);
create index office_visit_appointments_visit on public.office_visit_appointments (visit_id) where visit_id is not null;
create trigger office_visit_appointments_updated_at before update on public.office_visit_appointments
  for each row execute function public.set_updated_at();

alter table public.appointment_slots enable row level security;
alter table public.office_visit_requests enable row level security;
alter table public.office_visit_request_slots enable row level security;
alter table public.office_visit_appointments enable row level security;
revoke all on table public.appointment_slots, public.office_visit_requests, public.office_visit_request_slots,
  public.office_visit_appointments from anon, authenticated;
grant select on table public.appointment_slots, public.office_visit_requests, public.office_visit_request_slots,
  public.office_visit_appointments to authenticated, service_role;
-- Students read their own visit requests and bookings (live updates); staff read everything.
-- Every write goes through the functions below.
create policy appointment_slots_staff_read on public.appointment_slots for select to authenticated
  using (public.has_cas_history_access() and public.is_staff_or_admin());
create policy office_visit_requests_read on public.office_visit_requests for select to authenticated
  using (public.has_cas_history_access() and (student_id = auth.uid() or public.is_staff_or_admin()));
create policy office_visit_request_slots_read on public.office_visit_request_slots for select to authenticated
  using (exists (select 1 from public.office_visit_requests r where r.id = request_id));
create policy office_visit_appointments_read on public.office_visit_appointments for select to authenticated
  using (public.has_cas_history_access() and (student_id = auth.uid() or public.is_staff_or_admin()));

do $$
declare name text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach name in array array['office_visit_requests', 'office_visit_appointments'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = name) then
        execute format('alter publication supabase_realtime add table public.%I', name);
      end if;
    end loop;
  end if;
end $$;

-- Helpers -----------------------------------------------------------------------------------------
create or replace function cas_internal.office_zone()
returns text language sql stable
set search_path = pg_catalog, pg_temp
as $$ select coalesce(cas_internal.office_hours() ->> 'timezone', 'Asia/Manila') $$;

-- "Thu 10 Dec, 10:00 AM" in office time, for notification text.
create or replace function cas_internal.office_time_label(p_at timestamptz)
returns text language sql stable
set search_path = pg_catalog, pg_temp
as $$ select to_char(p_at at time zone cas_internal.office_zone(), 'Dy FMDD Mon, FMHH12:MI AM') $$;

create or replace function cas_internal.slot_json(p_slot public.appointment_slots)
returns jsonb language sql stable
set search_path = pg_catalog, pg_temp
as $$
  select jsonb_build_object(
    'id', p_slot.id, 'desk_id', p_slot.desk_id, 'desk_name', d.name,
    'starts_at', p_slot.starts_at, 'ends_at', p_slot.ends_at, 'capacity', p_slot.capacity,
    'booked', b.booked, 'remaining', greatest(p_slot.capacity - b.booked, 0),
    'full', b.booked >= p_slot.capacity, 'past', p_slot.starts_at <= now(),
    'cancelled', p_slot.cancelled_at is not null)
  from public.advising_desks d,
       lateral (select count(*)::integer as booked from public.office_visit_appointments a
                where a.slot_id = p_slot.id and a.status in ('booked', 'checked_in')) b
  where d.id = p_slot.desk_id
$$;

-- The desk visit now also reports the appointment time it came from, if any.
create or replace function cas_internal.visit_json(p_visit public.advising_visits)
returns jsonb language sql stable
set search_path = pg_catalog, pg_temp
as $$
  select jsonb_build_object(
    'id', p_visit.id, 'ticket_id', p_visit.ticket_id, 'reference', cas_internal.ticket_label(t.reference_no),
    'desk_id', p_visit.desk_id, 'desk_name', d.name, 'status', p_visit.status,
    'queued_at', p_visit.queued_at, 'called_at', p_visit.called_at, 'arrived_at', p_visit.arrived_at,
    'serving_at', p_visit.serving_at, 'closed_at', p_visit.closed_at,
    'called_by', caller.display_name,
    -- Delivery is reported, never acted on: the call stands whatever happened to the push.
    'push_status', n.push_status,
    'position', case when p_visit.status = 'waiting' then (
      select count(*) from public.advising_visits w
      where w.desk_id = p_visit.desk_id and w.status = 'waiting'
        and (w.queued_at, w.id) <= (p_visit.queued_at, p_visit.id)) end,
    'scheduled_for', (select s.starts_at from public.office_visit_appointments a
      join public.appointment_slots s on s.id = a.slot_id
      where a.visit_id = p_visit.id order by a.checked_in_at desc limit 1))
  from public.advising_ticket_pipeline t
  join public.advising_desks d on d.id = p_visit.desk_id
  left join public.users_account_registry caller on caller.id = p_visit.called_by
  left join public.user_notifications n on n.id = p_visit.call_notification_id
  where t.id = p_visit.ticket_id
$$;

create or replace function cas_internal.appointment_json(p_appointment public.office_visit_appointments)
returns jsonb language sql stable
set search_path = pg_catalog, pg_temp
as $$
  select jsonb_build_object(
    'id', p_appointment.id, 'request_id', p_appointment.request_id, 'ticket_id', p_appointment.ticket_id,
    'status', p_appointment.status, 'booked_at', p_appointment.booked_at,
    'checked_in_at', p_appointment.checked_in_at, 'closed_at', p_appointment.closed_at,
    'close_reason', p_appointment.close_reason,
    'slot', cas_internal.slot_json(s),
    'visit', case when v.id is not null then cas_internal.visit_json(v) end)
  from public.appointment_slots s
  left join public.advising_visits v on v.id = p_appointment.visit_id
  where s.id = p_appointment.slot_id
$$;

-- Everything both sides see about a request's office visit: the latest visit request, its offered
-- times with remaining places, and the current (or most recent) booking.
create or replace function cas_internal.office_visit_state(p_ticket_id uuid)
returns jsonb language plpgsql stable
set search_path = pg_catalog, pg_temp
as $$
declare request public.office_visit_requests%rowtype; booking public.office_visit_appointments%rowtype;
begin
  select * into request from public.office_visit_requests where ticket_id = p_ticket_id
    order by (status = 'open') desc, created_at desc limit 1;
  if request.id is null then
    return jsonb_build_object('request', null, 'slots', '[]'::jsonb, 'appointment', null);
  end if;
  select * into booking from public.office_visit_appointments where request_id = request.id
    order by (status in ('booked', 'checked_in')) desc, booked_at desc limit 1;
  return jsonb_build_object(
    'request', jsonb_build_object(
      'id', request.id, 'ticket_id', request.ticket_id, 'status', request.status,
      'reason', request.reason, 'bring', request.bring, 'location', request.location,
      'requested_by', (select display_name from public.users_account_registry where id = request.requested_by),
      'created_at', request.created_at, 'updated_at', request.updated_at,
      'closed_at', request.closed_at, 'close_reason', request.close_reason),
    'slots', coalesce((select jsonb_agg(cas_internal.slot_json(s) order by s.starts_at, s.desk_id)
      from public.office_visit_request_slots rs join public.appointment_slots s on s.id = rs.slot_id
      where rs.request_id = request.id), '[]'::jsonb),
    'appointment', case when booking.id is not null then cas_internal.appointment_json(booking) end);
end $$;

-- The staff member to tell about a student's booking change: whoever has the request, else the requester.
create or replace function cas_internal.office_visit_staff(p_ticket public.advising_ticket_pipeline, p_request public.office_visit_requests)
returns uuid language sql stable
set search_path = pg_catalog, pg_temp
as $$ select coalesce(p_ticket.assigned_to, p_request.requested_by) $$;

create or replace function cas_internal.require_student_owner(p_student_id uuid)
returns uuid language plpgsql stable
set search_path = pg_catalog, pg_temp
as $$
begin
  if not public.has_active_cas_access() or public.current_profile_role()::text is distinct from 'student' then
    raise exception 'Verified active CAS student access required' using errcode = '42501';
  end if;
  if p_student_id is distinct from auth.uid() then
    raise exception 'Office visit not found' using errcode = 'P0002';
  end if;
  return auth.uid();
end $$;

-- Locks one offered, upcoming slot with a free place, or explains why it cannot be booked.
create or replace function cas_internal.lock_bookable_slot(p_request_id uuid, p_slot_id uuid)
returns public.appointment_slots language plpgsql
set search_path = pg_catalog, pg_temp
as $$
declare slot public.appointment_slots%rowtype; taken integer;
begin
  if not exists (select 1 from public.office_visit_request_slots where request_id = p_request_id and slot_id = p_slot_id) then
    raise exception 'Choose one of the times CAS staff offered' using errcode = '22023';
  end if;
  select * into slot from public.appointment_slots where id = p_slot_id for update;
  if slot.cancelled_at is not null then
    raise exception 'CAS staff removed that time. Choose another time' using errcode = '55000';
  end if;
  if slot.starts_at <= now() then
    raise exception 'That time has already started. Choose a later time' using errcode = '55000';
  end if;
  -- Counted under the slot lock, so the last place goes to exactly one booking.
  select count(*) into taken from public.office_visit_appointments
    where slot_id = slot.id and status in ('booked', 'checked_in');
  if taken >= slot.capacity then
    raise exception 'That time is full. Choose another time' using errcode = '55000';
  end if;
  return slot;
end $$;

-- Staff: offer bookable times ----------------------------------------------------------------------
create or replace function public.staff_add_appointment_slot(
  p_desk_id smallint, p_starts_at timestamptz, p_minutes integer default 30, p_capacity integer default 1
) returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare actor uuid := cas_internal.require_ticket_staff(); slot public.appointment_slots%rowtype;
        starts timestamptz := date_trunc('minute', p_starts_at); ends timestamptz;
begin
  if not exists (select 1 from public.advising_desks where id = p_desk_id and is_active) then
    raise exception 'Choose an open advising desk' using errcode = '22023';
  end if;
  if p_minutes is null or p_minutes not between 10 and 120 then
    raise exception 'A visit time lasts 10 to 120 minutes' using errcode = '22023';
  end if;
  if p_capacity is null or p_capacity not between 1 and 20 then
    raise exception 'A visit time holds 1 to 20 students' using errcode = '22023';
  end if;
  if starts is null or starts <= now() then
    raise exception 'Choose a time that has not started yet' using errcode = '22023';
  end if;
  if starts > now() + interval '90 days' then
    raise exception 'Offer times within the next 90 days' using errcode = '22023';
  end if;
  ends := starts + make_interval(mins => p_minutes);
  -- Every minute must be office time: an office day, inside opening hours and outside the break.
  if public.cas_office_minutes(starts, ends) <> p_minutes then
    raise exception 'Choose a time inside CAS office hours, outside the lunch break' using errcode = '22023';
  end if;
  insert into public.appointment_slots (desk_id, starts_at, ends_at, capacity, created_by)
  values (p_desk_id, starts, ends, p_capacity, actor)
  on conflict (desk_id, starts_at) where cancelled_at is null do nothing
  returning * into slot;
  if slot.id is null then
    select * into slot from public.appointment_slots where desk_id = p_desk_id and starts_at = starts and cancelled_at is null;
    return cas_internal.slot_json(slot) || jsonb_build_object('existing', true);
  end if;
  return cas_internal.slot_json(slot) || jsonb_build_object('existing', false);
end $$;

create or replace function public.staff_list_appointment_slots(p_days integer default 30)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  perform cas_internal.require_ticket_staff();
  return coalesce((select jsonb_agg(cas_internal.slot_json(s) order by s.starts_at, s.desk_id)
    from public.appointment_slots s
    where s.cancelled_at is null and s.starts_at > now()
      and s.starts_at < now() + make_interval(days => least(greatest(coalesce(p_days, 30), 1), 90))), '[]'::jsonb);
end $$;

-- Removing a time cancels its upcoming bookings and tells those students to choose again.
create or replace function public.staff_cancel_appointment_slot(p_slot_id uuid, p_reason text default null)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare actor uuid := cas_internal.require_ticket_staff(); slot public.appointment_slots%rowtype;
        booking public.office_visit_appointments%rowtype; note_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if note_reason is not null and char_length(note_reason) > 300 then
    raise exception 'Keep the reason under 300 characters' using errcode = '22023';
  end if;
  select * into slot from public.appointment_slots where id = p_slot_id for update;
  if slot.id is null then
    raise exception 'Visit time not found' using errcode = 'P0002';
  end if;
  if slot.cancelled_at is null then
    update public.appointment_slots set cancelled_at = clock_timestamp(), cancelled_by = actor
      where id = slot.id returning * into slot;
    for booking in select * from public.office_visit_appointments
        where slot_id = slot.id and status = 'booked' order by id for update loop
      update public.office_visit_appointments
        set status = 'cancelled', closed_at = clock_timestamp(), closed_by = actor,
            close_reason = coalesce(note_reason, 'CAS staff removed this time')
        where id = booking.id;
      perform cas_internal.notify(booking.student_id, 'office_visit',
        (select cas_internal.ticket_label(reference_no) from public.advising_ticket_pipeline where id = booking.ticket_id)
          || ' — Office visit time cancelled',
        'CAS staff removed your booked time. Choose another time or reply in the request.',
        '/ticket/' || booking.ticket_id, 'ticket', booking.ticket_id);
    end loop;
  end if;
  return cas_internal.slot_json(slot);
end $$;

-- Staff: ask the student to visit, with the reason, what to bring, where to go and the times offered.
create or replace function public.request_office_visit(
  p_ticket_id uuid, p_reason text, p_bring text, p_location text, p_slot_ids uuid[], p_request_key uuid
) returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  actor uuid := cas_internal.require_ticket_staff();
  ticket public.advising_ticket_pipeline%rowtype;
  request public.office_visit_requests%rowtype;
  visit_reason text := btrim(coalesce(p_reason, ''));
  visit_bring text := nullif(btrim(coalesce(p_bring, '')), '');
  visit_location text := btrim(coalesce(p_location, ''));
  slot_ids uuid[] := array(select distinct unnest(coalesce(p_slot_ids, '{}'::uuid[])));
  label text;
begin
  if p_request_key is null then
    raise exception 'A request key is required' using errcode = '22023';
  end if;
  ticket := cas_internal.lock_open_ticket(p_ticket_id);
  -- A retried press returns what the first press saved.
  select * into request from public.office_visit_requests
    where ticket_id = ticket.id and last_request_key = p_request_key;
  if request.id is not null then
    return cas_internal.office_visit_state(ticket.id) || jsonb_build_object('repeated', true);
  end if;
  if ticket.status = 'resolved' then
    raise exception 'A resolved request cannot be given an office visit' using errcode = '55000';
  end if;
  if char_length(visit_reason) not between 10 and 1000 then
    raise exception 'Explain why the visit is needed in 10 to 1000 characters' using errcode = '22023';
  end if;
  if visit_bring is not null and char_length(visit_bring) > 500 then
    raise exception 'Keep what to bring under 500 characters' using errcode = '22023';
  end if;
  if char_length(visit_location) not between 3 and 200 then
    raise exception 'Say where the student should go, in 3 to 200 characters' using errcode = '22023';
  end if;
  if cardinality(slot_ids) not between 1 and 12 then
    raise exception 'Offer between 1 and 12 visit times' using errcode = '22023';
  end if;
  if (select count(*) from public.appointment_slots s join public.advising_desks d on d.id = s.desk_id and d.is_active
      where s.id = any(slot_ids) and s.cancelled_at is null and s.starts_at > now()) <> cardinality(slot_ids) then
    raise exception 'One of the chosen times has started or was removed. Refresh the times and try again' using errcode = '22023';
  end if;

  select * into request from public.office_visit_requests where ticket_id = ticket.id and status = 'open' for update;
  if request.id is not null and exists (select 1 from public.office_visit_appointments
      where request_id = request.id and status in ('booked', 'checked_in')) then
    raise exception 'The student already booked a time. Cancel that booking before sending new times' using errcode = '55000';
  end if;
  if request.id is null then
    insert into public.office_visit_requests (ticket_id, student_id, requested_by, reason, bring, location, last_request_key)
    values (ticket.id, ticket.student_id, actor, visit_reason, visit_bring, visit_location, p_request_key) returning * into request;
  else
    update public.office_visit_requests
      set reason = visit_reason, bring = visit_bring, location = visit_location, last_request_key = p_request_key
      where id = request.id returning * into request;
    delete from public.office_visit_request_slots where request_id = request.id and slot_id <> all(slot_ids);
  end if;
  insert into public.office_visit_request_slots (request_id, slot_id)
  select request.id, unnest(slot_ids) on conflict do nothing;

  -- The thread keeps a lasting record of what was asked, next to the other staff messages.
  perform cas_internal.add_ticket_message(ticket.id, actor, 'staff', 'visit_request',
    visit_reason || coalesce(E'\n\nBring: ' || visit_bring, '') || E'\nWhere: ' || visit_location, 10);

  -- One notice for the student (below) instead of the generic status notices.
  if ticket.status = 'submitted' then
    perform set_config('cas_assist.quiet_status', 'under_evaluation', true);
    update public.advising_ticket_pipeline set status = 'under_evaluation', updated_at = now() where id = ticket.id;
  end if;
  if ticket.status <> 'action_required' then
    perform set_config('cas_assist.quiet_status', 'action_required', true);
    update public.advising_ticket_pipeline set status = 'action_required', updated_at = now() where id = ticket.id;
  else
    update public.advising_ticket_pipeline set updated_at = now() where id = ticket.id;
  end if;
  perform cas_internal.claim_if_unassigned(ticket, actor);

  label := cas_internal.ticket_label(ticket.reference_no);
  perform cas_internal.notify(ticket.student_id, 'office_visit', label || ' — Please visit the CAS office',
    'Open the request to see why, what to bring and the times you can choose.', '/ticket/' || ticket.id, 'ticket', ticket.id);
  return cas_internal.office_visit_state(ticket.id) || jsonb_build_object('repeated', false);
end $$;

-- Staff: the visit is no longer needed. Cancels an upcoming booking; the request returns to staff.
create or replace function public.withdraw_office_visit_request(p_request_id uuid, p_reason text default null)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare actor uuid := cas_internal.require_ticket_staff(); ticket public.advising_ticket_pipeline%rowtype;
        request public.office_visit_requests%rowtype; note_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if note_reason is not null and char_length(note_reason) > 300 then
    raise exception 'Keep the reason under 300 characters' using errcode = '22023';
  end if;
  select * into request from public.office_visit_requests where id = p_request_id;
  if request.id is null then
    raise exception 'Office visit not found' using errcode = 'P0002';
  end if;
  ticket := cas_internal.lock_open_ticket(request.ticket_id);
  select * into request from public.office_visit_requests where id = p_request_id for update;
  if request.status = 'withdrawn' then
    return cas_internal.office_visit_state(ticket.id);
  end if;
  if request.status <> 'open' then
    raise exception 'The student already checked in; continue at the desk' using errcode = '55000';
  end if;
  update public.office_visit_appointments
    set status = 'cancelled', closed_at = clock_timestamp(), closed_by = actor,
        close_reason = coalesce(note_reason, 'CAS staff no longer need the visit')
    where request_id = request.id and status = 'booked';
  update public.office_visit_requests
    set status = 'withdrawn', closed_at = clock_timestamp(), closed_by = actor, close_reason = note_reason
    where id = request.id;
  if ticket.status = 'action_required' then
    update public.advising_ticket_pipeline set status = 'under_evaluation', updated_at = now() where id = ticket.id;
  end if;
  perform cas_internal.notify(ticket.student_id, 'office_visit',
    cas_internal.ticket_label(ticket.reference_no) || ' — Office visit no longer needed',
    'CAS staff cancelled the office visit. Open the request for updates.', '/ticket/' || ticket.id, 'ticket', ticket.id);
  return cas_internal.office_visit_state(ticket.id);
end $$;

-- Student or staff: read one request's office visit.
create or replace function public.office_visit_for_ticket(p_ticket_id uuid)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp
as $$
declare owner uuid;
begin
  if not public.has_cas_history_access() then
    raise exception 'Active CAS access required' using errcode = '42501';
  end if;
  select student_id into owner from public.advising_ticket_pipeline where id = p_ticket_id;
  if owner is null or (owner is distinct from auth.uid() and not public.is_staff_or_admin()) then
    raise exception 'Advising request not found' using errcode = 'P0002';
  end if;
  return cas_internal.office_visit_state(p_ticket_id);
end $$;

-- Student: book one of the offered times. A repeated press (same key, or the same time again) is safe.
create or replace function public.book_office_visit(p_request_id uuid, p_slot_id uuid, p_booking_key uuid)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare student uuid; ticket public.advising_ticket_pipeline%rowtype; request public.office_visit_requests%rowtype;
        slot public.appointment_slots%rowtype; booking public.office_visit_appointments%rowtype;
begin
  if p_booking_key is null then
    raise exception 'A request key is required' using errcode = '22023';
  end if;
  select * into request from public.office_visit_requests where id = p_request_id;
  student := cas_internal.require_student_owner(request.student_id);
  ticket := cas_internal.lock_open_ticket(request.ticket_id);
  select * into request from public.office_visit_requests where id = p_request_id for update;
  select * into booking from public.office_visit_appointments where student_id = student and booking_key = p_booking_key;
  if booking.id is not null then
    return cas_internal.office_visit_state(ticket.id) || jsonb_build_object('repeated', true);
  end if;
  if ticket.status = 'resolved' or request.status <> 'open' then
    raise exception 'This office visit request is closed' using errcode = '55000';
  end if;
  select * into booking from public.office_visit_appointments where request_id = request.id and status in ('booked', 'checked_in');
  if booking.id is not null then
    if booking.slot_id = p_slot_id then
      return cas_internal.office_visit_state(ticket.id) || jsonb_build_object('repeated', true);
    end if;
    raise exception 'You already booked a time. Use Change time to choose another' using errcode = '55000';
  end if;
  slot := cas_internal.lock_bookable_slot(request.id, p_slot_id);
  insert into public.office_visit_appointments (request_id, ticket_id, student_id, slot_id, booking_key, booked_by)
  values (request.id, ticket.id, student, slot.id, p_booking_key, student);
  perform cas_internal.notify(cas_internal.office_visit_staff(ticket, request), 'office_visit',
    cas_internal.ticket_label(ticket.reference_no) || ' — Office visit booked',
    'The student booked ' || cas_internal.office_time_label(slot.starts_at) || ' at the '
      || (select name from public.advising_desks where id = slot.desk_id) || '.',
    '/ticket/' || ticket.id, 'ticket', ticket.id);
  return cas_internal.office_visit_state(ticket.id) || jsonb_build_object('repeated', false);
end $$;

-- Student (own booking) or staff: move a booking to another offered time. The old place is released
-- only when the new one is secured; any failure leaves the original booking exactly as it was.
create or replace function public.reschedule_office_visit(p_appointment_id uuid, p_slot_id uuid, p_booking_key uuid)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare actor uuid := auth.uid(); is_staff boolean; ticket public.advising_ticket_pipeline%rowtype;
        request public.office_visit_requests%rowtype; slot public.appointment_slots%rowtype;
        booking public.office_visit_appointments%rowtype; replacement public.office_visit_appointments%rowtype;
        label text;
begin
  if p_booking_key is null then
    raise exception 'A request key is required' using errcode = '22023';
  end if;
  select * into booking from public.office_visit_appointments where id = p_appointment_id;
  is_staff := public.has_active_cas_access() and public.is_staff_or_admin();
  if not is_staff then
    perform cas_internal.require_student_owner(booking.student_id);
  elsif booking.id is null then
    raise exception 'Office visit not found' using errcode = 'P0002';
  end if;
  ticket := cas_internal.lock_open_ticket(booking.ticket_id);
  select * into request from public.office_visit_requests where id = booking.request_id for update;
  select * into replacement from public.office_visit_appointments where student_id = booking.student_id and booking_key = p_booking_key;
  if replacement.id is not null then
    return cas_internal.office_visit_state(ticket.id) || jsonb_build_object('repeated', true);
  end if;
  if ticket.status = 'resolved' or request.status <> 'open' then
    raise exception 'This office visit request is closed' using errcode = '55000';
  end if;
  -- Both slots, in id order, then the booking itself, re-read under the locks.
  perform 1 from public.appointment_slots where id in (booking.slot_id, p_slot_id) order by id for update;
  select * into booking from public.office_visit_appointments where id = p_appointment_id for update;
  if booking.status <> 'booked' then
    raise exception 'Only an upcoming booking can be changed' using errcode = '55000';
  end if;
  if booking.slot_id = p_slot_id then
    return cas_internal.office_visit_state(ticket.id) || jsonb_build_object('repeated', true);
  end if;
  slot := cas_internal.lock_bookable_slot(request.id, p_slot_id);
  update public.office_visit_appointments
    set status = 'rescheduled', closed_at = clock_timestamp(), closed_by = actor
    where id = booking.id;
  insert into public.office_visit_appointments (request_id, ticket_id, student_id, slot_id, booking_key, booked_by)
  values (request.id, ticket.id, booking.student_id, slot.id, p_booking_key, actor) returning * into replacement;
  update public.office_visit_appointments set replaced_by = replacement.id where id = booking.id;

  label := cas_internal.ticket_label(ticket.reference_no);
  if actor = booking.student_id then
    perform cas_internal.notify(cas_internal.office_visit_staff(ticket, request), 'office_visit',
      label || ' — Office visit time changed',
      'The student moved the visit to ' || cas_internal.office_time_label(slot.starts_at) || ' at the '
        || (select name from public.advising_desks where id = slot.desk_id) || '.',
      '/ticket/' || ticket.id, 'ticket', ticket.id);
  else
    perform cas_internal.notify(booking.student_id, 'office_visit', label || ' — Your office visit time changed',
      'CAS staff moved your visit to ' || cas_internal.office_time_label(slot.starts_at) || '. Open the request for details.',
      '/ticket/' || ticket.id, 'ticket', ticket.id);
  end if;
  return cas_internal.office_visit_state(ticket.id) || jsonb_build_object('repeated', false);
end $$;

-- Student (own booking) or staff: cancel an upcoming booking. The place is released; the visit
-- request stays open so the student can choose another time or reply, and staff can follow up.
create or replace function public.cancel_office_visit_booking(p_appointment_id uuid, p_reason text default null)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare actor uuid := auth.uid(); is_staff boolean; ticket public.advising_ticket_pipeline%rowtype;
        request public.office_visit_requests%rowtype; booking public.office_visit_appointments%rowtype;
        note_reason text := nullif(btrim(coalesce(p_reason, '')), ''); label text;
begin
  if note_reason is not null and char_length(note_reason) > 300 then
    raise exception 'Keep the reason under 300 characters' using errcode = '22023';
  end if;
  select * into booking from public.office_visit_appointments where id = p_appointment_id;
  is_staff := public.has_active_cas_access() and public.is_staff_or_admin();
  if not is_staff then
    perform cas_internal.require_student_owner(booking.student_id);
  elsif booking.id is null then
    raise exception 'Office visit not found' using errcode = 'P0002';
  end if;
  ticket := cas_internal.lock_open_ticket(booking.ticket_id);
  select * into request from public.office_visit_requests where id = booking.request_id for update;
  select * into booking from public.office_visit_appointments where id = p_appointment_id for update;
  if booking.status = 'cancelled' then
    return cas_internal.office_visit_state(ticket.id) || jsonb_build_object('repeated', true);
  end if;
  if booking.status = 'checked_in' then
    raise exception 'The student already checked in; continue at the desk' using errcode = '55000';
  end if;
  if booking.status <> 'booked' then
    raise exception 'This booking was already changed. Refresh to see the current time' using errcode = '55000';
  end if;
  update public.office_visit_appointments
    set status = 'cancelled', closed_at = clock_timestamp(), closed_by = actor,
        close_reason = coalesce(note_reason, case when actor = booking.student_id then 'Cancelled by the student' else 'Cancelled by CAS staff' end)
    where id = booking.id;
  update public.advising_ticket_pipeline set updated_at = now() where id = ticket.id;

  label := cas_internal.ticket_label(ticket.reference_no);
  if actor = booking.student_id then
    perform cas_internal.notify(cas_internal.office_visit_staff(ticket, request), 'office_visit',
      label || ' — Office visit booking cancelled',
      'The student cancelled their visit time. The request is still open.', '/ticket/' || ticket.id, 'ticket', ticket.id);
  else
    perform cas_internal.notify(booking.student_id, 'office_visit', label || ' — Your office visit was cancelled',
      'CAS staff cancelled your visit time. Open the request to choose another time or reply.', '/ticket/' || ticket.id, 'ticket', ticket.id);
  end if;
  return cas_internal.office_visit_state(ticket.id) || jsonb_build_object('repeated', false);
end $$;

-- Arrival: the student (from 30 minutes before the time until it ends) or desk staff (any time that
-- day) checks in. This puts the request in the existing desk line as waiting, behind everyone already
-- waiting (no priority over walk-ins), and hands the request back to staff.
create or replace function public.check_in_office_visit(p_appointment_id uuid)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare actor uuid := auth.uid(); is_staff boolean; ticket public.advising_ticket_pipeline%rowtype;
        request public.office_visit_requests%rowtype; booking public.office_visit_appointments%rowtype;
        slot public.appointment_slots%rowtype; visit public.advising_visits%rowtype; zone text := cas_internal.office_zone();
begin
  select * into booking from public.office_visit_appointments where id = p_appointment_id;
  is_staff := public.has_active_cas_access() and public.is_staff_or_admin();
  if not is_staff then
    perform cas_internal.require_student_owner(booking.student_id);
  elsif booking.id is null then
    raise exception 'Office visit not found' using errcode = 'P0002';
  end if;
  ticket := cas_internal.lock_open_ticket(booking.ticket_id);
  select * into request from public.office_visit_requests where id = booking.request_id for update;
  select * into booking from public.office_visit_appointments where id = p_appointment_id for update;
  if booking.status = 'checked_in' then
    return cas_internal.office_visit_state(ticket.id) || jsonb_build_object('repeated', true);
  end if;
  if booking.status <> 'booked' or ticket.status = 'resolved' then
    raise exception 'This booking is no longer active' using errcode = '55000';
  end if;
  select * into slot from public.appointment_slots where id = booking.slot_id;
  if slot.cancelled_at is not null then
    raise exception 'CAS staff removed this time' using errcode = '55000';
  end if;
  if is_staff then
    if (now() at time zone zone)::date <> (slot.starts_at at time zone zone)::date then
      raise exception 'Check-in is available on the day of the visit' using errcode = '55000';
    end if;
  elsif now() < slot.starts_at - interval '30 minutes' or now() > slot.ends_at then
    raise exception 'Check-in opens 30 minutes before your time and closes when it ends. Ask the CAS desk staff for help'
      using errcode = '55000';
  end if;
  if not exists (select 1 from public.advising_desks where id = slot.desk_id and is_active) then
    raise exception 'That advising desk is closed. Ask CAS staff where to wait' using errcode = '55000';
  end if;

  -- Reuse an open desk visit if staff already put this request in a line.
  select * into visit from public.advising_visits
    where ticket_id = ticket.id and status in ('waiting', 'called', 'arrived', 'serving') for update;
  if visit.id is null then
    insert into public.advising_visits (ticket_id, student_id, desk_id, queued_by)
    values (ticket.id, booking.student_id, slot.desk_id, actor) returning * into visit;
  end if;
  update public.office_visit_appointments
    set status = 'checked_in', checked_in_at = clock_timestamp(), checked_in_by = actor, visit_id = visit.id
    where id = booking.id;
  update public.office_visit_requests set status = 'completed', closed_at = clock_timestamp(), closed_by = actor
    where id = request.id;
  if ticket.status = 'action_required' then
    update public.advising_ticket_pipeline set status = 'under_evaluation', updated_at = now() where id = ticket.id;
  else
    update public.advising_ticket_pipeline set updated_at = now() where id = ticket.id;
  end if;
  return cas_internal.office_visit_state(ticket.id) || jsonb_build_object('repeated', false);
end $$;

-- Resolving a request releases a booking that was never used and closes the visit request.
create or replace function public.close_office_visits_on_resolve()
returns trigger language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  if new.status = 'resolved' and old.status is distinct from 'resolved' then
    update public.office_visit_appointments
      set status = 'cancelled', closed_at = clock_timestamp(), closed_by = cas_internal.current_actor_id(),
          close_reason = 'The request was resolved'
      where ticket_id = new.id and status = 'booked';
    update public.office_visit_requests
      set status = 'withdrawn', closed_at = clock_timestamp(), closed_by = cas_internal.current_actor_id(),
          close_reason = 'The request was resolved'
      where ticket_id = new.id and status = 'open';
  end if;
  return null;
end $$;

drop trigger if exists advising_ticket_close_office_visits on public.advising_ticket_pipeline;
create trigger advising_ticket_close_office_visits
after update of status on public.advising_ticket_pipeline
for each row execute function public.close_office_visits_on_resolve();

-- Staff desk view, now with upcoming booked visits for the desk (today first).
create or replace function public.staff_desk_queue(p_desk_id smallint)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp
as $$
declare zone text := cas_internal.office_zone();
        today_start timestamptz := date_trunc('day', now() at time zone cas_internal.office_zone()) at time zone cas_internal.office_zone();
begin
  perform cas_internal.require_ticket_staff();
  return jsonb_build_object(
    'desks', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name,
        'waiting', (select count(*) from public.advising_visits v where v.desk_id = d.id and v.status = 'waiting'))
        order by d.sort_order, d.id) from public.advising_desks d where d.is_active), '[]'::jsonb),
    'open', coalesce((select jsonb_agg(cas_internal.visit_json(v) || jsonb_build_object('student_name', u.display_name)
        order by v.called_at) from public.advising_visits v
        join public.users_account_registry u on u.id = v.student_id
        where v.desk_id = p_desk_id and v.status in ('called', 'arrived', 'serving')), '[]'::jsonb),
    'waiting', coalesce((select jsonb_agg(cas_internal.visit_json(v) || jsonb_build_object('student_name', u.display_name)
        order by v.queued_at, v.id) from public.advising_visits v
        join public.users_account_registry u on u.id = v.student_id
        where v.desk_id = p_desk_id and v.status = 'waiting'), '[]'::jsonb),
    'scheduled', coalesce((select jsonb_agg(jsonb_build_object(
        'appointment_id', a.id, 'ticket_id', a.ticket_id, 'reference', cas_internal.ticket_label(t.reference_no),
        'student_name', u.display_name, 'starts_at', s.starts_at, 'ends_at', s.ends_at,
        'today', (s.starts_at at time zone zone)::date = (now() at time zone zone)::date)
        order by s.starts_at, a.booked_at)
      from public.office_visit_appointments a
      join public.appointment_slots s on s.id = a.slot_id
      join public.advising_ticket_pipeline t on t.id = a.ticket_id and t.state = 'active'
      join public.users_account_registry u on u.id = a.student_id
      where s.desk_id = p_desk_id and a.status = 'booked' and s.cancelled_at is null
        and s.starts_at >= today_start and s.starts_at < today_start + interval '14 days'), '[]'::jsonb));
end $$;

revoke all on function cas_internal.office_zone() from public;
revoke all on function cas_internal.office_time_label(timestamptz) from public;
revoke all on function cas_internal.slot_json(public.appointment_slots) from public;
revoke all on function cas_internal.visit_json(public.advising_visits) from public;
revoke all on function cas_internal.appointment_json(public.office_visit_appointments) from public;
revoke all on function cas_internal.office_visit_state(uuid) from public;
revoke all on function cas_internal.office_visit_staff(public.advising_ticket_pipeline, public.office_visit_requests) from public;
revoke all on function cas_internal.require_student_owner(uuid) from public;
revoke all on function cas_internal.lock_bookable_slot(uuid, uuid) from public;
revoke all on function public.close_office_visits_on_resolve() from public, anon, authenticated, service_role;
do $$
declare signature text;
begin
  foreach signature in array array[
    'public.staff_add_appointment_slot(smallint,timestamptz,integer,integer)',
    'public.staff_list_appointment_slots(integer)',
    'public.staff_cancel_appointment_slot(uuid,text)',
    'public.request_office_visit(uuid,text,text,text,uuid[],uuid)',
    'public.withdraw_office_visit_request(uuid,text)',
    'public.office_visit_for_ticket(uuid)',
    'public.book_office_visit(uuid,uuid,uuid)',
    'public.reschedule_office_visit(uuid,uuid,uuid)',
    'public.cancel_office_visit_booking(uuid,text)',
    'public.check_in_office_visit(uuid)',
    'public.staff_desk_queue(smallint)'
  ] loop
    execute format('revoke all on function %s from public, anon', signature);
    execute format('grant execute on function %s to authenticated', signature);
  end loop;
end $$;

commit;
