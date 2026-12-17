/* lets the installed app open quickly. Only the screens are kept; nothing from /api ever is */
const CACHE = 'dst-screens-1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', ev =>
  ev.waitUntil(
    caches
      .keys()
      .then(all => Promise.all(all.filter(k => k.startsWith('dst-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  )
);
const keep = async (request, answer) => {
  if (answer.ok) (await caches.open(CACHE)).put(request, answer.clone());
  return answer;
};
self.addEventListener('fetch', ev => {
  const { request } = ev,
    url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api')) return;
  // the page itself: newest first, the kept one only without a connection
  if (request.mode === 'navigate')
    ev.respondWith(
      fetch(request)
        .then(r => keep('/', r))
        .catch(async () => (await caches.match('/')) || Response.error())
    );
  // these files get a new name whenever they change, so a kept one is always right
  else if (url.pathname.startsWith('/assets/')) ev.respondWith(caches.match(request).then(hit => hit || fetch(request).then(r => keep(request, r))));
});
