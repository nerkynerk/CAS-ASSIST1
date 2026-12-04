-- Ticket attachments (review finding H4, paper §3.4 module 6, PRD FR-06).
--
-- Files live in the private 'ticket-attachments' bucket under
-- '<ticket id>/<uuid>-<safe file name>'. After uploading, the client registers
-- the file with register_ticket_attachment(), which checks access, the path,
-- the type, the size and that the object really exists. Files are records of
-- the request and are not deleted by clients. Storage access policies are in
-- 202611280009_ticket_attachment_storage_policies.sql.
begin;

alter table public.ticket_attachments
  add column if not exists message_id uuid references public.ticket_messages(id);
create index if not exists ticket_attachments_ticket_idx on public.ticket_attachments (ticket_id, created_at);

update storage.buckets
  set allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png', 'image/webp',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
      file_size_limit = 10485760
  where id = 'ticket-attachments';

-- Whether the caller may read (p_write = false) or add (p_write = true) files on a ticket.
create or replace function public.can_access_ticket_files(p_ticket_id uuid, p_write boolean)
returns boolean language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select p_ticket_id is not null
    and exists (
      select 1 from public.advising_ticket_pipeline t
      where t.id = p_ticket_id and t.state = 'active'
        and (public.is_staff_or_admin() or t.student_id = auth.uid())
        and (not p_write or t.status <> 'resolved')
    )
    and case when p_write then public.has_active_cas_access() else public.has_cas_history_access() end
$$;

create or replace function public.register_ticket_attachment(
  p_ticket_id uuid, p_storage_path text, p_original_name text, p_mime_type text,
  p_size_bytes bigint, p_message_id uuid default null
) returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  attachment_id uuid;
  clean_name text := left(btrim(regexp_replace(coalesce(p_original_name, ''), '[\r\n\t]', ' ', 'g')), 200);
begin
  if not public.can_access_ticket_files(p_ticket_id, true) then
    raise exception 'You cannot add files to this request' using errcode = '42501';
  end if;
  if p_storage_path is null
    or p_storage_path !~ ('^' || p_ticket_id::text || '/[0-9a-f-]{36}-[A-Za-z0-9._-]{1,120}$') then
    raise exception 'The file path does not belong to this request' using errcode = '42501';
  end if;
  if p_mime_type not in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document') then
    raise exception 'Upload a PDF, JPG, PNG, WEBP or DOCX file' using errcode = '22023';
  end if;
  if p_size_bytes is null or p_size_bytes not between 1 and 10485760 then
    raise exception 'Files must be at most 10 MB' using errcode = '22023';
  end if;
  if char_length(clean_name) = 0 then
    raise exception 'The file needs a name' using errcode = '22023';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'ticket-attachments' and o.name = p_storage_path) then
    raise exception 'Upload the file before registering it' using errcode = 'P0002';
  end if;
  if (select count(*) from public.ticket_attachments a where a.ticket_id = p_ticket_id) >= 10 then
    raise exception 'A request can have at most 10 files' using errcode = '22023';
  end if;
  if p_message_id is not null and not exists (
    select 1 from public.ticket_messages m where m.id = p_message_id and m.ticket_id = p_ticket_id
  ) then
    raise exception 'The message does not belong to this request' using errcode = '22023';
  end if;
  insert into public.ticket_attachments
    (ticket_id, uploaded_by, storage_path, original_name, mime_type, size_bytes, visibility, message_id)
  values (p_ticket_id, auth.uid(), p_storage_path, clean_name, p_mime_type, p_size_bytes, 'student_and_staff', p_message_id)
  returning id into attachment_id;
  update public.advising_ticket_pipeline set updated_at = now() where id = p_ticket_id;
  return jsonb_build_object('id', attachment_id, 'storage_path', p_storage_path);
end $$;

-- Files are registered only through the function above and are never edited.
revoke insert, update, delete, truncate on table public.ticket_attachments from anon, authenticated;
drop trigger if exists ticket_attachments_append_only on public.ticket_attachments;
create trigger ticket_attachments_append_only
before update or delete on public.ticket_attachments
for each row execute function public.prevent_record_mutation();

revoke all on function public.can_access_ticket_files(uuid, boolean) from public, anon;
grant execute on function public.can_access_ticket_files(uuid, boolean) to authenticated, service_role;
revoke all on function public.register_ticket_attachment(uuid, text, text, text, bigint, uuid) from public, anon, service_role;
grant execute on function public.register_ticket_attachment(uuid, text, text, text, bigint, uuid) to authenticated;

commit;
