# Separate test database for the defense and the evaluation (G-17)

**Who does this:** the project owner. Claude does not create projects, change environment variables or deploy without approval.
**Why:** the test website (cas-assist-test.vercel.app) and its API currently use the same Supabase project as Production. Demo and evaluation records would then mix with real data. RULES.md §8 asks for isolated resources and no real records in demos.
**Time:** about an hour, most of it waiting for the project and the migrations.

The steps are in order. Each one says how to check it worked.

---

## 1. Create the test project

1. In the Supabase Dashboard, create a new project:
   - name it `cas-assist-test`;
   - use the same region as Production;
   - keep the database password in your password manager, not in the repository.
2. Note the new project's reference: the part of its URL before `.supabase.co`.
3. Before every later step, compare this reference with the Production reference. Every later step must target the test reference.

**Check:** the Dashboard shows an empty project, with no tables under Table Editor → public.

## 2. Match Production's sign-in settings

Dashboard → Authentication:

| Setting | Value | Why |
|---|---|---|
| Allow new users to sign up | Off | Production has public sign-up closed. Accounts come from invitations and Admin1. |
| Site URL | `https://cas-assist-test.vercel.app` | Password reset and activation links open the test site. |
| Redirect URLs | `https://cas-assist-test.vercel.app/**` | The same, for every route. |
| Email | Supabase's default mailer is enough for tests. It is rate limited, so do not rely on it for 27 accounts in one day. | |

**Check:** a sign-up attempt on the test site, after step 4, is refused.

## 3. Build the schema

The migrations in `Backend/supabase/migrations/` build the whole database from empty. The automated tests prove this on every run: they apply the full chain to a fresh database.

**Option A: Supabase CLI.** Fastest, and safe here because the project is empty.
1. Run from `Backend/`.
2. Run the commands one at a time and read each output:
   ```
   npx supabase@latest login
   npx supabase@latest projects list
   npx supabase@latest link --project-ref <TEST_REF>
   npx supabase@latest db push
   ```
3. `projects list` must show the test project. Check that `<TEST_REF>` is the test reference before you run `link`.
4. Never link `Backend/` to the Production reference for this.
5. Afterwards, run `npx supabase@latest unlink`, so a later `db push` cannot reach the wrong project by habit.

**Option B: SQL Editor.**
- Run every file in `Backend/supabase/migrations/` in filename order, each in full, including `begin;` and `commit;`.
- This is slow; there are many files.
- Do not run the file in `Backend/supabase/hosted/`. It was a one-off for the Production project's history.

**What this includes:**
- **Semester access gate.** The chain includes `202611280015_semester_access_gate.sql`. On the test project it stays inactive until Admin1 confirms a term's roster is complete, so it changes nothing unless you test that step.
- **Newest migrations.** The chain also includes the three newest migrations, which Production does not have yet:
  - office visits (`202612040001`);
  - estimate accuracy (`202612040002`);
  - class rosters (`202612040003`).

  So the test site can run the newest frontend before Production gets it.

**Check:** in the SQL Editor, run
```sql
select count(*) from supabase_migrations.schema_migrations;   -- Option A only
select to_regprocedure('public.class_roster_import(uuid,uuid,text,text,jsonb,boolean)') is not null as class_rosters,
       to_regprocedure('public.get_queue_estimate_accuracy(integer)') is not null as estimate_accuracy;
```
Both columns must be `true`.

## 4. Create the first administrator and test accounts

1. **Admin1.** Create one account in Dashboard → Authentication → Users ("Add user", email confirmed) on an `@neu.edu.ph` address the team controls.
   - Make it an active, verified `super_admin`.
   - Designate it as the primary administrator with the owner-only bootstrap template in `docs/reviewer/STEP2_ADMIN_AUTHORITY_IMPLEMENTATION.md` (lines 85–129), run in the test project's SQL Editor.
   - The template refuses to run unless the authority table is empty, which it is on a new project.
2. **Four role accounts.** `npm run seed-test` in `Backend/` creates one student, one faculty member, one staff member and one administrator.
   - It reads `Backend/.env` for the database and `Frontend/.env` for the public key, so both files would have to name the test project while it runs.
   - Do not edit those files to do this. Ask Claude to make the script take the test project's values from a separate, git-ignored file first.
3. **The evaluation's 27 respondents.** Use the app:
   - **Students:**
     - Admin1 imports a synthetic registrar roster under **Student Registry → Import roster**;
     - then invites the students;
     - then approves them under **Approvals**.
   - **Faculty and staff:** the app cannot invite personnel yet (G-05).
     - Create each account in the Dashboard as in step 1.
     - The sign-up trigger gives every new `@neu.edu.ph` user a pending student profile.
     - Admin1 then changes the role under **Accounts** and approves it.
     - The database side of this is covered by `Backend/supabase/tests/account_lifecycle.sql`.
     - It has not been tried on a hosted project, so check it with the first account before creating the rest.
   - **Classes:** Admin1 adds the rooms under **Rooms**, then imports the class roster under **Student Registry → Class rosters**.

Use synthetic names and student numbers only, for example `99-00001-001`.

## 5. Point the test website and test API at the test project

These are environment variable changes. They need your approval, and you make them in Vercel.

| Vercel project | Variable | New value |
|---|---|---|
| API (cas-assist-api-test) | `SUPABASE_URL` | the test project's URL |
| API (cas-assist-api-test) | `SUPABASE_SECRET_KEY` | the test project's secret (service-role) key. Never put it in the frontend. |
| API (cas-assist-api-test) | `PUBLIC_APP_URL` | `https://cas-assist-test.vercel.app` |
| Website (cas-assist-test) | `EXPO_PUBLIC_SUPABASE_URL` | the test project's URL |
| Website (cas-assist-test) | `EXPO_PUBLIC_SUPABASE_ANON_KEY` | the test project's publishable (anon) key |

1. Redeploy both test projects after the change.
2. Leave the Production Vercel projects as they are.
3. The Android preview APK reads these values when it is built. After this change, preview APKs built for testing talk to the test project. Production builds keep their own values.

**Check:**
- signing in to the test site with a Production account fails;
- signing in with a test account works.

## 6. After the defense and the evaluation

- Export the survey results (the responses file stays outside the repository; see the [evaluation instrument](../evaluation/ISO_25010_EVALUATION_INSTRUMENT.md)).
- Pause or delete the test project. Pausing keeps it for a re-run.
- Point the test site back at Production only if you want the test site to show Production again.
