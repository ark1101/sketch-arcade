// The arcade's service worker: it lets the games be installed and played
// offline. Every daily runs entirely in the browser, so once a game has been
// played, its files are kept here.
//
// It always asks the network first and only falls back to its copy when the
// network fails, so online visitors always get the latest version (the page
// stamps take care of browser caching; see scripts/stamp.mjs). Only this
// site's own files are kept: the hi-score board is never touched.
const CACHE = 'sketch-arcade-1'

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name)
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin || req.headers.has('range')) return
  event.respondWith(fromNetwork(event, req))
})

// A page that loaded before this worker took over hands over the files it
// used, so it works offline from the very first visit.
self.addEventListener('message', (event) => {
  const urls = event.data?.keep
  if (!Array.isArray(urls)) return
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      for (const u of urls.slice(0, 200)) {
        try {
          const url = new URL(u)
          if (url.origin !== self.location.origin || (await cache.match(url.href))) continue
          const res = await fetch(url.href)
          if (res.ok && res.type === 'basic') await keep(new Request(url.href), res)
        } catch {
          /* skip it */
        }
      }
    })(),
  )
})

async function fromNetwork(event, req) {
  try {
    const res = await fetch(req)
    if (res.ok && res.type === 'basic') event.waitUntil(keep(req, res.clone()))
    return res
  } catch (err) {
    const cache = await caches.open(CACHE)
    const hit = await cache.match(req)
    if (hit) return hit
    // A stamped file whose stamp changed while offline: any copy will do.
    const near = await cache.match(req, { ignoreSearch: true })
    if (near) return near
    if (req.mode === 'navigate') return offlinePage()
    throw err
  }
}

// Keeps the newest copy of each file, dropping older stamps of the same file.
async function keep(req, res) {
  const cache = await caches.open(CACHE)
  const url = new URL(req.url)
  if (url.search)
    for (const old of await cache.keys()) {
      const o = new URL(old.url)
      if (o.pathname === url.pathname && o.search !== url.search) await cache.delete(old)
    }
  await cache.put(req, res)
}

// A machine that hasn't been played on this device yet can't start offline.
function offlinePage() {
  const home = new URL('./', self.location).href
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline · Sketch Arcade</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0c0716;color:#eef0f6;font:600 18px/1.5 system-ui,sans-serif;text-align:center;padding:24px;box-sizing:border-box}h1{color:#ff4fa3;font-size:26px}p{color:#d2cde6;max-width:28em}a{display:inline-block;margin-top:8px;padding:12px 22px;background:#7cf5c4;color:#07060d;text-decoration:none}</style></head>
<body><main><h1>You're offline</h1><p>This machine hasn't been played on this device yet, so it can't start without a connection. The games you've played before still work.</p><a href="${home}">Back to the arcade</a></main></body></html>`
  return new Response(html, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } })
}
