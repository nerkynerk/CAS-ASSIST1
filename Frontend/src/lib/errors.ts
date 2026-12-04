/**
 * One place that turns failures into messages people can act on (review L5).
 *
 * - Our database functions raise validation (22023), state (55000) and
 *   not-found (P0002) errors with messages written for people, so those are
 *   shown as they are.
 * - Permission errors get one consistent sentence instead of internal text.
 * - Network failures say so; nothing else claims to be a connection problem.
 * - Anything unrecognized shows the caller's fallback, never raw internals.
 */

export class ApiError extends Error {
  readonly status: number;
  /** The parsed error response, for endpoints that explain a refusal with more than a message. */
  readonly body: unknown;

  constructor(status: number, message: string, body?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

type CodedError = { code?: unknown; message?: unknown };

const READABLE_DATABASE_CODES = new Set(['22023', '55000', 'P0002']);
const NETWORK_PATTERN = /failed to fetch|network request failed|load failed|networkerror|fetch failed/i;

export const NETWORK_MESSAGE = 'CAS Assist could not reach the server. Check your connection and try again.';
export const PERMISSION_MESSAGE = 'Your account is not allowed to do this.';
export const UPDATE_REQUIRED_MESSAGE = 'This feature needs a database update that has not been applied yet. Contact the CAS Assist administrator.';

function isNetworkFailure(error: unknown): boolean {
  if (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')) return true;
  const message = error instanceof Error ? error.message : typeof error === 'object' && error && 'message' in error ? String((error as CodedError).message) : '';
  return NETWORK_PATTERN.test(message);
}

/** A sentence describing what went wrong, or `fallback` when nothing more specific is known. */
export function describeError(error: unknown, fallback: string): string {
  if (!error) return fallback;
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Your session has ended. Sign in again to continue.';
    if (error.status === 403) return error.message || PERMISSION_MESSAGE;
    if (error.status === 429) return error.message || 'Too many attempts. Wait a few minutes and try again.';
    if (error.status >= 500) return error.status === 503 && error.message ? error.message : fallback;
    return error.message || fallback;
  }
  if (isNetworkFailure(error)) return NETWORK_MESSAGE;
  if (typeof error === 'object' && 'code' in error) {
    const { code, message } = error as CodedError;
    if (code === '42501') return PERMISSION_MESSAGE;
    if (code === 'PGRST202' || code === '42883' || code === 'PGRST205' || code === '42P01') return UPDATE_REQUIRED_MESSAGE;
    if (code === '40001') return 'Someone else changed this at the same time. Refresh and try again.';
    if (typeof code === 'string' && READABLE_DATABASE_CODES.has(code) && typeof message === 'string' && message) {
      return message.endsWith('.') ? message : `${message}.`;
    }
  }
  return fallback;
}
