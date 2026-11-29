// Kicko service worker — push notifications ONLY.
// Deliberately no fetch handler and no caching: the site always loads
// fresh from the network, so a deploy can never get stuck behind an old
// cached copy (the "unexpected behavior" Expo's PWA guide warns about).
// Payload shape comes from backend/src/services/push.service.ts (PushPayload).

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'Kicko', body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'Kicko';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
      tag: data.tag || undefined,
      renotify: Boolean(data.tag),
      data: { link: data.link || '/player' },
    }),
  );
});

// Tap → focus an open Kicko tab/app and go to the link, or open a new one.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.link || '/player', self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of windows) {
        if (new URL(client.url).origin === self.location.origin && 'focus' in client) {
          await client.focus();
          if ('navigate' in client) return client.navigate(url);
          return;
        }
      }
      return self.clients.openWindow(url);
    })(),
  );
});
