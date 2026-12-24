// Checks the service worker's promises (sw.js) in a real browser, against a
// throwaway copy of the site it can change, slow down and switch off:
//
//   - a first visit to one game brings the rest of the arcade along;
//   - a repeat visit asks for the page and none of its code;
//   - with the server gone, every page still opens;
//   - after a deploy, an online visitor gets all new code, and a game not
//     opened since is still its old self offline, never half and half;
//   - a page that arrives ahead of its files isn't kept over the whole one;
//   - a network that hangs shows the kept page within a few seconds;
//   - a game that isn't kept says so and offers the ones that are;
//   - an update from the first worker brings the games on this device along,
//     even in a browser that won't say what kind of line it's on;
//   - a browser whose storage is broken still gets its pages.
//
// Needs Playwright. Then: node scripts/offline-smoke.mjs
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ROOT, pages, stamped } from './stamp.mjs'
import { handler } from './serve.mjs'
import { launch, visitor } from './browser.mjs'

const root = mkdtempSync(join(tmpdir(), 'arcade-'))
for (const f of ['index.html', '404.html', 'sw.js', 'manifest.webmanifest', 'arcade', 'assets', 'games']) cpSync(join(ROOT, f), join(root, f), { recursive: true })
const stamp = () => pages(root).forEach((p) => writeFileSync(join(root, p), stamped(p, root)))
stamp()
const GAMES = pages(root).filter((p) => p.startsWith('games/')).map((p) => p.replace('index.html', ''))

// The site under a name that isn't plain `localhost`, where the worker would
// treat every file as one that's being worked on.
const net = { asked: [], hang: false }
const answer = handler({ root, base: '/sketch-arcade/', maxAge: 0 })
const server = createServer((req, res) => {
  net.asked.push(req.url.replace('/sketch-arcade/', ''))
  if (!net.hang) answer(req, res)
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const { port } = server.address()
const base = `http://arcade.localhost:${port}/sketch-arcade/`
const online = (on) =>
  on
    ? new Promise((ok) => server.listen(port, '127.0.0.1', ok))
    : new Promise((ok) => (server.close(ok), server.closeAllConnections()))

let failed = 0
const check = (ok, what, more = '') => {
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ' ' + more}`)
}
// What the worker holds: page addresses, and everything else.
const kept = (page) =>
  page.evaluate(async () => {
    const all = []
    for (const name of await caches.keys()) for (const r of await (await caches.open(name)).keys()) all.push(r.url)
    return { pages: all.filter((u) => u.endsWith('/')), rest: all.filter((u) => !u.endsWith('/')) }
  })
const until = async (test, ms = 30000) => {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise((ok) => setTimeout(ok, 200))) if (await test()) return true
  return false
}
// The page's own code has run, all the way to the end.
const started = (page) => page.waitForFunction(() => document.querySelector('#to-arcade svg, #card a, #card button'), null, { timeout: 15000 }).then(() => true, () => false)

const browser = await launch()
try {
  const { context, page, errors } = await visitor(browser, { serviceWorkers: 'allow' })
  await page.goto(base + 'games/herd/')
  check(await until(async () => (await kept(page)).pages.some((u) => u.endsWith('/herd/'))), 'the first game played is kept')
  check(await until(async () => (await kept(page)).pages.length === GAMES.length + 1), 'the rest of the arcade follows', (await kept(page)).pages.join(' '))
  const { rest } = await kept(page)
  check(rest.every((u) => u.startsWith(base)), 'only our own files are kept', rest.filter((u) => !u.startsWith(base)).join(' '))
  check(rest.some((u) => u.endsWith('.woff2')) && rest.some((u) => u.endsWith('assets/minnow.svg')), 'fonts and icons are kept too')

  net.asked.length = 0
  await page.goto(base + 'games/minnow/')
  check(await started(page), 'a game not opened before starts')
  const code = net.asked.filter((u) => /\?v=/.test(u))
  check(net.asked.includes('games/minnow/') && !code.length, 'a repeat visit asks for the page and none of its code', net.asked.join(' '))

  await online(false)
  for (const p of ['', ...GAMES]) {
    await page.goto(base + p + (p ? '#practice/smoke' : '?app'))
    check(await started(page), 'offline: /' + p)
  }
  const gone = await page.goto(base + 'games/pinball/')
  check(gone.status() === 503 && (await page.locator('main li a').count()) === GAMES.length, 'offline: an unknown game lists the ones that are here')
  await online(true)

  // A deploy: a shared module and two games change.
  const mark = (file, name) => appendFileSync(join(root, file), `\n;(globalThis.newCode ??= []).push('${name}')\n`)
  mark('arcade/lib/pixel.js', 'shared')
  mark('games/herd/src/main.js', 'game')
  mark('games/minnow/src/main.js', 'game')
  stamp()
  const news = () => page.evaluate(() => (globalThis.newCode || []).join('+'))
  await page.goto(base + 'games/herd/')
  await started(page)
  check((await news()) === 'shared+game', 'after a deploy, an online visitor gets all the new code', await news())
  await until(() => page.evaluate(async (u) => /pixel\.js\?v=/.test(await (await caches.match(u)).text()), base + 'games/herd/'))
  await page.waitForTimeout(500)
  await online(false)
  await page.goto(base + 'games/minnow/')
  check((await started(page)) && (await news()) === '', 'offline, a game not opened since is still all old', await news())
  await page.goto(base + 'games/herd/')
  check((await started(page)) && (await news()) === 'shared+game', 'and the one that was is all new', await news())
  await online(true)

  // Halfway through a deploy: the page is new, but the server still has the old
  // script under the new name.
  const moat = join(root, 'games/tide-moat/index.html')
  const early = readFileSync(moat, 'utf8').replace(/main\.js\?v=\w+/, 'main.js?v=ffffffffff')
  writeFileSync(moat, early)
  const stampSeen = () => page.evaluate(() => document.querySelector('script[type=module]').src.split('?v=')[1])
  await page.goto(base + 'games/tide-moat/')
  const live = await stampSeen()
  await page.waitForTimeout(500)
  await online(false)
  await page.goto(base + 'games/tide-moat/')
  check(live === 'ffffffffff' && (await started(page)) && (await stampSeen()) !== live, 'a page ahead of its files isn’t kept over the whole one', await stampSeen())
  await online(true)

  net.hang = true
  const t0 = Date.now()
  await page.goto(base + 'games/downhill/')
  const took = Date.now() - t0
  check((await started(page)) && took > 2500 && took < 6000, 'a network that hangs shows the kept page', took + ' ms')
  net.hang = false
  server.closeAllConnections()
  check(!errors.length, 'no script errors', errors.join(' | '))
  await context.close()

  // Someone whose connection drops moments into their first game.
  const unlucky = await visitor(browser, { serviceWorkers: 'allow' })
  await unlucky.page.goto(base + 'games/snowplow/')
  await until(async () => (await kept(unlucky.page)).pages.length)
  await online(false)
  const res = await unlucky.page.goto(base + 'games/minnow/')
  const links = await unlucky.page.locator('main li a').allTextContents()
  check(res.status() === 503 && links.join() === 'Snowplow', 'a game that isn’t kept says so and offers the one that is', links.join())
  await unlucky.page.locator('main li a').click()
  check(await started(unlucky.page), 'which opens')
  await unlucky.context.close()
  await online(true)

  // The first worker kept only the newest copy of each file, so a page it kept
  // may have lost some of its own by the time this one takes over.
  const real = readFileSync(join(root, 'sw.js'), 'utf8')
  const shy = "Object.defineProperty(navigator, 'connection', { value: undefined })\n"
  const worker = (src) => writeFileSync(join(root, 'sw.js'), src)
  worker("addEventListener('install', () => skipWaiting()); addEventListener('activate', (e) => e.waitUntil(clients.claim()))")
  const regular = await visitor(browser, { serviceWorkers: 'allow' })
  await regular.page.goto(base + 'games/herd/')
  await regular.page.evaluate(async (base) => {
    const cache = await caches.open('sketch-arcade-1')
    for (const p of [base, base + 'games/minnow/']) {
      const html = await (await fetch(p)).text()
      await cache.addAll([p, ...new Set([...html.matchAll(/"([^"\s]+\?v=\w{10})"/g)].map((m) => new URL(m[1], p).href))])
    }
    for (const r of await cache.keys()) if (/minnow\/src\/main/.test(r.url)) await cache.delete(r)
  }, base)
  worker(shy + real)
  await regular.page.goto(base + 'games/herd/')
  const has = async (p) => (await kept(regular.page)).pages.includes(base + p)
  const moved = () => regular.page.evaluate(async () => (await caches.keys()).join() === 'sketch-arcade-2')
  check((await until(moved)) && (await has('')), 'an update takes over a page the first worker kept')
  await regular.page.goto(base + 'games/herd/')
  check(await until(() => has('games/minnow/')), 'and gets one afresh that it couldn’t take whole')
  check(!(await has('games/snowplow/')), 'but nothing that wasn’t here, on a line it knows nothing about')
  await regular.context.close()

  worker("caches.open = () => Promise.reject(new Error('no storage'))\n" + real)
  const broken = await visitor(browser, { serviceWorkers: 'allow' })
  await broken.page.goto(base + 'games/herd/')
  await broken.page.waitForFunction(() => navigator.serviceWorker.controller)
  const still = await broken.page.goto(base + 'games/minnow/').catch(() => null)
  check(still?.status() === 200 && (await started(broken.page)), 'with the storage broken, an online visitor still gets the page')
  await broken.context.close()
} finally {
  await browser.close()
  server.closeAllConnections()
  server.close()
  rmSync(root, { recursive: true, force: true })
}
if (failed) {
  console.error(failed + ' offline check(s) failed')
  process.exit(1)
}
