# AI Phase 1.8 — Live integration acceptance

**Decision — GO for read-only Preview acceptance. November 25, 2026.**

The hosted frontend Preview is `https://cas-assist-git-octup-safe-enhancements-nerkynerk.vercel.app`. It uses the backend Preview at `https://cas-assist-ox29tt9ps-nerkynerk.vercel.app`. Both passed authenticated read-only acceptance. [Frontend deployment](https://vercel.com/nerkynerk/cas-assist/25xStHKn9kHsmyoBgHkD5dLSjaK9) · [Backend deployment](https://vercel.com/nerkynerk/cas-assist-api/6hvEJ7CsMvGfaRWwwVVhkoSPb6KC) · [Phase 1.7 report](AI_PHASE1_7_BACKEND_PREVIEW_DEPLOYMENT.md)

## CORS correction and hosted checks

The CORS callback previously raised a generic error, which the global handler treated as HTTP 500. It now raises a specific error that produces HTTP 403 and a short JSON message. The origin match remains exact.

- HTTPS health returned 200 and identified `cas-assist-api` in 1,429 ms.
- An unlisted origin received 403 with no `Access-Control-Allow-Origin` on preflight and POST. The probes took 649 ms and 599 ms.
- Preflight from `https://cas-assist.vercel.app` received 204 in 339 ms, with the exact origin and permission to send the authorization header.
- Classifier requests with a missing token and an invalid synthetic token both received 401, in 331 ms and 1,727 ms respectively. A queue-estimate request without a token also received 401.
- The sampled responses, four runtime records and seven request records contained no configured server key or synthetic bearer and draft markers.

These were the original November 24 HTTP probes. The successful authenticated requests on the final backend are recorded below.

## Authenticated acceptance and workflows

### Verified accounts and hosted results on November 25, 2026

The authorized student and staff fixtures both signed in, returned the expected active and verified registry records, and passed the signed-in CAS access check. The student's scoped membership read confirmed current enrollment in active `CAS-TEST` at synthetic year level 1. The current backend Preview is `https://cas-assist-ox29tt9ps-nerkynerk.vercel.app`. [Backend Preview deployment](https://vercel.com/nerkynerk/cas-assist-api/6hvEJ7CsMvGfaRWwwVVhkoSPb6KC)

- The student classifier returned HTTP 200 and `Cache-Control: no-store` for all seven synthetic requests, including repeats. English → `academic_advising` / tentative (2,539 ms). Filipino → `classroom_updates` / tentative (1,945 ms). Taglish → `document_inquiry` / tentative (2,478 ms). Ambiguous Taglish and unrelated input → `human_review` / uncertain (2,419 and 2,324 ms). English repeats took 2,418 and 1,996 ms.
- Student queue estimates and staff queue analytics each returned 200 for the authorized role. Student analytics, staff student-queue access and staff classification each returned 403. Missing and invalid bearer tokens returned 401. The pending student denials below are earlier hosted evidence.
- On the final backend Preview, preflight from the exact frontend branch alias returned 204 and the unlisted origin returned 403 without an allow-origin header. `ALLOWED_ORIGINS` in backend Preview contains the Production frontend origin and the verified Preview frontend alias.
- Git excludes the local credential file. Backend source preview excluded all environment files across 23 staged source files. Frontend source preview listed 69 upload files under `Frontend/`, with no environment files. Local clean export passed for the final backend origin. Five exported text assets were checked for stale gateway URLs, configured backend secrets and test credentials.

### Earlier account eligibility check on November 24, 2026

Both test accounts supplied through `Backend/.env.test-users` signed in through hosted Supabase. Their own registry rows and the signed-in CAS access check confirmed the following.

- The student account has the `student` role and is `active`, with verification `pending` and CAS access denied. A scoped read confirmed that it has no current membership in an active CAS program. With the student's valid session, classification returned 403 in 1,212 ms and queue estimate returned 403 in 1,594 ms.
- The staff account has the `staff` role, is `active` and `verified`, and passed the CAS access check. The database uses verified staff status as the personnel attestation. Staff queue analytics returned 200 in 2,304 ms. The student-only classifier and student queue estimate returned 403 in 2,872 ms and 1,237 ms respectively.
- Five sampled runtime records and five sampled request records from these checks contained no credential, token or synthetic inquiry text.

That student eligibility blocker was resolved on November 25 using the authorized, verified student fixture described above. Local tests cover lifecycle, role and administrator boundaries using fixtures.

The following predictions were produced by the compiled local classifier. They provide comparison cases for hosted testing.

- English, “Can my adviser help plan courses?” → `academic_advising` / `tentative`.
- Filipino, “Saang gusali at silid ang klase?” → `classroom_updates` / `tentative`.
- Taglish, “May signed copy na ng certificate ko?” → `document_inquiry` / `tentative`.
- Ambiguous Taglish, “Where do I pick up yung sertipiko?” → `human_review` / `uncertain`.
- Unrelated input, “Quasar nebula pulsar” → `human_review` / `uncertain`.

The response contract includes a category, a tentative or uncertain signal, and an explanation.

## Frontend Preview and browser acceptance

- Updated the branch-scoped `EXPO_PUBLIC_API_URL` for `octup/safe-enhancements`. The hosted Expo entry script contained the expected backend HTTPS origin and public Supabase project. It contained no stale gateway, configured backend secret, or test credential.
- Vercel built the frontend successfully. The source upload did not automatically acquire the existing branch alias, so the alias was assigned explicitly after the deployment target and hosted bundle were verified. The existing frontend Production domain still resolved to its original deployment. [Vercel Preview aliasing](https://vercel.com/kb/guide/how-to-alias-a-preview-deployment-using-the-cli)
- At 1,280 px and 390 px, the student signed in, reached the dashboard, opened a request draft and received a hosted category suggestion. The form kept the original category until the user chose to apply the suggestion, allowed a manual override, and displayed human review for uncertain input. A simulated 503 displayed the failure message and preserved manual selection.
- At both widths, the staff user signed in, reached the dashboard, and read the ticket queue over hosted Supabase. The synthetic student had no open ticket. Staff correction and stale-response behavior retain their earlier local fixture coverage. Hosted ticket submission and correction require approval for specific synthetic records.
- Checked 17 runtime records and 18 request records from the final backend Preview. The samples contained no test credential, bearer token, configured server key or synthetic inquiry text.

## Regression results and changes

- Backend TypeScript build and all 175 tests passed. The three new HTTP cases exercise the actual Express CORS and error handlers.
- Frontend TypeScript and ESLint passed in the Phase 1.8 CORS correction run. A clean export and deployed browser checks passed after the Preview configuration change.
- Changed `Backend/src/app.ts` and `Backend/src/middleware/errors.ts`. Added `Backend/test/cors.test.ts` and this report.
- Backend Preview staged 23 files from `octup/safe-enhancements`. Its sorted path-and-content SHA-256 is `f443cff2318ba60b927611e4a6882ddfff4c9c19080282b2172bf1fa87138e9f`. Frontend Preview staged 70 files with digest `0cfe4d8b5d40d393e9cfc8b5bdc8356b6c3706ca29614231075668532c60c32f`. The Vercel manifest omitted the staged `.gitignore` and uploaded 69 files. Neither upload included credential or environment files.
- The hosted migration, account states and authority were left intact. The correction migration SHA-256 remains `988337AC2EA1E9479DFD28F478BF302EE347CEA746EECD073972D5E6E1778E17`.
- Preview rollback can reassign the frontend branch alias to the previous Ready Preview deployment `dpl_FLdFamRsumFktfe1omSPGGsUeZsm`. Future builds also need the last approved branch-specific API URL if the backend Preview is rolled back.

## AI Phase 2 readiness

The read-only Preview acceptance gate passed. The Phase 2 preparation identifies the source lifecycle, role approval questions, retrieval filter requirements, and isolated acceptance criteria. [Phase 2 preparation](AI_PHASE2_CONTROLLED_KNOWLEDGE_BASE_PREPARATION.md)
