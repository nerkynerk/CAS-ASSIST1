-- Read-only. Expect one row, all checks true. Zero rows means the expected signature is missing.
select p.prokind = 'f' and p.prosecdef and p.proowner = 'postgres'::regrole
    and p.prorettype = 'void'::regtype and l.lanname = 'plpgsql'
    and p.proconfig = array['search_path=pg_catalog, pg_temp'] as definer_and_path,
  p.proargnames = array['p_ticket_id','p_expected_category','p_expected_updated_at','p_category']
    and p.pronargdefaults = 0 as client_contract,
  md5(replace(p.prosrc, chr(13), '')) = 'aab68dffb8bed540266193a87abed0fb' as reviewed_body,
  has_function_privilege('authenticated',p.oid,'EXECUTE')
    and not has_function_privilege('anon',p.oid,'EXECUTE')
    and not has_function_privilege('service_role',p.oid,'EXECUTE')
    and not exists (select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
      where a.grantee <> p.proowner and (a.grantee <> 'authenticated'::regrole or a.is_grantable)) as execution_grants,
  (select count(*) = 1 from pg_proc where pronamespace = p.pronamespace and proname = p.proname) as sole_signature,
  not exists (select 1 from unnest(array['anon','authenticated']) r
    where has_any_column_privilege(r,'public.advising_ticket_pipeline','UPDATE')) as direct_updates_revoked
from pg_proc p join pg_language l on l.oid = p.prolang
where p.oid = to_regprocedure('public.correct_advising_ticket_category(uuid,text,timestamptz,text)');
