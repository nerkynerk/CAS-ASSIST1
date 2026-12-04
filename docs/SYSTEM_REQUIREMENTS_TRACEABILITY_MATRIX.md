# CAS ASSIST — Requirements traceability matrix

Maps the 22 Chapter 3 research modules and PRD requirements to screens, services, data, controls and evidence. Status as of November 26, 2026. Feature IDs refer to the [feature inventory](MASTER_SYSTEM_FEATURE_INVENTORY.md).

Evidence key: **L** local typecheck/lint/export, **T** automated backend tests, **H** hosted read-only verification on the current Preview, **P** earlier hosted acceptance recorded in `docs/reviewer/`, **—** none.

## Research modules

| # | Module | PRD | Screens / services | Data and controls | Status | Evidence | Remaining |
|---|---|---|---|---|---|---|---|
| 1 | Registration and domain validation | FR-01 | ACC-02, ACC-03 | `create_registry_profile()` rejects non-`@neu.edu.ph`; `has_active_cas_access()` | Partial | P | Admin1-controlled provisioning; close public signup at provider |
| 2 | Role-based access control | FR-02 | Role-scoped sidebar (ACC-07), `RoleGuard`, `Tabs.Protected` | RLS policies, backend `allowRoles`, restrictive Phase 1 policies | Implemented | T, P, H | Admin1/Admin2 checks on real admin routes |
| 3 | Account lifecycle automation | FR-03 | ACC-04, ACC-05 | `account_lifecycle`, `has_cas_history_access()` | Partial | P | Automated archive on program shift; suspension; revocation |
| 4 | Student profile and academic backlog | FR-04 | STU-14 | registry, `student_program_memberships` | Partial | — | Show verified program/year/block; backlog context |
| 5 | Advising submission | FR-05, FR-22 | STU-03, STU-04 | `tickets_active_student_insert` policy | Implemented | L, H (lookup) | Review step; database idempotency key |
| 6 | Secure ticket attachments | FR-06 | — | `ticket_attachments`, private bucket | Database-only | — | Storage policies, upload UI, signed URLs |
| 7 | Staff triage and routing | FR-07, FR-24 | OPS-02, OPS-04, OPS-05 | `ticket_internal_notes` (staff RLS), category RPC | Partial | L, H (read), P | Assignment/routing RPC; student-visible response |
| 8 | Four-state ticket synchronization | FR-08 | STU-02, STU-05, OPS-03, Lifecycle Rail | `validate_ticket_transition()`, `transition_advising_ticket_status`, Realtime | Implemented | L, T, P | Student reply loop (FR-19) |
| 9 | Staff action audit logging | FR-09 | ADM-03, ticket history | `ticket_audit_logs`, immutable trigger | Implemented | P | Audit for non-ticket actions |
| 10 | Natural-language query interface | FR-10 | STU-07 | `POST /api/ai/query`, `tier1_knowledge_articles` | Implemented | T, P | Grounding in approved documents (AI Phase 2–3) |
| 11 | Verified handbook and vector mapping | FR-10, FR-20 | — | `handbook_source_documents`, `handbook_knowledge_embeddings` | Database-only | — | AI Phase 2 governance, Phase 3 retrieval |
| 12 | AI deflection feedback | FR-11 | STU-07 | `ai_query_logs.resolved_inquiry`, `outcome` | Implemented | T | Feedback analytics |
| 13 | AI-to-ticket escalation | FR-12 | STU-08 | `POST /api/ai/escalate` → `escalate_ai_query_to_ticket` | Implemented | L, H (401) | Hosted authenticated escalation test with an approved synthetic record |
| 14 | Faculty schedule and room changes | FR-13 | FAC-01, FAC-02 | `spatial_faculty_insert` requires own assignment | Implemented | P | Correct/withdraw a change |
| 15 | Cohort isolation | FR-14, FR-23 | FAC-02 cohort count, STU-01 | `spatial_cohort_read` via `student_enrollments` | Implemented | P, H | Approved roster import process |
| 16 | Real-time targeted notifications | FR-14, FR-21 | STU-12, Realtime on dashboards | Supabase Realtime, `device_push_tokens` | Partial | H (sources) | Server-side inbox table; push delivery worker with logs |
| 17 | Announcement management | FR-15 | OPS-07 | `announcements_staff_manage` | Partial | P | Expiry, priority, scheduling, withdraw |
| 18 | Chronological bulletin | FR-15 | STU-10, STU-01 | `announcements_targeted_read` | Implemented | H | — |
| 19 | Academic calendar | FR-16 | STU-11, OPS-08 | `calendar_targeted_read`, `calendar_staff_manage` | Implemented | L, H (read) | Reminders; hosted write test |
| 20 | Little's Law queue model | FR-17 | STU-06, OPS-10 | `get_student_queue_estimate` (service role only) | Implemented | T, H | Estimate accuracy evaluation (MAE) |
| 21 | Triangular service-time model | FR-17 | OPS-10 | `get_queue_analytics` | Implemented | T, H | Needs ≥3 resolved tickets in window; observed service start times |
| 22 | Administrative analytics | FR-18 | ADM-04 | `get_system_analytics` | Implemented | P | Date-filtered exports; AI performance panels |

## Supporting requirements

| ID | Requirement | Status | Where |
|---|---|---|---|
| FR-19 | Action Required response loop | Missing | Needs `ticket_messages` table and RPC (see [roadmap](MASTER_SYSTEM_DEVELOPMENT_ROADMAP.md) Stage 3) |
| FR-20 | Knowledge provenance, versioning, safe abstention | Partial | Abstention and citation implemented; versioned approval missing |
| FR-21 | Persistent inbox with read/unread | Partial | Derived inbox with per-device read state |
| FR-22 | Idempotent submission | Partial | Client duplicate guard |
| FR-25 | Accessible empty, loading, error, permission-denied states | Implemented | Shared `EmptyState`, `Notice`, `RoleGuard`; visible keyboard focus in `global.css` |

## Security controls verified on hosted Preview (November 26, 2026, read only)

| Control | Result |
|---|---|
| Student cannot read `ticket_internal_notes` | 0 rows returned |
| Staff denied student-only `GET /api/queue/estimate` | 403 |
| Unauthenticated `GET /api/queue/estimate`, `POST /api/ai/escalate` | 401 |
| CORS preflight from Preview alias | 204 with exact origin |
| Hosted bundle contains no service-role or secret markers | 0 matches |
