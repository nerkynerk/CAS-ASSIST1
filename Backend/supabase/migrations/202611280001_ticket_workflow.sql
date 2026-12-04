-- Advising ticket workflow (review findings H2, H4, L1, L2, M4, M7).
--
-- * Server-owned ticket columns: a client-agnostic BEFORE INSERT trigger fixes the
--   values a student may not choose (time stamps, status, priority, staff fields),
--   so old and new clients are both safe. New clients create tickets through the
--   idempotent create_advising_ticket().
-- * Request types come from advising_categories.
-- * A ticket message thread replaces the unusable public_note: staff can request
--   information, students can reply, and every resolution carries an official
--   response. Each step is a guarded function; messages are append-only.
-- * Assignment, flags, a status history (queue model input) and a paginated staff
--   queue. Internal notes become append-only and attributed to their real author.
--
-- Additive: existing RPCs (transition_advising_ticket_status, category correction)
-- keep working for clients that have not been updated yet.
begin;

create schema if not exists cas_internal;
revoke all on schema cas_internal from public, anon, authenticated, service_role;

-- The acting person: the end user's JWT subject, or the actor a trusted
-- service-role function recorded for this transaction.
create or replace function cas_internal.current_actor_id()
returns uuid language sql stable
set search_path = pg_catalog, pg_temp
as $$
  select coalesce(auth.uid(), nullif(current_setting('cas_assist.actor_id', true), '')::uuid)
$$;

-- Generic guard for append-only records.
create or replace function public.prevent_record_mutation()
returns trigger language plpgsql
set search_path = pg_catalog, pg_temp
as $$ begin raise exception 'This record cannot be changed or deleted' using errcode = '42501'; end $$;

-- 1. Request types ------------------------------------------------------------
create table public.advising_categories (
  code text primary key check (code ~ '^[a-z][a-z_]{1,39}$'),
  label text not null check (char_length(label) between 2 and 80),
  description text not null default '' check (char_length(description) <= 300),
  is_active boolean not null default true,
  sort_order smallint not null default 100,
  created_at timestamptz not null default now()
);

insert into public.advising_categories (code, label, description, sort_order) values
  ('academic_advising', 'Academic advising', 'Study plans, back subjects, prerequisites, overloads and graduation checks.', 10),
  ('schedule_concern', 'Schedule concern', 'Conflicts, section changes, and adding or dropping subjects.', 20),
  ('classroom_updates', 'Classroom or room concern', 'Where a class meets, room changes and classroom problems.', 30),
  ('grades', 'Grades', 'Grade concerns, INC completion and grade verification.', 40),
  ('document_request', 'Document follow-up', 'Follow-up on a certificate, form or record request.', 50),
  ('department_information', 'Department information', 'Office procedures, contacts and announcements.', 60),
  ('general_inquiry', 'General inquiry', 'Questions that fit no other request type.', 70),
  ('others', 'Others', 'Anything else for the CAS office.', 80)
on conflict (code) do nothing;

alter table public.advising_categories enable row level security;
revoke all on table public.advising_categories from anon, authenticated;
grant select on table public.advising_categories to authenticated;
create policy advising_categories_read on public.advising_categories
  for select to authenticated using (auth.uid() is not null);

-- 2. Ticket columns -----------------------------------------------------------
alter table public.advising_ticket_pipeline
  add column if not exists origin text not null default 'student_form',
  add column if not exists idempotency_key uuid;

alter table public.advising_ticket_pipeline
  drop constraint if exists advising_ticket_pipeline_origin_check;
alter table public.advising_ticket_pipeline
  add constraint advising_ticket_pipeline_origin_check check (origin in ('student_form', 'ai_escalation'));

-- Unique, sequential reference numbers (shown as REQ-00042). The data dictionary
-- in Chapter 3 calls for a sequential tracking number; the last characters of a
-- UUID collide once there are a few hundred requests. Existing tickets are
-- numbered in creation order. The backfill adds an identifier only, so the audit
-- and timestamp triggers are paused for that one statement.
alter table public.advising_ticket_pipeline add column if not exists reference_no bigint;
create sequence if not exists public.advising_ticket_reference_seq owned by public.advising_ticket_pipeline.reference_no;
do $$
declare
  -- Whatever the audit and timestamp triggers are called on this database, pause the ones that are
  -- currently enabled for this one identifier-only backfill, then enable exactly those again.
  paused text[] := array(select tgname::text from pg_trigger
                         where tgrelid = 'public.advising_ticket_pipeline'::regclass
                           and not tgisinternal and tgenabled <> 'D');
  trigger_name text;
begin
  foreach trigger_name in array paused loop
    execute format('alter table public.advising_ticket_pipeline disable trigger %I', trigger_name);
  end loop;
  with ordered as (
    select id, row_number() over (order by created_at, id) as position
    from public.advising_ticket_pipeline where reference_no is null
  )
  update public.advising_ticket_pipeline t
    set reference_no = o.position + coalesce((select max(reference_no) from public.advising_ticket_pipeline), 0)
    from ordered o where t.id = o.id;
  foreach trigger_name in array paused loop
    execute format('alter table public.advising_ticket_pipeline enable trigger %I', trigger_name);
  end loop;
  perform setval('public.advising_ticket_reference_seq',
    greatest(coalesce((select max(reference_no) from public.advising_ticket_pipeline), 0), 1),
    (select count(*) > 0 from public.advising_ticket_pipeline));
end $$;
alter table public.advising_ticket_pipeline
  alter column reference_no set default nextval('public.advising_ticket_reference_seq'),
  alter column reference_no set not null;
create unique index if not exists advising_ticket_reference_no_idx on public.advising_ticket_pipeline (reference_no);
grant usage on sequence public.advising_ticket_reference_seq to authenticated, service_role;

create unique index if not exists advising_ticket_idempotency_idx
  on public.advising_ticket_pipeline (student_id, idempotency_key) where idempotency_key is not null;
create index if not exists advising_ticket_queue_idx
  on public.advising_ticket_pipeline (status, created_at) where state = 'active';
create index if not exists advising_ticket_assignee_idx
  on public.advising_ticket_pipeline (assigned_to) where assigned_to is not null;

-- Direct client inserts (older clients) get server-owned values. Trusted roles
-- (service_role, the migration owner, and owner-privileged functions) set their
-- own values. SECURITY INVOKER is deliberate: current_user is the API role.
create or replace function public.normalize_new_advising_ticket()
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
  if not exists (select 1 from public.advising_categories c where c.code = new.category and c.is_active) then
    raise exception 'Choose one of the listed request types' using errcode = '22023';
  end if;
  new.description := btrim(coalesce(new.description, ''));
  if char_length(new.description) not between 10 and 5000 then
    raise exception 'Describe the concern in 10 to 5000 characters' using errcode = '22023';
  end if;
  new.status := 'submitted';
  new.priority := 'normal';
  new.state := 'active';
  new.flagged := false;
  new.assigned_to := null;
  new.assigned_office := null;
  new.public_note := null;
  new.resolved_at := null;
  new.origin := 'student_form';
  new.reference_no := nextval('public.advising_ticket_reference_seq');
  new.created_at := now();
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists advising_ticket_normalize_insert on public.advising_ticket_pipeline;
create trigger advising_ticket_normalize_insert
before insert on public.advising_ticket_pipeline
for each row execute function public.normalize_new_advising_ticket();

-- The audit log records the transaction's actor, including service-role paths.
create or replace function public.audit_ticket_changes()
returns trigger language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  insert into public.ticket_audit_logs(ticket_id, actor_id, action, old_data, new_data)
  values (
    coalesce(new.id, old.id), cas_internal.current_actor_id(), lower(tg_op),
    case when tg_op = 'INSERT' then null else to_jsonb(old) end,
    case when tg_op = 'DELETE' then null else to_jsonb(new) end
  );
  return coalesce(new, old);
end $$;

-- 3. Status history -----------------------------------------------------------
create table public.ticket_status_history (
  id bigint generated always as identity primary key,
  ticket_id uuid not null references public.advising_ticket_pipeline(id) on delete cascade,
  status text not null check (status in ('submitted', 'under_evaluation', 'action_required', 'resolved')),
  entered_at timestamptz not null,
  left_at timestamptz,
  actor_id uuid references public.users_account_registry(id),
  check (left_at is null or left_at >= entered_at)
);
create index ticket_status_history_ticket_idx on public.ticket_status_history (ticket_id, entered_at, id);
create unique index ticket_status_history_open_idx on public.ticket_status_history (ticket_id) where left_at is null;
create index ticket_status_history_entered_idx on public.ticket_status_history (status, entered_at);

-- Rows are written once; an open interval may only be closed.
create or replace function public.protect_ticket_status_history()
returns trigger language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Status history cannot be deleted' using errcode = '42501';
  end if;
  if old.left_at is not null or new.left_at is null
    or (to_jsonb(new) - 'left_at') is distinct from (to_jsonb(old) - 'left_at') then
    raise exception 'Status history can only record when a status ended' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger ticket_status_history_protect
before update or delete on public.ticket_status_history
for each row execute function public.protect_ticket_status_history();

create or replace function public.track_ticket_status()
returns trigger language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.ticket_status_history (ticket_id, status, entered_at, actor_id)
    values (new.id, new.status, new.created_at, coalesce(cas_internal.current_actor_id(), new.student_id));
  elsif new.status is distinct from old.status then
    update public.ticket_status_history set left_at = now()
      where ticket_id = new.id and left_at is null;
    insert into public.ticket_status_history (ticket_id, status, entered_at, actor_id)
    values (new.id, new.status, now(), cas_internal.current_actor_id());
  end if;
  return null;
end $$;

drop trigger if exists advising_ticket_status_history on public.advising_ticket_pipeline;
create trigger advising_ticket_status_history
after insert or update of status on public.advising_ticket_pipeline
for each row execute function public.track_ticket_status();

-- Backfill from the ticket audit log; tickets without audit rows start at creation.
insert into public.ticket_status_history (ticket_id, status, entered_at, left_at, actor_id)
with changes as (
  select t.id as ticket_id, 'submitted'::text as status, t.created_at as at, t.student_id as actor, 0::bigint as seq
  from public.advising_ticket_pipeline t
  where not exists (select 1 from public.ticket_status_history h where h.ticket_id = t.id)
  union all
  select a.ticket_id, a.new_data ->> 'status', a.created_at, a.actor_id, a.id
  from public.ticket_audit_logs a
  where a.action = 'update'
    and (a.old_data ->> 'status') is distinct from (a.new_data ->> 'status')
    and (a.new_data ->> 'status') in ('submitted', 'under_evaluation', 'action_required', 'resolved')
    and not exists (select 1 from public.ticket_status_history h where h.ticket_id = a.ticket_id)
), ordered as (
  select ticket_id, status, at, actor, seq,
    lead(at) over (partition by ticket_id order by at, seq) as next_at
  from changes
)
-- GREATEST ignores NULL, so the open (latest) interval is kept open explicitly.
select ticket_id, status, at, case when next_at is null then null else greatest(next_at, at) end, actor
from ordered;

-- Make the open interval agree with each ticket's current status.
do $$
declare stale record;
begin
  for stale in
    select t.id, t.status, t.updated_at, h.id as history_id, h.entered_at
    from public.advising_ticket_pipeline t
    join public.ticket_status_history h on h.ticket_id = t.id and h.left_at is null
    where h.status <> t.status
  loop
    update public.ticket_status_history set left_at = greatest(stale.updated_at, stale.entered_at)
      where id = stale.history_id;
    insert into public.ticket_status_history (ticket_id, status, entered_at)
    values (stale.id, stale.status, greatest(stale.updated_at, stale.entered_at));
  end loop;
end $$;

alter table public.ticket_status_history enable row level security;
revoke all on table public.ticket_status_history from anon, authenticated;
grant select on table public.ticket_status_history to authenticated;
create policy ticket_status_history_read on public.ticket_status_history
  for select to authenticated using (
    public.has_cas_history_access() and (
      public.is_staff_or_admin()
      or exists (select 1 from public.advising_ticket_pipeline t where t.id = ticket_id and t.student_id = auth.uid())
    )
  );

-- 4. Message thread -----------------------------------------------------------
create table public.ticket_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.advising_ticket_pipeline(id) on delete cascade,
  author_id uuid not null references public.users_account_registry(id),
  author_role text not null check (author_role in ('student', 'staff')),
  kind text not null check (kind in ('message', 'info_request', 'reply', 'resolution')),
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  -- Actual write time keeps thread order even within one transaction.
  created_at timestamptz not null default clock_timestamp()
);
create index ticket_messages_ticket_idx on public.ticket_messages (ticket_id, created_at);

create trigger ticket_messages_append_only
before update or delete on public.ticket_messages
for each row execute function public.prevent_record_mutation();

alter table public.ticket_messages enable row level security;
revoke all on table public.ticket_messages from anon, authenticated;
grant select on table public.ticket_messages to authenticated;
create policy ticket_messages_read on public.ticket_messages
  for select to authenticated using (
    public.has_cas_history_access() and (
      public.is_staff_or_admin()
      or exists (select 1 from public.advising_ticket_pipeline t where t.id = ticket_id and t.student_id = auth.uid())
    )
  );

-- 5. Internal notes: attributed and append-only -------------------------------
create or replace function public.normalize_internal_note()
returns trigger language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.author_id := auth.uid();
    new.created_at := now();
  end if;
  new.note := btrim(new.note);
  return new;
end $$;

drop trigger if exists ticket_internal_notes_normalize on public.ticket_internal_notes;
create trigger ticket_internal_notes_normalize
before insert on public.ticket_internal_notes
for each row execute function public.normalize_internal_note();

drop trigger if exists ticket_internal_notes_append_only on public.ticket_internal_notes;
create trigger ticket_internal_notes_append_only
before update or delete on public.ticket_internal_notes
for each row execute function public.prevent_record_mutation();

drop policy if exists ticket_notes_staff_only on public.ticket_internal_notes;
create policy ticket_notes_staff_read on public.ticket_internal_notes
  for select to authenticated using (public.is_staff_or_admin() and public.has_active_cas_access());
create policy ticket_notes_staff_insert on public.ticket_internal_notes
  for insert to authenticated with check (
    public.is_staff_or_admin() and public.has_active_cas_access() and author_id = auth.uid()
  );
revoke update, delete, truncate on table public.ticket_internal_notes from anon, authenticated;

-- 6. Internal helpers (not callable by API roles) -----------------------------
create or replace function cas_internal.require_ticket_staff()
returns uuid language plpgsql stable
set search_path = pg_catalog, pg_temp
as $$
begin
  if not public.has_active_cas_access()
    or coalesce(public.current_profile_role() not in ('staff', 'super_admin'), true) then
    raise exception 'Verified active CAS staff access required' using errcode = '42501';
  end if;
  return auth.uid();
end $$;

create or replace function cas_internal.lock_open_ticket(p_ticket_id uuid)
returns public.advising_ticket_pipeline language plpgsql
set search_path = pg_catalog, pg_temp
as $$
declare ticket public.advising_ticket_pipeline%rowtype;
begin
  select * into ticket from public.advising_ticket_pipeline
    where id = p_ticket_id and state = 'active' for update;
  if not found then
    raise exception 'Advising request not found' using errcode = 'P0002';
  end if;
  return ticket;
end $$;

create or replace function cas_internal.add_ticket_message(
  p_ticket_id uuid, p_author uuid, p_role text, p_kind text, p_body text, p_min_length integer default 1
) returns uuid language plpgsql
set search_path = pg_catalog, pg_temp
as $$
declare message_id uuid; body text := btrim(coalesce(p_body, ''));
begin
  if char_length(body) < p_min_length or char_length(body) > 5000 then
    raise exception 'Write a message of % to 5000 characters', p_min_length using errcode = '22023';
  end if;
  insert into public.ticket_messages (ticket_id, author_id, author_role, kind, body)
  values (p_ticket_id, p_author, p_role, p_kind, body)
  returning id into message_id;
  return message_id;
end $$;

create or replace function cas_internal.claim_if_unassigned(p_ticket public.advising_ticket_pipeline, p_actor uuid)
returns void language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  if p_ticket.assigned_to is null then
    update public.advising_ticket_pipeline set assigned_to = p_actor, updated_at = now() where id = p_ticket.id;
    insert into public.ticket_routing_history (ticket_id, from_assignee, to_assignee, changed_by, reason)
    values (p_ticket.id, null, p_actor, p_actor, 'Picked up while processing');
  end if;
end $$;

-- 7. Client functions ---------------------------------------------------------
create or replace function public.create_advising_ticket(p_category text, p_description text, p_idempotency_key uuid)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  student uuid := auth.uid();
  description text := btrim(coalesce(p_description, ''));
  ticket public.advising_ticket_pipeline%rowtype;
begin
  if not public.has_active_cas_access() or public.current_profile_role()::text is distinct from 'student' then
    raise exception 'Verified active CAS student access required' using errcode = '42501';
  end if;
  if p_idempotency_key is null then
    raise exception 'A request key is required' using errcode = '22023';
  end if;
  select * into ticket from public.advising_ticket_pipeline
    where student_id = student and idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('id', ticket.id, 'reference_no', ticket.reference_no, 'status', ticket.status,
      'created_at', ticket.created_at, 'duplicate', true);
  end if;
  if not exists (select 1 from public.advising_categories c where c.code = p_category and c.is_active) then
    raise exception 'Choose one of the listed request types' using errcode = '22023';
  end if;
  if char_length(description) not between 10 and 5000 then
    raise exception 'Describe the concern in 10 to 5000 characters' using errcode = '22023';
  end if;
  insert into public.advising_ticket_pipeline
    (student_id, category, description, status, priority, state, origin, idempotency_key)
  values (student, p_category, description, 'submitted', 'normal', 'active', 'student_form', p_idempotency_key)
  on conflict (student_id, idempotency_key) where idempotency_key is not null do nothing
  returning * into ticket;
  if not found then
    select * into ticket from public.advising_ticket_pipeline
      where student_id = student and idempotency_key = p_idempotency_key;
    return jsonb_build_object('id', ticket.id, 'reference_no', ticket.reference_no, 'status', ticket.status,
      'created_at', ticket.created_at, 'duplicate', true);
  end if;
  return jsonb_build_object('id', ticket.id, 'reference_no', ticket.reference_no, 'status', ticket.status,
    'created_at', ticket.created_at, 'duplicate', false);
end $$;

create or replace function public.start_ticket_evaluation(p_ticket_id uuid)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare actor uuid := cas_internal.require_ticket_staff(); ticket public.advising_ticket_pipeline%rowtype;
begin
  ticket := cas_internal.lock_open_ticket(p_ticket_id);
  if ticket.status <> 'submitted' then
    raise exception 'Only a newly submitted request can be opened for evaluation' using errcode = '55000';
  end if;
  update public.advising_ticket_pipeline set status = 'under_evaluation', updated_at = now() where id = ticket.id;
  perform cas_internal.claim_if_unassigned(ticket, actor);
  return jsonb_build_object('id', ticket.id, 'status', 'under_evaluation');
end $$;

create or replace function public.request_ticket_information(p_ticket_id uuid, p_message text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare actor uuid := cas_internal.require_ticket_staff(); ticket public.advising_ticket_pipeline%rowtype;
begin
  ticket := cas_internal.lock_open_ticket(p_ticket_id);
  if ticket.status not in ('submitted', 'under_evaluation') then
    raise exception 'Information can be requested only while a request is open for evaluation' using errcode = '55000';
  end if;
  perform cas_internal.add_ticket_message(ticket.id, actor, 'staff', 'info_request', p_message, 10);
  if ticket.status = 'submitted' then
    -- The pass through Under Evaluation is part of this one step: no separate notice.
    perform set_config('cas_assist.quiet_status', 'under_evaluation', true);
    update public.advising_ticket_pipeline set status = 'under_evaluation', updated_at = now() where id = ticket.id;
  end if;
  update public.advising_ticket_pipeline set status = 'action_required', updated_at = now() where id = ticket.id;
  perform cas_internal.claim_if_unassigned(ticket, actor);
  return jsonb_build_object('id', ticket.id, 'status', 'action_required');
end $$;

create or replace function public.reply_to_ticket(p_ticket_id uuid, p_message text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare student uuid := auth.uid(); ticket public.advising_ticket_pipeline%rowtype; next_status text;
begin
  if not public.has_active_cas_access() or public.current_profile_role()::text is distinct from 'student' then
    raise exception 'Verified active CAS student access required' using errcode = '42501';
  end if;
  ticket := cas_internal.lock_open_ticket(p_ticket_id);
  if ticket.student_id is distinct from student then
    raise exception 'Advising request not found' using errcode = 'P0002';
  end if;
  if ticket.status = 'resolved' then
    raise exception 'This request is resolved. Submit a new request for a new concern.' using errcode = '55000';
  end if;
  if ticket.status = 'action_required' then
    perform cas_internal.add_ticket_message(ticket.id, student, 'student', 'reply', p_message);
    update public.advising_ticket_pipeline set status = 'under_evaluation', updated_at = now() where id = ticket.id;
    next_status := 'under_evaluation';
  else
    perform cas_internal.add_ticket_message(ticket.id, student, 'student', 'message', p_message);
    update public.advising_ticket_pipeline set updated_at = now() where id = ticket.id;
    next_status := ticket.status;
  end if;
  return jsonb_build_object('id', ticket.id, 'status', next_status);
end $$;

create or replace function public.post_ticket_message(p_ticket_id uuid, p_message text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare actor uuid := cas_internal.require_ticket_staff(); ticket public.advising_ticket_pipeline%rowtype;
begin
  ticket := cas_internal.lock_open_ticket(p_ticket_id);
  if ticket.status = 'resolved' then
    raise exception 'This request is already resolved' using errcode = '55000';
  end if;
  perform cas_internal.add_ticket_message(ticket.id, actor, 'staff', 'message', p_message);
  update public.advising_ticket_pipeline set updated_at = now() where id = ticket.id;
  perform cas_internal.claim_if_unassigned(ticket, actor);
  return jsonb_build_object('id', ticket.id, 'status', ticket.status);
end $$;

create or replace function public.resolve_advising_ticket(p_ticket_id uuid, p_message text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare actor uuid := cas_internal.require_ticket_staff(); ticket public.advising_ticket_pipeline%rowtype;
begin
  ticket := cas_internal.lock_open_ticket(p_ticket_id);
  if ticket.status = 'resolved' then
    raise exception 'This request is already resolved' using errcode = '55000';
  end if;
  perform cas_internal.add_ticket_message(ticket.id, actor, 'staff', 'resolution', p_message, 10);
  update public.advising_ticket_pipeline set status = 'resolved', updated_at = now() where id = ticket.id;
  perform cas_internal.claim_if_unassigned(ticket, actor);
  return jsonb_build_object('id', ticket.id, 'status', 'resolved');
end $$;

create or replace function public.assign_advising_ticket(p_ticket_id uuid, p_assignee uuid, p_reason text default null)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare actor uuid := cas_internal.require_ticket_staff(); ticket public.advising_ticket_pipeline%rowtype;
begin
  ticket := cas_internal.lock_open_ticket(p_ticket_id);
  if ticket.status = 'resolved' then
    raise exception 'Resolved requests cannot be reassigned' using errcode = '55000';
  end if;
  if p_assignee is not null and not exists (
    select 1 from public.users_account_registry u
    where u.id = p_assignee and u.role in ('staff', 'super_admin')
      and u.state = 'active' and u.verification_status = 'verified'
  ) then
    raise exception 'Assign the request to an active CAS staff account' using errcode = '22023';
  end if;
  if ticket.assigned_to is not distinct from p_assignee then
    return jsonb_build_object('id', ticket.id, 'assigned_to', p_assignee);
  end if;
  update public.advising_ticket_pipeline set assigned_to = p_assignee, updated_at = now() where id = ticket.id;
  insert into public.ticket_routing_history (ticket_id, from_assignee, to_assignee, changed_by, reason)
  values (ticket.id, ticket.assigned_to, p_assignee, actor, nullif(btrim(coalesce(p_reason, '')), ''));
  return jsonb_build_object('id', ticket.id, 'assigned_to', p_assignee);
end $$;

create or replace function public.set_advising_ticket_flag(p_ticket_id uuid, p_flagged boolean)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare actor uuid := cas_internal.require_ticket_staff(); ticket public.advising_ticket_pipeline%rowtype;
begin
  ticket := cas_internal.lock_open_ticket(p_ticket_id);
  if p_flagged is null then
    raise exception 'Choose whether the request is flagged' using errcode = '22023';
  end if;
  update public.advising_ticket_pipeline set flagged = p_flagged, updated_at = now() where id = ticket.id;
  return jsonb_build_object('id', ticket.id, 'flagged', p_flagged, 'by', actor);
end $$;

-- Paginated, server-filtered staff queue. Oldest first by default (first in, first served).
create or replace function public.staff_ticket_queue(
  p_status text default null,
  p_category text default null,
  p_assignment text default 'all',
  p_flagged_only boolean default false,
  p_query text default null,
  p_sort text default 'oldest',
  p_limit integer default 25,
  p_offset integer default 0
) returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  actor uuid := cas_internal.require_ticket_staff();
  page_size integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  page_offset integer := greatest(coalesce(p_offset, 0), 0);
  search text := nullif(lower(btrim(coalesce(p_query, ''))), '');
  result jsonb;
begin
  if p_status is not null and p_status not in ('submitted', 'under_evaluation', 'action_required', 'resolved', 'open') then
    raise exception 'Unknown status filter' using errcode = '22023';
  end if;
  if coalesce(p_assignment, 'all') not in ('all', 'mine', 'unassigned') then
    raise exception 'Unknown assignment filter' using errcode = '22023';
  end if;
  if coalesce(p_sort, 'oldest') not in ('oldest', 'newest', 'updated') then
    raise exception 'Unknown sort order' using errcode = '22023';
  end if;

  with filtered as (
    select t.*, s.display_name as student_name, s.email as student_email, s.student_number,
      a.display_name as assignee_name
    from public.advising_ticket_pipeline t
    join public.users_account_registry s on s.id = t.student_id
    left join public.users_account_registry a on a.id = t.assigned_to
    where t.state = 'active'
      and (p_status is null
        or (p_status = 'open' and t.status <> 'resolved')
        or t.status = p_status)
      and (p_category is null or t.category = p_category)
      and (coalesce(p_assignment, 'all') = 'all'
        or (p_assignment = 'mine' and t.assigned_to = actor)
        or (p_assignment = 'unassigned' and t.assigned_to is null))
      and (not coalesce(p_flagged_only, false) or t.flagged)
      and (search is null
        or lower(t.description) like '%' || search || '%'
        or lower(s.display_name) like '%' || search || '%'
        or lower(s.email) like '%' || search || '%'
        or coalesce(s.student_number, '') like '%' || search || '%'
        or (regexp_replace(search, '^(req|ref)[- ]?', '') ~ '^[0-9]{1,12}$'
          and t.reference_no = regexp_replace(search, '^(req|ref)[- ]?', '')::bigint))
  ), counted as (
    select count(*)::int as total from filtered
  ), page as (
    select f.*,
      (select count(*)::int from public.ticket_messages m where m.ticket_id = f.id) as message_count,
      (select m.author_role from public.ticket_messages m where m.ticket_id = f.id
        order by m.created_at desc limit 1) as last_message_role
    from filtered f
    order by
      case when coalesce(p_sort, 'oldest') = 'oldest' then f.created_at end asc,
      case when p_sort = 'newest' then f.created_at end desc,
      case when p_sort = 'updated' then f.updated_at end desc,
      f.id
    limit page_size offset page_offset
  )
  select jsonb_build_object(
    'total', (select total from counted),
    'limit', page_size,
    'offset', page_offset,
    'items', coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id,
      'reference_no', p.reference_no,
      'category', p.category,
      'description', left(p.description, 280),
      'status', p.status,
      'priority', p.priority,
      'flagged', p.flagged,
      'origin', p.origin,
      'created_at', p.created_at,
      'updated_at', p.updated_at,
      'assigned_to', p.assigned_to,
      'assignee_name', p.assignee_name,
      'student_id', p.student_id,
      'student_name', p.student_name,
      'student_email', p.student_email,
      'student_number', p.student_number,
      'message_count', p.message_count,
      'awaiting', case
        when p.status = 'action_required' then 'student'
        when p.status in ('submitted', 'under_evaluation') then 'staff'
        else null end,
      'last_message_role', p.last_message_role
    ) order by
      case when coalesce(p_sort, 'oldest') = 'oldest' then p.created_at end asc,
      case when p_sort = 'newest' then p.created_at end desc,
      case when p_sort = 'updated' then p.updated_at end desc,
      p.id), '[]'::jsonb)
  ) into result
  from page p;
  return result;
end $$;

-- Staff list for the assignment picker.
create or replace function public.list_ticket_assignees()
returns table (id uuid, display_name text, role text)
language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select u.id, u.display_name, u.role::text
  from public.users_account_registry u
  where cas_internal.require_ticket_staff() is not null
    and u.role in ('staff', 'super_admin') and u.state = 'active' and u.verification_status = 'verified'
  order by u.display_name
$$;

-- 8. AI escalation: idempotent, validated, attributed -------------------------
create or replace function public.escalate_ai_query_to_ticket(
  p_student_id uuid, p_query_id uuid, p_category text, p_justification text
)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  query_log public.ai_query_logs%rowtype;
  ticket_id uuid;
  description text := btrim(coalesce(p_justification, ''));
begin
  -- This service-only RPC receives the backend-validated end-user ID explicitly.
  perform set_config('cas_assist.actor_id', p_student_id::text, true);
  if not exists (
    select 1 from public.users_account_registry u
    join auth.users auth_user on auth_user.id = u.id
    join public.student_program_memberships m on m.student_id = u.id
    join public.cas_programs p on p.code = m.program_code
    where u.id = p_student_id and u.role = 'student'
      and u.state = 'active' and u.verification_status = 'verified'
      and lower(u.email) = lower(auth_user.email)
      and lower(auth_user.email) ~ '^[^@[:space:]]+@neu[.]edu[.]ph$'
      and m.is_current and p.is_active and m.started_at <= current_date
      and (m.ended_at is null or m.ended_at >= current_date)
  ) then
    raise exception 'Verified active CAS student access required' using errcode = '42501';
  end if;
  select * into query_log from public.ai_query_logs
    where id = p_query_id and student_id = p_student_id for update;
  if not found then
    raise exception 'AI query does not belong to the student' using errcode = 'P0002';
  end if;
  if query_log.escalated_ticket_id is not null then
    return jsonb_build_object('id', query_log.escalated_ticket_id,
      'status', (select status from public.advising_ticket_pipeline where id = query_log.escalated_ticket_id),
      'duplicate', true);
  end if;
  if not exists (select 1 from public.advising_categories c where c.code = p_category and c.is_active) then
    raise exception 'Choose one of the listed request types' using errcode = '22023';
  end if;
  if char_length(description) not between 10 and 5000 then
    raise exception 'Describe the concern in 10 to 5000 characters' using errcode = '22023';
  end if;
  insert into public.advising_ticket_pipeline (student_id, category, description, status, priority, state, origin)
  values (p_student_id, p_category, description, 'submitted', 'normal', 'active', 'ai_escalation')
  returning id into ticket_id;
  update public.ai_query_logs set outcome = 'escalated', escalated_ticket_id = ticket_id
    where id = p_query_id;
  return jsonb_build_object('id', ticket_id, 'status', 'submitted', 'duplicate', false);
end $$;

-- 9. Privileges ---------------------------------------------------------------
revoke all on function cas_internal.current_actor_id() from public;
revoke all on function cas_internal.require_ticket_staff() from public;
revoke all on function cas_internal.lock_open_ticket(uuid) from public;
revoke all on function cas_internal.add_ticket_message(uuid, uuid, text, text, text, integer) from public;
revoke all on function cas_internal.claim_if_unassigned(public.advising_ticket_pipeline, uuid) from public;

do $$
declare signature text;
begin
  foreach signature in array array[
    'public.create_advising_ticket(text,text,uuid)',
    'public.start_ticket_evaluation(uuid)',
    'public.request_ticket_information(uuid,text)',
    'public.reply_to_ticket(uuid,text)',
    'public.post_ticket_message(uuid,text)',
    'public.resolve_advising_ticket(uuid,text)',
    'public.assign_advising_ticket(uuid,uuid,text)',
    'public.set_advising_ticket_flag(uuid,boolean)',
    'public.staff_ticket_queue(text,text,text,boolean,text,text,integer,integer)',
    'public.list_ticket_assignees()'
  ] loop
    execute format('revoke all on function %s from public, anon, service_role', signature);
    execute format('grant execute on function %s to authenticated', signature);
  end loop;
end $$;

revoke all on function public.escalate_ai_query_to_ticket(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.escalate_ai_query_to_ticket(uuid, uuid, text, text) to service_role;
revoke all on function public.prevent_record_mutation() from public, anon, authenticated, service_role;
revoke all on function public.normalize_new_advising_ticket() from public, anon, authenticated, service_role;
revoke all on function public.normalize_internal_note() from public, anon, authenticated, service_role;
revoke all on function public.track_ticket_status() from public, anon, authenticated, service_role;
revoke all on function public.protect_ticket_status_history() from public, anon, authenticated, service_role;

commit;
