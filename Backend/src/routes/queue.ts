import { Router } from 'express';
import { z } from 'zod';

import { allowRoles, requireAuth, requireVerifiedCas } from '../middleware/auth.js';
import { logger } from '../logger.js';
import { estimateForStudent, officeSummary, queueInputsSchema, startEstimateSnapshot } from '../services/queue-model.js';
import { adminSupabase } from '../supabase.js';
import type { AuthenticatedRequest } from '../types.js';

const log = logger.child({ component: 'queue-route' });

export const queueRouter = Router();
queueRouter.use(requireAuth, requireVerifiedCas);

/** The signed-in student's place in line and data-based estimates. */
queueRouter.get('/estimate', async (req, res) => {
  const user = (req as AuthenticatedRequest).authUser;
  if (user.role !== 'student') {
    res.status(403).json({ error: 'Queue estimates are available to students.' });
    return;
  }
  const { data, error } = await adminSupabase.rpc('get_queue_model_inputs', {
    p_student_id: user.id, p_window_days: 30, p_category: null,
  });
  if (error) throw error;
  const inputs = queueInputsSchema.parse(data);
  const estimate = estimateForStudent(inputs);
  // Keep the first start estimate this request's student sees, to measure accuracy later. Failing to
  // keep it must never stop the student from seeing the estimate.
  const snapshot = startEstimateSnapshot(inputs, estimate, user.id);
  if (snapshot) {
    const { error: snapshotError } = await adminSupabase.rpc('record_queue_estimate', snapshot);
    if (snapshotError) log.warn({ code: snapshotError.code }, 'queue estimate snapshot not recorded');
  }
  res.set('Cache-Control', 'no-store').json(estimate);
});

const analyticsQuery = z.object({
  windowDays: z.coerce.number().int().min(7).max(180).optional(),
  // Older clients send hours.
  windowHours: z.coerce.number().int().min(1).max(24 * 180).optional(),
  category: z.string().regex(/^[a-z][a-z_]{1,39}$/).optional(),
});

/** Office-wide queue analytics for staff and administrators. */
queueRouter.get('/analytics', allowRoles('staff', 'super_admin'), async (req, res) => {
  const query = analyticsQuery.parse(req.query);
  const windowDays = query.windowDays ?? (query.windowHours ? Math.max(7, Math.ceil(query.windowHours / 24)) : 30);
  const { data, error } = await adminSupabase.rpc('get_queue_model_inputs', {
    p_student_id: null, p_window_days: windowDays, p_category: query.category ?? null,
  });
  if (error) throw error;
  res.set('Cache-Control', 'no-store').json(officeSummary(queueInputsSchema.parse(data)));
});
