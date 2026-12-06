# Plan: faculty and staff invitations, and a per-term personnel access review (December 6, 2026)

**Status: plan only, waiting for owner approval.** Nothing here is built. This is the AGENTS.md Phase 3 plan for recommendations 1 and 3 from December 6.

## Summary
- **Item 1: invitations for faculty and staff (gap G-05).**
  - Admin1 invites a faculty member or staff member from Accounts.
  - The person opens the emailed link, chooses a password, and can use CAS Assist in that role straight away.
  - This replaces the current steps: create the account in the Supabase Dashboard, then approve it under Accounts.
- **Item 3: per-term personnel access review.**
  - Once per term, Admin1 goes through every faculty, staff and Admin2 account. Each one is marked "Still at CAS", or its access is ended.
  - Each row shows the person's last sign-in, their classes this term and any open requests assigned to them, so the decision is informed.
  - Nothing is revoked automatically.
- **Both reuse what already exists:**
  - the student invitation link, token handling and email sender;
  - the `/activate` page;
  - the Revoke access action and its sign-in ban;
  - the audit logs.
- **Each item needs one database migration and a backend redeploy.** Applying a migration on hosted is an owner action, as with O14.

## Decisions for you (recommendation first)
| # | Question | Recommendation | Why |
|---|---|---|---|
| D1 | After accepting an invitation, does the person need a second approval? | **No.** Accepting gives the role Admin1 chose when inviting. | Admin1 already chose the person and the role. RULES §12 forbids an institutional email *alone* granting access; here access comes from Admin1's explicit decision. Students need a second approval because their invitations go out in bulk from an imported registry. |
| D2 | Can administrator (Admin2) accounts be invited? | **No.** Only faculty and staff can be invited. Administrator accounts stay on today's manual path. | An emailed link should never create an administrator. RULES §12 requires a separate controlled procedure for authority holders. |
| D3 | How often is access reviewed? | **Once per term.** Admin1 starts the review after marking the new term as current. | RULES §8 marks the review cadence as **[NEEDS CAS APPROVAL]**. Once per term matches when classes and rosters change. Your approval records the cadence. |
| D4 | Who runs the review? | **Admin1.** Admin2 can view it. | This matches role changes, which are Admin1 only. Admin2 keeps the existing ability to revoke non-administrator accounts under Accounts. |
| D5 | When is someone flagged as inactive? | **Not signed in since the term started.** If the term has no start date, use 90 days. The flag is information only, never an automatic action. | A term-based flag lines up with the review itself. Automatic disabling would be an unapproved business rule. |

## Item 1: Faculty and staff invitations (G-05)

### Objective and research justification
- **Objective:** Admin1 adds faculty and staff accounts inside CAS Assist, and no one else ever picks or passes on their password.
- **Requirements addressed:**
  - **PRD FR-01:** access is denied until CAS affiliation and role are verified.
  - **PRD FR-02:** the four roles are enforced on the server.
  - **RULES §12:** only Admin1 creates or invites accounts. Closing public sign-up is a required release step once Admin1 provisioning is tested.
  - **PRD §15:** G-05 is recorded as deferred.
- **Research area:** AGENTS.md §5.1, authentication and role-based access.

### How it works today
1. Someone with Supabase Dashboard access creates the Auth account and sets a password.
2. The `create_registry_profile` trigger gives the new profile the role `student` with status `pending`.
3. Admin1 opens Accounts → Approve access and picks faculty or staff.

**Weak points:**
- The setup needs Supabase Dashboard access, which is database-level access and more than the task requires.
- The password is chosen by someone other than its owner and has to be passed on.
- Nothing proves the person controls the mailbox.
- Public sign-up remains a way in until it is closed.

### Proposed flow
1. **Invite.** In Admin → Accounts, Admin1 opens **Invite faculty or staff** and enters:
   - email (only `@neu.edu.ph` addresses are accepted);
   - full name;
   - role (Faculty or CAS staff);
   - a reason of 5–500 characters, which goes to the audit log.
2. **Email.** The link goes out through the same sender as student invitations.
   - It works once and expires after 7 days.
   - Only a SHA-256 hash of the token is stored.
3. **Activate.** The person opens `/activate`, which reads "You're invited to CAS Assist as faculty".
   - They choose a password under the existing rules (8–72 characters, letters and numbers).
   - Opening the emailed link is the mailbox check, the same as for students.
4. **Use.** They are signed in with the role straight away (D1). Admin1 has nothing left to approve, and Accounts shows the person as active.
5. **Track.** Admin1 sees each invitation's status: queued, sent, failed, accepted, revoked or expired.
   - **Resend** issues a new link and cancels the old one.
   - **Revoke** cancels an invitation that hasn't been used yet.

**Rules for edge cases:**
- **Existing account with that email:** the invitation is refused, with a message that depends on the account:
  - It already has faculty, staff or administrator access: "Already has access: use Change role."
  - It is revoked: "Use Restore access."
  - It is pending, declined or a student account: "Review this account under Accounts first."
- **Account created after the invitation was sent:** accepting is refused as well, and the person is told to ask the CAS office.
  - This is deliberately stricter than the student flow. It stops an account made in advance by someone else from gaining a staff role.
- **Address not `@neu.edu.ph`:** refused.
- **Invitation already open for that email:** refused, and Admin1 is pointed to **Resend**.
- **Accepted invitation:** it can't be revoked. To remove that person's access, use the existing **Revoke access**.

### Email
- **Subject:** "You're invited to CAS Assist".
- **Body:** the role, the 7-day expiry, and "If you did not expect this, ignore this email." No password is ever sent.
- **No email sender set up (the hosted situation today):**
  - Invitations wait as "queued", and Accounts says the sender isn't set up, as it already does for students.
  - There is deliberately no "copy link" fallback: a link copied by an administrator would let someone other than the mailbox owner set the password.

### Changes
**Database:** one new migration, `<number>_personnel_invitations.sql`
- **New table `personnel_invitations`.**
  - Columns: email, display name, role (`faculty` or `staff`), reason, invited by, `token_hash`, status, attempts, last error, `expires_at`, sent, accepted and revoked times, and the account that accepted.
  - RLS is on with no client policies, so only the service role can use it, like `student_invitations`.
  - Each email can have at most one open invitation.
- **New functions, service role only:**
  - `personnel_invite`, `personnel_invitation_resend`, `personnel_invitation_revoke`, `personnel_invitation_list`;
  - `personnel_claim_invitations`, `personnel_record_invitation_delivery`;
  - `personnel_invitation_inspect`, `personnel_invitation_accept`.
- **What accepting does:**
  - sets the role through the existing `cas_internal.apply_account_role`, which already handles the role column's different type on hosted;
  - marks the account verified, with the inviter recorded as verifier;
  - writes an `approve_access` account audit event and sends a notification.
- **Student invitation tables and functions:** unchanged.
- **Supporting files:** a preflight check, an undo script and a database test suite, following the pattern of `202612060001`.

**Backend**
- `Backend/src/routes/admin-accounts.ts`: invite, list, resend and revoke routes. All use the existing Admin1-only `invite_account` action.
- `Backend/src/routes/invitations.ts`: inspect and accept check the student table first, then the personnel table.
  - The rate limits and the `/activate` link stay the same.
  - The response adds `kind` and `role`.
- `Backend/src/services/invitations.ts`: each delivery run sends both kinds of invitation, using the personnel email text for staff and faculty. The daily limit counts both kinds.

**Frontend**
- New `Frontend/src/components/admin/personnel-invite.tsx`: the invite form and the invitation list. Admin1 only.
- `Frontend/src/components/admin/accounts-panel.tsx`: shows the new component.
- `Frontend/src/components/auth/activation-screen.tsx` and `Frontend/src/lib/activation.ts`: show the role wording for personnel and hide student-only text.
- **UI reference:** existing patterns only, namely the invite and status badges from `registry-invite.tsx` and the form fields used across Admin. No new dependencies.

### Verification
- **Database suite:**
  - only Admin1 can invite;
  - the email domain check;
  - a second open invitation is refused;
  - an existing account is refused;
  - expiry;
  - resend cancels the old link;
  - revoke;
  - accepting gives the role and verifies the account;
  - accepting is refused if an account appeared in the meantime;
  - a second accept is refused;
  - audit rows are written;
  - all existing student invitation suites still pass.
- **Route tests:** input validation, 403 for Admin2, rate limits, and 503 while the migration isn't applied.
- **Full checks:** backend `vitest` and typecheck; frontend `tsc` and `expo lint`.
- **Local browser check, no real email.** Messages are captured by nodemailer's built-in JSON transport, so no email leaves the machine.
  - Admin1 invites a faculty member and a staff member.
  - Each person activates on a 390 px screen. The faculty member lands on their schedule, and the staff member on the staff queue.
  - Admin2 does not see the Invite option.
- **Not testable locally:** real delivery on hosted, which needs the email sender.

## Item 3: Per-term personnel access review

### Objective and research justification
- **Objective:** once per term, confirm that only people still working at CAS keep faculty, staff or administrator access, and record who checked and what was decided.
- **Requirements addressed:**
  - AGENTS.md §5.1, appropriate handling of inactive or archived CAS accounts;
  - §5.7, account administration with audit and activity visibility;
  - §5.5, faculty limited to their authorised classes;
  - PRD FR-02.
- **Practice:** periodic access reviews are a recognised practice in access-control standards such as ISO/IEC 27001.
- **Cadence:** RULES §8 leaves it for approval (D3).

### How it works today
- Admin1 and Admin2 can revoke an account under Accounts, which also bans its sign-in.
- Nothing prompts a review, so removing people who have left relies on someone remembering.
- Last sign-in is not shown anywhere.

### Proposed flow
1. **Reminder.** A notice on the Admin page appears while the current term has no finished review, for example: "Personnel access review for 1st semester 2026–2027 is not done."
2. **Start.** In Admin → Accounts → **Access review**, Admin1 starts the review for the current term.
   - The list includes every active, verified faculty, staff and administrator account except Admin1's own.
3. **Each row shows:**
   - name, email and role (Admin2 is labelled);
   - last sign-in date, or "Never";
   - classes this term, for faculty;
   - open requests assigned, for staff.
4. **Flags on a row:**
   - "Not signed in this term" (D5);
   - "No classes this term", for faculty only;
   - "Has N open requests", shown before access is ended so the requests can be reassigned first (FR-24).
5. **Decide each row:**
   - **Keep:** the person is still at CAS. Several selected rows can be kept at once.
   - **End access:** done one person at a time, with a required reason. The reason is pre-filled as "Term access review 2026-2027-1: no longer at CAS".
     - This runs the existing revoke action: same route, same sign-in ban, same audit row.
     - The review records the decision only after the revoke succeeds.
6. **Finish.** **Finish review** becomes available once every row has a decision. Finishing writes an audit entry with the counts. The finished review stays viewable, showing who decided what and when.
- **Who is listed:** people who join mid-term are not in that term's list; the next term's review includes them.
- **Not done:** no email to reviewed people, and no automatic revocation.

### Changes
**Database:** one new migration, `<number>_personnel_access_review.sql`
- **New tables:**
  - `personnel_access_reviews`: one per term, recording who started and finished it, when, and the counts.
  - `personnel_access_review_decisions`: one per review and account, recording keep or end access, the reason, who decided and when.
  - Both have RLS on and are service role only.
- **New functions:**
  - `access_review_overview`: returns the current term, the review state and the rows.
    - Last sign-in is read from `auth.users.last_sign_in_at` inside a security-definer function, and only the date is returned.
    - Class and open-request counts cover the current term only.
  - `access_review_start`, `access_review_keep`, `access_review_record_end`, `access_review_finish`.
- **Test shim:** `Backend/test/db/supabase-shim.sql` gets a `last_sign_in_at` column. This is test-only; real Supabase already has the column.

**Backend**
- `Backend/src/routes/admin-accounts.ts`:
  - overview, start, keep, end access and finish routes;
  - end access reuses the existing revoke helper, then records the decision.
- `Backend/src/middleware/admin-authority.ts`: a new Admin1-only `review_access` action. Viewing uses `ordinary_admin`, so Admin2 can see the review.

**Frontend**
- New `Frontend/src/components/admin/access-review-panel.tsx`, shown in Accounts.
- A reminder notice in `Frontend/src/app/admin.tsx`.
- API helpers in `Frontend/src/lib/`.
- **UI reference:** the list cards, flags, status badges and confirm box with a reason field already used in Term reconciliation and Class rosters.

### Verification
- **Database suite:**
  - only Admin1 can start, decide and finish;
  - Admin2 can view;
  - the list leaves out students, Admin1 and revoked or deleted accounts;
  - class and request counts cover the current term only;
  - the inactivity flag;
  - finishing with undecided rows is refused;
  - only one review per term;
  - an end-access decision is recorded only after the revoke;
  - audit rows are written.
- **Other checks:** route tests, the full backend and frontend checks, and a local browser check at 1440 px and 390 px.
- **On hosted, after the migration:** a read-only check that last sign-in dates appear, since the shim only imitates that column.

## Shared risks and dependencies
- **Hosted migrations (owner action):** back up, run the preflight, apply, then approve a backend redeploy. The test site shares Production's database.
- **Email sender:** item 1 can't deliver anything on hosted until the email sender is set up. Item 3 needs no email.
- **Role column type:** the role column is `app_role` in the repository and `rbac_role_tier` on hosted. Both plans set roles only through `cas_internal.apply_account_role`, which handles both.
- **Public sign-up:** once item 1 works on hosted, close public sign-up in Supabase (owner action).
  - Until then, note that the student flow links an existing account with the same email.
  - That is only safe while Supabase requires email confirmation at sign-up. This is not yet verified on hosted, and closing sign-up removes the question.
  - The personnel flow refuses existing accounts instead.
- **Ending access for a staff member who still has open requests** leaves those requests with a revoked account. The review warns about this, so the requests can be reassigned first.

## Suggested order
1. **Item 3 first.** It needs no email sender, so it is usable right after its migration is applied.
2. **Item 1 second.** It can be built and tested locally now, but on hosted it only delivers once the sender is set up.

## Out of scope
- Two-step sign-in (MFA), single sign-on (SSO), changes to student accounts, automatic disabling, and emails to reviewed people.
