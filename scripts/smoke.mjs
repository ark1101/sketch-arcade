// Loads every page in a real browser, on a desktop screen and a phone, as a
// first-time visitor sees it today. It fails on any script error, any file that's
// missing or fetched twice, and any page that scrolls sideways. It catches what
// the unit tests can't: a bad import, a stale stamp, a typo in a page.
//
// It also asks for pages that don't exist, at every depth, and follows the way
// out that 404.html offers.
//
// Needs Playwright. With no address it serves the site itself, the way GitHub
// Pages does (see scripts/serve.mjs):
//
//   node scripts/smoke.mjs [http://localhost:8000/]
import { pages } from './stamp.mjs'
import { launch, pool, site, visitor, SCREENS } from './browser.mjs'

const address = process.argv[2]
const { url: base, stop } = await site(address)
const browser = await launch()

const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

async function load(path, opts) {
  const { context, page, errors } = await visitor(browser, opts)
  const bad = []
  const asked = new Map()
  page.on('request', (r) => r.url().startsWith(base) && asked.set(r.url(), (asked.get(r.url()) || 0) + 1))
  page.on('response', (r) => r.status() >= 400 && r.url().startsWith(base) && bad.push(r.status() + ' for ' + r.url().slice(base.length)))
  try {
    await page.goto(base + path, { waitUntil: 'load' })
    // The page's own code has run to the end: its buttons have their icons.
    await page.locator('#to-arcade svg, #card button').first().waitFor({ timeout: 10000 })
    await page.waitForTimeout(500)
    const over = await sideways(page)
    if (over > 1) bad.push(`scrolls sideways by ${over}px`)
  } catch (e) {
    bad.push(String(e.message || e).split('\n')[0])
  }
  // A module preloaded by any name but the import map's would show up here.
  const files = [...asked.keys()].map((u) => u.split('?')[0]).filter((u) => /\.(js|css)$/.test(u))
  for (const f of new Set(files.filter((u, i) => files.indexOf(u) !== i))) bad.push('fetched under two names: ' + f.slice(base.length))
  await context.close()
  return [...bad, ...errors]
}

// [an address nobody's home at, where the first link offered should lead]
const LOST = [
  ['nope', ''],
  ['some/thing/much/deeper/', ''],
  ['games/minow/', 'games/minnow/'],
  ['games/tidemoat/#practice/abc', 'games/tide-moat/#practice/abc'],
  ['frame-job/', 'games/frame-job/'],
  ['games/pinball/', 'games/frame-job/'],
]
async function lost(path, to) {
  const { context, page, errors } = await visitor(browser, SCREENS.phone)
  const bad = []
  page.on('response', (r) => r.status() >= 400 && !r.request().isNavigationRequest() && bad.push(r.status() + ' for ' + r.url()))
  const res = await page.goto(base + path)
  if (res.status() !== 404) bad.push('answered ' + res.status())
  const over = await sideways(page)
  if (over > 1) bad.push(`scrolls sideways by ${over}px`)
  const link = await page.locator('#links a').first().evaluate((a) => a.href)
  if (link !== base + to) bad.push('leads to ' + link)
  await context.close()
  // The browser logs the missing page itself, which is the point.
  return [...bad, ...errors.filter((e) => !/status of 404/.test(e))]
}

const jobs = []
for (const screen of ['desktop', 'phone'])
  for (const p of pages()) {
    if (p === '404.html') continue
    const path = p.replace(/index\.html$/, '')
    jobs.push({ name: `${screen} /${path}`, run: () => load(path, SCREENS[screen]) })
  }
// `npm start` (plain Python) has no missing-page page to test.
if (!address) for (const [path, to] of LOST) jobs.push({ name: 'missing /' + path, run: () => lost(path, to) })

const failed = await pool(jobs, 4)
await browser.close()
await stop()
if (failed) {
  console.error(failed + ' page(s) had problems')
  process.exit(1)
}
