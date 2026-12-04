# Invitation-only student registration and individual "Invite student"

Date: 2026-12-03 · Branch: `octup/safe-enhancements` (uncommitted, not deployed)

## 1. What was implemented
- **Public student sign-up is retired** on web and mobile. The login screen no longer offers "Create a student account". It now says "New CAS students receive an invitation through their institutional email." Sign-in, password recovery and the emailed activation link (`/activate`) are unchanged.
- **Admin1 can invite one student without a CSV.** The "Invite student" button sits beside "Import roster" in Admin → Student Registry, and the CSV workflow is unchanged. Admin1 looks the student up by student number and institutional email:
  - **Found in the registry:** shows the student, their current-term enrollment and the actual invitation status (Queued, Sent, Not delivered, Expired, Activated or Approved). The next action reuses the existing invitation functions: Invite, Send queued invitations, Retry/Resend, or Open Approvals.
  - **Not found:** shows a form with the roster's fields: name, active CAS program (from the existing `cas_programs` catalog), year level 1–8, and an optional block. The current term is applied automatically. Admin1 must tick "I checked this student's enrollment with the Registrar" before submitting.
  - **Conflict:** when the email and student number point to different people, or the email belongs to staff, faculty or an admin, the conflict is explained and nothing changes.
  - **Existing sign-in account:** the screen says it will be linked as it is, keeping its password and records.

## 2. Research requirement
Covers authentication and role-based access (section 5.1): CAS membership must be verified, and an institutional email alone grants nothing. Also covers the Registrar-verified Student Registry and invitation onboarding (spec sections 9–13).

## 3. How it reuses the existing workflow (no second system)
New migration `202612030001_individual_student_invitation.sql`:
- `roster_import_batches.source` (`csv` | `manual`, default `csv`) is additive.
- `registry_invite_student(actor, student, enrollment_confirmed)`:
  - Checks Admin1 authority and the confirmation.
  - Takes the same registry advisory lock as roster confirmation.
  - Stages the entry with the existing **`registry_stage_import`** as a one-row batch for the current term, so the existing **`classify_roster_batch`** applies the roster's validation, identity matching, account linking and conflict rules.
  - Applies it with **`registry_confirm_import`**, which upserts one enrollment per student per term.
  - Queues the invitation with **`registry_queue_invitations`** (at most one open invitation per student).
  - Writes an `audit_events` record (`action: individual_invitation`).
  - When the row is conflict, invalid, review or ineligible, the batch is **cancelled** and its reasons kept; the registry and accounts are untouched.
  - The same entry hashes to the same batch, so repeated clicks are idempotent.
- `registry_lookup_student(actor, number, email)` is read-only, open to Admin1 and Admin2.
- `roster_batch_json` now includes `source`.

Backend routes in `admin-registry.ts`:
- `GET /api/admin/registry/students/lookup` (Admin1 and Admin2).
- `POST /api/admin/registry/students/invite`. It requires Admin1 (`manage_registry`), a strict schema and `enrollmentConfirmed: true`; the database re-checks every rule.

Unchanged: the activation endpoints (`/api/invitations/inspect|accept`), delivery, resend, revoke and approval.

## 4. Files
- Created:
  - `Backend/supabase/migrations/202612030001_individual_student_invitation.sql`
  - `Backend/supabase/tests/individual_student_invitation.sql`
  - `Backend/scripts/verify-signup-closed.mjs`
  - `Frontend/src/components/admin/registry-invite.tsx`
  - this report
- Modified:
  - `Backend/src/routes/admin-registry.ts`
  - `Backend/test/admin-registry.test.ts`
  - `Backend/supabase/config.toml` (`[auth] enable_signup = false`, `[auth.email] enable_signup = false`)
  - `Frontend/src/components/admin/registry-panel.tsx`
  - `Frontend/src/components/admin/account-actions.tsx` (exports `usePrograms`)
  - `Frontend/src/lib/registry.ts`
  - `Frontend/src/components/auth/login-screen.tsx`
  - `Frontend/src/app/_layout.tsx`
  - `Frontend/src/context/auth.tsx` (removed `signUp`)
- Deleted: `Frontend/src/components/auth/register-screen.tsx`. It is tracked; restore with `git checkout -- Frontend/src/components/auth/register-screen.tsx`.

## 5. Validation actually run
| Check | Result |
|---|---|
| `Backend: npx vitest run` (all migrations in PGlite plus 21 SQL suites and route tests) | 13 files, **304 tests passed** |
| New SQL suite `individual_student_invitation.sql` | passed (details below) |
| New route tests (Admin2 direct API refused, field mapping, confirmation required, roster-valid fields) | passed |
| `Backend: npx tsc --noEmit` | clean |
| `Frontend: npx tsc --noEmit` | clean |
| `Frontend: eslint` on changed files | clean |
| `node scripts/verify-signup-closed.mjs` (read-only, hosted project `rueukw…`) | **`disable_signup: false`**, so public sign-up is still open there |

The SQL suite covers:
- Admin2 and staff refused (42501); missing confirmation refused.
- Lookup results: found, not found, conflict, staff email.
- A late enrollee is added and invited with the roster's normalization.
- The entry is recorded as a manual batch and audited.
- Resubmitting creates no second student, enrollment or invitation.
- Delivery failure, then retry, reuses the same invitation.
- A later CSV classifies both students as `matched`. After confirming it there is still one identity, one enrollment and one invitation, and the earlier student stays enrolled.
- Activation, then Admin1 approval, then `approved`. An approved student is never invited again.
- An existing account is linked, not duplicated; activation recognizes it, so no password is needed.
- Conflicting identity and staff email are held with nothing changed; invalid fields are held with the roster's reasons.

Not run:
- A local Supabase Auth stack (no Docker on this machine), so the `enable_signup = false` behavior was not exercised end to end.
- No real invitation emails were sent.
- The new screen was not screenshot-checked in a browser.

## 6. Hosted configuration still required (not changed by this work)
- **Setting:** Supabase Dashboard → project `rueukw…` (and Production if separate) → Authentication → Sign In / Providers → turn off **"Allow new users to sign up"**.
- **Effect:** `supabase.auth.signUp()` and email OTP sign-up for unknown addresses are rejected with "Signups not allowed for this instance".
- **Still works:**
  - Sign-in and password recovery for existing users.
  - Admin API `auth.admin.createUser`, which invitation acceptance uses.
  - The activation link.
- **Verify:** run `node scripts/verify-signup-closed.mjs` from `Backend/`; it should print `disable_signup: true` and exit 0.
- **Also apply** the migration `202612030001_individual_student_invitation.sql` to the target database (SQL Editor or `supabase db push`). Until then the routes return 503 "not available until the database update is applied".
- The hosted project also reports `mailer_autoconfirm: true`. This does not matter once sign-up is off, because only the backend creates users.

## 7. Risks and rollback
- **Risk:** anyone who could self-register before must now be invited. Accounts already pending from self-registration still appear in Accounts/Approvals as before.
- **Rollback:**
  - Revert the frontend files and restore `register-screen.tsx`.
  - Turn sign-up back on in the dashboard.
  - The migration is additive. To remove it, drop the two `registry_*_student` functions and the `source` column, and restore the previous `roster_batch_json` from `202611280012`.
