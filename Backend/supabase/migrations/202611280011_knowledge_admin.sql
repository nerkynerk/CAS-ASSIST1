-- Knowledge base governance functions (review findings C1, M2). Requires 202611280006.
--
-- Super administrators manage knowledge through the backend, which calls these
-- service-role functions with the acting person, so version history and the
-- audit log name who changed what.
--
-- Status rules:
-- * provisional reference material: draft, provisional (served with a caveat), archived;
-- * official sources and CAS Assist guides: draft, approved (served), archived;
-- * editing the content of an approved official source returns it to draft
--   until it is approved again.
begin;

create or replace function cas_internal.require_super_admin(p_actor uuid)
returns void language plpgsql stable
set search_path = pg_catalog, pg_temp
as $$
begin
  if not exists (
    select 1 from public.users_account_registry u
    join auth.users identity_user on identity_user.id = u.id
    where u.id = p_actor and u.role = 'super_admin' and u.state = 'active'
      and u.verification_status = 'verified' and u.deleted_at is null
  ) then
    raise exception 'Super administrator access required' using errcode = '42501';
  end if;
end $$;

create or replace function public.knowledge_status_allowed(p_source_type text, p_status text)
returns boolean language sql immutable
set search_path = pg_catalog, pg_temp
as $$
  select case p_source_type
    when 'provisional_reference' then p_status in ('draft', 'provisional', 'archived')
    else p_status in ('draft', 'approved', 'archived') end
$$;

create or replace function public.admin_save_knowledge_document(
  p_actor_id uuid, p_document_id uuid, p_slug text, p_title text, p_category text, p_source_type text,
  p_summary text, p_body text, p_keywords text[], p_audience text[], p_source_note text
) returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  document public.knowledge_documents%rowtype;
  new_slug text := nullif(btrim(coalesce(p_slug, '')), '');
  content_changed boolean;
begin
  perform set_config('cas_assist.actor_id', p_actor_id::text, true);
  perform cas_internal.require_super_admin(p_actor_id);
  if char_length(btrim(coalesce(p_title, ''))) not between 3 and 160
    or char_length(btrim(coalesce(p_body, ''))) not between 40 and 40000 then
    raise exception 'Give a title of 3 to 160 characters and at least 40 characters of content' using errcode = '22023';
  end if;
  if p_source_type not in ('provisional_reference', 'official_handbook', 'official_memo', 'office_procedure', 'app_guide') then
    raise exception 'Choose a source type' using errcode = '22023';
  end if;
  if coalesce(cardinality(p_audience), 0) = 0 then
    raise exception 'Choose at least one audience' using errcode = '22023';
  end if;
  if coalesce(cardinality(p_keywords), 0) > 80
    or exists (select 1 from unnest(coalesce(p_keywords, '{}')) keyword where char_length(keyword) > 60) then
    raise exception 'Use at most 80 keywords of up to 60 characters each' using errcode = '22023';
  end if;

  if p_document_id is null then
    if new_slug is null then
      new_slug := left(trim(both '-' from lower(regexp_replace(p_title, '[^A-Za-z0-9]+', '-', 'g'))), 70);
      if exists (select 1 from public.knowledge_documents d where d.slug = new_slug) then
        new_slug := new_slug || '-' || substr(md5(clock_timestamp()::text), 1, 6);
      end if;
    end if;
    insert into public.knowledge_documents
      (slug, title, category, source_type, status, summary, body, keywords, audience_roles, source_note, created_by, updated_by)
    values (new_slug, btrim(p_title), p_category, p_source_type, 'draft', left(btrim(coalesce(p_summary, '')), 400), btrim(p_body),
            coalesce(p_keywords, '{}'), p_audience, nullif(left(btrim(coalesce(p_source_note, '')), 400), ''), p_actor_id, p_actor_id)
    returning * into document;
  else
    select * into document from public.knowledge_documents where id = p_document_id for update;
    if not found then
      raise exception 'Knowledge document not found' using errcode = 'P0002';
    end if;
    content_changed := (btrim(p_title), p_category, left(btrim(coalesce(p_summary, '')), 400), btrim(p_body), coalesce(p_keywords, '{}'), p_audience)
      is distinct from (document.title, document.category, document.summary, document.body, document.keywords, document.audience_roles);
    update public.knowledge_documents set
      title = btrim(p_title),
      category = p_category,
      source_type = p_source_type,
      summary = left(btrim(coalesce(p_summary, '')), 400),
      body = btrim(p_body),
      keywords = coalesce(p_keywords, '{}'),
      audience_roles = p_audience,
      source_note = nullif(left(btrim(coalesce(p_source_note, '')), 400), ''),
      updated_by = p_actor_id,
      -- A changed official source, or one whose type no longer allows its status, goes back to draft.
      status = case
        when not public.knowledge_status_allowed(p_source_type, document.status) then 'draft'
        when content_changed and document.status = 'approved' and p_source_type <> 'app_guide' then 'draft'
        else document.status end,
      approved_by = case
        when not public.knowledge_status_allowed(p_source_type, document.status) then null
        when content_changed and document.status = 'approved' and p_source_type <> 'app_guide' then null
        else document.approved_by end,
      approved_at = case
        when not public.knowledge_status_allowed(p_source_type, document.status) then null
        when content_changed and document.status = 'approved' and p_source_type <> 'app_guide' then null
        else document.approved_at end
    where id = document.id
    returning * into document;
  end if;
  return jsonb_build_object('id', document.id, 'slug', document.slug, 'status', document.status, 'version', document.version);
end $$;

create or replace function public.admin_set_knowledge_status(p_actor_id uuid, p_document_id uuid, p_status text)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare document public.knowledge_documents%rowtype;
begin
  perform set_config('cas_assist.actor_id', p_actor_id::text, true);
  perform cas_internal.require_super_admin(p_actor_id);
  select * into document from public.knowledge_documents where id = p_document_id for update;
  if not found then
    raise exception 'Knowledge document not found' using errcode = 'P0002';
  end if;
  if not public.knowledge_status_allowed(document.source_type, p_status) then
    raise exception 'A % document cannot be %', replace(document.source_type, '_', ' '), p_status using errcode = '22023';
  end if;
  update public.knowledge_documents set
    status = p_status,
    updated_by = p_actor_id,
    approved_by = case when p_status = 'approved' then p_actor_id else null end,
    approved_at = case when p_status = 'approved' then now() else null end
  where id = document.id
  returning * into document;
  return jsonb_build_object('id', document.id, 'status', document.status, 'version', document.version,
    'approved_at', document.approved_at);
end $$;

revoke all on function cas_internal.require_super_admin(uuid) from public;
revoke all on function public.knowledge_status_allowed(text, text) from public, anon;
grant execute on function public.knowledge_status_allowed(text, text) to authenticated, service_role;
revoke all on function public.admin_save_knowledge_document(uuid, uuid, text, text, text, text, text, text, text[], text[], text)
  from public, anon, authenticated;
grant execute on function public.admin_save_knowledge_document(uuid, uuid, text, text, text, text, text, text, text[], text[], text)
  to service_role;
revoke all on function public.admin_set_knowledge_status(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.admin_set_knowledge_status(uuid, uuid, text) to service_role;

commit;
