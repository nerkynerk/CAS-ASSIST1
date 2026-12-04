# AI Phase 1.7 — Backend preview deployment

**Decision — CONDITIONAL GO · November 24, 2026**

The Express backend is **Ready on Vercel Preview** at `https://cas-assist-mx8790tq5-nerkynerk.vercel.app`. Hosted HTTPS, CORS, and authentication rejection checks passed. Successful classification with a verified CAS student test account remains the acceptance gate for frontend deployment. [Backend project](https://vercel.com/nerkynerk/cas-assist-api) · [Ready deployment](https://vercel.com/nerkynerk/cas-assist-api/6rAh15qagPpGeQETfiKqZ94RuxHY)

## Backend project

- Created `cas-assist-api` in the Hobby workspace that owns the existing frontend. The project has no Git connection. Vercel's CLI deployment selects the project by ID.
- The project uses the `Backend` root, Express, Node.js `24.x`, `npm run build` and output directory `dist`. The repo's Vercel configuration overrides the project's `npm ci` with `npm ci --include=dev` for the hosted build.
- Set `NODE_ENV`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY` and `ALLOWED_ORIGINS` for Preview. Vercel lists the Supabase key as a hidden Secret. The CORS allowlist contains the single approved origin `https://cas-assist.vercel.app`.
- Disabled Vercel Authentication on the new backend project to let browser requests reach Express using Supabase bearer authentication. Express still enforces its existing authentication, role and CAS membership checks.

The deployed bundle contains 23 files copied byte-for-byte from the `octup/safe-enhancements` working tree. SHA-256 of the sorted paths and file contents is `bcd14a7cc41dde2fb2670b2a6c5ebe54c568e08945d4007a591bf6da8aa132f1`. The upload excludes local environment files, frontend source, database files and tests. Local verification confirmed the Supabase project URL, key type and absence of the configured key in the staged sources.

## Deployment attempt and validation

Vercel initially refused the Preview because the new project required a Production-target first deployment. The approved placeholder used `--prod --skip-domain` and uploaded two files, a static HTML page and its Vercel configuration. The Production environment had zero configured project variables. The placeholder returned HTTP 200 on its generated deployment URL, and Vercel reported no assigned aliases. The Express build was submitted to Preview immediately afterward. [Placeholder deployment](https://vercel.com/nerkynerk/cas-assist-api/GydcE9o7j5EbNZmBUf5Za7V7gzRj) · [Vercel domain assignment option](https://vercel.com/docs/cli/deploy#skip-domain)

The first Express build failed because `NODE_ENV=production` caused npm to omit TypeScript. The build also surfaced five runtime dependency advisories. `Backend/vercel.json` now explicitly includes build-time dev dependencies. `Backend/package-lock.json` refreshes the affected packages within the existing version ranges. The hosted retry compiled TypeScript and produced a 1.35 MB function. The runtime dependency audit returned zero known advisories, and all 172 backend tests passed after a clean install. The synthetic classifier evaluation remained 34/36, with macro-F1 of 0.9443.

- `GET /api/health` returned HTTP 200 and service identity `cas-assist-api` over HTTPS on all four requests. The first took 1,477 ms and immediate repeats took 544–645 ms. Vercel metrics recorded one prewarmed and three hot health invocations. The service loaded the classifier module during startup. A cold invocation was unobserved.
- `POST /api/ai/classify` returned HTTP 401 for missing and invalid bearer tokens. The protected AI query, feedback, escalation, queue estimate, queue analytics and notification routes also returned the expected unauthenticated HTTP 401.
- The allowed CORS preflight returned HTTP 204 and the exact production frontend origin. The unlisted origin received HTTP 500 with no `Access-Control-Allow-Origin` on both preflight and POST.
- Checked responses, 12 runtime log records and 15 request records contained none of the configured Supabase key or synthetic draft and bearer markers.
- Successful authenticated classification, live CAS membership enforcement and authorized queue or staff workflows remain unverified. Use credentials for an existing authorized test account from the git-ignored `Backend/.env.test-users` file. Use synthetic inquiries and read-only endpoints for this release.

## Frontend handoff

The prepared Preview value is `EXPO_PUBLIC_API_URL=https://cas-assist-mx8790tq5-nerkynerk.vercel.app`. The target is the Preview environment of the existing `cas-assist` project serving `cas-assist.vercel.app`. The most recent listed frontend Preview is `https://cas-assist-pw72f5epd-nerkynerk.vercel.app`. Verify the origin used for the approved frontend acceptance deployment and add that exact origin to backend Preview CORS when authorized. Preserve the frontend's existing Supabase URL and public key. Hosted frontend configuration and deployment require separate approval.

A clean local Expo export passed using the exact backend Preview origin. Inspection of five exported assets confirmed that the new HTTPS URL was present and the stale local gateway and configured server secrets were absent.

## Scope and Hobby constraints

Files changed in this stage are `Backend/vercel.json`, `Backend/package-lock.json` and this report. The category correction migration still matches the reviewed SHA-256 `988337AC2EA1E9479DFD28F478BF302EE347CEA746EECD073972D5E6E1778E17`. Vercel lists the static placeholder as the sole Production deployment on `cas-assist-api`. The existing frontend resolves to its prior production deployment. The Hobby plan applies, including build and function quotas, serverless cold starts and per-instance rate limiting. [Vercel Hobby limits](https://vercel.com/docs/plans/hobby) · [Preview access controls](https://vercel.com/docs/deployment-protection) · [Phase 1.6 preparation](AI_PHASE1_6_RELEASE_INTEGRATION.md)
