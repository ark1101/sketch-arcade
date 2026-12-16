// Loads every page in a real browser and fails on any script error, on a
// desktop screen and a phone. It catches what the unit tests can't: a bad
// import, a stale stamp, a typo in a page.
//
// Needs Playwright and the site served locally (`npm start`). Then:
//
//   node scripts/smoke.mjs [http://localhost:8000/]
import { chromium, devices } from 'playwright'
import { pages } from './stamp.mjs'

const base = process.argv[2] || 'http://localhost:8000/'
// The hi-score board lives on another server; being offline from it is fine.
const NOISE = /Failed to fetch|ERR_INTERNET|ERR_NAME|ERR_CONNECTION|supabase|status of 503/i

const browser = await chromium.launch()
let failed = 0
for (const [label, opts] of [
  ['desktop', { viewport: { width: 1280, height: 800 } }],
  ['phone', devices['iPhone 13']],
]) {
  for (const page of pages()) {
    if (page === '404.html') continue
    const context = await browser.newContext(opts)
    const tab = await context.newPage()
    const errors = []
    tab.on('pageerror', (e) => errors.push(e.message))
    tab.on('console', (m) => m.type() === 'error' && !NOISE.test(m.text()) && errors.push(m.text()))
    const path = page.replace(/index\.html$/, '')
    try {
      await tab.goto(base + path, { waitUntil: 'load' })
      await tab.waitForTimeout(1500)
    } catch (e) {
      errors.push(e.message)
    }
    if (errors.length) failed++
    console.log(`${errors.length ? 'FAIL' : 'ok  '} ${label} /${path}${errors.length ? '\n     ' + errors.join('\n     ') : ''}`)
    await context.close()
  }
}
await browser.close()
if (failed) {
  console.error(failed + ' page load(s) had errors')
  process.exit(1)
}
