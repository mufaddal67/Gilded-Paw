// The card room's service worker: the shell stays installed, the felt works
// offline, and every deploy is fetched fresh the next time the app opens.
const VERSION = 'paw-v2'
const SHELL_CACHE = `${VERSION}-shell`
const RUNTIME_CACHE = `${VERSION}-runtime`

const SHELL = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/maskable-512.png',
]

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE)
    // One missing file should not block the install; everything else still lands.
    await Promise.all(SHELL.map((url) => cache.add(url).catch(() => {})))
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter((key) => !key.startsWith(VERSION)).map((key) => caches.delete(key)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  // Fonts and anything else off-origin are the browser's business.
  if (url.origin !== self.location.origin) return
  if (url.pathname === '/sw.js') return

  if (request.mode === 'navigate') {
    event.respondWith(pageFromNetwork(request, event))
    return
  }

  event.respondWith(assetFromCache(request, event))
})

/** Fresh page when there is a connection, the installed shell when there is not. */
async function pageFromNetwork(request, event) {
  const cache = await caches.open(SHELL_CACHE)
  try {
    const response = await fetch(request)
    // Only the room itself is the shell; the guides and policy pages are
    // separate documents and must not replace it.
    const path = new URL(request.url).pathname
    if (response && response.ok && (path === '/' || path === '/index.html')) {
      event.waitUntil(cache.put('/index.html', response.clone()))
    }
    return response
  } catch {
    return (await cache.match('/index.html'))
      ?? (await cache.match('/'))
      ?? new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } })
  }
}

/** Cached asset immediately, quietly refreshed in the background. */
async function assetFromCache(request, event) {
  const cache = await caches.open(RUNTIME_CACHE)
  const cached = await cache.match(request)

  const network = fetch(request)
    .then((response) => {
      if (response && response.ok) {
        return cache.put(request, response.clone())
          .then(() => trim(cache))
          .then(() => response)
      }
      return response
    })
    .catch(() => null)

  if (cached) {
    event.waitUntil(network)
    return cached
  }
  return (await network) ?? new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } })
}

/** Old hashed bundles pile up across deploys; keep the cache bounded. */
async function trim(cache, limit = 48) {
  const keys = await cache.keys()
  if (keys.length <= limit) return
  await Promise.all(keys.slice(0, keys.length - limit).map((key) => cache.delete(key)))
}
