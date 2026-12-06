# Defense readiness: class rosters, analytics, estimate accuracy and the evaluation instrument

**Date:** 2026-12-06
**Branch:** `feat/office-visit-appointments`. Committed locally on 2026-12-06 as `24c1b05` (office visits) and `2cb4739` (this work), plus a follow-up commit with the database preflight, the undo script and the apply runbook (§10). Not pushed: this session's permission check refused the push.
**Request:** the owner asked for "all the needed steps" from the plan to make the project ready for the defense.
**Boundary:**
- Everything in §1–§10 was tested on isolated local databases only. No hosted database, environment variable or deployment was changed for it.
- No email was sent.
- **Later the same day (§11):** the owner applied the three migrations to the hosted database, the test website was redeployed, and a preview APK build was started. The test API was redeployed after the owner approved it.

This report covers the work after `docs/reviewer/OFFICE_VISIT_APPOINTMENTS.md`. Gap numbers (G-xx) refer to `docs/reviewer/WEB_FEATURE_GAP_ANALYSIS.md`.

---

## 1. What changed and why

| Gap | Research requirement | Before | Now |
|---|---|---|---|
| G-01 (P0) | Objective 3; PRD FR-13, FR-14, FR-23 | No one could enter who teaches which class or who is in it. Faculty had no classes, and room changes reached nobody. | Admin1 imports class rosters under **Student Registry → Class rosters**. The file is previewed before anything is saved, and only Admin1 can apply it. Faculty see their classes, and room changes reach the enrolled students. |
| G-02 (P0) | AGENTS.md §5.7; PRD FR-18 | Four System analytics figures always showed 0, because the screen read fields the database does not return. | The screen names every field the database returns, so a wrong field fails type checking. The figures now show real values: approved CAS sources, provisional sources, class assignments and class enrollments. |
| G-03 (P1), partly | PRD FR-18 (wait trends, peak periods) | Headline figures ignored the period, used wall-clock time and disagreed with the staff dashboard. Peak hours were never shown. | All-time figures say "since the start". A queue panel shows the chosen period in office hours, the same basis as the staff dashboard, and the busiest times. **Still open:** a per-category view. |
| G-08 (P1) | Objective 5 (Little's Law and triangular estimates) | Estimates were shown but never kept, so their accuracy could not be reported. | The first start estimate each student sees is kept and compared with when staff opened the request. System analytics shows the mean and median error in office minutes. |
| G-18 (P1) | Objective 6; paper §3.12 | No evaluation instrument or scoring. | `docs/evaluation/ISO_25010_EVALUATION_INSTRUMENT.md` holds the test scripts per role, 23 survey items across the five dimensions, a consent script and the Chapter 4 tables. `npm run evaluate:iso25010` computes the Weighted Mean and SD exactly as Formulas 3.3 and 3.4 define them. |
| G-17 (P1) | RULES §8 (isolated resources) | The test site writes to the Production database. | Owner procedure: `docs/runbooks/TEST_ENVIRONMENT_RUNBOOK.md`. No code needed. |
| G-04 (P0) | Objective 4; PRD FR-10, FR-20 | The assistant answers only from provisional documents. | Owner procedure: `docs/runbooks/CAS_KNOWLEDGE_INTAKE.md`, mapping each of the 27 provisional documents to its likely official CAS source. The software already supports approved sources. |
| Office visits, follow-up | PRD FR-26 | The staff desk card said "Digital only" even when the student had booked a visit. | When a booking exists, the card names the booked time and says to check the student in from the booking. |

**Deferred: G-05 (in-app invitations for faculty and staff).**
- **Why:** it changes account creation and the sign-in boundary. The student invitation pipeline is tied to the registrar roster, so it cannot simply be reused.
- **Interim route:** create the account in the Supabase Dashboard, then Admin1 changes its role under **Accounts** and approves it.
  - The database side of this route is tested in `account_lifecycle.sql`.
  - It has not been tried on a hosted project.

## 2. Existing behaviour preserved

- **Student roster import:** the registrar roster CSV keeps its exact columns and error messages. The class roster reuses its parser through a shared `parseTable`, and the existing roster tests still pass.
- **Day parsing:** the shared parser that existing room-change and schedule code uses is unchanged. Imports use a separate, stricter check (§4).
- **Queue estimate:** the student still gets the estimate when keeping the snapshot fails. A route test forces that failure and checks for a 200 response.
- **Unchanged:**
  - the four status labels;
  - the ticket lifecycle;
  - room-change permissions;
  - Admin1/Admin2 separation;
  - the office-visit rules.

## 3. Files

**New**
- `Backend/supabase/migrations/202612040002_queue_estimate_accuracy.sql`, with its suite `Backend/supabase/tests/queue_estimate_accuracy.sql`
- `Backend/supabase/migrations/202612040003_class_rosters.sql`, with its suite `Backend/supabase/tests/class_rosters.sql`
- `Backend/scripts/evaluation/iso25010-scoring.ts` and `score-iso25010.ts`, with their tests `Backend/test/iso25010-scoring.test.ts`
- `Frontend/src/components/admin/class-rosters.tsx`
- `docs/evaluation/ISO_25010_EVALUATION_INSTRUMENT.md`
- `docs/runbooks/TEST_ENVIRONMENT_RUNBOOK.md` and `docs/runbooks/CAS_KNOWLEDGE_INTAKE.md`
- this report

**Modified**
- **Backend:**
  - `package.json` (the `evaluate:iso25010` script);
  - `src/routes/admin-registry.ts` (class roster routes);
  - `src/routes/queue.ts` and `src/services/queue-model.ts` (estimate snapshot);
  - `src/services/roster-csv.ts` (shared CSV parser, class roster format).
- **Backend tests:** `admin-registry.test.ts`, `authorization.test.ts`, `queue-model.test.ts`, `roster-csv.test.ts`.
- **Frontend:**
  - `src/lib/registry.ts` (class roster API calls and types);
  - `src/components/admin/registry-panel.tsx` (the "Class rosters" section);
  - `src/components/analytics/system-analytics-screen.tsx`;
  - `src/components/tickets/ticket-detail-screen.tsx` and `src/components/visits/ticket-visit-card.tsx` (booked-visit wording).
- **Docs:**
  - `PRD.md` §15;
  - `RULES.md` §6 and §7;
  - `ARCHITECTURE.md`, `DESIGN.md` and `MEMORY.md` §24, each with a dated section;
  - `docs/MASTER_SYSTEM_FEATURE_INVENTORY_AND_ROADMAP.md` (handoff, owner action O12, phase notes);
  - `docs/DEVELOPMENT_PROGRESS.md`;
  - `docs/reviewer/WEB_FEATURE_GAP_ANALYSIS.md` (dated status note).

## 4. Technical notes

**Class roster import (`202612040003`)**
- One database function, `class_roster_import(..., p_apply)`, both previews and applies, so the preview and the result cannot disagree. It runs as `security definer` and re-checks that the caller is the primary administrator.
- **All or nothing for class errors:** a row with an invalid field, unclear days or times, an unknown room, an unknown or unverified faculty email, or rows that disagree about the same class blocks the whole file.
- **Skipped and listed:** repeated rows, and students who are not in the registry, not enrolled this term, or have no account yet. The class is still created.
- **Apply needs the previewed file:** the API refuses an apply without the preview's SHA-256 (400) or with a different file (409).
- **Re-import:** importing a class again replaces its student list. Classes not in the file are untouched.
- **Strict days for imports only:** a test showed that the shared lenient day parser read "someday" as a valid pattern. `cas_internal.day_pattern_is_clear` now refuses anything that is not a recognisable pattern, such as "TBA", before the file can be applied.
- **API:**
  - `GET /api/admin/registry/class-rosters?termId=` and `GET …/class-rosters/template.csv`, for any administrator;
  - `POST …/class-rosters/preview` and `POST …/class-rosters/apply`, for Admin1 only.

**Estimate accuracy (`202612040002`)**
- **Storage:** `queue_estimate_snapshots`. Clients have no access to it.
- **Writing:** `record_queue_estimate` is callable by the service role only. It keeps the first snapshot per request, and only for a request still waiting in the queue that belongs to that student.
- **Reading:** `get_queue_estimate_accuracy(window_days)` is for staff and the super administrator. It compares each snapshot with the request's first Under Evaluation entry, in office minutes, and returns the mean, median and mean signed error.

**Evaluation scoring**
- `parseResponses` accepts only `respondent,group,item,score` rows. It refuses:
  - names or emails in place of codes;
  - unknown groups or item codes;
  - scores outside 1–5;
  - repeated answers.
- `summarize` gives the mean and the SD over N, rounded to two decimals. The paper's interpretation is applied to the rounded mean.

## 5. UI/UX reference

The existing Student Registry import pattern and the `academic-ui` components (`FilterChips`, `StatStrip`, `Notice`, `ListCard`, `SectionHeader`). `Analytics.png` for the queue panel. No new component or dependency. Details: `DESIGN.md`, "Class rosters and analytics — 2026-12-06".

## 6. Validation

**Run on 2026-12-06**

| Check | Command or method | Result |
|---|---|---|
| Backend typecheck | `npx tsc --noEmit -p .` in `Backend/` | Pass |
| Backend tests | `npx vitest run` in `Backend/` | 14 files, 320 of 320 tests passed. Includes every SQL suite in `Backend/supabase/tests/` (24 files), each on a fresh PGlite database with all migrations, among them `class_rosters.sql`, `queue_estimate_accuracy.sql` and `office_visit_appointments.sql`. |
| Frontend typecheck | `npx tsc --noEmit -p .` in `Frontend/` | Pass |
| Frontend lint | `npx eslint .` in `Frontend/` | Pass, no findings |
| Scoring command | `npm run evaluate:iso25010 -- <synthetic sample>` | Prints respondents against the plan of 20, 5 and 2, and the dimension table |
| Web build | `expo export -p web --clear`, pointed at local addresses only | Pass |
| Browser: class rosters | Playwright with desktop Chrome, against a local copy (below) | 5 of 5 steps passed, no page errors, no 5xx responses |
| Browser: System analytics | The same setup | 1 of 1 step passed, no page errors, no 5xx responses |

**Earlier in this work:** every migration was also applied to an embedded PostgreSQL 17 database (55 public tables) to confirm it runs on real PostgreSQL, not only on PGlite.

**The local copy used for the browser checks:**
- an embedded PostgreSQL 17 database built from every migration;
- a local stand-in for the Supabase REST and Auth APIs that runs each request under the caller's role, as Supabase does;
- the real CAS Assist API started from `Backend/src/app.ts` without `Backend/.env`;
- the exported web build.
- The browser could reach only those local services. Every other host was blocked.
- Accounts and records were synthetic.

**Browser steps**
1. Admin1 (1440 px) opens Student Registry → Class rosters and sees the upload card and the empty history.
2. A file with a bad day value ("someday") is previewed. The preview names the row and the reason, "Cannot apply yet" is disabled, and no import is recorded.
3. The corrected file previews cleanly. "Apply class roster" asks for confirmation, then shows "Class roster applied: 3 classes, 4 students enrolled.", and the import is recorded.
4. The faculty member (1440 px) sees all three classes, with rooms, under All classes on their dashboard.
5. A student (390 px, phone browser) sees their two classes with rooms, and not the third class, which only another student takes.
6. Admin1 opens System analytics. The class and knowledge figures match the database (3 assignments, 4 enrollments, 0 approved CAS sources, 27 provisional). The four old figures are gone, and empty history reads "Not enough history" instead of 0.

**Found and fixed during the check:**
- **Recent imports heading:** the import history had no heading. It now has "Recent imports".
- **Stale web export:** one export without `--clear` kept the hosted Supabase address from a cached bundle. The check's host block stopped those requests, so nothing hosted was reached. The export was rebuilt with `--clear`.

**Platforms exercised:**
- PGlite, for the automated suites;
- an embedded PostgreSQL 17;
- headless desktop Chrome at 1440 px;
- Chrome with phone emulation at 390 px.

**Not exercised:**
- the hosted database, Preview or Production;
- a real phone or the Android app;
- Safari or Firefox;
- screen readers;
- real email.

## 7. Outstanding

**Owner actions**
1. ~~**Apply the three migrations to a hosted database** (owner action O12).~~ **Done on 2026-12-06** by the owner, on the hosted project that Production and the test website share (§11).
1a. ~~**Approve the test API redeploy.**~~ **Done on 2026-12-06** (§11).
2. **Push** the branch: `git push -u origin feat/office-visit-appointments`. The commits are made locally; this session's permission check refused the push. Never push to `main`.
3. **Obtain the real data:**
   - the real class lists from the CAS office or the registrar;
   - the official handbook, memos and procedures (`docs/runbooks/CAS_KNOWLEDGE_INTAKE.md`).
   - The team must not invent either.
4. **Decide:**
   - whether provisional documents may still answer once official ones are loaded (the paper says "exclusively", §3.13);
   - whether booked visits get priority over walk-ins;
   - where the evaluation runs;
   - whether to build G-05.
5. **Test on a real phone:** install the Android preview APK 1.1.7 (§11), and open the hosted test site in a phone browser.
6. **Run the evaluation** with the instrument (27 respondents), then score it with `npm run evaluate:iso25010`.

**Engineering items left**
- the per-category analytics view (rest of G-03);
- G-05;
- G-07, G-09 to G-16, as listed in the gap analysis.

## 8. Risks

- **Deploying before the migrations:** the class rosters section and the estimate-accuracy line would show "unavailable" messages; the API maps the missing functions to 503. Request pages would also fail to load office visits. *Resolved for the hosted project on 2026-12-06 (§11).*
- **Shared database:** the migrations are now on the database that Production also uses. Production still runs older code. That is safe because the migrations only add tables, functions and one trigger, and the two replaced functions keep their arguments and still return `jsonb`, now with extra keys. A Production deploy is still a separate decision.
- **New website, old test API:** resolved on 2026-12-06, when the test API was redeployed (§11).
- **Estimate snapshots on the shared database:** the test API now keeps the first start estimate a student sees for each open request. Viewing the test website as the test student does that too. It writes one row per request, by design.
- **Imports are replaced per class:** a file that lists a class with fewer students removes the missing students from that class. The preview shows the counts first. Admin1 should keep each term's file.
- **Estimate accuracy needs history:** with few opened requests, the error figures describe a handful of cases. Report N next to them in Chapter 4.
- **Two staff respondents:** the staff column of the evaluation describes two people only. The instrument says so.

## 9. Rollback

- **Source:** the work is in two local commits on `feat/office-visit-appointments` (§10). To undo it, revert those commits. Nothing is on `main`.
- **Test API:** point `cas-assist-api-test.vercel.app` back at `cas-assist-g2fi7p51r-nerkynerk.vercel.app` (§11).
- **Test website:** point `cas-assist-test.vercel.app` back at the previous deployment, `cas-assist-3jvntultf-nerkynerk.vercel.app` (§11).
- **Database:** the three migrations are applied on the hosted project (§11). If they must be undone, run the tested undo script `Backend/supabase/rollback/202612040001-0003_down.sql` after a backup (§10).
  - It drops what the three migrations created and restores the two functions and two constraints that `202612040001` replaced.
  - It deletes the office visits, bookable times, estimate snapshots and class roster import records they stored.
  - It does not remove the class assignments and enrollments an import already wrote. Those live in the existing `faculty_assignments` and `student_enrollments` tables.

## 10. Follow-up on 2026-12-06: preparing the hosted database update

The owner asked for the remaining steps, including the database updates, to be done with computer use.
- **Not available:** computer use was not connected in this session.
- **No credentials:** the backend's `.env` holds only the REST service key, which cannot change the schema, and the Supabase CLI is not signed in.
- **Result:** the migrations could not be applied from here, and no other route around that was tried. Instead, the update was made ready and checkable:

| File | What it does | How it was tested |
|---|---|---|
| `Backend/supabase/preflight/202612040001-0003_preflight.sql` | Read-only. Lists everything the three migrations rely on that the database lacks: 141 columns in 13 tables and 20 functions. Also lists any of the 32 objects they create that already exist, and a kind constraint under an unexpected name, which would otherwise silently keep refusing the new values. Accepts the hosted names `rbac_role_tier` and `lifecycle_state`. | Generated from a local copy built from the 34 migrations before `202612040001`. On that copy: 0 rows. On a fully migrated copy: exactly the 32 "already exists" rows. With a renamed constraint: both constraint problems reported. |
| `Backend/supabase/rollback/202612040001-0003_down.sql` | Undoes all three migrations. | Generated from a schema diff of the before and after copies (6 new tables, 26 new functions, 2 replaced functions, 3 new triggers, 2 replaced constraints). Applied to the after copy, it left a schema identical to the before copy, including function grants. |
| `docs/runbooks/APPLY_MIGRATIONS_2026-12-04.md` | Owner steps: back up, preflight, apply in order, re-run the preflight as the check, undo if needed. | Reviewed against the files above. |

**Commits:**
- `24c1b05`, the office-visit work;
- `2cb4739`, this report's work;
- one follow-up commit with these three files.

The push was refused by the session's permission check and is left to the owner.

**Not done:**
- the hosted migrations themselves;
- the deployment of the test website and the preview APK, which wait for the migrations.

## 11. Follow-up on 2026-12-06: hosted update applied, test website and API redeployed, APK started

**Database (done by the owner in the Supabase Dashboard, following the runbook):**
- **Preflight before:** one row, `different column type | public.advising_ticket_pipeline.state | repository text, live lifecycle_state`. This is the expected row from runbook step 2; it was shown safe on a local copy typed the same way (155 suite checks passed).
- **Applied** `202612040001`, `202612040002` and `202612040003`, in order, without errors.
- **Preflight after:** 33 rows, the 32 "already exists" rows plus the same expected row. This is the result runbook step 4 asks for. The hosted project is shared by Production and the test website.

**Checks re-run on the committed tree before deploying:**

| Check | Result |
|---|---|
| Backend `npm run typecheck` | passed |
| Backend `npx vitest run` | 14 files, 320 tests passed |
| Frontend `npm run typecheck` | passed |

**Test API (`cas-assist-api-test`): not redeployed.** The deploy was refused by this session's permission check, consistent with the standing rule that backend Preview deploys need the owner's approval each time. No other route was tried.
- It still serves `cas-assist-g2fi7p51r-nerkynerk.vercel.app`, created on 2026-12-03, which predates the class roster routes and the estimate snapshot recording.
- The frontend handles that: the Class rosters section shows an error with a Retry button, and the rest of the admin panel keeps working. The queue estimate still shows; only its snapshot is not kept.
- **Then redeployed, after the owner approved it:**
  - The git-visible files of `Backend/`, without any `.env` file or `.vercel/`, were deployed as a Preview: `cas-assist-5ee58vrdq-nerkynerk.vercel.app` (`dpl_Bjf5iBRbQvjr3X1LysCmkh9J5Nfk`).
  - Checked before aliasing: `/api/health` returned 200. `/api/admin/registry/class-rosters` without a sign-in returned 401, so the new route exists and is protected.
  - After aliasing `cas-assist-api-test.vercel.app`: `/api/health` returned 200, and a cross-origin preflight from the test website returned 204.
  - The view-only check below was run again against the new API, with the same result.

**Test website (`cas-assist-test.vercel.app`): redeployed** under the standing approval.
- **Rollback point:** the previous deployment `cas-assist-3jvntultf-nerkynerk.vercel.app` (`dpl_DSinyhus4NwapEtB7TxFjDEphrJi`, 2026-12-04).
- **Deployed:** the git-visible files of `Frontend/`, without any `.env` file, as a Preview built against `https://cas-assist-api-test.vercel.app`. The result is `cas-assist-335g68agt-nerkynerk.vercel.app` (`dpl_CpNiU9CK15fbLTzzFdNgASEtoxuV`).
- **Bundle checked before aliasing:** it names the test API and the hosted Supabase project, and no local host. The only `127.0.0.1` is a library's list of allowed hosts.

**View-only check on the live test website.** The test student and test staff accounts visited every route in a desktop browser, then opened the open request's detail page. The browser aborted every database or API write other than sign-in and read-only functions, so the check could not change data.

| Role | Pages | Result |
|---|---|---|
| Student | 13 routes, plus the REQ-00019 detail page | All loaded. No failed request, no page error, no write attempted. The queue estimate answered "available". `/admin` and `/analytics` returned to Home, as designed for students. |
| Staff | 18 routes and admin tabs, plus the REQ-00019 detail page | All loaded. No failed request, no page error, no write attempted. The new **Office visit** section loaded on the request ("Request an office visit"), which needs `202612040001`. `/chatbot` showed "Access restricted", as designed for staff. |

**Not checked on the live website:**
- **Class rosters and System analytics:** both are admin-only, and the test accounts have no admin. Admin1 should open both once on the test website.
- **Phones:** no mobile browser and no device check was run.
- Booking an office visit end to end was not run on the hosted site, because it writes data. It was verified on the local stack (`docs/reviewer/OFFICE_VISIT_APPOINTMENTS.md`).

**Preview APK:**
- `Frontend/app.json` was bumped to version `1.1.7`, versionCode `18`.
- EAS build `4669f42c-a95b-49aa-8f39-7d3af640df40` (profile `preview`) started at 09:35 and **finished at 09:50**. Build page: https://expo.dev/accounts/nerkynerk/projects/CAS-Assist/builds/4669f42c-a95b-49aa-8f39-7d3af640df40 (the APK download is on that page).
- **Checked after download:** the APK reports version 1.1.7, versionCode 18, package `com.daviddino.casassist` and SDK 57. Its bundle names the test API and the hosted Supabase project. It contains no service-role or secret key. The only `localhost` strings come from library and developer tooling text, and the 1.1.4 APK had them too.
- **Not done:** installing it on a phone (owner action 5 in §7).

**Rollback:**
- **Website:** `vercel alias set cas-assist-3jvntultf-nerkynerk.vercel.app cas-assist-test.vercel.app`.
- **Test API:** `vercel alias set cas-assist-g2fi7p51r-nerkynerk.vercel.app cas-assist-api-test.vercel.app`.
- **Database:** see §9.
- **APK:** Android does not install an older versionCode over a newer one. To go back, uninstall 1.1.7, then install the previous preview APK from the EAS build list.
