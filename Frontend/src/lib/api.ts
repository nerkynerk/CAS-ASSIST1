import { ApiError } from './errors';
import { supabase } from './supabase';

function resolveApiBase(value: string | undefined): string | undefined {
  if (!value || value === 'disabled') return undefined;
  try {
    const url = new URL(value, typeof window === 'undefined' ? undefined : window.location?.origin);
    if (url.protocol !== 'https:' && !(__DEV__ && url.protocol === 'http:')) return undefined;
    if (process.env.EXPO_OS === 'android' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1')) {
      url.hostname = '10.0.2.2';
    }
    return url.href.replace(/\/+$/, '');
  } catch {
    return undefined;
  }
}

const BASE = resolveApiBase(process.env.EXPO_PUBLIC_API_URL?.trim());
const REQUEST_TIMEOUT_MS = 15_000;

/** Whether the CAS Assist API (AI assistant, queue estimates, account administration, push) is configured. */
export const apiConfigured = Boolean(BASE);

async function getToken(): Promise<string | null> {
  const { data: { session } } = await supabase.auth.getSession();
  return session?.access_token ?? null;
}

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

export async function apiRequest<T = unknown>(method: Method, path: string, body?: unknown): Promise<T> {
  if (!BASE) throw new ApiError(503, 'This service is not configured for this build of CAS Assist.');

  const token = await getToken();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    const message = typeof (payload as { error?: unknown }).error === 'string' ? (payload as { error: string }).error : '';
    throw new ApiError(response.status, message, payload);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export const apiGet = <T = unknown>(path: string) => apiRequest<T>('GET', path);
export const apiPost = <T = unknown>(path: string, body: unknown) => apiRequest<T>('POST', path, body);
export const apiPut = <T = unknown>(path: string, body: unknown) => apiRequest<T>('PUT', path, body);
export const apiDelete = <T = unknown>(path: string, body?: unknown) => apiRequest<T>('DELETE', path, body);

/**
 * Saves a file the API returns (CSV template, error report). Downloads need the
 * session token, so a plain link cannot be used. Web only: administration runs
 * in the web portal.
 */
export async function apiDownload(path: string, fileName: string): Promise<void> {
  if (!BASE) throw new ApiError(503, 'This service is not configured for this build of CAS Assist.');
  if (process.env.EXPO_OS !== 'web') throw new ApiError(400, 'Open the web portal to download files.');
  const token = await getToken();
  const response = await fetch(`${BASE}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    const message = typeof (payload as { error?: unknown }).error === 'string' ? (payload as { error: string }).error : '';
    throw new ApiError(response.status, message);
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
