// The arcade's service worker: it lets the arcade be installed, open at once on
// a repeat visit, and be played offline. Every daily runs entirely in the
// browser, so all a game needs is its files, and those are kept here.
//
// What it does with a request depends on how that file is named:
//
//   A page              Network first, so an online visitor always gets the
//                       latest. If the network's gone, or says nothing for three
//                       seconds (full bars, no internet), the copy kept here.
//   A stamped file      `?v=<hash>` names its exact contents (scripts/stamp.mjs),
//                       so the copy here can't be out of date: no request at all.
//   Icons, fonts, art   The copy here at once, and a fresh one fetched behind
//                       it for next time. They never have to match the code.
//   Anything else       Network first, like a page.
//
// Old and new code never mix. A page is only kept once every file it names is
// here too, each checked against its own stamp; until then the older copy, whole,
// stays. So whichever page comes out of here, the files it asks for match it.
//
// Only this site's own files are touched: never the hi-score board, and never
// what another site on the same address keeps.
//
// If this worker ever has to go, deleting the file isn't enough: browsers carry
// on with the one they have. Put an older version back (its caches are its own),
// or swap in one that deletes the caches below and calls registration.unregister().
const CACHE = 'sketch-arcade-2'
const OURS = /^sketch-arcade-/
const SCOPE = self.registration.scope
const PATIENCE = 3000 // how long a page may take before the kept copy is shown
const STAMP = /\?v=([0-9a-f]{10})$/
const ASSET = /\.(?:svg|png|ico|woff2|webmanifest)$/
const LOOSE = { ignoreVary: true }
const HALF_DAY = 12 * 3600e3
// On your own machine files change without being stamped, so ask for them anyway.
const DEV = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(self.location.hostname)

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Pages are asked for while the worker is still waking up.
      await self.registration.navigationPreload?.enable().catch(() => {})
      for (const name of await caches.keys()) {
        if (name === CACHE || !OURS.test(name)) continue
        await moveIn(name).catch(() => {})
        await caches.delete(name)
      }
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET' || !req.url.startsWith(SCOPE) || req.headers.has('range')) return
  const url = new URL(req.url)
  if (req.mode === 'navigate') event.respondWith(page(event, url))
  else if (STAMP.test(url.search)) event.respondWith(stamped(event, url.href))
  else if (ASSET.test(url.pathname)) event.respondWith(asset(event, url.href))
  else event.respondWith(other(event, url.href))
})

// Every page, once loaded, hands over the names of the files it used. The first
// visit loads before this worker is in charge, so this is how it's kept at all.
self.addEventListener('message', (event) => {
  const names = event.data?.keep
  if (!Array.isArray(names)) return
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      for (const name of names.slice(0, 200)) {
        try {
          const url = new URL(name)
          url.hash = ''
          if (!url.href.startsWith(SCOPE)) continue
          // The first start from the home screen, before this worker saw to pages.
          if (url.search === '?app') await note('installed')
          if (STAMP.test(url.search)) await need(url.href)
          else if (/(\/|\.html)$/.test(url.pathname)) await keepPage(keyOf(url), null)
          else if (!(await cache.match(url.href, LOOSE))) await put(url.href, await fetch(url.href))
        } catch {
          /* skip it */
        }
      }
      // Let the game that was just opened settle before fetching anything else.
      await sleep(4000)
      await fetchLost()
      await lookAhead()
    })().catch(() => {}),
  )
})

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms))
const good = (res) => res.ok && res.type === 'basic'
const isPage = (res) => good(res) && !res.redirected && /^text\/html/.test(res.headers.get('Content-Type') || '')

// A page goes by its address alone, whatever ?query it was opened with.
const keyOf = (url) => url.origin + url.pathname.replace(/\/index\.html$/, '/')

// The copy kept here, if there is one. A browser's storage can break or stop
// answering, and that must never stand between an online visitor and a page.
const look = (name) => Promise.race([caches.open(CACHE).then((cache) => cache.match(name, LOOSE)), sleep(PATIENCE)]).catch(() => {})

async function put(name, res) {
  if (good(res)) await (await caches.open(CACHE)).put(name, res)
}

// ---------- answering requests ----------

async function page(event, url) {
  const key = keyOf(url)
  const fresh = (async () => (await event.preloadResponse) || fetch(event.request))()
  // Kept behind the scenes, even when the visitor's already been shown the old
  // copy, so a slow network still brings the new version for next time.
  event.waitUntil(fresh.then((res) => isPage(res) && keepPage(key, res.clone())).catch(() => {}))
  // The home-screen icon opens ./?app (see the manifest).
  if (url.search === '?app') event.waitUntil(note('installed'))

  const old = await look(key)
  try {
    const res = await (old ? Promise.race([fresh, sleep(PATIENCE)]) : fresh)
    return old && (!res || res.status >= 500) ? old : res
  } catch {
    return old || offline(key)
  }
}

async function stamped(event, href) {
  const hit = await look(href)
  if (hit && !DEV) return hit
  const file = bring(href, event.request)
  event.waitUntil(file.kept)
  try {
    return (await file.res).clone()
  } catch (err) {
    if (hit) return hit
    throw err
  }
}

async function asset(event, href) {
  const fresh = fetch(event.request)
  event.waitUntil(fresh.then((res) => put(href, res.clone())).catch(() => {}))
  return (await look(href)) || fresh
}

async function other(event, href) {
  const fresh = fetch(event.request)
  event.waitUntil(fresh.then((res) => put(href, res.clone())).catch(() => {}))
  const old = await look(href)
  if (!old) return fresh
  return Promise.race([fresh, sleep(PATIENCE).then(() => old)]).catch(() => old)
}

// ---------- keeping files ----------

// Stamped files on their way. A page and the worker often want the same one at
// the same moment; it's only fetched once. (One that's been hanging for a while
// is left behind, so a reload after a dropped connection starts afresh.)
const coming = new Map()

function bring(href, req = href) {
  const already = coming.get(href)
  if (already && Date.now() - already.since < 5000) return already
  const res = fetch(req)
  const kept = res
    .then(async (r) => {
      const copy = r.clone()
      // GitHub Pages ignores the ?v=, so just after a deploy an old name can
      // answer with new contents. The stamp says whether this is the real one.
      if (!good(r) || (await stampOf(await r.clone().arrayBuffer())) !== href.match(STAMP)[1]) return false
      await put(href, copy)
      return true
    })
    .catch(() => false)
    .finally(() => coming.get(href) === file && coming.delete(href))
  const file = { res, kept, since: Date.now() }
  coming.set(href, file)
  return file
}

async function stampOf(bytes) {
  const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(sum.slice(0, 5), (b) => b.toString(16).padStart(2, '0')).join('')
}

// True once a stamped file is here.
async function need(href) {
  return !!(await (await caches.open(CACHE)).match(href, LOOSE)) || bring(href).kept
}

// The stamped files a page names, and its icons and pictures.
const namesIn = (text, re, base) => [...new Set([...text.matchAll(re)].map((m) => new URL(m[1], base).href))]
const filesOf = (html, base) => namesIn(html, /"([^"\s]+\?v=[0-9a-f]{10})"/g, base)
const artOf = (html, base) => namesIn(html, /(?:href|src)="([^":]+\.(?:svg|png|ico|webmanifest))"/g, base)
const fontsOf = (css, base) => namesIn(css, /url\(['"]?([^'":)]+\.woff2)['"]?\)/g, base)

// Files that pages being kept have named, so a clear-out leaves them alone.
const named = new Set()

// Keeps a page, but only whole: every file it names first, then the page. Pass
// `null` to have it fetched here if it isn't kept yet; `gently` takes the files
// one by one, out of the way of whatever the visitor is doing.
async function keepPage(key, res, gently = false) {
  const cache = await caches.open(CACHE)
  if (!res) {
    if (await cache.match(key, LOOSE)) return true
    res = await fetch(key)
  }
  if (!isPage(res)) return false
  const html = await res.clone().text()
  const files = filesOf(html, key)
  for (const f of files) named.add(f)
  if (gently) {
    for (const f of files) if (!(await need(f))) return false
  } else if (!(await Promise.all(files.map(need))).every(Boolean)) return false
  await cache.put(key, res)
  // The page works without these, so a missing one doesn't matter.
  const extras = artOf(html, key)
  for (const f of files) if (/\.css\?/.test(f)) extras.push(...fontsOf(await (await cache.match(f, LOOSE)).text(), f))
  for (const f of new Set(extras)) if (!(await cache.match(f, LOOSE))) await fetch(f).then((r) => put(f, r)).catch(() => {})
  return true
}

const pagesIn = async (cache) => (await cache.keys()).map((r) => r.url).filter((u) => /(\/|\.html)$/.test(new URL(u).pathname))

// Clears out stamped files that no kept page names any more.
async function clearOut() {
  const cache = await caches.open(CACHE)
  const wanted = new Set()
  for (const key of await pagesIn(cache)) for (const f of filesOf(await (await cache.match(key, LOOSE)).text(), key)) wanted.add(f)
  for (const { url } of await cache.keys()) if (STAMP.test(url) && !wanted.has(url) && !named.has(url)) await cache.delete(url, LOOSE)
}

// Takes over whole pages from an older version of this worker's cache, so an
// update never costs anyone the games they could play offline. Nothing here
// waits for the network: requests are held up until it's done. The first worker
// threw out the old copy of a file as soon as a new one came by, so by the time
// this runs most of its pages aren't whole; those are listed for fetchLost.
async function moveIn(name) {
  const from = await caches.open(name)
  const to = await caches.open(CACHE)
  const lost = []
  pages: for (const old of await pagesIn(from)) {
    const key = keyOf(new URL(old))
    const res = await from.match(old, LOOSE)
    const html = await res.clone().text()
    const files = []
    for (const f of filesOf(html, key)) {
      const copy = await from.match(f, LOOSE)
      if (!copy || (await stampOf(await copy.clone().arrayBuffer())) !== f.match(STAMP)[1]) {
        lost.push(key)
        continue pages
      }
      files.push([f, copy])
    }
    for (const [f, copy] of files) await to.put(f, copy)
    await to.put(key, res)
  }
  for (const { url } of await from.keys()) if (ASSET.test(new URL(url).pathname)) await to.put(url, await from.match(url, LOOSE))
  if (lost.length) await to.put(LOST, new Response(JSON.stringify(lost)))
}

// Gets the pages an update couldn't bring along afresh, whatever the line: they
// were on this device already, and somebody may be counting on them. Cut short,
// it tries again at the next page.
const LOST = SCOPE + '.note/lost'
async function fetchLost() {
  const cache = await caches.open(CACHE)
  const list = await (await cache.match(LOST))?.json()
  if (!list || navigator.connection?.saveData) return
  const still = []
  for (const key of list) {
    if (await cache.match(key, LOOSE)) continue
    const res = await fetch(key)
    if (res.status !== 404 && !(await keepPage(key, res, true))) still.push(key)
  }
  if (still.length) await cache.put(LOST, new Response(JSON.stringify(still)))
  else await cache.delete(LOST)
}

// ---------- fetching the rest of the arcade ----------

// Small facts the worker remembers between naps, kept as tiny made-up files.
const note = async (what) => (await caches.open(CACHE)).put(SCOPE + '.note/' + what, new Response(String(Date.now())))
const noted = async (what) => Number(await (await (await caches.open(CACHE)).match(SCOPE + '.note/' + what))?.text()) || 0

// The whole arcade is about half a megabyte, less than one photo. Still, that's
// only spent where it's cheap: not with Data Saver on, not on mobile data, not
// on a slow line. Browsers that don't say (Safari, Firefox) fetch it only for
// the installed app, whose owner has asked to have the arcade to hand.
async function mayLookAhead() {
  const c = navigator.connection
  if (!c) return !!(await noted('installed'))
  return !c.saveData && c.type !== 'cellular' && (!c.effectiveType || c.effectiveType === '4g')
}

// The games the arcade floor links to, from its own list of links.
const gamesOf = (html, base) => namesIn(html, /href="((?:\.\/)?games\/[a-z0-9-]+\/)"/g, base)

// Twice a day at most: tidy up, then fetch the floor and every game that's new
// or changed, one file at a time. Cut short, it carries on at the next page.
async function lookAhead() {
  if (Date.now() - (await noted('tidied')) > HALF_DAY) {
    await clearOut() // first: with the storage full, there's no room for the note
    await note('tidied')
  }
  if (Date.now() - (await noted('ahead')) < HALF_DAY || !(await mayLookAhead())) return
  const cache = await caches.open(CACHE)
  if (!(await keepPage(SCOPE, await fetch(SCOPE, { priority: 'low' }), true))) return
  let all = true
  for (const key of gamesOf(await (await cache.match(SCOPE, LOOSE)).text(), SCOPE)) all = (await keepPage(key, await fetch(key, { priority: 'low' }), true)) && all
  if (all) await note('ahead')
}

// ---------- the offline page ----------

const plain = (s) => s.replace(/[&<>"]/g, (c) => '&#' + c.charCodeAt(0) + ';')

const font = (file, extra = '') => `@font-face{font-family:'Pixelify Sans';font-weight:600;font-display:swap;src:url(${plain(SCOPE)}assets/fonts/${file}.woff2) format('woff2');${extra}}`

// A machine that isn't on this device yet can't start offline, so it points at
// the ones that are.
async function offline(key) {
  const cache = await caches.open(CACHE)
  const has = new Map()
  for (const k of await pagesIn(cache)) has.set(k, ((await (await cache.match(k, LOOSE)).text()).match(/<title>([^<·]+)/) || [])[1]?.trim())
  if (has.has(key + '/')) return Response.redirect(key + '/')
  const link = (k, text, cls = '') => `<a${cls} href="${plain(k)}">${text}</a>`
  const games = [...has].filter(([k, title]) => k !== SCOPE && title)
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#0c0716"><title>Offline · Sketch Arcade</title>
<style>${font('pixelify-sans-latin-600-normal')}${font('arcade-caps-600', 'unicode-range:U+0025,U+0042-0043,U+0045-0048,U+0053-0054,U+005A,U+0065-0066')}:root{color-scheme:dark}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0c0716;color:#eef0f6;font:600 18px/1.5 'Pixelify Sans',system-ui,sans-serif;text-align:center;padding:24px;box-sizing:border-box}h1{color:#ff4fa3;font-size:28px;margin:0 0 8px}p{color:#d2cde6;max-width:28em;margin:0 auto 18px}ul{list-style:none;margin:0 auto 22px;padding:0;max-width:30em;display:flex;flex-wrap:wrap;gap:10px;justify-content:center}a{display:inline-block;padding:9px 16px;color:#7cf5c4;text-decoration:none;box-shadow:inset 0 0 0 3px #3a2f5a}a.home{padding:12px 22px;background:#7cf5c4;color:#07060d;box-shadow:none}a:hover,a:focus-visible{outline:3px solid #ffd24a;outline-offset:2px}</style></head>
<body><main><h1>You’re offline</h1><p>This machine isn’t on this device yet, so it can’t start without a connection.${games.length ? ' These ones are:' : ''}</p>${games.length ? '<ul>' + games.map(([k, title]) => `<li>${link(k, plain(title))}</li>`).join('') + '</ul>' : ''}${has.has(SCOPE) ? link(SCOPE, 'Back to the arcade', ' class="home"') : ''}</main></body></html>`
  return new Response(html, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } })
}
