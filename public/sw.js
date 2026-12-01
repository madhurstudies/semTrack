// Network first, cache as the offline fallback. All data lives in localStorage, so a cached app shell is enough
// to use semTrack offline. Signing out clears the cache.
const CACHE = 'semtrack-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', e => {
  const { request } = e, url = new URL(request.url);
  if (url.origin !== location.origin) return; // fonts etc.: browser default
  if (url.pathname === '/api/logout') { e.waitUntil(caches.delete(CACHE)); return; }
  if (request.method !== 'GET' || url.pathname.startsWith('/api/')) return;
  e.respondWith(fetch(request).then(res => {
    // never cache the login page served in place of an app page (expired session)
    if (res.ok && !(res.redirected && !new URL(res.url).pathname.startsWith('/app'))) {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(request, copy));
    }
    return res;
  }).catch(() => caches.match(request, { ignoreSearch: url.pathname.endsWith('.html') || url.pathname.endsWith('/') })
    .then(r => r ?? Response.error())));
});
