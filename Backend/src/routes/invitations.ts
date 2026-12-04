import { timingSafeEqual } from 'node:crypto';

import { Router, type Request, type Response } from 'express';
import { z } from 'zod';

import { config } from '../config.js';
import { logger } from '../logger.js';
import {
  deliverInvitations,
  hashInvitationToken,
  INVITATION_TOKEN_PATTERN,
  invitationDeliveryConfigured,
} from '../services/invitations.js';
import { consumeRateLimit } from '../services/rate-limit.js';
import { adminSupabase } from '../supabase.js';

/**
 * Invitation activation for students who have no session yet (section 12).
 * The emailed link proves control of the institutional mailbox. Accepting
 * creates the sign-in identity with the student's own password, or links an
 * account the student already has, and grants no access: Admin1 approves next.
 * Both endpoints are rate limited per address; tokens are 256-bit random, so
 * guessing is impractical, and responses never reveal whether an email exists.
 */
export const invitationsRouter = Router();

const log = logger.child({ component: 'invitations-route' });
const token = z.string().regex(INVITATION_TOKEN_PATTERN, 'This invitation link is incomplete.');
const STATE_STATUS: Record<string, number> = { invalid: 404, expired: 410, revoked: 410, used: 409 };

interface InspectResult {
  state: 'valid' | 'invalid' | 'expired' | 'revoked' | 'used';
  existing_account_id?: string | null;
  student?: Record<string, unknown>;
  expires_at?: string;
}

async function limited(req: Request, res: Response, bucket: string, limit: number): Promise<boolean> {
  const decision = await consumeRateLimit(bucket, req.ip ?? 'unknown', limit, 600);
  if (decision.degraded) log.warn({ bucket }, 'rate limiter unavailable');
  if (decision.allowed) return false;
  res.status(429).json({ error: 'Too many attempts. Wait a few minutes and try again.' });
  return true;
}

async function inspect(hash: string): Promise<InspectResult> {
  const { data, error } = await adminSupabase.rpc('invitation_inspect', { p_token_hash: hash });
  if (error) throw error;
  return data as InspectResult;
}

function sendClosed(res: Response, state: InspectResult['state']) {
  res.status(STATE_STATUS[state] ?? 404).json({ state });
}

invitationsRouter.post('/inspect', async (req, res) => {
  if (await limited(req, res, 'invitation_inspect', 30)) return;
  const input = z.strictObject({ token }).parse(req.body);
  const result = await inspect(hashInvitationToken(input.token));
  if (result.state !== 'valid') { sendClosed(res, result.state); return; }
  res.set('Cache-Control', 'no-store').json({
    state: 'valid',
    hasAccount: Boolean(result.existing_account_id),
    expiresAt: result.expires_at,
    student: result.student,
  });
});

/** Same rule as the app: 8 to 72 characters with letters and numbers (72 is the hashing limit). */
const password = z.string().min(8, 'Use at least 8 characters.').max(72, 'Use 72 characters or fewer.')
  .refine(value => /[A-Za-z]/.test(value) && /\d/.test(value), 'Use both letters and numbers.');

const acceptSchema = z.strictObject({
  token,
  password: password.optional(),
  displayName: z.string().trim().max(120).optional(),
});

invitationsRouter.post('/accept', async (req, res) => {
  if (await limited(req, res, 'invitation_accept', 10)) return;
  const input = acceptSchema.parse(req.body);
  const hash = hashInvitationToken(input.token);
  const invitation = await inspect(hash);
  if (invitation.state !== 'valid') { sendClosed(res, invitation.state); return; }

  let accountId = invitation.existing_account_id ?? null;
  let existingAccount = Boolean(accountId);
  if (!accountId) {
    if (!input.password) {
      res.status(400).json({ error: 'Choose a password for your account.' });
      return;
    }
    const email = String(invitation.student?.email ?? '');
    const { data, error } = await adminSupabase.auth.admin.createUser({
      email,
      password: input.password,
      // Opening the emailed link is the mailbox verification.
      email_confirm: true,
      user_metadata: { display_name: input.displayName || undefined },
    });
    if (error) {
      if (error.code === 'weak_password') {
        res.status(400).json({ error: 'Choose a stronger password.' });
        return;
      }
      // Created a moment ago by a parallel request: link that account, never overwrite its password.
      const retry = await inspect(hash);
      if (retry.state !== 'valid' || !retry.existing_account_id) {
        log.warn({ errorStatus: error.status, errorCode: error.code }, 'activation account creation failed');
        res.status(503).json({ error: 'Your account could not be created. Try again in a moment.' });
        return;
      }
      accountId = retry.existing_account_id;
      existingAccount = true;
    } else {
      accountId = data.user.id;
    }
  }

  const { error } = await adminSupabase.rpc('invitation_accept', {
    p_token_hash: hash, p_account_id: accountId, p_display_name: input.displayName ?? null,
  });
  if (error) {
    if (error.code === '55000' || error.code === '42501') {
      res.status(409).json({ error: error.message });
      return;
    }
    throw error;
  }
  res.set('Cache-Control', 'no-store').json({ state: 'accepted', existingAccount });
});

/**
 * Scheduled delivery (for example pg_cron with pg_net, or a Vercel cron): sends
 * queued invitations without an administrator keeping the portal open.
 */
export const invitationWorkerRouter = Router();

function workerAuthorized(req: Request): boolean {
  const expected = config.WORKER_SECRET;
  const supplied = req.header('x-worker-secret') ?? '';
  if (!expected || supplied.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(supplied), Buffer.from(expected));
}

invitationWorkerRouter.post('/invitations', async (req, res) => {
  if (!workerAuthorized(req)) { res.status(401).json({ error: 'Not authorized.' }); return; }
  if (!invitationDeliveryConfigured) { res.status(503).json({ error: 'Invitation email is not set up.' }); return; }
  res.set('Cache-Control', 'no-store').json(await deliverInvitations(50));
});
