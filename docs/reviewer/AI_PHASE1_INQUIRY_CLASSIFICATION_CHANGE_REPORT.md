# AI Phase 1 change report — Intelligent inquiry classification

**November 24, 2026** · Branch `octup/safe-enhancements` · Locally implemented and tested. Hosted release pending.

Students can now request a category suggestion while drafting a helpdesk ticket in English, Filipino, or Taglish. They choose the final category and can submit manually if the suggestion service is unavailable. This supports structured ticket creation (FR-05) and staff triage (FR-07). The six categories are prototype assumptions pending departmental validation.

## What changed

- **Student ticket form.** In **Requests → New Request**, students can describe a concern, request a suggestion, read its explanation and accept it or choose another category. Editing the description invalidates an earlier suggestion. The form reuses the existing category chips, card styling and ticket submission path. The visual references were `Requests.png` and `RequestsNew.png`.
- **Classifier.** The new `POST /api/ai/classify` endpoint checks the student's verified, active CAS membership. A local Naive Bayes model trained on 60 synthetic examples predicts academic advising, schedule concern, classroom updates, document inquiry, department information or human review. It labels suggestions tentative or uncertain. The classifier processes the draft in memory. The ticket stores the category selected by the student.
- **Staff correction.** Active verified office staff can correct the category on an open ticket. The database rejects a correction if another user has already changed the reviewed category. The existing audit trigger records the staff actor and the before-and-after values. The operation changes only the category and update timestamp. The four ticket statuses, staff assignment and Admin1/Admin2 authority retain their existing controls.
- **Tier-1 assistant and future RAG.** Inspection found that Express and its Supabase fallback rank role-scoped articles by weighted text matches and return stored answers. The new retrieval interface preserves that behavior and defines citation fields for a future document adapter. The repository already has source-document and pgvector chunk tables. Approved CAS documents, audience and version rules, embedding generation, vector search and evaluation of cited answers are still required for handbook-based RAG.

## Files changed in Phase 1

Paths below are relative to the repository root.

- **API and model** — `Backend/src/routes/ai.ts`, `Backend/src/services/inquiry-classifier.ts`, `Backend/src/services/inquiry-training.ts`, `Backend/src/services/approved-reference.ts`, `Backend/src/wink-classifier.d.ts`, `Backend/package.json` and `Backend/package-lock.json`.
- **Ticket UI** — `Frontend/src/app/tickets.tsx`, `Frontend/src/components/tickets/ticket-category-picker.tsx` and `Frontend/src/components/tickets/ticket-detail-screen.tsx`.
- **Evaluation and tests** — `Backend/scripts/evaluation/synthetic-holdout.json`, `Backend/scripts/evaluation/keyword-baseline.ts`, `Backend/scripts/evaluation/evaluate-inquiries.ts`, `Backend/test/authorization.test.ts` and `Backend/supabase/tests/ticket_category_correction.sql`.
- **Database migration** — `Backend/supabase/migrations/202611240001_ticket_category_correction.sql` adds the staff correction RPC.
- **Documentation** — `Backend/docs/inquiry-classification.md`, `Backend/README.md`, `PRD.md`, `ARCHITECTURE.md`, `DESIGN.md` and `MEMORY.md`.

## Evaluation and verification

On 36 held-out synthetic inquiries, the classifier matched **34/36** labels (94.44% accuracy, 0.9443 macro-F1). The fixed keyword baseline matched **26/36** (72.22% accuracy, 0.7465 macro-F1). Each category had two examples in each language group. The classifier unnecessarily deferred a Filipino document inquiry and assigned a classroom category to a mixed transcript-and-classroom request that needed human review. These results do not establish real-world CAS accuracy or calibrated confidence. To reproduce the comparison, run `npm run evaluate:inquiries` from `Backend/`.

The following checks ran during implementation:

- Backend type checking, build and all **172 automated tests** passed. Two evaluation runs produced identical output.
- Frontend type checking, lint and Expo web export passed. Chrome tests with synthetic fixtures covered manual override, stale suggestions, submission during API failure and staff correction at mobile and desktop viewport sizes.
- The migration chain and correction regression passed in isolated PostgreSQL with synthetic Auth and Storage fixtures. Checks covered authorization, stale corrections, resolved tickets and attribution of the audit entry to the staff member.
- Expo Doctor passed **20 of 21** checks. Its dependency check reported nine existing Expo patch-version mismatches. Hosted Auth/PostgREST integration, simultaneous database sessions and native-device rendering remain unverified.

## Release and rollback

The changes were left uncommitted on the feature branch. Student suggestions require the updated Express API and Expo client. Hosted staff correction also requires separate approval and application of the SQL migration. No change was pushed, deployed or applied to the hosted database.

To withdraw the feature after a future release, restore the prior client and API versions. Existing readers support the saved category text. The new staff RPC can then have its execute privilege revoked separately. [Migration for review](../../Backend/supabase/migrations/202611240001_ticket_category_correction.sql) · [Implementation notes and evaluation procedure](../../Backend/docs/inquiry-classification.md)
