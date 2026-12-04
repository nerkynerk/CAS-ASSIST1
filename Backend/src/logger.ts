import { pino } from 'pino';

/**
 * One structured logger for request logs and services. Log identifiers,
 * routes, status codes and error types only: never request bodies, tokens,
 * questions or personal data.
 */
export const logger = pino({
  name: 'cas-assist-api',
  level: process.env.NODE_ENV === 'test' ? 'silent' : 'info',
  redact: { paths: ['req.headers.authorization', 'req.headers.cookie'], remove: true },
});
