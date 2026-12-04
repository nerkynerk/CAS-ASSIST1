-- Knowledge base and AI records for retrieval-augmented answers
-- (review findings C1, H1, M1, M2; paper §3.4 modules 10-13, §3.8.1).
--
-- * knowledge_documents holds the sources the assistant may answer from, with a
--   governance status (draft, provisional, approved, archived), a source type
--   (provisional reference, official handbook/memo/procedure, CAS Assist guide),
--   audience roles and an append-only version history. Documents are written
--   only by the backend's knowledge routes.
-- * knowledge_chunks are the retrieval units (one per section) for keyword (BM25F) search.
--   No embeddings: the specification excludes external AI services, and keyword search needs no extension.
-- * ai_query_logs records which sources produced each answer, how the answer was
--   produced, and an outcome that separates "answered" from a deflection the
--   student actually confirmed.
-- * The duplicate SQL answering engine is removed: answers come from one engine.
-- * consume_rate_limit() gives per-user limits shared by every API instance.
begin;

create table public.knowledge_documents (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  title text not null check (char_length(btrim(title)) between 3 and 160),
  category text not null check (category ~ '^[a-z][a-z_]{1,39}$'),
  source_type text not null check (source_type in
    ('provisional_reference', 'official_handbook', 'official_memo', 'office_procedure', 'app_guide')),
  status text not null default 'draft' check (status in ('draft', 'provisional', 'approved', 'archived')),
  version integer not null default 1 check (version >= 1),
  summary text not null default '' check (char_length(summary) <= 400),
  body text not null check (char_length(btrim(body)) between 40 and 40000),
  keywords text[] not null default '{}',
  audience_roles text[] not null default array['student', 'faculty', 'staff', 'super_admin']
    check (cardinality(audience_roles) > 0 and audience_roles <@ array['student', 'faculty', 'staff', 'super_admin']),
  source_note text check (source_note is null or char_length(source_note) <= 400),
  created_by uuid references public.users_account_registry(id),
  updated_by uuid references public.users_account_registry(id),
  approved_by uuid references public.users_account_registry(id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Only CAS Assist's own guides may be approved without a named approver.
  check (status <> 'approved' or source_type = 'app_guide' or (approved_by is not null and approved_at is not null)),
  -- Provisional reference material is never presented as approved CAS policy.
  check (source_type <> 'provisional_reference' or status in ('draft', 'provisional', 'archived'))
);
create index knowledge_documents_status_idx on public.knowledge_documents (status);

create table public.knowledge_document_versions (
  id bigint generated always as identity primary key,
  document_id uuid not null references public.knowledge_documents(id) on delete cascade,
  version integer not null,
  title text not null,
  category text not null,
  source_type text not null,
  status text not null,
  summary text not null,
  body text not null,
  keywords text[] not null,
  audience_roles text[] not null,
  changed_by uuid references public.users_account_registry(id),
  created_at timestamptz not null default clock_timestamp()
);
create index knowledge_document_versions_doc_idx on public.knowledge_document_versions (document_id, created_at);

create trigger knowledge_document_versions_append_only
before update or delete on public.knowledge_document_versions
for each row execute function public.prevent_record_mutation();

-- Content edits bump the version; every change appends a history row.
create or replace function public.version_knowledge_document()
returns trigger language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  if tg_op = 'UPDATE' and (new.title, new.category, new.summary, new.body, new.keywords, new.audience_roles)
     is distinct from (old.title, old.category, old.summary, old.body, old.keywords, old.audience_roles) then
    new.version := old.version + 1;
  elsif tg_op = 'UPDATE' then
    new.version := old.version;
  end if;
  new.updated_at := now();
  return new;
end $$;

create trigger knowledge_documents_version
before insert or update on public.knowledge_documents
for each row execute function public.version_knowledge_document();

create or replace function public.record_knowledge_version()
returns trigger language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  insert into public.knowledge_document_versions
    (document_id, version, title, category, source_type, status, summary, body, keywords, audience_roles, changed_by)
  values (new.id, new.version, new.title, new.category, new.source_type, new.status, new.summary, new.body,
          new.keywords, new.audience_roles, coalesce(new.updated_by, new.created_by));
  return null;
end $$;

create trigger knowledge_documents_history
after insert or update on public.knowledge_documents
for each row execute function public.record_knowledge_version();

create trigger knowledge_documents_audit after insert or update or delete on public.knowledge_documents
  for each row execute function public.audit_row_change('knowledge_document', 'id');

alter table public.knowledge_documents enable row level security;
revoke all on table public.knowledge_documents from anon, authenticated;
grant select on table public.knowledge_documents to authenticated;
create policy knowledge_documents_read on public.knowledge_documents
  for select to authenticated using (
    public.has_cas_history_access() and (
      public.current_profile_role() = 'super_admin'
      or (status in ('provisional', 'approved') and public.current_profile_role()::text = any(audience_roles))
    )
  );

alter table public.knowledge_document_versions enable row level security;
revoke all on table public.knowledge_document_versions from anon, authenticated;
grant select on table public.knowledge_document_versions to authenticated;
create policy knowledge_document_versions_admin_read on public.knowledge_document_versions
  for select to authenticated using (public.current_profile_role() = 'super_admin' and public.has_active_cas_access());

create table public.knowledge_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.knowledge_documents(id) on delete cascade,
  document_version integer not null,
  chunk_index integer not null check (chunk_index >= 0),
  heading text,
  content text not null check (char_length(content) between 1 and 8000),
  token_count integer not null default 0,
  created_at timestamptz not null default now(),
  unique (document_id, document_version, chunk_index)
);
create index knowledge_chunks_document_idx on public.knowledge_chunks (document_id, document_version);
alter table public.knowledge_chunks enable row level security;
revoke all on table public.knowledge_chunks from anon, authenticated;

-- AI records -------------------------------------------------------------------------------
alter table public.ai_query_logs
  add column if not exists answer_mode text,
  add column if not exists retrieval jsonb,
  add column if not exists model text,
  add column if not exists latency_ms integer,
  add column if not exists knowledge_status text;
alter table public.ai_query_logs drop constraint if exists ai_query_logs_outcome_check;
alter table public.ai_query_logs add constraint ai_query_logs_outcome_check check (outcome in
  ('pending', 'answered', 'deflected', 'unresolved', 'escalated', 'low_confidence', 'out_of_scope', 'decision_request'));
alter table public.ai_query_logs drop constraint if exists ai_query_logs_answer_mode_check;
alter table public.ai_query_logs add constraint ai_query_logs_answer_mode_check
  check (answer_mode is null or answer_mode in ('generated', 'extractive', 'abstained'));
alter table public.ai_query_logs drop constraint if exists ai_query_logs_knowledge_status_check;
alter table public.ai_query_logs add constraint ai_query_logs_knowledge_status_check
  check (knowledge_status is null or knowledge_status in ('approved', 'provisional', 'app_guide', 'mixed'));

-- Feedback turns an answered question into a confirmed deflection or an
-- unresolved one; feedback on an abstention never counts as a deflection.
create or replace function public.record_ai_feedback(p_user_id uuid, p_query_id uuid, p_resolved boolean)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare next_outcome text;
begin
  if p_resolved is null then
    raise exception 'Choose whether the answer helped' using errcode = '22023';
  end if;
  update public.ai_query_logs
    set resolved_inquiry = p_resolved,
        outcome = case
          when outcome in ('answered', 'deflected', 'unresolved') then case when p_resolved then 'deflected' else 'unresolved' end
          else outcome end
    where id = p_query_id and student_id = p_user_id
    returning outcome into next_outcome;
  if not found then
    raise exception 'AI query not found' using errcode = 'P0002';
  end if;
  return jsonb_build_object('id', p_query_id, 'outcome', next_outcome);
end $$;

-- One answering engine: the SQL keyword engine is removed.
drop function if exists public.answer_tier1_question(text);
drop function if exists public.record_tier1_feedback(uuid, boolean);
comment on table public.tier1_knowledge_articles is
  'Superseded by knowledge_documents as of 202611280006. Kept read-only for clients that have not been updated.';
comment on table public.handbook_source_documents is 'Superseded by knowledge_documents as of 202611280006.';
comment on table public.handbook_knowledge_embeddings is 'Superseded by knowledge_chunks as of 202611280006.';

-- Shared fixed-window rate limits ----------------------------------------------------------
create table public.api_rate_limits (
  bucket text not null,
  subject text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (bucket, subject, window_start)
);
alter table public.api_rate_limits enable row level security;
revoke all on table public.api_rate_limits from anon, authenticated;

create or replace function public.consume_rate_limit(p_bucket text, p_subject text, p_limit integer, p_window_seconds integer)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  window_seconds integer := least(greatest(coalesce(p_window_seconds, 60), 1), 86400);
  bucket_start timestamptz := to_timestamp(floor(extract(epoch from clock_timestamp()) / window_seconds) * window_seconds);
  used integer;
begin
  if p_bucket !~ '^[a-z][a-z0-9_:-]{0,39}$' or char_length(coalesce(p_subject, '')) not between 1 and 200 or p_limit < 1 then
    raise exception 'Invalid rate limit request' using errcode = '22023';
  end if;
  insert into public.api_rate_limits as r (bucket, subject, window_start, hits)
  values (p_bucket, p_subject, bucket_start, 1)
  on conflict (bucket, subject, window_start) do update set hits = r.hits + 1
  returning hits into used;
  if random() < 0.02 then
    delete from public.api_rate_limits r where r.window_start < clock_timestamp() - interval '2 days';
  end if;
  return jsonb_build_object('allowed', used <= p_limit, 'remaining', greatest(p_limit - used, 0),
    'reset_at', bucket_start + make_interval(secs => window_seconds));
end $$;

-- Analytics with honest AI definitions ------------------------------------------------------
create or replace function public.get_system_analytics(p_window_days integer default 30)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  window_days integer := least(greatest(coalesce(p_window_days, 30), 1), 365);
  window_start timestamptz;
begin
  if not public.has_active_cas_access() or public.current_profile_role()::text is distinct from 'super_admin' then
    raise exception 'Super administrator access required' using errcode = '42501';
  end if;
  window_start := now() - make_interval(days => window_days);
  return jsonb_build_object(
    'generatedAt', now(),
    'windowDays', window_days,
    'users', (
      select jsonb_build_object(
        'total', count(*) filter (where deleted_at is null),
        'active', count(*) filter (where state = 'active' and deleted_at is null),
        'archived', count(*) filter (where state = 'archived_read_only' and deleted_at is null),
        'deleted', count(*) filter (where deleted_at is not null),
        'newInWindow', count(*) filter (where created_at >= window_start),
        'pendingVerification', count(*) filter (where verification_status = 'pending' and deleted_at is null),
        'student', count(*) filter (where role = 'student' and deleted_at is null),
        'faculty', count(*) filter (where role = 'faculty' and deleted_at is null),
        'staff', count(*) filter (where role = 'staff' and deleted_at is null),
        'superAdmin', count(*) filter (where role = 'super_admin' and deleted_at is null)
      ) from public.users_account_registry
    ),
    'advising', (
      select jsonb_build_object(
        'total', count(*),
        'newInWindow', count(*) filter (where created_at >= window_start),
        'submitted', count(*) filter (where status = 'submitted'),
        'underEvaluation', count(*) filter (where status = 'under_evaluation'),
        'actionRequired', count(*) filter (where status = 'action_required'),
        'resolved', count(*) filter (where status = 'resolved'),
        'unassignedOpen', count(*) filter (where status <> 'resolved' and assigned_to is null),
        'resolutionRate', coalesce(round(100.0 * count(*) filter (where status = 'resolved') / nullif(count(*), 0), 1), 0),
        'averageResolutionMinutes', coalesce(round(avg(extract(epoch from (resolved_at - created_at)) / 60.0) filter (where resolved_at is not null), 1), 0)
      ) from public.advising_ticket_pipeline where state = 'active'
    ),
    'documents', (
      select jsonb_build_object(
        'total', count(*),
        'newInWindow', count(*) filter (where requested_at >= window_start),
        'pending', count(*) filter (where status in ('submitted', 'under_evaluation', 'action_required', 'processing')),
        'ready', count(*) filter (where status = 'ready_for_pickup'),
        'completed', count(*) filter (where status = 'completed'),
        'rejected', count(*) filter (where status = 'rejected'),
        'completionRate', coalesce(round(100.0 * count(*) filter (where status = 'completed') / nullif(count(*), 0), 1), 0)
      ) from public.document_requests where state = 'active'
    ),
    'announcements', (
      select jsonb_build_object(
        'total', count(*),
        'newInWindow', count(*) filter (where created_at >= window_start),
        'published', count(*) filter (where state = 'published'),
        'draft', count(*) filter (where state = 'draft'),
        'archived', count(*) filter (where state = 'archived'),
        'pinned', count(*) filter (where pinned)
      ) from public.announcements
    ),
    'roomChanges', (
      select jsonb_build_object(
        'total', (select count(*) from public.spatial_logs),
        'newInWindow', (select count(*) from public.spatial_logs where created_at >= window_start),
        'activeNow', (select count(*) from public.spatial_logs
          where cancelled_at is null and effective_at <= now() and (expires_at is null or expires_at > now())),
        'cancelled', (select count(*) from public.spatial_logs where cancelled_at is not null),
        'acknowledgements', (select count(*) from public.spatial_log_acknowledgments)
      )
    ),
    'aiHelpdesk', (
      select jsonb_build_object(
        'total', count(*),
        'newInWindow', count(*) filter (where created_at >= window_start),
        'answered', count(*) filter (where outcome in ('answered', 'deflected', 'unresolved')),
        'confirmedHelpful', count(*) filter (where outcome = 'deflected' and resolved_inquiry is true),
        'notHelpful', count(*) filter (where outcome = 'unresolved'),
        'abstained', count(*) filter (where outcome in ('low_confidence', 'out_of_scope', 'decision_request')),
        'escalated', count(*) filter (where outcome = 'escalated' or escalated_ticket_id is not null),
        'lowConfidence', count(*) filter (where outcome = 'low_confidence'),
        'fromProvisionalSources', count(*) filter (where knowledge_status in ('provisional', 'mixed')),
        'generated', count(*) filter (where answer_mode = 'generated'),
        'extractive', count(*) filter (where answer_mode = 'extractive'),
        -- Share of all questions a student confirmed as answered (the deflection the paper measures).
        'resolutionRate', coalesce(round(100.0 * count(*) filter (where outcome = 'deflected' and resolved_inquiry is true) / nullif(count(*), 0), 1), 0),
        'answerRate', coalesce(round(100.0 * count(*) filter (where outcome in ('answered', 'deflected', 'unresolved')) / nullif(count(*), 0), 1), 0),
        'feedbackRate', coalesce(round(100.0 * count(*) filter (where outcome in ('deflected', 'unresolved'))
          / nullif(count(*) filter (where outcome in ('answered', 'deflected', 'unresolved')), 0), 1), 0)
      ) from public.ai_query_logs
    ),
    'notifications', (
      select jsonb_build_object(
        'inbox', (select count(*) from public.user_notifications),
        'newInWindow', (select count(*) from public.user_notifications where created_at >= window_start),
        'deliveries', (select count(*) from public.notification_delivery_logs),
        'successful', (select count(*) from public.notification_delivery_logs where lower(status) in ('sent', 'delivered', 'success', 'ok')),
        'failed', (select count(*) from public.notification_delivery_logs where lower(status) in ('failed', 'error', 'rejected')),
        'enabledDevices', (select count(*) from public.device_push_tokens where enabled)
          + (select count(*) from public.web_push_subscriptions where enabled),
        'successRate', coalesce((select round(100.0 * count(*) filter (where lower(status) in ('sent', 'delivered', 'success', 'ok')) / nullif(count(*), 0), 1)
          from public.notification_delivery_logs), 0)
      )
    ),
    'academics', (
      select jsonb_build_object(
        'programs', (select count(*) from public.cas_programs where is_active),
        'facultyAssignments', (select count(*) from public.faculty_assignments where is_active),
        'studentEnrollments', (select count(*) from public.student_enrollments where state = 'active'),
        'rooms', (select count(*) from public.campus_rooms where is_active),
        'calendarEvents', (select count(*) from public.academic_calendar_events where state = 'published')
      )
    ),
    'knowledge', (
      select jsonb_build_object(
        'documents', count(*) filter (where status <> 'archived'),
        'approved', count(*) filter (where status = 'approved' and source_type <> 'app_guide'),
        'provisional', count(*) filter (where status = 'provisional'),
        'drafts', count(*) filter (where status = 'draft'),
        'guides', count(*) filter (where source_type = 'app_guide' and status <> 'archived')
      ) from public.knowledge_documents
    )
  );
end $$;

-- Privileges ---------------------------------------------------------------------------------
revoke all on function public.version_knowledge_document() from public, anon, authenticated, service_role;
revoke all on function public.record_knowledge_version() from public, anon, authenticated, service_role;
do $$
declare signature text;
begin
  foreach signature in array array[
    'public.record_ai_feedback(uuid,uuid,boolean)',
    'public.consume_rate_limit(text,text,integer,integer)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', signature);
    execute format('grant execute on function %s to service_role', signature);
  end loop;
end $$;
revoke all on function public.get_system_analytics(integer) from public, anon;
grant execute on function public.get_system_analytics(integer) to authenticated;

commit;
