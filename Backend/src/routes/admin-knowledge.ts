import { Router, type Request, type Response } from 'express';
import type { PostgrestError } from '@supabase/supabase-js';
import { z } from 'zod';

import { allowRoles, requireAuth, requireVerifiedCas } from '../middleware/auth.js';
import { assistant, knowledgeStore } from '../services/assistant.js';
import { adminSupabase } from '../supabase.js';
import { authUserOf } from '../types.js';

/**
 * Knowledge base management for super administrators. Writes go through
 * service-role database functions that record the acting administrator in
 * the version history and audit log and enforce the status rules.
 */
export const adminKnowledgeRouter = Router();
adminKnowledgeRouter.use(requireAuth, requireVerifiedCas, allowRoles('super_admin'));

const roles = z.enum(['student', 'faculty', 'staff', 'super_admin']);
const documentSchema = z.strictObject({
  slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(80).optional(),
  title: z.string().trim().min(3).max(160),
  category: z.string().regex(/^[a-z][a-z_]{1,39}$/),
  sourceType: z.enum(['provisional_reference', 'official_handbook', 'official_memo', 'office_procedure', 'app_guide']),
  summary: z.string().trim().max(400).default(''),
  body: z.string().trim().min(40).max(40000),
  keywords: z.array(z.string().trim().min(1).max(60)).max(80).default([]),
  audienceRoles: z.array(roles).min(1),
  sourceNote: z.string().trim().max(400).optional(),
});

const DATABASE_ERRORS: Record<string, number> = { '42501': 403, '22023': 400, P0002: 404, '23505': 409, '23514': 400 };

function sendDatabaseError(res: Response, error: PostgrestError): boolean {
  const status = error.code ? DATABASE_ERRORS[error.code] : undefined;
  if (!status) return false;
  res.status(status).json({ error: status === 409 ? 'Another document already uses that slug.' : error.message });
  return true;
}

async function save(req: Request, res: Response, documentId: string | null) {
  const user = authUserOf(req);
  const input = documentSchema.parse(req.body);
  const { data, error } = await adminSupabase.rpc('admin_save_knowledge_document', {
    p_actor_id: user.id,
    p_document_id: documentId,
    p_slug: input.slug ?? null,
    p_title: input.title,
    p_category: input.category,
    p_source_type: input.sourceType,
    p_summary: input.summary,
    p_body: input.body,
    p_keywords: input.keywords,
    p_audience: input.audienceRoles,
    p_source_note: input.sourceNote ?? null,
  });
  if (error) {
    if (sendDatabaseError(res, error)) return;
    throw error;
  }
  knowledgeStore.invalidate();
  res.status(documentId ? 200 : 201).set('Cache-Control', 'no-store').json(data);
}

adminKnowledgeRouter.post('/', (req, res) => save(req, res, null));

adminKnowledgeRouter.put('/:id', (req, res) => save(req, res, z.uuid().parse(req.params.id)));

adminKnowledgeRouter.post('/:id/status', async (req, res) => {
  const user = authUserOf(req);
  const documentId = z.uuid().parse(req.params.id);
  const { status } = z.strictObject({ status: z.enum(['draft', 'provisional', 'approved', 'archived']) }).parse(req.body);
  const { data, error } = await adminSupabase.rpc('admin_set_knowledge_status', {
    p_actor_id: user.id, p_document_id: documentId, p_status: status,
  });
  if (error) {
    if (sendDatabaseError(res, error)) return;
    throw error;
  }
  knowledgeStore.invalidate();
  res.set('Cache-Control', 'no-store').json(data);
});

/** Try a question against the current knowledge base as a chosen audience. Not logged. */
adminKnowledgeRouter.post('/preview', async (req, res) => {
  const input = z.strictObject({ question: z.string().trim().min(3).max(1000), role: roles.default('student') }).parse(req.body);
  const result = await assistant.answer(input.question, input.role);
  res.set('Cache-Control', 'no-store').json({
    status: result.status,
    mode: result.mode,
    answer: result.answer,
    confidence: result.confidence,
    knowledgeStatus: result.knowledgeStatus,
    sources: result.sources.map(source => ({
      title: source.title, section: source.section, sourceType: source.sourceType, status: source.status, version: source.version,
    })),
  });
});
