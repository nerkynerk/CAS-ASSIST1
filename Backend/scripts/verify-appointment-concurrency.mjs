// Real-PostgreSQL race checks for office-visit appointments (PGlite has one connection, so the SQL
// suite cannot show two sessions racing).
//
// ISOLATED LOCAL DATABASE ONLY. It commits synthetic rows, so it refuses to run unless
//   CAS_ISOLATED_DATABASE_URL points at localhost / 127.0.0.1 and CAS_ISOLATED_TEST=true.
// The database must already have test/db/supabase-shim.sql and every migration applied.
//
//   CAS_ISOLATED_TEST=true CAS_ISOLATED_DATABASE_URL=postgres://postgres@127.0.0.1:54329/cas_local \
//     node scripts/verify-appointment-concurrency.mjs
//
// Each run uses its own synthetic desk, accounts and requests, so runs never collide.
import { randomUUID } from 'node:crypto';
import pg from 'pg';

const url = process.env.CAS_ISOLATED_DATABASE_URL ?? '';
const host = (() => { try { return new URL(url).hostname; } catch { return ''; } })();
if (process.env.CAS_ISOLATED_TEST !== 'true' || !['localhost', '127.0.0.1', '::1'].includes(host)) {
  console.error('Refusing to run: set CAS_ISOLATED_TEST=true and a localhost CAS_ISOLATED_DATABASE_URL.');
  process.exit(2);
}

const ROUNDS = Number(process.env.CAS_RACE_ROUNDS ?? 20);
const run = randomUUID().slice(0, 8);
const owner = new pg.Client({ connectionString: url });
await owner.connect();
const failures = [];
const check = (condition, message) => {
  console.log(`${condition ? 'PASS' : 'FAIL'}: ${message}`);
  if (!condition) failures.push(message);
};

/** One API call the way PostgREST makes it: its own transaction, SET LOCAL ROLE and JWT claims. */
async function asUser(client, userId, sql, params = []) {
  await client.query('begin');
  try {
    await client.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ role: 'authenticated', sub: userId })]);
    await client.query('set local role authenticated');
    const { rows } = await client.query(sql, params);
    await client.query('commit');
    return { ok: true, value: rows[0] ? Object.values(rows[0])[0] : null };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    return { ok: false, code: error.code, message: error.message };
  }
}

async function connect() {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  return client;
}

// Fixtures ------------------------------------------------------------------------------------------
const ids = { staff: randomUUID(), studentA: randomUUID(), studentB: randomUUID() };
await owner.query('begin');
await owner.query(`select set_config('request.jwt.claims', '{"role":"service_role"}', true)`);
await owner.query(
  `insert into auth.users (id, email, raw_user_meta_data)
   select u.id, 'race-' || $4 || '-' || u.n || '@neu.edu.ph', jsonb_build_object('display_name', 'Race fixture ' || u.n)
   from (values ($1::uuid, 1), ($2::uuid, 2), ($3::uuid, 3)) u(id, n)`,
  [ids.staff, ids.studentA, ids.studentB, run]);
await owner.query(`update public.users_account_registry set verification_status = 'verified' where id = any($1::uuid[])`,
  [[ids.staff, ids.studentA, ids.studentB]]);
await owner.query(
  `update public.users_account_registry
   set role = (jsonb_populate_record(null::public.users_account_registry,
     jsonb_build_object('role', case when id = $1 then 'staff' else 'student' end))).role
   where id = any($2::uuid[])`, [ids.staff, [ids.staff, ids.studentA, ids.studentB]]);
await owner.query(`insert into public.cas_programs (code, name, is_active) values ($1, 'Synthetic race program', true)`, [`RACE-${run}`]);
await owner.query(`insert into public.student_program_memberships (student_id, program_code, year_level) values ($1, $3, 2), ($2, $3, 2)`,
  [ids.studentA, ids.studentB, `RACE-${run}`]);
const desk = (await owner.query(`insert into public.advising_desks (name, sort_order) values ($1, 90) returning id`, [`Race desk ${run}`])).rows[0].id;
await owner.query('commit');

const staff = await connect();
const clientA = await connect();
const clientB = await connect();

let minute = 0;
/** A future office-time slot at the run's desk (next week, 10-minute slots from 08:00). */
async function addSlot(capacity = 1) {
  const day = Math.floor(minute / 240);
  const offset = minute % 240;
  minute += 10;
  const result = await asUser(staff, ids.staff,
    `select public.staff_add_appointment_slot($1::smallint,
       (date_trunc('week', now() at time zone 'Asia/Manila') + make_interval(days => 7 + $2, mins => 480 + $3)) at time zone 'Asia/Manila',
       10, $4)`, [desk, day, offset, capacity]);
  if (!result.ok) throw new Error(`slot: ${result.message}`);
  return result.value.id;
}

async function newTicket(studentId) {
  const { rows } = await owner.query(
    `insert into public.advising_ticket_pipeline (student_id, category, description) values ($1, 'grades', 'Synthetic race request') returning id`, [studentId]);
  return rows[0].id;
}

async function requestVisit(ticketId, slotIds) {
  const result = await asUser(staff, ids.staff,
    `select public.request_office_visit($1, 'Synthetic race: please come to the office.', null, 'CAS Office', $2::uuid[], $3)`,
    [ticketId, slotIds, randomUUID()]);
  if (!result.ok) throw new Error(`request: ${result.message}`);
  return result.value.request.id;
}

const book = (client, studentId, requestId, slotId, key = randomUUID()) =>
  asUser(client, studentId, 'select public.book_office_visit($1, $2, $3)', [requestId, slotId, key]);
const activeOn = async slotId => Number((await owner.query(
  `select count(*) from public.office_visit_appointments where slot_id = $1 and status in ('booked', 'checked_in')`, [slotId])).rows[0].count);

// 1. Two students press Book on the last place at the same moment, many times -----------------------
let oneWinnerEveryRound = true;
let loserSawFull = true;
for (let round = 0; round < ROUNDS; round += 1) {
  const slot = await addSlot(1);
  const [requestA, requestB] = [await requestVisit(await newTicket(ids.studentA), [slot]), await requestVisit(await newTicket(ids.studentB), [slot])];
  const results = await Promise.all([book(clientA, ids.studentA, requestA, slot), book(clientB, ids.studentB, requestB, slot)]);
  const wins = results.filter(r => r.ok).length;
  if (wins !== 1 || (await activeOn(slot)) !== 1) oneWinnerEveryRound = false;
  const loser = results.find(r => !r.ok);
  if (!loser || loser.code !== '55000' || !/full/i.test(loser.message)) loserSawFull = false;
}
check(oneWinnerEveryRound, `${ROUNDS} simultaneous races for the last place: exactly one booking each time`);
check(loserSawFull, 'the other student is told the time is full (55000), never a server error');

// 2. Deterministic interleaving: B waits on A's lock, then sees the place taken ----------------------
{
  const slot = await addSlot(1);
  const requestA = await requestVisit(await newTicket(ids.studentA), [slot]);
  const requestB = await requestVisit(await newTicket(ids.studentB), [slot]);
  await clientA.query('begin');
  await clientA.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ role: 'authenticated', sub: ids.studentA })]);
  await clientA.query('set local role authenticated');
  await clientA.query('select public.book_office_visit($1, $2, $3)', [requestA, slot, randomUUID()]);
  const pendingB = book(clientB, ids.studentB, requestB, slot);
  let waited = false;
  for (let i = 0; i < 50 && !waited; i += 1) {
    const { rows } = await owner.query(
      `select count(*)::int as n from pg_stat_activity where wait_event_type = 'Lock' and query like '%book_office_visit%'`);
    waited = rows[0].n > 0;
    if (!waited) await new Promise(resolve => setTimeout(resolve, 50));
  }
  await clientA.query('commit');
  const resultB = await pendingB;
  check(waited, 'the second booking waits on the slot lock while the first is still saving');
  check(!resultB.ok && resultB.code === '55000' && (await activeOn(slot)) === 1, 'after the first commits, the waiting booking is refused as full');
}

// 3. The same student double-clicks with two different keys at once ----------------------------------
{
  const slot = await addSlot(2);
  const requestA = await requestVisit(await newTicket(ids.studentA), [slot]);
  const second = await connect();
  const results = await Promise.all([book(clientA, ids.studentA, requestA, slot), book(second, ids.studentA, requestA, slot)]);
  await second.end();
  check(results.every(r => r.ok) && (await activeOn(slot)) === 1, 'two simultaneous presses by one student make one booking');
}

// 4. A reschedule racing a booking for the last place; the loser of a reschedule keeps the old time ---
{
  let reschedulesWon = 0, bookingsWon = 0, originalKept = true, exactlyOne = true;
  for (let round = 0; round < Math.max(5, Math.floor(ROUNDS / 2)); round += 1) {
    const oldSlot = await addSlot(1);
    const target = await addSlot(1);
    const requestA = await requestVisit(await newTicket(ids.studentA), [oldSlot, target]);
    const requestB = await requestVisit(await newTicket(ids.studentB), [target]);
    const first = await book(clientA, ids.studentA, requestA, oldSlot);
    const appointmentId = first.value.appointment.id;
    const [move, other] = await Promise.all([
      asUser(clientA, ids.studentA, 'select public.reschedule_office_visit($1, $2, $3)', [appointmentId, target, randomUUID()]),
      book(clientB, ids.studentB, requestB, target),
    ]);
    if ((move.ok ? 1 : 0) + (other.ok ? 1 : 0) !== 1 || (await activeOn(target)) !== 1) exactlyOne = false;
    if (move.ok) reschedulesWon += 1; else bookingsWon += 1;
    if (!move.ok) {
      const { rows } = await owner.query(`select status, slot_id from public.office_visit_appointments where id = $1`, [appointmentId]);
      if (rows[0].status !== 'booked' || rows[0].slot_id !== oldSlot) originalKept = false;
    } else if ((await activeOn(oldSlot)) !== 0) {
      originalKept = false;
    }
  }
  check(exactlyOne, `reschedule vs booking for the last place: exactly one wins (reschedules won ${reschedulesWon}, bookings won ${bookingsWon})`);
  check(originalKept, 'a reschedule that loses keeps the original booking; one that wins releases the old time');
}

// 5. Cancelling releases the place to a student who was refused -------------------------------------
{
  const slot = await addSlot(1);
  const requestA = await requestVisit(await newTicket(ids.studentA), [slot]);
  const requestB = await requestVisit(await newTicket(ids.studentB), [slot]);
  const first = await book(clientA, ids.studentA, requestA, slot);
  const refused = await book(clientB, ids.studentB, requestB, slot);
  await asUser(clientA, ids.studentA, 'select public.cancel_office_visit_booking($1, null)', [first.value.appointment.id]);
  const second = await book(clientB, ids.studentB, requestB, slot);
  check(first.ok && !refused.ok && second.ok && (await activeOn(slot)) === 1, 'after a cancellation the refused student can take the released place');
}

await Promise.all([staff.end(), clientA.end(), clientB.end(), owner.end()]);
console.log(failures.length ? `${failures.length} check(s) failed` : 'All concurrency checks passed');
process.exit(failures.length ? 1 : 0);
