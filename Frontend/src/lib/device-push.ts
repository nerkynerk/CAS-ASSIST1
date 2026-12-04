import AsyncStorage from '@react-native-async-storage/async-storage';

import { randomUuid } from './ids';
import { supabase } from './supabase';
import { disableWebPush, webPushSupported } from './web-push';

/**
 * Links this device's push target to the signed-in account and unlinks it on
 * sign-out, so a shared phone or browser never keeps receiving the previous
 * person's notifications.
 */
const DEVICE_KEY_STORAGE = 'cas-assist.device-key';
let registeredToken: string | null = null;

async function deviceKey(): Promise<string> {
  const stored = await AsyncStorage.getItem(DEVICE_KEY_STORAGE);
  if (stored) return stored;
  const created = randomUuid();
  await AsyncStorage.setItem(DEVICE_KEY_STORAGE, created);
  return created;
}

export async function registerDeviceToken(token: string, platform: 'android' | 'ios') {
  const { error } = await supabase.rpc('register_device_push_token', {
    p_token: token,
    p_device_key: await deviceKey(),
    p_platform: platform,
  });
  if (error) throw error;
  registeredToken = token;
}

/** Whether notifications for the signed-in account reach this phone. */
export async function thisDeviceLinked(): Promise<boolean> {
  const { data, error } = await supabase
    .from('device_push_tokens')
    .select('id')
    .eq('device_key', await deviceKey())
    .eq('enabled', true)
    .limit(1);
  if (error) throw error;
  return (data?.length ?? 0) > 0;
}

/** Runs before sign-out while the session is still valid. Bounded so sign-out never waits on the network. */
export async function forgetPushTargets(): Promise<void> {
  const work = (async () => {
    if (webPushSupported()) await disableWebPush();
    if (registeredToken) {
      const { error } = await supabase.rpc('unregister_device_push_token', { p_token: registeredToken });
      if (error) throw error;
      registeredToken = null;
    }
  })();
  // Sign-out must always complete. If removal fails (for example offline), the
  // device stays linked until the next account signs in on it or the person
  // turns notifications off; push text is generic, never request details.
  await Promise.race([work.catch(() => undefined), new Promise(resolve => setTimeout(resolve, 3000))]);
}
