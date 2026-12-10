/* PDF Reader service worker: makes the app installable and lets it start offline.
   - App files (index.html, manifest, icons): network first, cached copy when offline.
   - Libraries from cdn.jsdelivr.net (pinned versions, so they never change): cache first.
   KEEP the CDN list below in sync with the library URLs used in index.html.
   To publish an update, change VERSION so old caches are replaced. */
const VERSION = 'v5';
const SHELL_CACHE = 'pdfr-shell-' + VERSION;
const CDN_CACHE = 'pdfr-cdn-' + VERSION;
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];
const CDN = 'https://cdn.jsdelivr.net/npm/';
const PRECACHE_CDN = [
  CDN + 'pdfjs-dist@3.11.174/build/pdf.min.js',
  CDN + 'pdfjs-dist@3.11.174/build/pdf.worker.min.js',
  CDN + 'pdf-lib@1.17.1/dist/pdf-lib.min.js',
  CDN + 'jszip@3.10.1/dist/jszip.min.js',
  CDN + 'docx@8.5.0/build/index.js',
  CDN + 'mammoth@1.8.0/mammoth.browser.min.js',
  CDN + 'tesseract.js@5.1.1/dist/tesseract.min.js'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    await (await caches.open(SHELL_CACHE)).addAll(SHELL);
    const cdn = await caches.open(CDN_CACHE);
    // best effort: a failed library download must not block installation
    await Promise.allSettled(PRECACHE_CDN.map(async url => {
      const res = await fetch(new Request(url, { mode: 'no-cors' }));
      await cdn.put(url, res);
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keep = [SHELL_CACHE, CDN_CACHE];
    for (const k of await caches.keys()) if (k.startsWith('pdfr-') && !keep.includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) event.respondWith(networkFirst(req));
  else if (url.origin === 'https://cdn.jsdelivr.net') event.respondWith(cacheFirst(req));
  // anything else is not touched
});

async function networkFirst(req) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    if (req.mode === 'navigate') { const page = await cache.match('index.html'); if (page) return page; }
    return Response.error();
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(CDN_CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
  return res;
}
