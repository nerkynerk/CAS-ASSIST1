# Applying migrations 202612040001–0003 to a hosted database

**Who does this:** the project owner, in the Supabase Dashboard. About 15 minutes.

**What they add:**
- office visits booked from a request (`202612040001`);
- estimate accuracy (`202612040002`);
- class rosters (`202612040003`).

**Why it matters:** the current frontend needs all three. Do not deploy it to a site whose database lacks them, or request pages show "The office visit could not be loaded".

**Which project:** the test website currently shares the Production database.
- **Safer:** a separate test project first; see [TEST_ENVIRONMENT_RUNBOOK.md](TEST_ENVIRONMENT_RUNBOOK.md).
- **Production:** the steps are the same.

Every file below is in the repository. Open each in VS Code, select all, copy, and paste it into **SQL Editor → New query**.

---

## 1. Back up

Dashboard → **Database → Backups**. Confirm there is a backup from today, or take one if your plan offers it. If neither is possible, the undo script in step 5 is the fallback. It is tested, but it deletes whatever the three migrations stored.

## 2. Run the preflight (changes nothing)

Run `Backend/supabase/preflight/202612040001-0003_preflight.sql`.

- **No rows:** the database is ready. Go to step 3.
- **Any row:** stop. Copy the result to Claude. Each row names a missing table, column or function, an object that already exists, or a constraint with an unexpected name. The rows explain what would go wrong.

The preflight accepts the hosted names `rbac_role_tier` and `lifecycle_state` for the role and lifecycle types.

**Expected on the hosted project:** one row, `different column type | public.advising_ticket_pipeline.state | repository text, live lifecycle_state`. It is safe, verified on 2026-12-06:
- A local copy was built with this column typed as on hosted. The preflight gave the same single row.
- On that copy, the three migrations applied, and their SQL suites plus the older ticket, desk, queue and class suites all passed (155 checks).
- The new SQL only compares this column with `'active'`, a valid label of the hosted type.

Any other row is still a stop.

## 3. Apply the three migrations, in order

Run each file in full, one per query, in this order:

1. `Backend/supabase/migrations/202612040001_office_visit_appointments.sql`
2. `Backend/supabase/migrations/202612040002_queue_estimate_accuracy.sql`
3. `Backend/supabase/migrations/202612040003_class_rosters.sql`

Each file starts with `begin;` and ends with `commit;`. If one fails, nothing from that file is kept.
- Do not edit a file to make it pass.
- Stop and send Claude the error.
- Earlier files that succeeded stay applied. That is safe: each file only adds to what came before it.

## 4. Check

Run the preflight from step 2 again. Now it must return the 32 **"already exists"** rows (the tables and functions the three migrations created), plus the one expected `advising_ticket_pipeline.state` row from step 2: **33 rows on the hosted project**. Any other kind of row means something is wrong; send it to Claude.

Then tell Claude. Claude will:
- verify read-only on the website that the request pages, Class rosters and System analytics load;
- then redeploy the test website and build the preview APK (the standing approval), which waits for these migrations.

## 5. Undo, only if something is wrong

Run `Backend/supabase/rollback/202612040001-0003_down.sql`. It returns the schema to its state before `202612040001`.
- **Tested:** applied to a local copy of the migrated database, it left a schema identical to the one before.
- **It deletes** every office visit, bookable time, estimate snapshot and class roster import record. Class assignments and enrollments that were already imported stay.
- **It stops and changes nothing** while any request message of kind `visit_request` or notification of kind `office_visit` exists. Decide whether to delete those first.

## Not covered

- **Earlier migrations still pending on the hosted project:** for example `202611280015` (semester access gate, owner action O8) or `202611290001` (profile photos, O11). Those are separate decisions. The preflight shows whether these three depend on anything missing.
