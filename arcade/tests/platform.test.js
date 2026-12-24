// The parts around the games: the service worker's rules (sw.js), the install
// manifest, the missing-page page, and each page's own description of itself.
// How they behave in a browser is checked by scripts/offline-smoke.mjs and
// scripts/smoke.mjs; this catches a list that's fallen behind.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import vm from 'node:vm'
import { ROOT, graph, pages, stamped } from '../../scripts/stamp.mjs'

const read = (file) => readFileSync(join(ROOT, file), 'utf8')
const GAMES = readdirSync(join(ROOT, 'games')).filter((g) => existsSync(join(ROOT, 'games', g, 'index.html'))).sort()
const SITE = 'https://ark1101.github.io/sketch-arcade/'

// Runs sw.js in a stand-in for a browser, far enough to try its functions.
function worker({ connection, installed = false } = {}) {
  const heard = {}
  const cache = { match: async (name) => (installed && String(name).endsWith('.note/installed') ? new Response('5') : undefined), keys: async () => [] }
  const world = {
    URL,
    Response,
    Uint8Array,
    crypto,
    console,
    navigator: { connection },
    caches: { open: async () => cache, keys: async () => [] },
    registration: { scope: SITE },
    location: new URL(SITE + 'sw.js'),
    addEventListener: (type, fn) => (heard[type] = fn),
  }
  world.self = world
  vm.runInNewContext(read('sw.js') + '\n;Object.assign(self, { filesOf, gamesOf, artOf, stampOf })', world)
  return { ...world, heard }
}

test('the worker finds every file a page needs in the page itself', async () => {
  const sw = worker()
  for (const page of pages().filter((p) => p !== '404.html')) {
    const html = stamped(page)
    const base = SITE + page.replace('index.html', '')
    const entry = html.match(/<script type="module" src="(\.[^"?]+)/)[1]
    const sheets = [...html.matchAll(/rel="stylesheet" href="([^"?]+)/g)].map((m) => join(ROOT, page, '..', m[1]))
    const want = [...graph(join(ROOT, page, '..', entry)), ...sheets].map((f) => SITE + f.slice(ROOT.length + 1)).sort()
    const got = [...sw.filesOf(html, base)]
    assert.deepEqual(got.map((u) => u.split('?')[0]).sort(), want, page)
    for (const u of got) {
      const body = readFileSync(join(ROOT, new URL(u).pathname.replace('/sketch-arcade/', '')))
      assert.equal(await sw.stampOf(body), u.slice(-10), u + ' passes its own check')
    }
  }
})

test('the worker learns of every game from the arcade floor’s own links', () => {
  const found = [...worker().gamesOf(read('index.html'), SITE)].sort()
  assert.deepEqual(found, GAMES.map((g) => SITE + 'games/' + g + '/'))
})

test('the rest of the arcade is only fetched where that’s cheap', async () => {
  const may = (opts) => worker(opts).mayLookAhead()
  assert.equal(await may({ connection: { effectiveType: '4g' } }), true)
  assert.equal(await may({ connection: { effectiveType: '4g', type: 'wifi' } }), true)
  assert.equal(await may({ connection: { effectiveType: '4g', type: 'cellular' } }), false)
  assert.equal(await may({ connection: { effectiveType: '3g' } }), false)
  assert.equal(await may({ connection: { effectiveType: '4g', saveData: true } }), false)
  assert.equal(await may({ connection: { effectiveType: '4g', saveData: true }, installed: true }), false)
  // Safari and Firefox don't say what the connection's like.
  assert.equal(await may({}), false)
  assert.equal(await may({ installed: true }), true)
})

test('the worker leaves everything that isn’t ours alone', () => {
  const { heard } = worker()
  const asked = (url, extra) => {
    let answered = false
    const req = { method: 'GET', url, mode: 'cors', headers: new Headers(), ...extra }
    heard.fetch({ request: req, respondWith: (p) => ((answered = true), p?.catch?.(() => {})), waitUntil: (p) => p?.catch?.(() => {}) })
    return answered
  }
  assert.equal(asked('https://abc.supabase.co/rest/v1/scores'), false)
  assert.equal(asked('https://ark1101.github.io/another-site/app.js'), false)
  assert.equal(asked(SITE + 'arcade/main.js?v=0123456789', { method: 'POST' }), false)
})

// ---------- the manifest ----------

const png = (file) => {
  const b = readFileSync(join(ROOT, file))
  assert.equal(b.toString('latin1', 1, 4), 'PNG', file)
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }
}

test('the manifest has what a browser asks for before it offers to install', () => {
  const m = JSON.parse(read('manifest.webmanifest'))
  const under = (u) => new URL(u, SITE).href
  assert.equal(under(m.scope), SITE)
  assert.ok(under(m.start_url).startsWith(SITE))
  // An id is read from the site's root, unlike every other address in here. This
  // is the one browsers gave the arcade before it had one of its own, so an
  // arcade that's already installed is recognised as the same app.
  assert.equal(m.id, new URL(SITE).pathname)
  assert.equal(m.display, 'standalone')
  assert.ok(m.name && m.short_name.length <= 12)
  const any = m.icons.filter((i) => !i.purpose)
  for (const size of ['192x192', '512x512']) assert.ok(any.some((i) => i.sizes === size), size)
  assert.ok(m.icons.some((i) => i.purpose === 'maskable'))
  for (const s of m.shortcuts) assert.ok(existsSync(join(ROOT, s.url, 'index.html')), s.url)
  for (const i of [...m.icons, ...m.shortcuts.flatMap((s) => s.icons)]) {
    const { w, h } = png(i.src)
    assert.equal(`${w}x${h}`, i.sizes, i.src)
    assert.ok(w >= 96)
  }
})

test('the install prompt’s pictures are there, and the size Chrome accepts', () => {
  for (const s of JSON.parse(read('manifest.webmanifest')).screenshots) {
    assert.ok(existsSync(join(ROOT, s.src)), s.src + ': run `node scripts/previews.mjs`')
    const { w, h } = png(s.src)
    assert.equal(`${w}x${h}`, s.sizes, s.src)
    assert.ok(Math.min(w, h) >= 320 && Math.max(w, h) <= 3840 && Math.max(w, h) / Math.min(w, h) <= 2.3, s.src)
    assert.equal(s.form_factor, w > h ? 'wide' : 'narrow')
    assert.ok(s.label)
  }
})

// ---------- the pages ----------

test('the missing-page page knows every game', () => {
  const listed = [...read('404.html').match(/const GAMES = \{([\s\S]*?)\n\s*\}/)[1].matchAll(/^\s*'?([a-z-]+)'?:/gm)].map((m) => m[1])
  assert.deepEqual(listed.sort(), GAMES)
})

test('every page says where it lives and describes its picture', () => {
  for (const page of pages().filter((p) => p !== '404.html')) {
    const html = read(page)
    const url = SITE + page.replace('index.html', '')
    assert.ok(html.includes(`<link rel="canonical" href="${url}" />`), page + ' canonical')
    assert.ok(html.includes(`<meta property="og:url" content="${url}" />`), page + ' og:url')
    const image = html.match(/og:image" content="([^"]+)"/)[1]
    assert.deepEqual(png(image.replace(SITE, '')), { w: 1200, h: 630 }, page)
    assert.match(html, /<meta property="og:image:alt" content="[^"]{20,}" \/>/, page)
  }
})
