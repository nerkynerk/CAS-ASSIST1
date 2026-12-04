import 'dotenv/config';
import { z } from 'zod';

const optional = <T extends z.ZodType>(schema: T) => schema.optional();

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  SUPABASE_URL: z.url().startsWith('https://'),
  SUPABASE_SECRET_KEY: z.string().min(20),
  ALLOWED_ORIGINS: z.string().min(1),
  REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(15000),

  // Answer generation (Claude). Without a key the assistant answers extractively.
  ANTHROPIC_API_KEY: optional(z.string().min(10)),
  AI_MODEL: z.string().min(3).default('claude-opus-5-5'),
  AI_EFFORT: z.enum(['low', 'medium', 'high']).default('low'),
  AI_TIMEOUT_MS: z.coerce.number().int().min(2000).max(13000).default(10000),
  /** Questions per student per 10 minutes. */
  AI_QUERY_LIMIT: z.coerce.number().int().min(1).max(500).default(20),

  // Push delivery. Web Push needs a VAPID key pair; Expo push works without a token.
  VAPID_PUBLIC_KEY: optional(z.string().min(20)),
  VAPID_PRIVATE_KEY: optional(z.string().min(20)),
  VAPID_SUBJECT: optional(z.string().regex(/^(mailto:|https:\/\/)/)),
  EXPO_ACCESS_TOKEN: optional(z.string().min(10)),

  // Student invitations. SMTP_URL is smtp:// or smtps://user:password@host:port (NEU SMTP or a provider).
  SMTP_URL: optional(z.string().regex(/^smtps?:\/\//)),
  INVITE_FROM: optional(z.string().min(3).max(200)),
  /** The student web app origin activation links point to, for example https://cas-assist.vercel.app. */
  PUBLIC_APP_URL: optional(z.url().startsWith('https://')),
  /** Stay under the email provider's daily cap; unset means no cap. */
  INVITE_DAILY_LIMIT: optional(z.coerce.number().int().min(1).max(100000)),
  /** Shared secret for scheduled delivery calls (for example pg_cron or a Vercel cron). */
  WORKER_SECRET: optional(z.string().min(32)),
}).superRefine((value, context) => {
  const groups: Array<[string, Array<keyof typeof value>]> = [
    ['web push', ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT']],
    ['invitation email', ['SMTP_URL', 'INVITE_FROM', 'PUBLIC_APP_URL']],
  ];
  for (const [name, keys] of groups) {
    const set = keys.filter(key => value[key] !== undefined);
    if (set.length && set.length !== keys.length) {
      context.addIssue({ code: 'custom', path: [keys.find(key => value[key] === undefined)!], message: `Set all ${name} variables or none` });
    }
  }
});

// Empty strings in the environment mean "not set".
const environment = Object.fromEntries(Object.entries({
  ...process.env,
  SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY,
}).filter(([, value]) => value !== undefined && value !== ''));

const parsed = schema.safeParse(environment);
if (!parsed.success) {
  const names = parsed.error.issues.map(issue => issue.path.join('.')).filter(Boolean);
  throw new Error(`Invalid server configuration: ${[...new Set(names)].join(', ')}`);
}

export const config = {
  ...parsed.data,
  allowedOrigins: parsed.data.ALLOWED_ORIGINS.split(',').map(value => value.trim()).filter(Boolean),
};
