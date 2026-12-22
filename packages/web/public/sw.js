const CACHE_NAME = 'voicecall-shell-v2';
const SHELL_ASSETS = ['/', '/manifest.json', '/icon-192.png', '/icon-512.png'];
const DEFAULT_SIGNALING_URL = 'https://voicecall-signaling.detox01-01.workers.dev';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .catch(() => {}),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

// Network-first for navigation/static shell; never cache API or WebSocket traffic
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api') || url.pathname.startsWith('/ws')) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => {});
        }
        return response;
      })
      .catch(() => caches.match(request).then((cached) => cached || caches.match('/'))),
  );
});

// Single clean incoming-call push notification (never loops or spams)
self.addEventListener('push', (event) => {
  event.waitUntil(
    (async () => {
      let title = 'Incoming VoiceCall';
      let body = 'Someone is trying to reach you. Tap to open VoiceCall.';
      let tag = 'voicecall-incoming';

      try {
        const sub = await self.registration.pushManager.getSubscription();
        if (sub?.endpoint) {
          const res = await fetch(
            `${DEFAULT_SIGNALING_URL}/api/push/pending?endpoint=${encodeURIComponent(sub.endpoint)}`,
          );
          if (res.ok) {
            const data = await res.json();
            if (data?.ok && data.call) {
              const name = data.call.fromName || data.call.fromPhone || 'Someone';
              const phone = data.call.fromPhone || '';
              title = data.call.isConference ? `Conference invite from ${name}` : `Call from ${name}`;
              body = phone
                ? `${phone} tried calling you. Tap to open VoiceCall.`
                : 'Tap to open VoiceCall and call back.';
              tag = `voicecall-${data.call.callId || 'incoming'}`;
            }
          }
        }
      } catch {
        // Fallback title/body already set above
      }

      await self.registration.showNotification(title, {
        body,
        icon: '/icon-192.png',
        badge: '/icon-192.png',
        tag,
        renotify: false,
        requireInteraction: true,
        vibrate: [250, 150, 250],
        data: { url: '/' },
      });
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    }),
  );
});
