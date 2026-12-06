# Office-visit appointments and scope decisions

**Date:** 2026-12-04
**Branch:** `feat/office-visit-appointments` (from `c0e48f3`). Not committed, not pushed, not deployed.
**Status:** implemented and tested on isolated local databases. The hosted migration has not been applied. Hosted migration and deployment need separate approval.

## 1. What was decided

Two owner decisions for the release used in the final evaluation, recorded in PRD §14 and RULES §14:

1. **The AI assistant stays.** The closed-domain assistant and its "Ask CAS staff" escalation remain. This needed no code change. The open gap that its knowledge base holds provisional, non-CAS material (G-04) is unchanged.
2. **Appointments are included,** as office visits booked from an existing advising request (new requirement FR-26). This is not a standalone booking service.

**Research link:** the paper's first problem is paper-based advising queues and backlogs (AGENTS.md §4). An office visit finishes a helpdesk request that cannot be settled online. It reuses the four ticket states, the thread, the notifications and the in-person desk line. Bookings do not feed the Little's Law or triangular queue estimates.

## 2. The workflow as built

1. **Staff request a visit.** On a request, staff choose "Request an office visit" and enter:
   - why the visit is needed (required);
   - what to bring (optional);
   - where to go (required);
   - one or more bookable times, picked from existing times or added in the same form (desk, start, length, students per time).

   The request moves to **Action Required** and the student gets one notice.
2. **The student books.** The student opens the same request and sees the details and the times with the places left. They choose a time and press "Book this time". The confirmation (day, time, desk, location, what to bring, why) stays on the request for both the student and staff. If no time works, "None of these times work" opens the existing reply field. Replying moves the request to Under Evaluation, and staff can offer new times.
3. **Change time or cancel.** Either the student or staff can change the time or cancel. A change releases the old place. If the change fails, the original booking stays. Cancelling releases the place and keeps the visit request open.
4. **Scheduled.** Staff see the booking in a new "Booked office visits" block on the desk panel, for today and the next 14 days.
5. **Arrival.** Either the student or staff can check the student in:
   - students can check in from 30 minutes before the start until the end;
   - staff can check in any time on the same office day.

   Check-in places the student in the existing desk line as waiting and moves the request to **Under Evaluation**. The line stays first come, first served by check-in time.
6. **Served and resolved.** Staff use the existing desk flow: "Call next", which shows "Open request", then "Start serving" and "Complete visit". They record the outcome with the existing Resolve step. Resolving a request releases any unused booking.

**Server rules:**
- capacity is counted under a row lock, so a full time is refused even when two students press at the same moment;
- each press carries a key, so repeated presses make one booking;
- only the owning student can book;
- only verified active staff can offer times or request a visit;
- faculty have no appointment actions;
- clients cannot write to the tables directly.

## 3. Files

**New**

| File | Purpose |
|---|---|
| `Backend/supabase/migrations/202612040001_office_visit_appointments.sql` | Four tables with RLS, read-only grants, and 11 server functions. Adds one value to each of two existing check constraints. Trigger that releases bookings on resolve. Adds a `scheduled` list to `staff_desk_queue`. |
| `Backend/supabase/tests/office_visit_appointments.sql` | 48-check PGlite suite, run by the existing `npm test` database project. |
| `Backend/scripts/verify-appointment-concurrency.mjs` | Real-PostgreSQL race checks. Refuses to run unless `CAS_ISOLATED_TEST=true` and the database URL is localhost. |
| `Frontend/src/lib/office-visits.ts` | Types, server function wrappers, date formatting and the `useOfficeVisit` hook. The hook refreshes on realtime changes, new inbox items and a 30-second poll. |
| `Frontend/src/components/visits/office-visit-card.tsx` | The office-visit card for students and staff, the staff request form and the "Add a time" form. |

**Changed**

| File | Change |
|---|---|
| `Frontend/src/components/tickets/ticket-detail-screen.tsx` | Mounts the card under the stage card, and reloads it after actions. Shows the "CAS staff asked" box for information requests only. |
| `Frontend/src/lib/tickets.ts`, `components/tickets/next-step.tsx` | Next-step text while a visit is open, for example "Your turn: Choose a time to visit the CAS office." Status labels unchanged. |
| `Frontend/src/components/tickets/ticket-thread.tsx` | Labels a `visit_request` message "Office visit requested". |
| `Frontend/src/lib/notifications.ts`, `src/app/notifications.tsx` | Inbox kind `office_visit`, labelled "Office visit". |
| `Frontend/src/lib/visits.ts`, `components/visits/desk-call-panel.tsx` | "Booked office visits" block with Check in and Open request. "Open request" also appears on calls and on open visits. Booked students are marked in the waiting line. |

No dependency, route, environment variable, API (Express) or deployment setting changed.

## 4. Validation

All of these ran on 2026-12-04.

| Check | Command (directory) | Result |
|---|---|---|
| Backend types | `npm run typecheck` (`Backend`) | Pass |
| Backend tests | `npx vitest run` (`Backend`) | 13 files, 306 tests passed |
| New SQL suite | Part of the `db` project above (`isolated SQL suites > office_visit_appointments.sql`) | 48 of 48 checks passed |
| Concurrency on real PostgreSQL | `CAS_ISOLATED_TEST=true CAS_ISOLATED_DATABASE_URL=postgres://postgres@127.0.0.1:54329/cas_local node scripts/verify-appointment-concurrency.mjs` (`Backend`) | All passed (see below) |
| Concurrency guard | The same command with a non-localhost URL | Refused, exit 2 |
| Frontend types | `npm run typecheck` (`Frontend`) | Pass |
| Frontend lint | `npm run lint` (`Frontend`) | Pass, no warnings |
| Android and web compile | `npx expo export --platform android --platform web --clear --output-dir <scratch>` (`Frontend`) | Both bundled. The output was checked to contain no local test URLs. |
| Browser journey | Playwright script against a local web export and local database (outside the repo) | 14 of 14 steps passed, no server errors or page errors |

**Concurrency results:**
- 20 simultaneous races for the last place: exactly one booking each time. The other student gets "That time is full", never a server error.
- A second booking waits on the lock and is then refused.
- Two simultaneous presses by one student make one booking.
- In races between a time change and a booking for the last place, exactly one wins. The loser keeps their original booking. In this run bookings won all 10 races; the winning-reschedule path is covered by the SQL suite.
- A cancelled place can be taken again.

**Browser journey steps (all passed):**
1. Student creates a request.
2. Staff request a visit and add two times.
3. Student sees the reason, what to bring, where to go and the times.
4. Student books with a double tap: one booking, and the confirmation stays after the toast.
5. Staff see the identical confirmation, compared by its accessible label.
6. A second student's stale screen is refused as full.
7. Cancelling keeps the request open, and "None of these times work" hands the request to staff.
8. The desk panel lists the booking.
9. The student checks in and is number 2, behind a walk-in already waiting.
10. "Call next" calls the walk-in first, then the booked student. "Open request" opens the linked request.
11. The student sees the call.
12. Staff resolve with the existing step and complete the desk visit.
13. The student sees Resolved with the visit kept as history.
14. No horizontal overflow at 390 px.

To reach the visit day, the script moved the booked time to the current time in the local database. Screenshots of every step are in `D:\Dave Files\Capstone 2\screenshots\office-visit-appointments\` (outside the repository).

## 5. Platforms exercised

| Platform | Exercised | How |
|---|---|---|
| Student, mobile web | Yes | Headless Google Chrome 158.0.8127.89 via Playwright 1.65.1, 390×844, touch, Android user agent. **This is mobile-browser emulation, not the native app.** |
| Staff, desktop web | Yes | Same browser, 1440×900 |
| Database rules | Yes | PGlite, the in-process Postgres used by `npm test`, and an embedded PostgreSQL 17.12 server on localhost |
| Supabase API | Partly | A local stand-in for Supabase's REST and auth services, written for this test. It runs each request under the caller's role and claims, so RLS applied. It is not real Supabase. |
| Android app | Compile only | The Android bundle compiled. It was not installed or run. |
| Not exercised | No | Native Android or iOS on a device or emulator, hosted or CLI Supabase, realtime updates (WebSockets were blocked, so screens updated by reload or poll), the Express API (disabled in the local build), push delivery, email |

No test wrote to the hosted database. The Preview website shares Production's database, so nothing was run against it.

## 6. Documentation changes

Historical findings and evaluation results were kept as written; changes are dated additions.

| File | Change |
|---|---|
| `PRD.md` | New FR-26 row; dated note on `Appointments.png`; new §14 with both decisions, the workflow and implementation status |
| `RULES.md` | Dated notes in §12 rule 7 and the reference table; new §14 with the assistant rule and 10 office-visit rules |
| `ARCHITECTURE.md` | Dated note under separation of concerns; new "Office-visit appointments — 2026-12-04" section |
| `DESIGN.md` | Dated notes on the `Appointments.png` row and known gap 6; new "Office-visit card — 2026-12-04" pattern section |
| `AGENTS.md` | One-sentence approved exception under the Base44 design boundary |
| `MEMORY.md` | New §23 with the decisions, the desk-order default and the testing boundary |
| `docs/MASTER_SYSTEM_DEVELOPMENT_ROADMAP.md`, `MASTER_SYSTEM_FEATURE_INVENTORY.md`, `MASTER_SYSTEM_FEATURE_INVENTORY_AND_ROADMAP.md`, `DEVELOPMENT_PROGRESS.md` | Dated notes: appointments decided and implemented locally; the chatbot is not retired |
| `docs/reviewer/WEB_FEATURE_GAP_ANALYSIS.md` | Update block at the top; C1 and C2 marked resolved; questions 1 and 2 answered. Findings unchanged. |

## 7. Demo script (about 6 minutes)

**Before the demo:**
- Apply the migration to the environment you will use. This needs approval for any hosted database.
- Use a staff account, two student accounts and two browser windows; a phone browser works for the student.
- Run the demo during office hours. Times must fall within office hours, and staff check-in works only on the day of the visit.

1. **Student:** create an advising request, for example a grade correction. Show it as Submitted.
2. **Staff:** open it and choose "Request an office visit".
   - Enter the reason, what to bring and where to go.
   - Under "Add a time", add two times later today, one with "1 student".
   - Select both times and press "Send to student".
   - Point out Action Required and "With the student".
   - Do the same on a request from the second student, offering the same two times. This must happen now: once a time is full, it is no longer offered.
3. **Second student:** open their request and leave it open.
4. **Student:** open the notice or the request. Show why, what to bring, where to go and the places left. Book the "1 student" time and wait for the toast to fade: the confirmation stays.
5. **Staff:** refresh the request. Show the same date, time, desk and location.
6. **Second student:** without refreshing, choose the "1 student" time and press "Book this time". The answer is "That time is full. Choose another time." If the screen has already updated, which can take up to 30 seconds, the time shows as full instead.
7. **Student:** optionally choose "Change time" and move to the other time, or cancel and show that the request stays open.
8. **Staff:** open Advising queue and show "Booked office visits". When the student arrives, press "Check in". The student joins the line behind anyone already waiting.
9. **Staff:** press "Call next", then "Open request" on the call. The linked concern opens.
10. **Staff:** "Start serving", write the outcome, press "Resolve with this response", then "Complete visit" on the desk panel.
11. **Student:** show Resolved, with the office visit kept as history.

## 8. CAS policy decisions to confirm

| Question | What the system does now |
|---|---|
| **Do scheduled students get priority over walk-ins?** | No. Check-in joins the line first come, first served by check-in time. No approved priority rule exists. A rule would be a small change to how the next student is chosen, plus a RULES §14 update. |
| Check-in window | Students: from 30 minutes before the start until the end. Staff: any time on the same office day. |
| Late arrivals and no-shows | No automatic handling. A booking not checked in stays Booked until staff cancel it or resolve the request. At the desk, the existing "No-show" cancels a called visit. |
| Reminders | None. The student is notified when a visit is requested, changed or cancelled, not before the visit. |
| Time length and capacity | Staff choose 15, 30, 45 or 60 minutes (server allows 10–120) and 1, 2, 3 or 5 students (server allows 1–20). Defaults: 30 minutes, 1 student. Overlapping times are allowed, including at the same desk. |
| Who may offer times | Any verified active office staff member or the super administrator, at any active desk. |
| "Where to go" text | No default; staff type it each time. CAS may want a standard text with the room number. |
| How far ahead | Up to 90 days, within office hours (weekdays 8:00–17:00, not 12:00–13:00, Asia/Manila). |

## 9. Outstanding issues

- **Hosted database:** the migration is not applied, so the Preview and Production websites do not have this feature. Applying it needs approval. The Preview website shares Production's database.
- **Deploy order:** apply the migration before deploying this frontend. A frontend deployed against a database without it shows "The office visit could not be loaded" on every request page, for students and staff. The standing auto-deploy after frontend changes must not be used for this change until the migration is applied.
- **No device test:** the student flow was checked in a mobile browser emulation only. The native app on a phone is untested.
- **Realtime not exercised:** the 30-second poll and inbox refresh are the fallback.
- **Staff side panel wording:** while a visit is booked but the student has not checked in, the existing "In-person visit" panel still reads "Digital only" and offers "Add to desk line". Pressing it is safe, because check-in reuses that desk visit, but the wording is misleading. Not changed, to keep this task's scope.
- **G-04 still open:** the assistant's knowledge base is provisional, so the closed-domain claim cannot yet be shown with CAS material.

## 10. Risks and rollback

- **Risks:**
  - The migration replaces two existing functions, `visit_json` and `staff_desk_queue`. Both keep their earlier fields and only add new ones.
  - It widens two check constraints.
  - Run the full migration chain on a disposable copy before any hosted apply.
- **Rollback before a hosted apply:** remove the five new files and revert the frontend changes listed in §3. Nothing is committed, so use targeted file reverts; a blanket checkout would also discard earlier sessions' uncommitted work.
- **Rollback after a hosted apply:** this needs a written down-migration. Drop the trigger and the new functions, restore the earlier `visit_json` and `staff_desk_queue` definitions, drop the four tables, then restore the two constraints. Restoring the constraints fails while `visit_request` messages or `office_visit` notifications exist, so decide whether to keep or delete them first.
