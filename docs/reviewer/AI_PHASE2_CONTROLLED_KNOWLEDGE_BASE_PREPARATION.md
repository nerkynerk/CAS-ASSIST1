# AI Phase 2 — Controlled CAS Knowledge Base Management

**Preparation completed November 25, 2026. Implementation awaits approval.**

Phase 2 addresses PRD FR-10, grounding Tier-1 answers in approved CAS handbooks, procedures and memos. Existing feedback and ticket escalation under FR-11 and FR-12 need regression coverage as retrieval changes. The user-facing assistant needs a source citation or an explicit uncertainty response with a route to human support. [Product requirements](../../PRD.md) · [Phase 1.8 acceptance](AI_PHASE1_8_LIVE_INTEGRATION_ACCEPTANCE.md)

## Starting point

- The current query route retrieves active, role-scoped workflow articles through `RetrieveApprovedReference`. The interface already carries document ID, chunk ID and version for a future adapter. [Approved-reference service](../../Backend/src/services/approved-reference.ts) · [AI route](../../Backend/src/routes/ai.ts)
- Repository SQL defines source documents and linked embedding chunks. Sources record paths, hashes, versions and verification attribution. The baseline chunk-read policy references verified, active source records. Verify the actual hosted policy, storage rules and data model read-only before drafting a migration. [Baseline migration](../../Backend/supabase/migrations/202607280001_research_compliance.sql)
- The Phase 1 classifier suggests draft categories. Document approvals and institutional answers use the separate FAQ retrieval path.

## Proposed first increment

1. Confirm CAS-approved document types, the source of official versions, who may submit or approve them, and which audiences may read each source. Obtain one approved pilot document with its applicable dates and review attribution.
2. Reuse the existing document and chunk records. Draft the smallest schema and workflow needed for immutable versions, effective and expiry dates, explicit audience, publication and withdrawal, and an approval audit trail. Test file access and chunk access together. Limit server-side service credentials to backend operations.
3. Add an approved-document retrieval adapter within the current service contract. Enforce active approval, effective dates and audience before ranking or serving any passage. Include version and section in the citation. A withdrawn source must disappear from both retrieval and direct file access.
4. Run isolated tests for draft and expired exclusion, audience and storage restrictions, missing or ambiguous sources, revocation, and concurrent approval. Verify authorized retrieval with citations and the existing workflow article, feedback and escalation paths before proposing a hosted Preview.

Implementation requires approval of the publisher and reviewer roles, pilot material and any schema or storage policy changes. The acceptance baseline uses synthetic or explicitly approved CAS material.
