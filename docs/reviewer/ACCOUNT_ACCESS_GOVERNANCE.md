# Account access governance

**November 26, 2026. Code deployed to Preview. Database migration prepared, not yet applied.**

The user approved letting super administrators make former users read-only for security, including the required database migration.

## Behaviour

| Action | Who | Target | Effect |
|---|---|---|---|
| Make read-only | Admin1 or Admin2 | Active, verified **student** | `archived_read_only`, stays `verified`. Can sign in and read own history; cannot submit requests, use CAS AI or acknowledge room changes. |
| Revoke access | Admin1 or Admin2 (Admin2 not on administrators) | Any account except Admin1 and oneself | `archived_read_only` + `rejected`, reason stored. All CAS data access stops; Supabase Auth sign-in banned. |
| Restore access | Admin1 only | Read-only or revoked account | `active` + `verified`, ban lifted, `verified_by` = Admin1. Students still need a current CAS program membership. |

Read-only is limited to students on purpose. Personnel read access comes from role-based policies (for example, faculty can read their class rosters and staff can read every ticket), so a read-only former staff member could still read student records. Personnel must be revoked.

Every action needs a reason (5–500 characters) and writes an immutable `account_audit_events` row with the actor, before and after values. The Accounts tab shows the last 10 events per account.

## Enforcement layers

1. **Frontend** (`Frontend/src/components/admin/account-access-panel.tsx`): only super administrators see controls; never on their own account; only valid actions for the account's state are offered; confirmation with reason.
2. **Backend** (`Backend/src/routes/admin-accounts.ts`, `POST /api/admin/accounts/:id/access`): requires authentication, active verified CAS access and `super_admin`; reuses `authorizeAdminAction()` (`archive_account` for read-only and revoke, `reactivate_account` for restore). The actor always comes from the validated token; unknown body fields are rejected.
3. **Database** (`admin_set_account_access`, service role only): re-checks the actor's authority, the Admin1 and Admin2 target rules, the student-only read-only rule and current state, locks the row, updates it and writes the audit row in one transaction.

## Files

- Created: `Backend/supabase/migrations/202611260001_account_access_governance.sql`, `Backend/supabase/audits/account_access_preflight.sql`, `account_access_postflight.sql`, `Backend/supabase/tests/account_access_governance.sql`, `Backend/src/routes/admin-accounts.ts`, `Backend/test/admin-accounts.test.ts`, `Frontend/src/components/admin/account-access-panel.tsx`.
- Modified: `Backend/src/app.ts` (route mount), `Frontend/src/app/admin.tsx` (Accounts tab).

## Validation

| Check | Result |
|---|---|
| Backend `tsc --noEmit` | Pass |
| Backend `vitest run` | 188/188 pass (13 new: authentication, role, authority, target rules, validation, student-only read-only, ban behaviour, missing-migration 503, database error mapping) |
| Frontend `tsc --noEmit`, `expo lint` | Pass, 0 problems |
| SQL test `supabase/tests/account_access_governance.sql` | **Not run**: no isolated database is available locally |
| Hosted, new backend | Health 200; unauthenticated 401; synthetic student and staff both 403; existing estimate and analytics routes 200; student fixture unchanged |
| Hosted CORS, frontend alias to backend alias | 204, exact origin |
| Hosted frontend bundle | Points to backend alias; no secret markers; live alias renders |

**Not verified:** a successful read-only, revoke or restore. That needs the migration applied and a super administrator session, which I do not have.

## Apply the migration (operator)

1. In the Supabase SQL Editor for the hosted project, run `Backend/supabase/audits/account_access_preflight.sql`. Every column must be `true`.
2. Run `Backend/supabase/migrations/202611260001_account_access_governance.sql`.
3. Run `Backend/supabase/audits/account_access_postflight.sql`. Every column must be `true`.
4. As Admin1, open Accounts on the Preview, make a synthetic student read-only, confirm the history row, then restore it.

Until step 2, the Accounts panel shows "Account access changes are not available until the database update is applied."

## Deployment

- Backend Preview `cas-assist-lw9vvcamx-nerkynerk.vercel.app` (28 staged files, no environment files), with new stable alias `cas-assist-api-git-octup-safe-enhancements-nerkynerk.vercel.app`. The previous backend `cas-assist-ox29tt9ps` still exists.
- Frontend Preview `cas-assist-1vyh24s5g-nerkynerk.vercel.app` behind the branch alias. Built with `EXPO_PUBLIC_API_URL` set to the backend alias at build time.
- **Stored setting not yet updated:** the frontend's branch-scoped `EXPO_PUBLIC_API_URL` still holds the old backend URL. Replacing it was blocked by the session's safety rules because it deletes a variable. Until it is updated, a new frontend build that uses stored settings (for example, a Git push) would point back to the old backend, which lacks this route.
- Production frontend unchanged (`dpl_3VBn9Pdsp8WjurkLp91WjPKRXBwr`).

## Rollback

Point the frontend alias back with `vercel alias set cas-assist-1uzzdup5i-nerkynerk.vercel.app cas-assist-git-octup-safe-enhancements-nerkynerk.vercel.app`. The migration is additive; if it must be removed, drop the function first, then the table, after exporting the audit rows.
