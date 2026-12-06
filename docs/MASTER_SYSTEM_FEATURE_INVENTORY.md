# CAS ASSIST — Master system feature inventory

> Historical snapshot from November 26, 2026, kept for reference. The current inventory, roadmap and progress tracker is [MASTER_SYSTEM_FEATURE_INVENTORY_AND_ROADMAP.md](MASTER_SYSTEM_FEATURE_INVENTORY_AND_ROADMAP.md).

Repository-derived inventory of what CAS ASSIST actually contains, reconciled against `CAS_ASSIST_MASTER_SYSTEM_CONTEXT.md`. Inspected on November 26, 2026 on branch `octup/safe-enhancements`.

Status vocabulary: **Implemented** (works end to end), **Partial** (works but incomplete), **Backend-only** or **Database-only** (no interface), **Missing**, **Implemented differently** (exists but conflicts with the research or PRD). "Hosted" means checked against the hosted Supabase project and the current Vercel Preview. See [traceability matrix](SYSTEM_REQUIREMENTS_TRACEABILITY_MATRIX.md) for requirement mapping and [progress tracker](DEVELOPMENT_PROGRESS.md) for the checklist.

## Platform facts

| Item | Verified value |
|---|---|
| Frontend | Expo SDK 57, React Native 0.86, React 19.2, Expo Router (typed routes), React Native Web. Root `Frontend/`, npm. |
| Backend | Express 5, TypeScript, Zod, Helmet, rate limit, pino. Root `Backend/`, npm, Node 24. 175 Vitest tests. |
| Database | Supabase PostgreSQL with RLS. Baseline schema `Backend/supabase/migrations/202607280001_research_compliance.sql` plus security and feature migrations. |
| Hosting | Vercel project `cas-assist` (root `Frontend`) and `cas-assist-api` (root `Backend`). Preview alias `cas-assist-git-octup-safe-enhancements-nerkynerk.vercel.app` → backend Preview `cas-assist-ox29tt9ps-nerkynerk.vercel.app`. Production frontend `cas-assist.vercel.app` is unchanged. |
| Design system | `Frontend/src/constants/theme.ts`, `Frontend/src/components/ui/academic-ui.tsx`, self-hosted Newsreader and Public Sans in `Frontend/public/fonts/`. |

## Access states and workspaces

| ID | Feature | Roles / state | Route or surface | Source | Status | Notes |
|---|---|---|---|---|---|---|
| ACC-01 | Landing and role choice | Visitor | `/` (signed out) | `components/auth/auth-landing-screen.tsx` | Implemented | Redesigned. Copy no longer advertises appointments or "live queue numbers", which do not exist. |
| ACC-02 | Sign in with role category check | Visitor | `/` | `components/auth/login-screen.tsx`, `context/auth.tsx` | Implemented | Category mismatch signs the user out with an explanation. |
| ACC-03 | Self-registration (`@neu.edu.ph`, student number) | Visitor | `/` | `components/auth/register-screen.tsx`, trigger `create_registry_profile()` | Partial | Creates a `pending` student. Admin1-only provisioning is not built; public signup must be closed at the provider before that release (PRD §12). |
| ACC-04 | Pending, rejected, missing-membership screens | Pending / rejected | gate in `app/_layout.tsx` | `components/auth/verification-pending-screen.tsx` | Implemented | Uses `has_active_cas_access()`. |
| ACC-05 | Archived read-only access | `archived_read_only` | all history routes | `app/_layout.tsx`, `components/role-guard.tsx` | Implemented | Writes hidden in UI and blocked by RLS. |
| ACC-06 | Forgot / reset password, session-expired, maintenance screens | Visitor | — | — | Missing | Listed in master context §8.1. |
| ACC-07 | Desktop shell with grouped, role-scoped sidebar and top bar | All active | all routes ≥980 px | `components/app-tabs.web.tsx` | Implemented | New. Inbox count, theme toggle, sign-out, read-only badge. |
| ACC-08 | Mobile bottom navigation with labels | All active | all routes <980 px | `components/app-tabs.web.tsx`, native `components/app-tabs.tsx` | Implemented | Labels restored on phones. |

## Student workspace

| ID | Feature | Route | Source | Data / API | Status | Hosted | Gaps |
|---|---|---|---|---|---|---|---|
| STU-01 | Dashboard: action-required alerts, room-change slips, open requests with lifecycle, wait estimate, upcoming dates, notices | `/` | `components/dashboard/student-dashboard.tsx` | tickets, `spatial_logs`, `announcements`, `GET /api/queue/estimate`, activity feed | Implemented | Read queries verified | Appointment and queue-number cards out of current scope. |
| STU-02 | My requests: search, Open/Resolved/All, compact lifecycle per request | `/tickets` | `app/tickets.tsx` | `advising_ticket_pipeline` | Implemented | Verified (8 rows for test student) | — |
| STU-03 | New advising request with optional AI category suggestion | `/tickets?compose=1` | `app/tickets.tsx`, `components/tickets/ticket-category-picker.tsx` | insert ticket, `POST /api/ai/classify` | Implemented | Classifier verified in Phase 1.8; insert not run on hosted | No attachments, no review step. |
| STU-04 | Duplicate-safe resubmission (10-minute identical request reuse) | same | `app/tickets.tsx` | select before insert | Implemented | Lookup verified | Client-side guard; a database idempotency key would be stronger. |
| STU-05 | Request record: four-station lifecycle, stage meaning, staff message, history | `/ticket/[id]` | `components/tickets/ticket-detail-screen.tsx` | ticket row, audit (admin only) | Implemented | — | Student cannot reply in-app (FR-19). |
| STU-06 | Server-owned wait estimate (Little's Law) with unavailable state | `/`, `/tickets` | `components/tickets/queue-estimate-card.tsx`, `lib/queue.ts` | `GET /api/queue/estimate` | Implemented | 200, `little_law` | Replaced a client calculation that used hard-coded 5/45/15-minute values and RLS-limited rows. |
| STU-07 | Ask CAS AI with citations, uncertainty and feedback | `/chatbot` | `app/chatbot.tsx` | `POST /api/ai/query`, `/api/ai/feedback`, RPC fallbacks | Implemented | Prior acceptance | Retrieval is weighted keyword, not RAG. |
| STU-08 | Escalate an AI question to an advising request after review | `/chatbot` | `app/chatbot.tsx` (`EscalationSheet`) | `POST /api/ai/escalate` | Implemented | 401 unauthenticated verified; authenticated write not run on hosted | New UI for an existing backend route. |
| STU-09 | FAQ browser | `/faq` | `components/faq/faq-screen.tsx` | `tier1_knowledge_articles` | Implemented | — | Read only. |
| STU-10 | Notices and room changes with acknowledgement | `/explore` | `app/explore.tsx` | `announcements`, `spatial_logs`, `acknowledge_room_change` | Implemented | — | — |
| STU-11 | Academic calendar (month grid, agenda, type filter) | `/calendar` | `app/calendar.tsx` | `academic_calendar_events` | Implemented | Read verified (0 published events) | New screen for an existing table. |
| STU-12 | Inbox (requests, room changes, notices, upcoming dates; per-device read state) | `/notifications` | `app/notifications.tsx`, `context/activity.tsx` | derived from readable records | Partial | Sources verified | Not a persistent server inbox; no push delivery evidence. |
| STU-13 | Document requests | `/documents` | `app/documents.tsx` | `document_requests` | Implemented differently | — | Offers transcript, diploma and similar registrar documents. PRD §4 excludes official issuance; needs stakeholder scope decision. |
| STU-14 | Profile and appearance | `/profile` | `app/profile.tsx` | registry | Partial | — | No password change, no academic membership details. |
| STU-15 | Appointments, queue numbers, check-in | — | — | — | Missing | — | Master context Stage 5; PRD marks as out of core scope unless approved. *Update 2026-12-04:* office visits booked from a request, with check-in into the desk line, are approved (PRD FR-26) and implemented on `/ticket/[id]`; tested locally only, not yet on the hosted database. Student-issued queue numbers remain missing. |

## Faculty workspace

| ID | Feature | Route | Source | Status | Gaps |
|---|---|---|---|---|---|
| FAC-01 | Teaching dashboard: today/week schedule, assignments, notices | `/` | `components/dashboard/faculty-dashboard.tsx` | Implemented | — |
| FAC-02 | Publish room change for an assigned block | `/` (room-change view) | same | Implemented | Now includes effective date/time, current room locked to the assignment record, enrolled-student count before publishing, and honest delivery wording. |
| FAC-03 | Acknowledgement counts per room change (live) | `/` | same | Implemented | — |
| FAC-04 | Correct or withdraw a room change | — | — | Missing | `spatial_faculty_update` policy exists; no UI. |
| FAC-05 | Consultation availability, knowledge submissions | — | — | Missing | Master context §10.5–10.6. |

## Staff and administrator workspace

| ID | Feature | Roles | Route | Source | Status | Gaps |
|---|---|---|---|---|---|---|
| OPS-01 | Operations dashboard | staff | `/` | `components/dashboard/staff-dashboard.tsx` | Implemented | — |
| OPS-02 | Advising queue: search, status/priority/category filters, sort, compact lifecycle, quick "Start evaluation" | staff, super_admin | `/admin?tab=tickets` | `app/admin.tsx` | Implemented | No assignment or routing (columns not writable). |
| OPS-03 | Status transitions allowed by the database, with confirmation before resolving | staff, super_admin | `/ticket/[id]` | `components/tickets/ticket-detail-screen.tsx`, `lib/tickets.ts` | Implemented | Previously forced every ticket through Action Required. |
| OPS-04 | Staff-only internal notes | staff, super_admin | `/ticket/[id]` | same | Implemented | Read verified; insert not run on hosted. Uses existing `ticket_internal_notes`. |
| OPS-05 | Category correction with concurrency protection | staff | `/ticket/[id]` | same, RPC `correct_advising_ticket_category` | Implemented | Hosted migration applied (Phase 1.6). |
| OPS-06 | Student-visible response and request for information text | staff | — | — | Missing | `public_note` exists but column UPDATE is revoked; needs an RPC. |
| OPS-07 | Publish announcements by audience role, pin | staff, super_admin | `/admin?tab=announce` | `app/admin.tsx` | Partial | No expiry, priority, scheduling, preview, edit or withdraw. |
| OPS-08 | Calendar management (add, remove) | staff, super_admin | `/calendar` | `app/calendar.tsx` | Implemented | Insert/archive not run on hosted. |
| OPS-09 | Document request processing | staff, super_admin | `/admin?tab=documents` | `app/admin.tsx` | Implemented differently | See STU-13. |
| OPS-10 | Queue analytics (Little's Law, triangular) | staff, super_admin | `/`, `/analytics` | backend `/api/queue/analytics` | Implemented | Hosted returns `insufficient_history` for the triangular estimate. |
| ADM-01 | Overview dashboard | super_admin | `/` | `components/dashboard/admin-dashboard-home.tsx` | Implemented | — |
| ADM-02 | Accounts list with access status; super admins can make students read-only, revoke and (Admin1) restore access, with audit history | staff, super_admin | `/admin?tab=users` | `app/admin.tsx`, `components/admin/account-access-panel.tsx`, `POST /api/admin/accounts/:id/access` | Partial | Live on Preview; needs migration `202611260001` applied. Provisioning and verification still missing. |
| ADM-03 | Ticket audit log | super_admin | `/admin?tab=audit` | `app/admin.tsx` | Implemented | Ticket events only. |
| ADM-04 | System analytics | super_admin | `/analytics` | `components/analytics/system-analytics-screen.tsx`, RPC `get_system_analytics` | Implemented | — |
| ADM-05 | Admin1/Admin2 authority checks | super_admin | backend only | `Backend/src/middleware/admin-authority.ts` | Backend-only | No route uses it yet; hosted authority table absent at last inspection. |
| ADM-06 | Knowledge governance, academic data administration, configuration | super_admin | — | — | Missing | Master context §14–15, §23. |

## Backend and database capabilities without a full interface

| ID | Capability | Location | Status |
|---|---|---|---|
| DB-01 | `ticket_routing_history`, `assigned_to`, `assigned_office` | baseline migration | Database-only |
| DB-02 | `ticket_attachments` table and private buckets | baseline migration | Database-only; four Storage policies deferred |
| DB-03 | `handbook_source_documents`, `handbook_knowledge_embeddings` (pgvector 1536) | baseline migration | Database-only; no ingestion or retrieval |
| DB-04 | `device_push_tokens`, `notification_delivery_logs` | baseline migration, `hooks/use-push-notifications.ts` | Native token registration only; `POST /api/notifications/send` returns 202 without delivering |
| DB-05 | Legacy `push_notification_logs` with RLS disabled | hosted only | Security finding from Step 2.7, unresolved |

## Quality findings fixed in this pass

1. Student screens relabelled the research statuses as "In Queue", "Needs Info" and "Completed". All screens now use `lib/tickets.ts`, which holds the four exact labels.
2. `global.css` had an unclosed media query that swallowed the following rules. Fixed.
3. The AI assistant labelled confident answers "Needs confirmation" and claimed "Verified sources". Replaced with an explicit source citation for confident answers and an uncertainty label otherwise.
4. The faculty success message said students were "notified" whether or not any were enrolled. It now reports the enrolled count or says nobody will see it.
