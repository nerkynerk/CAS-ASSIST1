import { apiGet } from './api';
import { supabase } from './supabase';

/**
 * Browser notifications through Web Push (review H6). The service worker in
 * public/sw.js displays them; the backend sends them with its VAPID key.
 */
export type WebPushState = 'unsupported' | 'blocked' | 'off' | 'on';

export class PushPermissionError extends Error {
  constructor() {
    super('Notifications are blocked for this site. Allow them in your browser settings, then try again.');
    this.name = 'PushPermissionError';
  }
}

export function webPushSupported(): boolean {
  return process.env.EXPO_OS === 'web'
    && typeof window !== 'undefined'
    && 'serviceWorker' in navigator
    && 'PushManager' in window
    && 'Notification' in window;
}

function keyBytes(base64Url: string): Uint8Array<ArrayBuffer> {
  const base64 = (base64Url + '='.repeat((4 - (base64Url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  return bytes;
}

function sameKey(current: ArrayBuffer | null | undefined, expected: Uint8Array): boolean {
  if (!current) return false;
  const actual = new Uint8Array(current);
  return actual.length === expected.length && actual.every((byte, index) => byte === expected[index]);
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration('/');
  return (await registration?.pushManager.getSubscription()) ?? null;
}

export async function webPushState(): Promise<WebPushState> {
  if (!webPushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  return (await currentSubscription()) ? 'on' : 'off';
}

/** Subscribes this browser and links it to the signed-in account. */
export async function enableWebPush(): Promise<void> {
  const { publicKey } = await apiGet<{ publicKey: string }>('/api/notifications/web-push-key');
  if ((await Notification.requestPermission()) !== 'granted') throw new PushPermissionError();
  const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  await navigator.serviceWorker.ready;
  const serverKey = keyBytes(publicKey);
  let subscription = await registration.pushManager.getSubscription();
  // A subscription made with an earlier server key can no longer receive messages.
  if (subscription && !sameKey(subscription.options.applicationServerKey, serverKey)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: serverKey });
  const json = subscription.toJSON();
  const { error } = await supabase.rpc('register_web_push_subscription', {
    p_endpoint: json.endpoint,
    p_p256dh: json.keys?.p256dh,
    p_auth: json.keys?.auth,
    p_user_agent: navigator.userAgent.slice(0, 300),
  });
  if (error) throw error;
}

/** Stops notifications to this browser for the signed-in account. */
export async function disableWebPush(): Promise<void> {
  const subscription = await currentSubscription();
  if (!subscription) return;
  const { error } = await supabase.rpc('unregister_web_push_subscription', { p_endpoint: subscription.endpoint });
  await subscription.unsubscribe();
  if (error) throw error;
}
