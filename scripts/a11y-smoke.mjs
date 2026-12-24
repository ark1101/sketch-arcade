// Runs axe's accessibility checks over every page on a phone and a desktop: the
// how-to-play sheet a first-time visitor meets, then the page behind it. Fails on
// anything axe calls serious or critical (unreadable contrast, a button with no
// name, a control a screen reader can't reach); lists the rest without failing.
//
// Needs Playwright and axe-core, neither of which the site itself uses:
//
//   npm i --no-save playwright axe-core && node scripts/a11y-smoke.mjs
import axe from 'axe-core'
import { pages } from './stamp.mjs'
import { launch, pool, site, visitor, SCREENS } from './browser.mjs'

const { url: base, stop } = await site(process.argv[2])
const browser = await launch()
const FAILS = ['serious', 'critical']

// One line for each kind of problem on the page as it stands.
const check = (page) =>
  page.evaluate(
    async () =>
      (await axe.run(document, { resultTypes: ['violations'] })).violations.map((v) => ({
        impact: v.impact,
        text: `${v.id} ×${v.nodes.length}, first at ${v.nodes[0].target.join(' ')}: ${(v.nodes[0].any[0] || v.nodes[0].all[0] || v.nodes[0].none[0])?.message || v.help}`,
      })),
  )

async function audit(path, screen) {
  const { context, page, errors } = await visitor(browser, { ...SCREENS[screen], reducedMotion: 'reduce' })
  const found = []
  const look = async (when) => found.push(...(await check(page)).map((v) => ({ ...v, text: `${when}: ${v.text}` })))
  await page.goto(base + path)
  if (path !== '404.html') await page.locator('#to-arcade svg, #card button').first().waitFor({ timeout: 10000 })
  await page.waitForTimeout(300)
  await page.evaluate(axe.source)
  const sheet = page.locator('#sheet[open] [data-act="close"]').first()
  if (await sheet.count()) {
    await look('how to play')
    await sheet.click()
  }
  await page.waitForTimeout(300)
  await look('page')
  await context.close()
  for (const v of found) if (!FAILS.includes(v.impact)) console.log(`note ${screen} /${path} ${v.impact} ${v.text}`)
  return [...found.filter((v) => FAILS.includes(v.impact)).map((v) => v.impact + ' ' + v.text), ...errors]
}

const jobs = []
for (const screen of ['desktop', 'phone']) for (const p of pages()) jobs.push({ name: `${screen} /${p.replace(/index\.html$/, '')}`, run: () => audit(p.replace(/index\.html$/, ''), screen) })
const failed = await pool(jobs, 4)
await browser.close()
await stop()
if (failed) {
  console.error(failed + ' page(s) had accessibility problems')
  process.exit(1)
}
