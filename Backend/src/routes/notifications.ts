import { Router } from 'express';

import { config } from '../config.js';
import { logger } from '../logger.js';
import { requireAuth, requireVerifiedCas } from '../middleware/auth.js';
import { dispatchPendingNotifications, webPushEnabled } from '../services/push-dispatcher.js';
import { consumeRateLimit } from '../services/rate-limit.js';
import type { AuthenticatedRequest } from '../types.js';

/**
 * Device notifications. Inbox entries are created by the database whenever
 * something happens; clients that just caused a change ask the backend to
 * deliver pending notifications to devices right away.
 */
export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

const log = logger.child({ component: 'notifications-route' });

/** Public VAPID key a browser needs to subscribe to Web Push. */
notificationsRouter.get('/web-push-key', (_req, res) => {
  if (!webPushEnabled) {
    res.status(404).json({ error: 'Device notifications are not set up yet.' });
    return;
  }
  res.set('Cache-Control', 'public, max-age=3600').json({ publicKey: config.VAPID_PUBLIC_KEY });
});

notificationsRouter.post('/dispatch', requireVerifiedCas, async (req, res) => {
  const user = (req as AuthenticatedRequest).authUser;
  const limit = await consumeRateLimit('push_dispatch', user.id, 30, 60);
  if (!limit.allowed) {
    res.status(429).json({ error: 'Too many delivery requests. Notifications are still in your inbox.' });
    return;
  }
  const summary = await dispatchPendingNotifications(50);
  if (summary.failed) log.warn(summary, 'some push deliveries failed');
  res.set('Cache-Control', 'no-store').json(summary);
});
