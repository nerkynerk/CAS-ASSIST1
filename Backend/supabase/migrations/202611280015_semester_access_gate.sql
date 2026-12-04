-- Semester eligibility in CAS access (specification section 14). HOSTED APPLICATION NEEDS EXPLICIT APPROVAL:
-- this redefines has_active_cas_access(), which nearly every row-level policy uses.
--
-- A student keeps active CAS access only while enrolled in the current term's registrar roster, but this rule
-- applies only after Admin1 has confirmed that roster is complete (academic_terms.roster_complete_at). Until then,
-- and whenever no current term exists, access is decided exactly as before, so an incomplete or late roster can
-- never lock students out. Faculty, staff and administrators are unaffected. Every existing condition is kept.
begin;

create or replace function public.has_active_cas_access()
returns boolean language sql stable security definer
set search_path = pg_catalog, pg_temp
as $$
  select exists (
    select 1 from public.users_account_registry u
    join auth.users auth_user on auth_user.id = u.id
    where u.id = auth.uid()
      and u.state = 'active' and u.verification_status = 'verified'
      and lower(u.email) = lower(auth_user.email)
      and lower(auth_user.email) ~ '^[^@[:space:]]+@neu[.]edu[.]ph$'
      and (
        u.role in ('faculty', 'staff', 'super_admin')
        or (u.role = 'student' and exists (
          select 1 from public.student_program_memberships m
          join public.cas_programs p on p.code = m.program_code
          where m.student_id = u.id and m.is_current and p.is_active
            and m.started_at <= current_date
            and (m.ended_at is null or m.ended_at >= current_date)
        ) and (
          not exists (select 1 from public.academic_terms t where t.is_current and t.roster_complete_at is not null)
          or exists (
            select 1 from public.student_registry s
            join public.student_term_enrollments e on e.registry_id = s.id
            join public.academic_terms t on t.id = e.term_id and t.is_current
            where s.account_id = u.id and e.enrollment_status = 'enrolled'
          )
        ))
      )
  )
$$;

revoke all on function public.has_active_cas_access() from public, anon;
grant execute on function public.has_active_cas_access() to authenticated, service_role;

commit;
