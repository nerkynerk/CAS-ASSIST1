import { createHash, randomBytes } from 'node:crypto';

import nodemailer, { type Transporter } from 'nodemailer';

import { config } from '../config.js';
import { logger } from '../logger.js';
import { adminSupabase } from '../supabase.js';

/**
 * Student invitation delivery (specification section 11). Invitations wait in
 * student_invitations; each run claims a few, creates a fresh activation token
 * per invitation, emails the link and records the outcome. Only the token's
 * SHA-256 is stored and the token itself is never logged, so a database or log
 * reader cannot activate an account. The link carries the token in the URL
 * fragment, which browsers do not send to servers or put in referrers.
 */

const log = logger.child({ component: 'invitations' });

export const invitationDeliveryConfigured = Boolean(config.SMTP_URL && config.INVITE_FROM && config.PUBLIC_APP_URL);

export function hashInvitationToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function createInvitationToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashInvitationToken(token) };
}

/** Tokens are 32 random bytes in base64url: 43 characters. Anything else is rejected before hashing. */
export const INVITATION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function activationLink(token: string): string {
  return `${config.PUBLIC_APP_URL!.replace(/\/+$/, '')}/activate#token=${token}`;
}

export interface InvitationEmail { to: string; firstName: string; link: string }

export interface InvitationSender {
  send(message: InvitationEmail): Promise<void>;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]!));
}

export function renderInvitation({ firstName, link }: Omit<InvitationEmail, 'to'>) {
  const subject = 'Activate your CAS Assist account';
  const text = [
    `Hello ${firstName},`,
    '',
    'You are on the College of Arts and Sciences student roster provided by the Registrar, so you can now activate your CAS Assist account.',
    '',
    `Activate your account: ${link}`,
    '',
    'The link works once and expires in 7 days. You will choose your own password; the CAS office will never ask for it.',
    'After you activate, the CAS office confirms your details before you can use CAS Assist.',
    '',
    'If you did not expect this email, you can ignore it.',
    '',
    'CAS Assist, College of Arts and Sciences, New Era University',
  ].join('\n');
  const html = `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;color:#102a43;line-height:1.5">
<p>Hello ${escapeHtml(firstName)},</p>
<p>You are on the College of Arts and Sciences student roster provided by the Registrar, so you can now activate your CAS Assist account.</p>
<p><a href="${escapeHtml(link)}" style="display:inline-block;background:#0f2b37;color:#ffffff;padding:12px 20px;border-radius:8px;text-decoration:none">Activate your account</a></p>
<p>The link works once and expires in 7 days. You will choose your own password; the CAS office will never ask for it.
After you activate, the CAS office confirms your details before you can use CAS Assist.</p>
<p>If you did not expect this email, you can ignore it.</p>
<p style="color:#52606d;font-size:13px">CAS Assist, College of Arts and Sciences, New Era University</p>
</body></html>`;
  return { subject, text, html };
}

let transporter: Transporter | null = null;

export const smtpSender: InvitationSender = {
  async send(message) {
    transporter ??= nodemailer.createTransport(config.SMTP_URL!);
    const content = renderInvitation(message);
    await transporter.sendMail({ from: config.INVITE_FROM, to: message.to, ...content });
  },
};

export interface DeliverySummary { claimed: number; sent: number; failed: number; superseded: number }

interface ClaimedInvitation { id: string; email: string; first_name: string; last_name: string }

/** Safe failure text: provider status words only, never addresses or tokens. */
function safeError(error: unknown): string {
  const response = (error as { responseCode?: unknown; code?: unknown }) ?? {};
  const parts = [response.code, response.responseCode].filter(part => typeof part === 'string' || typeof part === 'number');
  return parts.length ? `Email not accepted (${parts.join(' ')})` : 'Email not accepted';
}

export async function deliverInvitations(limit: number, sender: InvitationSender = smtpSender): Promise<DeliverySummary> {
  const summary: DeliverySummary = { claimed: 0, sent: 0, failed: 0, superseded: 0 };
  const { data, error } = await adminSupabase.rpc('registry_claim_invitations', {
    p_limit: limit,
    p_daily_limit: config.INVITE_DAILY_LIMIT ?? null,
  });
  if (error) throw error;
  const claimed = (data ?? []) as ClaimedInvitation[];
  summary.claimed = claimed.length;

  for (const invitation of claimed) {
    const { token, hash } = createInvitationToken();
    let failure: string | null = null;
    try {
      await sender.send({ to: invitation.email, firstName: invitation.first_name, link: activationLink(token) });
    } catch (sendError) {
      failure = safeError(sendError);
    }
    const { data: outcome, error: recordError } = await adminSupabase.rpc('registry_record_invitation_delivery', {
      p_invitation_id: invitation.id,
      p_token_hash: failure ? null : hash,
      p_error: failure,
    });
    if (recordError) {
      // The row stays "sending" and is reclaimed later with a new token.
      log.warn({ invitationId: invitation.id }, 'invitation outcome not recorded');
      continue;
    }
    if (outcome === 'superseded') summary.superseded += 1;
    else if (failure) summary.failed += 1;
    else summary.sent += 1;
  }
  if (summary.claimed) log.info(summary, 'invitation delivery run');
  return summary;
}
