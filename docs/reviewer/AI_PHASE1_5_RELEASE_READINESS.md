# AI Phase 1.5 release readiness and migration review

**Historical procedure.** The operator subsequently applied the reviewed correction RPC and verified all six postflight checks on the target project. Skip the first-application steps below. [Current release status and procedure](AI_PHASE1_6_RELEASE_INTEGRATION.md)

**GO for operator-approved migration · November 24, 2026 · `octup/safe-enhancements`**

The operator reports that the hosted structural preflight passed and that the ticket's BEFORE UPDATE trigger assigns `now()`. The revised RPC checks the timestamp returned after that trigger. The migration below supersedes the earlier candidate and awaits approval. [Final timestamp fix and tests](AI_PHASE1_5_TICKET_TIMESTAMP_FIX.md)

## Findings and changes

- **High, fixed — insecure gateway configuration.** A release build configured with an HTTP API origin could send a student bearer token and draft over plaintext. The shared client now requires HTTPS in release builds and permits HTTP in development. An unavailable gateway still allows manual ticket submission. [API client](../../Frontend/src/lib/api.ts)
- **Medium, fixed — stale category corrections.** Comparing only the category allowed an outdated form to save if a ticket changed from A to B and back to A. The form now passes the original database timestamp at full precision. The RPC compares both values in one UPDATE, advances the timestamp and accepts only the three open statuses. [Migration](../../Backend/supabase/migrations/202611240001_ticket_category_correction.sql) · [Staff form](../../Frontend/src/components/tickets/ticket-detail-screen.tsx) · [SQL regression](../../Backend/supabase/tests/ticket_category_correction.sql)
- **Low, fixed — misleading ticket update notice.** A category correction triggered wording that implied a status transition. The notice now identifies the displayed value as the current status. [Student ticket list](../../Frontend/src/app/tickets.tsx)
- **Medium, release procedure — cached public gateway origin.** Two consecutive Expo exports with different `EXPO_PUBLIC_API_URL` values produced the same bundle. The second still contained the previous HTTPS fixture origin. Use a clean export when switching environments and verify the gateway origin in the bundle intended for distribution.

The classifier, training examples, holdout and package manifests received no changes during this review. The release SQL checks are new. The implementation guide and project memory record the revised client and RPC contracts. [Implementation guide](../../Backend/docs/inquiry-classification.md) · [Project memory](../../MEMORY.md)

## Authorization and audit

The Expo staff form calls the RPC with the signed-in user's JWT. The database verifies active CAS access and the registry's office-staff role. Students, faculty, archived or pending staff and both super-admin authority levels cannot correct categories. The SQL function runs with its owner's privileges and a fixed `pg_catalog, pg_temp` search path. Only `authenticated` receives API execution privileges. The service role used by Express for identity and membership lookups has no EXECUTE grant on the correction RPC. The server-side classifier accepts only the draft, processes it in memory and has no external model or ticket-write call.

A successful correction updates only `category` and `updated_at`. The existing trigger writes the staff member's `auth.uid()` to the audit record in the same transaction. The RPC does not grant direct table UPDATE, change status or assignment, or touch account or Admin1/Admin2 records. The hosted checks verify the assumptions behind this review.

## Verification

- **Backend.** Type checking, build and all **172 tests** passed. Coverage includes authorized and denied student classification, English/Filipino/Taglish predictions, abstention and absence of prediction writes.
- **Frontend.** Type checking, lint and Expo web export passed. Chrome with synthetic fixtures verified manual-only submission, selecting and overriding a suggestion, discarding a late response, API failure fallback, staff save and super-admin control visibility. The first HTTP-origin test exposed the stale build cache described above. After a clean export, the app issued zero calls to the insecure gateway and successfully submitted the manually categorized ticket.
- **Database.** The unmodified migration chain and focused regression passed in isolated PGlite with pgvector. PostgreSQL 17.9 independently passed both catalog checks, the correction and Phase 1 security suites, student ticket creation through RLS, and the existing status transitions. With two authenticated staff sessions, the second writer demonstrably waited on the first, then received `P0002`. Exactly one correction and one audit entry with the winning staff UUID remained. The native test used synthetic Auth/Storage fixtures and an array stand-in for the unrelated embedding column. Hosted JWT/PostgREST writes and native-device rendering remain untested.
- **Fixed synthetic benchmark.** `npm run evaluate:inquiries` in `Backend/` reproduced **34/36, 94.44% accuracy, 0.9443 macro-F1** for the model and **26/36, 72.22%, 0.7465** for the keyword baseline. A Filipino document inquiry was deferred and a mixed transcript/classroom inquiry received a classroom suggestion. Real-world performance and confidence calibration remain unverified.
- **Open diagnostic.** Expo Doctor passed **20/21**. Nine existing Expo packages differ from the recommended SDK patch versions. The frontend build and tested workflows passed with the current lockfile.

During verification, the first preflight draft incorrectly expected two helpers' original search paths. The shipped query checks the hardened paths and passed against the migrated fixture. The temporary PostgreSQL processes were stopped. Local execution policy blocked recursive cleanup of their synthetic data directories under the OS temporary folder.

## Hosted release procedure

1. Open Supabase SQL Editor for project **`rueukwztuflgpuvopmlu`** as `postgres`. Run the select-only preflight. Expect all prerequisite booleans true, zero existing overloads and `version_recorded = false` for a first application. Review category CHECKs against all eight allowed ticket values, any required columns omitted by the student INSERT, and any UPDATE triggers that could change other fields or the timestamp. An unexpected result, missing history relation, or an unverifiable trigger requires reconciliation before execution. [Preflight SQL](../../Backend/supabase/audits/ticket_category_preflight.sql)
2. After approval, verify the exact raw-file SHA-256 below with `Get-FileHash -Algorithm SHA256` from PowerShell. Use the reviewed LF file. Paste the **entire migration, including BEGIN and COMMIT**, into a new SQL Editor tab for the same project and run it once. This creates the four-argument RPC and grants execution. The classifier needs no schema changes. [Exact migration](../../Backend/supabase/migrations/202611240001_ticket_category_correction.sql)

   `Backend/supabase/migrations/202611240001_ticket_category_correction.sql`  
   `988337AC2EA1E9479DFD28F478BF302EE347CEA746EECD073972D5E6E1778E17`

3. Run the select-only postflight. Expect **one row, every value true**. It checks the reviewed function body, arguments, owner, search path, grants, single signature and direct-update restrictions. If SQL Editor times out or the routine or version already exists, inspect the catalog and history before any retry. A three-argument draft or multiple overloads requires manual reconciliation. [Postflight SQL](../../Backend/supabase/audits/ticket_category_postflight.sql)
4. Record project, version, hash, operator and verification result. SQL Editor application and CLI migration history are separate. If the exact reviewed RPC is present but version `202611240001` is missing, reconcile **only that version** under separate authorization. From `Backend/` with the target verified, use `supabase migration list` and, where appropriate, `supabase migration repair 202611240001 --status applied` with the installed CLI's remote-target option. Repair changes history only. Avoid a blanket `db push` or replay of earlier manually applied foundations. [Supabase migration history guidance](https://supabase.com/docs/guides/deployment/database-migrations)
5. After database verification, deploy the Express API and check `GET /api/health` on its HTTPS origin. Set the Expo release environment to that origin, build from `Frontend/` with `npm run build:web -- --clear`, and verify the origin in the exported bundle before publishing. The staff client needs the four-argument RPC. Use approved test accounts for any separately authorized hosted acceptance.

**Rollback.** Withdraw the new client and restore the prior API release. To disable staff correction immediately, an authorized operator can run `REVOKE EXECUTE ON FUNCTION public.correct_advising_ticket_category(uuid,text,timestamptz,text) FROM authenticated;` and verify that the role lacks EXECUTE. Keep ticket categories, audit entries and existing foundations. Revoking access leaves the migration applied. A later removal of the function and any corresponding history change require separate review.

## Recommended Phase 2

Start with one approved public institutional source or authorized academic document. Reuse `handbook_source_documents` for provenance, classification, checksum and version. Put uploads and public imports through administrator approval or rejection, with explicit audiences, effective dates, expiry and supersession. Only an approved, current version should supply linked chunks in `handbook_knowledge_embeddings` for future retrieval. Keep synthetic material outside published knowledge. The missing handbook can be added through the same workflow when available.
