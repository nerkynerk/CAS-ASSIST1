-- Registrar-verified Student Registry (specification sections 8-10, 13-14).
--
-- The registrar's roster, not possession of an @neu.edu.ph address, decides who
-- is a CAS student. This migration adds:
--   academic_terms             academic year + semester, one current term
--   student_registry           permanent registrar identity (student number, legal name, institutional email)
--   student_term_enrollments   registrar-verified eligibility per term (program, year, block, status)
--   roster_import_batches      one uploaded roster for one term, previewed then confirmed
--   roster_import_rows         every row of that roster with its classification and reasons
--
-- Everything is written by the backend through service-role-only functions that
-- recheck Admin1 authority in the database. Admin2 may read; it cannot import.
-- A preview never changes the registry. Confirmation re-classifies every row
-- under a registry-wide lock, so a stale preview cannot apply outdated data,
-- and re-uploading the same file for the same term returns the same batch.
-- Additive and backward compatible: no existing table, policy or function changes
-- meaning, except that audit_events accepts two more entity types.
begin;

-- Audit: reuse the append-only audit_events table -------------------------------------
do $$
declare constraint_name text;
begin
  for constraint_name in
    select con.conname from pg_constraint con
    where con.conrelid = 'public.audit_events'::regclass and con.contype = 'c'
      and pg_get_constraintdef(con.oid) like '%entity_type%'
  loop
    execute format('alter table public.audit_events drop constraint %I', constraint_name);
  end loop;
end $$;
alter table public.audit_events add constraint audit_events_entity_type_check check (entity_type in
  ('document_request', 'announcement', 'calendar_event', 'campus_room', 'spatial_log', 'knowledge_document',
   'academic_term', 'roster_import'));

-- Tables ---------------------------------------------------------------------------------
create table public.academic_terms (
  id uuid primary key default gen_random_uuid(),
  academic_year text not null check (academic_year ~ '^[0-9]{4}-[0-9]{4}$'
    and split_part(academic_year, '-', 2)::int = split_part(academic_year, '-', 1)::int + 1),
  semester smallint not null check (semester in (1, 2, 3)),
  starts_on date,
  ends_on date,
  is_current boolean not null default false,
  -- Set only when Admin1 confirms the term's roster is complete (used by semester reconciliation).
  roster_complete_at timestamptz,
  roster_complete_by uuid references public.users_account_registry(id),
  created_by uuid references public.users_account_registry(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (academic_year, semester),
  check (ends_on is null or starts_on is null or ends_on > starts_on)
);
create unique index academic_terms_single_current on public.academic_terms (is_current) where is_current;

create table public.student_registry (
  id uuid primary key default gen_random_uuid(),
  student_number text not null unique check (student_number ~ '^[0-9-]{5,24}$'
    and length(regexp_replace(student_number, '[^0-9]', '', 'g')) >= 5),
  institutional_email text not null unique check (institutional_email = lower(institutional_email)
    and institutional_email ~ '^[^@[:space:]]+@neu[.]edu[.]ph$'),
  first_name text not null check (char_length(first_name) between 1 and 80),
  middle_name text check (middle_name is null or char_length(middle_name) between 1 and 80),
  last_name text not null check (char_length(last_name) between 1 and 80),
  -- The CAS Assist account this registrar identity belongs to, once linked.
  account_id uuid unique references public.users_account_registry(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.roster_import_batches (
  id uuid primary key default gen_random_uuid(),
  term_id uuid not null references public.academic_terms(id),
  file_name text not null check (char_length(file_name) between 1 and 200),
  file_sha256 text not null check (file_sha256 ~ '^[0-9a-f]{64}$'),
  row_count integer not null check (row_count between 1 and 5000),
  status text not null default 'previewed' check (status in ('previewed', 'confirmed', 'cancelled')),
  summary jsonb not null default '{}'::jsonb,
  uploaded_by uuid not null references public.users_account_registry(id),
  uploaded_at timestamptz not null default now(),
  decided_by uuid references public.users_account_registry(id),
  decided_at timestamptz
);
-- The same file for the same term is one batch, however often it is uploaded.
create unique index roster_import_batches_same_file
  on public.roster_import_batches (term_id, file_sha256) where status <> 'cancelled';
create index roster_import_batches_recent on public.roster_import_batches (uploaded_at desc);

create table public.student_term_enrollments (
  id uuid primary key default gen_random_uuid(),
  registry_id uuid not null references public.student_registry(id),
  term_id uuid not null references public.academic_terms(id),
  program_code text not null references public.cas_programs(code),
  year_level smallint not null check (year_level between 1 and 8),
  block_code text check (block_code is null or block_code ~ '^[A-Z0-9-]{1,20}$'),
  enrollment_status text not null check (enrollment_status in
    ('enrolled', 'not_enrolled', 'leave_of_absence', 'withdrawn', 'transferred_out', 'graduated')),
  source_batch_id uuid not null references public.roster_import_batches(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (registry_id, term_id)
);
create index student_term_enrollments_term on public.student_term_enrollments (term_id, enrollment_status);

create table public.roster_import_rows (
  id bigint generated always as identity primary key,
  batch_id uuid not null references public.roster_import_batches(id) on delete cascade,
  row_number integer not null check (row_number >= 1),
  student_number text not null default '',
  first_name text not null default '',
  middle_name text not null default '',
  last_name text not null default '',
  institutional_email text not null default '',
  program_code text not null default '',
  year_level text not null default '',
  block_code text not null default '',
  academic_year text not null default '',
  semester text not null default '',
  enrollment_status text not null default '',
  classification text check (classification in
    ('new', 'matched', 'update', 'duplicate', 'invalid', 'conflict', 'ineligible', 'review')),
  issues text[] not null default '{}',
  registry_id uuid references public.student_registry(id),
  account_id uuid references public.users_account_registry(id),
  applied boolean not null default false,
  unique (batch_id, row_number)
);
create index roster_import_rows_class on public.roster_import_rows (batch_id, classification, row_number);

-- Backend-only: no direct client access, RLS on with no policies.
do $$
declare t text;
begin
  foreach t in array array['academic_terms', 'student_registry', 'student_term_enrollments',
                           'roster_import_batches', 'roster_import_rows'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('grant select on table public.%I to service_role', t);
  end loop;
end $$;

create trigger academic_terms_updated_at before update on public.academic_terms
  for each row execute function public.set_updated_at();
create trigger student_registry_updated_at before update on public.student_registry
  for each row execute function public.set_updated_at();
create trigger student_term_enrollments_updated_at before update on public.student_term_enrollments
  for each row execute function public.set_updated_at();

-- Internal helpers -----------------------------------------------------------------------
create or replace function cas_internal.require_primary_admin(p_actor uuid, p_message text)
returns void language plpgsql stable
set search_path = pg_catalog, pg_temp
as $$
begin
  if cas_internal.require_admin_authority(p_actor) <> 'primary' then
    raise exception '%', p_message using errcode = '42501';
  end if;
end $$;

create or replace function cas_internal.term_label(p_academic_year text, p_semester smallint)
returns text language sql immutable
set search_path = pg_catalog, pg_temp
as $$
  select case p_semester when 1 then '1st Semester ' when 2 then '2nd Semester ' else 'Summer ' end || p_academic_year
$$;

create or replace function cas_internal.term_json(p_term public.academic_terms)
returns jsonb language sql stable
set search_path = pg_catalog, pg_temp
as $$
  select jsonb_build_object(
    'id', p_term.id, 'academic_year', p_term.academic_year, 'semester', p_term.semester,
    'label', cas_internal.term_label(p_term.academic_year, p_term.semester),
    'starts_on', p_term.starts_on, 'ends_on', p_term.ends_on, 'is_current', p_term.is_current,
    'roster_complete_at', p_term.roster_complete_at)
$$;

create or replace function cas_internal.roster_batch_json(p_batch_id uuid)
returns jsonb language sql stable
set search_path = pg_catalog, pg_temp
as $$
  select jsonb_build_object(
    'id', b.id, 'term', cas_internal.term_json(t), 'file_name', b.file_name, 'row_count', b.row_count,
    'status', b.status, 'summary', b.summary, 'uploaded_at', b.uploaded_at, 'decided_at', b.decided_at,
    'uploaded_by', uploader.display_name, 'decided_by', decider.display_name)
  from public.roster_import_batches b
  join public.academic_terms t on t.id = b.term_id
  left join public.users_account_registry uploader on uploader.id = b.uploaded_by
  left join public.users_account_registry decider on decider.id = b.decided_by
  where b.id = p_batch_id
$$;

-- Validates and classifies every row of a batch against the current registry and
-- accounts. Deterministic rules only; nothing is changed outside the batch rows.
create or replace function cas_internal.classify_roster_batch(p_batch_id uuid)
returns jsonb language plpgsql
set search_path = pg_catalog, pg_temp
as $$
declare
  term public.academic_terms%rowtype;
  r public.roster_import_rows%rowtype;
  found_issues text[];
  verdict text;
  program public.cas_programs%rowtype;
  semester_value smallint;
  by_number public.student_registry%rowtype;
  by_email public.student_registry%rowtype;
  existing public.student_registry%rowtype;
  account_by_email public.users_account_registry%rowtype;
  account_by_number public.users_account_registry%rowtype;
  link_account uuid;
  enrollment public.student_term_enrollments%rowtype;
  batch_summary jsonb;
begin
  select t.* into term from public.roster_import_batches b join public.academic_terms t on t.id = b.term_id
    where b.id = p_batch_id;

  for r in select * from public.roster_import_rows where batch_id = p_batch_id order by row_number loop
    found_issues := '{}';
    verdict := null;
    link_account := null;
    existing := null;
    program := null;

    -- Field validation -------------------------------------------------------------------
    if r.student_number = '' then
      found_issues := array_append(found_issues, ('Student number is missing')::text);
    elsif r.student_number !~ '^[0-9-]{5,24}$' or length(regexp_replace(r.student_number, '[^0-9]', '', 'g')) < 5 then
      found_issues := array_append(found_issues, ('Student number must be 5 to 24 digits and dashes')::text);
    end if;
    if r.first_name = '' then found_issues := array_append(found_issues, ('First name is missing')::text); end if;
    if r.last_name = '' then found_issues := array_append(found_issues, ('Last name is missing')::text); end if;
    if char_length(r.first_name) > 80 or char_length(r.middle_name) > 80 or char_length(r.last_name) > 80 then
      found_issues := array_append(found_issues, ('Names must be 80 characters or fewer')::text);
    end if;
    if r.institutional_email = '' then
      found_issues := array_append(found_issues, ('Institutional email is missing')::text);
    elsif r.institutional_email !~ '^[^@[:space:]]+@neu[.]edu[.]ph$' or char_length(r.institutional_email) > 254 then
      found_issues := array_append(found_issues, ('Email must be an @neu.edu.ph address')::text);
    end if;
    if r.program_code = '' then
      found_issues := array_append(found_issues, ('Program code is missing')::text);
    else
      select * into program from public.cas_programs where code = r.program_code;
      if program.code is null then found_issues := array_append(found_issues, ('Program code is not a CAS program')::text); end if;
    end if;
    if r.year_level !~ '^[1-8]$' then found_issues := array_append(found_issues, ('Year level must be 1 to 8')::text); end if;
    if r.block_code <> '' and r.block_code !~ '^[A-Z0-9-]{1,20}$' then
      found_issues := array_append(found_issues, ('Block code may only contain letters, numbers and dashes')::text);
    end if;
    if r.enrollment_status = '' then
      found_issues := array_append(found_issues, ('Enrollment status is missing')::text);
    elsif r.enrollment_status not in ('enrolled', 'not_enrolled', 'leave_of_absence', 'withdrawn', 'transferred_out', 'graduated') then
      found_issues := array_append(found_issues, ('Enrollment status is not recognised')::text);
    end if;
    if r.academic_year <> '' and r.academic_year <> term.academic_year then
      found_issues := array_append(found_issues, (('Row is for academic year ' || r.academic_year || ', not ' || term.academic_year))::text);
    end if;
    if r.semester <> '' then
      semester_value := case r.semester when '1' then 1 when '2' then 2 when '3' then 3 when 'summer' then 3 end;
      if semester_value is null then
        found_issues := array_append(found_issues, ('Semester must be 1, 2 or summer')::text);
      elsif semester_value <> term.semester then
        found_issues := array_append(found_issues, ('Row is for a different semester than the selected term')::text);
      end if;
    end if;
    if cardinality(found_issues) > 0 then verdict := 'invalid'; end if;

    -- Identity matching ------------------------------------------------------------------
    if verdict is null then
      select * into by_number from public.student_registry where student_number = r.student_number;
      select * into by_email from public.student_registry where institutional_email = r.institutional_email;
      select * into account_by_email from public.users_account_registry
        where lower(email) = r.institutional_email and deleted_at is null;
      select * into account_by_number from public.users_account_registry
        where student_number = r.student_number and deleted_at is null;

      if by_number.id is not null and by_email.id is null then
        found_issues := array_append(found_issues, ('Student number is registered to a different email')::text);
      elsif by_email.id is not null and by_number.id is null then
        found_issues := array_append(found_issues, ('Email is registered to a different student number')::text);
      elsif by_number.id is not null and by_number.id <> by_email.id then
        found_issues := array_append(found_issues, ('Student number and email belong to two different registry students')::text);
      else
        existing := by_number;
      end if;

      if account_by_email.id is not null then
        if account_by_email.role <> 'student' then
          found_issues := array_append(found_issues, ('Email belongs to a faculty, staff or administrator account')::text);
        elsif account_by_email.student_number is not null and account_by_email.student_number <> r.student_number then
          found_issues := array_append(found_issues, ('The existing account with this email has a different student number')::text);
        elsif existing.account_id is not null and existing.account_id <> account_by_email.id then
          found_issues := array_append(found_issues, ('The registry student is linked to a different account')::text);
        elsif exists (select 1 from public.student_registry s
                      where s.account_id = account_by_email.id and s.id is distinct from existing.id) then
          found_issues := array_append(found_issues, ('The existing account is linked to another registry student')::text);
        else
          link_account := account_by_email.id;
        end if;
      end if;
      if account_by_number.id is not null and account_by_number.id is distinct from account_by_email.id then
        found_issues := array_append(found_issues, ('Student number belongs to another account')::text);
      end if;
      if cardinality(found_issues) > 0 then
        verdict := 'conflict';
      -- Linking an archived account for the first time needs a person; one already linked is a returning student.
      elsif link_account is not null and account_by_email.state <> 'active' and existing.account_id is distinct from link_account then
        found_issues := array_append(found_issues, ('The existing account is archived; review it before linking')::text);
        verdict := 'review';
      end if;
    end if;

    -- Eligibility and change detection ------------------------------------------------------
    if verdict is null then
      if not program.is_active then
        found_issues := array_append(found_issues, ('Program is no longer active')::text);
        verdict := 'ineligible';
      elsif existing.id is null then
        if r.enrollment_status <> 'enrolled' then
          found_issues := array_append(found_issues, ('Not enrolled this term, so no registry record is created')::text);
          verdict := 'ineligible';
        else
          verdict := 'new';
        end if;
      else
        select * into enrollment from public.student_term_enrollments
          where registry_id = existing.id and term_id = term.id;
        if enrollment.id is not null
          and enrollment.program_code = r.program_code
          and enrollment.year_level = r.year_level::smallint
          and enrollment.block_code is not distinct from nullif(r.block_code, '')
          and enrollment.enrollment_status = r.enrollment_status
          and existing.first_name = r.first_name and existing.last_name = r.last_name
          and existing.middle_name is not distinct from nullif(r.middle_name, '')
          and (link_account is null or existing.account_id = link_account) then
          verdict := 'matched';
        else
          verdict := 'update';
        end if;
      end if;
    end if;

    update public.roster_import_rows
      set classification = verdict, issues = found_issues, registry_id = existing.id, account_id = link_account
      where id = r.id;
  end loop;

  -- Rows that repeat a student number or email in the same file cannot be applied.
  update public.roster_import_rows x
    set classification = 'duplicate', issues = array_append(x.issues, 'Student number appears more than once in this file')
    where x.batch_id = p_batch_id and x.classification <> 'invalid'
      and x.student_number in (select student_number from public.roster_import_rows
                               where batch_id = p_batch_id and classification <> 'invalid'
                               group by student_number having count(*) > 1);
  update public.roster_import_rows x
    set classification = 'duplicate', issues = array_append(x.issues, 'Email appears more than once in this file')
    where x.batch_id = p_batch_id and x.classification <> 'invalid'
      and x.institutional_email in (select institutional_email from public.roster_import_rows
                                    where batch_id = p_batch_id and classification <> 'invalid'
                                    group by institutional_email having count(*) > 1);

  select jsonb_object_agg(c.classification, coalesce(counts.n, 0))
  into batch_summary
  from (values ('new'), ('matched'), ('update'), ('duplicate'), ('invalid'), ('conflict'), ('ineligible'), ('review'))
    as c(classification)
  left join (select x.classification, count(*) n from public.roster_import_rows x
             where x.batch_id = p_batch_id group by x.classification) counts using (classification);
  batch_summary := batch_summary || jsonb_build_object(
    'total', (select count(*) from public.roster_import_rows x where x.batch_id = p_batch_id),
    'linkable_accounts', (select count(*) from public.roster_import_rows x
      where x.batch_id = p_batch_id and x.account_id is not null and x.classification in ('new', 'update', 'matched')));
  update public.roster_import_batches b set summary = batch_summary where b.id = p_batch_id;
  return batch_summary;
end $$;

-- Terms ----------------------------------------------------------------------------------
create or replace function public.registry_save_term(
  p_actor_id uuid, p_academic_year text, p_semester smallint, p_starts_on date, p_ends_on date, p_make_current boolean
) returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare term public.academic_terms%rowtype; previous jsonb;
begin
  perform cas_internal.require_primary_admin(p_actor_id, 'Only the primary administrator can manage academic terms');
  if coalesce(btrim(p_academic_year), '') !~ '^[0-9]{4}-[0-9]{4}$'
     or split_part(btrim(p_academic_year), '-', 2)::int <> split_part(btrim(p_academic_year), '-', 1)::int + 1 then
    raise exception 'Enter the academic year as YYYY-YYYY, for example 2026-2027' using errcode = '22023';
  end if;
  if p_semester is null or p_semester not in (1, 2, 3) then
    raise exception 'Choose 1st semester, 2nd semester or summer' using errcode = '22023';
  end if;
  if p_starts_on is not null and p_ends_on is not null and p_ends_on <= p_starts_on then
    raise exception 'The term must end after it starts' using errcode = '22023';
  end if;

  select * into term from public.academic_terms
    where academic_year = btrim(p_academic_year) and semester = p_semester for update;
  previous := case when term.id is null then null else cas_internal.term_json(term) end;
  if coalesce(p_make_current, false) then
    update public.academic_terms set is_current = false
      where is_current and (term.id is null or id <> term.id);
  end if;
  if term.id is null then
    insert into public.academic_terms (academic_year, semester, starts_on, ends_on, is_current, created_by)
    values (btrim(p_academic_year), p_semester, p_starts_on, p_ends_on, coalesce(p_make_current, false), p_actor_id)
    returning * into term;
  else
    update public.academic_terms
      set starts_on = p_starts_on, ends_on = p_ends_on,
          is_current = case when p_make_current then true else is_current end
      where id = term.id returning * into term;
  end if;
  insert into public.audit_events (entity_type, entity_id, action, actor_id, old_data, new_data)
  values ('academic_term', term.id::text, case when previous is null then 'insert' else 'update' end,
          p_actor_id, previous, cas_internal.term_json(term));
  return cas_internal.term_json(term);
end $$;

-- Import: stage, confirm, cancel -------------------------------------------------------------
create or replace function public.registry_stage_import(
  p_actor_id uuid, p_term_id uuid, p_file_name text, p_file_sha256 text, p_rows jsonb
) returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare new_batch_id uuid; row_total integer;
begin
  perform cas_internal.require_primary_admin(p_actor_id, 'Only the primary administrator can import registrar rosters');
  if not exists (select 1 from public.academic_terms where id = p_term_id) then
    raise exception 'Choose an academic term for this roster' using errcode = 'P0002';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'The roster has no rows' using errcode = '22023';
  end if;
  row_total := jsonb_array_length(p_rows);
  if row_total = 0 or row_total > 5000 then
    raise exception 'A roster must have between 1 and 5,000 rows' using errcode = '22023';
  end if;
  if coalesce(p_file_sha256, '') !~ '^[0-9a-f]{64}$' or coalesce(btrim(p_file_name), '') = '' then
    raise exception 'The uploaded file could not be identified' using errcode = '22023';
  end if;

  -- The same file for the same term is the same batch.
  select id into new_batch_id from public.roster_import_batches
    where term_id = p_term_id and file_sha256 = p_file_sha256 and status <> 'cancelled';
  if new_batch_id is not null then
    return cas_internal.roster_batch_json(new_batch_id) || jsonb_build_object('duplicate_upload', true);
  end if;

  begin
    insert into public.roster_import_batches (term_id, file_name, file_sha256, row_count, uploaded_by)
    values (p_term_id, left(btrim(p_file_name), 200), p_file_sha256, row_total, p_actor_id)
    returning id into new_batch_id;
  exception when unique_violation then
    select id into new_batch_id from public.roster_import_batches
      where term_id = p_term_id and file_sha256 = p_file_sha256 and status <> 'cancelled';
    return cas_internal.roster_batch_json(new_batch_id) || jsonb_build_object('duplicate_upload', true);
  end;

  -- Normalise on the way in; classification explains anything that is still wrong.
  insert into public.roster_import_rows (batch_id, row_number, student_number, first_name, middle_name, last_name,
    institutional_email, program_code, year_level, block_code, academic_year, semester, enrollment_status)
  select new_batch_id,
         coalesce(nullif(value->>'row_number', '')::int, ordinality::int),
         regexp_replace(coalesce(value->>'student_number', ''), '\s', '', 'g'),
         left(regexp_replace(btrim(coalesce(value->>'first_name', '')), '\s+', ' ', 'g'), 200),
         left(regexp_replace(btrim(coalesce(value->>'middle_name', '')), '\s+', ' ', 'g'), 200),
         left(regexp_replace(btrim(coalesce(value->>'last_name', '')), '\s+', ' ', 'g'), 200),
         left(lower(btrim(coalesce(value->>'institutional_email', ''))), 320),
         left(upper(btrim(coalesce(value->>'program_code', ''))), 40),
         left(btrim(coalesce(value->>'year_level', '')), 10),
         left(upper(btrim(coalesce(value->>'block_code', ''))), 40),
         left(btrim(coalesce(value->>'academic_year', '')), 20),
         left(lower(btrim(coalesce(value->>'semester', ''))), 20),
         left(replace(lower(btrim(coalesce(value->>'enrollment_status', ''))), ' ', '_'), 40)
  from jsonb_array_elements(p_rows) with ordinality;

  perform cas_internal.classify_roster_batch(new_batch_id);
  insert into public.audit_events (entity_type, entity_id, action, actor_id, new_data)
  select 'roster_import', new_batch_id::text, 'insert', p_actor_id,
         jsonb_build_object('status', 'previewed', 'term_id', p_term_id, 'file_name', file_name, 'summary', summary)
  from public.roster_import_batches where id = new_batch_id;
  return cas_internal.roster_batch_json(new_batch_id) || jsonb_build_object('duplicate_upload', false);
end $$;

create or replace function public.registry_confirm_import(p_actor_id uuid, p_batch_id uuid)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare batch public.roster_import_batches%rowtype; r public.roster_import_rows%rowtype; target_registry uuid; batch_summary jsonb;
begin
  perform cas_internal.require_primary_admin(p_actor_id, 'Only the primary administrator can confirm registrar rosters');
  -- One registry writer at a time, so classification and application see the same state.
  perform pg_advisory_xact_lock(hashtext('cas_assist.student_registry'));
  select * into batch from public.roster_import_batches where id = p_batch_id for update;
  if batch.id is null then
    raise exception 'Roster import not found' using errcode = 'P0002';
  end if;
  if batch.status = 'confirmed' then
    return cas_internal.roster_batch_json(batch.id) || jsonb_build_object('already_confirmed', true);
  end if;
  if batch.status <> 'previewed' then
    raise exception 'This roster import was cancelled; upload the file again' using errcode = '55000';
  end if;

  -- Revalidate against the registry as it is now, not as it was at preview time.
  batch_summary := cas_internal.classify_roster_batch(batch.id);

  for r in select * from public.roster_import_rows
           where batch_id = batch.id and classification in ('new', 'update', 'matched') order by row_number loop
    if r.classification = 'new' then
      insert into public.student_registry (student_number, institutional_email, first_name, middle_name, last_name, account_id)
      values (r.student_number, r.institutional_email, r.first_name, nullif(r.middle_name, ''), r.last_name, r.account_id)
      returning id into target_registry;
    else
      target_registry := r.registry_id;
      update public.student_registry
        set first_name = r.first_name, middle_name = nullif(r.middle_name, ''), last_name = r.last_name,
            account_id = coalesce(account_id, r.account_id)
        where id = target_registry;
    end if;
    insert into public.student_term_enrollments
      (registry_id, term_id, program_code, year_level, block_code, enrollment_status, source_batch_id)
    values (target_registry, batch.term_id, r.program_code, r.year_level::smallint, nullif(r.block_code, ''),
            r.enrollment_status, batch.id)
    on conflict (registry_id, term_id) do update
      set program_code = excluded.program_code, year_level = excluded.year_level, block_code = excluded.block_code,
          enrollment_status = excluded.enrollment_status, source_batch_id = excluded.source_batch_id;
    update public.roster_import_rows x set applied = true, registry_id = target_registry where x.id = r.id;
  end loop;

  batch_summary := batch_summary || jsonb_build_object('applied',
    (select count(*) from public.roster_import_rows x where x.batch_id = batch.id and x.applied));
  update public.roster_import_batches
    set status = 'confirmed', summary = batch_summary, decided_by = p_actor_id, decided_at = now()
    where id = batch.id;
  insert into public.audit_events (entity_type, entity_id, action, actor_id, old_data, new_data)
  values ('roster_import', batch.id::text, 'update', p_actor_id, jsonb_build_object('status', 'previewed'),
          jsonb_build_object('status', 'confirmed', 'term_id', batch.term_id, 'summary', batch_summary));
  return cas_internal.roster_batch_json(batch.id) || jsonb_build_object('already_confirmed', false);
end $$;

create or replace function public.registry_cancel_import(p_actor_id uuid, p_batch_id uuid)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare batch public.roster_import_batches%rowtype;
begin
  perform cas_internal.require_primary_admin(p_actor_id, 'Only the primary administrator can cancel registrar rosters');
  select * into batch from public.roster_import_batches where id = p_batch_id for update;
  if batch.id is null then
    raise exception 'Roster import not found' using errcode = 'P0002';
  end if;
  if batch.status <> 'previewed' then
    raise exception 'Only a roster that has not been confirmed can be cancelled' using errcode = '55000';
  end if;
  update public.roster_import_batches set status = 'cancelled', decided_by = p_actor_id, decided_at = now()
    where id = batch.id;
  insert into public.audit_events (entity_type, entity_id, action, actor_id, old_data, new_data)
  values ('roster_import', batch.id::text, 'update', p_actor_id, jsonb_build_object('status', 'previewed'),
          jsonb_build_object('status', 'cancelled'));
  return cas_internal.roster_batch_json(batch.id);
end $$;

-- Reads (Admin1 and Admin2) --------------------------------------------------------------------
create or replace function public.registry_overview(p_actor_id uuid)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp
as $$
declare level text; current_term public.academic_terms%rowtype;
begin
  level := cas_internal.require_admin_authority(p_actor_id);
  select * into current_term from public.academic_terms where is_current;
  return jsonb_build_object(
    'can_manage', level = 'primary',
    'current_term', case when current_term.id is null then null else cas_internal.term_json(current_term) end,
    'terms', coalesce((select jsonb_agg(cas_internal.term_json(t) order by t.academic_year desc, t.semester desc)
                       from public.academic_terms t), '[]'::jsonb),
    'students', (select count(*) from public.student_registry),
    'linked_accounts', (select count(*) from public.student_registry where account_id is not null),
    'enrolled_current_term', (select count(*) from public.student_term_enrollments e
                              where e.term_id = current_term.id and e.enrollment_status = 'enrolled'),
    'pending_imports', (select count(*) from public.roster_import_batches where status = 'previewed'),
    'recent_imports', coalesce((select jsonb_agg(cas_internal.roster_batch_json(b.id) order by b.uploaded_at desc)
                                from (select id, uploaded_at from public.roster_import_batches
                                      order by uploaded_at desc limit 5) b), '[]'::jsonb));
end $$;

create or replace function public.registry_list_imports(p_actor_id uuid, p_limit integer, p_offset integer)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp
as $$
declare page_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
        page_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  perform cas_internal.require_admin_authority(p_actor_id);
  return jsonb_build_object(
    'total', (select count(*) from public.roster_import_batches),
    'limit', page_limit, 'offset', page_offset,
    'items', coalesce((select jsonb_agg(cas_internal.roster_batch_json(b.id) order by b.uploaded_at desc)
                       from (select id, uploaded_at from public.roster_import_batches
                             order by uploaded_at desc limit page_limit offset page_offset) b), '[]'::jsonb));
end $$;

create or replace function public.registry_get_import(
  p_actor_id uuid, p_batch_id uuid, p_classification text, p_limit integer, p_offset integer
) returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp
as $$
declare page_limit integer := least(greatest(coalesce(p_limit, 50), 1), 5000);
        page_offset integer := greatest(coalesce(p_offset, 0), 0);
        class_filter text := nullif(btrim(coalesce(p_classification, '')), '');
begin
  perform cas_internal.require_admin_authority(p_actor_id);
  if not exists (select 1 from public.roster_import_batches where id = p_batch_id) then
    raise exception 'Roster import not found' using errcode = 'P0002';
  end if;
  return cas_internal.roster_batch_json(p_batch_id) || jsonb_build_object(
    'rows', jsonb_build_object(
      'total', (select count(*) from public.roster_import_rows
                where batch_id = p_batch_id and (class_filter is null or classification = class_filter)),
      'limit', page_limit, 'offset', page_offset,
      'items', coalesce((select jsonb_agg(jsonb_build_object(
          'row_number', x.row_number, 'student_number', x.student_number, 'first_name', x.first_name,
          'middle_name', x.middle_name, 'last_name', x.last_name, 'institutional_email', x.institutional_email,
          'program_code', x.program_code, 'year_level', x.year_level, 'block_code', x.block_code,
          'enrollment_status', x.enrollment_status, 'classification', x.classification, 'issues', x.issues,
          'has_account', x.account_id is not null, 'applied', x.applied) order by x.row_number)
        from (select * from public.roster_import_rows
              where batch_id = p_batch_id and (class_filter is null or classification = class_filter)
              order by row_number limit page_limit offset page_offset) x), '[]'::jsonb)));
end $$;

create or replace function public.registry_search_students(
  p_actor_id uuid, p_query text, p_term_id uuid, p_limit integer, p_offset integer
) returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp
as $$
declare page_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
        page_offset integer := greatest(coalesce(p_offset, 0), 0);
        pattern text := '%' || replace(replace(replace(btrim(coalesce(p_query, '')), '\', '\\'), '%', '\%'), '_', '\_') || '%';
        selected_term uuid := coalesce(p_term_id, (select t.id from public.academic_terms t where t.is_current));
begin
  perform cas_internal.require_admin_authority(p_actor_id);
  return (
    with matches as (
      select s.* from public.student_registry s
      where btrim(coalesce(p_query, '')) = ''
         or s.student_number ilike pattern or s.institutional_email ilike pattern
         or (s.first_name || ' ' || coalesce(s.middle_name || ' ', '') || s.last_name) ilike pattern
    )
    select jsonb_build_object(
      'total', (select count(*) from matches), 'limit', page_limit, 'offset', page_offset, 'term_id', selected_term,
      'items', coalesce((select jsonb_agg(jsonb_build_object(
          'id', m.id, 'student_number', m.student_number, 'institutional_email', m.institutional_email,
          'first_name', m.first_name, 'middle_name', m.middle_name, 'last_name', m.last_name,
          'enrollment', case when e.id is null then null else jsonb_build_object(
            'program_code', e.program_code, 'year_level', e.year_level, 'block_code', e.block_code,
            'enrollment_status', e.enrollment_status) end,
          'account', case when u.id is null then null else jsonb_build_object(
            'id', u.id, 'verification_status', u.verification_status, 'state', u.state,
            'deleted', u.deleted_at is not null) end) order by m.last_name, m.first_name, m.student_number)
        from (select * from matches order by last_name, first_name, student_number
              limit page_limit offset page_offset) m
        left join public.student_term_enrollments e on e.registry_id = m.id and e.term_id = selected_term
        left join public.users_account_registry u on u.id = m.account_id), '[]'::jsonb)));
end $$;

-- Grants ------------------------------------------------------------------------------------------
revoke all on function cas_internal.require_primary_admin(uuid, text) from public;
revoke all on function cas_internal.term_label(text, smallint) from public;
revoke all on function cas_internal.term_json(public.academic_terms) from public;
revoke all on function cas_internal.roster_batch_json(uuid) from public;
revoke all on function cas_internal.classify_roster_batch(uuid) from public;

do $$
declare signature text;
begin
  foreach signature in array array[
    'public.registry_save_term(uuid,text,smallint,date,date,boolean)',
    'public.registry_stage_import(uuid,uuid,text,text,jsonb)',
    'public.registry_confirm_import(uuid,uuid)',
    'public.registry_cancel_import(uuid,uuid)',
    'public.registry_overview(uuid)',
    'public.registry_list_imports(uuid,integer,integer)',
    'public.registry_get_import(uuid,uuid,text,integer,integer)',
    'public.registry_search_students(uuid,text,uuid,integer,integer)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', signature);
    execute format('grant execute on function %s to service_role', signature);
  end loop;
end $$;

commit;
