// Makes the link-preview pictures (assets/preview/<id>.png, 1200×630) that
// chat apps and social sites show when someone shares a page. Each one is the
// page itself as a first-time visitor sees it today.
//
// Needs Playwright (`npm i -D playwright && npx playwright install chromium`)
// and the site served locally (`npm start`). Then:
//
//   node scripts/previews.mjs [http://localhost:8000/] [id …]
//
// The committed pictures were also squeezed to 256 colours (pngquant or
// similar) to keep them small; that step is optional.
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const OUT = fileURLToPath(new URL('../assets/preview/', import.meta.url))
const ALL = ['arcade', 'frame-job', 'firebreak', 'snowplow', 'herd', 'downhill', 'ant-trail', 'tide-moat', 'minnow', 'lamplighter', 'floodlight']
const args = process.argv.slice(2)
const base = args[0]?.startsWith('http') ? args.shift() : 'http://localhost:8000/'
const ids = args.length ? args : ALL

mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch()
for (const id of ids) {
  const context = await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 })
  // Skip the how-to-play sheet, and keep it quiet.
  await context.addInitScript((id) => {
    localStorage.setItem(id + ':seen-help', 'true')
    localStorage.setItem('arcade:sound', 'false')
  }, id)
  const page = await context.newPage()
  await page.goto(base + (id === 'arcade' ? '' : 'games/' + id + '/'))
  await page.waitForTimeout(3500)
  await page.screenshot({ path: OUT + id + '.png' })
  await context.close()
  console.log('made', id)
}
await browser.close()
