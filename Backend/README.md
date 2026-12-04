# CAS Assist API

Express 5 + TypeScript gateway for the CAS Assist operations that need server credentials. Server credentials must never use an `EXPO_PUBLIC_` prefix.

## Local setup

1. Copy `.env.example` to `.env` and supply server-only values through the shell or the untracked `.env`.
2. Run `npm ci`, `npm run typecheck`, `npm test`, then `npm run dev`.
3. Check `GET http://localhost:3000/api/health`.

The API validates Supabase bearer tokens, loads the registry profile server-side and applies role and lifecycle middleware. Request logs (pino) record the request ID, method, path, status and duration; authorization and cookie headers are redacted.

## Tests

| Command | What it runs |
| --- | --- |
| `npm run test:unit` | Route authorization, RAG retrieval and assistant, queue model, account and knowledge administration (mocked Supabase). |
| `npm run test:db` | Applies every migration in `supabase/migrations` to an in-process PostgreSQL (PGlite with pgvector and a Supabase shim) and runs each suite in `supabase/tests`. No Docker or hosted database is used. |
| `npm test` | Both projects. |
| `npm run evaluate:rag` | Retrieval evaluation over `knowledge/evaluation/questions.json` (`--misses` lists failures, `--calibrate` searches thresholds on the dev split). |
| `npm run knowledge:seed` | Regenerates the knowledge seed migration from `knowledge/documents`. A unit test fails if the two drift apart. |

## Endpoints

All routes except health require a Supabase bearer token for an active, verified CAS account.

| Route | Who | Purpose |
| --- | --- | --- |
| `GET /api/health` | anyone | Liveness. |
| `GET /api/ai/capabilities` | signed in | Whether answer generation and dense retrieval are configured. |
| `POST /api/ai/query` | student, super admin | Ask the CAS assistant (rate limited per user, `AI_QUERY_LIMIT` per 10 minutes). |
| `POST /api/ai/feedback` | student, super admin | Mark an answer as helpful or not. |
| `POST /api/ai/escalate` | student | Turn an unanswered question into an advising request (idempotent per question). |
| `POST /api/ai/classify` | student | Suggest a request category. [Method and results](docs/inquiry-classification.md) |
| `GET /api/queue/estimate` | student | Place in line and the estimated start and finish, in office hours. |
| `GET /api/queue/analytics` | staff, super admin | Arrivals, waiting and processing times, Little's Law and busiest office hours. |
| `GET /api/notifications/web-push-key` | signed in | Public VAPID key (404 when Web Push is not configured). |
| `POST /api/notifications/dispatch` | verified CAS account | Delivers queued push notifications. The app calls it right after an action that notifies someone; anything not yet delivered stays queued for the next call and is always in the inbox. |
| `POST /api/admin/accounts/:id/approve` | primary super admin | Approve a registration with its role and program. |
| `POST /api/admin/accounts/:id/decline` | super admin | Decline a pending registration. |
| `POST /api/admin/accounts/:id/role` | primary super admin | Change a verified account's role. |
| `POST /api/admin/accounts/:id/access` | super admin | Archive or restore CAS access. |
| `DELETE /api/admin/accounts/:id` | primary super admin | Delete an account (see below). |
| `POST /api/admin/knowledge` · `PUT /api/admin/knowledge/:id` | super admin | Create or edit a knowledge document. |
| `POST /api/admin/knowledge/:id/status` | super admin | Approve, archive or return a document to draft. |
| `POST /api/admin/knowledge/preview` | super admin | Preview the assistant's answer for a chosen audience without logging it. |
| `GET /api/admin/registry/overview` | super admin | Student Registry counts, terms and recent roster imports. |
| `POST /api/admin/registry/terms` | primary super admin | Create or update an academic term; optionally make it current. |
| `GET /api/admin/registry/template.csv` | super admin | Empty roster template with the expected columns. |
| `POST /api/admin/registry/imports` | primary super admin | Check a registrar roster CSV for a term and return a preview. Nothing changes yet. |
| `GET /api/admin/registry/imports` · `GET /api/admin/registry/imports/:id` | super admin | Import history; one import with its rows, filtered by result. |
| `POST /api/admin/registry/imports/:id/confirm` · `/cancel` | primary super admin | Apply the roster (every row is checked again first) or discard the preview. |
| `GET /api/admin/registry/imports/:id/issues.csv` | super admin | Rows that were not applied, with reasons, safe to open in a spreadsheet. |
| `GET /api/admin/registry/students` | super admin | Search registered students with their current-term enrollment and account status. |
| `POST /api/admin/registry/invitations` | primary super admin | Queue invitations for a confirmed roster import or chosen students (enrolled, no active account, none in progress). |
| `GET /api/admin/registry/invitations` | super admin | Invitations by status with counts. |
| `POST /api/admin/registry/invitations/process` | primary super admin | Send the next 20 queued invitations; the portal repeats this while a batch goes out. |
| `POST /api/admin/registry/invitations/:id/resend` · `/revoke` | primary super admin | New link (the old one stops working), or withdraw with a reason. |
| `GET /api/admin/registry/approvals` · `POST /api/admin/registry/approvals` | super admin · primary super admin | Readiness cross-check of invited students; approve chosen ready students (each re-checked). |
| `POST /api/invitations/inspect` · `POST /api/invitations/accept` | public, rate limited | Check an activation link; activate with a new password or link an existing account. Grants no access. |
| `POST /api/internal/deliveries/invitations` | `x-worker-secret` | Scheduled invitation delivery (pg_cron or a Vercel cron). |

Ticket, message, room change, document request and notification operations go straight to Supabase through security-definer functions that check the caller; the API is not involved.

## The CAS assistant (retrieval-augmented generation)

1. **Knowledge base.** `knowledge_documents` holds the documents, with versions in `knowledge_document_versions` and chunks in `knowledge_chunks`. The pack in `knowledge/documents` is a provisional reference written from common Philippine college office practice, because the CAS handbook has not been provided yet. It is labelled provisional everywhere and cannot be marked approved. Super administrators replace it with official documents in the web app. See [knowledge/README.md](knowledge/README.md).
2. **Retrieval.** BM25F over chunk titles, headings, keywords and text, with English, Filipino and Taglish query expansion. Keyword search only: no embeddings or external AI service is used for retrieval.
3. **Generation.** When `ANTHROPIC_API_KEY` is set, Claude (`AI_MODEL`, default `claude-opus-5-5`, with server-side fallbacks enabled) writes the answer from the retrieved passages only, in structured output with passage citations. An answer whose citations do not match the passages is discarded. Without a key, or if generation fails, the assistant quotes the best passage.
4. **Boundaries.** Requests for decisions (approving waivers, changing grades, clearing students) are recognised and redirected to staff. Questions the knowledge base does not cover are declined and can be escalated as advising requests.

## Account deletion

`DELETE /api/admin/accounts/:id` requires a reason and the account's email typed as confirmation. The database function keeps the records the office must retain (tickets, audit history) but de-identifies the account: the name becomes "Deleted account", the email is replaced, personal details are cleared, memberships and enrollments end, and push subscriptions and inbox items are deleted. The Supabase Auth identity is then removed so the person can no longer sign in. Only the primary super administrator can delete accounts (specification section 15.1), and the primary super administrator cannot be deleted.

## Production

The backend is a separate Vercel project rooted at `Backend/` (Node 24.x, `npm run build`, default export in `dist/app.js`). Local development runs `src/index.ts`. [Setup, preview checks and rollback](../docs/reviewer/AI_PHASE1_6_RELEASE_INTEGRATION.md)

Environment variables:

- Required: `SUPABASE_URL`, `SUPABASE_SECRET_KEY` (or `SUPABASE_SERVICE_ROLE_KEY`), `ALLOWED_ORIGINS` (comma-separated HTTPS allowlist).
- Answer generation (optional): `ANTHROPIC_API_KEY`, `AI_MODEL`, `AI_EFFORT`, `AI_TIMEOUT_MS`, `AI_QUERY_LIMIT`.
- Dense retrieval (optional, all or none): `EMBEDDINGS_URL`, `EMBEDDINGS_API_KEY`, `EMBEDDINGS_MODEL`.
- Web Push (optional, all or none): `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`. Generate the pair with `npx web-push generate-vapid-keys`.
- Mobile push (optional): `EXPO_ACCESS_TOKEN`.

The migrations in `supabase/migrations` must be applied to the hosted database before the new endpoints work; follow the [operations runbook](../docs/operations/RELEASE_RUNBOOK.md). After deployment, verify `/api/health` over HTTPS and set the frontend's `EXPO_PUBLIC_API_URL` to that origin.
