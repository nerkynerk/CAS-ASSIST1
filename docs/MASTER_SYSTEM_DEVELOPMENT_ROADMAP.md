# CAS ASSIST — Master development roadmap

> Historical snapshot from November 26, 2026, kept for reference. The current inventory, roadmap and progress tracker is [MASTER_SYSTEM_FEATURE_INVENTORY_AND_ROADMAP.md](MASTER_SYSTEM_FEATURE_INVENTORY_AND_ROADMAP.md).

Sequenced plan from the current state to a defensible capstone system. Updated November 26, 2026. Status details: [progress tracker](DEVELOPMENT_PROGRESS.md). Requirement mapping: [traceability matrix](SYSTEM_REQUIREMENTS_TRACEABILITY_MATRIX.md). AI design: [AI architecture](AI_SYSTEM_ARCHITECTURE.md).

Ordering principle: finish workflows the research depends on before adding new modules, and never ship a screen whose data path is not authorized end to end.

## Where the project stands

| Stage | Status |
|---|---|
| Stage 0 — Existing application | Preserved |
| Stage 1 — Security hardening | Mostly done; four Storage policies and `push_notification_logs` RLS outstanding |
| Stage 2 — Admin authority foundation | Backend middleware and migration only; not wired to any route |
| AI Phase 1 — Inquiry classification | Done and hosted |
| AI Phase 1.6–1.8 — Release integration | Read-only Preview acceptance passed |
| **Design and workflow completion (this pass)** | Done locally, deployed to Preview: redesign, research status labels, server wait estimate, correct staff transitions, internal notes, calendar, inbox, AI escalation, faculty cohort preview |
| AI Phase 2 — Controlled knowledge base | Designed; blocked on hosted migration approval and pilot source |

## Next stages, in order

### 1. Hosted write acceptance for this pass (no code)
Approve specific synthetic records, then on the Preview: submit one request, escalate one AI question, add one internal note, add and remove one calendar event, publish one room change for a synthetic block. Record results in `docs/reviewer/`.
**Acceptance:** each write succeeds for the allowed role and is denied for another role.

### 2. Stage 3 — Complete the advising loop (P0)
- Migration `ticket_messages` (student-visible thread) with RPC `post_ticket_message(ticket, body, next_status)`: staff may post and transition; the owning student may post only while Action Required, which returns the ticket to Under Evaluation. Messages are immutable and audited.
- RPC `assign_advising_ticket(ticket, assignee, office, reason)` writing `ticket_routing_history`.
- Apply the four Storage policies; add attachment upload with type/size validation and signed-URL reads.
- Database idempotency key on ticket insert.
**Acceptance:** student answers an Action Required request without a new ticket; another student cannot read the thread or files; assignment history is visible to staff only.

### 3. AI Phase 2 — Controlled knowledge base (P0)
Implement the lifecycle in [AI architecture §3](AI_SYSTEM_ARCHITECTURE.md): columns on `handbook_source_documents`, submit/review/publish/withdraw RPCs with self-approval prevention, Knowledge Library and Review Queue screens, synthetic sources labelled as such, retrieval adapter behind `RetrieveApprovedReference`.
**Acceptance:** draft, expired, withdrawn and wrong-audience sources never appear in answers or file access; a second reviewer is required.

### 4. Stage 4 — Account administration (P0)
Admin1 provisioning and invitation through the backend using `admin-authority.ts`; CAS membership assignment; Admin2 restrictions; close public signup at the identity provider. Read-only, revoke and restore are already built (`docs/reviewer/ACCOUNT_ACCESS_GOVERNANCE.md`).
**Acceptance:** Admin2 cannot create accounts or change Admin1; every action is audited.

### 5. AI Phase 3 — Retrieval-augmented generation (P0)
Ingestion, chunking, embeddings, hybrid retrieval, grounded generation, citation validation. Model selection and any cost require approval.
**Acceptance:** evaluation in [AI architecture §6](AI_SYSTEM_ARCHITECTURE.md) on a reviewed question set.

### 6. Stage 6 — Communication completeness (P1)
Announcement expiry, priority, scheduling and withdrawal; room-change correction and withdrawal; server-side notification table replacing the per-device read state; push delivery worker with `notification_delivery_logs`.

### 7. Stage 5 — Appointments and queue numbers (P1, scope decision first)
The PRD treats appointment booking as outside the 22 modules. Proceed only after adviser approval; if approved, use transactional slot reservation.

*Update 2026-12-04:* the owner approved office visits booked from an existing advising request (PRD FR-26). They are implemented with transactional slot reservation and tested on isolated local databases; the hosted migration and deployment await approval. Report: `docs/reviewer/OFFICE_VISIT_APPOINTMENTS.md`. Student-issued queue numbers (joining the line without staff) remain open (G-07).

### 8. Stage 7–8 — Cross-platform release and evaluation
Native builds, accessibility review, ISO/IEC 25010 evaluation, security regression suite, queue-estimate accuracy (MAE between estimated and actual waits).

## Open decisions for the team or adviser

1. Document requests currently include transcripts and diplomas. Keep as CAS-assisted tracking only, or remove those types?
2. Who supplies and approves knowledge sources, and may Admin2 publish?
3. Approve hosted migrations for Stage 3 and AI Phase 2?
4. Approve appointment booking as an extension? *Decided 2026-12-04: yes, as request-linked office visits only (PRD §14).*
5. Promote the redesigned Preview to Production after acceptance?
