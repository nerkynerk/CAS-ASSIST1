# Staff "Call next" for in-person advising, and the 2026-12-03 test deployment

Branch: `octup/safe-enhancements` (uncommitted). Research problem: no request progress or wait visibility, and paper-based advising queues (AGENTS.md §4, §5.3).

## 1. What was implemented
The in-person visit is separate from the academic request. A student can tell "my request is next for review" (wait estimate, near-front alert, both unchanged) from "staff is calling me to the desk now" (only a staff call produces that).

- **Desk line (staff):**
  - On a request page, the **In-person visit** card puts the request in a chosen desk's line, or moves it to another desk while it is waiting.
  - The request keeps its REQ reference and status. Requests never added stay digital-only.
  - Desks are seeded as "CAS Advising Desk 1" and "CAS Advising Desk 2" in `advising_desks`.
- **Call next (staff):** the Advising queue has an **In-person desk** panel with a desk picker, a waiting count and **Call next**.
  - Call next is disabled while nobody is waiting.
  - The server takes the oldest waiting visit for that desk, marks it **Called**, and records who called, the desk and the time.
  - Staff see "Called REQ-xxxxx to the CAS Advising Desk 1", plus the call's phone-alert delivery status (sent / sending / not delivered / no phone alerts).
- **Notification:** the call writes one private `visit_call` notification: "REQ-00042 — It's your turn" / "Please proceed to the CAS Advising Desk 1 now."
  - It carries no name and no concern.
  - It goes out through the existing push outbox and dispatcher, and its link opens `/ticket/<id>`. The Expo and web service-worker taps already route to `link`.
- **In-app instruction (student):** the call card shows on the student home, My requests and the request page.
  - It refreshes on live visit changes, on new inbox items and on a 20-second poll, so it appears even when push is off or fails.
  - Waiting reads "In line … You don't need to go yet". Called is a prominent filled card with **I'm here**.
  - The card stays until the visit moves on.
- **After the call:** "I'm here" marks the visit **Student is here**, which staff see. Staff then press **Start serving**, then **Complete visit**; **No-show** cancels a called visit. The academic request status is never changed by the visit.

## 2. Concurrency and retries
| Case | Behaviour |
|---|---|
| Double click or network retry | Each press carries one request key (`call_key`, unique). A retry with the same key returns the same call, so one student is called and one notification is created. The UI also disables the button while a call is in flight. |
| Two staff press together | A per-desk transaction advisory lock serializes calls, so each press takes the next distinct student. |
| Push fails, or the dispatcher retries | Delivery is recorded only on `user_notifications.push_status` and `notification_delivery_logs`. Nothing in the push path reads or writes visits, so a retry cannot advance the line or call anyone else. |
| Nobody waiting | Returns `called: null`; nothing is written. |

## 3. Files
- **Created:**
  - `Backend/supabase/migrations/202612030002_in_person_visits.sql` (tables `advising_desks` and `advising_visits` with RLS; functions `staff_queue_visit`, `staff_call_next_visit`, `acknowledge_visit_call`, `staff_update_visit`, `staff_desk_queue`, `my_open_visits`; the `visit_call` notification kind; realtime publication)
  - `Backend/supabase/tests/in_person_visits.sql`
  - `Frontend/src/lib/visits.ts`
  - `Frontend/src/components/visits/desk-call-panel.tsx`, `visit-call-card.tsx`, `ticket-visit-card.tsx`
- **Modified:**
  - `Frontend/src/components/admin/staff-queue-panel.tsx`
  - `Frontend/src/components/tickets/ticket-detail-screen.tsx`
  - `Frontend/src/components/dashboard/student-dashboard.tsx`
  - `Frontend/src/app/tickets.tsx`
  - `Frontend/src/app/notifications.tsx`
  - `Frontend/src/lib/notifications.ts`
  - `Frontend/app.json` (1.1.5 / versionCode 16)

## 4. Checks
**Passed in code (actually run):**
- `Backend: npx vitest run`: 13 files, **305 tests passed**. That covers all migrations in PGlite, 22 SQL suites and the route tests.
- The new suite `in_person_visits.sql` passed. It covers:
  - Privileges, and that students cannot queue or call.
  - Two students waiting at Desk 1; queueing twice adds nothing; the request status is unchanged.
  - A digital-only request stays out of the line, and being queued sends no "come now".
  - Call next picks the oldest and shows the reference and desk; a retry returns the same call; the second student stays waiting.
  - The caller, desk and time are recorded.
  - Exactly one notification with only the reference and desk, linked to the request, pending for push.
  - A failed push plus its retry leaves the line unchanged.
  - The called student reads the instruction; the other student sees "next in line" and cannot see the first visit; "I'm here" before being called is refused.
  - "I'm here" is idempotent and staff see "arrived"; completing before serving is refused; serve then complete works; the request status is unchanged.
  - Two staff calls take two different students; an empty desk calls nobody.
  - A student without push still gets the in-app call, recorded as `skipped`.
- `Frontend: npx tsc --noEmit` clean; `eslint` on changed files clean.

**Not yet observed:**
- Real push delivery to a device. This needs the migration applied and a phone signed in.
- A true parallel race between two staff browsers. The lock was reasoned about and tested sequentially, not raced.

## 5. Deployment done on 2026-12-03 (test only; Production untouched)
| Item | Now | Rollback |
|---|---|---|
| Test backend `cas-assist-api-test.vercel.app` | `cas-assist-q6tfm7aqm` (Preview, staged copy without `.env`) | `vercel alias set cas-assist-bve8ja50p-nerkynerk.vercel.app cas-assist-api-test.vercel.app` |
| Test website `cas-assist-test.vercel.app` | `cas-assist-5lkjno7hj` (API: cas-assist-api-test) | `vercel alias set cas-assist-kyd3dmlgd-nerkynerk.vercel.app cas-assist-test.vercel.app` |
| Android preview APK 1.1.5 (16) | EAS build `9751fbdf-4edd-4ab3-a2f9-6e9038f26c6d` (queued) | Previous APK 1.1.4 (build `9a91e0b0`) |

Live checks after the alias moves (view-only, test accounts):
- Backend: `/api/health` returns 200; the new lookup route returns 401 without sign-in; CORS from the test site returns 204.
- Sign-in page: shows "New CAS students receive an invitation through their institutional email." and no sign-up button.
- Staff queue: shows the In-person desk panel with "This feature needs a database update…" and Call next disabled. The student home loads.
- `staff_desk_queue` and `my_open_visits` return 404 because the migrations are not applied yet.

### Later the same day
- **Migrations applied and sign-up closed:** the owner ran the migrations and turned off public sign-up. Verified read-only: `disable_signup: true`, and the new functions and tables respond with "permission denied" to anonymous calls, which means they exist.
- **Invitation email on the test backend (Preview only):**
  - Set `PUBLIC_APP_URL=https://cas-assist-test.vercel.app` and `INVITE_DAILY_LIMIT=100`.
  - A Gmail sender was tried, but Google blocked its SMTP sign-in (534-5.7.9 WebLoginRequired).
  - With the owner's approval, `SMTP_URL` and `INVITE_FROM` now point to an **Ethereal demo inbox**. Mail is captured there and never delivered to real people. Its login is in the git-ignored `Backend/.env.demo-mail`; the Gmail values stay in the git-ignored `Backend/.env.smtp`.
- **Test backend redeployed:** now `cas-assist-g2fi7p51r` (health 200). Previous: `cas-assist-q6tfm7aqm`.
- **Not verified:** the admin screen's "email set up" state could not be checked, because the test-account file has no admin login.

## 6. Still required from the owner (could not be done here)
Items 1–3 below were completed later the same day (see above); item 3 uses the demo inbox.
Computer use was not available in this session (no computer-use or browser tools), so nothing was changed in the Supabase or Vercel dashboards.
1. **Apply the SQL.** In the Supabase SQL Editor for project `rueukw…`, run these in order:
   - `202612010001_announcement_notifications.sql`
   - `202612030001_individual_student_invitation.sql`
   - `202612030002_in_person_visits.sql`

   They are additive, and each runs in its own transaction. This project is shared by every site that uses it. No redeploy is needed afterwards.
2. **Close public sign-up.** Go to Authentication → Sign In / Providers → turn off "Allow new users to sign up". Verify with `node scripts/verify-signup-closed.mjs`.
3. **Invitation email.** Set `SMTP_URL`, `INVITE_FROM` and `PUBLIC_APP_URL` on the `cas-assist-api` Preview environment, then redeploy and move the alias. Until then invitations stay "Queued".
4. **Optional web push.** Set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` the same way. Android push via Expo does not need these.
