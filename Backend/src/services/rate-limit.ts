import { adminSupabase } from '../supabase.js';

export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  resetAt: string | null;
}

/**
 * Shared fixed-window limit kept in Postgres, so every serverless instance
 * counts the same requests. If the limiter itself is unavailable the request
 * proceeds (availability first) and the caller logs it.
 */
export async function consumeRateLimit(bucket: string, subject: string, limit: number, windowSeconds: number): Promise<RateLimitDecision & { degraded: boolean }> {
  const { data, error } = await adminSupabase.rpc('consume_rate_limit', {
    p_bucket: bucket, p_subject: subject, p_limit: limit, p_window_seconds: windowSeconds,
  });
  if (error || !data || typeof data !== 'object') return { allowed: true, remaining: limit, resetAt: null, degraded: true };
  const result = data as { allowed?: unknown; remaining?: unknown; reset_at?: unknown };
  return {
    allowed: result.allowed !== false,
    remaining: typeof result.remaining === 'number' ? result.remaining : 0,
    resetAt: typeof result.reset_at === 'string' ? result.reset_at : null,
    degraded: false,
  };
}
