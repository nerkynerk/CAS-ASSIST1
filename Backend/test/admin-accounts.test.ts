import type { Server } from 'node:http';

import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const database = vi.hoisted(() => ({
  getUser: vi.fn(),
  updateUserById: vi.fn(),
  deleteUser: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
}));
const push = vi.hoisted(() => ({ dispatch: vi.fn() }));

vi.mock('../src/supabase.js', () => ({
  adminSupabase: {
    auth: { getUser: database.getUser, admin: { updateUserById: database.updateUserById, deleteUser: database.deleteUser } },
    from: database.from,
    rpc: database.rpc,
  },
}));
vi.mock('../src/config.js', () => ({ config: {} }));
vi.mock('../src/services/push-dispatcher.js', () => ({ deliverRecentNotifications: push.dispatch, webPushEnabled: false }));

import { errorHandler } from '../src/middleware/errors.js';
import { adminAccountsRouter } from '../src/routes/admin-accounts.js';

const primaryId = 'ec000000-0000-4000-8000-000000000001';
const delegatedId = 'ec000000-0000-4000-8000-000000000002';
const studentId = 'ec000000-0000-4000-8000-000000000003';
const facultyId = 'ec000000-0000-4000-8000-000000000004';
const otherAdminId = 'ec000000-0000-4000-8000-000000000005';
const token = 'synthetic-account-governance-token';

type Role = 'student' | 'faculty' | 'staff' | 'super_admin';
type Level = 'primary' | 'delegated';

let actor: { id: string; role: Role; level: Level | null };
let target: { role: Role; level: Level | null };
let governanceResult: { data: unknown; error: { code?: string } | null };
let banError: unknown;

let targetRecord: { email: string; deleted_at: string | null } | null;

function profileQuery(table = 'users_account_registry') {
  const result = {
    data: { id: actor.id, email: 'actor@neu.edu.ph', role: actor.role, state: 'active', verification_status: 'verified' },
    error: null,
  };
  // The delete route reads the target's email after authorization.
  let selectedColumns = '';
  const query = {
    select: vi.fn((columns: string) => { selectedColumns = columns; return query; }),
    eq: vi.fn(),
    maybeSingle: vi.fn(async () => (table === 'users_account_registry' && selectedColumns === 'email, deleted_at'
      ? { data: targetRecord, error: null } : result)),
  };
  query.eq.mockReturnValue(query);
  return query;
}

describe('account access governance route (mocked Supabase, local HTTP only)', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/admin/accounts', adminAccountsRouter);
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
    target = { role: 'student', level: null };
    governanceResult = { data: { id: studentId, action: 'revoke_access', state: 'archived_read_only' }, error: null };
    banError = null;
    targetRecord = { email: 'person@neu.edu.ph', deleted_at: null };
    push.dispatch.mockResolvedValue({ processed: 1, sent: 0, failed: 0, skipped: 1 });
    database.deleteUser.mockResolvedValue({ data: {}, error: null });
    database.getUser.mockImplementation(async () => ({ data: { user: { id: actor.id, email: 'actor@neu.edu.ph' } }, error: null }));
    database.from.mockImplementation((table: string) => profileQuery(table));
    database.updateUserById.mockImplementation(async () => ({ data: {}, error: banError }));
    database.rpc.mockImplementation(async (name: string, args: { p_target_id?: string }) => {
      if (name === 'get_admin_authority_context') {
        if (!actor.level) return { data: null, error: null };
        return {
          data: {
            actor_id: actor.id,
            actor_level: actor.level,
            primary_id: primaryId,
            target_id: args.p_target_id ?? null,
            target_role: args.p_target_id ? (args.p_target_id === primaryId ? 'super_admin' : target.role) : null,
            target_level: args.p_target_id === primaryId ? 'primary' : target.level,
          },
          error: null,
        };
      }
      return governanceResult;
    });
  });

  function post(targetId: string, body: unknown, withToken = true) {
    return fetch(`${baseUrl}/api/admin/accounts/${targetId}/access`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(withToken ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });
  }

  const governanceCalls = () => database.rpc.mock.calls.filter(([name]) => name === 'admin_set_account_access');

  it('requires authentication', async () => {
    const res = await post(studentId, { action: 'revoke_access', reason: 'Left the college' }, false);
    expect(res.status).toBe(401);
    expect(governanceCalls()).toHaveLength(0);
  });

  it('denies roles other than super administrator', async () => {
    actor = { id: delegatedId, role: 'staff', level: null };
    const res = await post(studentId, { action: 'revoke_access', reason: 'Left the college' });
    expect(res.status).toBe(403);
    expect(governanceCalls()).toHaveLength(0);
  });

  it('denies a super administrator without protected authority', async () => {
    actor = { id: delegatedId, role: 'super_admin', level: null };
    const res = await post(studentId, { action: 'revoke_access', reason: 'Left the college' });
    expect(res.status).toBe(403);
    expect(governanceCalls()).toHaveLength(0);
  });

  it('validates the target, action, reason and rejects extra fields such as an actor id', async () => {
    expect((await post('not-a-uuid', { action: 'revoke_access', reason: 'Left the college' })).status).toBe(400);
    expect((await post(studentId, { action: 'delete', reason: 'Left the college' })).status).toBe(400);
    expect((await post(studentId, { action: 'revoke_access', reason: 'no' })).status).toBe(400);
    expect((await post(studentId, { action: 'revoke_access', reason: 'Left the college', actorId: delegatedId })).status).toBe(400);
    expect(governanceCalls()).toHaveLength(0);
  });

  it('never allows the primary administrator or oneself as the target', async () => {
    expect((await post(primaryId, { action: 'revoke_access', reason: 'Attempted takeover' })).status).toBe(403);
    actor = { id: delegatedId, role: 'super_admin', level: 'delegated' };
    target = { role: 'super_admin', level: 'delegated' };
    expect((await post(delegatedId, { action: 'revoke_access', reason: 'Self revocation' })).status).toBe(403);
    expect(governanceCalls()).toHaveLength(0);
  });

  it('stops a delegated administrator from restoring access or changing another administrator', async () => {
    actor = { id: delegatedId, role: 'super_admin', level: 'delegated' };
    expect((await post(studentId, { action: 'restore_access', reason: 'Returned to CAS' })).status).toBe(403);
    target = { role: 'super_admin', level: null };
    expect((await post(otherAdminId, { action: 'revoke_access', reason: 'Former administrator' })).status).toBe(403);
    expect(governanceCalls()).toHaveLength(0);
  });

  it('limits read-only to students', async () => {
    target = { role: 'faculty', level: null };
    const res = await post(facultyId, { action: 'make_read_only', reason: 'Resigned from faculty' });
    expect(res.status).toBe(409);
    expect(governanceCalls()).toHaveLength(0);
  });

  it('makes a student read-only without banning sign-in', async () => {
    actor = { id: delegatedId, role: 'super_admin', level: 'delegated' };
    const res = await post(studentId, { action: 'make_read_only', reason: '  Shifted to another college  ' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ signIn: 'unchanged' });
    expect(governanceCalls()[0]?.[1]).toEqual({
      p_actor_id: delegatedId, p_target_id: studentId, p_action: 'make_read_only', p_reason: 'Shifted to another college',
    });
    expect(database.updateUserById).not.toHaveBeenCalled();
  });

  it('revokes access and bans sign-in, taking the actor only from the token', async () => {
    target = { role: 'staff', level: null };
    const res = await post(facultyId, { action: 'revoke_access', reason: 'No longer CAS office staff' });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toMatchObject({ signIn: 'blocked' });
    expect(governanceCalls()[0]?.[1]).toMatchObject({ p_actor_id: primaryId, p_action: 'revoke_access' });
    expect(database.updateUserById).toHaveBeenCalledWith(facultyId, { ban_duration: '876000h' });
  });

  it('lets the primary administrator restore access and lift the ban', async () => {
    const res = await post(studentId, { action: 'restore_access', reason: 'Returned to CAS this term' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ signIn: 'allowed' });
    expect(database.updateUserById).toHaveBeenCalledWith(studentId, { ban_duration: 'none' });
  });

  it('reports a failed sign-in ban without hiding the completed access change', async () => {
    banError = { message: 'auth unavailable' };
    const res = await post(studentId, { action: 'revoke_access', reason: 'Left the college' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ signIn: 'update_failed' });
  });

  it('returns 503 until the database migration is applied', async () => {
    governanceResult = { data: null, error: { code: 'PGRST202' } };
    const res = await post(studentId, { action: 'revoke_access', reason: 'Left the college' });
    expect(res.status).toBe(503);
    expect(database.updateUserById).not.toHaveBeenCalled();
  });

  it('maps database refusals to fixed messages and skips the ban', async () => {
    governanceResult = { data: null, error: { code: '55000' } };
    const conflict = await post(studentId, { action: 'revoke_access', reason: 'Left the college' });
    expect(conflict.status).toBe(409);
    governanceResult = { data: null, error: { code: '42501' } };
    expect((await post(studentId, { action: 'revoke_access', reason: 'Left the college' })).status).toBe(403);
    expect(database.updateUserById).not.toHaveBeenCalled();
  });

  function send(method: string, path: string, body: unknown) {
    return fetch(`${baseUrl}/api/admin/accounts/${path}`, {
      method,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
  }
  const calls = (name: string) => database.rpc.mock.calls.filter(([called]) => called === name);

  it('lets Admin1 approve a registration with a CAS program membership', async () => {
    governanceResult = { data: { id: studentId, action: 'approve_access', verification_status: 'verified' }, error: null };
    const response = await send('POST', `${studentId}/approve`, {
      role: 'student', programCode: 'BSPSY', yearLevel: 2, blockCode: '2A', reason: 'Checked against the class list',
    });
    expect(response.status).toBe(200);
    expect(calls('admin_approve_cas_access')[0]?.[1]).toEqual({
      p_actor_id: primaryId, p_target_id: studentId, p_role: 'student', p_program_code: 'BSPSY',
      p_year_level: 2, p_block_code: '2A', p_reason: 'Checked against the class list',
    });
    expect(push.dispatch).toHaveBeenCalled();
  });

  it('keeps final CAS approval with Admin1', async () => {
    actor = { id: delegatedId, role: 'super_admin', level: 'delegated' };
    const response = await send('POST', `${studentId}/approve`, { role: 'faculty', reason: 'Confirmed with the chair' });
    expect(response.status).toBe(403);
    expect(calls('admin_approve_cas_access')).toHaveLength(0);
  });

  it('requires a program and year level for students', async () => {
    expect((await send('POST', `${studentId}/approve`, { role: 'student', reason: 'Missing program' })).status).toBe(400);
    expect(calls('admin_approve_cas_access')).toHaveLength(0);
  });

  it('never assigns the administrator role through approval', async () => {
    expect((await send('POST', `${studentId}/approve`, { role: 'super_admin', reason: 'Escalation attempt' })).status).toBe(400);
  });

  it('lets Admin2 decline a pending registration', async () => {
    actor = { id: delegatedId, role: 'super_admin', level: 'delegated' };
    governanceResult = { data: { id: studentId, action: 'decline_registration' }, error: null };
    expect((await send('POST', `${studentId}/decline`, { reason: 'Not enrolled in CAS' })).status).toBe(200);
    expect(calls('admin_decline_registration')[0]?.[1]).toEqual({ p_actor_id: delegatedId, p_target_id: studentId, p_reason: 'Not enrolled in CAS' });
  });

  it('keeps role changes with Admin1', async () => {
    actor = { id: delegatedId, role: 'super_admin', level: 'delegated' };
    expect((await send('POST', `${facultyId}/role`, { role: 'staff', reason: 'Moved to the office' })).status).toBe(403);
    actor = { id: primaryId, role: 'super_admin', level: 'primary' };
    target = { role: 'faculty', level: null };
    governanceResult = { data: { id: facultyId, action: 'change_role', role: 'staff' }, error: null };
    expect((await send('POST', `${facultyId}/role`, { role: 'staff', reason: 'Moved to the office' })).status).toBe(200);
  });

  it('deletes an account: erases the profile, then removes the sign-in identity', async () => {
    target = { role: 'faculty', level: null };
    governanceResult = { data: { id: facultyId, action: 'delete_account', already_deleted: false }, error: null };
    const response = await send('DELETE', facultyId, { reason: 'Left the university', confirmEmail: 'PERSON@neu.edu.ph' });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ identityRemoved: true });
    expect(calls('admin_delete_account')[0]?.[1]).toEqual({ p_actor_id: primaryId, p_target_id: facultyId, p_reason: 'Left the university' });
    expect(database.deleteUser).toHaveBeenCalledWith(facultyId);
  });

  it('requires the account email to confirm a deletion', async () => {
    const response = await send('DELETE', studentId, { reason: 'Graduated long ago', confirmEmail: 'someone-else@neu.edu.ph' });
    expect(response.status).toBe(400);
    expect(calls('admin_delete_account')).toHaveLength(0);
    expect(database.deleteUser).not.toHaveBeenCalled();
  });

  it('stops Admin2 from deleting any account and protects Admin1', async () => {
    actor = { id: delegatedId, role: 'super_admin', level: 'delegated' };
    target = { role: 'faculty', level: null };
    expect((await send('DELETE', facultyId, { reason: 'Left the university', confirmEmail: 'person@neu.edu.ph' })).status).toBe(403);
    target = { role: 'super_admin', level: null };
    expect((await send('DELETE', otherAdminId, { reason: 'Stale account', confirmEmail: 'person@neu.edu.ph' })).status).toBe(403);
    expect((await send('DELETE', primaryId, { reason: 'Remove the primary', confirmEmail: 'person@neu.edu.ph' })).status).toBe(403);
    expect(calls('admin_delete_account')).toHaveLength(0);
  });

  it('reports when the sign-in identity could not be removed yet', async () => {
    governanceResult = { data: { id: studentId, action: 'delete_account', already_deleted: false }, error: null };
    database.deleteUser.mockResolvedValue({ data: null, error: { status: 500, message: 'provider unavailable' } });
    const response = await send('DELETE', studentId, { reason: 'Requested by the student', confirmEmail: 'person@neu.edu.ph' });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ identityRemoved: false });
  });
});
