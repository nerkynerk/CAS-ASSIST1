import { Router, type Request, type Response } from 'express';
import type { PostgrestError } from '@supabase/supabase-js';
import { z } from 'zod';

import { logger } from '../logger.js';
import { AdminAuthorizationError, authorizeAdminAction, type AdminAction } from '../middleware/admin-authority.js';
import { allowRoles, requireAuth, requireVerifiedCas } from '../middleware/auth.js';
import { deliverRecentNotifications } from '../services/push-dispatcher.js';
import { adminSupabase } from '../supabase.js';

/**
 * Account governance for super administrators. authorizeAdminAction() applies
 * the Admin1/Admin2 rules from a fresh identity lookup; each database function
 * re-checks them and writes an append-only account_audit_events row in the
 * same transaction.
 *
 * access   make_read_only (former students), revoke_access, restore_access (Admin1)
 * approve  pending or declined registration -> verified with a role and, for students, a CAS membership (Admin1)
 * decline  pending registration -> declined with a reason the person can read
 * role     change the role of a verified account (Admin1)
 * delete   erase personal data, keep a de-identified record, remove the sign-in identity
 */
export const adminAccountsRouter = Router();
adminAccountsRouter.use(requireAuth, requireVerifiedCas, allowRoles('super_admin'));

const log = logger.child({ component: 'admin-accounts' });

// Supabase Auth accepts a duration; 100 years is effectively permanent and reversible on restore.
const PERMANENT_BAN = '876000h';
const reason = z.string().trim().min(5).max(500);
const roleAssignment = z.strictObject({
  role: z.enum(['student', 'faculty', 'staff']),
  programCode: z.string().trim().min(2).max(20).optional(),
  yearLevel: z.coerce.number().int().min(1).max(8).optional(),
  blockCode: z.string().trim().max(20).optional(),
  reason,
}).refine(value => value.role !== 'student' || (value.programCode && value.yearLevel), {
  message: 'A student needs a CAS program and year level',
  path: ['programCode'],
});

const DATABASE_STATUS: Record<string, number> = { '42501': 403, '55000': 409, P0002: 404, '22023': 400 };

function sendDatabaseError(res: Response, error: PostgrestError): boolean {
  if (error.code === 'PGRST202' || error.code === '42883') {
    res.status(503).json({ error: 'This account action is not available until the database update is applied.' });
    return true;
  }
  const status = error.code ? DATABASE_STATUS[error.code] : undefined;
  if (!status) return false;
  res.status(status).json({
    error: status === 403 ? 'This administrative action is not permitted for that account.' : error.message,
  });
  return true;
}

/** Fresh Admin1/Admin2 decision for one target, or a response already sent. */
async function authorize(req: Request, res: Response, action: AdminAction, targetId: string) {
  try {
    return await authorizeAdminAction(req, action, targetId);
  } catch (error) {
    if (error instanceof AdminAuthorizationError) {
      res.status(error.status).json({ error: error.message });
      return null;
    }
    throw error;
  }
}


const accessSchema = z.strictObject({
  action: z.enum(['make_read_only', 'revoke_access', 'restore_access']),
  reason,
});

adminAccountsRouter.post('/:id/access', async (req, res) => {
  const targetId = z.uuid().parse(req.params.id);
  const input = accessSchema.parse(req.body);
  const context = await authorize(req, res, input.action === 'restore_access' ? 'reactivate_account' : 'archive_account', targetId);
  if (!context) return;
  if (input.action === 'make_read_only' && context.target_role !== 'student') {
    res.status(409).json({ error: 'Read-only is only for former students. Revoke access for faculty, staff or administrators.' });
    return;
  }

  const { data, error } = await adminSupabase.rpc('admin_set_account_access', {
    p_actor_id: context.actor_id, p_target_id: targetId, p_action: input.action, p_reason: input.reason,
  });
  if (error) {
    if (sendDatabaseError(res, error)) return;
    throw error;
  }

  // The database change already blocks data access. The Auth ban also stops new
  // sign-ins and token refresh; issued access tokens expire on their own.
  let signIn: 'blocked' | 'allowed' | 'unchanged' | 'update_failed' = 'unchanged';
  if (input.action !== 'make_read_only') {
    const { error: banError } = await adminSupabase.auth.admin.updateUserById(targetId, {
      ban_duration: input.action === 'revoke_access' ? PERMANENT_BAN : 'none',
    });
    signIn = banError ? 'update_failed' : input.action === 'revoke_access' ? 'blocked' : 'allowed';
  }
  res.set('Cache-Control', 'no-store').json({ account: data, signIn });
});

adminAccountsRouter.post('/:id/approve', async (req, res) => {
  const targetId = z.uuid().parse(req.params.id);
  const input = roleAssignment.parse(req.body);
  const context = await authorize(req, res, 'approve_cas_access', targetId);
  if (!context) return;
  const { data, error } = await adminSupabase.rpc('admin_approve_cas_access', {
    p_actor_id: context.actor_id,
    p_target_id: targetId,
    p_role: input.role,
    p_program_code: input.programCode ?? null,
    p_year_level: input.yearLevel ?? null,
    p_block_code: input.blockCode ?? null,
    p_reason: input.reason,
  });
  if (error) {
    if (sendDatabaseError(res, error)) return;
    throw error;
  }
  await deliverRecentNotifications();
  res.set('Cache-Control', 'no-store').json({ account: data });
});

adminAccountsRouter.post('/:id/decline', async (req, res) => {
  const targetId = z.uuid().parse(req.params.id);
  const input = z.strictObject({ reason }).parse(req.body);
  const context = await authorize(req, res, 'decline_registration', targetId);
  if (!context) return;
  const { data, error } = await adminSupabase.rpc('admin_decline_registration', {
    p_actor_id: context.actor_id, p_target_id: targetId, p_reason: input.reason,
  });
  if (error) {
    if (sendDatabaseError(res, error)) return;
    throw error;
  }
  res.set('Cache-Control', 'no-store').json({ account: data });
});

adminAccountsRouter.post('/:id/role', async (req, res) => {
  const targetId = z.uuid().parse(req.params.id);
  const input = roleAssignment.parse(req.body);
  const context = await authorize(req, res, 'change_role', targetId);
  if (!context) return;
  const { data, error } = await adminSupabase.rpc('admin_change_account_role', {
    p_actor_id: context.actor_id,
    p_target_id: targetId,
    p_role: input.role,
    p_program_code: input.programCode ?? null,
    p_year_level: input.yearLevel ?? null,
    p_block_code: input.blockCode ?? null,
    p_reason: input.reason,
  });
  if (error) {
    if (sendDatabaseError(res, error)) return;
    throw error;
  }
  await deliverRecentNotifications();
  res.set('Cache-Control', 'no-store').json({ account: data });
});

const deleteSchema = z.strictObject({ reason, confirmEmail: z.string().trim().max(320) });

adminAccountsRouter.delete('/:id', async (req, res) => {
  const targetId = z.uuid().parse(req.params.id);
  const input = deleteSchema.parse(req.body);
  const context = await authorize(req, res, 'delete_account', targetId);
  if (!context) return;

  const { data: target, error: readError } = await adminSupabase
    .from('users_account_registry').select('email, deleted_at').eq('id', targetId).maybeSingle();
  if (readError) throw readError;
  if (!target) {
    res.status(404).json({ error: 'The account was not found.' });
    return;
  }
  if (!target.deleted_at && input.confirmEmail.toLowerCase() !== String(target.email).toLowerCase()) {
    res.status(400).json({ error: 'Type the account email exactly to confirm the deletion.' });
    return;
  }

  // 1) Erase personal data and block all access in one audited transaction.
  const { data, error } = await adminSupabase.rpc('admin_delete_account', {
    p_actor_id: context.actor_id, p_target_id: targetId, p_reason: input.reason,
  });
  if (error) {
    if (sendDatabaseError(res, error)) return;
    throw error;
  }
  // 2) Remove the sign-in identity. Repeating the request retries this step safely.
  const { error: authError } = await adminSupabase.auth.admin.deleteUser(targetId);
  const identityRemoved = !authError || authError.status === 404;
  if (!identityRemoved) log.error({ errorStatus: authError?.status }, 'account erased but sign-in identity removal failed');
  res.set('Cache-Control', 'no-store').json({ account: data, identityRemoved });
});
