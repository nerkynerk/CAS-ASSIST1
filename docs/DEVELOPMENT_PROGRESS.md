# CAS ASSIST — Development progress

> Historical snapshot from November 26, 2026, kept for reference. The current inventory, roadmap and progress tracker is [MASTER_SYSTEM_FEATURE_INVENTORY_AND_ROADMAP.md](MASTER_SYSTEM_FEATURE_INVENTORY_AND_ROADMAP.md).

Concise checklist. Updated November 26, 2026. Details: [feature inventory](MASTER_SYSTEM_FEATURE_INVENTORY.md), [roadmap](MASTER_SYSTEM_DEVELOPMENT_ROADMAP.md).

Legend: ✅ done · 🟡 partial · ⏳ pending · ⛔ blocked · 🔍 awaiting approval. "Local" = typecheck, lint and web export pass. "Hosted" = verified on the Preview alias.

## Completed

- ✅ Security hardening Phase 1 (hosted public-only migration, restrictive policies) — hosted
- ✅ Naive Bayes inquiry classification with student override and staff correction — hosted
- ✅ Backend Preview deployment, exact-origin CORS — hosted
- ✅ Design system: Newsreader + Public Sans, ink-navy and teal tokens, Lifecycle Rail, notices, filter chips — local and hosted
- ✅ Grouped role-scoped desktop sidebar, top bar with inbox count, labelled mobile navigation — local and hosted
- ✅ Exact research status labels on every screen (`lib/tickets.ts`) — local
- ✅ Server-owned wait estimate replacing client calculation — hosted (`little_law`, 200)
- ✅ Staff transitions match the database rules, resolve requires confirmation — local
- ✅ Staff-only internal notes on ticket detail — hosted read; write pending acceptance
- ✅ Academic calendar screen with staff add/remove — hosted read; write pending acceptance
- ✅ AI answers show source citation or explicit uncertainty — local
- ✅ AI-to-ticket escalation with student review — local; hosted write pending acceptance
- ✅ Faculty room change: effective time, enrolled-student count, honest delivery wording — local
- ✅ Duplicate-safe request resubmission (client guard) — hosted read
- ✅ Landing page copy limited to real features — hosted
- ✅ Single-border fields; shared search field; consistent typeface and sentence case — local and hosted
- ✅ Guide alignment: solid high-contrast surfaces, section-level filters, accessible lifecycle colors, motion with reduced-motion support, adaptive Home action, staff "Queue at a glance" — local and hosted

## Partial

- 🟡 Inbox: derived from authorized records; read state per device; no server inbox or push delivery
- 🟡 Announcements: publish and pin only; no expiry, priority, schedule, withdraw
- 🟡 Accounts: read-only, revoke and restore access with audit (deployed to Preview; migration `202611260001` awaiting application)
- 🟡 Admin1/Admin2 authority: used by the account access route; provisioning routes not built
- 🟡 Profile: no membership details or password change

## Pending

- ⏳ Student reply to Action Required (`ticket_messages` + RPC)
- ⏳ Ticket assignment and routing RPC
- ⏳ Attachments (Storage policies, upload, signed URLs)
- ⏳ Password reset and session-expired screens
- ⏳ Room-change correction and withdrawal
- ⏳ AI Phase 3 RAG

## Blocked or awaiting approval

- ⛔🔍 AI Phase 2 knowledge governance — hosted migration approval and pilot source
- 🔍 Hosted write acceptance for this pass — approval of specific synthetic records
- 🔍 Document request scope (transcripts, diplomas)
- 🔍 Appointments as an extension (*decided 2026-12-04:* approved as request-linked office visits; implemented and tested locally; hosted migration and deployment await approval)
- 🔍 Promotion of the Preview to Production
- 🔍 *Added 2026-12-06:* class-roster import, estimate accuracy and the analytics fix are implemented and tested locally. Hosted migrations `202612040002` and `202612040003` await approval, together with `202612040001`. See the master roadmap, owner action O12.

## Last validation (November 26, 2026; frontend and Preview rows updated November 27)

| Check | Result |
|---|---|
| Frontend `tsc --noEmit` | Pass |
| Frontend `expo lint` | Pass, 0 warnings |
| Frontend `expo export --platform web --clear` | Pass |
| Backend `tsc --noEmit`, `vitest run` | Pass, 188/188 |
| Preview deployment `cas-assist-gmb1gi57c` (frontend, dashboard reference redesign with the official seal) and `cas-assist-lw9vvcamx` (backend, stable alias) | Ready; bundle uses the backend alias, no secret markers |
| Hosted read-only queries as test student and staff | All succeeded; RLS denials as expected |
