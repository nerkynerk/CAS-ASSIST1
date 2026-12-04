# Frontend redesign and workflow completion

**November 26, 2026. Deployed to Vercel Preview; Production unchanged.**

The user asked for analysis of `CAS_ASSIST_MASTER_SYSTEM_CONTEXT.md`, implementation of the foreseen features, an academic and professional redesign, and deployment on the existing Vercel environment. This pass delivers the redesign and every workflow gap that could be closed **without hosted database changes**. Items that need a migration are designed and queued in the [roadmap](../MASTER_SYSTEM_DEVELOPMENT_ROADMAP.md).

## What changed and why

| Change | Research requirement | Before | After |
|---|---|---|---|
| Exact status labels everywhere | Module 8, FR-08 | Students saw "In Queue", "Needs Info", "Completed" | `Frontend/src/lib/tickets.ts` holds the four research labels, meanings and allowed transitions; six duplicate maps removed |
| Staff transitions | Module 8, FR-07 | Linear path forced every ticket through Action Required before Resolved | Buttons for every transition the database trigger allows; resolving asks for confirmation |
| Server-owned wait estimate | Modules 20–21, FR-17 | Client query limited by RLS to the student's own tickets, multiplied by hard-coded 5/45/15 minutes | `QueueEstimateCard` calls `GET /api/queue/estimate`; labelled "estimate, not a countdown"; unavailable state when history is insufficient |
| Staff internal notes | Module 7, FR-07 | Table existed, no interface | Staff-only panel on the request record using `ticket_internal_notes` |
| AI escalation | Module 13, FR-12 | Backend route existed, no interface | Review sheet prefilled with the question and an optional classifier suggestion; student confirms before sending |
| AI answer honesty | Module 10, FR-20 | Confident answers labelled "Needs confirmation"; header claimed "Verified sources" | Confident answers cite the approved article; others say "Not confirmed by approved CAS information" and offer escalation |
| Academic calendar | Module 19, FR-16 | Table existed, no interface | `/calendar`: month grid, agenda, type filter; staff add and remove dates |
| Inbox | Module 16, FR-21 (partial) | No inbox | `/notifications` derived from readable records; per-device read state; unread count in the top bar |
| Faculty room change | Modules 14–15 | No effective time; success message always said students were notified | Effective date/time, room locked to the assignment record, enrolled-student count before publishing, truthful result message |
| Duplicate-safe submission | FR-22 (partial) | A retried submit could create a duplicate | Identical request within 10 minutes opens the existing record |
| Landing copy | Scope rules | Advertised appointments and "live queue numbers" | Lists only implemented features; states that CAS Assist does not change official records |
| CSS defect | — | Unclosed media query in `global.css` | Fixed |

## Design

Base44 direction kept (light canvas, white surfaces, navy actions, teal selection, grouped sidebar). Distinctive choices: Newsreader serif for page titles and key figures, Public Sans for interface text, both self-hosted; radius grows with hierarchy; the **Lifecycle Rail** shows the four research stages on the landing page, request lists, staff queue and request record. Visible keyboard focus and reduced-motion support are in `global.css`. Details are recorded in [DESIGN.md](../../DESIGN.md).

## Files

**Created:** `Frontend/src/lib/tickets.ts`, `lib/queue.ts`, `lib/dates.ts`, `context/activity.tsx`, `app/calendar.tsx`, `app/notifications.tsx`, `components/tickets/queue-estimate-card.tsx`, `components/ui/date-time-field.tsx`, `date-time-field.web.tsx`, `Frontend/public/fonts/*` (OFL fonts and licence), `Frontend/.vercelignore`, and the five documents under `docs/`.

**Modified:** `constants/theme.ts`, `global.css`, `components/ui/academic-ui.tsx`, `components/app-tabs.web.tsx`, `components/app-tabs.tsx`, `app/_layout.tsx`, `app/tickets.tsx`, `app/ticket/[id].tsx`, `components/tickets/ticket-detail-screen.tsx`, `components/tickets/ticket-category-picker.tsx`, `app/chatbot.tsx`, `app/admin.tsx`, `components/dashboard/student-dashboard.tsx`, `faculty-dashboard.tsx`, `staff-dashboard.tsx` (label), `admin-dashboard-home.tsx` (label), `app/profile.tsx` (label), `components/auth/auth-landing-screen.tsx`, `public/index.html`.

**Not touched:** all backend code, migrations and tests. `Frontend/package.json` and `Frontend/src/lib/api.ts` carry earlier uncommitted changes from previous phases and were not edited. No dependency was added.

## Validation

| Command / check | Result |
|---|---|
| `npx tsc --noEmit` (Frontend) | Pass |
| `npx expo lint` | Pass, 0 problems |
| `npx expo export --platform web --clear` | Pass; fonts copied to `dist/fonts` |
| Backend `tsc --noEmit` and `vitest run` (baseline, backend unchanged) | Pass, 175/175 |
| Local render, 1440 px and 600 px | Landing renders with fonts and Lifecycle Rail |
| Hosted DOM check on the Preview alias | New landing rendered, no configuration error |
| Hosted bundle | Backend Preview origin present; one Supabase host; 0 secret markers |
| CORS preflight from alias | 204, exact origin |
| Read-only queries as synthetic student | Calendar, own tickets, room changes, notices, duplicate lookup succeeded; internal notes returned 0 rows; queue estimate 200 `little_law` |
| Read-only queries as synthetic staff | Queue with student embed, notes with author embed, calendar, new submissions succeeded; analytics 200; student estimate 403 |

**Not performed:** hosted writes (request submission, escalation, internal note, calendar event, room change), because each creates hosted records and needs approval of specific synthetic data. Signed-in screens were verified by query and type checks, not by an authenticated browser session; a person should click through each role on the Preview. Native iOS and Android builds were not run.

## Deployment

- Project `cas-assist`, Preview target. Deployment `cas-assist-1uzzdup5i-nerkynerk.vercel.app` (`dpl_E7bFtvobjKuKdKqBCH1fR4MdekJr`).
- Branch alias `cas-assist-git-octup-safe-enhancements-nerkynerk.vercel.app` now points to it. Backend Preview `cas-assist-ox29tt9ps-nerkynerk.vercel.app` unchanged.
- Upload staged from a clean copy of tracked and new `Frontend/` files only (85 files, no environment files). The branch-scoped Preview values for `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` were supplied as build variables because the staged copy has no git remote; values were not printed and the temporary file was deleted.
- A first attempt (`cas-assist-ht8lqtyo5`) built without those values and was never aliased. An earlier attempt from inside `Frontend/` failed because the project root is `Frontend`.
- Production `cas-assist.vercel.app` still serves `dpl_3VBn9Pdsp8WjurkLp91WjPKRXBwr`.

## Risks and rollback

- **Rollback:** `vercel alias set cas-assist-ohmr9pabk-nerkynerk.vercel.app cas-assist-git-octup-safe-enhancements-nerkynerk.vercel.app` restores the previous Preview (`dpl_25xStHKn9kHsmyoBgHkD5dLSjaK9`). Source rollback: revert the files listed above.
- The inbox read state lives in browser storage, so it does not follow a user across devices.
- `admin.tsx` still uses some static light-theme colors; dark mode there is less polished than the redesigned screens.
- Document requests still offer registrar documents; this is a scope decision for the adviser, not changed here.
