-- Review before hosted application. Existing ticket UPDATE grants stay revoked.
begin;

create function public.correct_advising_ticket_category(
  p_ticket_id uuid, p_expected_category text, p_expected_updated_at timestamptz, p_category text
) returns void language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  persisted_updated_at timestamptz;
begin
  if public.has_active_cas_access() is not true
    or public.current_profile_role() is distinct from 'staff' then
    raise exception 'Verified active CAS staff access required' using errcode = '42501';
  end if;
  if p_category is null or p_category not in (
    'academic_advising', 'schedule_concern', 'classroom_updates', 'document_request',
    'department_information', 'others', 'general_inquiry', 'grades'
  ) then
    raise exception 'Invalid ticket category' using errcode = '22023';
  end if;

  -- Comparing both values also rejects a category changed away and back during review.
  update public.advising_ticket_pipeline
    set category = p_category, updated_at = greatest(clock_timestamp(), updated_at + interval '1 microsecond')
    where id = p_ticket_id and state = 'active'
      and status in ('submitted', 'under_evaluation', 'action_required')
      and category = p_expected_category and updated_at = p_expected_updated_at
      and category <> p_category
    returning updated_at into persisted_updated_at;
  if not found then
    raise exception 'Refresh this ticket before correcting its category' using errcode = 'P0002';
  end if;
  -- A BEFORE UPDATE trigger can replace the requested timestamp with transaction time.
  if (persisted_updated_at > p_expected_updated_at) is not true then
    raise exception 'Ticket timestamp did not advance. Refresh and retry the correction.' using errcode = '40001';
  end if;
  -- The existing ticket audit trigger records the human actor in this transaction.
end $$;

revoke all on function public.correct_advising_ticket_category(uuid,text,timestamptz,text) from public, anon, service_role;
grant execute on function public.correct_advising_ticket_category(uuid,text,timestamptz,text) to authenticated;
commit;
