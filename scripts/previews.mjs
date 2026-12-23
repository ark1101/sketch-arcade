// Makes the pictures other places show of the arcade:
//
//   assets/preview/<id>.png        1200×630, for chat apps and social sites when
//                                  someone shares a page
//   assets/preview/phone-<id>.png  780×1688, a few phone screens for the install
//                                  prompt (manifest.webmanifest)
//   assets/shortcut-<id>.png       192×192, for the home-screen icon's menu
//   assets/preview/montage.png     the floor and every game together, for the
//                                  README, put together from the pictures above
//
// Each picture is the page itself as a first-time visitor sees it today, with an
// empty hi-score board. Needs Playwright. With no address it serves the site
// itself:
//
//   node scripts/previews.mjs [http://localhost:8000/] [id …]     (or: montage)
//
// Each is squeezed to 256 colours, a third of the size, if pngquant or Python's
// Pillow is about; without either they still work, just bigger.
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT } from './stamp.mjs'
import { launch, site, visitor } from './browser.mjs'

const ALL = ['arcade', 'frame-job', 'firebreak', 'snowplow', 'herd', 'downhill', 'ant-trail', 'tide-moat', 'minnow', 'lamplighter', 'floodlight']
const manifest = JSON.parse(readFileSync(join(ROOT, 'manifest.webmanifest'), 'utf8'))
const ON_PHONES = manifest.screenshots.flatMap((s) => s.src.match(/phone-(.+)\.png$/)?.[1] ?? [])
const SHORTCUTS = manifest.shortcuts.map((s) => s.url.match(/games\/([^/]+)/)[1])

const args = process.argv.slice(2)
const { url: base, stop } = await site(args[0]?.startsWith('http') ? args.shift() : null)
const ids = args.length ? args : ALL
const out = (name) => join(ROOT, 'assets', name)
mkdirSync(out('preview'), { recursive: true })
const browser = await launch()

const PILLOW = "import sys; from PIL import Image; f = sys.argv[1]; Image.open(f).convert('RGB').quantize(256, dither=0).save(f, optimize=True)"
const ran = (cmd, ...args) => spawnSync(cmd, args, { stdio: 'ignore' }).status === 0
const squeeze = (file) => ran('pngquant', '--force', '--ext', '.png', '256', file) || ran('python3', '-c', PILLOW, file)

async function shoot(id, file, opts) {
  const { context, page } = await visitor(browser, opts)
  await page.route(/supabase/, (r) => r.fulfill({ json: [], headers: { 'Access-Control-Allow-Origin': '*', 'Content-Range': '*/0' } }))
  // Skip the how-to-play sheet, and keep it quiet.
  await page.addInitScript((id) => {
    localStorage.setItem(id + ':seen-help', 'true')
    localStorage.setItem('arcade:sound', 'false')
  }, id)
  await page.goto(base + (id === 'arcade' ? '' : 'games/' + id + '/'))
  await page.waitForTimeout(3500)
  await page.screenshot({ path: out(file) })
  await context.close()
  console.log('made', file, squeeze(out(file)) ? '' : '(not squeezed)')
}

for (const id of ids.filter((id) => ALL.includes(id))) {
  await shoot(id, `preview/${id}.png`, { viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 })
  if (ON_PHONES.includes(id)) await shoot(id, `preview/phone-${id}.png`, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  if (SHORTCUTS.includes(id)) {
    // The game's own icon, with room round it for a round mask.
    const { context, page } = await visitor(browser, { viewport: { width: 192, height: 192 }, deviceScaleFactor: 1 })
    await page.goto(base + '404.html')
    await page.setContent(`<body style="margin:0;height:192px;display:grid;place-items:center;background:#0c0716"><img width="128" height="128" src="${base}assets/${id === 'frame-job' ? 'icon' : id}.svg" />`)
    await page.locator('img').evaluate((img) => img.decode())
    await page.screenshot({ path: out(`shortcut-${id}.png`) })
    await context.close()
    console.log('made', `shortcut-${id}.png`)
  }
}
if (!args.length || ids.includes('montage')) {
  // The floor along the top, two pictures wide, and the games three to a row.
  const { context, page } = await visitor(browser, { viewport: { width: 1800, height: 1260 }, deviceScaleFactor: 1 })
  await page.goto(base + '404.html')
  await page.setContent(`<style>
    body { margin: 0; display: grid; grid-template-columns: repeat(3, 600px); grid-auto-rows: 315px; }
    img { width: 100%; height: 100%; object-fit: cover; object-position: top; }
    img:first-child { grid-column: span 2; }
  </style>${ALL.map((id) => `<img src="${base}assets/preview/${id}.png" />`).join('')}`)
  await page.evaluate(() => Promise.all([...document.images].map((img) => img.decode())))
  await page.screenshot({ path: out('preview/montage.png') })
  await context.close()
  console.log('made', 'preview/montage.png', squeeze(out('preview/montage.png')) ? '' : '(not squeezed)')
}
await browser.close()
await stop()
