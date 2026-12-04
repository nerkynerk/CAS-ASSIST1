import { Router } from 'express';
import { z } from 'zod';

import { config } from '../config.js';
import { logger } from '../logger.js';
import { allowRoles, requireAuth, requireVerifiedCas } from '../middleware/auth.js';
import { excerpt } from '../rag/assistant.js';
import type { AssistantAnswer } from '../rag/types.js';
import { aiCapabilities, assistant } from '../services/assistant.js';
import { classifyInquiry } from '../services/inquiry-classifier.js';
import { consumeRateLimit } from '../services/rate-limit.js';
import { adminSupabase } from '../supabase.js';
import type { AuthenticatedRequest } from '../types.js';

/**
 * CAS Assist assistant. Students ask questions (super administrators may too,
 * to test the knowledge base). Faculty and staff use the knowledge base
 * through Management, following the research access matrix.
 */
export const aiRouter = Router();
aiRouter.use(requireAuth, requireVerifiedCas);

const log = logger.child({ component: 'ai-route' });

const OUTCOME = {
  answered: 'answered',
  insufficient: 'low_confidence',
  out_of_scope: 'out_of_scope',
  decision_request: 'decision_request',
} as const satisfies Record<AssistantAnswer['status'], string>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

aiRouter.get('/capabilities', (_req, res) => {
  res.set('Cache-Control', 'no-store').json(aiCapabilities);
});

const classificationSchema = z.strictObject({ text: z.string().trim().min(3).max(800) });

aiRouter.post('/classify', allowRoles('student'), (req, res) => {
  const { text } = classificationSchema.parse(req.body);
  res.set('Cache-Control', 'no-store').json(classifyInquiry(text));
});

const querySchema = z.strictObject({
  query: z.string().trim().min(3).max(1000),
  history: z.array(z.strictObject({
    role: z.enum(['student', 'assistant']),
    text: z.string().trim().min(1).max(2000),
  })).max(6).default([]),
});

aiRouter.post('/query', allowRoles('student', 'super_admin'), async (req, res) => {
  const user = (req as AuthenticatedRequest).authUser;
  const input = querySchema.parse(req.body);

  const limit = await consumeRateLimit('ai_query', user.id, config.AI_QUERY_LIMIT, 600);
  if (limit.degraded) log.warn('AI rate limiter unavailable; request allowed');
  if (!limit.allowed) {
    res.status(429).json({ error: 'You have asked many questions in a short time. Try again in a few minutes, or ask CAS staff.' });
    return;
  }

  const started = Date.now();
  const result = await assistant.answer(input.query, user.role, input.history);
  const sourceIds = [...new Set(result.sources.map(source => source.documentId).filter(id => UUID.test(id)))];

  const { data: logRow, error } = await adminSupabase
    .from('ai_query_logs')
    .insert({
      student_id: user.id,
      query_text: input.query,
      category: result.sources[0]?.category ?? 'general_inquiry',
      answer_text: result.answer,
      source_ids: sourceIds,
      confidence: Number(result.confidence.toFixed(3)),
      outcome: OUTCOME[result.status],
      answer_mode: result.mode,
      model: result.model,
      latency_ms: Date.now() - started,
      knowledge_status: result.knowledgeStatus,
      retrieval: { cited: result.sources.map(source => source.chunkId), retrieved: result.retrieved },
    })
    .select('id')
    .single();
  if (error) throw error;

  res.set('Cache-Control', 'no-store').json({
    queryId: logRow.id,
    status: result.status,
    mode: result.mode,
    answer: result.answer,
    confidence: result.confidence,
    knowledgeStatus: result.knowledgeStatus,
    sources: result.sources.map(source => ({
      title: source.title,
      section: source.section,
      sourceType: source.sourceType,
      status: source.status,
      version: source.version,
      approvedAt: source.approvedAt,
    })),
    canGiveFeedback: result.status === 'answered',
  });
});

aiRouter.post('/feedback', allowRoles('student', 'super_admin'), async (req, res) => {
  const user = (req as AuthenticatedRequest).authUser;
  const input = z.strictObject({ queryId: z.uuid(), resolved: z.boolean() }).parse(req.body);
  const { data, error } = await adminSupabase.rpc('record_ai_feedback', {
    p_user_id: user.id,
    p_query_id: input.queryId,
    p_resolved: input.resolved,
  });
  if (error) {
    if (error.code === 'P0002') {
      res.status(404).json({ error: 'That answer was not found.' });
      return;
    }
    throw error;
  }
  res.set('Cache-Control', 'no-store').json(data);
});

const escalateSchema = z.strictObject({
  queryId: z.uuid(),
  category: z.string().trim().regex(/^[a-z][a-z_]{1,39}$/),
  details: z.string().trim().max(3000).default(''),
});

/** Paper module 13: the question and the assistant's reply travel with the request. */
aiRouter.post('/escalate', allowRoles('student'), async (req, res) => {
  const user = (req as AuthenticatedRequest).authUser;
  const input = escalateSchema.parse(req.body);

  const { data: queryLog, error: readError } = await adminSupabase
    .from('ai_query_logs')
    .select('id, query_text, answer_text')
    .eq('id', input.queryId)
    .eq('student_id', user.id)
    .maybeSingle();
  if (readError) throw readError;
  if (!queryLog) {
    res.status(404).json({ error: 'That question was not found.' });
    return;
  }

  const description = [
    'Question asked in CAS Assist:',
    excerpt(String(queryLog.query_text), 1000),
    '',
    'What the assistant replied:',
    excerpt(String(queryLog.answer_text ?? ''), 1200),
    '',
    'Details added by the student:',
    input.details || '(none)',
  ].join('\n').slice(0, 5000);

  const { data, error } = await adminSupabase.rpc('escalate_ai_query_to_ticket', {
    p_student_id: user.id,
    p_query_id: input.queryId,
    p_category: input.category,
    p_justification: description,
  });
  if (error) {
    const known: Record<string, number> = { '22023': 400, '42501': 403, P0002: 404 };
    const status = error.code ? known[error.code] : undefined;
    if (status) {
      res.status(status).json({ error: error.message });
      return;
    }
    throw error;
  }
  res.status(201).set('Cache-Control', 'no-store').json(data);
});
