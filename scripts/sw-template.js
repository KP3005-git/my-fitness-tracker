const scope = self.registration.scope;
const prefix = 'mft-shell:' + scope + ':';
const shell = prefix + '__VERSION__';
const demos = 'mft-demos:' + scope;
const files = /* SHELL_FILES */ [];
const absolute = (path) => new URL(path, scope).href;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(shell)
      .then((cache) => cache.addAll(files.map((path) => new Request(absolute(path), { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith(prefix) && name !== shell) await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || !req.url.startsWith(scope)) return;
  const relative = new URL(req.url).pathname.slice(new URL(scope).pathname.length);
  // Committed weekly templates are available offline on days with no cached dated workout.
  if (relative.startsWith('data/') && !relative.startsWith('data/weekly/')) return;
  const appPage =
    req.mode === 'navigate' && (relative.endsWith('.html') || !relative.split('/').at(-1).includes('.'));
  if (appPage || files.includes(relative)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(shell);
        const hit = await cache.match(appPage ? absolute('index.html') : req, { ignoreSearch: true });
        if (!hit) return fetch(req);
        const range = req.headers.get('Range');
        if (!range || !relative.startsWith('assets/motivation/')) return hit;
        const match = /^bytes=(\d*)-(\d*)$/.exec(range);
        if (!match || (!match[1] && !match[2])) return hit;
        const blob = await hit.blob();
        const start = match[1] ? Number(match[1]) : Math.max(0, blob.size - Number(match[2]));
        const end = match[1] && match[2] ? Math.min(Number(match[2]), blob.size - 1) : blob.size - 1;
        if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + blob.size } });
        return new Response(blob.slice(start, end + 1), {
          status: 206,
          headers: {
            'Accept-Ranges': 'bytes',
            'Content-Range': 'bytes ' + start + '-' + end + '/' + blob.size,
            'Content-Length': String(end - start + 1),
            'Content-Type': blob.type,
          },
        });
      })(),
    );
  } else if (/^demos\/.*\.(gif|webp|png|jpe?g|avif)$/i.test(relative)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(demos);
        const hit = await cache.match(req);
        if (hit) return hit;
        const response = await fetch(req);
        if (response.ok && response.headers.get('Content-Type')?.startsWith('image/'))
          await cache.put(req, response.clone());
        return response;
      })(),
    );
  }
});
