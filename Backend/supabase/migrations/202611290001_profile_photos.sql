-- Profile photos, and which profile fields people may change themselves.
-- Requires 202607280001 (profiles), 202611090001 (has_active_cas_access). Independent of 202611280015.
--
-- Photos live in the private 'profile-photos' bucket under a folder named after the account id.
-- The owner uploads, replaces and removes their photo; the owner and CAS office staff can view it.
-- Every upload uses a new file name, so cached copies of an older photo are never shown as current.
--
-- Until now the self-update policy let people rewrite any non-governance column of their own
-- profile, including their email and student number. Direct updates are now limited to the
-- display name and the photo; everything else changes only through administrator and registry
-- functions (all security definer, so unaffected).
--
-- If the hosted SQL editor rejects policies on storage.objects, create the three policies below in
-- Dashboard > Storage > Policies for the 'profile-photos' bucket with the same expressions.
begin;

alter table public.users_account_registry
  add column if not exists avatar_path text,
  add column if not exists avatar_updated_at timestamptz;

alter table public.users_account_registry drop constraint if exists users_account_registry_avatar_path_check;
alter table public.users_account_registry add constraint users_account_registry_avatar_path_check check (
  avatar_path is null
  or (avatar_path ~ '^[0-9a-f-]{36}/[0-9]{10,16}[.](jpg|png|webp)$' and split_part(avatar_path, '/', 1) = id::text)
);

-- The server records when the photo changed; people cannot set the time themselves.
create or replace function public.stamp_avatar_change()
returns trigger language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  if new.avatar_path is distinct from old.avatar_path then
    new.avatar_updated_at := case when new.avatar_path is null then null else clock_timestamp() end;
  else
    new.avatar_updated_at := old.avatar_updated_at;
  end if;
  return new;
end $$;
revoke all on function public.stamp_avatar_change() from public, anon, authenticated;

drop trigger if exists stamp_avatar_change on public.users_account_registry;
create trigger stamp_avatar_change
before update on public.users_account_registry
for each row execute function public.stamp_avatar_change();

revoke update on table public.users_account_registry from anon, authenticated;
grant update (display_name, avatar_path) on table public.users_account_registry to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-photos', 'profile-photos', false, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists profile_photos_upload on storage.objects;
create policy profile_photos_upload on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.has_active_cas_access()
  );

drop policy if exists profile_photos_read on storage.objects;
create policy profile_photos_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'profile-photos'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or (public.is_staff_or_admin() and public.has_active_cas_access())
    )
  );

-- Removing one's own photo stays possible on a read-only account.
drop policy if exists profile_photos_remove on storage.objects;
create policy profile_photos_remove on storage.objects
  for delete to authenticated
  using (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = auth.uid()::text);

commit;
