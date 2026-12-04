# Staff category correction — final timestamp fix

**GO for the revised migration, pending operator approval.** The operator reported that hosted preflight passed and that `trg_ticket_updated_at` calls `public.set_updated_at()`. All verification for this fix ran locally. The hosted migration and deployment remain pending.

## What changed

The trigger assigns `now()`, which is fixed at transaction start. It can overwrite the timestamp proposed by the correction RPC with a value equal to or earlier than the version the staff member reviewed. The RPC now uses `UPDATE ... RETURNING updated_at` and requires that returned value to be strictly greater than `p_expected_updated_at`. A matched update that fails this check raises `40001`, rolling back both the ticket update and its audit entry. A stale category or timestamp still raises `P0002`. A new transaction with a freshly read ticket can retry. [Revised migration](../../Backend/supabase/migrations/202611240001_ticket_category_correction.sql) · [PostgreSQL RETURNING](https://www.postgresql.org/docs/17/dml-returning.html) · [PostgreSQL transaction timestamps](https://www.postgresql.org/docs/17/functions-datetime.html#FUNCTIONS-DATETIME-CURRENT)

The production change is confined to the RPC body. Its signature, role checks, open-status filter, execution grants and audit actor are unchanged. The shared trigger received no edits.

## Validation

- The new rollback-only regression failed against the previous draft when a second update in the same transaction reused the first timestamp. The revised migration passed with the hosted trigger behavior in both PGlite and PostgreSQL 17.9. Equal and backward timestamps left the prior category, timestamp and audit count intact. [SQL regression](../../Backend/supabase/tests/ticket_category_correction.sql)
- On PostgreSQL 17.9, **12 successive commits** each persisted a strictly later timestamp. An outdated snapshot failed even after the category returned to its original value. Of two staff writers contending on one row, one succeeded and the other received `P0002`. There was one audit entry attributed to the winner. A separate older transaction read a newer committed version and received `40001` when its trigger proposed moving time backward. Its attempted write left no audit entry.
- Both the Phase 1 security and Admin1/Admin2 SQL suites passed. All **172 backend tests** passed. Frontend type checking, lint and Chrome fixture flows passed, including the staff save with the existing four-argument RPC contract.

## Release verification

- **Migration SHA-256** — `988337AC2EA1E9479DFD28F478BF302EE347CEA746EECD073972D5E6E1778E17` (raw LF file).
- **Function-body MD5** — `aab68dffb8bed540266193a87abed0fb`, independently confirmed from PostgreSQL's `pg_proc.prosrc`.
- The existing read-only preflight passed locally and listed the timestamp trigger. The updated postflight returned one row with every check true. Use the revised migration and postflight together. The release procedure now lists the new SHA-256. [Preflight](../../Backend/supabase/audits/ticket_category_preflight.sql) · [Updated postflight](../../Backend/supabase/audits/ticket_category_postflight.sql) · [Release and rollback procedure](AI_PHASE1_5_RELEASE_READINESS.md)
