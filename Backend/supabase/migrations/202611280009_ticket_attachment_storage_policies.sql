-- Storage access for ticket attachments. Requires 202611280008.
--
-- The first folder of an object name is the ticket id. Owners (open requests)
-- and staff can upload; owners and staff can read; nobody edits or deletes.
--
-- If the hosted SQL editor rejects policies on storage.objects, create the same
-- two policies in Dashboard > Storage > Policies for the 'ticket-attachments'
-- bucket with the expressions below.
begin;

drop policy if exists ticket_attachments_upload on storage.objects;
create policy ticket_attachments_upload on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'ticket-attachments'
    -- CASE guarantees the cast only runs on a well-formed ticket id.
    and public.can_access_ticket_files(
      case when (storage.foldername(name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
           then ((storage.foldername(name))[1])::uuid end, true)
  );

drop policy if exists ticket_attachments_read on storage.objects;
create policy ticket_attachments_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'ticket-attachments'
    -- CASE guarantees the cast only runs on a well-formed ticket id.
    and public.can_access_ticket_files(
      case when (storage.foldername(name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
           then ((storage.foldername(name))[1])::uuid end, false)
  );

commit;
