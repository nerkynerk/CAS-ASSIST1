# AI Phase 1.6 — Vercel backend deployment preparation

**Status: CONDITIONAL GO · November 24, 2026 · branch `octup/safe-enhancements`**

Vercel Functions is technically suitable for the existing CAS ASSIST Express gateway. The official Vercel Express builder detected the application and packaged it as one Node.js 24 function after the existing TypeScript build. The backend project has not been created, linked, configured or deployed. No hosted Supabase schema, data or migration history was changed.

The remaining release conditions are an approved Vercel backend project, correctly scoped environment variables, a public HTTPS preview URL and authenticated acceptance testing with synthetic content. Vercel Hobby must remain eligible for this capstone's personal or non-commercial use, and its quotas must be monitored.

## Architecture findings

- The Expo web frontend remains a separate Vercel project rooted at `Frontend/`. Its static export is configured by `Frontend/vercel.json`.
- Express middleware and all routes are assembled in `Backend/src/app.ts`. Local development and standalone execution continue through `Backend/src/index.ts`.
- The preserved routes are `/api/health`, `/api/ai/*`, `/api/queue/*` and `/api/notifications/*`.
- Supabase is accessed over HTTPS. The server-only client uses `SUPABASE_URL` and `SUPABASE_SECRET_KEY`, with the existing service-role alias accepted by configuration. Protected routes validate the bearer token, registry identity, account lifecycle and role or current CAS membership.
- The Naive Bayes classifier trains once when its module initializes. It uses packaged TypeScript/JavaScript and has no model download, writable filesystem, WebSocket, daemon or background-worker dependency.
- Ticket creation and staff category correction remain direct authenticated Supabase operations from the client. The Express classifier never writes a ticket or performs a privileged routing decision.
- The checked-in frontend development environment points to localhost. The earlier published frontend bundle also contained a localhost gateway. A valid backend HTTPS origin is therefore a release prerequisite.

## Changes made

- `Backend/src/app.ts` now default-exports the existing Express application for Vercel while preserving the named export used by tests. It trusts one ingress proxy only when Vercel sets `VERCEL=1`.
- Request logging now serializes only the request ID and HTTP method. Error logging records the error type. This keeps authorization headers, cookies, Vercel protection credentials, query strings and inquiry bodies out of application logs.
- `Backend/vercel.json` selects the Express framework, runs `npm run build` and packages the compiled `dist/app.js` entry.
- `Backend/.vercelignore` excludes local environment files, tests, SQL, evaluation scripts, documentation and existing build output from uploaded source.
- The backend runtime is pinned to Node `24.x`, which is supported by the locked Supabase client. The existing Docker fallback was also aligned to Node 24 during release preparation.
- `Frontend/package.json` performs web exports with Metro's cache cleared. This prevents a previous `EXPO_PUBLIC_API_URL` from surviving an environment change.
- Staff correction displays an explicit refresh, review and retry instruction for both `P0002` stale snapshots and `40001` non-advancing timestamp conflicts.
- Backend documentation and project memory now describe the selected split Vercel deployment and the already-applied hosted correction RPC.

No Admin1/Admin2 authorization, ticket status transition, database policy, migration body or hosted record was changed.

## Validation results

- Backend TypeScript check passed.
- Backend production compilation passed.
- All 172 backend tests passed across four files.
- The synthetic inquiry evaluation reproduced 34/36 correct, 94.44% accuracy and 0.9443 macro-F1. The keyword baseline reproduced 26/36, 72.22% and 0.7465 macro-F1. These synthetic results do not establish performance with real CAS inquiries.
- The official `@vercel/express` 27.0.0 builder packaged the application as a Node `nodejs24.x` Lambda with handler `dist/app.js`. It included the classifier modules and omitted the ignored SQL, test and environment sources.
- The packaged handler passed local checks for health, all protected route paths, authorized CORS, rejected CORS, cold and warm student classification, bearer validation and the standard uncertainty boundary. Mocked Supabase calls were read-only identity and membership lookups.
- Captured application logs contained no synthetic bearer token, inquiry, query marker, cookie, Vercel protection header or server key.
- The standalone local listener still served `/api/health`.
- Frontend TypeScript and ESLint passed.
- A clean Expo web export passed. Its bundle contained the intended HTTPS fixture gateway and no configured server secrets, service-key prefix, stale localhost gateway or alternative fixture origin.
- Chrome synthetic flows passed for student sign-in, AI suggestion, student override, manual-only submission, classifier failure fallback, staff correction, stale `P0002`, timestamp `40001`, student refresh and super-admin restriction. Mobile used a 390-pixel viewport and staff used a 1,280-pixel viewport.
- Native PostgreSQL 17.9 regression passed the correction, Phase 1 security and Admin authority suites. Concurrent writers produced one successful correction, one stale rejection and one correctly attributed audit. Rejected and backward timestamp attempts left the ticket and audit unchanged. Existing status-transition checks passed.
- Migration SHA-256 remained `988337AC2EA1E9479DFD28F478BF302EE347CEA746EECD073972D5E6E1778E17`.

The direct `vercel build` CLI attempt on Windows did not complete because Vercel CLI 66.6.0 could not create a symlink in its local builder cache and returned `EPERM`. The underlying official Express builder completed successfully using the same current builder package. A hosted preview remains the authoritative serverless verification.

## Exact Vercel backend setup

These steps create hosted state and require the operator's separate approval.

1. In Vercel, add a new project from the existing repository. Select the same account or team that owns the current frontend.
2. Set the project name to a distinct value such as `cas-assist-api`.
3. Set **Root Directory** to `Backend`.
4. Select **Express** as the framework. Keep **Install Command** as `npm ci`, **Build Command** as `npm run build` and **Output Directory** as `dist`. The repository's `Backend/vercel.json` records the latter settings.
5. Select Node.js `24.x`.
6. Add these server-side variables to Preview and Production:

   - `NODE_ENV=production`
   - `SUPABASE_URL`
   - `SUPABASE_SECRET_KEY`
   - `ALLOWED_ORIGINS`
   - `REQUEST_TIMEOUT_MS` when overriding the 15-second default
   - `OPENAI_API_KEY` only if the separate future OpenAI integration needs it
   - `EXPO_ACCESS_TOKEN` only if trusted notification delivery is enabled

   `ALLOWED_ORIGINS` is a comma-separated exact HTTPS allowlist. Include the production frontend origin and only approved preview frontend origins. Never use an `EXPO_PUBLIC_` name for a server secret.

7. Keep the backend API publicly reachable at the network layer. Application middleware protects every sensitive endpoint. On Vercel Hobby, Standard Deployment Protection can protect preview URLs and interfere with browser API calls. If it is enabled for preview acceptance, ensure `/api` is in the OPTIONS allowlist and use an authorized preview-access method for real requests.
8. Create the first preview deployment. With an approved dashboard workflow, use **Deploy**. With an already linked and approved CLI workflow, run from the repository root:

   `vercel deploy Backend`

9. Copy the HTTPS deployment URL shown by Vercel. Verify:

   - `GET https://<backend-preview>/api/health` returns service `cas-assist-api`.
   - An unauthenticated `POST /api/ai/classify` returns `401`.
   - An authorized frontend-origin OPTIONS request receives the expected CORS origin.
   - An approved verified-student test account receives a structured classification response.

10. In the existing frontend Vercel project, set `EXPO_PUBLIC_API_URL` to the approved backend HTTPS origin for the matching environment. Preserve `EXPO_PUBLIC_SUPABASE_URL` and the publishable or anon client key.
11. Before frontend deployment, build from `Frontend/` with:

    `npm run build:web`

    The script now clears Metro's cache. Search the generated JavaScript for the intended HTTPS backend hostname and verify that no localhost or former gateway remains.
12. Deploy the frontend preview and repeat the synthetic end-to-end flows. Promote backend first, verify health, then promote the frontend that references it.

## Rollback

Keep the last known-good backend and frontend Vercel deployments. If acceptance fails, immediately reassign the backend production domain to the prior deployment, then restore or promote the frontend deployment that references the prior API origin. Do not roll back Supabase for an application deployment failure. The correction migration is already applied and was not reapplied during this work.

If only classification fails, the frontend continues to allow manual category selection and ticket submission. If the backend is unavailable, restore the frontend's previous HTTPS API origin or withdraw the new frontend deployment.

## Migration-history boundary

The operator reports that the exact four-argument hosted RPC exists and all six postflight checks are true. An anonymous Data API read could not access `supabase_migrations.schema_migrations`, so version `202611240001` remains unverified in hosted migration history. Earlier manually applied security migrations may also be absent.

Before any future CLI-managed database operation, run the existing read-only catalog/history audit as an authorized database operator and compare every local migration version with remote history. When the schema body and hashes are confirmed present but only history is missing, prepare the narrow command:

`supabase migration repair 202611240001 --status applied --linked`

Use the remote-target flag supported by the installed Supabase CLI version. Repeat only for earlier versions whose exact effects are independently verified. This command changes hosted migration history and therefore still requires explicit approval. Do not run `supabase db push`, replay any SQL or mark an unverified migration applied.

## Free-tier limitations and remaining blockers

- Vercel Hobby is restricted to personal or non-commercial use. The capstone operator must confirm that the intended institutional evaluation and access pattern remains eligible.
- Hobby functions have quota and duration limits. The classifier is small and synchronous, while Supabase authentication and database latency remain the primary request-time risk.
- Preview protection can block cross-origin browser requests even when Express CORS is correct.
- In-process rate limiting is per function instance and cannot provide a global distributed quota. Authentication, CAS membership checks, Supabase authorization and Vercel's network protections remain the security controls.
- Functions have an ephemeral filesystem and a 4.5 MB default request/response limit. Current JSON APIs use a stricter 1 MB Express limit and do not depend on persistent local files.
- Live Vercel build, cold-start timing, production CORS, real Supabase authentication and authenticated hosted acceptance remain unverified until Stage B is approved.
- The existing notification endpoint acknowledges a trusted notification job contract. It is not a durable background worker and must not be treated as proof of push delivery.

## Approval-dependent next steps

Approve creation of the separate Vercel backend project and one preview deployment. After its HTTPS URL is available, approve the preview frontend environment change and synthetic authenticated acceptance. Production promotion should follow only after those checks pass. Migration-history reconciliation remains a separate database approval.

## References

- [Vercel Express applications](https://vercel.com/docs/frameworks/backend/express)
- [Vercel Functions limits](https://vercel.com/docs/functions/limitations)
- [Vercel Hobby plan](https://vercel.com/docs/plans/hobby)
- [Vercel deployment protection](https://vercel.com/docs/deployment-protection)
- [Vercel monorepo projects](https://vercel.com/docs/monorepos)
- [Supabase migration deployment guidance](https://supabase.com/docs/guides/deployment/database-migrations)
