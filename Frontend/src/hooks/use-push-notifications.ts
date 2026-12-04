import { useRouter, type Href } from 'expo-router';
import { useEffect } from 'react';

import { enablePhonePush, phonePushSupported } from '@/lib/phone-push';

/**
 * Native push (review H6): asks for permission, links this phone's Expo push
 * token to the signed-in account and opens the page a notification points to.
 * Web browsers use Web Push instead, which people turn on in Profile.
 */
export function usePushNotifications(userId: string | undefined) {
  const router = useRouter();

  useEffect(() => {
    if (!userId || !phonePushSupported()) return;

    let cancelled = false;
    let responseSubscription: { remove: () => void } | undefined;

    const openLink = (data: unknown) => {
      const link = data && typeof data === 'object' && 'link' in data ? (data as { link?: unknown }).link : undefined;
      if (typeof link === 'string' && link.startsWith('/')) router.push(link as Href);
    };

    void (async () => {
      try {
        const Notifications = await import('expo-notifications');
        if (cancelled) return;

        Notifications.setNotificationHandler({
          handleNotification: async () => ({
            shouldShowBanner: true,
            shouldShowList: true,
            shouldPlaySound: true,
            shouldSetBadge: true,
          }),
        });

        responseSubscription = Notifications.addNotificationResponseReceivedListener(response => {
          openLink(response.notification.request.content.data);
        });
        const opening = await Notifications.getLastNotificationResponseAsync();
        if (opening && !cancelled) openLink(opening.notification.request.content.data);
        if (!cancelled) await enablePhonePush();
      } catch (error) {
        // Push is an addition to the inbox, which works without it. Profile shows whether this phone
        // is connected and lets the person try again.
        if (__DEV__) {
          console.warn('Push notifications are unavailable on this device.', {
            name: error instanceof Error ? error.name : 'UnknownError',
          });
        }
      }
    })();

    return () => {
      cancelled = true;
      responseSubscription?.remove();
    };
  }, [router, userId]);
}
