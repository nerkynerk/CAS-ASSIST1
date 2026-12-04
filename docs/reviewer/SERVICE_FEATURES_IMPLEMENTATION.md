# Service features: implementation report (November 29, 2026)

The plan is in `docs/reviewer/PLAN_SERVICE_FEATURES.md`. The owner approved all the database changes and made these decisions:

- "I still need help" reopens the request.
- Office hours are weekdays 8:00–17:00 with a 12:00–13:00 break (Manila), as already stored.
- Overdue thresholds are 1 office day (amber) and 3 office days (red).

## 1. Status

| Step | State |
|---|---|
| Migration `Backend/supabase/migrations/202611290002_service_features.sql` | Written and checked against stand-in tables (below). **Not yet applied to the hosted database:** the owner runs it in the SQL Editor. |
| App changes | Done. Typecheck, lint (0 warnings) and web build pass. |
| Test website and APK | **On hold until the migration is applied.** The app reads the new columns, so deploying first would break the request, notice and dashboard screens. |

## 2. Features

| Feature | Research problem | Where |
|---|---|---|
| Messages on document requests | Repeated inquiries; communication | `components/documents/document-thread.tsx`, used in `app/documents.tsx` and `components/admin/document-requests-panel.tsx` |
| "Document follow-up" retired (option 1) | Correct routing | Migration (category inactive). `app/tickets.tsx`: the suggestion and a permanent link send document concerns to Document requests. |
| "You're almost up" | Wait visibility | Migration trigger `notify_queue_near_front`, setting `queue_near_front_position` (3) and table `ticket_queue_alerts` |
| Overdue flags | Oversight; backlogs | `staff_ticket_aging()`, `lib/ticket-aging.ts`, queue badges in `staff-queue-panel.tsx`, Service quality card |
| Required-notice acknowledgement | Unverifiable announcements | `requires_acknowledgement`, `announcement_acknowledgements`, `acknowledge_announcement`, `announcement_acknowledgement_summary`; `components/announcements/acknowledgement.tsx`, Updates, Home and the staff Announcements panel |
| Confirm before closing | Oversight (resolution quality) | `record_ticket_outcome`, updated `validate_ticket_transition`; `components/tickets/ticket-outcome.tsx`; "Confirmed solved" in `components/dashboard/service-quality.tsx` |
| Office status banner | Repeated "is the office open" | `get_office_status()`; `components/office-status.tsx` on student Home and Services |

### Behaviour

**Document messages**
- Only the owning student and authorized staff or administrators can read them (row-level security).
- Writing goes through `post_document_request_message`. Faculty and other students are refused, and closed requests (completed or declined) refuse new messages.
- A student's message on an Action Required request sends it back to Under Evaluation.
- Notifications never quote the message.

**Queue alerts**
- Each request is alerted once, when it reaches the first 3 places.
- The text says "You are next in line…" or "You are number 2 in line…", and the estimate is labelled as one.

**Overdue flags**
- Counted in office minutes in the current stage, for Submitted and Under Evaluation only.
- Action Required is never flagged, because it is waiting on the student.
- If aging cannot load, the queue still works and shows a notice.

**Acknowledgement**
- Staff see counts only ("12 of 450 confirmed"), never a list of names.
- The audience count is left out for block-targeted notices.

**Reopening**
- Allowed within 7 days of resolution and requires a note of 10 or more characters.
- The request returns to Under Evaluation, `resolved_at` is cleared, and the assignee is notified.
- A new resolution clears the previous answer so the student can confirm again.
- Staff cannot move a request out of Resolved directly.

**Office status**
- Open, on break or closed, from the stored office hours and published holiday entries in the academic calendar.
- The status refreshes every 5 minutes and is hidden if it cannot load.

## 3. Validation

| Check | Result |
|---|---|
| Migration in PGlite (Postgres 17) with stand-ins for the existing schema | Applied. **32 of 32** behaviour checks pass: access, row-level security, transitions, alerts, counts, reopening window, office status and holiday. |
| Bug found by those checks | `validate_ticket_transition` let Resolved move to Under Evaluation when the reopen flag was unset, because NULL logic skipped the check. Fixed with `coalesce`, and the check now passes. |
| Frontend `tsc --noEmit`, `npm run lint`, `npm run build:web` | Pass, 0 warnings |
| Hosted database | Not applied yet; read-only verification follows after the owner runs it |
| Browser and phone | Pending deployment (after the migration) |

**Limits of the PGlite check:** the stand-ins copy the shapes of the existing tables and helpers, not the hosted database itself. The hosted run and a read-only check afterwards are still required.

## 4. Risks

- The migration changes `validate_ticket_transition`, which every status change uses. It keeps the original transitions and adds only the flagged reopen.
- `notify_document_request_status` was replaced (same notices, minus the student's own change).
- Students now see the office hours stored in `system_settings` (confirmed by the owner).

## 5. Rollback

- **App:** point the test alias back to the previous Preview. The command will be recorded at deployment.
- **Database:** the changes are additive. To switch the features off:
  - re-activate the category (`update advising_categories set is_active = true where code = 'document_request'`)
  - drop the triggers `advising_ticket_queue_near_front` and `document_request_messages_notify`
  - restore the previous `validate_ticket_transition` from `202607280001_research_compliance.sql`

  The new tables can stay; nothing reads them once the app is rolled back.

## 6. Hosted run (owner, November 29, 2026) and follow-up

**Read-only check after the owner ran 202611290002**
- The category is inactive, and both settings, all new columns and all new tables exist.
- `get_office_status` works for the test student.
- `staff_ticket_aging` refuses the student (42501) and works for staff.
- Students cannot read `ticket_queue_alerts`.

**Defect found:** `announcement_acknowledgement_summary` failed with 42883. On the hosted project `users_account_registry.role` is `rbac_role_tier`, not `app_role`. `202611280005_account_lifecycle.sql` already records this difference, and it was missed here.
- **Fix:** `202611290003_service_features_role_fix.sql` compares role names as text in that function and in `acknowledge_announcement`.
- The PGlite checks pass with the fix: 32 of 32.
- **Waiting for the owner to run it.** Until then, the staff panel shows "Acknowledgement required" without counts, and "Got it" may fail.

**Deployed** (the columns the app reads exist):
- Preview `cas-assist-awl4iynlt-nerkynerk.vercel.app` is behind the test alias.
- Rollback: `vercel alias set cas-assist-mr5f5yhuj-nerkynerk.vercel.app cas-assist-git-octup-safe-enhancements-nerkynerk.vercel.app`.
- **Preview APK 1.1.1** (versionCode 12): EAS build `5b3f949b-38ae-4e85-954b-c4eea6589fc4`.

**Live browser check, view only:**
- Student: the office banner shows "closed, opens Mon 8:00 AM", the resolved request shows "Did this solve your concern?", and Documents loads.
- Staff: the Service quality card shows 0 overdue and no answers yet.
- No actions were pressed, so no hosted records were created.

**Note for the owner:** the banner uses holiday entries in the academic calendar. The November 30 holiday exists only as a notice, so the banner still says the office opens Monday.

**Role fix applied** (owner, November 30, 2026): `announcement_acknowledgement_summary` now runs for staff without error (read-only check). Acknowledgements are fully enabled.

**Open item:** the test backend (`cas-assist-api-git-octup-safe-enhancements`) still runs an older queue route. It returns `queuePosition` and `estimatedWaitMinutes`, so the student queue card cannot show estimates. Redeploying the current backend to Preview needs the owner's approval.

## 7. Finalizing: test website corrected (November 30, 2026)

**Finding:**
- The owner's test website is **https://cas-assist-test.vercel.app** with backend **https://cas-assist-api-test.vercel.app** (roadmap O9).
- From November 29, the updates in this report and in `UI_POLISH_NAV_TRANSITIONS_LANDING.md` were aliased only to the branch address. They were also built against the branch backend, which runs an older queue route. So the owner's test site stayed on an older version, and the queue card failed on the branch address.

**Backend:**
- `cas-assist-api-test` already runs the current code: it returns the new estimate format and allows CORS from cas-assist-test. No redeploy was needed.
- A Preview of the current backend was deployed for verification (`cas-assist-apz5bf9db`). Health, estimate and staff analytics returned 200.
- It was not aliased: the Preview `ALLOWED_ORIGINS` allows only cas-assist-test, so the branch address cannot call it.
- Backend tests: **299 of 299 pass**. `supabase/tests/notifications.sql` was updated for the new "almost up" notice. The database suite applies every migration, including 202611290002 and 202611290003.

**Website:**
- Preview `cas-assist-3m6y1p2nk-nerkynerk.vercel.app` was built with the cas-assist-api-test URL. It is now behind **cas-assist-test.vercel.app** and the branch address.
- Live check as the test student: the queue card shows "No one is waiting" (estimate 200), and the office status shows on the right.
- Rollback for cas-assist-test: `vercel alias set cas-assist-1q7r9paq7-nerkynerk.vercel.app cas-assist-test.vercel.app`.

**APK:** the EAS preview environment uses cas-assist-api-test, so APK 1.1.3 already shows the queue.

**Also in this round** (owner requests):
- Removed "Notices & room changes" for staff and administrators (web rail and native tab). Announcements is the single place to publish and manage notices.
- Staff cannot read room changes under the current access rules. A staff room-change view would need a new database policy.
- The advising-queue type filter no longer lists "Document follow-up", because the category is inactive.
