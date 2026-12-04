-- In-person advising visits and the staff "Call next" button.
--
-- A visit is separate from the request's academic status. Staff mark a request as needing an
-- in-person visit at a specific desk; it keeps its REQ reference and stays in the normal advising
-- workflow. Visit states: waiting -> called -> arrived -> serving -> completed (or cancelled).
--
-- "Call next" selects the oldest waiting visit for one desk under a per-desk lock, marks it called
-- with the staff member, desk and time, and writes ONE private notification (the existing outbox
-- then delivers push). A retried press carries the same request key and returns the same call, so
-- double clicks and network retries never call a second student. Push delivery is recorded on the
-- notification (push_status, delivery logs), never on the visit, so a failed push or a push retry
-- cannot advance the line. Wait estimates and near-front alerts are untouched: only a staff call
-- tells a student to come to the desk.
begin;

alter table public.user_notifications drop constraint if exists user_notifications_kind_check;
alter table public.user_notifications add constraint user_notifications_kind_check check (kind in (
  'room_change', 'ticket_update', 'ticket_message', 'document_update', 'account',
  'document_message', 'queue_position', 'announcement', 'visit_call'));

create table public.advising_desks (
  id smallint generated always as identity primary key,
  name text not null unique check (char_length(name) between 3 and 60),
  is_active boolean not null default true,
  sort_order smallint not null default 0
);
insert into public.advising_desks (name, sort_order) values ('CAS Advising Desk 1', 1), ('CAS Advising Desk 2', 2);

create table public.advising_visits (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.advising_ticket_pipeline(id) on delete cascade,
  student_id uuid not null references public.users_account_registry(id),
  desk_id smallint not null references public.advising_desks(id),
  status text not null default 'waiting' check (status in ('waiting', 'called', 'arrived', 'serving', 'completed', 'cancelled')),
  queued_by uuid not null references public.users_account_registry(id),
  queued_at timestamptz not null default clock_timestamp(),
  called_by uuid references public.users_account_registry(id),
  called_at timestamptz,
  call_key uuid unique,
  call_notification_id uuid references public.user_notifications(id) on delete set null,
  arrived_at timestamptz,
  serving_by uuid references public.users_account_registry(id),
  serving_at timestamptz,
  closed_by uuid references public.users_account_registry(id),
  closed_at timestamptz,
  updated_at timestamptz not null default now(),
  check (status = 'waiting' or called_at is not null or status = 'cancelled')
);
-- One open visit per request; the waiting line per desk is read oldest first.
create unique index advising_visits_one_open on public.advising_visits (ticket_id)
  where status in ('waiting', 'called', 'arrived', 'serving');
create index advising_visits_line on public.advising_visits (desk_id, queued_at) where status = 'waiting';
create index advising_visits_student on public.advising_visits (student_id) where status in ('waiting', 'called', 'arrived', 'serving');
create trigger advising_visits_updated_at before update on public.advising_visits
  for each row execute function public.set_updated_at();

alter table public.advising_desks enable row level security;
alter table public.advising_visits enable row level security;
revoke all on table public.advising_desks, public.advising_visits from anon, authenticated;
grant select on table public.advising_desks, public.advising_visits to authenticated;
grant select on table public.advising_desks, public.advising_visits to service_role;
create policy advising_desks_read on public.advising_desks for select to authenticated using (public.has_active_cas_access());
-- Students see only their own visits; staff see every visit. All writes go through the functions below.
create policy advising_visits_read on public.advising_visits for select to authenticated using (
  public.has_active_cas_access()
  and (student_id = auth.uid() or coalesce(public.current_profile_role() in ('staff', 'super_admin'), false)));

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'advising_visits') then
    execute 'alter publication supabase_realtime add table public.advising_visits';
  end if;
end $$;

-- Helpers -----------------------------------------------------------------------------------------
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
        and (w.queued_at, w.id) <= (p_visit.queued_at, p_visit.id)) end)
  from public.advising_ticket_pipeline t
  join public.advising_desks d on d.id = p_visit.desk_id
  left join public.users_account_registry caller on caller.id = p_visit.called_by
  left join public.user_notifications n on n.id = p_visit.call_notification_id
  where t.id = p_visit.ticket_id
$$;

create or replace function cas_internal.lock_visit(p_visit_id uuid)
returns public.advising_visits language plpgsql
set search_path = pg_catalog, pg_temp
as $$
declare visit public.advising_visits%rowtype;
begin
  select * into visit from public.advising_visits where id = p_visit_id for update;
  if visit.id is null then raise exception 'Visit not found' using errcode = 'P0002'; end if;
  return visit;
end $$;

-- Staff: put a request in a desk's in-person line (or move it to another desk while still waiting) ---
create or replace function public.staff_queue_visit(p_ticket_id uuid, p_desk_id smallint)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare actor uuid := cas_internal.require_ticket_staff(); ticket public.advising_ticket_pipeline%rowtype;
        visit public.advising_visits%rowtype;
begin
  ticket := cas_internal.lock_open_ticket(p_ticket_id);
  if ticket.status = 'resolved' then
    raise exception 'A resolved request cannot be queued for a visit' using errcode = '55000';
  end if;
  if not exists (select 1 from public.advising_desks where id = p_desk_id and is_active) then
    raise exception 'Choose an open advising desk' using errcode = '22023';
  end if;
  select * into visit from public.advising_visits
    where ticket_id = ticket.id and status in ('waiting', 'called', 'arrived', 'serving') for update;
  if visit.id is null then
    insert into public.advising_visits (ticket_id, student_id, desk_id, queued_by)
    values (ticket.id, ticket.student_id, p_desk_id, actor) returning * into visit;
  elsif visit.status = 'waiting' and visit.desk_id <> p_desk_id then
    update public.advising_visits set desk_id = p_desk_id where id = visit.id returning * into visit;
  end if;
  return cas_internal.visit_json(visit);
end $$;

-- Staff: the oldest waiting visit at this desk becomes called. Retries with the same key return the same call.
create or replace function public.staff_call_next_visit(p_desk_id smallint, p_request_key uuid)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare actor uuid := cas_internal.require_ticket_staff(); visit public.advising_visits%rowtype;
        desk public.advising_desks%rowtype; label text;
begin
  if p_request_key is null then
    raise exception 'A request key is required' using errcode = '22023';
  end if;
  select * into visit from public.advising_visits where call_key = p_request_key;
  if visit.id is not null then
    return jsonb_build_object('called', cas_internal.visit_json(visit), 'repeated', true);
  end if;
  select * into desk from public.advising_desks where id = p_desk_id and is_active;
  if desk.id is null then
    raise exception 'Choose an open advising desk' using errcode = '22023';
  end if;
  -- One caller per desk at a time, so two staff pressing together call two different students in order.
  perform pg_advisory_xact_lock(hashtext('cas_assist.advising_desk'), p_desk_id);
  select * into visit from public.advising_visits where call_key = p_request_key;
  if visit.id is not null then
    return jsonb_build_object('called', cas_internal.visit_json(visit), 'repeated', true);
  end if;

  select v.* into visit from public.advising_visits v
    join public.advising_ticket_pipeline t on t.id = v.ticket_id and t.state = 'active'
    where v.desk_id = desk.id and v.status = 'waiting'
    order by v.queued_at, v.id limit 1 for update of v;
  if visit.id is null then
    return jsonb_build_object('called', null, 'repeated', false);
  end if;

  update public.advising_visits
    set status = 'called', called_by = actor, called_at = clock_timestamp(), call_key = p_request_key
    where id = visit.id returning * into visit;
  select cas_internal.ticket_label(reference_no) into label from public.advising_ticket_pipeline where id = visit.ticket_id;
  -- Reference and desk only: no name or concern on a lock screen.
  update public.advising_visits set call_notification_id = cas_internal.notify(
      visit.student_id, 'visit_call', label || ' — It''s your turn',
      'Please proceed to the ' || desk.name || ' now.', '/ticket/' || visit.ticket_id, 'ticket', visit.ticket_id)
    where id = visit.id returning * into visit;
  return jsonb_build_object('called', cas_internal.visit_json(visit), 'repeated', false);
end $$;

-- Student: "I'm here". Repeating it changes nothing.
create or replace function public.acknowledge_visit_call(p_visit_id uuid)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare visit public.advising_visits%rowtype;
begin
  if not public.has_active_cas_access() then
    raise exception 'Active CAS access required' using errcode = '42501';
  end if;
  visit := cas_internal.lock_visit(p_visit_id);
  if visit.student_id is distinct from auth.uid() then
    raise exception 'Visit not found' using errcode = 'P0002';
  end if;
  if visit.status = 'called' then
    update public.advising_visits set status = 'arrived', arrived_at = clock_timestamp() where id = visit.id returning * into visit;
  elsif visit.status not in ('arrived', 'serving') then
    raise exception 'You have not been called to the desk yet' using errcode = '55000';
  end if;
  return cas_internal.visit_json(visit);
end $$;

-- Staff: start serving, complete, or cancel. Each is safe to repeat.
create or replace function public.staff_update_visit(p_visit_id uuid, p_action text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare actor uuid := cas_internal.require_ticket_staff(); visit public.advising_visits%rowtype;
begin
  visit := cas_internal.lock_visit(p_visit_id);
  if p_action = 'serve' then
    if visit.status in ('called', 'arrived') then
      update public.advising_visits set status = 'serving', serving_by = actor, serving_at = clock_timestamp()
        where id = visit.id returning * into visit;
    elsif visit.status <> 'serving' then
      raise exception 'Only a called student can be served' using errcode = '55000';
    end if;
  elsif p_action = 'complete' then
    if visit.status = 'serving' then
      update public.advising_visits set status = 'completed', closed_by = actor, closed_at = clock_timestamp()
        where id = visit.id returning * into visit;
    elsif visit.status <> 'completed' then
      raise exception 'Start serving the student before completing the visit' using errcode = '55000';
    end if;
  elsif p_action = 'cancel' then
    if visit.status in ('waiting', 'called', 'arrived') then
      update public.advising_visits set status = 'cancelled', closed_by = actor, closed_at = clock_timestamp()
        where id = visit.id returning * into visit;
    elsif visit.status <> 'cancelled' then
      raise exception 'A visit being served is completed, not cancelled' using errcode = '55000';
    end if;
  else
    raise exception 'Unknown visit action' using errcode = '22023';
  end if;
  return cas_internal.visit_json(visit);
end $$;

-- Staff desk view: who was called and is still open, and who is waiting.
create or replace function public.staff_desk_queue(p_desk_id smallint)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp
as $$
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
        where v.desk_id = p_desk_id and v.status = 'waiting'), '[]'::jsonb));
end $$;

-- A student's open visits (or staff reading one request's visit), for the call instruction in the app.
create or replace function public.my_open_visits(p_ticket_id uuid default null)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp
as $$
declare is_staff boolean := coalesce(public.current_profile_role() in ('staff', 'super_admin'), false);
begin
  if not public.has_active_cas_access() then
    raise exception 'Active CAS access required' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(cas_internal.visit_json(v) order by v.queued_at)
    from public.advising_visits v
    where v.status in ('waiting', 'called', 'arrived', 'serving')
      and (p_ticket_id is null or v.ticket_id = p_ticket_id)
      and (v.student_id = auth.uid() or (is_staff and p_ticket_id is not null))), '[]'::jsonb);
end $$;

revoke all on function cas_internal.visit_json(public.advising_visits) from public;
revoke all on function cas_internal.lock_visit(uuid) from public;
do $$
declare signature text;
begin
  foreach signature in array array[
    'public.staff_queue_visit(uuid,smallint)', 'public.staff_call_next_visit(smallint,uuid)',
    'public.acknowledge_visit_call(uuid)', 'public.staff_update_visit(uuid,text)',
    'public.staff_desk_queue(smallint)', 'public.my_open_visits(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', signature);
    execute format('grant execute on function %s to authenticated', signature);
  end loop;
end $$;

commit;
