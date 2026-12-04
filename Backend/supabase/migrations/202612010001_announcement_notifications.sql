-- Announcements reach people's inboxes and devices (December 1, 2026).
--
-- Until now publishing an announcement created no notification, so no phone or browser was told.
-- A notice now notifies the active, verified accounts in its audience once, when it is published or
-- when its scheduled time comes. Notices published before this migration stay quiet.
--
-- Additive only. Row-level security stays enabled on every table. Run once in the SQL Editor.
-- Requires 202611290002_service_features.sql (notification type 'announcement').
begin;

-- Which notices have already notified people, so editing, pinning or republishing never repeats one.
create table if not exists public.announcement_deliveries (
  announcement_id uuid primary key references public.announcements(id) on delete cascade,
  recipients integer not null default 0,
  notified_at timestamptz not null default now()
);
alter table public.announcement_deliveries enable row level security;
revoke all on table public.announcement_deliveries from anon, authenticated;

insert into public.announcement_deliveries (announcement_id)
select a.id from public.announcements a
where a.state = 'published' and (a.publish_at is null or a.publish_at <= now())
on conflict (announcement_id) do nothing;

-- Notifies the audience of every published notice whose time has come and that has not notified yet.
-- Role and state names are compared as text: the hosted project uses its own enum types.
create or replace function cas_internal.notify_due_announcements()
returns integer language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  item record;
  reached integer;
  total integer := 0;
begin
  for item in
    select a.id, a.title, a.created_by, a.audience_roles::text[] as roles,
      regexp_replace(btrim(a.body), '\s+', ' ', 'g') as body
    from public.announcements a
    where a.state = 'published'
      and (a.publish_at is null or a.publish_at <= now())
      and (a.expires_at is null or a.expires_at > now())
      -- The app never targets single blocks; such a notice stays in the app only.
      and (a.audience_block_codes is null or cardinality(a.audience_block_codes) = 0)
      and not exists (select 1 from public.announcement_deliveries d where d.announcement_id = a.id)
    order by a.publish_at nulls first
  loop
    insert into public.announcement_deliveries (announcement_id) values (item.id)
    on conflict (announcement_id) do nothing;
    if not found then
      continue;
    end if;
    perform cas_internal.notify(
      u.id, 'announcement', item.title,
      case when char_length(item.body) > 140 then left(item.body, 139) || '…' else item.body end,
      '/explore?show=announcements', null, null)
    from public.users_account_registry u
    where u.role::text = any(item.roles)
      and u.id is distinct from item.created_by
      and u.state::text = 'active'
      and u.verification_status::text = 'verified'
      and (u.role::text <> 'student' or exists (
        select 1 from public.student_program_memberships m
        where m.student_id = u.id and m.is_current
          and m.started_at <= current_date and (m.ended_at is null or m.ended_at >= current_date)));
    get diagnostics reached = row_count;
    update public.announcement_deliveries d set recipients = reached where d.announcement_id = item.id;
    total := total + reached;
  end loop;
  return total;
end $$;

-- A notice must publish even if notifying fails; the next delivery run tries again.
create or replace function public.notify_published_announcements()
returns trigger language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  begin
    perform cas_internal.notify_due_announcements();
  exception when others then
    raise warning 'Announcement notifications deferred: %', sqlerrm;
  end;
  return null;
end $$;

drop trigger if exists announcements_notify on public.announcements;
create trigger announcements_notify
after insert or update of state, publish_at on public.announcements
for each statement execute function public.notify_published_announcements();

-- Unchanged from 202611280002_notifications.sql except for its first step, which picks up scheduled
-- notices whose time has come.
create or replace function public.claim_push_notifications(p_limit integer default 50)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare result jsonb;
begin
  begin
    perform cas_internal.notify_due_announcements();
  exception when others then
    raise warning 'Announcement notifications deferred: %', sqlerrm;
  end;
  with claimable as (
    select n.id from public.user_notifications n
    where n.created_at > now() - interval '2 days'
      and (n.push_status = 'pending'
        or (n.push_status = 'sending' and n.push_attempted_at < now() - interval '10 minutes'))
    order by n.created_at
    limit least(greatest(coalesce(p_limit, 50), 1), 200)
    for update skip locked
  ), claimed as (
    update public.user_notifications n set push_status = 'sending', push_attempted_at = now()
    from claimable c where n.id = c.id
    returning n.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'user_id', c.user_id, 'kind', c.kind, 'title', c.title, 'body', c.body, 'link', c.link,
    'web_push', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'endpoint', w.endpoint,
        'p256dh', w.p256dh, 'auth', w.auth_secret))
      from public.web_push_subscriptions w where w.user_id = c.user_id and w.enabled), '[]'::jsonb),
    'expo', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'token', d.expo_push_token))
      from public.device_push_tokens d where d.user_id = c.user_id and d.enabled), '[]'::jsonb)
  )), '[]'::jsonb) into result
  from claimed c;
  return result;
end $$;

-- Privileges -------------------------------------------------------------------
revoke all on function cas_internal.notify_due_announcements() from public;
revoke all on function public.notify_published_announcements() from public, anon, authenticated, service_role;
revoke all on function public.claim_push_notifications(integer) from public, anon, authenticated;
grant execute on function public.claim_push_notifications(integer) to service_role;

commit;
