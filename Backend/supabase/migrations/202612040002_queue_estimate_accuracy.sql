-- Queue estimate accuracy (gap G-08; research objective 5, Little's Law and queue estimates).
--
-- The operations API already shows each student an estimate of when staff will open their request
-- (their place in line divided by how quickly the office has been opening requests). Nothing kept
-- those estimates, so their accuracy could not be reported. This migration keeps the FIRST start
-- estimate each request's student is shown, and compares it with when staff actually opened the
-- request: the first Under Evaluation entry in ticket_status_history, the same definition of
-- "opened" that the queue model uses. Both sides are measured in office minutes.
--
-- Writes: only the operations API (service role) through record_queue_estimate.
-- Reads: active verified staff and the super administrator, through get_queue_estimate_accuracy.
begin;

create table public.queue_estimate_snapshots (
  ticket_id uuid primary key references public.advising_ticket_pipeline(id) on delete cascade,
  student_id uuid not null references public.users_account_registry(id),
  estimated_at timestamptz not null default now(),
  queue_position integer not null check (queue_position >= 1),
  expected_start_office_minutes numeric(10, 1) not null check (expected_start_office_minutes >= 0),
  projected_start_at timestamptz not null,
  window_days integer not null check (window_days between 1 and 365),
  model text not null default 'position_over_start_rate' check (model in ('position_over_start_rate')),
  basis jsonb not null default '{}'::jsonb check (jsonb_typeof(basis) = 'object')
);
create index queue_estimate_snapshots_estimated_idx on public.queue_estimate_snapshots (estimated_at);

comment on table public.queue_estimate_snapshots is
  'First queue start estimate shown to the student for each advising request, kept to measure estimate accuracy (G-08).';

-- No client reads or writes: RLS on with no permissive policy, and no table grants for client roles.
alter table public.queue_estimate_snapshots enable row level security;
revoke all on public.queue_estimate_snapshots from public, anon, authenticated;

-- Called by the operations API when it computes a student's estimate. Only a request that is still
-- waiting to be opened and belongs to that student gets a snapshot, and the first snapshot wins.
create or replace function public.record_queue_estimate(
  p_ticket_id uuid,
  p_student_id uuid,
  p_queue_position integer,
  p_expected_start_office_minutes numeric,
  p_projected_start_at timestamptz,
  p_window_days integer,
  p_basis jsonb default '{}'::jsonb
) returns boolean language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare inserted integer;
begin
  if p_queue_position is null or p_queue_position < 1
    or p_expected_start_office_minutes is null or p_expected_start_office_minutes < 0
    or p_projected_start_at is null or p_window_days is null then
    raise exception 'A complete start estimate is required' using errcode = '22023';
  end if;
  insert into public.queue_estimate_snapshots
    (ticket_id, student_id, queue_position, expected_start_office_minutes, projected_start_at, window_days, basis)
  select t.id, t.student_id, p_queue_position, round(p_expected_start_office_minutes, 1), p_projected_start_at,
         least(greatest(p_window_days, 1), 365),
         case when jsonb_typeof(p_basis) = 'object' then p_basis else '{}'::jsonb end
  from public.advising_ticket_pipeline t
  where t.id = p_ticket_id and t.student_id = p_student_id and t.status = 'submitted' and t.state = 'active'
  on conflict (ticket_id) do nothing;
  get diagnostics inserted = row_count;
  return inserted = 1;
end $$;

-- Accuracy over snapshots taken in the period. Errors are in office minutes:
--   absolute error = |estimated - actual|; signed error = actual - estimated
--   (positive means requests were opened later than the student was told).
create or replace function public.get_queue_estimate_accuracy(p_window_days integer default 30)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  window_days integer := least(greatest(coalesce(p_window_days, 30), 7), 180);
  window_start timestamptz := now() - make_interval(days => window_days);
  result jsonb;
begin
  perform cas_internal.require_ticket_staff();
  with snapshots as (
    select s.ticket_id, s.estimated_at, s.expected_start_office_minutes as estimated, t.status,
      (select min(h.entered_at) from public.ticket_status_history h
        where h.ticket_id = s.ticket_id and h.status = 'under_evaluation') as started_at
    from public.queue_estimate_snapshots s
    join public.advising_ticket_pipeline t on t.id = s.ticket_id
    where s.estimated_at >= window_start and t.state = 'active'
  ), measured as (
    select estimated, public.cas_office_minutes(estimated_at, started_at) as actual
    from snapshots
    where started_at is not null and started_at >= estimated_at
  )
  select jsonb_build_object(
    'windowDays', window_days,
    'estimates', (select count(*) from snapshots),
    'measured', (select count(*) from measured),
    'stillWaiting', (select count(*) from snapshots where started_at is null and status = 'submitted'),
    'closedWithoutReview', (select count(*) from snapshots where started_at is null and status <> 'submitted'),
    'meanAbsoluteErrorMinutes', (select round(avg(abs(estimated - actual)), 1) from measured),
    'medianAbsoluteErrorMinutes', (select round((percentile_cont(0.5) within group (order by abs(estimated - actual)::double precision))::numeric, 1) from measured),
    'meanSignedErrorMinutes', (select round(avg(actual - estimated), 1) from measured),
    'meanEstimatedMinutes', (select round(avg(estimated), 1) from measured),
    'meanActualMinutes', (select round(avg(actual), 1) from measured)
  ) into result;
  return result;
end $$;

revoke all on function public.record_queue_estimate(uuid, uuid, integer, numeric, timestamptz, integer, jsonb) from public, anon, authenticated;
grant execute on function public.record_queue_estimate(uuid, uuid, integer, numeric, timestamptz, integer, jsonb) to service_role;
revoke all on function public.get_queue_estimate_accuracy(integer) from public, anon;
grant execute on function public.get_queue_estimate_accuracy(integer) to authenticated;

commit;
