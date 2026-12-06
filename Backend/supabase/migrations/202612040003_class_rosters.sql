-- Class rosters (gap G-01; research objective 3, PRD FR-13, FR-14, FR-23).
--
-- Room changes already reach only the students actively enrolled in the faculty member's class, but
-- nobody could enter who teaches which class (faculty_assignments) or who is in it
-- (student_enrollments). This adds an Admin1 import, alongside the Student Registry roster import:
--
-- * One CSV row per student per class, for a registry term chosen in the app.
-- * Every row is validated here. A preview returns the classes and every problem; nothing changes
--   until the same rows are sent again with p_apply = true, when they are validated again.
-- * Students are matched by student number through the Student Registry and must be enrolled in
--   that term with a linked account. Class membership is never derived from the block alone.
-- * Applying upserts each class (faculty, subject, section, term), enrolls the listed students and
--   ends enrollments in those classes for students the file no longer lists. Classes not in the file
--   are untouched. Each applied import is recorded.
begin;

create table public.class_roster_imports (
  id uuid primary key default gen_random_uuid(),
  term_id uuid not null references public.academic_terms(id),
  file_name text not null check (char_length(file_name) between 1 and 200),
  file_sha256 text not null check (file_sha256 ~ '^[0-9a-f]{64}$'),
  row_count integer not null check (row_count >= 0),
  class_count integer not null check (class_count >= 0),
  enrolled_count integer not null check (enrolled_count >= 0),
  dropped_count integer not null check (dropped_count >= 0),
  skipped_count integer not null check (skipped_count >= 0),
  imported_by uuid not null references public.users_account_registry(id),
  imported_at timestamptz not null default now()
);
create index class_roster_imports_term_idx on public.class_roster_imports (term_id, imported_at desc);
alter table public.class_roster_imports enable row level security;
revoke all on public.class_roster_imports from public, anon, authenticated;

create or replace function cas_internal.try_time(p_value text)
returns time language plpgsql immutable
set search_path = pg_catalog, pg_temp
as $$
begin
  if p_value is null or btrim(p_value) = '' then return null; end if;
  return btrim(p_value)::time;
exception when others then
  return null;
end $$;

-- The shared parse_day_pattern() skips letters it does not know, which suits typed schedule text but
-- would let a misspelt file column through ("someday" reads as Saturday and Monday). An import accepts
-- only day names, the Monday-to-Friday range, or the compact letter codes (MWF, TTh, TuTh, S, Su).
create or replace function cas_internal.day_pattern_is_clear(p_pattern text)
returns boolean language sql immutable
set search_path = pg_catalog, pg_temp
as $$
  select v <> '' and (
    v ~ '^(daily|weekdays?|mon(day)?\s*(-|to)\s*fri(day)?)$'
    or v ~ ('^' || d || '([\s,/&]+(and\s+)?' || d || ')*$')
    or regexp_replace(v, '[\s,/&-]+', '', 'g') ~ '^(m|tu?|w|th|h|f|sa?|su)+$')
  from (select lower(btrim(coalesce(p_pattern, ''))) as v,
               '(mon(day)?|tue(s(day)?)?|wed(nesday)?|thu(r(s(day)?)?)?|fri(day)?|sat(urday)?|sun(day)?)'::text as d) x
$$;

-- Statuses that describe the class itself as valid; the class is created even if a student is skipped.
create or replace function cas_internal.class_row_creates_class(p_status text)
returns boolean language sql immutable
set search_path = pg_catalog, pg_temp
as $$ select p_status in ('ready', 'duplicate', 'unknown_student', 'not_enrolled', 'no_account') $$;

create or replace function public.class_roster_import(
  p_actor_id uuid,
  p_term_id uuid,
  p_file_name text,
  p_file_sha256 text,
  p_rows jsonb,
  p_apply boolean default false
) returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_term public.academic_terms%rowtype;
  v_term_code text;
  v_blocking integer;
  v_enrolled integer := 0;
  v_dropped integer := 0;
  v_import_id uuid;
  v_result jsonb;
begin
  perform cas_internal.require_primary_admin(p_actor_id, 'Only the primary administrator can import class rosters');
  select * into v_term from public.academic_terms where id = p_term_id;
  if not found then raise exception 'Choose an academic term' using errcode = 'P0002'; end if;
  if p_file_name is null or char_length(btrim(p_file_name)) not between 1 and 200 then
    raise exception 'The file name is missing or too long' using errcode = '22023';
  end if;
  if p_file_sha256 is null or p_file_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'The file fingerprint is invalid' using errcode = '22023';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'The file has no rows' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) > 5000 then
    raise exception 'The file has more than 5,000 rows; split it into smaller files' using errcode = '22023';
  end if;
  v_term_code := v_term.academic_year || '-' || v_term.semester;

  create temporary table if not exists class_roster_work (
    row_number integer, subject_code text, subject_title text, section_code text, block_code text,
    faculty_email text, days_text text, meeting_days smallint[], starts_at time, ends_at time,
    room_in text, room_code text, student_number text, faculty_id uuid, faculty_name text,
    student_id uuid, status text, message text
  ) on commit drop;
  truncate pg_temp.class_roster_work;

  insert into pg_temp.class_roster_work
    (row_number, subject_code, subject_title, section_code, block_code, faculty_email, days_text, meeting_days,
     starts_at, ends_at, room_in, student_number)
  select r.row_number, upper(btrim(coalesce(r.subject_code, ''))), btrim(coalesce(r.subject_title, '')),
         upper(btrim(coalesce(r.section_code, ''))), nullif(upper(btrim(coalesce(r.block_code, ''))), ''),
         lower(btrim(coalesce(r.faculty_email, ''))), btrim(coalesce(r.days, '')), public.parse_day_pattern(r.days),
         cas_internal.try_time(r.start_time), cas_internal.try_time(r.end_time),
         nullif(btrim(coalesce(r.room, '')), ''), btrim(coalesce(r.student_number, ''))
  from jsonb_to_recordset(p_rows) as r(row_number integer, subject_code text, subject_title text, section_code text,
    block_code text, faculty_email text, days text, start_time text, end_time text, room text, student_number text);

  -- 1. Values that cannot be used.
  update pg_temp.class_roster_work set status = 'invalid', message = problem
  from (
    select w.ctid as row_id, case
      when w.subject_code !~ '^[A-Z0-9][A-Z0-9 .-]{1,19}$' then 'Subject code is missing or uses characters other than letters, digits, spaces, dots and dashes'
      when char_length(w.subject_title) not between 2 and 120 then 'Subject title is missing or longer than 120 characters'
      when w.section_code !~ '^[A-Z0-9][A-Z0-9 .-]{0,19}$' then 'Section is missing or invalid'
      when w.block_code is not null and w.block_code !~ '^[A-Z0-9-]{1,20}$' then 'Block may use only letters, digits and dashes'
      when w.meeting_days is null or not cas_internal.day_pattern_is_clear(w.days_text) then 'Days are not recognised; write them like MWF, TTh or Monday'
      when w.starts_at is null or w.ends_at is null then 'Start and end times must look like 09:00 or 1:30 PM'
      when w.ends_at <= w.starts_at then 'The class must end after it starts'
      when w.faculty_email !~ '^[^@[:space:]]+@neu[.]edu[.]ph$' then 'Faculty email must be an @neu.edu.ph address'
      when w.student_number !~ '^[0-9-]{5,24}$' then 'Student number is missing or invalid'
    end as problem
    from pg_temp.class_roster_work w
  ) checked
  where class_roster_work.ctid = checked.row_id and checked.problem is not null;

  -- 2. Rooms come from the verified room list.
  update pg_temp.class_roster_work w set room_code = (
    select r.code from public.campus_rooms r where r.is_active and upper(r.code) = upper(w.room_in) order by r.code limit 1)
  where w.room_in is not null and w.status is null;
  update pg_temp.class_roster_work set status = 'unknown_room', message = 'Room is not in the room list; add it under Rooms first'
  where status is null and room_in is not null and room_code is null;

  -- 3. Faculty: an active, verified faculty account with this email.
  update pg_temp.class_roster_work w set faculty_id = u.id, faculty_name = u.display_name
  from public.users_account_registry u
  where w.status is null and lower(u.email) = w.faculty_email and u.role = 'faculty'
    and u.verification_status = 'verified' and u.state = 'active' and u.deleted_at is null;
  update pg_temp.class_roster_work set status = 'unknown_faculty', message = 'No active, verified faculty account uses this email'
  where status is null and faculty_id is null;

  -- 4. Every row for one class must describe it the same way.
  update pg_temp.class_roster_work w set status = 'conflict',
    message = 'Rows for this class disagree on the title, block, days, times or room'
  where w.status is null and exists (
    select 1 from pg_temp.class_roster_work o
    where o.status is null and o.faculty_id = w.faculty_id and o.subject_code = w.subject_code and o.section_code = w.section_code
      and (o.subject_title, coalesce(o.block_code, ''), o.meeting_days, o.starts_at, o.ends_at, coalesce(o.room_code, ''))
        is distinct from (w.subject_title, coalesce(w.block_code, ''), w.meeting_days, w.starts_at, w.ends_at, coalesce(w.room_code, '')));

  -- 5. Students: in the Student Registry, enrolled this term, with an active linked account.
  update pg_temp.class_roster_work w set
    student_id = case when m.enrolled and m.account_ok then m.account_id end,
    status = case when m.registry_id is null then 'unknown_student'
                  when not m.enrolled then 'not_enrolled'
                  when not m.account_ok then 'no_account' end,
    message = case when m.registry_id is null then 'Student number is not in the Student Registry'
                   when not m.enrolled then 'Not enrolled this term in the Student Registry'
                   when not m.account_ok then 'Has not activated a CAS Assist account yet; import the file again after they do' end
  from (
    select w2.ctid as row_id, r.id as registry_id, r.account_id,
      coalesce(e.enrollment_status = 'enrolled', false) as enrolled,
      coalesce(u.state = 'active' and u.deleted_at is null and u.role = 'student', false) as account_ok
    from pg_temp.class_roster_work w2
    left join public.student_registry r on r.student_number = w2.student_number
    left join public.student_term_enrollments e on e.registry_id = r.id and e.term_id = p_term_id
    left join public.users_account_registry u on u.id = r.account_id
    where w2.status is null
  ) m
  where w.ctid = m.row_id;

  -- 6. The same student listed twice for one class counts once.
  update pg_temp.class_roster_work w set status = 'duplicate', message = 'Repeats an earlier row for the same student and class'
  where w.status is null and exists (
    select 1 from pg_temp.class_roster_work o
    where o.status is null and o.student_id = w.student_id and o.faculty_id = w.faculty_id
      and o.subject_code = w.subject_code and o.section_code = w.section_code and o.row_number < w.row_number);
  update pg_temp.class_roster_work set status = 'ready' where status is null;

  select count(*) into v_blocking from pg_temp.class_roster_work
  where status in ('invalid', 'unknown_room', 'unknown_faculty', 'conflict');

  if p_apply then
    if v_blocking > 0 then
      raise exception 'Fix the rows marked as problems, then preview the file again' using errcode = '55000';
    end if;

    insert into public.faculty_assignments as fa (faculty_id, subject_code, subject_title, section_code, block_code, room,
      day_pattern, meeting_days, starts_at, ends_at, term_code, is_active, updated_at)
    select distinct on (w.faculty_id, w.subject_code, w.section_code)
      w.faculty_id, w.subject_code, w.subject_title, w.section_code, w.block_code, w.room_code, w.days_text, w.meeting_days,
      w.starts_at, w.ends_at, v_term_code, true, now()
    from pg_temp.class_roster_work w
    where cas_internal.class_row_creates_class(w.status)
    order by w.faculty_id, w.subject_code, w.section_code, w.row_number
    on conflict (faculty_id, subject_code, section_code, term_code) do update set
      subject_title = excluded.subject_title, block_code = excluded.block_code, room = excluded.room,
      day_pattern = excluded.day_pattern, meeting_days = excluded.meeting_days, starts_at = excluded.starts_at,
      ends_at = excluded.ends_at, is_active = true, updated_at = now();

    insert into public.student_enrollments as se (student_id, assignment_id, state)
    select distinct w.student_id, fa.id, 'active'
    from pg_temp.class_roster_work w
    join public.faculty_assignments fa on fa.faculty_id = w.faculty_id and fa.subject_code = w.subject_code
      and fa.section_code = w.section_code and fa.term_code = v_term_code
    where w.status = 'ready'
    on conflict (student_id, assignment_id) do update set state = 'active' where se.state <> 'active';
    get diagnostics v_enrolled = row_count;

    update public.student_enrollments se set state = 'dropped'
    from public.faculty_assignments fa
    where se.assignment_id = fa.id and fa.term_code = v_term_code and se.state = 'active'
      and exists (select 1 from pg_temp.class_roster_work w
                  where cas_internal.class_row_creates_class(w.status) and w.faculty_id = fa.faculty_id
                    and w.subject_code = fa.subject_code and w.section_code = fa.section_code)
      and not exists (select 1 from pg_temp.class_roster_work w
                      where w.status = 'ready' and w.student_id = se.student_id and w.faculty_id = fa.faculty_id
                        and w.subject_code = fa.subject_code and w.section_code = fa.section_code);
    get diagnostics v_dropped = row_count;

    insert into public.class_roster_imports (term_id, file_name, file_sha256, row_count, class_count, enrolled_count,
      dropped_count, skipped_count, imported_by)
    select p_term_id, btrim(p_file_name), p_file_sha256, count(*),
      (select count(*) from (select distinct faculty_id, subject_code, section_code from pg_temp.class_roster_work
                             where cas_internal.class_row_creates_class(status)) c),
      v_enrolled, v_dropped, count(*) filter (where status <> 'ready'), p_actor_id
    from pg_temp.class_roster_work
    returning id into v_import_id;
  end if;

  select jsonb_build_object(
    'applied', p_apply,
    'importId', v_import_id,
    'term', jsonb_build_object('id', v_term.id, 'label', cas_internal.term_label(v_term.academic_year, v_term.semester), 'code', v_term_code),
    'fileName', btrim(p_file_name),
    'sha256', p_file_sha256,
    'rows', (select count(*) from pg_temp.class_roster_work),
    'ready', (select count(*) from pg_temp.class_roster_work where status = 'ready'),
    'blocking', v_blocking,
    'skipped', (select count(*) from pg_temp.class_roster_work where status in ('duplicate', 'unknown_student', 'not_enrolled', 'no_account')),
    'enrolled', v_enrolled,
    'dropped', v_dropped,
    'byStatus', coalesce((select jsonb_object_agg(status, total) from (
      select status, count(*) as total from pg_temp.class_roster_work group by status) s), '{}'::jsonb),
    'classes', coalesce((select jsonb_agg(c order by c ->> 'subject_code', c ->> 'section_code') from (
      select jsonb_build_object(
        'subject_code', w.subject_code, 'section_code', w.section_code,
        'subject_title', min(w.subject_title), 'faculty_name', min(w.faculty_name), 'room', min(w.room_code),
        'days', min(w.days_text), 'starts_at', to_char(min(w.starts_at), 'HH24:MI'), 'ends_at', to_char(min(w.ends_at), 'HH24:MI'),
        'students', count(*) filter (where w.status = 'ready'),
        'existing', exists (select 1 from public.faculty_assignments fa where fa.faculty_id = w.faculty_id
          and fa.subject_code = w.subject_code and fa.section_code = w.section_code and fa.term_code = v_term_code)
      ) as c
      from pg_temp.class_roster_work w
      where cas_internal.class_row_creates_class(w.status)
      group by w.faculty_id, w.subject_code, w.section_code
      limit 300) classes), '[]'::jsonb),
    'problems', coalesce((select jsonb_agg(jsonb_build_object('row_number', p.row_number, 'status', p.status, 'message', p.message,
        'subject_code', p.subject_code, 'section_code', p.section_code, 'student_number', p.student_number) order by p.row_number)
      from (select * from pg_temp.class_roster_work where status <> 'ready' order by row_number limit 300) p), '[]'::jsonb)
  ) into v_result;
  return v_result;
end $$;

-- Read-only summary for both administrators: the term's classes and the latest imports.
create or replace function public.class_roster_overview(p_actor_id uuid, p_term_id uuid)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp
as $$
declare v_term public.academic_terms%rowtype; v_term_code text;
begin
  perform cas_internal.require_admin_authority(p_actor_id);
  select * into v_term from public.academic_terms where id = p_term_id;
  if not found then raise exception 'Choose an academic term' using errcode = 'P0002'; end if;
  v_term_code := v_term.academic_year || '-' || v_term.semester;
  return jsonb_build_object(
    'term', jsonb_build_object('id', v_term.id, 'label', cas_internal.term_label(v_term.academic_year, v_term.semester), 'code', v_term_code),
    'classes', (select count(*) from public.faculty_assignments where term_code = v_term_code and is_active),
    'faculty', (select count(distinct faculty_id) from public.faculty_assignments where term_code = v_term_code and is_active),
    'enrollments', (select count(*) from public.student_enrollments se join public.faculty_assignments fa on fa.id = se.assignment_id
                    where fa.term_code = v_term_code and fa.is_active and se.state = 'active'),
    'imports', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'file_name', i.file_name, 'imported_at', i.imported_at,
        'imported_by', u.display_name, 'rows', i.row_count, 'classes', i.class_count, 'enrolled', i.enrolled_count,
        'dropped', i.dropped_count, 'skipped', i.skipped_count) order by i.imported_at desc)
      from (select * from public.class_roster_imports where term_id = p_term_id order by imported_at desc limit 10) i
      left join public.users_account_registry u on u.id = i.imported_by), '[]'::jsonb)
  );
end $$;

revoke all on function cas_internal.try_time(text) from public;
revoke all on function cas_internal.class_row_creates_class(text) from public;
revoke all on function cas_internal.day_pattern_is_clear(text) from public;
revoke all on function public.class_roster_import(uuid, uuid, text, text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.class_roster_import(uuid, uuid, text, text, jsonb, boolean) to service_role;
revoke all on function public.class_roster_overview(uuid, uuid) from public, anon, authenticated;
grant execute on function public.class_roster_overview(uuid, uuid) to service_role;

commit;
