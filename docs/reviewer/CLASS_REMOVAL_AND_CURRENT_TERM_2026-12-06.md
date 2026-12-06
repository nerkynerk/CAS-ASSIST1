# Class removal and current-term schedules (December 6, 2026)

## 1. What was approved and built
- **Owner decisions (2026-12-06):**
  - build class removal and the current-term filter;
  - keep end-of-term clearing of students who are not enrolled manual (the semester access gate stays unapplied).
- **Students are not notified when a class is removed.** I recommended this and the owner did not ask otherwise.
- **Research requirement:** objective 3 and PRD FR-13, FR-14 and FR-23 (class-targeted room changes; modules 14–16, cohort isolation).
- **Before this change:**
  - a class could be added or updated by import, but never removed;
  - nothing ever switched a class off;
  - schedules listed active classes from every term, so a room change on last term's class would still notify last term's students.

## 2. Behaviour now
- **Remove class (Admin1 only).** Under Student Registry → Class rosters → Classes in this term, each class has **Remove**. Admin1 must give a reason (5–500 characters).
  - **Effect:** the class is archived (`is_active = false`) and its active enrollments become `dropped`.
  - **Nothing is deleted.** Room-change history points at the class.
  - **The removal is written to the audit log** with the reason and the number of enrollments ended. It appears under Audit log → "Documents, notices, rooms and classes" as "Class: PSY 101".
  - **Removing again changes nothing** and is not audited twice.
  - **Undo:** import the class again; the existing import reactivates it and re-enrolls the listed students.
- **Admin2** sees the class list but has no Remove button. The API and database refuse removal for Admin2, staff and anyone else.
- **Current term decides schedules.** Faculty and student schedules, and the faculty room-change list built from them, show only classes whose term is the one marked current.
  - **Room changes on other terms' classes** are refused in the database ("Only classes in the current term can change rooms").
  - **When no term is marked current,** every active class counts, exactly as before.
  - **Earlier terms' classes stay in the database.** Class rosters labels them "Not on anyone's schedule".
- **Term reconciliation wording** (related fix). Two lines said confirming the roster would make students lose access "right away". That is only true with the unapplied semester gate. They now say confirming removes no one and that Admin1 then chooses whom to end access for.

## 3. Existing behaviour preserved
- **The import and its preview** are unchanged.
- **`class_roster_overview`** keeps every earlier key (`term`, `classes`, `faculty`, `enrollments`, `imports`) and adds `class_list`. The deployed frontend reads only the earlier keys.
- **`get_my_class_schedule` and `publish_room_change`** keep every earlier condition, output field and privilege. Each adds only the current-term condition.
- **A frontend without this change keeps working against the updated database.** A frontend with it, against a database without the migration, simply shows no class list, and Remove answers "not available until the database update is applied".

## 4. Files
**Created**
- `Backend/supabase/migrations/202612060001_class_removal_and_current_term.sql`:
  - adds `cas_internal.current_term_code()` and `public.class_roster_remove_class()` (service role only);
  - replaces the bodies of `class_roster_overview`, `get_my_class_schedule` and `publish_room_change`;
  - adds `class_assignment` to the allowed audit entry types.
- `Backend/supabase/tests/class_removal.sql`: 21 database checks.
- `Backend/supabase/preflight/202612060001_preflight.sql`: read-only. It lists problems, the current term, and which terms' classes will leave schedules.
- `Backend/supabase/rollback/202612060001_down.sql`: the undo script.

**Modified**
- `Backend/src/routes/admin-registry.ts`: `POST /api/admin/registry/class-rosters/classes/:id/remove`. The body is `{ reason }`, the action is `manage_registry` (Admin1), and a missing database update returns 503.
- `Backend/test/admin-registry.test.ts`: one new route test.
- `Frontend/src/lib/registry.ts`: the `TermClass` type, the optional `class_list` and `removeTermClass()`.
- `Frontend/src/components/admin/class-rosters.tsx`: the "Classes in this term" list, Remove with a reason and confirmation, and the schedule note per term. The success message appears beside the list.
- `Frontend/src/components/admin/registry-lifecycle.tsx`: the wording fix.
- `Frontend/src/components/admin/audit-panel.tsx`: the "Class" label; the filter is renamed "Documents, notices, rooms and classes".
- `PRD.md` §15, `MEMORY.md` §25 and `docs/MASTER_SYSTEM_FEATURE_INVENTORY_AND_ROADMAP.md` (status note and owner action O14).

## 5. UI reference
- **Existing patterns only:** list cards, status badges, a danger-outline action, and the confirm box with a reason field as used in Term reconciliation. No new components and no new dependencies.

## 6. Validation (all run on 2026-12-06)
| Check | Result |
|---|---|
| `npm run typecheck` (Backend) | passed |
| `npx vitest run` (Backend, unit and database projects) | 14 files, 322 tests passed. The new `class_removal.sql` suite is among them. |
| Undo test: a database before the migration compared with one migrated and then undone (PGlite) | Every function and privilege is identical. The one difference is the audit entry list, which keeps `class_assignment` by design (§8). |
| Mutation test: the suite run with the old schedule function, then the old room-change function | It failed both times at the matching check, so the checks are real. |
| Real PostgreSQL 17 (local embedded server): every migration applied to a fresh database | passed |
| `npx tsc --noEmit` and `npx expo lint` (Frontend) | passed |
| Browser check on the local stack (synthetic accounts; every non-local host blocked; bundle checked to name no hosted project) | 8 of 8 steps passed, plus a feedback step. Details below. |

**Browser steps:**
1. Admin1 (1440 px) sees the current term's two classes, each with Remove.
2. The earlier term shows its class with "Not on anyone's schedule".
3. Remove is disabled until a reason is given. Then the class is archived, 2 enrollments end, and one audit row records the reason.
4. The audit log shows "Class: PSY 101".
5. Term reconciliation shows the new wording.
6. Admin2 sees the list without Remove.
7. A student on a 390 px phone browser sees only the remaining current-term class: not the removed one, not the earlier term's.
8. The faculty member sees the same under All classes.

**Found and fixed during the browser check:**
- **Success message off-screen.** It appeared at the top of the tab, out of view of the list. It now appears beside the list.
- **Audit filter name.** The filter was named "Documents, notices and rooms", which gave no hint that class removals are there. It now mentions classes.

**Not exercised:** the hosted database, the test website, a real phone or the Android app, Safari or Firefox, screen readers.

## 7. Outstanding
- **Owner action O14:**
  - back up, run the preflight, then apply the migration in the SQL Editor;
  - then approve a test API redeploy (the new route);
  - the test website and a preview APK follow under the standing approval.
  - Nothing was deployed, because the new frontend section depends on the migration.
- **Check before applying: the term marked current.** If the hosted project marks a term as current, every active class of any other term leaves schedules once the migration runs. That includes demo or seeded classes stored under a different term code (the test seed uses `TEST-TERM`). The preflight's `effect` rows show exactly which.

## 8. Risks and rollback
- **A wrongly marked current term hides the right classes** from schedules until the right term is marked current. Nothing is lost.
- **Removing the wrong class** is undone by importing it again.
- **Rollback (database):**
  - back up, then run `Backend/supabase/rollback/202612060001_down.sql`;
  - schedules then show every active class of every term again;
  - classes already removed stay removed (import them again to restore them);
  - the audit log keeps its removal rows and the `class_assignment` entry type, because the log is append-only.
- **Rollback (code):** revert the files in §4. No configuration, dependency or deployment changed.
