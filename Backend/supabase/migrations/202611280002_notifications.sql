-- Notifications (review findings H6, FR-21).
--
-- * user_notifications is a persistent inbox. Rows are written by database
--   triggers and trusted functions, so every client path produces them.
-- * Push delivery uses an outbox: each notification starts 'pending' when the
--   person has an enabled push target (Web Push subscription or Expo device
--   token), otherwise 'skipped'. The backend dispatcher claims pending rows,
--   sends them and records each delivery.
-- * Ticket notifications carry generic text; request details stay behind sign-in
--   so nothing sensitive appears on a lock screen.
begin;

create table public.user_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users_account_registry(id) on delete cascade,
  kind text not null check (kind in ('room_change', 'ticket_update', 'ticket_message', 'document_update', 'account')),
  title text not null check (char_length(title) between 1 and 160),
  body text not null default '' check (char_length(body) <= 600),
  link text check (link is null or link ~ '^/[A-Za-z0-9/_?=&.%-]*$'),
  entity_type text check (entity_type is null or entity_type in ('ticket', 'spatial_log', 'document_request', 'account')),
  entity_id uuid,
  created_at timestamptz not null default clock_timestamp(),
  read_at timestamptz,
  push_status text not null default 'skipped' check (push_status in ('pending', 'sending', 'sent', 'skipped', 'failed')),
  push_attempted_at timestamptz
);
create index user_notifications_user_idx on public.user_notifications (user_id, created_at desc);
create index user_notifications_unread_idx on public.user_notifications (user_id) where read_at is null;
create index user_notifications_push_idx on public.user_notifications (created_at) where push_status in ('pending', 'sending');

alter table public.user_notifications enable row level security;
revoke all on table public.user_notifications from anon, authenticated;
grant select on table public.user_notifications to authenticated;
create policy user_notifications_owner_read on public.user_notifications
  for select to authenticated using (user_id = auth.uid());

create table public.web_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users_account_registry(id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) between 20 and 200),
  auth_secret text not null check (char_length(auth_secret) between 8 and 100),
  user_agent text check (user_agent is null or char_length(user_agent) <= 300),
  enabled boolean not null default true,
  failure_count integer not null default 0,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index web_push_subscriptions_user_idx on public.web_push_subscriptions (user_id) where enabled;

alter table public.web_push_subscriptions enable row level security;
revoke all on table public.web_push_subscriptions from anon, authenticated;
grant select on table public.web_push_subscriptions to authenticated;
create policy web_push_subscriptions_owner_read on public.web_push_subscriptions
  for select to authenticated using (user_id = auth.uid());

alter table public.notification_delivery_logs
  add column if not exists channel text,
  add column if not exists web_push_subscription_id uuid references public.web_push_subscriptions(id) on delete set null;
alter table public.notification_delivery_logs drop constraint if exists notification_delivery_logs_channel_check;
alter table public.notification_delivery_logs
  add constraint notification_delivery_logs_channel_check check (channel is null or channel in ('web_push', 'expo'));

-- Internal: write one inbox entry, deciding whether push delivery applies.
create or replace function cas_internal.notify(
  p_user uuid, p_kind text, p_title text, p_body text, p_link text, p_entity_type text, p_entity_id uuid
) returns uuid language plpgsql
set search_path = pg_catalog, pg_temp
as $$
declare notification_id uuid; has_target boolean;
begin
  if p_user is null then return null; end if;
  has_target := exists (select 1 from public.web_push_subscriptions w where w.user_id = p_user and w.enabled)
    or exists (select 1 from public.device_push_tokens d where d.user_id = p_user and d.enabled);
  insert into public.user_notifications (user_id, kind, title, body, link, entity_type, entity_id, push_status)
  values (p_user, p_kind, left(p_title, 160), left(coalesce(p_body, ''), 600), p_link, p_entity_type, p_entity_id,
          case when has_target then 'pending' else 'skipped' end)
  returning id into notification_id;
  return notification_id;
end $$;

create or replace function cas_internal.ticket_label(p_reference_no bigint)
returns text language sql immutable
set search_path = pg_catalog, pg_temp
as $$ select 'REQ-' || lpad(p_reference_no::text, 5, '0') $$;

-- Ticket status changes notify the student, except changes the student made.
create or replace function public.notify_ticket_status_change()
returns trigger language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare label text := cas_internal.ticket_label(new.reference_no); actor uuid := cas_internal.current_actor_id();
begin
  if new.status is not distinct from old.status or actor is not distinct from new.student_id then
    return null;
  end if;
  if current_setting('cas_assist.quiet_status', true) = new.status then
    perform set_config('cas_assist.quiet_status', '', true);
    return null;
  end if;
  if new.status = 'under_evaluation' and old.status = 'submitted' then
    perform cas_internal.notify(new.student_id, 'ticket_update', label || ' is under evaluation',
      'CAS staff opened your request.', '/ticket/' || new.id, 'ticket', new.id);
  elsif new.status = 'action_required' then
    perform cas_internal.notify(new.student_id, 'ticket_update', 'CAS staff needs more information for ' || label,
      'Open the request to see what is needed and reply there.', '/ticket/' || new.id, 'ticket', new.id);
  elsif new.status = 'resolved' then
    perform cas_internal.notify(new.student_id, 'ticket_update', label || ' is resolved',
      'Open the request to read the official response from CAS staff.', '/ticket/' || new.id, 'ticket', new.id);
  end if;
  return null;
end $$;

drop trigger if exists advising_ticket_notify_status on public.advising_ticket_pipeline;
create trigger advising_ticket_notify_status
after update of status on public.advising_ticket_pipeline
for each row execute function public.notify_ticket_status_change();

-- Messages that do not change the status notify the other side.
create or replace function public.notify_ticket_message()
returns trigger language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare ticket public.advising_ticket_pipeline%rowtype; label text;
begin
  select * into ticket from public.advising_ticket_pipeline where id = new.ticket_id;
  label := cas_internal.ticket_label(ticket.reference_no);
  if new.author_role = 'staff' and new.kind = 'message' then
    perform cas_internal.notify(ticket.student_id, 'ticket_message', 'New message about ' || label,
      'CAS staff wrote to you. Open the request to read it.', '/ticket/' || ticket.id, 'ticket', ticket.id);
  elsif new.author_role = 'student' and ticket.assigned_to is not null then
    perform cas_internal.notify(ticket.assigned_to, 'ticket_message', 'Student replied on ' || label,
      'Open the request to read the reply.', '/ticket/' || ticket.id, 'ticket', ticket.id);
  end if;
  return null;
end $$;

drop trigger if exists ticket_messages_notify on public.ticket_messages;
create trigger ticket_messages_notify
after insert on public.ticket_messages
for each row execute function public.notify_ticket_message();

-- Client functions -------------------------------------------------------------
create or replace function public.mark_notifications_read(p_ids uuid[])
returns integer language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare changed integer;
begin
  if auth.uid() is null then
    raise exception 'Sign in to manage notifications' using errcode = '42501';
  end if;
  update public.user_notifications set read_at = now()
    where user_id = auth.uid() and read_at is null and id = any(coalesce(p_ids, '{}'));
  get diagnostics changed = row_count;
  return changed;
end $$;

create or replace function public.mark_all_notifications_read()
returns integer language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare changed integer;
begin
  if auth.uid() is null then
    raise exception 'Sign in to manage notifications' using errcode = '42501';
  end if;
  update public.user_notifications set read_at = now() where user_id = auth.uid() and read_at is null;
  get diagnostics changed = row_count;
  return changed;
end $$;

-- A browser's subscription belongs to whoever is signed in on it now.
create or replace function public.register_web_push_subscription(
  p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null
) returns uuid language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare subscription_id uuid;
begin
  if not public.has_cas_history_access() then
    raise exception 'Verified CAS access required' using errcode = '42501';
  end if;
  insert into public.web_push_subscriptions (user_id, endpoint, p256dh, auth_secret, user_agent)
  values (auth.uid(), btrim(p_endpoint), btrim(p_p256dh), btrim(p_auth), nullif(left(btrim(coalesce(p_user_agent, '')), 300), ''))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth_secret = excluded.auth_secret,
        user_agent = excluded.user_agent, enabled = true, failure_count = 0, last_seen_at = now()
  returning id into subscription_id;
  return subscription_id;
end $$;

create or replace function public.unregister_web_push_subscription(p_endpoint text)
returns void language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  delete from public.web_push_subscriptions where endpoint = btrim(p_endpoint) and user_id = auth.uid();
end $$;

create or replace function public.register_device_push_token(p_token text, p_device_key text, p_platform text)
returns uuid language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare token_id uuid;
begin
  if not public.has_cas_history_access() then
    raise exception 'Verified CAS access required' using errcode = '42501';
  end if;
  if p_platform not in ('android', 'ios') or p_token !~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$'
    or char_length(coalesce(p_device_key, '')) not between 4 and 200 then
    raise exception 'Invalid device registration' using errcode = '22023';
  end if;
  delete from public.device_push_tokens
    where user_id = auth.uid() and device_key = p_device_key and expo_push_token <> p_token;
  insert into public.device_push_tokens (user_id, expo_push_token, device_key, platform)
  values (auth.uid(), p_token, p_device_key, p_platform)
  on conflict (expo_push_token) do update
    set user_id = excluded.user_id, device_key = excluded.device_key, platform = excluded.platform,
        enabled = true, last_seen_at = now()
  returning id into token_id;
  return token_id;
end $$;

-- Signing out on a phone stops pushes to that device for this account.
create or replace function public.unregister_device_push_token(p_token text)
returns void language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  delete from public.device_push_tokens where expo_push_token = btrim(coalesce(p_token, '')) and user_id = auth.uid();
end $$;

-- Backend dispatcher (service role) -------------------------------------------
-- Claims pending notifications from the last two days (and retries rows stuck
-- in 'sending' for over ten minutes), returning each with its push targets.
create or replace function public.claim_push_notifications(p_limit integer default 50)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare result jsonb;
begin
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

-- Records the outcome. p_deliveries: [{channel, target_id, status, provider_id?, error_code?, disable?}]
create or replace function public.complete_push_notification(p_id uuid, p_deliveries jsonb)
returns void language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  notification public.user_notifications%rowtype;
  delivery jsonb;
  any_sent boolean := false;
begin
  select * into notification from public.user_notifications where id = p_id for update;
  if not found then
    raise exception 'Notification not found' using errcode = 'P0002';
  end if;
  for delivery in select * from jsonb_array_elements(coalesce(p_deliveries, '[]'::jsonb)) loop
    if delivery ->> 'channel' not in ('web_push', 'expo') or delivery ->> 'status' not in ('sent', 'failed') then
      raise exception 'Invalid delivery record' using errcode = '22023';
    end if;
    any_sent := any_sent or delivery ->> 'status' = 'sent';
    insert into public.notification_delivery_logs
      (event_type, event_id, user_id, token_id, web_push_subscription_id, channel, status, provider_ticket_id, safe_error_code)
    values ('notification', notification.id, notification.user_id,
      case when delivery ->> 'channel' = 'expo' then (delivery ->> 'target_id')::uuid end,
      case when delivery ->> 'channel' = 'web_push' then (delivery ->> 'target_id')::uuid end,
      delivery ->> 'channel', delivery ->> 'status',
      left(delivery ->> 'provider_id', 200), left(delivery ->> 'error_code', 80));
    if coalesce((delivery ->> 'disable')::boolean, false) then
      if delivery ->> 'channel' = 'web_push' then
        update public.web_push_subscriptions set enabled = false, failure_count = failure_count + 1
          where id = (delivery ->> 'target_id')::uuid;
      else
        update public.device_push_tokens set enabled = false where id = (delivery ->> 'target_id')::uuid;
      end if;
    end if;
  end loop;
  update public.user_notifications
    set push_status = case
      when jsonb_array_length(coalesce(p_deliveries, '[]'::jsonb)) = 0 then 'skipped'
      when any_sent then 'sent' else 'failed' end
    where id = notification.id;
end $$;

-- Live inbox updates where Supabase Realtime is installed.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'user_notifications') then
      execute 'alter publication supabase_realtime add table public.user_notifications';
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'ticket_messages') then
      execute 'alter publication supabase_realtime add table public.ticket_messages';
    end if;
  end if;
end $$;

-- Privileges -------------------------------------------------------------------
revoke all on function cas_internal.notify(uuid, text, text, text, text, text, uuid) from public;
revoke all on function cas_internal.ticket_label(bigint) from public;
revoke all on function public.notify_ticket_status_change() from public, anon, authenticated, service_role;
revoke all on function public.notify_ticket_message() from public, anon, authenticated, service_role;

do $$
declare signature text;
begin
  foreach signature in array array[
    'public.mark_notifications_read(uuid[])', 'public.mark_all_notifications_read()',
    'public.register_web_push_subscription(text,text,text,text)', 'public.unregister_web_push_subscription(text)',
    'public.register_device_push_token(text,text,text)', 'public.unregister_device_push_token(text)'
  ] loop
    execute format('revoke all on function %s from public, anon, service_role', signature);
    execute format('grant execute on function %s to authenticated', signature);
  end loop;
  foreach signature in array array['public.claim_push_notifications(integer)', 'public.complete_push_notification(uuid,jsonb)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', signature);
    execute format('grant execute on function %s to service_role', signature);
  end loop;
end $$;

-- Device tokens are now registered only through register_device_push_token().
revoke insert, update on table public.device_push_tokens from anon, authenticated;

commit;
