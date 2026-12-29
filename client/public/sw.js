const SW_VERSION = 'sr-pwa-v3';

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

// Keep fetch pass-through for PWA support without intercepting navigations or masking server/network errors as "Offline"
self.addEventListener('fetch', () => {});
