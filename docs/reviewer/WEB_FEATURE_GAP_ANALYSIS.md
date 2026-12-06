# Web feature gap analysis

**Date:** 2026-12-04
**Code audited:** branch `feat/ui-ux-ticket-workflow`, commit `c0e48f3` (clean working tree), and the test website https://cas-assist-test.vercel.app.
**Type:** audit only. No application code, dependency, database or deployment setting was changed.
**Scope:** the web application (desktop and phone browsers) for students, faculty, CAS office staff and the two administrators. Native-only behaviour (APK, device push) is mentioned only where it affects web users.

> **Update 2026-12-04 (after this audit):** the owner settled two of the scope questions below. The findings are kept as audited; read them with these decisions.
> - **C2 resolved:** the closed-domain AI assistant and its "Ask CAS staff" escalation stay. G-04 (provisional, non-CAS knowledge) is unchanged and still open.
> - **C1 resolved, G-06 addressed in a narrow form:** appointment scheduling is included as office visits booked from an existing advising request. Implemented on branch `feat/office-visit-appointments` and tested on isolated local databases; not applied to the hosted database or deployed. See `docs/reviewer/OFFICE_VISIT_APPOINTMENTS.md`.

> **Update 2026-12-06:** later work changed the status of several gaps.
> - **Implemented and tested locally:** not applied to the hosted database or deployed (migrations `202612040002` and `202612040003`). Report: `docs/reviewer/DEFENSE_READINESS_2026-12-06.md`.
>   - **G-01:** Admin1 class-roster import, with preview and Admin1-only apply.
>   - **G-02:** analytics reads the fields the database returns.
>   - **G-08:** estimate accuracy is stored and reported.
>   - **G-18:** the evaluation instrument and scoring script are ready. No responses have been collected.
> - **G-03 is still Partial.** Done: all-time figures are labelled "since the start", the queue figures for the chosen period are in office hours, and the busiest times are shown. Not done: a per-category view.
> - **G-04 and G-17 now have owner procedures, and no code was needed:** `docs/runbooks/CAS_KNOWLEDGE_INTAKE.md` and `docs/runbooks/TEST_ENVIRONMENT_RUNBOOK.md`. Both stay open until the owner acts.
> - **G-05 is deferred.** In-app personnel invitations touch account creation and the sign-in boundary. The interim route (a Dashboard account, then an Admin1 role change under Accounts) is covered by the database tests but untried on a hosted project.

## How to read this report

**Status**

| Status | Meaning |
|---|---|
| Implemented | Works from the visible action to the saved result to the person who acts next. |
| Partial | Exists, but part of the requirement or journey is missing or unreliable. |
| Missing | Expected behaviour is identified, and the places where it would live were inspected and contain nothing. |
| Broken | Evidence shows it produces a wrong result. |
| Unverified | Depends on hosted configuration, credentials, documents or runtime behaviour this audit could not check. |

**Basis for each gap**

| Basis | Meaning |
|---|---|
| Documented | A research objective, PRD requirement or the current specification calls for it. |
| Workflow | A user cannot complete, recover from or verify an existing task without it. |
| Suggested | Could improve the product; needs stakeholder validation first. |

**Evidence labels**

| Label | Source of the evidence |
|---|---|
| [S] | Source code read for this audit. |
| [T] | Backend test suite run for this audit: `npx vitest run` in `Backend/`. It applies every migration to a throwaway local PGlite database and runs 22 SQL suites plus the route tests. Result: 13 files, 305 of 305 tests passed. |
| [L] | Live check run for this audit on the test website, view only, signed in as the test student and the test staff member at 1440 px. It recorded no write requests, no failed API responses and no page errors. |
| [M] | Mocked-backend browser checks run earlier on 2026-12-04, recorded in `docs/reviewer/UI_UX_TICKET_WORKFLOW.md` §7. |
| [D] | An earlier dated report. It was not re-run for this audit. |

Runtime observations ([T], [L], [M]) are kept separate from source findings ([S]) throughout.

---

## 1. The five highest-priority findings

### 1. No one can enter class assignments or class rosters in the app, so faculty room changes reach nobody (G-01, Missing)

- **What the user is trying to do:** a faculty member moves a class to another room so that the students in that class, and only they, are told. This is research objective 3 (paper Ch. 1, p. 16) and PRD FR-13, FR-14 and FR-23 (P0).
- **Where it stops:**
  - **The change itself works.** Room changes are limited to the faculty member's own classes, and only students enrolled in that class are notified: `Backend/supabase/migrations/202611280003_classes_and_rooms.sql:228` (`publish_room_change`) and `:313` (`notify_room_change`).
  - **The data it needs cannot be entered.** Both steps depend on `faculty_assignments` (who teaches which class) and `student_enrollments` (who is in it). No screen, API route or database function lets anyone create those rows.
    - The tables have read policies only: `202607280001_research_compliance.sql:684` and `:688`, and `202611280003_classes_and_rooms.sql:145`.
    - The only writer is the service-role seed script: `Backend/scripts/seed-test-environment.mjs:99` and `:114`.
    - Management has no classes tab: `Frontend/src/app/admin.tsx:23`.
    - The registrar roster CSV has a block but no subjects or sections: `Backend/src/services/roster-csv.ts:9`.
  - **What faculty and students see:**
    - A faculty member without seeded data sees "No assigned classes. Your teaching load is assigned by the CAS office" (`Frontend/src/components/dashboard/faculty-dashboard.tsx:207`), but the CAS office has no screen to do that.
    - A room change on a class with no enrollments tells nobody (`Frontend/src/components/classes/room-change-form.tsx:109`).
    - Students' Class schedule screen stays empty.
- **Smallest change:** an Admin1 "Class rosters" import that reuses the Student Registry pipeline (upload, preview with problems, confirm, audit).
  - **File format:** one CSV row per student per class, with term, subject code and title, section, block, faculty institutional email, days, start and end times, room, and student number.
  - **Confirm step:** upserts the teaching assignment and the enrollment, and ends enrollments missing from a re-import.
  - **Not acceptable:** deriving class membership from the block alone. Specification §14.1 forbids it, and irregular students, the main users of advising, take classes outside their block.

### 2. The assistant answers only from provisional general guidance, not from approved CAS sources (G-04, Partial)

- **What the user is trying to do:** a student asks a routine question and gets an answer grounded in the CAS handbook, memos or procedures. This is research objective 4 and PRD FR-10 (P0) and FR-20.
- **Where it becomes unreliable:**
  - **Everything else works:**
    - Retrieval, source display, the "not confirmed" warning, abstention, feedback and escalation all work (`Backend/src/routes/ai.ts:53`, `:107`, `:132`).
    - Escalation creates a real request in the same staff queue, with the question and the reply attached (`202611280001_ticket_workflow.sql:696`).
  - **The knowledge is not CAS material:**
    - All 35 seeded documents are "provisional reference" written "while the official CAS handbook is unavailable" (`Backend/supabase/migrations/202611280010_provisional_knowledge_seed.sql:1`).
    - The assistant serves both provisional and approved documents (`Backend/src/rag/knowledge-store.ts:92`).
    - Students are told honestly: "General guidance, not yet confirmed by the CAS office" (`Frontend/src/app/chatbot.tsx:86`).
  - **Consequence:** a closed-domain assistant built on CAS sources cannot yet be demonstrated.
  - **Unverified:** whether any document has since been approved on the hosted database. There is no administrator test account, and the analytics figure meant to show this is G-02.
- **Documents conflict:** the current specification retires the standalone chatbot (§3 items 1–3, §23; conflict C2 in section 9). The team must decide which version it is defending before investing more here.
- **Smallest change:** no code.
  - Obtain the handbook pages, memos and procedures from the CAS office.
  - Enter them through Management → AI knowledge base as drafts and have an authorized person approve them.
  - Re-run the existing retrieval evaluation (`npm run evaluate:rag` in `Backend/`).
  - If the adviser confirms that the assistant is retired, the paper's objective 4 changes and this finding closes as a documentation change.

### 3. System analytics shows four figures that are always zero, and its headline numbers cannot be reconciled with the staff dashboard (G-02 Broken, G-03 Partial)

- **What the user is trying to do:** an administrator answers questions such as "how fast do we resolve requests?", "is the assistant helping?" and "what does the knowledge base hold?". The figures must come from real records (AGENTS.md §5.7, PRD FR-18).
- **Where it fails:**
  - **Always zero (Broken):** the screen reads fields that the current database function no longer returns, and its `number()` helper turns a missing field into 0 (`Frontend/src/components/analytics/system-analytics-screen.tsx:82`).

    | Screen figure | Where the screen reads it | What the database returns instead (`202611280006_knowledge_base.sql`) |
    |---|---|---|
    | "% average confidence" | `system-analytics-screen.tsx:323` (`aiHelpdesk.averageConfidence`) | no such field; it has `answerRate`, `feedbackRate`, `confirmedHelpful` (`:295`–`:312`) |
    | "Active schedules" | `:382` (`academics.schedules`) | `academics.rooms` (`:328`–`:334`) |
    | "Verified sources" | `:384` (`knowledge.verifiedDocuments`) | `knowledge.approved` (`:337`–`:344`) |
    | "Knowledge chunks" | `:385` (`knowledge.knowledgeChunks`) | no such field |

    Migration `202611280006` is applied on the hosted database ([D] roadmap owner action O1), so the hosted screen is affected. This was not seen in a browser, because there is no administrator test account.
  - **Cannot be reconciled (Partial):**
    - The "Reporting period" chips (7, 30, 90 days) only change the "new in period" counts (`system-analytics-screen.tsx:301`).
    - "Advising requests resolved" and its "Average" are all-time figures (`202611280006_knowledge_base.sql:260`–`:261`). The average is wall-clock time, including nights, weekends and time spent waiting on the student.
    - The staff dashboard's "Typical review time" uses office minutes over 30 days and excludes time waiting on the student (`202611280007_queue_model.sql:89`–`:102`; `Frontend/src/components/dashboard/staff-dashboard.tsx:224`–`:229`).
    - Two "how long does it take" numbers therefore disagree, with nothing on screen explaining why.
  - **Not shown:** peak arrival hours are computed (`202611280007_queue_model.sql:123`) but no screen displays them, and FR-18 asks for peak periods.
- **What already reconciles:** stage counts. The analytics screen, the queue tabs and the office summary all count `state = 'active'` requests by status.
- **Smallest change:**
  - Read the fields the database returns, or remove the four figures.
  - Mark the all-time figures "since the start" (or apply the period).
  - Show the office-time figures from the existing queue summary next to the stage counts.
  - Add a short peak-hours list from the existing `arrivalsByHour` data.

### 4. Faculty and staff accounts cannot be created in the app, and no Admin2 or faculty test account exists (G-05, Missing)

- **What the user is trying to do:**
  - Admin1, the only person allowed to create accounts, onboards a new faculty member or office clerk.
  - For the defense, the team shows Admin2 being refused a provisioning action.
- **Where it stops:**
  - **Public sign-up is closed** ([D] `docs/reviewer/IN_PERSON_CALL_NEXT.md:83`, verified 2026-12-03).
  - **Invitations cover students only:** registry invitations require a registrar roster row (`Backend/src/routes/admin-registry.ts:260`).
  - **No route creates or invites personnel:** the authority rules define `create_account`, `invite_account` and `recover_account` (`Backend/src/middleware/admin-authority.ts:116`–`:128`), but no route uses them. The account routes cover access changes, approve, decline, role change and delete only (`Backend/src/routes/admin-accounts.ts:76`–`:167`).
  - **Dashboard only:** a new faculty or staff identity can only be made in the Supabase Dashboard. Specification §43 (line 3106) requires that routine onboarding not need the Dashboard. Whether a Dashboard-created user then appears in Accounts for Admin1 to approve is Unverified.
  - **Test accounts:** `Backend/.env.test-users` has a student and a staff login only. No document shows an Admin2 (delegated authority) on the hosted database.
  - **Consequence:** the faculty journey and the Admin2 restrictions cannot be demonstrated live.
- **What does work:** Admin1/Admin2 separation is enforced in the backend and in the database ([T] `admin-authority.test.ts`, `admin_authority.sql`, `student_registry.sql`).
- **Smallest change:**
  - **Before the defense (operator task, no code):** create one synthetic faculty account and one Admin2 account through the documented Dashboard route and Admin1 approval, and record the procedure.
  - **Later:** an Admin1-only "Invite faculty or staff" action that reuses the invitation service, with the role set by Admin1 and audited.

### 5. Appointments do not exist, and the project documents disagree on whether they should (G-06, Missing, decision needed)

*Update 2026-12-04:* decided and built in a narrow form (request-linked office visits); see the note at the top of this report. The finding below describes the code as audited.

- **What the user is trying to do:**
  - A student finds a free advising or consultation slot, books it and sees the confirmed booking.
  - Staff and faculty manage availability, cancellations and rescheduling.
- **Where it stops:**
  - **Nothing exists:** no table, route or screen, only a comment that appointments "join when they ship (Phase 7)" (`Frontend/src/components/services/services-screen.tsx:19`). Searches for "appointment", "booking" and "time slot" in `Frontend/src`, `Backend/src` and the migrations found nothing else.
  - **Excluded by:**
    - the research paper (the word does not appear in it);
    - `PRD.md:196`;
    - `RULES.md:159`;
    - `AGENTS.md:359`.
  - **Required by:**
    - specification §2.2 (line 85), §19.2, §27 and §42 (line 3086);
    - the brief for this audit.
- **Smallest change:**
  - **First:** a scope decision with the adviser (question 1 in section 7). This decides whether "Missing" is a gap or an accepted limitation.
  - **If appointments are required:** keep them minimal.
    - Office staff define availability windows that become slots.
    - A student books one slot linked to an open advising request.
    - A unique constraint on the slot prevents double booking.
    - Cancel and reschedule free the slot.
    - Notifications reuse the existing outbox.
  - **If not:** say so in Chapter 1's limitations and remove the claim from the project description.

---

## 2. Coverage by requirement and journey

Working features are included, so the team knows what it can already demonstrate.

| # | Requirement or journey | Roles | Status | Evidence |
|---|---|---|---|---|
| 1 | Institutional sign-in and verified CAS access (FR-01; objective 1) | All | Implemented | [S] every ticket function checks `has_active_cas_access()` (`202611280001_ticket_workflow.sql:409`). [D] public sign-up closed 2026-12-03. [L] test student and staff sign in. |
| 2 | Role separation on web (FR-02) | All | Implemented | [L] student sent home from `/admin` and `/analytics`. Staff sent home from `/tickets`, `/documents`, `/classes` and `/analytics`, and shown "Access restricted" on `/chatbot`; `/admin?tab=users` falls back to the Advising queue. [T] `authorization.test.ts` and the SQL suites. [S] `components/role-guard.tsx:22`, `cas_internal.require_ticket_staff()` (`202611280001:345`). |
| 3 | Archived accounts are read-only (FR-03) | Student | Implemented | [S] create and reply need active access (`202611280001:409`, `:484`); the assistant uses `requireActive` (`app/chatbot.tsx:430`). [T] `account_lifecycle.sql`. |
| 4 | Profile with verified program, year and block (FR-04) | Student | Partial | [S] locked registrar record in Profile. No backlog indicator; no data source for one (question 4). |
| 5 | Submit an advising request, get a reference, find it again (FR-05, FR-22) | Student | Implemented | [S] duplicate-safe `create_advising_ticket` (`202611280001:400`). [M] a double click creates one request. [L] My requests lists the test student's open request. |
| 6 | Stage, who acts next and timeline (FR-08) | Student, staff | Implemented | [S] `nextStep()` (`Frontend/src/lib/tickets.ts:55`); append-only status history (`202611280001:178`–`:207`). [M]. |
| 7 | Action Required reply on the same request (FR-19) | Student, staff | Implemented | [S] `request_ticket_information` (`:457`); the student's reply returns the request to Under Evaluation (`:478`). The student is notified (`202611280002_notifications.sql:104`), and so is the assignee (`:131`). [T] `ticket_workflow.sql`. |
| 8 | Supporting files (FR-06) | Student, staff | Implemented; hosted upload Unverified | [S] `can_access_ticket_files` (`202611280008_ticket_attachments.sql:22`), private storage policies (`202611280009`). [T] `ticket_attachments.sql`. Not tried on the hosted site (view only). |
| 9 | Staff find, filter, assign, flag, note and recategorize (FR-07, FR-24) | Staff | Implemented | [S] `staff_ticket_queue` (`:579`), `assign_advising_ticket` (`:538`), staff-only notes (`:336`). [L] Advising queue loads. |
| 10 | Resolution, student confirms or reopens within 7 days | Student, staff | Implemented | [S] `resolve_advising_ticket` (`:522`), `record_ticket_outcome` (`202611290002_service_features.sql:321`). |
| 11 | Audit history of protected actions (FR-09) | Admin | Implemented | [S] status and routing history; append-only `audit_events` (`202611280004_documents_and_audit.sql:12`). |
| 12 | Overdue flags for staff | Staff | Partial | [S] Submitted and Under Evaluation only (`202611290002:229`). See G-10. |
| 13 | Queue estimate with "estimate" and "not enough data" states (FR-17; objective 5) | Student | Implemented | [S] Little's Law and triangular model, at least 5 samples (`Backend/src/services/queue-model.ts:18`, `:82`, `:106`). [L] `/api/queue/estimate` returned 200 ("available"). [T] `queue-model.test.ts`. |
| 14 | Estimate accuracy and queue analysis (objective 5; spec §28) | Admin, researchers | Missing | See G-08. |
| 15 | In-person desk line with Call next | Staff, student | Implemented (staff-initiated) | [S] `202612030002_in_person_visits.sql:111`, `:137`, `:261`. [T] `in_person_visits.sql`. [D] migration applied 2026-12-03. |
| 16 | Students join a service queue themselves (spec §19.3) | Student | Missing | See G-07. |
| 17 | Appointments (spec §19.2, §27; audit brief) | Student, staff, faculty | Missing | See G-06. |
| 18 | Answers grounded in approved CAS sources (FR-10, FR-20; objective 4) | Student | Partial | See G-04. |
| 19 | Answer feedback and escalation into the staff queue (FR-11, FR-12) | Student, staff | Implemented | [S] `routes/ai.ts:107`, `:132`; the request is created with origin `ai_escalation` in the same pipeline (`202611280001:696`). [M] one escalation per double click. |
| 20 | Faculty room change, own classes only, enrolled students only (FR-13, FR-14; objective 3) | Faculty, student | Implemented in code; Unverified on hosted | [S] `202611280003:228`, `:313`. [T] `classes_and_rooms.sql`. No faculty test account. |
| 21 | Class assignments and class rosters (FR-23; spec §14.1, §22.3) | Admin, faculty, student | Missing | See G-01. |
| 22 | Class cancellation, time change, class messages (objective 3 "schedule modifications"; spec §20.2, §20.4) | Faculty | Partial | See G-09. |
| 23 | Official announcements: role audience, schedule, expiry, pin, withdraw, acknowledgement, notification (FR-15) | Staff, all readers | Implemented | [S] read policy (`202607280001:786`), expiry filter (`app/explore.tsx:196`–`:200`), notification (`202612010001_announcement_notifications.sql:27`). [L] Announcements (staff) and Updates (student) load. |
| 24 | Academic calendar (FR-16) | All | Implemented | [L] `/calendar` loads for both roles. |
| 25 | Inbox with read state; push (FR-21) | All | Implemented; web push Unverified | [S] `user_notifications` (`202611280002:13`). [L] Inbox loads. [D] Android push recorded as sent. See G-13. |
| 26 | Document requests (owner-approved, spec §19.4) | Student, staff | Implemented | [S] `202611280004`, `202611290002:20`, `:121`. [L] both screens load. |
| 27 | Student Registry, invitations, Admin1 approval (spec §8–13) | Admin1 | Implemented; real email Unverified | [T] `student_registry.sql`, `student_invitations.sql`, `registry_lifecycle.sql`. See G-14. |
| 28 | Admin1/Admin2 separation (RULES §13) | Admins | Implemented locally; Unverified on hosted | [S] `admin-authority.ts:116`–`:127`; registry writes need `manage_registry` (`admin-registry.ts:89`, `:262`). [T]. No hosted Admin2 (G-05). |
| 29 | Create faculty and staff accounts | Admin1 | Missing | See G-05. |
| 30 | Account lifecycle: read-only, revoke, restore, delete | Admins | Implemented | [S] `admin-accounts.ts:76`–`:167`. [T] `admin-accounts.test.ts`, `account_access_governance.sql`. |
| 31 | Account recovery by an administrator | Admins | Missing (self-service password reset exists) | See G-12. |
| 32 | Reports: requests by stage | Admin, staff | Implemented | [S] same `state = 'active'` count in analytics (`202611280006:251`) and the queue (`staff-queue-panel.tsx:83`). |
| 33 | Reports: resolution, assistant and knowledge figures; peak periods (FR-18) | Admin | Broken / Partial | See G-02 and G-03. |
| 34 | ISO/IEC 25010 evaluation (objective 6; paper §3.12) | Researchers | Missing | No instrument or results in the repository. |

---

## 3. Journey results

**Student requests: complete.**
- **What works:**
  - The student submits once (duplicate-safe), gets a toast and a REQ reference, and finds the request in My requests.
  - Every row and the request page show the stage in words and who acts next.
  - When staff ask for information, the request turns to "Your turn". The reply is posted on the same request and returns it to Under Evaluation, and the page then shows "With CAS staff".
  - The resolution message appears on the request.
- **Gaps:** students get no reminder for an unanswered Action Required (G-10).

**Staff processing: complete, with one weak spot.**
- **What works:**
  - Staff search and filter the queue, see who acts next, assign, flag, write private notes, ask for information and resolve.
  - Every transition is checked on the server and recorded.
- **Where a request can stall:**
  - **Waiting on a student:** an Action Required request has no age flag (G-10).
  - **Assignee gone:** a request assigned to a revoked or absent staff member still shows "Staff to act" under All open, but the student's reply alerts only that assignee (G-11).
- **Not available:** staff cannot see whether the student read an update; only the student's later actions show it.

**Appointments and queues: queues partial, appointments missing.**
- **What works:**
  - The digital queue estimate works, with explicit "estimate" and "not enough history" states.
  - The in-person desk line works once staff add a request to it.
- **Gaps:**
  - Students cannot join a line themselves (G-07).
  - Appointments do not exist (G-06).
  - Estimate accuracy is never measured (G-08).

**AI helpdesk and escalation: mechanism complete, content provisional.**
- **Routine question:** answered with its source titles and versions, marked "not yet confirmed by the CAS office" when provisional.
- **Unanswerable question:** the reply says the assistant cannot answer, or that only staff can decide, and offers "Ask CAS staff".
- **Escalation:** creates a real request in the staff queue. The student finds the staff reply in My requests, and the conversation itself is not kept after a refresh.
- **Gap:** the sources are not CAS-approved (G-04).

**Faculty and announcements.**
- **Room changes:** correctly restricted in code, but cannot be used outside seeded data (G-01).
- **Announcements:** publishing works end to end for staff. Students find current notices later under Updates, and expired ones are hidden by the database read policy.
- **Not available:** faculty cannot post class messages or cancel a class (G-09).

**Administration.**
- **What works:**
  - The Admin1-only rules (registry, invitations, approval, role change, delete) are enforced in the backend and the database.
  - Admin2 sees Registry read-only.
- **Gaps:**
  - Personnel accounts and administrator-assisted recovery are missing (G-05, G-12).
  - The semester access gate is not applied (G-15).

**Reporting.**
- **Answerable today:**
  - How many requests are in each stage, and how many are overdue.
  - The typical wait before a request is opened, and the typical review time, in office time.
  - How many questions the assistant got and how many were escalated.
- **Not answerable:** which categories are growing, how work is spread across staff, and when the peak hours are.
- **Wrong:** four figures always show zero (G-02).

**First use, empty data, failures, refresh, wrong role.**
- **Empty and failed screens** show empty states, or a notice with Retry ([M], 27 screenshots).
- **Submit forms** keep the entered text after a failed submit and focus the first field to fix ([M]).
- **After a refresh,** requests and their state come back; an open conversation with the assistant does not.
- **Wrong role:** direct addresses are redirected or refused ([L]), and the server and database refuse the actions ([T]).
- **Faculty and administrators** were not exercised at runtime (no test accounts).

---

## 4. Prioritized findings

Priority: **P0** blocks the end-to-end demonstration of a research objective, or shows wrong data. **P1** is a documented requirement that is incomplete, or missing research evidence. **P2** is workflow reliability. **P3** is a suggested enhancement.

| ID | Priority | Roles | Gap | Status | Basis | Evidence | User impact | Recommended fix |
|---|---|---|---|---|---|---|---|---|
| G-01 | P0 | Admin, faculty, student | Class assignments and class rosters cannot be entered | Missing | Documented (FR-23 P0, spec §14.1, §22.3) and workflow | `admin.tsx:23`; read-only policies `202607280001:684`, `:688`; only writer `seed-test-environment.mjs:99`, `:114`; `faculty-dashboard.tsx:207` | Faculty have no classes; room changes notify nobody; students' schedules are empty | Admin1 class-roster CSV import reusing the registry preview/confirm/audit pattern |
| G-02 | P0 | Admin | Four analytics figures always show 0 | Broken | Documented (AGENTS.md §5.7, FR-18) | `system-analytics-screen.tsx:82`, `:323`, `:382`, `:384`, `:385` vs `202611280006:295`–`:344` | Misleading figures in front of panelists | Read the returned fields (`answerRate`, `academics.rooms`, `knowledge.approved`, `knowledge.provisional`) or remove the figures; type the snapshot |
| G-03 | P1 | Admin, staff | Headline figures ignore the period, use wall-clock time and disagree with the staff dashboard; peak hours computed but not shown; no category or workload view | Partial | Documented (FR-18; spec §21.7, §22.6) | `system-analytics-screen.tsx:301`, `:321`; `202611280006:260`–`:261`; `202611280007:89`–`:102`, `:123`; `staff-dashboard.tsx:224`–`:229` | Figures cannot be reconciled or explained | Label the scope, show office-time figures, list peak hours, add a per-category count from the existing `category` filter |
| G-04 | P0 | Student | Assistant grounded only in provisional, non-CAS documents | Partial | Documented (objective 4, FR-10 P0, FR-20) | `202611280010:1`; `knowledge-store.ts:92`; `chatbot.tsx:86` | The closed-domain claim cannot be demonstrated | Load and approve CAS documents through the existing knowledge admin; re-run `evaluate:rag`. Decide first (C2) |
| G-05 | P1 | Admin1, admin2, faculty | No in-app creation of faculty or staff accounts; no hosted Admin2 or faculty test account | Missing | Workflow; Documented (spec §43, line 3106) | `admin-authority.ts:116`–`:128` (actions unused); `admin-accounts.ts:76`–`:167`; sign-up closed ([D] `IN_PERSON_CALL_NEXT.md:83`) | New staff need the Supabase Dashboard; faculty and Admin2 journeys cannot be shown | Before the defense: create synthetic faculty and Admin2 accounts. Later: Admin1 "Invite faculty or staff" |
| G-06 | P1 (decision) | Student, staff, faculty | Appointments | Missing | Documented in spec §19.2, §27 and the audit brief; excluded by the paper, `PRD.md:196`, `RULES.md:159`, `AGENTS.md:359` | `services-screen.tsx:19`; repository-wide search found nothing | Students cannot book; panel may ask about the conflict | Decide scope first; if required, minimal slot booking with a unique slot constraint |
| G-07 | P2 | Student | Students cannot join the desk line themselves | Missing | Documented (spec §19.3, §28) | `202612030002:111` (staff-only queueing) | Walk-in students depend on staff adding them | If CAS confirms walk-in demand, a student "Join the line" for an open request, using the same function with a student guard |
| G-08 | P1 | Admin, researchers | Estimate accuracy never measured | Missing | Documented (spec §28 "estimation error"); research evidence for objective 5 | `routes/queue.ts:13`–`:23` returns estimates without storing them; no table found | Chapter 4 cannot report how good the estimates are | Store the predicted start time at submission; compare with the first Under Evaluation time in `ticket_status_history`; report mean absolute error |
| G-09 | P2 | Faculty, student | Faculty can only change rooms: no class cancellation, time change or class message | Partial | Documented (objective 3 "schedule modifications"; spec §20.2, §20.4) | `202611280003:228` (kinds `temporary`, `permanent` only) | Cancelled classes still go through scattered channels | Add a "class cancelled" kind using the same cohort notification, after CAS confirms |
| G-10 | P2 | Staff, student | No age flag or reminder for Action Required | Partial | Workflow; policy undefined (`RULES.md` §4) | `202611290002:229` | Requests waiting on students can sit indefinitely | After CAS sets a policy: an aging flag and one reminder |
| G-11 | P3 | Staff | A student's reply alerts only the assignee | Partial | Workflow | `202611280002_notifications.sql:131` | If the assignee is revoked or away, nobody is alerted (the queue still shows it) | Mark requests whose assignee is inactive in the queue, or clear the assignment when access is revoked |
| G-12 | P2 | Admins | Administrator-assisted account recovery | Missing (self-service reset exists) | Documented (spec §22.2) | `recover_account` defined at `admin-authority.ts:128`, never used | A locked-out user depends on the Dashboard | Later; agree the recovery policy first |
| G-13 | P2 | All on web | Web push not configured on the test backend | Unverified | Documented (spec §29) | [D] VAPID keys listed as optional and unset (`IN_PERSON_CALL_NEXT.md:102`) | Browser users rely on the in-app inbox and bell | Set VAPID keys on the test backend (environment change, needs approval) |
| G-14 | P2 | Students being invited | Invitations go to a demo inbox, not real mailboxes | Unverified (blocked on owner actions O4, O6) | Documented (spec §11) | [D] `IN_PERSON_CALL_NEXT.md:84`–`:87` | Real onboarding cannot be shown | Choose a sender (question 8) |
| G-15 | P2 (decision) | Student, Admin1 | Semester access gate not applied | Unverified / pending owner action O8 | Documented (spec §14) | [D] roadmap O8; `202611280015_semester_access_gate.sql` | Students not enrolled this term keep access until revoked by hand | Approve and apply, or record the decision |
| G-16 | P3 | Staff, faculty | Announcements target roles only, not programs, years or blocks | Partial | Suggested (spec §21.6, §20.4) | `202607280001:793` (`audience_roles`) | Notices for one program reach every student | Later, after the class-roster data (G-01) exists |
| G-17 | P1 | Everyone | Hosted test site writes to the same Supabase project as Production | Risk | Documented (`RULES.md` §8: isolated resources, no real records in demos) | [D] `IN_PERSON_CALL_NEXT.md:99`; roadmap O9 note | Demo and evaluation records mix with real data | Use clearly synthetic accounts and records, or a separate Supabase project for the defense and the evaluation |
| G-18 | P1 | Researchers | No ISO/IEC 25010 evaluation instrument or results | Missing | Documented (objective 6; paper §3.12, pp. 92–94) | No results in `docs/` or `Backend/knowledge/evaluation/` | Objective 6 cannot be reported | Not a web feature; schedule the evaluation after the demo journeys pass |

---

## 5. Acceptance criteria for high-priority fixes

Each criterion is an observable outcome, checked with synthetic accounts and records.

**G-01 Class rosters**
1. Admin1 uploads a class-roster CSV with one valid class and one row naming an unknown faculty email. The preview shows one class ready and one row refused, with the reason. Nothing is saved before Confirm.
2. After Confirm, the synthetic faculty member sees the class under "All my classes", and the enrolled synthetic student sees it in Class schedule.
3. The faculty member moves the class to another verified room. The confirmation says "1 enrolled student was notified". The enrolled student sees the change in Inbox and on Home. A second synthetic student in the same block who is not on the class roster receives nothing.
4. Admin2 opens the same import screen and sees it read-only. A direct API call as Admin2 is refused (403).
5. Re-importing the same file creates no duplicate classes or enrollments.

**G-02 and G-03 Analytics**
1. With seeded synthetic data, no figure on System analytics shows 0 when the underlying table has rows. Each assistant and knowledge figure matches a count taken with a read-only SQL query.
2. Every figure says whether it covers the selected period or all time.
3. Advising stage counts equal the Advising queue tab counts at the same moment.
4. The review time on System analytics and on the staff dashboard is the same office-time figure, or the two are labeled so the difference is explained on screen.
5. Peak hours list the three busiest weekday-hour slots in the period.

**G-04 Approved knowledge**
1. At least the advising, prerequisite, overload and office-hours topics come from documents marked approved, with the source title, version and approval date shown under the answer.
2. A question outside the approved documents gets "cannot answer" plus "Ask CAS staff", not invented policy.
3. A prerequisite-waiver question gets "only authorized CAS staff can decide" plus escalation.
4. The escalated request appears in the staff queue marked as coming from the assistant.

**G-05 Personnel accounts (before the defense)**
1. A synthetic faculty account signs in and sees the faculty Overview.
2. A synthetic Admin2 signs in. Uploading a roster, inviting a student, approving an account or changing a role is refused on screen and with 403 from the API. Admin1 completes the same actions.
3. The written procedure for creating personnel accounts is stored with the reviewer reports.

**G-06 Appointments (only if approved)**
1. A student books a free slot and sees it as Booked on their request.
2. A second student trying the same slot at the same moment is refused, and only one booking exists.
3. Cancelling frees the slot for others. Both student and staff see the cancellation.

**G-08 Estimate accuracy**
1. For every request opened in the period, the analytics page shows the predicted and the actual wait before opening, and their mean absolute error in office minutes, with the sample size.

---

## 6. Implementation sequence

**Blocks an end-to-end capstone demonstration (do first, in this order)**
1. **Scope decisions (no code):**
   - appointments (G-06, C1);
   - the assistant versus intelligent search (G-04, C2);
   - the defended research title (C4).
2. **Demo environment (operator tasks):**
   - synthetic faculty and Admin2 accounts (G-05);
   - a decision on data isolation (G-17).
3. **G-01:** class-roster import. Without it, objective 3 can only be shown with seeded data.
4. **G-02:** read the right analytics fields (a small frontend change), plus the labels from G-03.
5. **G-04:** load approved CAS documents, if the CAS office supplies them.
6. **Rehearsal:** walk every acceptance criterion in section 5 on the test site with synthetic records, then run the ISO/IEC 25010 evaluation (G-18).

**Can follow later**
- G-08 estimate accuracy, unless the adviser expects it in Chapter 4.
- G-03 peak hours and category trends.
- G-07 student self-queueing.
- G-09 class cancellation.
- G-10 Action Required aging.
- G-11 inactive assignee.
- G-12 administrator recovery.
- G-13 web push.
- G-14 real email.
- G-15 semester gate.
- G-16 cohort announcements.
- Appointments, if approved but not needed for the defense.

---

## 7. Questions for the CAS office or adviser

1. **Appointments:** are they in scope for the final defense? The research paper does not include them; the November 28 specification does. *Answered 2026-12-04: yes, as office visits linked to a request.*
2. **Assistant or search:** is the closed-domain AI assistant (paper objective 4) still defended, or is it replaced by FAQ and academic search as the specification directs? Which project title is final? *Assistant part answered 2026-12-04: the assistant stays. The title question remains open.*
3. **Knowledge sources:** can the CAS office provide the student handbook sections, memos and procedures for the knowledge base, and who approves each one?
4. **Class data:** where do teaching assignments and class rosters come from (a registrar export or the CAS office)? How are irregular students' classes outside their block recorded? Is there a source for a backlog indicator?
5. **Unanswered requests:** how long may a request wait on a student in Action Required before staff close it? Should the student get a reminder?
6. **Semester access gate:** once a new term's roster is confirmed complete, should students not enrolled in that term lose access (owner action O8)?
7. **Reports:** should office staff see reports, or administrators only? Which three questions must the reports answer for the CAS office?
8. **Invitation email:** which sender should invitations use (NEU mail or another provider)?

---

## 8. Evidence log

| Check | Where | Result |
|---|---|---|
| Backend tests (`npx vitest run`) | `Backend/`, throwaway local PGlite database | 13 files, 305 of 305 passed. Covers every migration, 22 SQL suites (ticket workflow, attachments, classes and rooms, queue model, notifications, registry, invitations, lifecycle, admin authority, in-person visits and others) and the route tests. |
| Live route and role probe (view only) | Test website, 1440 px, test student and test staff | **Student:** 11 allowed screens load; `/admin` and `/analytics` redirect home. **Staff:** 10 allowed screens load; `/tickets`, `/documents`, `/classes` and `/analytics` redirect home; `/chatbot` shows "Access restricted"; the Accounts tab falls back to the Advising queue. Student queue estimate returned 200. **Both:** no write requests, failed API responses or page errors. Script: session scratchpad `harness/audit-probe.mjs`. |
| Mocked-backend browser checks | Earlier the same day | Double clicks create one request, one document request and one escalation. Inline errors keep text and focus the first invalid field. Empty, error and loading states shown. See `docs/reviewer/UI_UX_TICKET_WORKFLOW.md` §7. |
| Source tracing | Frontend handlers → Supabase functions and policies → notifications | Line references in sections 1 to 4. |
| Not run | — | **Faculty and administrator journeys on the hosted site:** no test accounts. **Any write on the hosted site:** it shares a database with Production. **Devices and screen readers:** not tested. **Invitation email delivery and web push:** not tested. **Frontend unit tests:** none exist. |

---

## 9. Requirement sources and conflicts

**Sources read**

| Source | Date | Role in this audit |
|---|---|---|
| `docs/research/CAPSTONE 1 PAPER.pdf`, Chapters 1–3 | — | Research objectives (Ch. 1, pp. 16–17), scope and limits (pp. 17–19), evaluation (Ch. 3 §3.12, pp. 92–94) |
| `AGENTS.md`, `PRD.md`, `RULES.md`, `ARCHITECTURE.md`, `MEMORY.md`, `DESIGN.md` | 2026-11-06 onward | Requirements derived from the paper, plus later recorded owner decisions |
| `docs/specification/CAS-ASSIST1-Full-Implementation-Prompt.txt` | 2026-11-28 | Current owner specification; `MEMORY.md` §18 calls it the governing document |
| `docs/MASTER_SYSTEM_FEATURE_INVENTORY_AND_ROADMAP.md` and `docs/reviewer/*` | to 2026-12-04 | Progress, owner actions and earlier hosted evidence |
| The brief for this audit | 2026-12-04 | Journeys and questions |

**Not available:**
- Chapters 4 and 5.
- Evaluation instruments.
- The CAS handbook, memos and directory.
- Any record of the adviser approving the November 28 specification (its title is "subject to adviser approval", line 75).

**The capstone's claimed objectives (paper, Ch. 1, pp. 16–17)**
1. Role-based access with `@neu.edu.ph` validation for four roles.
2. Advising tickets with four states: Submitted, Under Evaluation, Action Required, Resolved.
3. Faculty room and schedule updates broadcast to the affected cohort.
4. A closed-domain AI deflection engine for Tier-1 questions.
5. Queue performance modelled with Little's Law and the triangular distribution.
6. ISO/IEC 25010 evaluation.

**Conflicts between documents**

| ID | Topic | One side | Other side | Effect on this audit |
|---|---|---|---|---|
| C1 | Appointments | Paper (no mention), `PRD.md:196`, `RULES.md:159`, `AGENTS.md:359`: out of core scope | Specification §2.2, §19.2, §27, §42 (line 3086) and the audit brief: in scope | G-06 reported as Missing with a decision first. *Resolved 2026-12-04: included as request-linked office visits.* |
| C2 | AI assistant | Paper objective 4, PRD FR-10 to FR-12, AGENTS.md §5.4: required | Specification §3 (items 1–3), §23, §42: retire the standalone chatbot | G-04 depends on the decision; the app still ships the assistant. *Resolved 2026-12-04: the assistant and "Ask CAS staff" stay.* |
| C3 | Document requests | `PRD.md:83`: not implied by the paper | Owner approval (`MEMORY.md` §20) and specification §19.4: in scope | Treated as in scope and implemented; Chapter 3 should say so |
| C4 | Title and delivery | Paper title; student access through a mobile-responsive browser | Specification §2.1 proposed title; Android APK and iOS PWA | No web gap; the paper needs updating once decided |
| C5 | Traceability matrix | `docs/SYSTEM_REQUIREMENTS_TRACEABILITY_MATRIX.md` (2026-11-26) lists FR-19 as Missing and attachments as database-only | Code and tests now implement both | Matrix is out of date; use this report or the roadmap instead |

---

## 10. If we can fix only three things before the final defense

**1. Class rosters in the app (G-01).**
- **Why:**
  - It is the only one of the paper's six objectives that cannot work end to end outside seeded data.
  - Room changes are correctly restricted and targeted (`202611280003_classes_and_rooms.sql:228`, `:313`), but the class and enrollment data they depend on can only be written by a service-role seed script (`Backend/scripts/seed-test-environment.mjs:99`, `:114`).
  - The tables have read policies only, and no screen exists.
  - Specification §14.1 rules out deriving classes from blocks.
- **How to demonstrate:**
  - Admin1 imports a two-class synthetic roster.
  - The faculty member moves one class.
  - The enrolled student gets the notification, and a same-block student who is not enrolled does not.
  - Admin2 is refused the import.

**2. The analytics figures (G-02, with the labels from G-03).**
- **Why:**
  - It is the cheapest fix with the highest risk if left: four figures are always zero because the screen reads fields the database stopped returning (`system-analytics-screen.tsx:323`, `:382`, `:384`, `:385` against `202611280006_knowledge_base.sql:295`–`:344`).
  - The headline resolution figures ignore the period selector.
  - AGENTS.md §5.7 forbids misleading live metrics.
  - Objective 5 rests on these reports.
- **How to demonstrate:**
  - Seed synthetic requests and questions.
  - Show that each figure matches a read-only SQL count.
  - Show that stage counts equal the queue tabs.
  - Show that every figure states its period.

**3. Approved CAS sources for the assistant (G-04), after the adviser confirms that it stays.**
- **Why:**
  - Objective 4 promises answers from the CAS handbook and memos.
  - All 35 seeded documents are provisional general guidance (`202611280010_provisional_knowledge_seed.sql:1`), and students are told so (`chatbot.tsx:86`).
  - The mechanism needs no code: escalation, abstention, citations and the approval workflow all exist.
  - If the adviser instead confirms the specification's retirement of the chatbot, replace this fix with updating objective 4 in the paper.
- **How to demonstrate:**
  - Ask an approved-topic question and show the approved source and version under the answer.
  - Ask a waiver question and show the refusal plus "Ask CAS staff".
  - Show the escalated request in the staff queue.
  - Report the retrieval evaluation result.

**Prerequisite for all three:** create the synthetic faculty and Admin2 accounts (G-05). They take minutes, but without them neither the faculty journey nor the Admin2 restriction can be shown. Keep appointments out of the three: they need a scope decision first, and they are absent from the research being defended.
