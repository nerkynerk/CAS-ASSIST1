import type { Server } from 'node:http';

import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const database = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
}));
const services = vi.hoisted(() => ({
  answer: vi.fn(),
  dispatch: vi.fn(),
}));

vi.mock('../src/supabase.js', () => ({
  adminSupabase: { auth: { getUser: database.getUser }, from: database.from, rpc: database.rpc },
}));
vi.mock('../src/config.js', () => ({ config: { AI_QUERY_LIMIT: 20 } }));
vi.mock('../src/services/assistant.js', () => ({
  assistant: { answer: services.answer },
  knowledgeStore: { invalidate: vi.fn() },
  aiCapabilities: { generation: false, model: null },
}));
vi.mock('../src/services/push-dispatcher.js', () => ({
  dispatchPendingNotifications: services.dispatch,
  webPushEnabled: false,
}));

import { requireAuth } from '../src/middleware/auth.js';
import { errorHandler } from '../src/middleware/errors.js';
import { aiRouter } from '../src/routes/ai.js';
import { notificationsRouter } from '../src/routes/notifications.js';
import { queueRouter } from '../src/routes/queue.js';
import type { AuthenticatedRequest } from '../src/types.js';

const studentId = '11111111-1111-4111-8111-111111111111';
const otherStudentId = '22222222-2222-4222-8222-222222222222';
const queryId = '33333333-3333-4333-8333-333333333333';
const documentId = '44444444-4444-4444-8444-444444444444';
const token = 'local-test-token';

const queueInputs = {
  calculatedAt: '2026-11-27T02:00:00Z',
  windowDays: 30,
  windowStart: '2026-10-28T02:00:00Z',
  officeHours: { timezone: 'Asia/Manila', days: [1, 2, 3, 4, 5], open: '08:00', close: '17:00', breakStart: '12:00', breakEnd: '13:00' },
  officeMinutesInWindow: 10_080,
  category: null,
  counts: { submitted: 3, underEvaluation: 1, actionRequired: 0 },
  arrivals: 12,
  starts: 10,
  resolved: 8,
  serviceMinutes: [20, 30, 30, 45, 60, 90],
  waitToStartMinutes: [60, 120, 180, 240, 300],
  timeInSystemMinutes: [100, 200, 300, 400, 500],
  arrivalsByHour: [{ weekday: 1, hour: 9, count: 4 }],
  student: { ticketId: queryId, status: 'submitted', referenceNo: 42, position: 2, submittedAt: '2026-11-26T01:00:00Z' },
};

const answer = {
  status: 'answered', mode: 'extractive', answer: 'Synthetic grounded answer.', confidence: 0.8, model: null,
  knowledgeStatus: 'provisional',
  sources: [{ documentId, chunkId: 'chunk-1', title: 'Office hours', category: 'office_information', section: 'Usual office hours',
    sourceType: 'provisional_reference', status: 'provisional', version: 1, approvedAt: null }],
  retrieved: [{ chunkId: 'chunk-1', documentId, score: 4.2, coverage: 0.8 }],
};

function queryResult(data: unknown, error: unknown = null) {
  const result = { data, error };
  const promise = Promise.resolve(result);
  const query = {
    select: vi.fn(), eq: vi.fn(), lte: vi.fn(), or: vi.fn(), limit: vi.fn(), insert: vi.fn(), update: vi.fn(),
    maybeSingle: vi.fn().mockResolvedValue(result), single: vi.fn().mockResolvedValue(result),
    then: promise.then.bind(promise),
  };
  for (const method of [query.select, query.eq, query.lte, query.or, query.limit, query.insert, query.update]) method.mockReturnValue(query);
  return query;
}

describe('trusted backend authorization (mocked Supabase, local HTTP only)', () => {
  let server: Server;
  let baseUrl: string;
  let profile: { id: string; email: string; role: string; state: string; verification_status: string };
  let queries: Map<string, ReturnType<typeof queryResult>>;
  let rpcResults: Map<string, { data: unknown; error: unknown }>;

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    // Test-only identity endpoint demonstrates authentication remains separate from operational access.
    app.get('/session', requireAuth, (req, res) => res.json((req as AuthenticatedRequest).authUser));
    app.use('/api/queue', queueRouter);
    app.use('/api/ai', aiRouter);
    app.use('/api/notifications', notificationsRouter);
    app.use(errorHandler);
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Local test server is unavailable.');
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    if (server) await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  });

  beforeEach(() => {
    vi.resetAllMocks();
    profile = { id: studentId, email: 'student@neu.edu.ph', role: 'student', state: 'active', verification_status: 'verified' };
    queries = new Map([
      ['users_account_registry', queryResult(profile)],
      ['student_program_memberships', queryResult({ id: 'managed-membership' })],
    ]);
    rpcResults = new Map<string, { data: unknown; error: unknown }>([
      ['consume_rate_limit', { data: { allowed: true, remaining: 19, reset_at: '2026-11-27T02:10:00Z' }, error: null }],
      ['get_queue_model_inputs', { data: queueInputs, error: null }],
      ['record_ai_feedback', { data: { id: queryId, outcome: 'deflected' }, error: null }],
      ['escalate_ai_query_to_ticket', { data: { id: queryId, status: 'submitted', duplicate: false }, error: null }],
    ]);
    database.getUser.mockResolvedValue({ data: { user: { id: studentId, email: profile.email } }, error: null });
    database.from.mockImplementation((table: string) => {
      const query = queries.get(table);
      if (!query) throw new Error(`Unexpected database access: ${table}`);
      return query;
    });
    database.rpc.mockImplementation((name: string) => Promise.resolve(rpcResults.get(name) ?? { data: null, error: new Error(`Unexpected RPC ${name}`) }));
    services.answer.mockResolvedValue(answer);
    services.dispatch.mockResolvedValue({ processed: 0, sent: 0, failed: 0, skipped: 0 });
  });

  function request(path: string, body?: unknown, authorization: string | null = `Bearer ${token}`) {
    return fetch(`${baseUrl}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { ...(authorization ? { authorization } : {}), 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  }

  const operationalRpcs = () => database.rpc.mock.calls.map(([name]) => name).filter(name => name !== 'consume_rate_limit');

  it.each([null, 'Basic invalid', 'Bearer '])('rejects missing or malformed credentials: %s', async authorization => {
    expect((await request('/api/queue/estimate', undefined, authorization)).status).toBe(401);
    expect(database.getUser).not.toHaveBeenCalled();
    expect(database.rpc).not.toHaveBeenCalled();
  });

  it('validates the bearer token with Supabase, not client role or identity claims', async () => {
    database.getUser.mockResolvedValue({ data: { user: null }, error: new Error('Expired') });
    expect((await request(`/api/queue/estimate?role=super_admin&studentId=${otherStudentId}`)).status).toBe(401);
    expect(database.getUser).toHaveBeenCalledWith(token);
    expect(database.from).not.toHaveBeenCalled();
  });

  it.each(['outsider@example.com', 'student@neu.edu.ph.attacker.example', 'student@@neu.edu.ph'])('rejects a noninstitutional identity: %s', async email => {
    database.getUser.mockResolvedValue({ data: { user: { id: studentId, email } }, error: null });
    expect((await request('/api/queue/estimate')).status).toBe(401);
    expect(database.from).not.toHaveBeenCalled();
  });

  it('rejects a missing registry profile', async () => {
    queries.set('users_account_registry', queryResult(null));
    expect((await request('/api/queue/estimate')).status).toBe(403);
    expect(database.rpc).not.toHaveBeenCalled();
  });

  it('fails closed when profile lookup fails', async () => {
    queries.set('users_account_registry', queryResult(null, new Error('Unavailable')));
    expect((await request('/api/queue/estimate')).status).toBe(403);
    expect(database.rpc).not.toHaveBeenCalled();
  });

  it('handles a thrown authentication-provider error without reaching privileged operations', async () => {
    database.getUser.mockRejectedValue(new Error('Authentication provider unavailable'));
    const response = await request('/api/queue/estimate');
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'The service could not complete the request.' });
    expect(database.from).not.toHaveBeenCalled();
    expect(database.rpc).not.toHaveBeenCalled();
  });

  it.each([
    { role: 'administrator' }, { state: 'inactive' }, { verification_status: 'unknown' },
    { id: otherStudentId }, { email: 'other@neu.edu.ph' },
  ])('rejects an invalid or mismatched trusted profile: %j', async changes => {
    Object.assign(profile, changes);
    expect((await request('/api/queue/estimate')).status).toBe(403);
    expect(database.rpc).not.toHaveBeenCalled();
  });

  it('allows pending authentication for onboarding without granting operational access', async () => {
    profile.verification_status = 'pending';
    const response = await request('/session');
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ id: studentId, verificationStatus: 'pending' });
    expect(database.from).toHaveBeenCalledTimes(1);
  });

  it.each(['pending', 'rejected'])('blocks %s students from queue and AI before service-role data access', async status => {
    profile.verification_status = status;
    expect((await request('/api/queue/estimate')).status).toBe(403);
    expect((await request('/api/ai/query', { query: 'How do I submit advising?' })).status).toBe(403);
    expect((await request('/api/ai/classify', { text: 'Room change?' })).status).toBe(403);
    expect(database.rpc).not.toHaveBeenCalled();
    expect(services.answer).not.toHaveBeenCalled();
    expect(database.from.mock.calls.every(([table]) => table === 'users_account_registry')).toBe(true);
  });

  it.each(['faculty', 'staff', 'super_admin'])('blocks unverified %s operations', async role => {
    profile.role = role;
    profile.verification_status = 'pending';
    expect((await request('/api/queue/analytics')).status).toBe(403);
    expect((await request('/api/notifications/dispatch', {})).status).toBe(403);
    expect(database.rpc).not.toHaveBeenCalled();
    expect(services.dispatch).not.toHaveBeenCalled();
  });

  it.each(['student', 'faculty', 'staff', 'super_admin'])('blocks archived %s operational routes including service-role mutations', async role => {
    profile.role = role;
    profile.state = 'archived_read_only';
    for (const [path, body] of [
      ['/api/queue/estimate', undefined], ['/api/queue/analytics', undefined],
      ['/api/ai/query', { query: 'How do I submit advising?' }],
      ['/api/ai/classify', { text: 'Room change?' }],
      ['/api/ai/feedback', { queryId, resolved: true }],
      ['/api/ai/escalate', { queryId, category: 'academic_advising', details: 'Please review this advising concern.' }],
      ['/api/notifications/dispatch', {}],
    ] as const) expect((await request(path, body)).status).toBe(403);
    expect(database.rpc).not.toHaveBeenCalled();
    expect(services.answer).not.toHaveBeenCalled();
    expect(database.from.mock.calls.every(([table]) => table === 'users_account_registry')).toBe(true);
    expect((await request('/session')).status).toBe(200);
  });

  it('blocks a verified student without managed CAS membership (profile program cannot grant access)', async () => {
    Object.assign(profile, { program_code: 'self-declared-program' });
    queries.set('student_program_memberships', queryResult(null));
    expect((await request('/api/queue/estimate')).status).toBe(403);
    expect((await request('/api/ai/classify', { text: 'Room change?' })).status).toBe(403);
    expect(database.rpc).not.toHaveBeenCalled();
  });

  it('fails closed on membership lookup errors', async () => {
    queries.set('student_program_memberships', queryResult(null, new Error('Unavailable')));
    expect((await request('/api/queue/estimate')).status).toBe(403);
    expect(database.rpc).not.toHaveBeenCalled();
  });

  it('checks current dated membership against an active CAS program', async () => {
    expect((await request('/api/queue/estimate')).status).toBe(200);
    const membershipQuery = queries.get('student_program_memberships')!;
    expect(membershipQuery.select).toHaveBeenCalledWith('id, cas_programs!inner(code)');
    expect(membershipQuery.eq).toHaveBeenCalledWith('student_id', studentId);
    expect(membershipQuery.eq).toHaveBeenCalledWith('is_current', true);
    expect(membershipQuery.eq).toHaveBeenCalledWith('cas_programs.is_active', true);
    const today = new Date().toISOString().slice(0, 10);
    expect(membershipQuery.lte).toHaveBeenCalledWith('started_at', today);
    expect(membershipQuery.or).toHaveBeenCalledWith(`ended_at.is.null,ended_at.gte.${today}`);
  });

  it('binds queue estimates to the authenticated student and returns the data-based model', async () => {
    const response = await request(`/api/queue/estimate?p_student_id=${otherStudentId}&studentId=${otherStudentId}`);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(database.rpc).toHaveBeenNthCalledWith(1, 'get_queue_model_inputs', { p_student_id: studentId, p_window_days: 30, p_category: null });
    // The start estimate is kept for accuracy measurement (G-08), for the signed-in student only. This mock
    // fails that call, and the student still receives the estimate.
    expect(database.rpc).toHaveBeenNthCalledWith(2, 'record_queue_estimate',
      expect.objectContaining({ p_student_id: studentId, p_queue_position: 2 }));
    expect(database.rpc).toHaveBeenCalledTimes(2);
    expect(body).toMatchObject({ availability: 'available', student: { referenceNo: 42, position: 2, ahead: 1 } });
    expect(body.start.expectedOfficeMinutes).toBeGreaterThan(0);
    expect(body.service).toMatchObject({ samples: 6 });
  });

  it.each(['student', 'faculty'])('rejects %s access to staff analytics', async role => {
    profile.role = role;
    expect((await request('/api/queue/analytics?role=super_admin')).status).toBe(403);
    expect(database.rpc).not.toHaveBeenCalled();
  });

  it.each(['staff', 'super_admin'])('serves verified %s office analytics, converting older hour windows', async role => {
    profile.role = role;
    const response = await request('/api/queue/analytics?windowHours=24&category=academic_advising');
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ arrivals: 12, counts: { submitted: 3 } });
    expect(database.rpc).toHaveBeenCalledWith('get_queue_model_inputs', { p_student_id: null, p_window_days: 7, p_category: 'academic_advising' });
    expect(database.from.mock.calls.some(([table]) => table === 'student_program_memberships')).toBe(false);
  });

  it.each(['faculty', 'staff', 'super_admin'])('rejects %s impersonating a student queue request', async role => {
    profile.role = role;
    expect((await request(`/api/queue/estimate?studentId=${otherStudentId}`)).status).toBe(403);
    expect(database.rpc).not.toHaveBeenCalled();
  });

  it('validates analytics input', async () => {
    profile.role = 'staff';
    expect((await request('/api/queue/analytics?windowDays=3')).status).toBe(400);
    expect(database.rpc).not.toHaveBeenCalled();
  });

  it('returns a safe API failure if a queue RPC fails', async () => {
    rpcResults.set('get_queue_model_inputs', { data: null, error: new Error('Database details must remain private') });
    const response = await request('/api/queue/estimate');
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'The service could not complete the request.' });
  });

  it('answers verified students from the assistant and logs the question to the caller', async () => {
    const logs = queryResult({ id: queryId });
    queries.set('ai_query_logs', logs);
    const response = await request('/api/ai/query', { query: 'What are the office hours?', history: [{ role: 'student', text: 'Hi' }] });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      queryId, status: 'answered', mode: 'extractive', canGiveFeedback: true,
      sources: [{ title: 'Office hours', status: 'provisional' }],
    });
    expect(services.answer).toHaveBeenCalledWith('What are the office hours?', 'student', [{ role: 'student', text: 'Hi' }]);
    expect(logs.insert).toHaveBeenCalledWith(expect.objectContaining({
      student_id: studentId, outcome: 'answered', answer_mode: 'extractive', source_ids: [documentId], knowledge_status: 'provisional',
    }));
  });

  it('rejects spoofed identity fields in AI requests', async () => {
    expect((await request('/api/ai/query', { query: 'What are the office hours?', student_id: otherStudentId })).status).toBe(400);
    expect(services.answer).not.toHaveBeenCalled();
  });

  it.each(['faculty', 'staff'])('follows the research access matrix: %s cannot use the assistant', async role => {
    profile.role = role;
    expect((await request('/api/ai/query', { query: 'What are the office hours?' })).status).toBe(403);
    expect(services.answer).not.toHaveBeenCalled();
  });

  it('lets super administrators test the assistant', async () => {
    profile.role = 'super_admin';
    queries.set('ai_query_logs', queryResult({ id: queryId }));
    expect((await request('/api/ai/query', { query: 'What are the office hours?' })).status).toBe(200);
    expect(services.answer).toHaveBeenCalledWith('What are the office hours?', 'super_admin', []);
  });

  it('enforces the shared per-student question limit before any model call', async () => {
    rpcResults.set('consume_rate_limit', { data: { allowed: false, remaining: 0, reset_at: '2026-11-27T02:10:00Z' }, error: null });
    expect((await request('/api/ai/query', { query: 'What are the office hours?' })).status).toBe(429);
    expect(database.rpc).toHaveBeenCalledWith('consume_rate_limit', { p_bucket: 'ai_query', p_subject: studentId, p_limit: 20, p_window_seconds: 600 });
    expect(services.answer).not.toHaveBeenCalled();
  });

  it('records feedback only for the authenticated owner', async () => {
    expect((await request('/api/ai/feedback', { queryId, resolved: false })).status).toBe(200);
    expect(database.rpc).toHaveBeenCalledWith('record_ai_feedback', { p_user_id: studentId, p_query_id: queryId, p_resolved: false });
    expect((await request('/api/ai/feedback', { queryId, resolved: false, student_id: otherStudentId })).status).toBe(400);
  });

  it('returns not found for feedback on someone else\'s question', async () => {
    rpcResults.set('record_ai_feedback', { data: null, error: { code: 'P0002', message: 'AI query not found' } });
    expect((await request('/api/ai/feedback', { queryId, resolved: true })).status).toBe(404);
  });

  it.each(['staff', 'faculty', 'super_admin'])('reserves student draft classification for students (%s)', async role => {
    profile.role = role;
    expect((await request('/api/ai/classify', { text: 'Room change?' })).status).toBe(403);
  });

  it('requires a session before draft classification', async () => {
    expect((await request('/api/ai/classify', { text: 'Room change?' }, null)).status).toBe(401);
  });

  it.each([{ text: '  ' }, { text: 'x'.repeat(801) }, { text: 'A ticket', priority: 'urgent' }])(
    'validates the draft-only input', async body => {
      expect((await request('/api/ai/classify', body)).status).toBe(400);
    });

  it.each([
    ['Can my adviser help plan courses?', 'academic_advising'],
    ['Saang gusali at silid ang klase?', 'classroom_updates'],
    ['May signed copy na ng certificate ko?', 'document_inquiry'],
    ['Where do I pick up yung sertipiko?', 'human_review'],
    ['!!!', 'human_review'],
    ['Quasar nebula pulsar', 'human_review'],
  ])('returns only an advisory result for %s', async (text, category) => {
    const response = await request('/api/ai/classify', { text });
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({
      category, signal: category === 'human_review' ? 'uncertain' : 'tentative', explanation: expect.any(String),
    });
    expect(database.from.mock.calls.map(([table]) => table)).toEqual(['users_account_registry', 'student_program_memberships']);
    expect(database.rpc).not.toHaveBeenCalled();
  });

  it('escalates with the logged question, bound to the verified student', async () => {
    const logs = queryResult({ id: queryId, query_text: 'Can I overload units?', answer_text: 'I could not find this.' });
    queries.set('ai_query_logs', logs);
    const response = await request('/api/ai/escalate', { queryId, category: 'academic_advising', details: 'I am graduating this term.' });
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ id: queryId, status: 'submitted', duplicate: false });
    expect(logs.eq).toHaveBeenCalledWith('student_id', studentId);
    expect(database.rpc).toHaveBeenCalledWith('escalate_ai_query_to_ticket', expect.objectContaining({
      p_student_id: studentId,
      p_category: 'academic_advising',
      p_justification: expect.stringContaining('Can I overload units?'),
    }));
    expect(operationalRpcs()).toEqual(['escalate_ai_query_to_ticket']);
  });

  it('does not escalate another student\'s question', async () => {
    queries.set('ai_query_logs', queryResult(null));
    expect((await request('/api/ai/escalate', { queryId, category: 'academic_advising' })).status).toBe(404);
    expect(database.rpc).not.toHaveBeenCalled();
  });

  it.each(['student', 'faculty', 'staff', 'super_admin'])('lets verified %s ask for pending notifications to be delivered', async role => {
    profile.role = role;
    expect((await request('/api/notifications/dispatch', {})).status).toBe(200);
    expect(services.dispatch).toHaveBeenCalledWith(50);
    expect(database.rpc).toHaveBeenCalledWith('consume_rate_limit', expect.objectContaining({ p_bucket: 'push_dispatch', p_subject: studentId }));
  });

  it('reports that device notifications are not configured', async () => {
    expect((await request('/api/notifications/web-push-key')).status).toBe(404);
  });
});
