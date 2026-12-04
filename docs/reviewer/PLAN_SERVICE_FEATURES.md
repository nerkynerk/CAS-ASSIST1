# Plan: six service features (November 29, 2026)

**Status:** plan only. The owner chose the features. The hosted database changes below still need explicit approval, and nothing has been built yet.

| Order | Feature | Research problem | Database change |
|---|---|---|---|
| 1 | Messages on document requests | Repeated inquiries; communication | New table, functions, notification type |
| 2 | Remove the "Document follow-up" overlap (option 1) | Correct routing of advising work | One data update (deactivate a category) |
| 3 | "You're almost up" alert | No wait visibility; paper queues | One column, one setting, one trigger |
| 4 | Overdue flags for staff | Limited oversight; backlogs | One setting (thresholds) |
| 5 | Required-notice acknowledgement | Unverifiable announcements | One column, one table, functions |
| 6 | Confirm before closing | Oversight (resolution quality) | Two columns, one function |
| 7 | Office status banner | Repeated "is the office open" inquiries | None (reads existing settings and calendar) |

All database changes go into one new migration file. The owner runs it in the Supabase SQL Editor (as with O11), and I then verify read-only. Row-level security is never disabled.

## 1. Messages on document requests

- **Now:** a document request has a status and staff remarks only. To ask about it, a student has to file a "Document follow-up" advising request.
- **Change:**
  - New append-only table `document_request_messages`.
  - Functions `post_document_request_message`, callable by the student who owns the request and by authorized staff.
  - When staff set Action Required, their message is shown to the student.
  - New notification type `document_message`, delivered by push and in the inbox.
- **Access:** only the owning student and authorized CAS staff or administrators can read or write a request's messages.
- **UI:** a message thread on the student's document request and in the staff Document requests panel, reusing the advising thread component.
- **Checks:**
  - SQL tests: a student cannot read another student's thread; faculty cannot read any thread.
  - The thread works in the browser as the student and as staff.

## 2. Option 1: remove the overlap

- Set `advising_categories.is_active = false` for `document_request`. Existing tickets keep their category and stay readable.
- The new-request form and the AI category suggestion send document questions to Document requests.
- This runs only after feature 1 is live.

## 3. "You're almost up"

- **Trigger:** when an advising request leaves Submitted, the queue moves up. Each student whose request is now within the first **N** places (setting `queue_near_front_position`, default 3) gets one notification per request. A new column `near_front_notified_at` prevents repeats.
- **Message:** "You're number 2 in line for REQ-…". The app shows the estimated wait, labelled as an estimate. No countdown is promised.
- **Checks:** unit test of who is notified at each step; one live staff action with the test student.

## 4. Overdue flags (staff and administrators)

- **How it works:**
  - It is computed from existing timestamps in office hours (`cas_office_minutes`), so there are no new records.
  - **Amber** after the first threshold, **red** after the second. They show on the advising queue rows and as an "Overdue" count on the staff and admin dashboards.
  - Applies to Submitted and Under Evaluation.
  - Action Required is waiting on the student, so it is never flagged.
- **Thresholds:** setting `ticket_aging_thresholds`. Proposed defaults: amber after 1 office day (8 office hours), red after 3 office days. **Owner to confirm or change.**

## 5. Required-notice acknowledgement

- **Data:**
  - New column `announcements.requires_acknowledgement`.
  - New table `announcement_acknowledgements` (one row per student and notice).
  - New function `acknowledge_announcement`.
  - New staff count `announcement_acknowledgement_summary`, giving confirmed versus audience size.
- **UI:**
  - A "Requires acknowledgement" switch when publishing.
  - A "Got it" button on the notice for students.
  - "120 of 450 students confirmed" for staff.
- **Access:** students write only their own acknowledgement; staff see counts, not a public list.

## 6. Confirm before closing

- **When:** after Resolved, the student sees "This solved it" or "I still need help".
- **Data:** new columns `student_outcome` (`solved` or `needs_help`) and `student_outcome_at`, set through function `record_ticket_outcome`. The student can answer once per resolution.
- **"I still need help":** **owner to choose.**
  - (a) Reopens the request to Under Evaluation, within 7 days of resolution, with the student's note. The four states are kept.
  - (b) Starts a new linked request.
- **Dashboard:** "Confirmed solved: X% of answered" on the staff and admin dashboards, computed from real answers only.

## 7. Office status banner

- **Where:** student Home and Services show "CAS office open, closes 5:00 PM", "Closed, opens Monday 8:00 AM" or "Closed today: holiday (title)".
- **Sources:**
  - The existing `office_hours` setting, which is the queue model's working hours.
  - Holiday entries in the academic calendar.
- **Caveat:** the stored hours (weekdays 8:00–17:00, 12:00–13:00 break) are a configured default. **Owner to confirm they are the real CAS hours** before students see them.

## Risks

- Every feature adds hosted schema, so the migration needs the owner's approval and a run by the owner.
- Reopening a request (6a) changes an existing lifecycle rule and needs an explicit decision.
- Office hours and aging thresholds are institutional policy and need the owner to confirm them.
- Notifications must not reveal private details: messages show the request reference, not its content.

## Verification for every feature

- Typecheck, lint, backend tests and new SQL tests.
- A browser check as the test student and as staff.
- Deployed to the test website, and a preview APK built (standing approval).
- A change report in `docs/reviewer/`.
