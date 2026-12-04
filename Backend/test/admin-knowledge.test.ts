import type { Server } from 'node:http';

import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const database = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn(), rpc: vi.fn() }));
const services = vi.hoisted(() => ({ answer: vi.fn(), invalidate: vi.fn() }));

vi.mock('../src/supabase.js', () => ({
  adminSupabase: { auth: { getUser: database.getUser }, from: database.from, rpc: database.rpc },
}));
vi.mock('../src/config.js', () => ({ config: {} }));
vi.mock('../src/services/assistant.js', () => ({
  assistant: { answer: services.answer },
  knowledgeStore: { invalidate: services.invalidate },
  aiCapabilities: { generation: false, model: null },
}));

import { errorHandler } from '../src/middleware/errors.js';
import { adminKnowledgeRouter } from '../src/routes/admin-knowledge.js';

const adminId = '55555555-5555-4555-8555-555555555555';
const documentId = '66666666-6666-4666-8666-666666666666';
let role = 'super_admin';

function profileQuery() {
  const result = { data: { id: adminId, email: 'admin@neu.edu.ph', role, state: 'active', verification_status: 'verified' }, error: null };
  const query = { select: vi.fn(), eq: vi.fn(), lte: vi.fn(), or: vi.fn(), limit: vi.fn(), maybeSingle: vi.fn().mockResolvedValue(result) };
  for (const method of [query.select, query.eq, query.lte, query.or, query.limit]) method.mockReturnValue(query);
  return query;
}

const document = {
  title: 'CAS Memo 12: Advising week', category: 'advising', sourceType: 'official_memo',
  summary: 'Advising week schedule.', body: 'Advising week runs from Monday to Friday this term for all CAS programs.',
  keywords: ['advising week'], audienceRoles: ['student'], sourceNote: 'Signed by the dean',
};

describe('knowledge base management routes (mocked Supabase)', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/admin/knowledge', adminKnowledgeRouter);
    app.use(errorHandler);
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server.once('listening', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test HTTP listener unavailable.');
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
  });

  beforeEach(() => {
    vi.resetAllMocks();
    role = 'super_admin';
    database.getUser.mockResolvedValue({ data: { user: { id: adminId, email: 'admin@neu.edu.ph' } }, error: null });
    database.from.mockImplementation(() => profileQuery());
    database.rpc.mockResolvedValue({ data: { id: documentId, slug: 'cas-memo-12-advising-week', status: 'draft', version: 1 }, error: null });
    services.answer.mockResolvedValue({ status: 'answered', mode: 'extractive', answer: 'x', confidence: 0.7, knowledgeStatus: 'approved', sources: [], retrieved: [] });
  });

  const send = (method: string, path: string, body: unknown) => fetch(`${baseUrl}/api/admin/knowledge${path}`, {
    method, headers: { 'content-type': 'application/json', authorization: 'Bearer test' }, body: JSON.stringify(body),
  });

  it('creates documents through the audited database function and refreshes the index', async () => {
    const response = await send('POST', '/', document);
    expect(response.status).toBe(201);
    expect(database.rpc).toHaveBeenCalledWith('admin_save_knowledge_document', expect.objectContaining({
      p_actor_id: adminId, p_document_id: null, p_title: document.title, p_source_type: 'official_memo', p_audience: ['student'],
    }));
    expect(services.invalidate).toHaveBeenCalled();
  });

  it('updates and approves documents', async () => {
    expect((await send('PUT', `/${documentId}`, document)).status).toBe(200);
    expect((await send('POST', `/${documentId}/status`, { status: 'approved' })).status).toBe(200);
    expect(database.rpc).toHaveBeenCalledWith('admin_set_knowledge_status', { p_actor_id: adminId, p_document_id: documentId, p_status: 'approved' });
  });

  it('passes on the governance rule messages from the database', async () => {
    database.rpc.mockResolvedValue({ data: null, error: { code: '22023', message: 'A official memo document cannot be provisional' } });
    const response = await send('POST', `/${documentId}/status`, { status: 'provisional' });
    expect(response.status).toBe(400);
    expect(services.invalidate).not.toHaveBeenCalled();
  });

  it.each(['student', 'faculty', 'staff'])('is limited to super administrators (%s refused)', async current => {
    role = current;
    expect((await send('POST', '/', document)).status).toBe(403);
    expect(database.rpc).not.toHaveBeenCalled();
  });

  it('validates documents before saving', async () => {
    expect((await send('POST', '/', { ...document, body: 'Too short' })).status).toBe(400);
    expect((await send('POST', '/', { ...document, audienceRoles: [] })).status).toBe(400);
    expect(database.rpc).not.toHaveBeenCalled();
  });

  it('previews answers for a chosen audience without logging', async () => {
    const response = await send('POST', '/preview', { question: 'When is advising week?', role: 'student' });
    expect(response.status).toBe(200);
    expect(services.answer).toHaveBeenCalledWith('When is advising week?', 'student');
    expect(database.from.mock.calls.every(([table]) => table !== 'ai_query_logs')).toBe(true);
  });
});
