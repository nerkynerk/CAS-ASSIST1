# CAS ASSIST — Project Memory for Codex

> **Purpose:** Small, durable project handoff. This is a repository document, **not** an assurance that ChatGPT memory or Codex auto-updates.
> **Source of intended product:** `CAPSTONE 1 PAPER.pdf`, Chapters 1–3, 98 PDF pages.
> **Source of desired UI look:** User-supplied `CAS-ASSIST2.0 BASE44 IMGS.zip` containing 24 screenshot PNG files, copied to `design-reference/base44/`. The local `D:` reference directory was not inspected directly.
> **Priority:** Paper = features/scope/roles; Base44 = visuals only; checked repo = present implementation state.
> **Prepared:** 2026-11-06.
> **Evidence tags:** `PAPER` = research requirement, `RECOMMENDATION` = proposed design/control, `UNVERIFIED` = implementation or approval not inspected.
> **Implementation truth:** Do not treat research descriptions as proof that a feature exists. Read the real Expo/Express/Supabase repository, configs, migrations, tests and current branch before modifying anything.

## 1. The one-paragraph product brief [PAPER]

**CAS ASSIST: A Unified Multi-Platform Assisted Information and Helpdesk System for CAS in New Era University** aims to solve CAS students' difficulty obtaining accurate announcements, tracking advising/backlog requests and queue wait times, and learning about urgent classroom changes. The solution combines a role-based mobile-friendly student client, desktop-friendly faculty/staff interfaces, a digital advising ticket pipeline, a closed-domain AI student information assistant, official notices/calendar, targeted faculty classroom relocation updates, and data-driven queue analytics. The AI gives **information only**; authorized humans make academic decisions. Source: Ch. 1 pp. 12–20; Ch. 3 pp. 60–72.

## 2. Core problem → system solution

| Problem | Proposed product response | Key proof in paper |
|---|---|---|
| Manual advising / irregular-student backlogs | Remote categorized advising tickets, attachments, staff work queues | Ch. 1 pp. 15–18; Ch. 3 pp. 68–69 |
| No status/wait visibility | Four-state timeline plus mathematically estimated waiting | Ch. 1 pp. 16–20; Ch. 3 pp. 71–72, 85–87 |
| Repeated routine inquiries overwhelm clerks | Approved-CAS-source AI FAQ with human ticket escalation | Ch. 1 pp. 15–16, 18–20; Ch. 3 pp. 69–70, 84 |
| Students miss sudden room changes | Professor-owned class-block editing plus targeted cohort notifications | Ch. 1 pp. 15–16; Ch. 3 pp. 70–71, 85 |
| Scattered/uncertain official messages | Official announcements, academic calendar, chronological feed | Ch. 1 pp. 13–15; Ch. 3 p. 71 |
| Limited visibility into peak demand | Admin analytics from transactional logs | Ch. 1 pp. 16–17, 20–21; Ch. 3 pp. 71–72 |

## 3. Non-negotiable rules [PAPER]

- Institution: **College of Arts and Sciences (CAS), New Era University**.
- Access: validated `@neu.edu.ph` identity **and** verified active CAS affiliation/program code.
- Four roles: **student**, **faculty**, **office staff**, **super admin**.
- Ticket labels exactly: **Submitted**, **Under Evaluation**, **Action Required**, **Resolved**.
- Students see and create **their own** advising tickets; faculty modify **their assigned** blocks; staff process tickets and publish notices; super admin handles governance/audit.
- Shifting out of CAS → `archived_read_only`; keep authorized historical records, block new CAS advising tickets and CAS AI queries.
- AI answers only from verified CAS handbook/procedures/memos, **never** makes official academic exceptions, prerequisite approvals, course evaluations, or graduation clearance decisions.
- No writing to university central SIS/LMS; no tuition/payments/official grade updates or registrar transaction processing.
- Security includes backend role checks, database-level row security, confidential student records and official-action audit history.

## 4. Intended stack [PAPER, NOT CODE-VERIFIED]

- **Frontend:** React Native + Expo and JavaScript/TypeScript, desktop web portal plus mobile-responsive student client.
- **API:** Node.js with Express.
- **Persistence:** PostgreSQL via Supabase; Supabase Auth, Supabase storage and pgvector are discussed in Ch. 3.
- **Network:** HTTPS secured client/API communication; Ch. 3 references TLS 1.3.
- **Events:** Targeted live schedule/notification updates; the exact push provider is *not named as a firm selected implementation*.
- **Delivery nuance:** Paper explicitly describes mobile browser use, so do **not** equate Expo automatically with production native iOS/Android app binaries.

## 5. What must be implemented or verified first

**Priority labels here are recommendations, not paper-assigned priorities.**

**P0 — Operational foundation:** identity/CAS verification, RBAC/RLS, ticket submission and status, secure attachments, staff processing and audit history, scoped faculty block changes and cohort targeting, approved-source AI responses with escalation, official announcements, negative-path tests.

**P1 — Complete paper solution:** academic calendar, feedback/deflection metrics, queue estimates with transparent assumptions, administrative analytics, archival lifecycle, profile/history, notification resilience.

**RECOMMENDED dependencies:** CAS-verified roster/active program source, verified AI knowledge approval/versioning, student response to `Action Required`, notification inbox, idempotent ticket writes, safe queue-estimate unavailable state, source-linked AI answers.

**No speculative features:** generic social messaging, chatbot academic approval, grade editing, tuition payment, official transcript issuance, autonomous institutional decisions, or whole-university SIS replacement.

## 6. Research-to-implementation gaps [OPEN]

1. **CAS enrollment source:** Paper requires automatic program/shift checks and exact class-block memberships while forbidding direct SIS/LMS writes. Define an authorized import/verification procedure before implementing automatic access or alerts.
2. **Queue predictions:** Paper defines `W = L / λ` and `E = (a+b+c)/3`; neither guarantees a personalized real-time countdown. Data windows, queue capacity, calibration and graceful fallbacks need implementation decisions.
3. **Data dictionary completeness:** Chapter 3 documents accounts, advising tickets and spatial logs; other core supporting tables aren't fully specified. Design minimum secure relations after reviewing actual Supabase migrations.
4. **Clearance/document requests:** Mentioned in early chapters/literature; a complete registrar-grade/official document workflow is **not** defined in the 22-module Ch. 3 solution. Require stakeholder sign-off before extending scope.
5. **Push technology:** In-app web alerts, web push and Expo native notifications have different behavior. Confirm delivery targets and browser permissions.
6. **Ticket transitions:** Paper defines state names but not strict transition policies, reopen/cancel rules, routing assignments or service-level deadlines.
7. **Role extensions:** Dean and chairs appear in content publishing/analytics discussion, but formal RBAC has four tiers only; no unapproved fifth role.

## 7. How Codex should work with these documents

1. Read `MEMORY.md`, `PRD.md`, `RULES.md`, `ARCHITECTURE.md`, `DESIGN.md` before designing changes.
2. Inspect actual repository and capture project root, Expo app root, package manager, installed tool versions, Express services, Supabase migrations and current Git status.
3. Map each proposed change to a requirement ID in `PRD.md`. If it's only recommended or an open decision, **do not present it as implemented/approved**.
4. Scan and report problems with concrete file/line evidence. Code smelling “AI-generated” is not evidence of a bug.
5. Implement minimal, testable changes only when requested. No broad auto-refactor, database writes, deploy, secret disclosure, commit or push without permission.
6. Validate real user outcomes across mobile and desktop and test denial paths for RBAC/RLS and cross-user data.
7. When implementation differs from research, report discrepancy with risk and options; don't quietly rewrite either source.
8. Update this memory file only with **verified decisions and observed repository facts**, including date/source, in the section below.

## 8. Verified decisions and implementation observations

| Date | Claim | Evidence | Status |
|---|---|---|---|
| 2026-11-06 | Research paper specifies Expo/React Native, Node.js/Express and Supabase/PostgreSQL target design. | Paper Ch. 3 pp. 60–63, 77–83, 98 | PAPER — target design only |
| 2026-11-06 | Local working repository was previously described as `D:\Dave Files\Capstone 2\CAS-ASSIST1` on branch `octup/safe-enhancements`. | User-provided conversation context | CONTEXT ONLY — recheck local state |
| 2026-11-06 | Existing repository implementation and migrations were **not** inspected while drafting these five files. | Document creation scope | UNVERIFIED |

### Template for new verified memories

- Date: 2026-11-09 (Asia/Manila).
- Authorized scope: the user's Phase 1 request explicitly approved targeted local fixes for five security findings, additive migration files, tests, and three reviewer reports on `octup/safe-enhancements`; no production changes, commits, pushes, merges, or deployment.
- Observed baseline: branch `octup/safe-enhancements`, HEAD `3270d8dce2e948b80244c365f309463dc546edde`; existing uncommitted instruction/documentation/reference assets were preserved. Actual roots are `Frontend` (Expo Router, npm) and `Backend` (Express/TypeScript, npm).
- Local implementation: protected operational access now requires active + verified CAS access. Student affiliation uses managed `student_program_memberships` joined to active `cas_programs`, not editable profile data. Existing verified personnel roles remain administrator attestations; no central roster integration was invented. Verified archived users retain row-scoped history without active enrollment.
- Prepared database dependency: `Backend/supabase/migrations/202611090001_phase1_security_hardening.sql`; frontend requires its `has_active_cas_access()` and `transition_advising_ticket_status()` RPCs. The migration was not applied. Missing helper/access checks fail closed.
- Verification: backend unit/HTTP tests use mocked Supabase; database integration and actual Supabase authentication remain unverified because no isolated database runtime was available. Full command evidence and release limitations are maintained in `docs/reviewer/PHASE1_SECURITY_TEST_RESULTS.md` and `PHASE1_REMAINING_RISKS.md`.
- Requirements: FR-01, FR-02, FR-03, FR-07, FR-08, FR-09, FR-13, FR-17, FR-18. No account was automatically verified and no research-derived role/state names changed.

```markdown
- Date:
- Decision or observed implementation:
- Source/evidence (file path, commit, test, approved stakeholder decision):
- Requirement affected (PRD ID):
- Implications or follow-up:
```

## 9. Directory layout and document roles

```text
PRD.md           WHAT problem and feature behavior is required
ARCHITECTURE.md  HOW the proposed system is bounded and integrated
RULES.md         WHAT must/must not happen during development and use
DESIGN.md        HOW each role interacts with the proposed solution
MEMORY.md        WHY the project exists and what is verified / unresolved
```

**Document change discipline:** Research claims require chapter/page references; recommended features require explicit labels; current implementation claims require file/commit/test evidence. If an institutional policy conflicts with a proposed feature, mark it `BLOCKED — needs CAS approval` rather than inventing policy.


## 10. Base44 design handoff — do not lose this context

**User instruction:** Keep the feature set faithful to the capstone research while basing the application's UI/UX appearance on the supplied Base44 screenshots. Screenshots provide an example of *how* screens should look, **not** evidence that those features are approved or implemented.

- **Reference asset location in this handoff:** `design-reference/base44/`. Filenames must remain unchanged, including `ForgotPassowrd.png` (original spelling).
- **Desktop visual DNA:** pale gray-mint page surface, white cards, dark navy filled buttons and headings, teal/mint active states, subtle borders and shadows, grouped left sidebar with icon rail, compact top utility actions, generous card spacing, small muted overlines and serif-like editorial page headings. See token guidance in `DESIGN.md`.
- **Screen grouping:** login/register/reset, super-admin dashboard, advising queue/ticket workspace, faculty teaching/class changes, announcement/notices, AI/FAQ, analytics, permissions/configuration.
- **Not a mobile mockup:** supplied images are desktop-style captures. Student phone screens must use consistent visual tokens with responsive purpose-built navigation and single-column content (design adaptation).
- **Never copy artifacts:** dark debug-like screenshot header, bright blue viewport text/frame are not part of the product.
- **Missing/misleading screens:** `Audit Logs.png` is an exact duplicate of `AI-Assistant.png`; `RequestTicketID.png` is only a dynamic-page loading placeholder; `Home.png` is a landing page, not student home; `RequestsNew.png` shows the ticket list rather than a complete request-creation form.
- **Out-of-scope visualization:** appointments and stand-alone document issuance are visible in Base44, but the research's 22 modules do not establish a general booking/registrar issuance system. Reuse visual patterns but do not promote them to required features.
- **What Codex should implement:** start with `PRD.md` feature map and `RULES.md` authorizations; consult `ARCHITECTURE.md` for service/data boundaries and `DESIGN.md` for per-screen Base44 mapping; compare to existing repo first; make small, tested changes.
- **Evidence tags:** `[PAPER]` for research-backed behavior; `[BASE44]` for observed UI; `[RECOMMENDED]` for suggested implementation; `[OPEN]` for uncertain/approval-needed details. A screenshot's sample data and numbers are mock-state content, never production evidence.

### Fast reference mapping

| Need | Read screenshot(s) | Read research section |
|---|---|---|
| CAS login and identity | `Login.png`, `Register.png`, `User Management.png` | Ch. 1 pp. 16–19; Ch. 3 pp. 65–67 |
| Student/staff advising | `Requests.png`, `Queue.png`, `Profile.png` | Ch. 3 pp. 68–69, 84–87 |
| Student AI and FAQ | `AI-Assistant.png`, `FAQs.png` | Ch. 3 pp. 69–70, 84 |
| Faculty teaching and room changes | `Teaching.png`, `Academics.png`, `Classroom Changes.png` | Ch. 3 pp. 70–71, 85 |
| Official communications | `Announcements.png`, `Notifications.png` | Ch. 3 p. 71 |
| Administration and KPIs | `Super_Admin Dashboard.png`, `Analytics.png`, `Service Configuration.png` | Ch. 3 pp. 65–67, 69, 71–72 |

### Codex operating instruction

Before writing code: identify actual app roots, routes and components; compare each screen and workflow to the paper and a specific image; call out where a design reference depicts a paper-out-of-scope service. Preserve data/API behavior when changing visuals, and run checks and relevant tests before claiming completeness.

## 11. Approved Step 2 administrative authority foundation — 2026-11-13

- Scope: user explicitly approved protected primary/delegated authority, reusable backend checks, focused tests and reports on `octup/safe-enhancements`. Existing uncommitted Phase 1/source/reference work was preserved. No account operation, initial assignment, production change, signup closure, UI change, commit or deployment is authorized by this step.
- New policy: only Admin1 may provision/invite or issue final CAS access approval after approved institutional verification. Admin2 cannot grant final access or control Admin1's identity/authority. Both remain `super_admin`; institutional email alone does not establish CAS membership.
- Local evidence: `Backend/src/middleware/admin-authority.ts`, additive `Backend/supabase/migrations/202611130001_admin_authority_foundation.sql`, focused backend tests and prepared isolated `Backend/supabase/tests/admin_authority.sql`. New checks validate fresh bearer identity and protected current actor/primary/target data; existing operational routes remain unchanged. No primary is automatically designated.
- Controlled authority: owner-only bootstrap is documented in `docs/reviewer/STEP2_ADMIN_AUTHORITY_IMPLEMENTATION.md` and was not executed. Authority-holder deletion/demotion and succession require controlled handling; no authority-write endpoint exists.
- Validation boundary: local test/typecheck evidence is recorded in `STEP2_ADMIN_AUTHORITY_TEST_RESULTS.md`. No approved isolated database/runtime was available; SQL execution, real Auth/RLS/PostgREST and true concurrent-session acceptance remain BLOCKED/NOT RUN. Existing Gate A defects/risks remain unresolved, not overwritten by passing foundation tests.
- Next boundary: await explicit Step 3 instruction. Provisioning/recovery/access requests/appointments remain unimplemented. Keep registration temporarily; closing all public signup methods at the provider boundary is mandatory for the later provisioning release.

## 12. Inquiry classification prototype — 2026-11-24

The team authorized six provisional inquiry categories and synthetic evaluation while the handbook and departmental interviews are unavailable. The ticket stores the human-selected category. Reusing the existing document and other category values preserves historical filtering. [Implementation and evaluation record](Backend/docs/inquiry-classification.md)

The operator applied the reviewed four-argument staff correction RPC to `rueukwztuflgpuvopmlu` and reported all six hosted postflight checks true. Corrections require a strictly advancing persisted timestamp. The selected hosting design uses separate Vercel projects for Expo and Express. The packaged function passed local tests. Backend project creation and live acceptance await approval. [Current release report](docs/reviewer/AI_PHASE1_6_RELEASE_INTEGRATION.md)

## 13. Redesign, workflow completion and Preview deployment — 2026-11-26

The user supplied `CAS_ASSIST_MASTER_SYSTEM_CONTEXT.md` and authorized implementing its foreseen features, an academic redesign and deployment on the existing Vercel environment. The frontend now uses the exact four status labels from `Frontend/src/lib/tickets.ts`, staff transitions that match the database trigger, and the server wait estimate instead of a client calculation. It adds internal notes, a calendar, an inbox, AI escalation and a faculty cohort preview. No backend or hosted database change was made. [Change report](docs/reviewer/FRONTEND_REDESIGN_AND_WORKFLOW_COMPLETION.md)

The redesign was deployed to Preview only, as `cas-assist-1uzzdup5i`, behind the branch alias. Production is unchanged. The `cas-assist` project root is `Frontend`, so deploys upload a clean staged copy of `Frontend/` files. Branch-scoped public build values must be passed explicitly because the staged copy has no git remote. Next work is listed in [the roadmap](docs/MASTER_SYSTEM_DEVELOPMENT_ROADMAP.md).

## 14. Account access governance — 2026-11-26

The user approved super-administrator controls and their migration. Read-only applies to students only. Former personnel are revoked (`archived_read_only` + `rejected` + Auth ban), because role-based policies would otherwise still let them read student records. Restore is Admin1-only, and every change writes an immutable `account_audit_events` row. The code is on Preview behind a new stable backend alias. Migration `202611260001_account_access_governance.sql` awaits operator application in the SQL Editor, and the frontend's stored `EXPO_PUBLIC_API_URL` still names the old backend. [Report](docs/reviewer/ACCOUNT_ACCESS_GOVERNANCE.md)

## 15. Glass redesign and UI consistency — 2026-11-26

The user asked for a glassmorphism interface, setting `DESIGN.md` aside for it, plus fixes for UI inconsistencies, and a deployment.

**Doubled field border:** the global `:focus-visible` outline drew around bare inputs inside field shells; it is fixed in `global.css`.

**Shared materials:** glass styling now comes from `glass()` and `fieldWell()` in `academic-ui.tsx`, with `SearchField` and `TextField` used for every entry.

**Deployment:** Preview only, behind the branch alias. Production is unchanged.

**Follow-up fix:** transparent pages let inactive tab screens show through on web, so `app-tabs.web.tsx` now hides unfocused scenes. Current Preview: `cas-assist-71n16t47x`. [Report](docs/reviewer/GLASS_REDESIGN_AND_UI_CONSISTENCY.md)

## 16. Guide alignment replaces glass — 2026-11-26

The user dropped glassmorphism for a guide: adaptive interfaces, purposeful motion, selective depth and translucency, accessibility, and data storytelling.

**Three fixes:**
- Dark-mode chip text (a static ink color).
- Filters now live inside their own sections on Updates.
- Inactive tab screens use `display: none`, because Reanimated's web entrance animations set `visibility: initial` and leaked through.

**Lifecycle colors:** now blue, teal, orange and a neutral gray, validated for color-vision deficiency.

**Current Preview:** `cas-assist-n9afz3r1i`. [Report](docs/reviewer/UI_GUIDE_ALIGNMENT_AND_FIXES.md)

## 17. Dashboard reference redesign and official seal — 2026-11-27

The user asked for the interface to follow three dashboard references and to use the official CAS seal as the logo. Only the look changed:
- an ink rail and a rounded canvas on a sage backdrop
- large Albert Sans titles
- pill tabs and buttons
- segmented stats cards
- one sun-yellow highlight card per home screen

**Fixed:**
- The Admin tools double border: a JS focus outline on click, plus a hover border recolor and lift.
- Duplicate metrics on the admin and staff homes.
- A no-op faculty header link.
- The Management tab bar overflowing the content.

**Not changed:** native app icons.

**Current Preview:** `cas-assist-gmb1gi57c`. The staging link file lives at the stage root, so deploy from there. [Report](docs/reviewer/DASHBOARD_REFERENCE_REDESIGN.md)

## 18. Final specification, hosted migrations and student navigation — 2026-11-28

**Governing document:** `docs/specification/CAS-ASSIST1-Full-Implementation-Prompt.txt`. Progress, owner actions and evidence live in `docs/MASTER_SYSTEM_FEATURE_INVENTORY_AND_ROADMAP.md`.

**Hosted database:** the owner applied `202611260001` and `202611280001`–`0014`. `0015` (semester access gate) awaits approval. The hosted project differs from the repository baseline: the registry uses `rbac_role_tier` and `lifecycle_state` enums, and `vector` lives in `public`. Migrations therefore compare roles as text. Dense (embedding) retrieval was removed; keyword search is the only retrieval. Read-only check: `npm run verify-registry-hosted`.

**Student navigation (spec §18):** Home, Requests, Services and Profile on every platform. The inbox opens from a header bell for every role, and there is no floating assistant button. Services lists only working services. Appointments and queues arrive in Phase 7. The CAS directory needs official data from the CAS office (owner action O10).

## 19. Public test version and push-ready Android build — 2026-11-29

**Test addresses:** website https://cas-assist-test.vercel.app and backend https://cas-assist-api-test.vercel.app (Vercel Preview deployments with fixed aliases; Production unchanged). The website's Preview backend address and the backend's Preview allowed origin point at each other's alias. Refresh by deploying a new Preview and moving the alias.

**Website deploy method:** the `cas-assist` Vercel project includes files outside its root folder, so a deploy from the repository root could upload `.env.transfer` and the backend's `.env` files. The website is deployed from a clean copy of the Git-visible `Frontend/` files, with the three public build settings passed explicitly. The backend project uploads only `Backend/`.

**Android push:** Firebase app `com.daviddino.casassist` is registered in project `cas-assist`. `google-services.json` stays out of Git and the website upload; EAS receives it as the secret file variable `GOOGLE_SERVICES_JSON` (preview). Native notifications use the `cas-assist` channel at high priority, with a seal-sun status-bar icon. The launcher icon, themed icon and splash now use the CAS seal (they were Expo's template). Still needed for delivery: the FCM v1 key in EAS (O3) and a physical phone.

**Phone feedback (same day):** push failed with Expo `InvalidCredentials` until the FCM v1 key is in EAS (O3); the token registered fine. The Android dock is a custom solid component matching the phone-browser dock. Android edge-to-edge means the window no longer resizes for the keyboard, so form screens use `react-native-keyboard-controller` via `components/ui/keyboard.tsx` (plain views on web). Profile photos (migration `202611290001`, owner action O11) are private, visible to the owner and CAS office staff, and re-encoded on the device to strip location metadata. The same migration limits direct profile edits to display name and photo (email and student number were editable before). The app reads the photo path separately, so it still signs in on a database without the migration.

**Second phone test (same day):** official notices come first on the student and faculty dashboards (owner decision). Side-by-side columns must not use `flex: 1` when stacked on a phone: a shrunken column lets the next card draw over it (seen on request detail and student Home). Panels with a fixed `flexBasis` wider than a phone must stack below 720 px (the New request form was cut off).

## 20. Owner decisions on service features — 2026-11-29

`[OWNER DECISION]`

- **Reopening:** "I still need help" reopens a resolved advising request to Under Evaluation, within 7 days of resolution, with the student's note. The four research states are unchanged.
- **Office hours:** CAS office hours are weekdays 8:00–17:00 with a 12:00–13:00 break (Asia/Manila), as stored in `system_settings.office_hours`. Students now see them in the office status banner.
- **Overdue thresholds:** amber after 1 office day (480 office minutes) and red after 3 (1440) in Submitted or Under Evaluation (`system_settings.ticket_aging_thresholds`).
- **Document follow-up retired:** the advising type is inactive. Document concerns, including follow-ups, use Document requests and their message thread.
- **Standing approval:** after each frontend change, redeploy the test website https://cas-assist-test.vercel.app (built against https://cas-assist-api-test.vercel.app) and build a preview APK. Production, commits, pushes and database changes still need explicit approval.

## 21. Interface pass over the web app — 2026-11-30

`[OWNER REQUEST]` One cohesive interface over the existing app, using the frontend-design and animate skills. Presentation only: no new features, routes, permissions, API, database or dependency changes. Report: `docs/reviewer/INTERFACE_PASS_WEB_UI.md`. Rules: `DESIGN.md`, "Interface pass — 2026-11-30".

- **Frontend defects found and fixed:** System analytics checked `/health` (the API serves `/api/health`), so it always reported the operations API as unavailable. Its "Queue active load" read a field the API does not return and always showed 0. The knowledge version history never finished loading when there were no versions.
- **Invented or misleading text removed:** an "Urgent" badge on room changes that is not in the data, the fixed "CAS Assist v1.0" in Profile, and an analytics total that added unlike counts.
- **Check new screens with hosted-shaped data:** announcements contain blank lines, rooms have no description, and the FAQ has eleven topics. Sample data did not show these layouts.
- **Not deleted, waiting for approval:** `components/dashboard/dashboard-primitives.tsx` is unused.
- **Source rollback:** nothing is committed, so `git checkout` would also discard earlier sessions' work. The source as it was before this pass is stored with the Vercel deployment `dpl_5g9jwYrxJzjoGFbyBqakPMK78Ait`.

## 22. Workflow clarity pass and toasts — 2026-12-04

`[OWNER REQUEST]` Make each screen show what the user can do, their request's status and who acts next, on the website and the phone app. Frontend only. Report: `docs/reviewer/UI_UX_TICKET_WORKFLOW.md`. Rules: `DESIGN.md`, "Workflow clarity pass — 2026-12-04".

- **Styling stack kept:** the brief asked for shadcn/ui on web and React Native Reusables on phones. Both need a Tailwind-based styling stack (Tailwind on web, NativeWind or Uniwind on phones), which this StyleSheet app does not have. The owner asked for "whichever produces the desired outcome", so the existing StyleSheet kit stays and the shadcn look comes from it. Only `sonner` (web) and `sonner-native` (phones) were added.
- **Branch:** `feat/ui-ux-ticket-workflow`, from `octup/safe-enhancements` at `b4b9ea8`. Not committed.
- **Web defect found and fixed:** on web, `keyboardDismissMode="on-drag"` removed focus from the field being typed in whenever the page scrolled (document request and room-change forms).
- **Device checks still owed:** keyboard covering the submit button, how sonner-native looks and swipes, safe areas, large text and screen-reader announcements on a real phone.

## 23. Scope decisions: assistant kept, office-visit appointments added — 2026-12-04

`[OWNER DECISION]` Details: PRD §14, RULES §14, ARCHITECTURE "Office-visit appointments — 2026-12-04", DESIGN "Office-visit card — 2026-12-04". Report: `docs/reviewer/OFFICE_VISIT_APPOINTMENTS.md`.

- **AI assistant kept:** the closed-domain assistant and its "Ask CAS staff" escalation stay for the final evaluation. This resolves conflict C2 in `docs/reviewer/WEB_FEATURE_GAP_ANALYSIS.md` against the November 28 specification. G-04 (provisional, non-CAS knowledge) still stands.
- **Office-visit appointments included (FR-26):** built around an existing request when staff decide the student must come in. This resolves C1 and G-06 for that narrow form. Standalone booking, faculty consultation calendars and the appointment KPI board remain out of scope.
- **Desk order unchanged:** check-in joins the existing line first come, first served by check-in time. Booked students get no priority over walk-ins. This is a CAS policy question to confirm, not a technical limit.
- **Testing boundary:** appointment writes were tested only on isolated local databases (PGlite and an embedded PostgreSQL 17 copy), because the Preview website shares Production's database. For this task the owner asked to leave hosted migrations and deployment for separate approval, so the standing auto-deploy and APK approval (§20) was not used.
- **Deploy order:** apply migration `202612040001` before deploying this frontend; without it every request page shows "The office visit could not be loaded". Do not use the standing auto-deploy for this change until the migration is applied.
- **Branch:** `feat/office-visit-appointments`. Not committed.
- **Historical findings preserved:** earlier reports that say appointments were missing or out of scope are kept as written, with dated update notes where they are still read as current.

## 24. Defense readiness: class rosters, estimate accuracy, evaluation — 2026-12-06

`[OWNER REQUEST]` "Do all the needed steps" from the plan to make the project defense-ready. Details: PRD §15, RULES §6 (class roster import) and §7 (estimate accuracy), ARCHITECTURE "Class roster import, estimate accuracy and analytics — 2026-12-06", DESIGN "Class rosters and analytics — 2026-12-06". Report: `docs/reviewer/DEFENSE_READINESS_2026-12-06.md`.

- **Class rosters are imported, never derived from blocks.** Admin1 uploads one row per student per class. The decisions:
  - The preview is computed by the same database function that applies, so the two cannot disagree.
  - Apply must carry the previewed file's SHA-256.
  - Any class-level problem blocks the whole file; student-level problems are skipped and listed.
- **Strict days for imports only.** The shared day parser accepted "someday" as a day pattern. A separate strict check (`cas_internal.day_pattern_is_clear`) is used only by the import, so existing callers of the lenient parser are unchanged.
- **Estimate accuracy definition:** the first start estimate a student sees, compared with the request's first Under Evaluation entry, in office minutes. This is the same definition of "opened" that the queue model uses. If keeping the estimate fails, it is logged and the student still sees the estimate.
- **Evaluation follows the paper exactly:** five dimensions, 20, 5 and 2 respondents, 5-point Likert, Weighted Mean and SD over N, and the paper's interpretation bands. Respondents are identified by code only. The scoring script refuses names and emails. Responses stay outside the repository.
- **G-05 deferred:** in-app invitations for faculty and staff were not built, because they touch account creation and the sign-in boundary. Until the owner decides, personnel accounts are created in the Supabase Dashboard and Admin1 sets their role.
- **Open owner decisions:**
  - whether provisional knowledge documents may still answer once official CAS documents are loaded (the paper says "exclusively", §3.13);
  - whether booked office visits get priority over walk-ins;
  - evaluating on a separate test project or on Production with synthetic records.
- **Local check boundary:** the local web build must be exported with `--clear`. One export without it kept the hosted Supabase address from a cached bundle. The browser check's host block stopped every request to it, so nothing hosted was reached.
- **Branch:** `feat/office-visit-appointments`. Committed locally on 2026-12-06 (`24c1b05` office visits, `2cb4739` this work, then the database preflight, undo script and apply runbook). Not pushed: the session's permission check refused the push.
- **Hosted update prepared:** computer use was not connected, the backend `.env` has no schema-changing credential and the Supabase CLI is not signed in, so the owner applies migrations by hand with `docs/runbooks/APPLY_MIGRATIONS_2026-12-04.md`. The read-only preflight doubles as the post-apply check. The undo script is round-trip tested.
- **Hosted update applied (2026-12-06):** the owner ran the three migrations on the hosted project shared by Production and the test website.
  - Preflight before: the one expected `advising_ticket_pipeline.state` row. Hosted types this column `lifecycle_state`; the repository uses text. It is safe because the new SQL only compares it with `'active'`.
  - Preflight after: 33 rows.
- **Test website redeployed** (`cas-assist-335g68agt`; rollback `cas-assist-3jvntultf`) and checked view-only, with writes aborted in the browser. Preview APK 1.1.7 (versionCode 18) was built on EAS (build `4669f42c`).

## 25. Class removal, current-term schedules, manual term clearing — 2026-12-06

`[OWNER DECISION]` Report: `docs/reviewer/CLASS_REMOVAL_AND_CURRENT_TERM_2026-12-06.md`. Details: PRD §15.

- **End-of-term clearing stays manual.** The semester access gate (`202611280015`) is not to be applied. Reason given to the owner: a gated student loses even read access to their own history and is not notified, while "End access" makes the account read-only and notifies them.
- **Class removal archives, never deletes.** Room-change history points at the class, and re-importing restores it. Students are not notified (the owner did not ask for it; recommended because the office announces cancellations).
- **Current term decides schedules.** "Outdated" classes need no per-class cleanup: marking the next term current takes the old term's classes off schedules and blocks room changes on them. With no term marked current nothing changes, so the update cannot blank schedules on a project without terms.
- **Term reconciliation wording fixed.** It had described the gate as active ("will lose active access right away"); it now says confirming removes no one.
- **Not applied or deployed.** The frontend depends on `202612060001`, so per the deploy rule nothing goes to the test website until the owner applies it (O14) and approves a test API redeploy.
- **Test API redeployed (2026-12-06):** the first attempt was refused by the session's permission check. The owner then approved it explicitly. It is now `cas-assist-5ee58vrdq`; rollback `cas-assist-g2fi7p51r`.
