-- Follow-up to 202611290002_service_features.sql (November 29, 2026).
-- On the hosted project users_account_registry.role is public.rbac_role_tier, not public.app_role, so
-- comparing it with announcements.audience_roles failed (42883). Compare role names as text instead.
-- Behaviour is otherwise unchanged. Run once in the SQL Editor.
begin;

create or replace function public.acknowledge_announcement(p_announcement_id uuid)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare item public.announcements%rowtype; role_now text := public.current_profile_role()::text;
begin
  if not public.has_active_cas_access() then
    raise exception 'Verified active CAS access required' using errcode = '42501';
  end if;
  select * into item from public.announcements a
    where a.id = p_announcement_id and a.state = 'published' and a.requires_acknowledgement
      and (a.publish_at is null or a.publish_at <= now()) and (a.expires_at is null or a.expires_at > now())
      and role_now = any(a.audience_roles::text[]);
  if not found then
    raise exception 'Notice not found' using errcode = 'P0002';
  end if;
  insert into public.announcement_acknowledgements (announcement_id, user_id) values (item.id, auth.uid())
  on conflict (announcement_id, user_id) do nothing;
  return jsonb_build_object('announcement_id', item.id, 'acknowledged', true);
end $$;

create or replace function public.announcement_acknowledgement_summary(p_announcement_ids uuid[])
returns table (announcement_id uuid, acknowledged bigint, audience bigint)
language plpgsql stable security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  perform cas_internal.require_ticket_staff();
  return query
    select a.id,
      (select count(*) from public.announcement_acknowledgements k where k.announcement_id = a.id),
      case when a.audience_block_codes is null or cardinality(a.audience_block_codes) = 0 then
        (select count(*) from public.users_account_registry u
          where u.role::text = any(a.audience_roles::text[]) and u.state::text = 'active')
      end
    from public.announcements a
    where a.id = any(p_announcement_ids) and a.requires_acknowledgement;
end $$;

revoke all on function public.acknowledge_announcement(uuid) from public, anon;
revoke all on function public.announcement_acknowledgement_summary(uuid[]) from public, anon;
grant execute on function public.acknowledge_announcement(uuid) to authenticated;
grant execute on function public.announcement_acknowledgement_summary(uuid[]) to authenticated;

commit;
