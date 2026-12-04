-- Run as the fixture owner in an isolated migrated database. All fixture writes roll back.
begin;
do $$ begin
  if current_setting('cas_assist.isolated_test', true) is distinct from 'true' then
    raise exception 'Requires an isolated test database';
  end if;
  if has_function_privilege('anon', 'public.correct_advising_ticket_category(uuid,text,timestamptz,text)', 'EXECUTE')
    or has_function_privilege('service_role', 'public.correct_advising_ticket_category(uuid,text,timestamptz,text)', 'EXECUTE')
    or has_any_column_privilege('authenticated', 'public.advising_ticket_pipeline', 'UPDATE') then
    raise exception 'Unexpected ticket privileges';
  end if;
end $$;

-- Mirror the hosted BEFORE UPDATE trigger in the rollback-only fixture when absent.
do $$ begin
  if not exists (select 1 from pg_trigger where tgrelid = 'public.advising_ticket_pipeline'::regclass
    and tgname = 'trg_ticket_updated_at') then
    create trigger trg_ticket_updated_at before update on public.advising_ticket_pipeline
      for each row execute function public.set_updated_at();
  end if;
end $$;

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
insert into auth.users(id, email, raw_user_meta_data)
select ('ea000000-0000-4000-8000-00000000000' || n)::uuid, 'category-fixture-' || n || '@neu.edu.ph', '{}'::jsonb
from generate_series(1,6) n;
update public.users_account_registry set
  role = (jsonb_populate_record(null::public.users_account_registry, jsonb_build_object('role', case right(id::text,1)
    when '1' then 'student' when '2' then 'faculty' when '3' then 'super_admin' else 'staff' end))).role,
  verification_status = 'verified'
where id::text like 'ea000000-0000-4000-8000-00000000000_';
update public.users_account_registry set state = 'archived_read_only' where id = 'ea000000-0000-4000-8000-000000000004';
update public.users_account_registry set verification_status = 'pending' where id = 'ea000000-0000-4000-8000-000000000005';
insert into public.cas_programs(code,name,is_active) values ('CATEGORY-TEST','Synthetic program',true);
insert into public.student_program_memberships(student_id,program_code,year_level)
  values ('ea000000-0000-4000-8000-000000000001','CATEGORY-TEST',1);
insert into public.advising_ticket_pipeline(id, student_id, category, description, updated_at) values
  ('eb000000-0000-4000-8000-000000000001','ea000000-0000-4000-8000-000000000001','legacy_label','Synthetic concern',now() - interval '1 second'),
  ('eb000000-0000-4000-8000-000000000002','ea000000-0000-4000-8000-000000000001','others','Synthetic later version',now() + interval '1 second');

set local role authenticated;
do $$
declare tid uuid := 'eb000000-0000-4000-8000-000000000001';
  later_ticket uuid := 'eb000000-0000-4000-8000-000000000002';
  submitted_version timestamptz := now() - interval '1 second';
  reviewed_version timestamptz;
begin
  for n in 1..6 loop
    perform set_config('request.jwt.claims', json_build_object('role','authenticated',
      'sub','ea000000-0000-4000-8000-00000000000' || n)::text, true);
    if n < 6 then
      if n = 1 and public.has_active_cas_access() is not true then
        raise exception 'Student fixture must have verified CAS access';
      end if;
      begin
        perform public.correct_advising_ticket_category(tid,'legacy_label',submitted_version,'academic_advising');
        raise exception 'Unexpected correction by fixture %', n;
      exception when insufficient_privilege then null;
      end;
    end if;
  end loop;
  begin
    perform public.correct_advising_ticket_category(tid,'legacy_label',submitted_version,'invalid');
    raise exception 'Unexpected category accepted';
  exception when invalid_parameter_value then null;
  end;
  perform public.correct_advising_ticket_category(tid,'legacy_label',submitted_version,'academic_advising');
  begin
    perform public.correct_advising_ticket_category(tid,'legacy_label',submitted_version,'others');
    raise exception 'Stale correction accepted';
  exception when no_data_found then null;
  end;
  select updated_at into strict reviewed_version from public.advising_ticket_pipeline where id = tid;
  if reviewed_version is distinct from now() or reviewed_version <= submitted_version then
    raise exception 'The successful correction must persist the later trigger timestamp';
  end if;
  begin
    perform public.correct_advising_ticket_category(tid,'academic_advising',submitted_version,'others');
    raise exception 'Matching category with stale timestamp accepted';
  exception when no_data_found then null;
  end;
  begin
    perform public.correct_advising_ticket_category(tid,'academic_advising',reviewed_version,'others');
    raise exception 'Same-transaction correction accepted an unchanged timestamp';
  exception when serialization_failure then null;
  end;
  begin
    perform public.correct_advising_ticket_category(later_ticket,'others',now() + interval '1 second','grades');
    raise exception 'Correction accepted a backward timestamp';
  exception when serialization_failure then null;
  end;
  if not exists (select 1 from public.advising_ticket_pipeline where id = tid
      and category = 'academic_advising' and updated_at = reviewed_version)
    or not exists (select 1 from public.advising_ticket_pipeline where id = later_ticket
      and category = 'others' and updated_at = now() + interval '1 second') then
    raise exception 'Rejected correction changed the stored ticket';
  end if;
end $$;

reset role;
do $$ begin
  if (select count(*) from public.ticket_audit_logs where action = 'update'
    and ticket_id in ('eb000000-0000-4000-8000-000000000001','eb000000-0000-4000-8000-000000000002')) <> 1 then
    raise exception 'Rejected corrections must leave no UPDATE audit entries';
  end if;
  if (select count(*) from public.ticket_audit_logs where ticket_id = 'eb000000-0000-4000-8000-000000000001'
    and action = 'update' and actor_id = 'ea000000-0000-4000-8000-000000000006'
    and old_data->>'category' = 'legacy_label' and new_data->>'category' = 'academic_advising'
    and (old_data - 'category' - 'updated_at') = (new_data - 'category' - 'updated_at')) <> 1 then
    raise exception 'Expected a category-only update audited to the original staff actor';
  end if;
end $$;
update public.advising_ticket_pipeline set status = 'resolved' where id = 'eb000000-0000-4000-8000-000000000001';
set local role authenticated;
do $$ begin
  perform public.correct_advising_ticket_category('eb000000-0000-4000-8000-000000000001','academic_advising',
    (select updated_at from public.advising_ticket_pipeline where id = 'eb000000-0000-4000-8000-000000000001'),'grades');
  raise exception 'Resolved ticket changed';
exception when no_data_found then null;
end $$;
rollback;
