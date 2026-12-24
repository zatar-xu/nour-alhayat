const SHELL_CACHE = 'mybible-shell-v6';
const RUNTIME_CACHE = 'mybible-runtime-v6';
const BASE = self.registration.scope;
const SHELL = [new URL('./', BASE).href, new URL('./index.html', BASE).href, new URL('./manifest.json', BASE).href, new URL('./icons/icon-192.png', BASE).href, new URL('./icons/icon-512.png', BASE).href];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => ![SHELL_CACHE, RUNTIME_CACHE].includes(key)).map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const requestUrl = new URL(event.request.url);
  const isNavigation = event.request.mode === 'navigate';
  const isScript = requestUrl.pathname.includes('/_expo/static/js/');
  const isDataRequest = requestUrl.pathname.startsWith('/api/') || requestUrl.hostname.includes('coptic.io') || requestUrl.hostname.includes('ebible.org') || requestUrl.hostname.includes('lrclib.net');
  if (isNavigation) {
    event.respondWith(fetch(event.request).catch(() => caches.match(event.request).then((response) => response || caches.match(new URL('./index.html', BASE).href)).then((response) => response || caches.match(new URL('./', BASE).href)).then((response) => response || new Response('MyBible غير متاح حاليًا دون اتصال', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }))));
    return;
  }
  event.respondWith(caches.match(event.request).then((cached) => {
    if (cached && !isDataRequest && !isScript) return cached;
    return fetch(event.request).then((response) => {
      if (response.ok || response.type === 'opaque') {
        const copy = response.clone();
        void caches.open(RUNTIME_CACHE).then((cache) => cache.put(event.request, copy));
      }
      return response;
    }).catch(() => cached || Response.error());
  }));
});
