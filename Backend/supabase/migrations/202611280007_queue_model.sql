-- Queue model inputs (review finding H5, paper §3.9).
--
-- Waiting is measured on the CAS office calendar (office minutes), not in
-- calendar hours. The status history gives the true phases of each request:
-- waiting to be opened (Submitted), being worked on (Under Evaluation) and
-- waiting on the student (Action Required, excluded from service time).
--
-- get_queue_model_inputs() returns the raw, data-based inputs. The backend's
-- queue model (one tested implementation) turns them into the Little's Law,
-- triangular and personal estimates. The earlier RPCs stay for older clients.
begin;

insert into public.system_settings (key, value, description)
values ('office_hours',
  '{"timezone":"Asia/Manila","days":[1,2,3,4,5],"open":"08:00","close":"17:00","breakStart":"12:00","breakEnd":"13:00"}',
  'CAS office service hours used by the queue model (ISO weekdays, local times).')
on conflict (key) do nothing;

-- The configured office calendar, with safe defaults for missing fields.
create or replace function cas_internal.office_hours()
returns jsonb language sql stable
set search_path = pg_catalog, pg_temp
as $$
  select '{"timezone":"Asia/Manila","days":[1,2,3,4,5],"open":"08:00","close":"17:00","breakStart":"12:00","breakEnd":"13:00"}'::jsonb
    || coalesce((select value from public.system_settings where key = 'office_hours'), '{}'::jsonb)
$$;

-- Minutes of office time between two moments (open hours on office days, minus the break).
create or replace function public.cas_office_minutes(p_start timestamptz, p_end timestamptz)
returns numeric language plpgsql stable
set search_path = pg_catalog, pg_temp
as $$
declare
  hours jsonb := cas_internal.office_hours();
  zone text := hours ->> 'timezone';
  office_days integer[] := array(select jsonb_array_elements_text(hours -> 'days')::integer);
  total numeric;
begin
  if p_start is null or p_end is null or p_end <= p_start then
    return 0;
  end if;
  select coalesce(sum(
      greatest(0, extract(epoch from (least(p_end, d.close_at) - greatest(p_start, d.open_at))) / 60.0)
    - greatest(0, extract(epoch from (least(p_end, d.break_end, d.close_at) - greatest(p_start, d.break_start, d.open_at))) / 60.0)
  ), 0) into total
  from (
    select ((day::date + (hours ->> 'open')::time) at time zone zone) as open_at,
           ((day::date + (hours ->> 'close')::time) at time zone zone) as close_at,
           ((day::date + (hours ->> 'breakStart')::time) at time zone zone) as break_start,
           ((day::date + (hours ->> 'breakEnd')::time) at time zone zone) as break_end
    from generate_series((p_start at time zone zone)::date, (p_end at time zone zone)::date, interval '1 day') day
    where extract(isodow from day)::integer = any(office_days)
  ) d;
  return round(total, 2);
end $$;

-- Raw queue inputs for one student (position) or for the whole office.
create or replace function public.get_queue_model_inputs(
  p_student_id uuid default null, p_window_days integer default 30, p_category text default null
) returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  window_days integer := least(greatest(coalesce(p_window_days, 30), 7), 180);
  window_start timestamptz := now() - make_interval(days => window_days);
  hours jsonb := cas_internal.office_hours();
  zone text := hours ->> 'timezone';
  result jsonb;
begin
  with scoped as (
    select t.* from public.advising_ticket_pipeline t
    where t.state = 'active' and (p_category is null or t.category = p_category)
  ), waiting as (
    select s.id, s.student_id, row_number() over (order by s.created_at, s.reference_no) as position
    from scoped s where s.status = 'submitted'
  ), mine as (
    select s.id, s.status, s.reference_no, s.created_at,
      (select w.position from waiting w where w.id = s.id) as position
    from scoped s
    where p_student_id is not null and s.student_id = p_student_id and s.status <> 'resolved'
    order by case s.status when 'submitted' then 0 when 'under_evaluation' then 1 else 2 end, s.created_at
    limit 1
  ), first_starts as (
    select h.ticket_id, min(h.entered_at) as started_at
    from public.ticket_status_history h
    join scoped s on s.id = h.ticket_id
    where h.status = 'under_evaluation'
    group by h.ticket_id
  ), service as (
    select s.id,
      sum(public.cas_office_minutes(h.entered_at, coalesce(h.left_at, now()))) as minutes
    from scoped s
    join public.ticket_status_history h on h.ticket_id = s.id and h.status = 'under_evaluation'
    where s.status = 'resolved' and s.resolved_at >= window_start
    group by s.id
  ), system_time as (
    select public.cas_office_minutes(s.created_at, s.resolved_at)
      - coalesce((select sum(public.cas_office_minutes(h.entered_at, coalesce(h.left_at, s.resolved_at)))
                  from public.ticket_status_history h
                  where h.ticket_id = s.id and h.status = 'action_required'), 0) as minutes
    from scoped s where s.status = 'resolved' and s.resolved_at >= window_start
  )
  select jsonb_build_object(
    'calculatedAt', now(),
    'windowDays', window_days,
    'windowStart', window_start,
    'officeHours', hours,
    'officeMinutesInWindow', public.cas_office_minutes(window_start, now()),
    'category', p_category,
    'counts', jsonb_build_object(
      'submitted', (select count(*) from scoped where status = 'submitted'),
      'underEvaluation', (select count(*) from scoped where status = 'under_evaluation'),
      'actionRequired', (select count(*) from scoped where status = 'action_required')
    ),
    'arrivals', (select count(*) from scoped where created_at >= window_start),
    'starts', (select count(*) from first_starts where started_at >= window_start),
    'resolved', (select count(*) from scoped where status = 'resolved' and resolved_at >= window_start),
    'serviceMinutes', coalesce((select jsonb_agg(round(minutes, 2) order by minutes) from service where minutes > 0), '[]'::jsonb),
    'waitToStartMinutes', coalesce((
      select jsonb_agg(round(public.cas_office_minutes(s.created_at, f.started_at), 2) order by f.started_at)
      from first_starts f join scoped s on s.id = f.ticket_id where f.started_at >= window_start), '[]'::jsonb),
    'timeInSystemMinutes', coalesce((select jsonb_agg(round(greatest(minutes, 0), 2)) from system_time), '[]'::jsonb),
    'arrivalsByHour', coalesce((
      select jsonb_agg(jsonb_build_object('weekday', weekday, 'hour', hour, 'count', total) order by total desc, weekday, hour)
      from (
        select extract(isodow from created_at at time zone zone)::integer as weekday,
               extract(hour from created_at at time zone zone)::integer as hour,
               count(*) as total
        from scoped where created_at >= window_start group by 1, 2
      ) slots), '[]'::jsonb),
    'student', (select jsonb_build_object('ticketId', m.id, 'status', m.status, 'referenceNo', m.reference_no,
                  'position', m.position, 'submittedAt', m.created_at) from mine m)
  ) into result;
  return result;
end $$;

revoke all on function cas_internal.office_hours() from public;
revoke all on function public.cas_office_minutes(timestamptz, timestamptz) from public, anon;
grant execute on function public.cas_office_minutes(timestamptz, timestamptz) to authenticated, service_role;
revoke all on function public.get_queue_model_inputs(uuid, integer, text) from public, anon, authenticated;
grant execute on function public.get_queue_model_inputs(uuid, integer, text) to service_role;

commit;
