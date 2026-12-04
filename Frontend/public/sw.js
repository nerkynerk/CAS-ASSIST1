/*
 * CAS Assist service worker. It only displays Web Push notifications and opens
 * the page a notification links to. It does not cache pages or intercept
 * requests, so deployments are never served stale.
 */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

function readPayload(event) {
  if (!event.data) return {};
  try {
    return event.data.json();
  } catch {
    return { body: event.data.text() };
  }
}

self.addEventListener('push', event => {
  const data = readPayload(event);
  const title = typeof data.title === 'string' && data.title ? data.title : 'CAS Assist';
  const link = typeof data.link === 'string' && data.link.startsWith('/') ? data.link : '/notifications';
  event.waitUntil(self.registration.showNotification(title, {
    body: typeof data.body === 'string' ? data.body : '',
    icon: '/icons/cas-seal-192.png',
    badge: '/icons/cas-seal-192.png',
    tag: typeof data.id === 'string' ? data.id : undefined,
    data: { link },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const link = event.notification.data && typeof event.notification.data.link === 'string' ? event.notification.data.link : '/notifications';
  const url = new URL(link, self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = windows.find(client => new URL(client.url).origin === self.location.origin);
    if (open) {
      await open.focus();
      if ('navigate' in open) await open.navigate(url);
      return;
    }
    await self.clients.openWindow(url);
  })());
});
