import { sendNotification, WebPushError } from 'web-push';
import { z } from 'zod';

import { config } from '../config.js';
import { logger } from '../logger.js';
import { adminSupabase } from '../supabase.js';

/**
 * Sends queued inbox notifications to people's devices: Web Push for the
 * installed web app and browsers, Expo push for the native apps. The inbox
 * row exists regardless; this only adds device delivery, records every
 * attempt, and disables subscriptions that the push service says are gone.
 */
const claimedSchema = z.array(z.object({
  id: z.string(),
  user_id: z.string(),
  kind: z.string(),
  title: z.string(),
  body: z.string(),
  link: z.string().nullable(),
  web_push: z.array(z.object({ id: z.string(), endpoint: z.string(), p256dh: z.string(), auth: z.string() })),
  expo: z.array(z.object({ id: z.string(), token: z.string() })),
}));

type Delivery = {
  channel: 'web_push' | 'expo';
  target_id: string;
  status: 'sent' | 'failed';
  provider_id?: string;
  error_code?: string;
  disable?: boolean;
};

const log = logger.child({ component: 'push' });
const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
/** The Android channel the app creates at sign-in (use-push-notifications.ts) and names as the default in app.json. */
export const ANDROID_CHANNEL_ID = 'cas-assist';

export const webPushEnabled = Boolean(config.VAPID_PUBLIC_KEY && config.VAPID_PRIVATE_KEY && config.VAPID_SUBJECT);

export interface DispatchSummary {
  processed: number;
  sent: number;
  failed: number;
  skipped: number;
}

export async function dispatchPendingNotifications(limit = 50): Promise<DispatchSummary> {
  const { data, error } = await adminSupabase.rpc('claim_push_notifications', { p_limit: limit });
  if (error) throw error;
  const batch = claimedSchema.parse(data ?? []);
  const summary: DispatchSummary = { processed: batch.length, sent: 0, failed: 0, skipped: 0 };

  for (const notification of batch) {
    const payload = { title: notification.title, body: notification.body, link: notification.link ?? '/notifications', id: notification.id };
    const deliveries: Delivery[] = [];
    if (webPushEnabled) {
      for (const subscription of notification.web_push) deliveries.push(await sendWebPush(subscription, payload));
    }
    if (notification.expo.length) deliveries.push(...await sendExpo(notification.expo, payload));

    const { error: completeError } = await adminSupabase.rpc('complete_push_notification', {
      p_id: notification.id, p_deliveries: deliveries,
    });
    if (completeError) log.error({ errorCode: completeError.code }, 'could not record push delivery');
    if (!deliveries.length) summary.skipped += 1;
    else if (deliveries.some(delivery => delivery.status === 'sent')) summary.sent += 1;
    else summary.failed += 1;
  }
  return summary;
}

async function sendWebPush(
  subscription: { id: string; endpoint: string; p256dh: string; auth: string },
  payload: Record<string, string>,
): Promise<Delivery> {
  try {
    const result = await sendNotification(
      { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
      JSON.stringify(payload),
      {
        TTL: 86_400,
        urgency: 'normal',
        timeout: 5000,
        vapidDetails: { subject: config.VAPID_SUBJECT!, publicKey: config.VAPID_PUBLIC_KEY!, privateKey: config.VAPID_PRIVATE_KEY! },
      },
    );
    return { channel: 'web_push', target_id: subscription.id, status: 'sent', provider_id: String(result.statusCode) };
  } catch (error) {
    const statusCode = error instanceof WebPushError ? error.statusCode : undefined;
    return {
      channel: 'web_push',
      target_id: subscription.id,
      status: 'failed',
      error_code: statusCode ? String(statusCode) : 'network',
      // 404 and 410 mean the browser subscription no longer exists.
      disable: statusCode === 404 || statusCode === 410,
    };
  }
}

const expoResponseSchema = z.object({
  data: z.array(z.object({
    status: z.enum(['ok', 'error']),
    id: z.string().optional(),
    details: z.object({ error: z.string().optional() }).optional(),
  })),
});

async function sendExpo(tokens: Array<{ id: string; token: string }>, payload: Record<string, string>): Promise<Delivery[]> {
  try {
    const response = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        ...(config.EXPO_ACCESS_TOKEN ? { authorization: `Bearer ${config.EXPO_ACCESS_TOKEN}` } : {}),
      },
      // High priority and the app's own channel make Android show the notice as a banner with sound;
      // without a channel it lands silently in the system's default one.
      body: JSON.stringify(tokens.map(target => ({
        to: target.token,
        title: payload.title,
        body: payload.body,
        sound: 'default',
        priority: 'high',
        channelId: ANDROID_CHANNEL_ID,
        data: { link: payload.link, id: payload.id },
      }))),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(`Expo push responded ${response.status}`);
    const tickets = expoResponseSchema.parse(await response.json()).data;
    return tokens.map((target, index) => {
      const ticket = tickets[index];
      if (ticket?.status === 'ok') return { channel: 'expo', target_id: target.id, status: 'sent', provider_id: ticket.id };
      const code = ticket?.details?.error ?? 'unknown';
      return { channel: 'expo', target_id: target.id, status: 'failed', error_code: code, disable: code === 'DeviceNotRegistered' };
    });
  } catch {
    return tokens.map(target => ({ channel: 'expo' as const, target_id: target.id, status: 'failed' as const, error_code: 'network' }));
  }
}

/**
 * Delivers the notices an action just created, without letting delivery fail or
 * delay the action: bounded in time, and anything left stays pending for the next run.
 */
export async function deliverRecentNotifications(limit = 20, timeoutMs = 4000): Promise<void> {
  try {
    await Promise.race([dispatchPendingNotifications(limit), new Promise(resolve => setTimeout(resolve, timeoutMs))]);
  } catch (error) {
    log.warn({ errorType: error instanceof Error ? error.name : 'unknown' }, 'notification delivery deferred');
  }
}
