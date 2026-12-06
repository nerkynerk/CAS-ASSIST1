import type { Server } from 'node:http';

import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const database = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn(), rpc: vi.fn() }));

vi.mock('../src/supabase.js', () => ({
  adminSupabase: { auth: { getUser: database.getUser }, from: database.from, rpc: database.rpc },
}));
vi.mock('../src/config.js', () => ({ config: {} }));
const push = vi.hoisted(() => ({ deliver: vi.fn() }));
vi.mock('../src/services/push-dispatcher.js', () => ({ deliverRecentNotifications: push.deliver }));

import { errorHandler } from '../src/middleware/errors.js';
import { adminRegistryRouter } from '../src/routes/admin-registry.js';

const primaryId = 'ed000000-0000-4000-8000-000000000001';
const delegatedId = 'ed000000-0000-4000-8000-000000000002';
const termId = 'ed000000-0000-4000-8000-0000000000aa';
const batchId = 'ed000000-0000-4000-8000-0000000000bb';
const token = 'synthetic-registry-token';
const HEADER = 'student_number,first_name,middle_name,last_name,institutional_email,program_code,year_level,block_code,academic_year,semester,enrollment_status';

type Role = 'student' | 'faculty' | 'staff' | 'super_admin';
let actor: { id: string; role: Role; level: 'primary' | 'delegated' | null };
let registryResult: { data: unknown; error: { code?: string; message?: string } | null };

function profileQuery() {
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    maybeSingle: vi.fn(async () => ({
      data: { id: actor.id, email: 'actor@neu.edu.ph', role: actor.role, state: 'active', verification_status: 'verified' },
      error: null,
    })),
  };
  return query;
}

describe('student registry routes (mocked Supabase, local HTTP only)', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = express();
    app.use(express.json({ limit: '1mb' }));
    app.use('/api/admin/registry', adminRegistryRouter);
    app.use(errorHandler);
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test HTTP listener unavailable.');
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
  });

  beforeEach(() => {
    vi.clearAllMocks();
    actor = { id: primaryId, role: 'super_admin', level: 'primary' };
    registryResult = { data: { id: batchId, status: 'previewed', summary: { total: 1, new: 1 } }, error: null };
    database.getUser.mockImplementation(async () => ({ data: { user: { id: actor.id, email: 'actor@neu.edu.ph' } }, error: null }));
    database.from.mockImplementation(() => profileQuery());
    database.rpc.mockImplementation(async (name: string) => {
      if (name === 'get_admin_authority_context') {
        if (!actor.level) return { data: null, error: null };
        return {
          data: { actor_id: actor.id, actor_level: actor.level, primary_id: primaryId, target_id: null, target_role: null, target_level: null },
          error: null,
        };
      }
      return registryResult;
    });
  });

  const request = (method: string, path: string, body?: unknown, withToken = true) => fetch(`${baseUrl}/api/admin/registry${path}`, {
    method,
    headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(withToken ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const registryCalls = (name: string) => database.rpc.mock.calls.filter(([called]) => called === name);
  const roster = `${HEADER}\n26-10001-001,Ana,,Cruz,ana@neu.edu.ph,BSPSY,1,A,2026-2027,1,enrolled\n`;

  it('requires a signed-in super administrator with protected authority', async () => {
    expect((await request('GET', '/overview', undefined, false)).status).toBe(401);
    actor = { id: delegatedId, role: 'staff', level: null };
    expect((await request('GET', '/overview')).status).toBe(403);
    actor = { id: delegatedId, role: 'super_admin', level: null };
    expect((await request('GET', '/overview')).status).toBe(403);
    expect(registryCalls('registry_overview')).toHaveLength(0);
  });

  it('lets Admin2 read the registry', async () => {
    actor = { id: delegatedId, role: 'super_admin', level: 'delegated' };
    registryResult = { data: { can_manage: false, students: 3 }, error: null };
    const res = await request('GET', '/overview');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ can_manage: false, students: 3 });
    expect(registryCalls('registry_overview')[0]?.[1]).toEqual({ p_actor_id: delegatedId });
  });

  it('refuses roster imports, confirmations and term changes from Admin2 before touching the registry', async () => {
    actor = { id: delegatedId, role: 'super_admin', level: 'delegated' };
    expect((await request('POST', '/imports', { termId, fileName: 'roster.csv', csv: roster })).status).toBe(403);
    expect((await request('POST', `/imports/${batchId}/confirm`)).status).toBe(403);
    expect((await request('POST', `/imports/${batchId}/cancel`)).status).toBe(403);
    expect((await request('POST', '/terms', { academicYear: '2026-2027', semester: 1 })).status).toBe(403);
    expect(registryCalls('registry_stage_import')).toHaveLength(0);
    expect(registryCalls('registry_confirm_import')).toHaveLength(0);
    expect(registryCalls('registry_save_term')).toHaveLength(0);
  });

  it('parses a roster and sends normalised rows with the file fingerprint for preview', async () => {
    const res = await request('POST', '/imports', { termId, fileName: 'roster.csv', csv: roster });
    expect(res.status).toBe(200);
    const [, args] = registryCalls('registry_stage_import')[0] ?? [];
    expect(args).toMatchObject({ p_actor_id: primaryId, p_term_id: termId, p_file_name: 'roster.csv' });
    expect(args.p_file_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(args.p_rows).toEqual([expect.objectContaining({ row_number: 2, student_number: '26-10001-001', last_name: 'Cruz' })]);
  });

  it('rejects non-CSV files, structural problems and extra fields such as an actor id', async () => {
    expect((await request('POST', '/imports', { termId, fileName: 'roster.xlsx', csv: roster })).status).toBe(400);
    const missing = await request('POST', '/imports', { termId, fileName: 'roster.csv', csv: 'student_number\n1\n' });
    expect(missing.status).toBe(400);
    expect((await missing.json()).error).toMatch(/Missing required columns/);
    expect((await request('POST', '/imports', { termId, fileName: 'roster.csv', csv: roster, actorId: delegatedId })).status).toBe(400);
    expect((await request('POST', '/imports', { termId: 'nope', fileName: 'roster.csv', csv: roster })).status).toBe(400);
    expect(registryCalls('registry_stage_import')).toHaveLength(0);
  });

  it('maps database refusals to clear responses', async () => {
    registryResult = { data: null, error: { code: '55000', message: 'This roster import was cancelled; upload the file again' } };
    const cancelled = await request('POST', `/imports/${batchId}/confirm`);
    expect(cancelled.status).toBe(409);
    expect((await cancelled.json()).error).toMatch(/cancelled/);
    registryResult = { data: null, error: { code: '42501', message: 'internal wording' } };
    const denied = await request('POST', `/imports/${batchId}/confirm`);
    expect(denied.status).toBe(403);
    expect((await denied.json()).error).toBe('Only the primary administrator can do this.');
    registryResult = { data: null, error: { code: 'PGRST202' } };
    expect((await request('GET', '/overview')).status).toBe(503);
  });

  it('downloads only rows that were not applied, safe to open in a spreadsheet', async () => {
    registryResult = {
      data: {
        id: batchId,
        rows: {
          items: [
            { row_number: 2, classification: 'new', issues: [], student_number: '1', first_name: 'A', middle_name: '', last_name: 'B',
              institutional_email: 'a@neu.edu.ph', program_code: 'X', year_level: '1', block_code: '', enrollment_status: 'enrolled' },
            { row_number: 3, classification: 'invalid', issues: ['Last name is missing'], student_number: '2', first_name: '=cmd()',
              middle_name: '', last_name: '', institutional_email: 'b@neu.edu.ph', program_code: 'X', year_level: '1', block_code: '',
              enrollment_status: 'enrolled' },
          ],
        },
      },
      error: null,
    };
    const res = await request('GET', `/imports/${batchId}/issues.csv`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/text\/csv/);
    const body = (await res.text()).replace(/^﻿/, '');
    const lines = body.trim().split('\r\n');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain("'=cmd()");
    expect(lines[1]).toContain('Last name is missing');
  });

  it('validates term input and passes it to the database', async () => {
    expect((await request('POST', '/terms', { academicYear: '2026', semester: 1 })).status).toBe(400);
    expect((await request('POST', '/terms', { academicYear: '2026-2027', semester: 4 })).status).toBe(400);
    registryResult = { data: { id: termId, label: '1st Semester 2026-2027' }, error: null };
    const res = await request('POST', '/terms', { academicYear: '2026-2027', semester: 1, startsOn: '2026-08-10', makeCurrent: true });
    expect(res.status).toBe(200);
    expect(registryCalls('registry_save_term')[0]?.[1]).toEqual({
      p_actor_id: primaryId, p_academic_year: '2026-2027', p_semester: 1, p_starts_on: '2026-08-10', p_ends_on: null, p_make_current: true,
    });
  });

  it('keeps invitations and approvals with Admin1 and lets Admin2 view them', async () => {
    actor = { id: delegatedId, role: 'super_admin', level: 'delegated' };
    expect((await request('POST', '/invitations', { batchId })).status).toBe(403);
    expect((await request('POST', '/invitations/process')).status).toBe(403);
    expect((await request('POST', `/invitations/${batchId}/resend`)).status).toBe(403);
    expect((await request('POST', `/invitations/${batchId}/revoke`, { reason: 'Wrong cohort' })).status).toBe(403);
    expect((await request('POST', '/approvals', { registryIds: [termId], reason: 'Matches the roster' })).status).toBe(403);
    expect(registryCalls('registry_queue_invitations')).toHaveLength(0);
    expect(registryCalls('registry_approve_students')).toHaveLength(0);
    registryResult = { data: { total: 0, items: [] }, error: null };
    expect((await request('GET', '/invitations?status=sent')).status).toBe(200);
    expect((await request('GET', '/approvals?readiness=ready')).status).toBe(200);
  });

  const lateEnrollee = {
    studentNumber: '26-10009-009', firstName: ' Lea ', lastName: 'Reyes', email: 'Lea.Reyes@NEU.edu.ph',
    programCode: 'bspsy', yearLevel: '1', blockCode: 'a', enrollmentConfirmed: true,
  };

  it('keeps adding and inviting one student with Admin1, even when Admin2 calls the API directly', async () => {
    actor = { id: delegatedId, role: 'super_admin', level: 'delegated' };
    expect((await request('POST', '/students/invite', lateEnrollee)).status).toBe(403);
    expect(registryCalls('registry_invite_student')).toHaveLength(0);
    registryResult = { data: { result: 'not_found', existing_account: false }, error: null };
    const lookup = await request('GET', '/students/lookup?studentNumber=26-10009-009&email=lea.reyes%40neu.edu.ph');
    expect(lookup.status).toBe(200);
    expect(registryCalls('registry_lookup_student')[0]?.[1]).toEqual({
      p_actor_id: delegatedId, p_student_number: '26-10009-009', p_email: 'lea.reyes@neu.edu.ph',
    });
  });

  it('adds one Registrar-verified student without a file and sends the roster fields to the database', async () => {
    registryResult = { data: { result: 'added', invitation_queued: true, student: { id: termId } }, error: null };
    const res = await request('POST', '/students/invite', lateEnrollee);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ result: 'added', invitation_queued: true });
    expect(registryCalls('registry_invite_student')[0]?.[1]).toEqual({
      p_actor_id: primaryId,
      p_student: {
        student_number: '26-10009-009', first_name: 'Lea', middle_name: '', last_name: 'Reyes',
        institutional_email: 'lea.reyes@neu.edu.ph', program_code: 'BSPSY', year_level: '1', block_code: 'A',
      },
      p_enrollment_confirmed: true,
    });
  });

  it('requires the enrollment confirmation and roster-valid fields before calling the database', async () => {
    expect((await request('POST', '/students/invite', { ...lateEnrollee, enrollmentConfirmed: false })).status).toBe(400);
    expect((await request('POST', '/students/invite', { ...lateEnrollee, email: 'lea@gmail.com' })).status).toBe(400);
    expect((await request('POST', '/students/invite', { ...lateEnrollee, yearLevel: 9 })).status).toBe(400);
    expect((await request('POST', '/students/invite', { ...lateEnrollee, actorId: delegatedId })).status).toBe(400);
    expect(registryCalls('registry_invite_student')).toHaveLength(0);
  });

  it('queues invitations for a batch or chosen students', async () => {
    expect((await request('POST', '/invitations', {})).status).toBe(400);
    registryResult = { data: { queued: 2, skipped: 1 }, error: null };
    const res = await request('POST', '/invitations', { batchId });
    expect(res.status).toBe(200);
    expect(registryCalls('registry_queue_invitations')[0]?.[1]).toEqual({ p_actor_id: primaryId, p_registry_ids: null, p_batch_id: batchId });
  });

  it('does not pretend to send invitations when email is not set up', async () => {
    const res = await request('POST', '/invitations/process');
    expect(res.status).toBe(503);
    expect((await res.json()).error).toMatch(/not set up/);
    expect(registryCalls('registry_claim_invitations')).toHaveLength(0);
  });

  it('approves chosen students with a reason and starts notification delivery', async () => {
    expect((await request('POST', '/approvals', { registryIds: [termId] })).status).toBe(400);
    registryResult = { data: { approved: 1, skipped: [] }, error: null };
    const res = await request('POST', '/approvals', { registryIds: [termId], reason: 'Matches the registrar roster' });
    expect(res.status).toBe(200);
    expect(registryCalls('registry_approve_students')[0]?.[1]).toEqual({
      p_actor_id: primaryId, p_registry_ids: [termId], p_reason: 'Matches the registrar roster',
    });
    expect(push.deliver).toHaveBeenCalled();
  });

  it('reports whether invitation email is set up in the overview', async () => {
    registryResult = { data: { can_manage: true }, error: null };
    const body = await (await request('GET', '/overview')).json();
    expect(body.invitation_delivery).toEqual({ configured: false, daily_limit: null });
  });

  it('keeps corrections, roster completeness and ending access with Admin1', async () => {
    actor = { id: delegatedId, role: 'super_admin', level: 'delegated' };
    expect((await request('POST', `/corrections/${batchId}/resolve`, { outcome: 'resolved', note: 'Registrar fixed it' })).status).toBe(403);
    expect((await request('POST', `/terms/${termId}/complete`, { reason: 'Final registrar list' })).status).toBe(403);
    expect((await request('POST', `/terms/${termId}/end-access`, { accountIds: [batchId], reason: 'Not enrolled' })).status).toBe(403);
    expect(registryCalls('registry_confirm_roster_complete')).toHaveLength(0);
    expect(registryCalls('registry_end_student_access')).toHaveLength(0);
    registryResult = { data: { total: 0, items: [] }, error: null };
    expect((await request('GET', '/corrections')).status).toBe(200);
    expect((await request('GET', `/terms/${termId}/reconciliation`)).status).toBe(200);
  });

  it('ends access only through the database rule that requires a complete roster', async () => {
    expect((await request('POST', `/terms/${termId}/end-access`, { accountIds: [], reason: 'Not enrolled' })).status).toBe(400);
    registryResult = { data: null, error: { code: '55000', message: "Confirm the roster for this term is complete before ending anyone's access" } };
    const refused = await request('POST', `/terms/${termId}/end-access`, { accountIds: [batchId], reason: 'Not enrolled this term' });
    expect(refused.status).toBe(409);
    registryResult = { data: { ended: 1, skipped: 0 }, error: null };
    const res = await request('POST', `/terms/${termId}/end-access`, { accountIds: [batchId], reason: 'Not enrolled this term' });
    expect(res.status).toBe(200);
    expect(registryCalls('registry_end_student_access').at(-1)?.[1]).toEqual({
      p_actor_id: primaryId, p_term_id: termId, p_account_ids: [batchId], p_reason: 'Not enrolled this term',
    });
    expect(push.deliver).toHaveBeenCalled();
  });

  describe('class rosters (G-01)', () => {
    const CLASS_HEADER = 'subject_code,subject_title,section_code,block_code,faculty_email,days,start_time,end_time,room,student_number';
    const classCsv = `${CLASS_HEADER}\nPSY 101,General Psychology,A,A,teacher@neu.edu.ph,MWF,09:00,10:00,CAS 101,26-10001-001\n`;
    const preview = async () => {
      const res = await request('POST', '/class-rosters/preview', { termId, fileName: 'classes.csv', csv: classCsv });
      expect(res.status).toBe(200);
      return registryCalls('class_roster_import')[0]?.[1] as Record<string, unknown>;
    };

    it('previews a class roster without applying it', async () => {
      registryResult = { data: { applied: false, rows: 1, ready: 1 }, error: null };
      const args = await preview();
      expect(args).toMatchObject({ p_actor_id: primaryId, p_term_id: termId, p_file_name: 'classes.csv', p_apply: false });
      expect(args.p_file_sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(args.p_rows).toEqual([expect.objectContaining({
        row_number: 2, subject_code: 'PSY 101', faculty_email: 'teacher@neu.edu.ph', days: 'MWF', room: 'CAS 101', student_number: '26-10001-001',
      })]);
    });

    it('applies only the file that was previewed', async () => {
      const { p_file_sha256: sha256 } = await preview();
      expect((await request('POST', '/class-rosters/apply', { termId, fileName: 'classes.csv', csv: classCsv })).status).toBe(400);
      const changed = await request('POST', '/class-rosters/apply', {
        termId, fileName: 'classes.csv', csv: classCsv.replace('CAS 101', 'CAS 205'), sha256,
      });
      expect(changed.status).toBe(409);
      expect((await changed.json()).error).toMatch(/changed after the preview/);
      expect(registryCalls('class_roster_import')).toHaveLength(1);
      const applied = await request('POST', '/class-rosters/apply', { termId, fileName: 'classes.csv', csv: classCsv, sha256 });
      expect(applied.status).toBe(200);
      expect(registryCalls('class_roster_import')[1]?.[1]).toMatchObject({ p_apply: true, p_file_sha256: sha256 });
    });

    it('keeps class roster changes with Admin1 and lets Admin2 read the overview', async () => {
      actor = { id: delegatedId, role: 'super_admin', level: 'delegated' };
      expect((await request('POST', '/class-rosters/preview', { termId, fileName: 'classes.csv', csv: classCsv })).status).toBe(403);
      expect((await request('POST', '/class-rosters/apply', { termId, fileName: 'classes.csv', csv: classCsv, sha256: 'a'.repeat(64) })).status).toBe(403);
      expect(registryCalls('class_roster_import')).toHaveLength(0);
      registryResult = { data: { classes: 2, enrollments: 3, imports: [] }, error: null };
      const overview = await request('GET', `/class-rosters?termId=${termId}`);
      expect(overview.status).toBe(200);
      expect(registryCalls('class_roster_overview')[0]?.[1]).toEqual({ p_actor_id: delegatedId, p_term_id: termId });
      const template = await request('GET', '/class-rosters/template.csv');
      expect(template.status).toBe(200);
      expect((await template.text()).trim()).toBe(CLASS_HEADER);
    });

    it('rejects files that are not class rosters and explains a missing database update', async () => {
      expect((await request('POST', '/class-rosters/preview', { termId, fileName: 'classes.xlsx', csv: classCsv })).status).toBe(400);
      const wrong = await request('POST', '/class-rosters/preview', { termId, fileName: 'roster.csv', csv: roster });
      expect(wrong.status).toBe(400);
      expect((await wrong.json()).error).toMatch(/Missing required columns: subject_code/);
      expect(registryCalls('class_roster_import')).toHaveLength(0);
      registryResult = { data: null, error: { code: 'PGRST202' } };
      const unavailable = await request('GET', `/class-rosters?termId=${termId}`);
      expect(unavailable.status).toBe(503);
      expect((await unavailable.json()).error).toMatch(/Class rosters are not available/);
      registryResult = { data: { applied: false }, error: null };
      const { p_file_sha256: sha256 } = await preview();
      registryResult = { data: null, error: { code: '55000', message: 'Fix the 2 class problems before applying' } };
      const blocked = await request('POST', '/class-rosters/apply', { termId, fileName: 'classes.csv', csv: classCsv, sha256 });
      expect(blocked.status).toBe(409);
    });

    it('lets only Admin1 remove a class, with a reason, and explains a missing database update', async () => {
      const classId = 'ed000000-0000-4000-8000-0000000000cc';
      const remove = (id: string, body: unknown) => request('POST', `/class-rosters/classes/${id}/remove`, body);
      expect((await remove(classId, { reason: 'no' })).status).toBe(400);
      expect((await remove(classId, {})).status).toBe(400);
      expect((await remove('not-a-class', { reason: 'Class cancelled by the dean' })).status).toBe(400);
      expect(registryCalls('class_roster_remove_class')).toHaveLength(0);

      registryResult = { data: { id: classId, removed: true, enrollments_ended: 2 }, error: null };
      const removed = await remove(classId, { reason: '  Class cancelled by the dean ' });
      expect(removed.status).toBe(200);
      expect(await removed.json()).toMatchObject({ removed: true, enrollments_ended: 2 });
      expect(registryCalls('class_roster_remove_class')[0]?.[1]).toEqual({
        p_actor_id: primaryId, p_assignment_id: classId, p_reason: 'Class cancelled by the dean',
      });

      actor = { id: delegatedId, role: 'super_admin', level: 'delegated' };
      expect((await remove(classId, { reason: 'Class cancelled by the dean' })).status).toBe(403);
      expect(registryCalls('class_roster_remove_class')).toHaveLength(1);

      actor = { id: primaryId, role: 'super_admin', level: 'primary' };
      registryResult = { data: null, error: { code: 'P0002', message: 'Class not found' } };
      expect((await remove(classId, { reason: 'Class cancelled by the dean' })).status).toBe(404);
      registryResult = { data: null, error: { code: 'PGRST202' } };
      const unavailable = await remove(classId, { reason: 'Class cancelled by the dean' });
      expect(unavailable.status).toBe(503);
      expect((await unavailable.json()).error).toMatch(/Removing classes is not available/);
    });
  });
});
