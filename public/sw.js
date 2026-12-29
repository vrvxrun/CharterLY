/* Chapterly v2 Service Worker — App Shell Offline Support + Strict API/Media Exclusions */
const CACHE_VERSION = 'chapterly-shell-v2';
const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-192x192.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
];

const NEVER_CACHE_HOSTS = [
  'youtube.com',
  'www.youtube.com',
  'www.youtube-nocookie.com',
  'googlevideo.com',
  'firestore.googleapis.com',
  'identitytoolkit.googleapis.com',
  'securetoken.googleapis.com',
  'firebaseinstallations.googleapis.com',
  'firebase.googleapis.com',
  'googleapis.com',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) =>
        Promise.allSettled(
          SHELL_ASSETS.map((asset) =>
            fetch(asset, { cache: 'reload' }).then((resp) => {
              if (resp && resp.ok && resp.status === 200) {
                return cache.put(asset, resp);
              }
              return undefined;
            })
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

function shouldBypassCache(url) {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return true;
  if (url.pathname.startsWith('/api/')) return true;
  const host = url.hostname.toLowerCase();
  return NEVER_CACHE_HOSTS.some((blocked) => host === blocked || host.endsWith('.' + blocked));
}

function isStaticAsset(url) {
  return (
    url.origin === self.location.origin &&
    /\.(js|mjs|css|svg|png|jpg|jpeg|webp|ico|woff|woff2|json)$/i.test(url.pathname)
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Strictly network-only for API routes, Firebase/Firestore, and YouTube video streams
  if (shouldBypassCache(url)) {
    return;
  }

  // Navigation requests (HTML app shell): Network-first, fall back to cached index.html
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((resp) => {
          if (resp && resp.ok && resp.status === 200 && url.origin === self.location.origin) {
            const clone = resp.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put('/index.html', clone)).catch(() => {});
          }
          return resp;
        })
        .catch(() => caches.match('/index.html').then((cached) => cached || caches.match('/')))
    );
    return;
  }

  // Same-origin static assets: Cache-first with safe background refresh (never cache failures)
  if (isStaticAsset(url)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((resp) => {
            if (resp && resp.ok && resp.status === 200) {
              const clone = resp.clone();
              caches.open(CACHE_VERSION).then((cache) => cache.put(request, clone)).catch(() => {});
            }
            return resp;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    );
    return;
  }

  // Google Fonts CSS/files: Stale-while-revalidate safely (only HTTP 200)
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(
      caches.match(request).then((cached) => {
        const fetchPromise = fetch(request)
          .then((resp) => {
            if (resp && resp.ok && resp.status === 200) {
              const clone = resp.clone();
              caches.open(CACHE_VERSION).then((cache) => cache.put(request, clone)).catch(() => {});
            }
            return resp;
          })
          .catch(() => cached);
        return cached || fetchPromise;
      })
    );
  }
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
