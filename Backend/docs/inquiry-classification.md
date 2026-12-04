# Inquiry classification prototype

## Existing workflow

The Expo chatbot calls Express `POST /api/ai/query`, which answers from the CAS knowledge base by retrieval-augmented generation (see the [API README](../README.md#the-cas-assistant-retrieval-augmented-generation)). There is no second answering engine in SQL. Each question and its outcome are written to `ai_query_logs`; students can rate answered questions and escalate unanswered ones into advising requests. [Chat screen](../../Frontend/src/app/chatbot.tsx) · [AI routes](../src/routes/ai.ts)

The student form submits through the `create_advising_ticket` database function with an idempotency key, so a retried submission never creates a duplicate. The function fixes the status, priority, origin and reference number server-side. Staff work from the paginated `staff_ticket_queue` (oldest first by default) and move requests through the four statuses with dedicated functions that also record the status history and message thread. [Request form](../../Frontend/src/app/tickets.tsx) · [Ticket workflow migration](../supabase/migrations/202611280001_ticket_workflow.sql)

## Using a suggestion

1. Configure the existing Express gateway and point `EXPO_PUBLIC_API_URL` at its origin. Release builds require HTTPS. Development builds also accept HTTP for local testing. The classifier requires no external AI key or model download. Use a verified student with current CAS membership.
2. In **Requests → New Request**, enter a concern and select **Suggest a category (AI prototype)**. The API accepts a single trimmed `text` field of 3–800 characters.
3. Read the explanation, use the suggestion or choose another chip, then submit. Editing the text clears the previous suggestion and invalidates any outstanding response. Manual selection works when the API is offline.

The provisional topics are academic advising, schedule concern, classroom updates, document inquiry, department information and other / human review. Document inquiry maps to the existing ticket value `document_request` and human review to `others`. General inquiry and grades remain available manually. A document inquiry creates an ordinary helpdesk ticket.

The classifier learns once per API process from 60 authored synthetic questions using multinomial Naive Bayes. Unicode word tokens and English/Filipino stop words support code-switching. The ranking uses distinct recognized words. Unknown input, less than 30% recognized vocabulary, a top-two log-odds gap below 1.5, or the learned review class produces `human_review`. The signal is `tentative` or `uncertain`. Both thresholds are prototype assumptions. The API computes the suggestion in memory and stores neither the draft nor the prediction. [Classifier](../src/services/inquiry-classifier.ts) · [Training examples](../src/services/inquiry-training.ts) · [Wink classifier API](https://winkjs.org/wink-naive-bayes-text-classifier/NaiveBayesTextClassifier.html)

## Staff correction and release dependency

When a staff member selects **Save category**, the client sends the reviewed category, its original `updated_at` string and the requested replacement to `correct_advising_ticket_category` using the staff session. The database checks active verified staff status, allowed new values and an exact match to both reviewed fields. This rejects an outdated form even when the ticket returns to a previous category. It accepts corrections on active tickets in the three open statuses, including tickets with legacy labels. The update and audit record share one transaction and preserve the original actor.

The operator applied the reviewed staff correction migration and reported all six hosted postflight checks true. Student suggestions need the updated Express API and Expo client. Application rollback restores the prior client and API versions. Historical categories remain readable. [Release and migration-history procedure](../../docs/reviewer/AI_PHASE1_6_RELEASE_INTEGRATION.md) · [Rollback-only SQL regression](../supabase/tests/ticket_category_correction.sql)

## Reproducing the evaluation

From `Backend/`, run `npm ci` and `npm run evaluate:inquiries`. The evaluator runs the production classifier and a fixed literal-word baseline on the same 36 held-out synthetic inquiries. Each of the six categories has two English, two Filipino and two Taglish examples. Only the evaluation script reads the holdout. A normalized duplicate check rejects overlaps with the training corpus. The baseline counts distinct topic words and sends ties or zero matches to review. [Holdout](../scripts/evaluation/synthetic-holdout.json) · [Baseline](../scripts/evaluation/keyword-baseline.ts) · [Evaluator](../scripts/evaluation/evaluate-inquiries.ts)

Accuracy counts exact matches across all 36 rows, including review decisions. Macro-F1 averages each of the six category F1 scores equally.

- **Classifier** matched 34/36 (94.44% accuracy, 0.9443 macro-F1). It sent six inquiries to review. A Filipino document inquiry went to review unnecessarily. A mixed transcript/classroom inquiry received a classroom suggestion.
- **Keyword baseline** matched 26/36 (72.22% accuracy, 0.7465 macro-F1). It sent 16 inquiries to review.

These results describe a small, balanced, author-labeled synthetic set. Real category frequencies, multilingual accuracy, rare cases and uncertainty calibration remain unknown. Use a separately collected, appropriately de-identified and independently labeled CAS sample before relying on performance in practice.

## Approved-document retrieval

The repo defines `handbook_source_documents` for file provenance, checksum, version and verification, and `handbook_knowledge_embeddings` for linked text chunks and nullable 1,536-dimensional pgvector values. The inspected runtime has no embedding generator, similarity query or passage-grounded generation step. The new `RetrieveApprovedReference(query, role)` interface returns one ranked candidate with citation metadata or `null`. Its current adapter searches only active role-scoped Tier-1 articles. A future document result carries document ID, chunk ID, version and title. [Retrieval contract and adapter](../src/services/approved-reference.ts)

Before enabling document answers, obtain approved sources, define audience and effective-version rules, chunk and embed approved documents with a compatible model, and join every retrieved chunk to a current verified source with explicit audience access. Validate retrieval and abstention on independent questions. Return verifiable citations and preserve human escalation for unsupported answers. The existing pgvector schema can support that work.

## Local verification on 2026-11-24

- `Backend/` passed `npm run build` and all 172 tests in `npm test`. Added HTTP cases cover input validation, active CAS student access, abstention, the response contract and absence of database writes. The existing article answer and role filter also have regression coverage. Two runs of `npm run evaluate:inquiries` produced identical output.
- `Frontend/` passed `npm run typecheck`, `npm run lint` and `npm run build:web`. The exported app ran in Chrome with synthetic API and Supabase fixtures at a 390-pixel student viewport and a 1,280-pixel staff/admin viewport. Checks covered accepting and overriding suggestions, ignoring late responses, abstention, manual submission during an API failure, staff correction and the absence of a correction control for super admins.
- The repository migration chain and `supabase/tests/ticket_category_correction.sql` ran in isolated in-memory PostgreSQL (PGlite with pgvector and fixture Auth/Storage schemas). The test checked staff-only authorization, category validation, stale writes, resolved tickets and the audited actor and field changes. Hosted Auth, PostgREST, simultaneous sessions and native-device rendering were outside these tests.
- Expo Doctor passed 20 of 21 checks. Its SDK package check and `expo install --check` identified nine existing frontend patch-version mismatches. This phase updated only the backend dependency lock.

The main frontend changes are [ticket submission](../../Frontend/src/app/tickets.tsx), the [shared category picker](../../Frontend/src/components/tickets/ticket-category-picker.tsx) and [staff ticket detail](../../Frontend/src/components/tickets/ticket-detail-screen.tsx). Backend changes comprise the classifier and training corpus, AI routes and retrieval adapter, [typed library binding](../src/wink-classifier.d.ts), package manifest and lock, evaluation files, [HTTP tests](../test/authorization.test.ts), and the correction migration and SQL tests linked above. The backend README and project PRD, architecture, design and memory documents record the prototype and release dependency.
