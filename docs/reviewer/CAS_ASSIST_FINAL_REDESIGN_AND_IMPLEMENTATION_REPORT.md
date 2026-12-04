# CAS ASSIST — Final redesign and implementation report

Living report for the current specification
([`docs/specification/CAS-ASSIST1-Full-Implementation-Prompt.txt`](../specification/CAS-ASSIST1-Full-Implementation-Prompt.txt)),
updated at each milestone. Requirement-level status and the session handoff are in
[`docs/MASTER_SYSTEM_FEATURE_INVENTORY_AND_ROADMAP.md`](../MASTER_SYSTEM_FEATURE_INVENTORY_AND_ROADMAP.md).

Last update: November 28, 2026, milestone **Phase 4 registry lifecycle (local)**.
Nothing was committed, deployed or applied to the hosted database.

## 1. Repository baseline

- Branch `octup/safe-enhancements`; 175 uncommitted paths from the earlier review-fix pass, preserved.
- Expo SDK 57 / React Native 0.86 app in `Frontend/`; Express 5 API in `Backend/`; Supabase migrations and PGlite SQL suites in `Backend/supabase/`.
- Reused: Admin1/Admin2 authority (`cas_admin.authorities`, `get_admin_authority_context`, `authorizeAdminAction`),
  service-only `security definer` functions with audit, `audit_events`, `cas_programs`, `users_account_registry`, the shared UI kit.
- Android identity checked before any Firebase step: application ID `com.daviddino.casassist`, EAS project
  `2e1e85ce-3ff4-4ad1-81b0-5cd920ae1cd0`; no `android/` directory and no profile override. Firebase project `cas-assist` is separate.

## 2. Changes implemented (this milestone)

Registrar-verified Student Registry: academic terms, roster CSV upload with validation and reconciliation preview,
confirmation with revalidation, import history, held-back-row report, student lookup. Admin1 writes, Admin2 reads.

## 3–4. Student Registry and registrar CSV import

- **Model.** `academic_terms` (one current), `student_registry` (permanent identity), `student_term_enrollments`
  (eligibility per term), `roster_import_batches`, `roster_import_rows`. Existing account and membership tables are unchanged.
- **Flow.** Choose a term (or add one) → choose the CSV → the backend checks structure → the database classifies every row
  as new, update, no change, duplicate, invalid, conflict, not eligible or needs review, with reasons → Admin1 confirms or cancels.
- **Safety.** The preview changes nothing. Confirmation takes a registry-wide advisory lock and re-classifies every row
  before applying, so a stale preview cannot insert outdated or duplicate students. The same file for the same term is
  one batch. Confirming twice is a no-op. Uploaded values are untrusted: unknown columns (for example a `role` column)
  are ignored and reported; nothing in a roster can set roles or authority.
- **Reconciliation.** An existing account is linked only on the exact institutional email with a compatible student
  number and a student role. Staff, faculty and administrator accounts, mismatched student numbers and accounts already
  linked elsewhere are conflicts. Archived accounts need review.
- **Exports.** The held-back-row report and the template escape cells that a spreadsheet could run as formulas.

## 5. Invitation workflow

- **Data.** `student_invitations` (migration `202611280013`) records each invitation's delivery state separately from
  the account and the enrollment: queued, sending, sent, failed, accepted, expired, revoked. One invitation per student
  can be in flight.
- **Tokens.** Created by the backend at send time: 32 random bytes, base64url. Only the SHA-256 is stored; the token is
  never logged. The emailed link is `/activate#token=…`; the fragment is not sent to servers or put in referrers. Links
  work once, expire after 7 days, stop working when resent, and can be revoked with a reason.
- **Delivery.** `registry_claim_invitations` hands out work with `FOR UPDATE SKIP LOCKED`, retries failures with a
  growing wait (at most 5 attempts), reclaims rows left by an interrupted run and respects a daily cap. The portal sends
  20 at a time in a loop; a secret-protected endpoint lets a scheduler do the same. Failure reasons are provider codes
  only. "Sent" means accepted by the provider, and the screen says so.
- **Sender.** SMTP via nodemailer (`SMTP_URL`, `INVITE_FROM`, `PUBLIC_APP_URL`), which works with NEU's mail server
  or any transactional provider. Without it, invitations stay queued and the portal says email is not set up.

## 6. Activation, existing accounts and approval

- **Activation.** A public, rate-limited endpoint checks the link; the page shows the locked registrar details and either
  sets a password (the account is created with `email_confirm` because the link proved mailbox control) or links an
  account the student already has without touching its password. Accepting copies the registrar student number to the
  account and records the preferred name. It grants no access.
- **Cross-check.** `cas_internal.registry_readiness` classifies every invited student from current facts: ready, awaiting
  activation, awaiting profile, identity conflict, enrollment conflict, invalid membership, needs review.
- **Approval.** Admin1 selects ready students; `registry_approve_students` re-checks each under the registry lock, grants
  the student role with the current-term program, year and block, writes `account_audit_events` (with registry, term and
  roster batch) and notifies the student. Stale or changed records are skipped with a reason.

## 7. Semester lifecycle and corrections

- **Corrections.** Students cannot edit registrar fields. Profile shows the registrar record with **Report incorrect
  information** (which fields, and a description; one open report at a time). Admin1 replies with resolved or dismissed
  after the Registrar fixes the source roster; the student is notified and reads the reply in Profile.
- **Reconciliation.** For any term, the portal lists students who have active student access but are not on the roster,
  are on it with a status other than enrolled, or have no registrar record at all (approved before the registry).
- **Completeness first.** Admin1 confirms a roster is complete (refused while imports are still waiting). Only then can
  access be ended, and only for students the reconciliation still lists. Ending access ends the membership and makes the
  account read-only, keeping requests and history; it is audited and the student is notified. A returning student on a
  later roster shows as ready for re-approval, which restores access with the new membership.
- **Access rule.** `202611280015_semester_access_gate.sql` adds current-term enrollment to `has_active_cas_access()` for
  students, active only once the current term's roster is confirmed complete; until then access is decided as before.
  It is a separate file because applying it to the hosted database needs explicit approval.
- **Deletion.** Permanent deletion is now Admin1-only in the database, the backend and the portal (§15.1).

## 8. Admin1/Admin2 authorization

New action `manage_registry` (untargeted, Admin1 only) in `authorizeAdminAction`. Every write function also calls
`cas_internal.require_primary_admin`; reads call `cas_internal.require_admin_authority`. All registry functions are
executable only by `service_role`; the tables have RLS on with no client grants.

## 9–14. UI/UX and portals

Management gains a **Student Registry** tab (super administrators). One primary action, **Import roster**, for Admin1;
Admin2 sees "View only". The preview leads with four figures (new, updates, no change, held back), then filterable rows
with plain-language reasons. Confirmation is a two-step inline step that states what will change.

**Phase 5, student navigation (§17–18).** Students now have the same four destinations on the Android app, the phone
browser and the desktop browser: **Home, Requests, Services, Profile**. The inbox moved out of permanent navigation into
a **header bell** with the unread count, for every role (one shared component, `notification-bell.tsx`, replaces two
copies). A new **Services** screen lists what the CAS office offers in grouped rows: academic advising, document
requests, class schedule, room changes, academic calendar, official announcements, frequently asked questions, Ask CAS AI
(until Phase 9 retires it) and office hours and contact, with a search that opens the FAQ. While a student is on any of
those screens, Services stays highlighted, so students always know where they are. Only working services are listed:
appointments and the service queue arrive with Phase 7, and a CAS directory needs institutional data (owner action O10).
Home lost its four-number strip (mostly zeros, each figure already shown in its own section or on the bell) and its
shortcut-tile grid (now Services), and gained an academic search. A **Class schedule** screen reuses the Home class card
opened on the whole term. Updates and FAQ accept links (`/explore?show=room`, `/faq?q=…`); FAQ search now matches
every word instead of one exact phrase. On Android the tab bar now adds the gesture-bar inset.
The floating Ask CAS AI button was removed: it covered list content on phone and desktop and duplicated the Services
entry (§17.2: no decorative AI widgets). FAQ results are ranked so title, summary and keyword matches come first.
The bell's badge uses the rail's yellow with dark text; the previous white-on-orange badge was below 4.5:1 contrast.
Faculty, staff and administrator navigation (§20–22) is next.

## 15–16. Chatbot retirement and intelligent capabilities — Phase 9
## 17. Academic advising — built in the review-fix pass; hosted acceptance pending
## 18. Appointments and queues — Phase 7
## 19–20. Notifications, Android FCM v1 and iOS Web Push — Phase 8; Firebase file wiring prepared (`Frontend/app.config.ts`)

**Build-time push preparation (November 29, pulled forward from Phases 8 and 10 for the first test APK).** These pieces
are compiled into the APK, so they come before the first build:

- The backend sends Expo push messages with `priority: 'high'` and `channelId: 'cas-assist'`, the channel the app
  creates at sign-in. Before, the app created the channel but the backend never named it, so Android delivered
  notices silently in its default channel.
- `app.json` configures `expo-notifications` with a status-bar icon (`assets/images/notification-icon.png`: the
  seal's sun in a ring, white on transparent, readable at 24 px), the teal accent `#0A7A72`, and `cas-assist` as the
  default channel for messages that arrive without one.
- The Android launcher icon, themed (monochrome) icon and splash image were still Expo's template logo. They are now
  generated from `cas-seal.png`, sized to the adaptive-icon safe zone and the Android 12 splash mask; the splash image
  width went from 76 to 200 dp so the seal's lettering stays legible.

Still open in Phase 8: Expo receipts (checking them some minutes after sending needs a migration to keep ticket ids
pending), preferences, the scheduled drain and token refresh.

## 21. Database changes

- `202611280012_student_registry.sql` (additive): five tables, eight service-only functions, five internal helpers.
- `202611280013_student_invitations.sql` (additive): `student_invitations`, `users_account_registry.profile_completed_at`,
  ten service-only functions, two internal helpers.
- `202611280014_registry_lifecycle.sql` (additive): `registry_correction_requests`, two student functions, five service-only
  functions, one internal helper.
- `202611280015_semester_access_gate.sql`: redefines `has_active_cas_access()` (hosted application needs approval).
- `202611290001_profile_photos.sql` (November 29; hosted application is owner action O11): `avatar_path` and
  `avatar_updated_at` on `users_account_registry` (path must sit in the account's own folder; the time is set by a
  trigger), the private `profile-photos` bucket (1 MB, JPEG/PNG/WebP) with upload, read and remove policies, and
  column-level update rights (see §22).
- Edited unapplied migrations from this work: `202611280005` (Admin1-only deletion), `202611280012` (an archived account
  already linked is not "needs review"), `202611280013` (returning students; student number copied on approval).
- `audit_events` accepts `academic_term`, `roster_import`, `student_invitation` and `registry_correction`.

## 22. Security changes

- Registry data is reachable only through the backend after a fresh Admin1/Admin2 decision, then rechecked in SQL.
- Audit rows record counts and status, never student details.
- CSV input: size, encoding, structure and row-count limits before any database call; values validated in SQL.
- Activation endpoints are public but rate limited per address, accept only well-formed 256-bit tokens, never reveal
  whether an email has an account, and cannot grant access. A faculty, staff or administrator account cannot accept a
  student invitation.

- Direct profile edits (November 29): the self-update policy let people change any non-governance column of their own
  profile, including email and student number. Direct updates are now limited to `display_name` and `avatar_path`;
  every other change goes through administrator or registry functions (all security definer, unaffected).
  Covered by `profile_photos.sql`.
- Profile photos are private: the owner and active CAS office staff can view them through short-lived signed links;
  only the owner uploads into their folder, and only while their CAS access is active. Photos are re-encoded on the
  device before upload, which removes location and camera metadata.

## 23. Files

Created: `Backend/supabase/migrations/202611280012_student_registry.sql`, `Backend/supabase/tests/student_registry.sql`,
`Backend/src/services/roster-csv.ts`, `Backend/src/routes/admin-registry.ts`, `Backend/test/roster-csv.test.ts`,
`Backend/test/admin-registry.test.ts`, `Frontend/src/lib/registry.ts`, `Frontend/src/components/admin/registry-panel.tsx`,
`Frontend/src/components/admin/registry-import.tsx`, `Frontend/app.config.ts`, `docs/MASTER_SYSTEM_FEATURE_INVENTORY_AND_ROADMAP.md`,
`docs/specification/CAS-ASSIST1-Full-Implementation-Prompt.txt`, this report.

Modified: `Backend/src/middleware/admin-authority.ts` (registry action), `Backend/src/app.ts` (mount),
`Backend/README.md` (endpoints), `Frontend/src/app/admin.tsx` (tab), `Frontend/src/components/app-tabs.web.tsx` (navigation),
`Frontend/src/lib/api.ts` (authenticated download), `Frontend/src/components/dashboard/faculty-dashboard.tsx` (typed route),
`Frontend/src/components/admin/audit-panel.tsx` (lint), `Frontend/tsconfig.json`, `Frontend/.gitignore`,
historical-snapshot notes on three older docs.

Phone feedback and profile photos (November 29) created: `Frontend/src/components/ui/keyboard.tsx` and
`keyboard.web.tsx`, `Frontend/src/components/profile/profile-photo.tsx`, `Frontend/src/lib/profile-photo.ts`,
`Backend/supabase/migrations/202611290001_profile_photos.sql`, `Backend/supabase/tests/profile_photos.sql`. Modified:
`Frontend/src/components/app-tabs.tsx` (solid custom dock), `app/_layout.tsx` (keyboard provider), the form screens
listed in the tracker (keyboard-aware scrolling), `context/auth.tsx` (photo path, read separately so sign-in works
without the migration), `components/ui/academic-ui.tsx` (`Avatar` shows a photo), `app/profile.tsx`,
`components/app-tabs.web.tsx`, `Frontend/app.json` (image picker without camera or microphone permissions; version
1.0.3, versionCode 4), `Frontend/package.json` (`react-native-keyboard-controller`, `expo-image-picker`,
`expo-image-manipulator`, Expo-compatible versions).

Push and APK preparation (November 29) created: `Backend/test/push-dispatcher.test.ts`,
`Frontend/assets/images/notification-icon.png`. Modified: `Backend/src/services/push-dispatcher.ts` (channel and
priority), `Frontend/app.json` (notification plugin options, splash width), and regenerated from the seal
`Frontend/assets/images/icon.png`, `android-icon-foreground.png`, `android-icon-background.png`,
`android-icon-monochrome.png`, `splash-icon.png`. The template originals were kept outside the repository during the
change; Git history also has them.

Phase 5 (student navigation) created: `Frontend/src/components/notification-bell.tsx`, `Frontend/src/components/app-header.tsx`,
`Frontend/src/components/services/services-screen.tsx`, `Frontend/src/app/services.tsx`,
`Frontend/src/components/classes/class-schedule-screen.tsx`, `Frontend/src/app/classes.tsx`,
`Backend/scripts/verify-registry-hosted.mjs` (read-only hosted check, `npm run verify-registry-hosted`).
Phase 5 modified: `Frontend/src/components/app-tabs.tsx` (native tabs, header, gesture-bar inset), `app-tabs.web.tsx`
(student rail and dock, shared bell and header, Services highlighting, unused inbox badge code removed),
`Frontend/src/components/dashboard/student-dashboard.tsx` (search, no number strip or tile grid),
`Frontend/src/components/classes/my-classes-card.tsx` (initial view), `Frontend/src/app/explore.tsx` (`show` link),
`Frontend/src/components/faq/faq-screen.tsx` (`q` link, every-word search), `Backend/package.json` (script).

Phase 4 created: `Backend/supabase/migrations/202611280014_registry_lifecycle.sql`, `202611280015_semester_access_gate.sql`,
`Backend/supabase/tests/registry_lifecycle.sql`, `Frontend/src/components/profile/registrar-record.tsx`,
`Frontend/src/components/admin/registry-lifecycle.tsx`. Phase 4 modified: `Frontend/src/app/profile.tsx` (registrar record,
notification and password settings), `Frontend/src/components/admin/account-actions.tsx` and `accounts-panel.tsx`
(Admin1-only deletion), `Backend/test/admin-authority.test.ts`, `admin-accounts.test.ts`,
`Backend/supabase/tests/account_lifecycle.sql`, `Backend/README.md`.

Phase 3 created: `Backend/supabase/migrations/202611280013_student_invitations.sql`, `Backend/supabase/tests/student_invitations.sql`,
`Backend/src/services/invitations.ts`, `Backend/src/routes/invitations.ts`, `Backend/test/invitations.test.ts`,
`Frontend/src/lib/activation.ts`, `Frontend/src/components/auth/activation-screen.tsx`, `Frontend/src/app/activate.tsx`,
`Frontend/src/components/admin/registry-onboarding.tsx`.
Phase 3 modified: `Backend/package.json` and lock (nodemailer 10, @types/nodemailer), `Backend/src/config.ts`,
`Backend/src/app.ts`, `Backend/src/routes/admin-registry.ts`, `Backend/src/routes/admin-accounts.ts` and
`Backend/src/services/push-dispatcher.ts` (shared bounded delivery helper), `Backend/test/admin-registry.test.ts`,
`Backend/test/admin-accounts.test.ts` (mock), `Backend/.env.example`, `Backend/README.md`, `Frontend/src/app/_layout.tsx`
(activation gate; native-safe Retry), `Frontend/src/components/app-tabs.tsx` and `.web.tsx` (hidden route),
`Frontend/src/lib/errors.ts` and `lib/api.ts` (error body), `Frontend/src/lib/registry.ts`,
`Frontend/src/components/admin/registry-panel.tsx` and `registry-import.tsx`, `Frontend/.env.example`.

## 24. Test results (November 28, 2026, local)

| Check | Result |
|---|---|
| Backend SQL suites (PGlite, every migration applied) | 18/18 pass, including `student_registry.sql`, `student_invitations.sql` and `registry_lifecycle.sql` |
| Backend Vitest (unit + db) | 296/296 pass |
| Backend `npm audit --omit=dev` | 0 vulnerabilities |
| Backend `tsc --noEmit`, `npm run build` | pass |
| Frontend `tsc --noEmit` | pass |
| Frontend ESLint (`--max-warnings=0`) | pass |
| Hosted read-only checks (after O1) | `verify-remote` ok; `verify-knowledge-base` ok (no drafts readable by students or staff); `verify-registry-hosted` 13/13 |
| Phone feedback and photos (November 29) | SQL suites 19/19 (new `profile_photos.sql`: editable columns, private bucket, own-folder uploads, path constraint, no student-number or email edits, staff can view, another student cannot, pending account cannot upload, removal); frontend typecheck and lint pass; web and Android bundles compile; local prebuild: camera and microphone marked removed; Profile signed in against the hosted project before the migration shows "not available yet" and sign-in works. Push diagnosis on the hosted database: token registered, three sends failed with `InvalidCredentials` (O3) |
| Push preparation (November 29) | `push-dispatcher.test.ts` 2/2 (channel, priority, link, unregistered tokens disabled); backend unit project 280/280; backend typecheck pass; local `expo prebuild --platform android` produced the default channel, icon and color manifest entries, notification icons for every density and seal launcher and splash images (generated folder removed afterwards) |
| Phase 5 browser check | Web export served locally, signed in as the test student against the hosted project; Home, Services, FAQ link, class schedule, Updates link and inbox captured at 390 px and 1440 px. Found and fixed: floating assistant button covering content, truncated search placeholder, FAQ ranking |

## 25. Build results

Frontend web export passes. Android JavaScript bundle compiles after the Phase 5 changes; the iOS bundle compiled earlier the same day. Preview APK 1.0.2 (versionCode 3) built on EAS on
November 29 with `google-services.json` and the test backend address (see §26). Preview APK 1.0.3 (versionCode 4), EAS build
`ab0ec56c-64d7-4f5a-adfa-dde2a6e66324`, adds the solid dock, keyboard handling and profile photos; its manifest requests
notifications and vibration but not the camera or microphone. Preview APK 1.0.4 (versionCode 5), EAS build `8e5ac8a7-3a4d-4651-a309-326c3a69486c`, adds the phone layout fixes and notices first (see `PHONE_LAYOUT_AND_NOTICES_FIRST.md`).

## 26. Hosted deployment status

Hosted database: migrations `202611260001` and `202611280001`–`0014` applied by the owner on November 28, 2026
(owner action O1). Read-only checks against the hosted project pass: `npm run verify-remote`,
`npm run verify-knowledge-base` (students and staff read no drafts) and `npm run verify-registry-hosted` (13/13).
`0015` (semester access gate) awaits approval (O8).

Preview (November 29, owner approved "deploy Preview"): the current code runs as Vercel Preview deployments with fixed
aliases, the test website https://cas-assist-test.vercel.app and the test backend
https://cas-assist-api-test.vercel.app. Production (https://cas-assist.vercel.app) still runs the previous release.
Two Preview settings changed: the website's `EXPO_PUBLIC_API_URL` (branch `octup/safe-enhancements`) and the
backend's `ALLOWED_ORIGINS` now name the other test alias. The backend project uploads only `Backend/` (its `.env*`
files are excluded by `.vercelignore`). The website project is set to upload files outside its root folder, so it was
deployed from a clean copy of the Git-visible `Frontend/` files (no `.env` files, no `google-services.json`) with the
three public build settings passed explicitly. Checks: backend health 200; CORS allows the test site and refuses other
origins (403); unauthenticated calls refused (401); signed in as the test student at 390 px and 1440 px, queue
estimate served by the test backend (200). The frontend and backend must be released to Production together.

Android: Firebase app `com.daviddino.casassist` registered in project `cas-assist` (O2); EAS preview environment holds
`GOOGLE_SERVICES_JSON` (secret file) and the test backend address. The first push-capable preview APK (version 1.0.2,
versionCode 3) was built as EAS build `98bc588e-b811-43fa-8ee2-abd5bbb9b6c7` (finished, 115 MB, existing EAS keystore);
the EAS upload follows `.gitignore`, which excludes every `.env` file and `google-services.json`. Inspection of the
APK: Firebase project and sender id in the resource table, `cas-assist` default channel in the manifest, notification
icon and color, seal launcher icons and splash, and the test backend address in the JavaScript bundle (no
`localhost`). It has not yet run on a phone (O5), and push delivery also needs the FCM v1 key (O3).

## 27. Remaining limitations

- Concurrent imports are protected by an advisory lock and unique constraints, but PGlite cannot run truly parallel
  transactions; concurrent behaviour needs a test on a real Postgres instance.
- The Registry screen has not yet been exercised in a browser against the migrated database; it can now be, on the test website (Admin1 account).
- The CSV format follows the specification's proposal; the registrar's actual export may need a column mapping.
- Program codes come from `cas_programs`; real codes must exist there before a real roster validates.

## 28. Actual blockers

O8 semester gate approval · O10 CAS directory data · O3 FCM v1 key · O4 invitation email sender · O5 test devices ·
O6 backend email settings · O7 optional delivery schedule.
Details and exact steps are in the tracker.

## 29. Research alignment — Phase 12 (title, objectives, scope, methodology revisions for adviser approval)

## 30. Final development checklist

- [x] Phase 1 baseline
- [x] Phase 2 Student Registry — local
- [x] Phase 3 invitations, activation, approval — local (report-incorrect-information and sign-up retirement pending)
- [x] Phase 4 registry lifecycle — local (session revocation pending)
- [ ] Phases 2–4 hosted acceptance and real email delivery
- [ ] Phases 5–12
