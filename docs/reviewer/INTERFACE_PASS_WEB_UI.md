# Interface pass: web app UI, motion and accessibility (November 30, 2026)

## 1. Enhancement implemented

The owner asked for one cohesive, professional interface across the existing web app, using the frontend-design and animate skills, without new features. Every screen of all four roles was reviewed from the source code, then changed in presentation only.

**Three ideas from the CAS office carry the design:**

| Idea | Where it shows |
|---|---|
| The line | The queue card shows a person's place as a numbered line. The staff home opens with "Next in line". |
| The four stations | One lifecycle rail (Submitted, Under Evaluation, Action Required, Resolved) is used on the landing page, request lists and request records. |
| The doors | Rooms appear as door plates. A moved class shows the usual room struck through and the new room filled. |

**Main changes by screen**

| Screen | Change |
|---|---|
| Sign-in, registration, verification, reset, activation | One frame and one heading pattern. Errors appear next to the field. |
| Student home | Notices first (owner decision), then requests beside the queue card. Page height fell from 2,526 to 1,669 px. |
| My requests and request record | List rows instead of stacked cards. The record puts the stage, the conversation and the next action first. |
| Updates | Announcements and room changes side by side on wide screens. Room changes use door plates. |
| Document requests | A three-step form. Filters list only the statuses the person actually has, with counts. |
| Calendar, classes, inbox, services, FAQ, assistant | Consistent headers, rows, empty states and loading states. |
| Profile | One identity card with inline name editing. Page height fell from 2,193 to 1,140 px. |
| Faculty home | Today's classes as door plates. The room-change form previews the move. |
| Staff home | "Next in line" with one action, then the others waiting. The "Queue monitor" card is no longer clipped on phones. |
| Advising queue | The first request starts at about 495 px from the top, instead of about 1,015 px. |
| Management panels | The title names the open panel. Forms open in place, next to what they change. The selection bar stays visible. |
| System analytics | Rewritten without duplicate figures. Page height fell from 2,462 to 1,648 px. |

**Motion.** Movement is used only when it answers an action or explains a change:

| Motion | Purpose | Ingredients | Reduced motion |
|---|---|---|---|
| Button press | Feedback | scale 0.97, 160 ms ease-out | No scale |
| Row and chip hover | Feedback | fill only, 160 ms | Same |
| Expanding answers, forms and filters | Prevents a jump | height and opacity, 200 ms | Opacity only |
| Results and chat messages | Feedback | 6 px rise and fade, 200 ms | Fade only |
| Lifecycle stage change | State | colour and position, 320 ms ease-in-out | No travel |
| Navigation pill and tab fade | Location | existing 180 ms | Off |
| Loading placeholders | State | opacity pulse | Static |

Page-load sequences, card entrances, hover lifts, counting numbers and animated charts were considered and left out. These screens are opened many times a day, and the figures are for reading.

## 2. Research requirement addressed

- **No request progress or wait visibility:** the four official states and the estimate are the first things on the student screens. Estimates keep their "estimate" wording and method.
- **Paper-based queues:** staff reach the oldest unopened request in one action.
- **Urgent classroom changes:** old room, new room, when it took effect and the acknowledgement are in one card.
- **Scattered announcements:** one list, pinned notices first, with a clear state when loading fails.
- **Limited oversight:** figures come from the same queries as before, and two wrong figures are fixed (section 5).
- **Base44 direction (AGENTS.md section 7):** light surfaces, navy, teal, rounded cards, clear status indicators.

## 3. Existing behaviour preserved

- Routes, roles, permissions, authentication, API contracts, queries, database and dependencies are unchanged.
- The four research status labels are unchanged.
- Owner decisions kept: notices first, one navigation pill and one tab fade, no dashboard links that repeat the dock or rail, campus photo, landing composition.
- 112 scripted checks confirm that the screens still send the expected requests (section 7).

**Visible behaviour that did change, for review:**

| Where | Before | Now |
|---|---|---|
| Updates, room changes | Some carried an "Urgent" badge the data does not contain | No badge |
| Updates, room status filter | Always shown | Only in the Room changes view |
| Announcements, read-only accounts | A composer with a disabled button | No composer |
| Staff document steps that need a note | An error after pressing | The note field opens first |
| Student document request | Returned to the list after 1.5 seconds | Returns at once, with a confirmation |
| Profile | Fixed text "CAS Assist v1.0" (the app is 1.1.4) | Removed |
| Profile, cancelling a name edit | Kept the unsaved name on screen | Restores the saved name |
| Failed loads | Could show an empty state, or blame the connection | Say what failed, with Retry. Only real network failures mention the connection. |
| Admin home, staff home on phones | A grid of shortcut tiles | A short list of pages that the phone dock does not reach |
| Management tab bar | All widths | Below 980 px only. The rail covers wider screens. |
| System analytics | An "events" total that added unlike counts | Removed |

## 4. Files

75 files changed and 11 added in `Frontend/src` (about 5,770 lines added, 5,190 removed). `Frontend/app.json` is version 1.1.4, versionCode 15. Nothing changed in `Backend/`, `Frontend/public/` or `package.json`.

| Area | Files |
|---|---|
| New shared pieces (`components/ui/`) | `screen`, `back-header`, `choice`, `date-block`, `disclosure` (with a web version and its stylesheet), `link-row`, `room-plate`, `skeleton` |
| New (`components/classes/`) | `room-slip` |
| Shared base | `components/ui/academic-ui.tsx`, `components/ui/date-time-field.web.tsx`, `constants/theme.ts`, `global.css`, `context/theme.tsx`, `context/notifications.tsx` |
| Small helpers | `lib/classes.ts`, `lib/dates.ts`, `lib/roles.ts`, `lib/tickets.ts` |
| Shell | `app/_layout.tsx`, `components/app-tabs.tsx`, `app-tabs.web.tsx`, `app-header.tsx`, `campus-backdrop.tsx`, `notification-bell.tsx`, `office-status.tsx`, `role-guard.tsx`, `authenticated-error-boundary.tsx` |
| Screens (`app/`) | `admin`, `calendar`, `chatbot`, `documents`, `explore`, `notifications`, `profile`, `tickets` |
| Feature folders (`components/`) | `admin/` (14), `auth/` (7), `dashboard/` (6), `tickets/` (8), `profile/` (4), `classes/` (3), `faq/` (2), `documents/`, `services/`, `analytics/`, `announcements/` (1 each) |
| Documents | `DESIGN.md`, `MEMORY.md`, `docs/MASTER_SYSTEM_FEATURE_INVENTORY_AND_ROADMAP.md`, this report |

## 5. Technical changes

- **Less repetition.** Page frames, back headers, list rows, choices, loading placeholders and expanding sections each have one implementation. Analytics went from 721 to 440 lines.
- **Native safety.** Web-only styles are guarded by platform. Expanding sections open instantly on Android, because the animated version is a `.web` file.
- **Accessibility.** Real headings and landmarks, named controls, radio and checkbox roles, no buttons inside buttons, visible focus on the ink rail, live regions for results.
- **Text.** Lines break without a single word left over, where the browser supports it.

**Defects found and fixed on the way (frontend only):**

| Defect | Cause |
|---|---|
| Analytics always reported the operations API as unavailable | It called `/health`. The API serves `/api/health`. |
| "Queue active load" was always 0 | It read a field the API does not return. The figure now comes from the queue summary. |
| Knowledge version history never finished loading when there were no versions | Missing empty case |
| Seven icons were missing | The names were not in the icon table |
| Staff home "Queue monitor" was clipped on phones | Fixed column widths |

**Found with the hosted data after the first Preview, and fixed before the final one:** an ellipsis alone on a line in announcements with blank lines, "No description" repeated on every room, eleven FAQ topics filling a phone screen (now one scrolling row), "Cas assist" as a topic name, the back button halfway down a wrapped title, crowded name and photo buttons on phones, "No requests match" on an empty unfiltered queue, and a staff line saying a response was recorded on an old request that has none.

## 6. UI/UX reference

- `DESIGN.md`, section "Interface pass — 2026-11-30".
- Base44 references in `design-reference/base44/` for appearance only. No module was added because of a screenshot.
- At most one seal-yellow card per screen: the queue card (student), "Next in line" (staff), Service quality (administrator), documents in use (knowledge).

## 7. Validation

| Check | Result |
|---|---|
| `npx tsc --noEmit` | Pass |
| `npx expo lint` | Pass, 0 errors, 0 warnings |
| Web export | Pass |
| `npx expo export --platform android` | Pass (5.8 MB bundle) |
| Data calls compared before and after: 22 tables, 40 column selections, 31 RPCs with their parameters, 47 filters, 7 realtime channels, 16 permission gates | Identical. The one API difference is System analytics (section 5), which now uses the existing queue-summary call. |
| Files with authentication and services: `context/auth.tsx`, `lib/api.ts`, `lib/supabase.ts`, `lib/config.ts`, `lib/registry.ts`, `lib/queue.ts`, `lib/staff-queue.ts`, `lib/attachments.ts`, `lib/activation.ts`, push and notification services | Unchanged |
| Scripted user actions in Chrome, mocked API: 112 checks of requests sent, all roles, no console errors | All pass |
| Layout: 42 screens at 360, 390, 768, 1024, 1180 and 1440 px (252 renders) | No overflow or clipped content. Only the one-line notice excerpts are shortened, by design. |
| WebKit (Safari's engine) and Firefox: 42 screens at 390 and 1440 px each (168 renders) | No overflow or clipped content. Firefox reports a Supabase session-lock message that the earlier build also reports. |
| The same 112 action checks in WebKit | All pass |
| axe (WCAG 2.2 AA and best practices): 42 screens, desktop and phone, light and dark (168 runs) | Two items left, below |
| Motion sampling, normal and reduced | Timings as in section 1. Nothing keeps moving once a dashboard settles. |
| Vercel Preview | Built and ready. Points to the test backend. |
| Live test site, view only, test student (11 screens) and test staff (8 screens plus FAQ), 1440 and 390 px | All calls 200, no errors, no records changed |

Accessibility findings before and after (the earlier build was checked on 33 screens):

| Rule | Before | After |
|---|---|---|
| Content outside landmarks (`region`) | 630 | 0 |
| Missing required attributes or children | 246 | 0 |
| Accessible name does not match visible text | 91 | Top-bar initials, and 3 calendar days |
| Images without alternatives | 33 | 0 |
| Missing main landmark or page heading | 6 | 0 |
| Buttons inside buttons | 2 | 0 |

The two remaining items are name formats, not missing names. The initials button is named "Open profile and settings". Calendar days with events are named with the full date and the events.

## 8. Outstanding issues and what could not be verified

**Not verified**
- The Android app on a device or emulator. None is available here. The app builds and was inspected (section 11); how it looks and feels on a phone is unseen.
- A real iPhone and the Home Screen app. WebKit was run on Windows, which is the same engine but not the same device (no notch, no iOS keyboard, no Home Screen mode).
- Real screen readers. Checked with axe and accessible names only.
- Faculty and Super Admin against the hosted project. They were checked with sample data only.
- Saving actions on the hosted project (submitting, replying, approving, publishing, uploading). They were not pressed, to avoid creating records. Their requests were checked against a mocked API.
- An active advising queue, room changes and a class schedule with hosted data. The hosted queue is empty and the test student has no enrolled classes.
- Live assistant answers, realtime updates, push delivery, email and the file pickers.

**Owner decisions needed**
- `components/dashboard/dashboard-primitives.tsx` is no longer used. It was not deleted, because deleting needs approval. Also unused since before this pass: `PageHeader`, `MetricCard`, `ContentContainer`, `ThemedText`, `ThemedView`, `animated-icon`.

## 9. Risks

- **Regression:** medium, because many screens changed. The scripted checks above cover the actions of every role, with mocked data.
- **Android:** low to medium. The code is shared; the app was built and inspected, not run.
- **Deployment:** low. Only the Preview address moved. Production, the database, the backend and environment variables were not touched.

## 10. Deployment and rollback

| Item | Value |
|---|---|
| Test website | https://cas-assist-test.vercel.app |
| Deployment behind it | `cas-assist-kyd3dmlgd-nerkynerk.vercel.app` (`dpl_7i7YNWFqxveTjyx4CPzU6AJCNBAH`), built with `https://cas-assist-api-test.vercel.app` |
| Preview app | 1.1.4 (versionCode 15), EAS build `9a91e0b0-b41a-4962-83ee-4cb2878dac64`: see section 11 |
| Production website | Unchanged (`cas-assist-9kdijohv5-nerkynerk.vercel.app`) |

The site was deployed from a clean copy of the Git-visible `Frontend/` files: 167 files, no environment files, no `google-services.json`, no keys. An earlier Preview of the same day (`cas-assist-gj38diu83`) was replaced after the hosted-data fixes. Its queued app build (`a84f7e6f`) was cancelled so the app matches the website.

**Rollback**
- **Website:** `vercel alias set cas-assist-3m6y1p2nk-nerkynerk.vercel.app cas-assist-test.vercel.app`
- **App:** reinstall preview 1.1.3, EAS build `14961dd4-205a-4781-a61e-5043c9b359d1`.
- **Source:** do not use `git checkout` or `git restore`. Nothing is committed, so they would also discard earlier sessions' work. The source as it was before this pass is stored with the Vercel deployment `dpl_5g9jwYrxJzjoGFbyBqakPMK78Ait` (Source tab). Its 117 files in `Frontend/src` were checked as identical to the starting point of this pass.

## 11. App build result

Finished at 11:30 PM on November 30, 2026 (21 minutes in EAS's queue, 15 minutes to build).

Install page: https://expo.dev/accounts/nerkynerk/projects/CAS-Assist/builds/9a91e0b0-b41a-4962-83ee-4cb2878dac64

The finished file was downloaded and inspected. It was not installed or run.

| Check | Result |
|---|---|
| File | 124 MB, archive intact, SHA-256 `32baa23a5eac7ea02bad9bdb9e61157d1a47606b60d154d976ece85882f26e13` |
| Version | 1.1.4, versionCode 15, package `com.daviddino.casassist`, Android 7.0 (API 24) and later |
| Backend address | `https://cas-assist-api-test.vercel.app` only |
| Keys | Only the public Supabase key (`anon` role). No service-role key, server key, test-account setting, `.env`, `google-services.json` or keystore |
| Push setup | Firebase values are compiled in. Delivery was not tested with this build |
| Interface text | New text present ("Next in line", "No open requests", "Remove photo"); removed text absent ("CAS Assist v1.0", "No description") |
| Same source as the website | Yes. All 167 deployed files match the working tree, and no `Frontend` file changed after the app build was submitted |
