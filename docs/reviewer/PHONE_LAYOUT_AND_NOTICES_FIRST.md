# Phone layout fixes and notices first (November 29, 2026)

## 1. Enhancement implemented

From the owner's second phone test of preview APK 1.0.3:

1. **"The requesting screen is cut off on the phone."** Fixed. Three layout defects were found by signing in as the
   test student at 360 px and 390 px:
   - The New request form was fixed at 480 px wide (`flexBasis: 480` without shrinking), so on a phone it ran off the
     right edge, cutting the description field, the request types and the buttons.
   - On the request detail page, the Files card was drawn over the Status history card. Both columns used `flex: 1`;
     stacked on a phone, the first column shrank below its content and the next one overlapped it.
   - The student Home had the same overlap ("Find an answer" over the "Start a request" button).
2. **"Notices and announcements should be the first thing seen when opening the account."** Official notices now
   come directly under the greeting on the student and faculty dashboards, ahead of classes, requests and room changes.

Also fixed while checking: Profile showed an empty "Registrar record" heading for students without a registry record.

## 2. Research requirement addressed

- Scattered or unverifiable announcements (centralized official CAS announcements): official notices are the first
  content on the dashboards.
- Paper-based advising queues: the advising request form and request detail are usable on a phone.

## 3. Existing behaviour preserved

- Desktop and tablet layouts (720 px and wider) keep the side-by-side form and columns (checked at 1440 px).
- The notices query is unchanged for students (published, pinned first, newest first, three items). Faculty now also
  see pinned notices first. Row-level security still hides expired and off-audience notices.
- No database, backend, permission or routing change.

## 4. Files

| File | Change |
|---|---|
| `Frontend/src/components/dashboard/dashboard-notices.tsx` | New: the shared notices section and its query |
| `Frontend/src/components/dashboard/student-dashboard.tsx` | Notices first; stacked columns size to content |
| `Frontend/src/components/dashboard/faculty-dashboard.tsx` | Notices first (was last); uses the shared section |
| `Frontend/src/app/tickets.tsx` | Form panels stack at full width under 720 px; search field no longer gets a fixed basis when stacked |
| `Frontend/src/components/tickets/ticket-detail-screen.tsx` | Stacked columns size to content |
| `Frontend/src/app/profile.tsx`, `Frontend/src/components/profile/registrar-record.tsx` | Registrar heading only when there is a record or an error; stacked columns size to content |
| `Frontend/app.json` | Version 1.0.4, versionCode 5 |

## 5. Technical changes

- Columns stretch (`flex`) only in the wide, side-by-side layout. Stacked, they take their content height.
- The notices section shows a loading state, and says "Notices could not be loaded" on failure instead of
  "No current notices".
- Notice rows open Updates filtered to announcements (`/explore?show=announcements`).

## 6. UI/UX reference

DESIGN.md card and section-header patterns; no new visual tokens.

## 7. Validation

| Check | Result |
|---|---|
| `npx tsc --noEmit` (Frontend) | Pass |
| `npm run lint` (Frontend) | Pass |
| `npm run build:web` | Pass |
| Signed in as the test student against the hosted project, local web export, 360 px | New request form fits; request list rows fit; request detail shows the full status history above Files; Home shows notices first with no overlap; Profile has no empty heading |
| Same at 1440 px | Form and "What happens next" side by side; Home notices full width, then two columns |
| Faculty dashboard | Typecheck and lint only: there is no faculty test account |
| Preview APK 1.0.4 | EAS build `8e5ac8a7-3a4d-4651-a309-326c3a69486c` finished (123 MB); bundle contains the notices section and the test backend address; manifest version 1.0.4 |

## 8. Outstanding issues

- Not yet seen on the phone (O5).
- Faculty dashboard not checked in a browser (no faculty test account).
- The test website still runs the previous code until it is redeployed.

## 9. Risks

Low. Layout-only changes. The overlap fix changes the stacked layout on every phone width; wide layouts keep `flex`.

## 10. Rollback

Revert the files above. Nothing in the database or hosted settings changed.
