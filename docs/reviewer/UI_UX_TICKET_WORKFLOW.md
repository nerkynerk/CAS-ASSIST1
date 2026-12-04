# Workflow clarity pass: ticket workflow first, then the other screens

**Date:** 2026-12-04
**Branch:** `feat/ui-ux-ticket-workflow`, from `octup/safe-enhancements` at `b4b9ea8`. Not committed, pushed or merged.
**Scope:** frontend only (`Frontend/`). No change to authentication, roles, Admin1/Admin2 restrictions, API calls, database policies, environment variables or deployment configuration.

## 1. Approved enhancement

The owner's brief asked for three things on every screen of the website and the phone app:

- what the user can do there;
- what stage their request is in;
- who acts next.

The advising ticket workflow was redesigned first. The same patterns were then carried, in small batches, to:

- document requests;
- announcements;
- the AI helpdesk escalation;
- staff, faculty and administrator panels;
- the profile.

Appointments were not touched; the app has no appointment module.

**Styling decision.** The brief named shadcn/ui (web) and React Native Reusables (phones). Both need a Tailwind-based styling stack (Tailwind CSS on web, NativeWind or Uniwind on phones), and this app uses React Native StyleSheet throughout.

The owner was asked and chose "whichever produces the desired outcome". The StyleSheet kit stays, and the shadcn look comes from the existing `academic-ui` components. The brief's toast libraries were added: `sonner` on web and `sonner-native` on phones.

## 2. Research requirements addressed

| Research problem (AGENTS.md §4) | What changed |
|---|---|
| No request progress or wait visibility | Every request row and request page states the stage (the four research labels, unchanged) and who acts next, in words. |
| Paper-based advising queues and backlogs | The staff queue reads as a table on wide screens (reference, type and student, stage, next step, actions). On narrow screens it stacks the same fields. |
| Repeated Tier-1 inquiries | Escalating from CAS AI now shows a field error for a missing type, sends only once, and confirms with a toast. The request record stays in the conversation. |
| Scattered announcements | The announcement composer marks the title and message fields that need fixing, instead of one combined error at the bottom. |

## 3. Existing behaviour preserved

- **Statuses and permissions:**
  - The four statuses and their labels (Submitted, Under Evaluation, Action Required, Resolved) are unchanged.
  - Which actions each role sees is unchanged. Only the emphasis changed: primary, secondary or ghost.
  - The server still decides every transition.
- **Data and backend:**
  - Supabase and API calls, request bodies and RPC names are identical.
  - The "who acts next" rule follows the queue's existing `awaiting` rule (status only).
- **Queue tools:** search, filters, sorting, paging, the desk panel and realtime refresh in the staff queue all still work.
- **What still stays on the page:**
  - Errors, warnings and instructions remain inline. For example, the password and reset messages are still Notices.
  - Only short confirmations after a confirmed save became toasts.

## 4. Files

**New**

| File | Purpose |
|---|---|
| `Frontend/src/lib/toast.ts` | `showToast()` for phones: sonner-native toast plus a screen-reader announcement. |
| `Frontend/src/lib/toast.web.ts` | `showToast()` for web: sonner toast. sonner announces it through its own live region. |
| `Frontend/src/components/ui/toaster.tsx` | `ToastRoot` for phones: GestureHandlerRootView plus the sonner-native Toaster, styled from theme tokens. |
| `Frontend/src/components/ui/toaster.web.tsx` | `ToastRoot` for web: the sonner Toaster, styled from theme tokens. |
| `Frontend/src/components/tickets/next-step.tsx` | `NextStepLine`: who acts next, in a compact form for rows and a prominent form for the request page. |

**Modified**

| File | Change |
|---|---|
| `Frontend/package.json`, `package-lock.json` | Added `sonner` ^2.0.8 and `sonner-native` ^0.27.0. No other dependency changed. |
| `Frontend/src/app/_layout.tsx` | Mounts `ToastRoot` once, inside the theme provider. |
| `Frontend/src/lib/tickets.ts` | Added `nextStep()` and the `NextStep` / `TicketViewer` types. |
| `Frontend/src/components/ui/academic-ui.tsx` | Added `FieldError`. Field errors are semibold. |
| `Frontend/src/components/ui/keyboard.web.tsx` | Ignores `keyboardDismissMode` on web. See defect D2 in section 5. |
| `Frontend/src/app/tickets.tsx` | **Rows:** REQ number and status lead, then the next step. **Form:** inline field errors, focus on the first invalid field, a summary Notice, one submission per press. **After submit:** a toast, and the realtime alert fires only on a real status change. **Phones:** the queue estimate moved below the list. |
| `Frontend/src/components/tickets/ticket-detail-screen.tsx` | The stage card shows the next step, what CAS staff asked (when it is the student's turn) and one primary action. The duplicate notices were removed. Confirmations are toasts. |
| `Frontend/src/components/tickets/ticket-thread.tsx`, `ticket-handling.tsx` | Reply field ref for "Write your reply". "Request information" is primary only while Under Evaluation. "Assign to me" is secondary. |
| `Frontend/src/components/admin/staff-queue-panel.tsx` | Table layout at 1200 px and wider, stacked layout below. Toasts after Start evaluation and Assign to me. |
| `Frontend/src/components/dashboard/student-dashboard.tsx` | Open requests show the next step. Sentence case. |
| `Frontend/src/app/documents.tsx` | Inline field errors with focus, a summary Notice, one submission per press, and a toast instead of a dismissible success notice. |
| `Frontend/src/app/chatbot.tsx` | Escalation: a field error for a missing type, one send per press, and a toast. The in-conversation record stays. |
| `Frontend/src/app/profile.tsx` | "Name saved" toast, replacing a 3-second notice and its timer. |
| `Frontend/src/app/calendar.tsx` and the `admin/` panels (announcements, document requests, knowledge, rooms, accounts) | Success notices became toasts. Warnings stay inline. The announcement composer has title and message field errors, with focus on the first invalid one. |
| `Frontend/src/components/classes/room-change-form.tsx`, `dashboard/faculty-dashboard.tsx` | A room change that reached students shows a toast. One that reached no enrolled students stays on screen as a warning. |
| `Frontend/app.json` | Version 1.1.6, Android versionCode 17, for the preview APK. |
| `DESIGN.md`, `MEMORY.md` | Rules and decisions for this pass. |

## 5. Defects found and fixed

- **D1 – repeated "status changed" alert on phones.** The realtime handler on My requests announced a status change on every update to a request, including new messages. It now compares with the last known status.
- **D2 – fields lost focus on scroll (web).** With `keyboardDismissMode="on-drag"`, react-native-web blurs the focused field on every scroll event, including the browser's own scroll that brings a field into view. On the website this hit the document request form and the faculty room-change form: scrolling with the mouse wheel while typing dropped the focus. The web `KeyboardScrollView` now ignores that prop; phones are unchanged.
- **D3 – vanishing warning.** A room change that reached nobody would have been a toast that disappears. It is now an inline warning that stays until dismissed.

## 6. UI/UX references followed

- `DESIGN.md` rules:
  - status shown in text, never colour alone;
  - rows in one `ListCard`;
  - a failed load shows a Notice with Retry;
  - sentence case;
  - toasts only after the API confirms (§8.8).
- `CAS-ASSIST2-REFERENCE` (a Vite + shadcn reference) was used for the table and toast look.
- The new rules are recorded in `DESIGN.md`, "Workflow clarity pass — 2026-12-04".

## 7. Validation

Everything below was actually run on 2026-12-04, in `Frontend/`, on the final code.

| Check | Command | Result |
|---|---|---|
| Type check | `npx tsc --noEmit` | Pass (exit 0) |
| Lint | `npx expo lint` | Pass (exit 0, no warnings) |
| Web build | `npx expo export --platform web`, with placeholder endpoints | Pass |
| Android bundle | `npx expo export --platform android`, with placeholder endpoints | Pass: 6.0 MB Hermes bytecode. Contains sonner-native and none of the web `sonner` code. |
| Dependency compatibility | `npx expo install --check` | sonner-native peers are all satisfied. The command exits 1 because several Expo modules (expo-router, expo-notifications and others) are behind their expected patch versions. That predates this work and was left unchanged. |
| Automated tests | — | The frontend has no test suite. Backend tests were not run, because the backend did not change. |

**Browser testing** used Playwright with Chrome against the web build. The backend was mocked, so no real data was involved.

- **Screenshots:** 27 shots at 1440 px, 600 px and 390 px, light and dark. They cover:
  - populated, empty, error and loading states;
  - form errors, submit, request pages, the staff queue and staff detail;
  - document requests, the announcement composer and the AI escalation.
- **Overflow:** no shot has horizontal overflow.
- **Double press:** double-clicking submit created one advising request, one document request and one escalation, each with one toast.
- **Announcements:** inline errors are announced through polite live regions.
- **Focus after a failed submit:** focus moves to the first invalid text field (Details, Purpose). This was checked before and after the D2 fix.
- **Keyboard:** tabbing through six changed screens (new request, My requests, request page, staff queue, document requests, announcements) found a visible focus outline or shadow at every stop. This check is automated.
- **Accessibility (axe-core) on 33 screens:**
  - no new violations;
  - the only rule reported, `label-content-name-mismatch` (experimental), comes from pre-existing controls this work did not touch: the account menu button, calendar day cells and the desk "Call next" button.

**Not tested on a device.** No emulator or phone was used. These still need checking on a real phone:

- the keyboard covering the submit button on the new-request and document forms (`KeyboardAwareScrollView` should prevent it);
- how sonner-native looks, stacks and swipes;
- safe areas around the toast and the dock;
- large system text;
- TalkBack/VoiceOver reading toasts and field errors.

**Screenshots:** before and after, kept outside the repository:

- `d:\Dave Files\Capstone 2\screenshots\ui-ux-ticket-workflow\before\` (21, ticket workflow);
- `d:\Dave Files\Capstone 2\screenshots\ui-ux-ticket-workflow\after\` (27: the same 21 plus 6 carry-through shots, prefixed `b`).

## 8. Outstanding issues

- **Device checks:** see section 7.
- **Shared header button:** the account menu button's accessible name does not contain its visible text (axe, pre-existing). It was not changed here because it belongs to the shared shell.
- **Expo patch updates:** the Expo module updates reported by `expo install --check` are pre-existing and were not applied. Applying them needs separate approval.
- **Screens not redesigned:** the calendar, analytics and registry were not redesigned. They only had success notices converted to toasts where relevant.

## 9. Regression and deployment risks

- **Toast library failure:** a toast that fails to render would only lose the confirmation; the changed record still shows its new state. On phones the sonner-native Toaster depends on `react-native-gesture-handler` and `react-native-reanimated`, which are already in the app.
- **New wrapper around the app:** `GestureHandlerRootView` now wraps the app on phones. Gesture-based components (swipe, sheets) should be spot-checked on a device.
- **Deployments (test only, under the owner's standing approval):**
  - **Test website:** https://cas-assist-test.vercel.app now points to the Preview `cas-assist-3jvntultf-nerkynerk.vercel.app`. It was built from a clean copy of the Git-visible `Frontend/` files with no `.env` files, against https://cas-assist-api-test.vercel.app.
  - **Live bundle:** it uses the test API, contains no placeholder endpoints, and includes sonner.
  - **View-only live check:** done as a student and as staff, at desktop and phone widths. It made no write requests, raised no page errors and had no horizontal overflow.
  - **Production:** untouched.
  - **Android preview APK:** version 1.1.6 (versionCode 17), queued on EAS. Build log: https://expo.dev/accounts/nerkynerk/projects/CAS-Assist/builds/6fb28b31-80c3-4eef-bc6d-b72bc84c7842

## 10. Rollback

- **Test website:** point the alias back to the deployment it showed before this pass:

  ```
  vercel alias set https://cas-assist-5lkjno7hj-nerkynerk.vercel.app cas-assist-test.vercel.app
  ```

  That deployment is `dpl_889Z8iVHZVyVQE5FJbgzRdjajqNc`, created 2026-12-03.
- **Uncommitted changes:** nothing is committed. To undo only this pass, revert the files in section 4 to `b4b9ea8`:

  ```
  git checkout b4b9ea8 -- <file>
  ```

  Then delete the five new files and run `npm install` in `Frontend/`. Everything before this pass is committed in `b4b9ea8`, so no other work is lost.
- **Packages:** removing `sonner` and `sonner-native` from `package.json` requires reverting the toast files first.
