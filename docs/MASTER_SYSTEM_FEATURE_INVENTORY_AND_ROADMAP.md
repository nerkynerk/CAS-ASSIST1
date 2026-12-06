# CAS ASSIST — Master feature inventory, roadmap and progress tracker

The single authoritative tracker for the current specification,
[`specification/CAS-ASSIST1-Full-Implementation-Prompt.txt`](specification/CAS-ASSIST1-Full-Implementation-Prompt.txt).
The earlier chatbot-era specification is preserved at [`archive/FINAL_MASTER_INSTRUCTIONS.md`](archive/FINAL_MASTER_INSTRUCTIONS.md).
The November 26 inventory, roadmap and progress files are historical snapshots.

Release targets: native Android APK, installable iOS PWA (Safari, Add to Home Screen), responsive student browser,
responsive staff, faculty and administration web portals. Native iOS builds, TestFlight and the App Store are out of this release.

Status: ✅ verified · 🟡 partial · ⏳ not started · ⛔ blocked on an owner action · 🔍 needs an institutional decision.
Evidence levels, never merged: **Local** (tests, typecheck, lint, export on this machine) · **Hosted** (Preview deployment
and hosted database) · **Device** (observed on a physical phone). A requirement is complete only with the evidence it needs.

---

## Session handoff (update at every session boundary)

**Latest (December 6, 2026): defense readiness, local.** Built on branch `feat/office-visit-appointments` and committed locally; not pushed (the push was refused in-session).
- **Changes:**
  - Admin1 class-roster import (G-01, FR-23, migration `202612040003`), so faculty classes and room-change recipients come from CAS data;
  - System analytics now reads real fields and shows office-hour queue figures for the chosen period (G-02, part of G-03);
  - start estimates are kept and compared with when requests were opened (G-08, migration `202612040002`);
  - the ISO/IEC 25010 evaluation instrument and scoring script (G-18);
  - owner runbooks for a separate test database (G-17) and for loading official CAS documents (G-04).
- **Evidence (Local):**
  - backend typecheck and the full Vitest run, including every SQL suite on PGlite;
  - every migration applied to an embedded PostgreSQL 17;
  - a browser check against a local copy, with every other host blocked: Admin1 previews a file with a bad row, applies the corrected file, and faculty and a student then see their classes.
- **Hosted (December 6):** the owner applied the three migrations (O12). The test website was redeployed and checked view-only as the test student and staff member: every page and the request detail loaded, including the new Office visit section. Preview APK 1.1.7 was built on EAS (build `4669f42c`).
- **Test API (December 6):** redeployed with the owner's approval (O13).
- **Not done:** Admin1 opening Class rosters and System analytics on the test website, a phone test, collecting survey responses. Change report: `docs/reviewer/DEFENSE_READINESS_2026-12-06.md`.

**Before that (November 30, 2026): interface pass over the web app.** Every screen of the four roles was reworked in
presentation only: no new features, routes, permissions, API, database or dependency changes. Queue places are drawn as a
numbered line, requests use one lifecycle rail, and rooms use door plates. Lists replace stacked cards, forms open in
place, and failed loads no longer look empty. Motion answers actions only and respects reduced motion. Frontend defects
fixed on the way: System analytics checked `/health` instead of `/api/health` and showed a queue load that was always 0;
the knowledge version history never finished loading when empty. Evidence (Local): frontend typecheck, lint, web export
and Android bundle; 112 scripted checks with a mocked API; 252 layout renders (360 to 1440 px); 168 axe runs (two minor
naming items left); the same screens in WebKit and Firefox, and the 112 checks in WebKit. Evidence (Hosted): Preview `cas-assist-kyd3dmlgd` behind https://cas-assist-test.vercel.app, opened view
only as the test student and test staff with every call 200 and no records changed. Not verified: an Android phone or
emulator, a real iPhone, screen readers, faculty and administrator on the hosted project, and saving actions on hosted data.
Preview APK 1.1.4 (versionCode 15): EAS build `9a91e0b0-b41a-4962-83ee-4cb2878dac64` finished (124 MB); inspected: version 1.1.4, the
new interface text, the test backend address and only the public Supabase key. Not yet run on a phone (O5). Production is
unchanged. Change report: `docs/reviewer/INTERFACE_PASS_WEB_UI.md`. Work between this entry and the next one is recorded in
`docs/reviewer/UI_POLISH_NAV_TRANSITIONS_LANDING.md` and `docs/reviewer/SERVICE_FEATURES_IMPLEMENTATION.md` (APK 1.0.5 to 1.1.3).

**Previous (November 29, 2026): phone layout fixes, notices first.** From the owner's second phone test: the New request form was fixed at 480 px and ran off a phone screen; it now stacks at full width under 720 px. The request detail page and the student Home drew one card over another when their columns stacked (Files over Status history; "Find an answer" over "Start a request"); stacked columns now take their content height. Official notices now come first on the student and faculty dashboards (shared `components/dashboard/dashboard-notices.tsx`). Profile no longer shows an empty "Registrar record" heading. Evidence: frontend typecheck, lint and web export; signed in as the test student against the hosted project at 360 px and 1440 px (form, list, detail, Home, Profile). Faculty dashboard checked by typecheck only (no faculty test account). Preview APK 1.0.4 (versionCode 5): EAS build `8e5ac8a7-3a4d-4651-a309-326c3a69486c` finished (123 MB); inspected: version 1.0.4, the notices section and the test backend address in the bundle. Not yet run on a phone (O5). Change report: `docs/reviewer/PHONE_LAYOUT_AND_NOTICES_FIRST.md`.

**Earlier the same day: phone feedback fixed, profile photos.** From the owner's first phone test:
(1) Push alerts did not appear. The phone registered its push token correctly, but Expo rejected all three sends with
`InvalidCredentials`: the FCM v1 key is not in EAS yet (O3). No code change needed; the channel is already high
importance with sound and vibration. (2) The Android tab bar was a weak blur over transparency; it is now a custom
solid dock identical to the phone-browser dock (`components/app-tabs.tsx`) and hides while the keyboard is open.
(3) The keyboard covered fields: Android now draws edge to edge, so `adjustResize` no longer resizes the window. Form
screens use `react-native-keyboard-controller` through `components/ui/keyboard.tsx` (plain views on web): sign-in,
registration, password reset, activation, requests and request detail, documents, profile, updates, calendar, faculty
dashboard, admin panels, and the assistant. (4) Profile photos: add, change or remove in Profile; cropped square,
resized to 512 px and re-encoded (drops location metadata); private bucket, visible to the owner and CAS office staff;
migration `202611290001_profile_photos.sql` (O11). The same migration closes a gap found on the way: people could
directly change their own email and student number; direct updates are now limited to display name and photo.
Evidence: 19/19 SQL suites (new `profile_photos.sql`), frontend typecheck and lint, web and Android bundles, a local
prebuild showing camera and microphone permissions removed, Profile signed in on the hosted project without the
migration ("not available yet", sign-in unaffected). Test website redeployed. Preview APK 1.0.3 (versionCode 4): EAS
build `ab0ec56c-64d7-4f5a-adfa-dde2a6e66324` finished (117 MB); inspected: keyboard controller and photo code in the
bundle, test backend address, Firebase config, `cas-assist` channel, notification and vibration permissions present,
camera and microphone permissions absent. Not yet run on a phone.

**Earlier the same day: public test version online.** Test website https://cas-assist-test.vercel.app and test
backend https://cas-assist-api-test.vercel.app (Vercel Preview deployments with fixed aliases; Production
https://cas-assist.vercel.app unchanged). Preview settings changed: the website's backend address and the backend's
allowed web address now point at each other's test alias. Evidence: backend health 200; CORS allows the test site and
refuses other origins (403); unauthenticated API calls refused; signed in as the test student on the test site at
390 px and 1440 px (Home, Services, Requests, inbox), queue estimate served by the test backend (200), no "not
configured" notice. Firebase Android app registered (O2 done); EAS preview now holds `GOOGLE_SERVICES_JSON` and the
test backend address; app version 1.0.2 (versionCode 3). First push-capable preview APK: EAS build
`98bc588e-b811-43fa-8ee2-abd5bbb9b6c7` finished (115 MB, signed with the existing EAS keystore). Inspection of the
downloaded APK: Firebase project and sender id present in the resource table, `cas-assist` default channel in the
manifest, notification icon and color, seal launcher icons and splash present, JavaScript points at the test backend
(no `localhost`). Not yet run on a phone (O5).

**Earlier the same day:** Android push and APK build preparation, local (Phase 8/10 items
pulled forward so the first test APK can receive push). The backend now sends native notifications at high priority
on the app's `cas-assist` channel (previously Android put them silently in its default channel). `app.json` names that
channel as the default and sets a status-bar notification icon and accent color. The Android launcher icon, themed
icon and splash image were still Expo's template logo; they now use the CAS seal. Evidence: new
`Backend/test/push-dispatcher.test.ts` (2 tests), backend 280/280 unit tests and typecheck; a local
`expo prebuild --platform android` produced the default-channel and icon entries in the manifest, notification icons
at every density, and seal launcher and splash images (generated folder removed afterwards; `package.json` scripts
restored). Device delivery still needs O2, O3 and a phone (O5).

**Previous milestone (November 28, 2026):** Phase 5 student navigation, local. Students have Home, Requests,
Services and Profile on the Android app, phone browser and desktop browser; the inbox opens from a header bell (every
role); a Services directory and a class schedule screen exist; Home dropped its number strip, tile grid and floating
assistant button. Evidence: frontend typecheck, lint, web export, Android bundle, and browser screenshots signed in as
the test student against the hosted project (phone 390 px and desktop 1440 px).

**Earlier the same day:** hosted database migrated through `202611280014` (owner action O1).
Read-only checks on the hosted project pass: `npm run verify-remote` (core tables, queue analytics, admin auth),
`npm run verify-knowledge-base` (no drafts readable by students or staff), and the new
`npm run verify-registry-hosted` (13/13: Registry and invitation tables present, keyword-only knowledge chunks,
Registry functions refuse anonymous and student callers, students read no Registry, invitation or roster rows).
The deployed app still runs the previous code; browser acceptance needs a Preview deployment (O9).

**Before that:** Phase 4 registry lifecycle, local (Phases 2–3 also local).
Students see their locked registrar record in Profile and report mistakes; Admin1 replies and closes reports. Per term,
Admin1 sees who has student access without being enrolled (including accounts that predate the registry), confirms the
roster is complete, and only then can end access (membership ends, account read-only, audited, notified). Returning
students are re-approved from the next roster. Permanent account deletion is Admin1-only. A separate migration makes
current-term enrollment part of student access, active only after a roster is confirmed complete.
Evidence: 18/18 SQL suites (new: `registry_lifecycle.sql`); backend 296/296 Vitest tests, typecheck, build, production
audit clean; frontend typecheck, lint, web export.

**Next executable task:** device push test: install the preview APK on an Android phone (O5), upload the FCM v1 key
(O3), then have a staff account change a student's request status and confirm the phone shows the notification and
opens the request. Hosted acceptance of Phases 2–4 on the test website. Then Phase 5 continued: faculty portal navigation (§20: Overview, My Classes,
Consultations, Communications, Profile), then the staff (§21) and administrative (§22) groups.
Phase 4 remainder: session revocation (see the Phase 4 note).

**Owner actions outstanding**

| # | Action | Blocks | Exact steps |
|---|---|---|---|
| O1 | ✅ Done November 28: apply migrations to the hosted database | Hosted Registry, every workflow from the review-fix pass | Applied `202611260001` and `202611280001`–`0014`; verified with the read-only scripts above. Original steps: back up first. Apply in order: `202611260001`, `202611280001` … `202611280014` (from `Backend/supabase/migrations/`). Do not run a blanket `supabase db push`. Apply `202611280015_semester_access_gate.sql` only after you approve it: it redefines `has_active_cas_access()` (inactive until Admin1 confirms a current-term roster complete). |
| O1 note | Hosted schema drift (November 28) | — | `202611260001` was already applied. The hosted registry uses `rbac_role_tier` and `lifecycle_state` (same labels as the repository's `app_role` and `account_lifecycle`). The pending migrations now compare roles as text, store knowledge audiences as checked text, and pause ticket triggers by lookup, so they run on either schema. `Backend/supabase/preflight/pending_migrations_dependency_check.sql` (read-only) found no other drift. Hosted `vector` lives in `public`, not `extensions`; the optional embeddings (dense) retrieval was removed instead of adapted, as the specification excludes external AI services (keyword search evaluation unchanged: held-out hit@1 100%, confident-wrong 0%). All of `202611280001`–`0014` are now applied on the hosted database. |
| O2 | ✅ Done November 29: register the Android app in Firebase project `cas-assist` | Android push (Phase 8/10) | Done from the terminal after the owner signed in: app `CAS Assist` (`com.daviddino.casassist`) registered (the project had no apps), `Frontend/google-services.json` saved (git-ignored, excluded from the website upload), and uploaded to EAS as the secret file variable `GOOGLE_SERVICES_JSON` (preview). Original steps: **Command-line route (preferred, November 29):** in a VS Code terminal run `npx firebase-tools login` and, from `Frontend/`, `npx eas-cli login`; Claude then does the registration, download and upload below from the terminal. **Console route:** in the [Firebase console](https://console.firebase.google.com/project/cas-assist/overview), check whether an Android app with package **`com.daviddino.casassist`** already exists; reuse it if so. Otherwise add an Android app with exactly that package. Download `google-services.json` and save it as `Frontend/google-services.json` (it is git-ignored). For EAS cloud builds, also run `eas env:create --environment preview --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --visibility secret` from `Frontend/`. Keep Spark and Analytics off. |
| O11 | Apply `202611290001_profile_photos.sql` | Profile photos; closes direct edits of email and student number | Back up first. In the Supabase SQL Editor run the file from `Backend/supabase/migrations/` (independent of `0015`). If the editor rejects the storage policies, create the three `profile_photos_*` policies in Dashboard → Storage → Policies with the expressions in the file. Then tell Claude, who verifies read-only and tests an upload on the test website. |
| O3 | Upload the FCM v1 key to EAS (**blocking push, November 29**: Expo answered `InvalidCredentials` for every send) | Android push delivery | Firebase console → Project settings → Service accounts → Generate new private key. Keep the JSON out of chat and Git. From `Frontend/`, run `eas credentials` → Android → `preview`/production profile → Push Notifications: FCM V1 → upload the JSON (or on expo.dev: project → Credentials → Android → `com.daviddino.casassist` → FCM V1 service account key). Then delete your local copy. Not needed for the build itself; needed before the first test notification. |
| O4 | Decide the invitation email sender | Real invitation delivery (Phase 3) | Supabase's built-in mailer only delivers to project team members, which is enough for controlled tests. For ~1,000 students choose: NEU SMTP (needs NEU IT), or a transactional provider on a domain you control (free tiers cap daily volume; purchase needs approval). |
| O5 | Physical devices | Device evidence (Phases 8, 10, 11) | One Android phone with the preview APK; one iPhone on iOS 16.4 or later for the Home Screen PWA. |
| O6 | Backend settings for invitations (after O4) | Sending invitations from the portal | In the backend Vercel project, set `SMTP_URL`, `INVITE_FROM` and `PUBLIC_APP_URL` (all three), optionally `INVITE_DAILY_LIMIT`. No routing or Supabase redirect change is needed: the frontend already serves every path, and activation does not use Supabase email links. Environment changes need your approval. |
| O8 | Approve the semester access gate | Term-based student access (Phase 4) | Read `Backend/supabase/migrations/202611280015_semester_access_gate.sql`. It redefines `has_active_cas_access()` so that, once Admin1 confirms the current term's roster complete, only students enrolled in that term keep student access (faculty and staff are unaffected; nothing changes before that confirmation). If you approve, run it in the SQL Editor like the others. |
| O9 | ✅ Done November 29: Preview deployment | Hosted (browser) acceptance of Phases 2–4 | Test website https://cas-assist-test.vercel.app and test backend https://cas-assist-api-test.vercel.app (fixed aliases; Production untouched). To refresh after changes: deploy each project as a Preview again and move its alias (`vercel alias set <new deployment> <alias>`). The website is deployed from a clean copy of the Git-visible `Frontend/` files with explicit public build settings, because the `cas-assist` project uploads files outside its root folder. Original step: say "deploy Preview". Preview deployments use the hosted database (now migrated) but leave the Production site unchanged. Promotion to Production is a separate approval. |
| O10 | Provide the CAS directory and official contact details | "CAS directory" and accurate contact entries in Services (§18.3) | Send (or have the CAS office confirm) the offices, people or roles students should contact, with official email addresses, phone or local numbers, rooms and office hours. Until then Services shows only the provisional office-hours article, which tells students to confirm posted hours. |
| O12 | ✅ Done December 6: apply `202612040001`, `202612040002` and `202612040003` | Office visits, estimate accuracy and class rosters on the hosted site; deploying the current frontend | Applied by the owner in the SQL Editor on the hosted project (shared by Production and the test website), following `docs/runbooks/APPLY_MIGRATIONS_2026-12-04.md`. Preflight before: the one expected `advising_ticket_pipeline.state` type row. After: the 33 expected rows. The test website was then redeployed and checked view-only. Undo script if ever needed: `Backend/supabase/rollback/202612040001-0003_down.sql`. Report: `docs/reviewer/DEFENSE_READINESS_2026-12-06.md` §11. |
| O13 | ✅ Done December 6: redeploy the test API (`cas-assist-api-test`) | Class rosters and estimate-accuracy recording on the test website | Approved by the owner. Deployed as `cas-assist-5ee58vrdq-nerkynerk.vercel.app` and aliased; `/api/health` 200, the class roster route answers 401 without a sign-in, and the test website passed the view-only check again. Rollback: alias back to `cas-assist-g2fi7p51r-nerkynerk.vercel.app`. |
| O14 | Apply `202612060001_class_removal_and_current_term.sql`, then approve a test API redeploy | Removing classes; schedules showing only the current term's classes (deploying the frontend that contains them) | Back up first. In the SQL Editor run `Backend/supabase/preflight/202612060001_preflight.sql` (read-only): no `problem` rows means ready, and the `effect` rows show which terms' classes will leave schedules. Then run the migration. Undo if ever needed: `Backend/supabase/rollback/202612060001_down.sql`. |
| O7 | Scheduled delivery (optional) | Invitations going out with no admin page open | Set `WORKER_SECRET` (32+ random characters) on the backend and schedule `POST /api/internal/deliveries/invitations` with header `x-worker-secret` every few minutes (Supabase pg_cron + pg_net, or a Vercel cron). |

---

## Platform identity (verified November 28, 2026)

| Item | Value | Evidence |
|---|---|---|
| Expo app root | `Frontend/` (npm, Expo SDK 57, React Native 0.86) | `Frontend/package.json` |
| Android application ID | **`com.daviddino.casassist`** | `npx expo config --type public` → `android.package`; no `android/` directory, no profile or variant override in `eas.json` |
| EAS project | `2e1e85ce-3ff4-4ad1-81b0-5cd920ae1cd0`, owner `nerkynerk` | resolved `extra.eas.projectId` |
| Firebase project | `cas-assist` (Android FCM v1 only) | specification §4.5; Android registration not yet confirmed (O2) |
| Firebase client file | `Frontend/google-services.json` locally, `GOOGLE_SERVICES_JSON` EAS file variable in the cloud | `Frontend/app.config.ts` adds `android.googleServicesFile` only when one exists |
| APK profile | `preview` → `buildType: apk`, `environment: preview` | `Frontend/eas.json` |
| Native JS bundles | Android and iOS bundles compile | `expo export --platform android --platform ios` (November 28) |

---

## Requirement tracker

### Phase 1 — Baseline (§5) ✅ Local

Branch `octup/safe-enhancements`, large uncommitted working tree from the review-fix pass preserved. Existing foundations
reused: Admin1/Admin2 authority (`cas_admin.authorities`, `get_admin_authority_context`, `authorizeAdminAction`),
service-only `security definer` account functions with append-only audit, PGlite SQL test harness.

### Phase 2 — Registrar-verified Student Registry (§8–10) 🟡 Local verified; hosted schema applied, browser acceptance needs O9

| Requirement | Status | Implementation | Evidence |
|---|---|---|---|
| Academic terms, one current term | ✅ Local | `academic_terms`, `registry_save_term` | SQL suite: terms block |
| Permanent registrar identity | ✅ Local | `student_registry` (unique student number and institutional email, optional account link) | SQL suite |
| Semester eligibility history | ✅ Local | `student_term_enrollments` (one row per student per term) | SQL suite: next-term block |
| CSV upload, template, structure checks (type, size, encoding, columns, field count, ≤5,000 rows) | ✅ Local | `Backend/src/services/roster-csv.ts`, `POST /api/admin/registry/imports`, `GET /template.csv` | `test/roster-csv.test.ts` |
| Value validation and cross-checks (domain, student number, programs, year, status, term, duplicates, registry and account conflicts, staff/faculty accounts) | ✅ Local | `cas_internal.classify_roster_batch` | SQL suite: every classification |
| Preview with counts and reasons; no changes before confirmation | ✅ Local | `registry_stage_import`, `registry_get_import`, `RosterReview` | SQL suite; frontend typecheck |
| Confirmation revalidates under a registry lock; idempotent | ✅ Local | `registry_confirm_import` (advisory lock, re-classify, apply) | SQL suite: stale preview, confirm twice |
| Same file twice → same batch | ✅ Local | unique `(term_id, file_sha256)` | SQL suite |
| Existing account reconciliation (link on exact email and compatible student number only) | ✅ Local | classification + confirm | SQL suite |
| Error report download, formula-safe | ✅ Local | `GET /imports/:id/issues.csv`, `csvCell` | route and parser tests |
| Import history, student lookup | ✅ Local | `registry_list_imports`, `registry_search_students`, `RegistryPanel` | SQL suite; frontend typecheck |
| Admin1-only writes, Admin2 read-only, enforced in backend and database | ✅ Local | `manage_registry` action; `cas_internal.require_primary_admin` | route tests; SQL suite |
| Audit without student details | ✅ Local | `audit_events` (`academic_term`, `roster_import`) | SQL suite |
| 1,000-row roster | ✅ Local | set-based staging, per-row classification | SQL suite (PGlite) |
| Concurrent conflicting imports | 🟡 | Advisory lock and unique constraints by construction | PGlite cannot run parallel transactions; needs a real Postgres |
| Web portal screen | 🟡 Local | Management → Student Registry (`registry-panel.tsx`, `registry-import.tsx`) | typecheck, lint, export; browser acceptance needs O9 |

### Phase 3 — Invitations and onboarding (§11–13) 🟡 Local verified; hosted schema applied; real email ⛔ O4/O6; browser acceptance needs O9

| Requirement | Status | Implementation | Evidence |
|---|---|---|---|
| Invite one, selected or a whole confirmed roster; only enrolled students without an active account | ✅ Local | `registry_queue_invitations`; Import → "Invite students from this roster"; Find a student → Invite | SQL suite |
| One invitation in flight per student; no duplicates | ✅ Local | partial unique index `student_invitations_one_open` | SQL suite |
| Lifecycle Queued → Sent/Failed → Accepted, Expired, Revoked, separate from account and enrollment | ✅ Local | `student_invitations.status` | SQL suite |
| Secure, single-use, expiring, revocable, replay-proof tokens; only SHA-256 stored; never logged | ✅ Local | `services/invitations.ts`, `invitation_accept` | `invitations.test.ts`, SQL suite |
| Durable delivery with retries, daily cap, concurrent-safe claiming | ✅ Local | `registry_claim_invitations` (SKIP LOCKED, backoff, stale reclaim), `/invitations/process`, worker endpoint | SQL suite, route tests |
| Provider acceptance not presented as receipt | ✅ Local | Invitations view wording; `sent` = accepted by provider | review |
| Web activation screens: incomplete, invalid, expired, revoked, used, details review, password, confirmation | ✅ Local | `components/auth/activation-screen.tsx`, `lib/activation.ts`, gate in `app/_layout.tsx` | typecheck, lint, export; browser acceptance needs O9 + O6 |
| Mailbox control proven by the emailed link | ✅ Local | link in URL fragment; `email_confirm` only after token check | route tests |
| Locked registrar fields; editable preferred name | ✅ Local | registrar details read-only on activation; student number copied from registry | SQL suite |
| Existing account reconciliation | ✅ Local | link without changing its password; conflicts refused | route tests, SQL suite |
| Deterministic cross-check: Ready, Awaiting profile, Awaiting activation, Identity conflict, Enrollment conflict, Invalid membership, Needs review | ✅ Local | `cas_internal.registry_readiness`, `registry_approval_queue` | SQL suite |
| Admin1 bulk approval with server-side revalidation, membership from the roster, audit and notification | ✅ Local | `registry_approve_students`; Approvals view | SQL suite |
| Report incorrect information | ⏳ | Phase 4 task 1 | — |
| Public self-registration retirement | ⏳ | After hosted acceptance and approval (§32); Auth sign-up setting is an owner action | — |
| Real email delivery to students | ⛔ | SMTP sender implemented (nodemailer) | needs O4 + O6 |
### Phase 4 — Semester lifecycle and account administration (§12.1, §14–15) 🟡 Local verified; hosted schema applied except the gate (O8)

| Requirement | Status | Implementation | Evidence |
|---|---|---|---|
| Locked registrar record in Profile; Report incorrect information; Admin1 reply | ✅ Local | `my_registry_record`, `report_registry_correction`, `registry_resolve_correction`; `profile/registrar-record.tsx`; Registry → Reported mistakes | SQL suite |
| Term reconciliation: missing, not enrolled, no registrar record | ✅ Local | `cas_internal.term_access_gaps`, `registry_term_reconciliation`; Registry → Term reconciliation | SQL suite |
| Mass changes only after Admin1 confirms the roster is complete; an incomplete roster changes nothing | ✅ Local | `registry_confirm_roster_complete` (refused while imports wait), `registry_end_student_access` | SQL suite |
| Ending access keeps history (membership ends, read-only, audited, notified) | ✅ Local | `registry_end_student_access` | SQL suite |
| Returning students re-approved from a later roster | ✅ Local | readiness "Returning student"; approval restores state and membership | SQL suite |
| Continuing students keep one identity; year, block and program recorded per term | ✅ Local | Phase 2 model | `student_registry.sql` |
| Semester eligibility in `has_active_cas_access()` | 🟡 Local; hosted needs approval | `202611280015_semester_access_gate.sql`, active only with a complete current-term roster | SQL suite (before and after; faculty unaffected) |
| Admin1-only permanent deletion (§15.1) | ✅ Local | `admin_delete_account`, `authorizeAdminAction`, portal | route, authority and SQL tests |
| Session revocation | ⏳ | Revoking access already blocks sign-in (ban) and every data request (database checks). A separate "sign out everywhere" needs deletion of Supabase Auth sessions; the hosted project's permissions for that must be checked first. | — |

### Phase 5 — Information architecture and UI/UX (§17–22) 🟡 Student navigation done locally; faculty, staff and admin next

| Requirement | Status | Implementation | Evidence |
|---|---|---|---|
| Student navigation Home, Requests, Services, Profile on phone app, phone browser and desktop browser (§18) | ✅ Local | `components/app-tabs.tsx` (native tabs), `app-tabs.web.tsx` (phone dock, desktop rail) | typecheck, lint, web export, Android bundle, browser screenshots (phone and desktop) |
| Header bell with unread count opens the inbox, for every role (§18, §18.5) | ✅ Local | `components/notification-bell.tsx`, `components/app-header.tsx` (native header and phone web header) | same; badge uses the rail's high-contrast colors (white on orange failed contrast) |
| Services directory (§18.3) | 🟡 Local | `components/services/services-screen.tsx` (`/services`): advising, documents, class schedule, room changes, calendar, announcements, FAQ, Ask CAS AI (until Phase 9), office hours and contact; search opens the FAQ | Appointments and service queue join in Phase 7. CAS directory ⛔ needs institutional directory data (O10). |
| Class schedule screen (§19.5) | ✅ Local | `components/classes/class-schedule-screen.tsx` (`/classes`), reusing the Home class card opened on the full term | typecheck, screenshots |
| Home shows actionable items only (§17.3, §18.1) | ✅ Local | Removed the four-number strip (mostly zeros; each figure already had its own section or the bell) and the shortcut-tile grid (now Services); added academic search | screenshots |
| One entry point for the assistant (§17.2 rule 12) | ✅ Local | Removed the floating Ask CAS AI button, which covered list content on phone and desktop; the assistant stays listed in Services until Phase 9 retires it | screenshots |
| Deep links into Updates and FAQ | ✅ Local | `/explore?show=room` or `announcements`; `/faq?q=`; FAQ search matches every word and ranks title, summary and keyword matches first ("office hours" now lists the office-hours article first) | typecheck, screenshots |
| Native tab bar respects the gesture bar | ✅ Local (device check O5) | Tab bar height adds the bottom safe-area inset | Android bundle; device evidence pending |
| Faculty portal: Overview, My Classes, Consultations, Communications, Profile (§20) | ⏳ Next | — | — |
| Staff portal groups (§21) and administrative portal groups (§22) | ⏳ | — | — |
| Notification preferences in the inbox (§18.5) | ⏳ Phase 8 | — | — |
### Phase 6 — Academic workflow completion (§19, 26, 30) 🟡 Local
Threads, Action Required replies, attachments, assignment, notes, idempotent submission, room changes and announcements
were built in the review-fix pass (migrations `202611280001`–`0011`); hosted schema applied November 28; browser acceptance needs O9.
*Update 2026-12-06:* class rosters are 🟡 Local. Admin1 imports them under Student Registry → Class rosters, with a preview before anything is saved and Admin1-only writes (migration `202612040003`, PRD §15). Faculty classes and room-change recipients now come from that data instead of the seed script. Hosted migration: applied December 6 (O12); test API redeployed the same day (O13).

*Update 2026-12-06 (later):* class removal and current-term schedules are 🟡 Local (migration `202612060001`, owner action O14). Admin1 removes a class under Class rosters → Classes in this term; schedules and room changes cover only the current term. Report: `docs/reviewer/CLASS_REMOVAL_AND_CURRENT_TERM_2026-12-06.md`.
### Phase 7 — Appointments and virtual queues (§27–28) ⏳
*Update 2026-12-04 (owner decision, PRD FR-26):* office visits booked from an existing advising request are 🟡 Local:
staff offer times on the request, the student books, capacity is enforced on the server and check-in joins the existing
desk line (migration `202612040001`). Tested on isolated local databases only; hosted migration needs approval. The
rest of §27–28 (standalone booking, faculty consultations, reminders, student-issued queue numbers) is not approved.
### Phase 8 — Notifications and push (§29) 🟡 Local
Inbox, push outbox with claim/reclaim, Web Push and Expo push exist. Done locally (November 29): Expo messages carry
the `cas-assist` Android channel and high priority (`push-dispatcher.test.ts`); `app.json` sets that channel as the
default plus the notification icon and color. Missing: scheduled drain, Expo receipts (checking them later needs a
migration to keep ticket ids pending), preferences, token refresh. Device delivery ⛔ O2, O3, O5.
### Phase 9 — Lightweight intelligence; chatbot retirement (§23–25) ⏳
*Update 2026-12-04 (owner decision, PRD §14):* the chatbot is **not** retired. The closed-domain assistant and its
"Ask CAS staff" escalation stay for the final evaluation; the retirement items in §23 are not adopted.
### Phase 10 — Android APK and iOS PWA (§34) 🟡
Android identity verified; Firebase wiring prepared (`app.config.ts`). Launcher icon, themed icon and splash use the
CAS seal instead of Expo's template logo (November 29, verified in a local prebuild). Known phone fixes: tab bar safe area, theme
persistence, native retry, foreground refresh, secure session storage, iPhone keyboard insets, unused native modules.
### Phase 11 — Security and acceptance testing (§36) ⏳
### Phase 12 — Research alignment (§40) ⏳
*Update 2026-12-06:* two research items are 🟡 Local.
- **Objective 5, estimate accuracy:** start estimates are kept and compared with when requests were opened (mean and median error in office minutes on System analytics; migration `202612040002`).
- **Objective 6, ISO/IEC 25010 evaluation:** the instrument and scoring are ready (`docs/evaluation/ISO_25010_EVALUATION_INSTRUMENT.md`, `npm run evaluate:iso25010`). No responses have been collected yet.

## 20. Owner-noted backlog — 2026-11-29

Recorded on the owner's request. **None of these is approved for implementation yet.**

1. **Messages on document requests** `[RECOMMENDED, owner noted]`
   - The student and authorized staff exchange messages on a document request. Action Required asks the student for something, and the student replies there.
   - Push and in-app notifications for replies and status changes.
   - Reuses the advising thread pattern.
   - Needs a new hosted table with access rules (owner student and authorized staff only), so it needs database approval.
   - It must come before item 2, because it replaces "Document follow-up" as the way to ask about an existing document request.
2. **Remove the advising/document overlap (option 1).**
   - Deactivate the `document_request` ("Document follow-up") advising category. Existing tickets stay readable.
   - Point document concerns to Document requests.
   - Needs one hosted data change.
3. **Approved and built, November 29, 2026:** items 1 and 2, plus the "you're almost up" alert, overdue flags, required-notice acknowledgement, confirm-before-closing (reopens within 7 days) and the office status banner. See `docs/reviewer/SERVICE_FEATURES_IMPLEMENTATION.md`.
   - Migration `202611290002_service_features.sql` is waiting for the owner to run it (O12).
   - Deployment follows the migration.
