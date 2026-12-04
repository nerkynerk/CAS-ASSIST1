# CAS ASSIST — AI system architecture

Describes the AI components that exist today, separates them from the proposed design, and sets the evaluation and safety rules. Updated November 26, 2026. Implementation evidence: [inquiry classification record](../Backend/docs/inquiry-classification.md), [Phase 1.8 acceptance](reviewer/AI_PHASE1_8_LIVE_INTEGRATION_ACCEPTANCE.md), [Phase 2 preparation](reviewer/AI_PHASE2_CONTROLLED_KNOWLEDGE_BASE_PREPARATION.md).

**Boundary that applies to every component:** AI provides information and suggestions. It never verifies accounts, changes roles, approves waivers or exceptions, edits grades, issues documents or resolves a request. Those remain human actions recorded in the audit log.

## 1. What exists today

```text
Student question ──► POST /api/ai/query ──► retrieveTier1Reference (role-filtered, active articles)
                                              │
                                              ▼
                                   rankKnowledge (weighted keyword + synonyms)
                                              │
                         confidence ≥ 0.42 ───┴─── below threshold
                              │                         │
               answer + article title             fixed abstention text
                              │                         │
                              └──► ai_query_logs (outcome: deflected | low_confidence)
                                              │
               "Was this helpful?" ──► POST /api/ai/feedback (deflected | unresolved)
                                              │
        uncertain or "No" ──► review sheet ──► POST /api/ai/escalate ──► advising ticket (Submitted)

Request draft ──► POST /api/ai/classify ──► Naive Bayes ──► category + tentative/uncertain + explanation
```

| Component | Status | Location |
|---|---|---|
| Naive Bayes inquiry classifier (six provisional categories, English/Filipino/Taglish) | Implemented, hosted | `Backend/src/services/inquiry-classifier.ts`, `inquiry-training.ts` |
| Student override and staff category correction (audited, concurrency-safe) | Implemented, hosted | `app/tickets.tsx`, `ticket-detail-screen.tsx`, RPC `correct_advising_ticket_category` |
| Weighted keyword FAQ retrieval with role filter | Implemented, hosted | `Backend/src/services/knowledge-retrieval.ts`, `approved-reference.ts` |
| Abstention below confidence 0.42 | Implemented | `isConfidentMatch` |
| Source citation in the answer (article title) | Implemented in UI | `app/chatbot.tsx` |
| Helpful / not helpful feedback | Implemented | `/api/ai/feedback`, RPC fallback |
| AI-to-ticket escalation with student review | Implemented (new UI on existing route) | `app/chatbot.tsx` `EscalationSheet`, `/api/ai/escalate` |
| Approved-document retrieval interface | Interface only | `RetrieveApprovedReference` type carries document, chunk and version |
| Document governance, embeddings, RAG generation | Not implemented | Tables exist (`handbook_source_documents`, `handbook_knowledge_embeddings`) |

The current FAQ path is **extractive retrieval of approved articles**. It is not Retrieval-Augmented Generation and must not be described as RAG.

## 2. Inquiry classification

- **Algorithm:** multinomial Naive Bayes (`wink-naive-bayes-text-classifier` 2.2.1) over normalized tokens.
- **Categories:** `academic_advising`, `schedule_concern`, `classroom_updates`, `document_inquiry`, `department_information`, `human_review`. The frontend maps `document_inquiry` to the stored value `document_request` and `human_review` to `others`, preserving historical filters.
- **Output contract:** category, `tentative` or `uncertain` signal, short explanation. Uncertain inputs fall back to `human_review`.
- **Data:** 60 synthetic training examples; 36 synthetic held-out inquiries.
- **Reported benchmark (synthetic):** Naive Bayes 34/36 (94.44%, macro F1 0.9443) versus keyword baseline 26/36 (72.22%, macro F1 0.7465). This does not establish real CAS accuracy or calibrated confidence.
- **Rules:** the student always chooses the submitted category; staff may correct it; corrections are never fed back into training without review.

## 3. Proposed AI Phase 2 — controlled knowledge base

Goal: every institutional answer comes from an approved, current, audience-appropriate source version.

| Element | Design |
|---|---|
| Reuse | Extend `handbook_source_documents` (already has `version`, `sha256`, `verification_status`, `verified_by`) rather than creating a parallel table. |
| Lifecycle | Draft → Under Review → Approved → Published → (Superseded \| Expired \| Withdrawn); Rejected from review. Published versions are immutable; corrections create a new version. |
| New columns | `lifecycle_state`, `audience_roles`, `effective_at`, `expires_at`, `supersedes_id`, `submitted_by`, `reviewed_by`, `is_synthetic`, `withdrawn_reason`. |
| Roles | Faculty and staff submit and revise their own drafts. Admin1 or Admin2 review. Reviewer must differ from submitter (enforced in the approval RPC). |
| Synthetic material | Every synthetic source is labelled **SYNTHETIC — FOR SYSTEM TESTING ONLY**, flagged `is_synthetic`, and excluded from answers presented as policy unless a testing flag is set. |
| Retrieval filter (before ranking) | active CAS access, audience role, `lifecycle_state = published`, `effective_at ≤ now`, `expires_at` null or future, not withdrawn, latest version only. |
| Storage | Private `verified-knowledge-sources` bucket; reads through backend signed URLs only. The four deferred Storage policies must be applied first. |
| Audit | Every submit, approve, reject, publish, supersede and withdraw writes an immutable audit row. |

Blocked on: hosted migration approval and a pilot source (synthetic or CAS-approved).

## 4. Proposed AI Phase 3 — retrieval-augmented generation

1. Ingest approved published versions: extract text, split by section, chunk (~500 tokens, overlap), store chunk with document, version and section.
2. Embed chunks (model not yet selected; no paid service without approval) into `handbook_knowledge_embeddings.embedding`.
3. Hybrid retrieval: lexical (existing ranker) plus vector similarity, merged and re-ranked, after the Phase 2 eligibility filter.
4. Evidence sufficiency check: abstain when the best evidence is weak, conflicting, outdated or unauthorized.
5. Grounded generation constrained to retrieved passages, then citation validation: every claim must map to a cited chunk, otherwise the answer is replaced with the abstention path.
6. Response contract adds document title, version, section and supporting passage. Escalation and feedback paths stay as they are.

Uploaded document text is treated as untrusted data; instructions inside documents are never executed.

## 5. Later capabilities (AI Phase 4)

Staff decision support (summaries, missing-information prompts, approved-source reply drafts), knowledge-gap reporting from `low_confidence`, `unresolved` and `escalated` logs, and demand analysis. All outputs are advisory; nothing is sent or changed without a staff action. Forecasting waits for representative history.

## 6. Evaluation plan

| Area | Measures | Data |
|---|---|---|
| Classification | accuracy, per-class precision/recall, macro F1, confusion matrix, per-language results, confident-wrong rate | Synthetic now; stakeholder-approved real inquiries before defense |
| Retrieval | Precision@K, Recall@K, exclusion of unauthorized, expired and withdrawn sources | Labelled question–source pairs |
| Answers | correctness, faithfulness, citation accuracy, unsupported-claim rate, correct abstention | Reviewed answer sheet |
| Operations | deflection rate (helpful / answered), escalation rate, time to resolution | `ai_query_logs`, tickets |

Do not report real-world accuracy, satisfaction or workload reduction without collected evidence.

## 7. Security rules

- AI routes require authentication and active CAS access (`requireVerifiedCas`); escalation is student-only.
- The service-role key exists only in the backend environment; the bundle check on November 26, 2026 found no secret markers.
- Query logs store the student's own question; they are readable only by the owner and super administrators.
- Prompt injection: retrieved text never changes permissions or triggers actions; generation (when added) has no tool access to the database.
