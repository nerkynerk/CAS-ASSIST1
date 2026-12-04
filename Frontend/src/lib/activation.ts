import { apiPost } from './api';
import { ApiError } from './errors';

/**
 * Student invitation activation (specification section 12). The emailed link is
 * https://<app>/activate#token=…; the token lives in the URL fragment so it is
 * never sent to a server in a page request. It is read once and removed from
 * the address bar.
 */

export const ACTIVATION_PATH = '/activate';
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export type ActivationLink = { kind: 'token'; token: string } | { kind: 'incomplete' } | null;

export function takeActivationLink(): ActivationLink {
  if (process.env.EXPO_OS !== 'web' || typeof window === 'undefined') return null;
  if (window.location.pathname.replace(/\/+$/, '') !== ACTIVATION_PATH) return null;
  const token = new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '';
  window.history.replaceState(null, '', ACTIVATION_PATH);
  return TOKEN_PATTERN.test(token) ? { kind: 'token', token } : { kind: 'incomplete' };
}

export interface InvitedStudent {
  first_name: string;
  middle_name: string | null;
  last_name: string;
  student_number: string;
  email: string;
  program_code: string | null;
  program_name: string | null;
  year_level: number | null;
  block_code: string | null;
  term: string | null;
}

export type InvitationState =
  | { state: 'valid'; hasAccount: boolean; expiresAt: string; student: InvitedStudent }
  | { state: 'invalid' | 'expired' | 'revoked' | 'used' };

function closedState(error: unknown): InvitationState | null {
  if (!(error instanceof ApiError)) return null;
  const state = (error.body as { state?: unknown } | undefined)?.state;
  return state === 'invalid' || state === 'expired' || state === 'revoked' || state === 'used' ? { state } : null;
}

export async function inspectInvitation(token: string): Promise<InvitationState> {
  try {
    return await apiPost<InvitationState>('/api/invitations/inspect', { token });
  } catch (error) {
    const closed = closedState(error);
    if (closed) return closed;
    throw error;
  }
}

export type AcceptResult = { state: 'accepted'; existingAccount: boolean } | Exclude<InvitationState, { state: 'valid' }>;

export async function acceptInvitation(input: { token: string; password?: string; displayName?: string }): Promise<AcceptResult> {
  try {
    return await apiPost<{ state: 'accepted'; existingAccount: boolean }>('/api/invitations/accept', input);
  } catch (error) {
    const closed = closedState(error);
    if (closed && closed.state !== 'valid') return closed;
    throw error;
  }
}
