import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import { Platform } from 'react-native';

import { registerDeviceToken, thisDeviceLinked } from './device-push';

/**
 * Notifications in the installed phone app. A phone is told about something only when it allows
 * notifications and its push token is linked to the signed-in account, so both are reported.
 */
export type PhonePushState = 'unsupported' | 'off' | 'blocked' | 'not_linked' | 'on';

export function phonePushSupported(): boolean {
  return Platform.OS !== 'web'
    && Device.isDevice
    && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;
}

export async function phonePushState(): Promise<PhonePushState> {
  if (!phonePushSupported()) return 'unsupported';
  const Notifications = await import('expo-notifications');
  const permission = await Notifications.getPermissionsAsync();
  if (!permission.granted) return permission.canAskAgain ? 'off' : 'blocked';
  return (await thisDeviceLinked()) ? 'on' : 'not_linked';
}

/** Asks for permission when needed, then links this phone to the signed-in account. */
export async function enablePhonePush(): Promise<void> {
  const Notifications = await import('expo-notifications');
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('cas-assist', {
      name: 'CAS Assist',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#2B66E4',
    });
  }
  const existing = await Notifications.getPermissionsAsync();
  const granted = existing.granted || (await Notifications.requestPermissionsAsync()).granted;
  if (!granted) return;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) throw new Error('This build has no Expo project for notifications.');
  const token = await Notifications.getExpoPushTokenAsync({ projectId });
  await registerDeviceToken(token.data, Platform.OS === 'ios' ? 'ios' : 'android');
}
