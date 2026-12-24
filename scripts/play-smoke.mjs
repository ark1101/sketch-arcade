// Plays the whole arcade in a real browser, on a desktop and a phone. In every
// daily game it closes the how-to-play sheet, starts a practice level, makes a
// move or two with the mouse, a finger or the keys, and runs on to the results.
// It fights and loses Floodlight's first fight, and goes through a cabinet on
// the arcade floor and back. It fails if the results never come, a script
// throws, or a page scrolls sideways. On a second, smaller phone the dailies
// only get as far as the ready screen, to check how that's laid out.
//
// Practice only, so nothing is saved for the day, and the hi-score board can't
// be reached at all (scripts/browser.mjs).
//
// Needs Playwright. With no address it serves the site itself:
//
//   node scripts/play-smoke.mjs [http://localhost:8000/] [game …]
import { launch, pool, site, visitor, SCREENS } from './browser.mjs'

// Turn this on once the ready screen is meant to fit: on a phone, when it's the
// player's turn, the whole map and the button that starts the run must both be
// in view without scrolling. `--fit` turns it on for one run.
const READY_SCREEN_FITS_PHONES = true

const args = process.argv.slice(2)
const checkFit = READY_SCREEN_FITS_PHONES || args.includes('--fit')
const address = args.find((a) => a.startsWith('http'))
const only = args.filter((a) => !a.startsWith('http') && !a.startsWith('--'))

// ---------- a quicker clock ----------

// The live games last a minute or two. Their loops only know the time they're
// handed by requestAnimationFrame and performance.now, so this hands them a
// clock of our own: `warp` lets many short frames go by in each real one, each a
// tenth of a second long, the most any of them will take at a time. Same code,
// same rules, just sooner.
const clock = () => {
  const real = window.requestAnimationFrame.bind(window)
  let now = performance.now(),
    last = now,
    id = 0,
    due = new Map()
  performance.now = () => now
  window.requestAnimationFrame = (fn) => (due.set(++id, fn), id)
  window.cancelAnimationFrame = (i) => due.delete(i)
  window.warp = false
  const turn = (t) => {
    real(turn)
    const step = window.warp ? 100 : Math.max(0, t - last)
    last = t
    const stop = Date.now() + 40
    do {
      now += step
      const batch = due
      due = new Map()
      for (const fn of batch.values())
        try {
          fn(now)
        } catch (e) {
          reportError(e)
        }
    } while (window.warp && Date.now() < stop)
  }
  real(turn)
}
const warp = (page, on) => page.evaluate((on) => (window.warp = on), on)

// ---------- hands ----------

// Where a point on the art (0-1 across, 0-1 down) sits on the screen.
async function onScreen(page, canvas, points) {
  await page.locator(canvas).scrollIntoViewIfNeeded()
  const b = await page.locator(canvas).boundingBox()
  return points.map(([x, y]) => [b.x + x * b.width, b.y + y * b.height])
}

// Drags along a line, with a real finger on a phone: a page that would scroll
// instead shows up here as a stroke that never lands.
async function drag(page, canvas, points, touch) {
  const at = await onScreen(page, canvas, points)
  const path = [at[0]]
  for (let i = 1; i < at.length; i++) for (let k = 1; k <= 8; k++) path.push([at[i - 1][0] + ((at[i][0] - at[i - 1][0]) * k) / 8, at[i - 1][1] + ((at[i][1] - at[i - 1][1]) * k) / 8])
  if (touch) {
    const cdp = await page.context().newCDPSession(page)
    const send = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1] }] : [] })
    await send('touchStart', path[0])
    for (const p of path.slice(1)) await send('touchMove', p)
    await send('touchEnd')
    await cdp.detach()
  } else {
    await page.mouse.move(...path[0])
    await page.mouse.down()
    for (const p of path.slice(1)) await page.mouse.move(...p)
    await page.mouse.up()
  }
}
const press = (page, act) => page.locator(`#controls [data-act="${act}"]:visible`).first().click({ timeout: 5000 })
const phase = (page, hook) => page.evaluate((h) => window[h].state().phase, hook)
const inPhase = (page, hook, list) => page.waitForFunction(([h, list]) => list.includes(window[h].state().phase), [hook, list], { timeout: 20000 })

// The plan-then-watch games stop whenever there's something to redraw. Carry
// on until the results are in.
async function carryOn(page, hook, replan = async () => {}) {
  for (let i = 0; i < 12; i++) {
    await warp(page, true)
    await inPhase(page, hook, ['plan', 'done'])
    await warp(page, false)
    if ((await phase(page, hook)) === 'done') return
    await replan(i)
    await press(page, 'go')
  }
  throw new Error('still planning after a dozen goes')
}

// ---------- the games ----------

// Each takes the page from its ready state to its results. Slowest first.
const PLAY = {
  async 'frame-job'(page, touch) {
    // Three wings: a step in from the door in each, and take what comes.
    for (let wing = 0; wing < 3; wing++) {
      const x = await page.evaluate(async (i) => (await import(document.querySelector('script[type=module][src]').src.replace(/main\.js.*/, 'level.js'))).makeNight('practice:smoke')[i].start.x, wing)
      await drag(page, '#map', [[x / 15, 18.6 / 19], [x / 15, 17.4 / 19]], touch)
      if (await page.locator('#controls [data-act="undo"][disabled]').count()) throw new Error('the route wasn’t drawn')
      await press(page, 'full')
      await press(page, 'speed')
      await warp(page, true)
      await page.locator('#controls [data-act="next"]').waitFor({ timeout: 20000 })
      await warp(page, false)
      await press(page, 'next')
    }
  },
  async 'ant-trail'(page, touch) {
    const { nest, food } = await page.evaluate(() => ({ nest: __ants.field().nest, food: __ants.field().food }))
    const [a, b] = [nest, food].map((p) => [p.x / 240, p.y / 304])
    await drag(page, '#map', [a, b], touch)
    await press(page, 'go')
    if ((await phase(page, '__ants')) !== 'run') throw new Error('the trail wasn’t laid')
    await carryOn(page, '__ants', (i) => (i ? null : drag(page, '#map', [b, a], touch)))
  },
  async 'tide-moat'(page, touch) {
    await drag(page, '#map', [[0.3, 0.6], [0.7, 0.6]], touch)
    if (!(await page.evaluate(() => __tide.state().drafts))) throw new Error('the trench wasn’t dug')
    await press(page, 'go')
    await carryOn(page, '__tide')
  },
  async snowplow(page, touch) {
    const [from, to] = await page.evaluate(() => [__snowplow.town().depot, __snowplow.town().school])
    const at = (n) => [(24 + 32 * (n % 7)) / 240, (24 + 32 * Math.floor(n / 7)) / 304]
    await drag(page, '#map', [at(from), at(to)], touch)
    if (!(await page.evaluate(() => __snowplow.state().route))) throw new Error('the route wasn’t drawn')
    await press(page, 'go')
    await warp(page, true)
    // Halfway through, the depot's on the radio, and the plow waits for a new plan.
    await page.waitForFunction(() => __snowplow.sent().length > 0)
    await press(page, 'go')
  },
  async firebreak(page, touch) {
    await drag(page, '#map', [[0.3, 0.45], [0.6, 0.45]], touch)
    await press(page, 'go')
    await drag(page, '#map', [[0.3, 0.55], [0.6, 0.55]], touch)
    if (!(await page.evaluate(() => __firebreak.state().orders))) throw new Error('no orders reached the crew')
    await page.locator('#controls [data-act="speed"][data-v="4"]').click()
    await warp(page, true)
  },
  async herd(page, touch) {
    await drag(page, '#map', [[0.5, 0.9], [0.4, 0.6], [0.5, 0.5]], touch)
    await inPhase(page, '__herd', ['run'])
    if (!touch) await page.keyboard.press('Space')
    await warp(page, true)
  },
  async downhill(page, touch) {
    await drag(page, '#map', [[0.5, 0.3], [0.6, 0.6]], touch)
    await inPhase(page, '__downhill', ['count', 'run'])
    await warp(page, true)
    if (!touch) await page.keyboard.press('ArrowRight')
  },
  async minnow(page, touch) {
    await drag(page, '#map', [[0.5, 0.8], [0.5, 0.5]], touch)
    await inPhase(page, '__minnow', ['run'])
    await press(page, 'dart')
    await warp(page, true)
  },
  async lamplighter(page, touch) {
    // One turn on the map, one with the pad or the keys, then wait for dawn.
    await drag(page, '#map', [[0.5, 0.6], [0.5, 0.35]], touch)
    if (!touch) await page.keyboard.press('ArrowLeft')
    await warp(page, true)
    if (!(await page.evaluate(() => __lamplighter.state().t))) throw new Error('she didn’t take a step')
    await page.evaluate(() => {
      const wait = setInterval(() => {
        const s = __lamplighter.state()
        if (s.phase === 'done') clearInterval(wait)
        else if (!s.busy) __lamplighter.move('z')
      }, 10)
    })
  },
}

// ---------- what to look at on the way ----------

const LAYOUT = () => {
  const bad = []
  const over = document.documentElement.scrollWidth - document.documentElement.clientWidth
  if (over > 1) bad.push(`scrolls sideways by ${over}px`)
  return bad
}
// The map and the start button, both inside the first screenful.
const FIT = () => {
  const bad = []
  const h = innerHeight
  for (const [what, el] of [
    ['map', document.querySelector('#map')],
    ['start button', document.querySelector('#controls .primary, #controls button')],
  ]) {
    if (!el) continue // some games start with a tap on the map itself
    const r = el.getBoundingClientRect()
    if (r.top < -1 || r.bottom > h + 1 || r.left < -1 || r.right > innerWidth + 1) bad.push(`the ${what} isn’t all in view: ${Math.round(r.top)}-${Math.round(r.bottom)} of ${h}px`)
  }
  return bad
}

// A daily game, from the how-to-play sheet to the results.
async function daily(game, { page, look, touch, screen, bad }, base) {
  await page.goto(base + 'games/' + game + '/#practice/smoke')
  const gotIt = page.locator('#sheet [data-act="close"]').first()
  await gotIt.waitFor({ timeout: 10000 })
  await look('how to play')
  await gotIt.click()
  if (await page.locator('#sheet[open]').count()) bad.push('the how-to-play sheet didn’t close')
  // Through the opening moments to where the player takes over.
  const skip = page.locator('#controls [data-act="skipintro"]')
  if (await skip.count()) await skip.click({ timeout: 1000 }).catch(() => {})
  await skip.waitFor({ state: 'detached', timeout: 10000 })
  await look('ready')
  if (checkFit && touch) await look('ready', FIT)
  if (screen === 'small phone') {
    // The narrowest phones people still carry.
    await page.setViewportSize({ width: 360, height: 640 })
    return look('ready, 360px wide')
  }
  await PLAY[game](page, touch)
  await page.locator('#controls [data-act="share"]').waitFor({ timeout: 30000 })
  await warp(page, false)
  await look('results')
  const said = await page.locator('#call').innerText()
  if (!/\d/.test(said)) bad.push('the results have no score: ' + said.slice(0, 60))
}

const RUN = { hub, floodlight, ...Object.fromEntries(Object.keys(PLAY).map((game) => [game, (...a) => daily(game, ...a)])) }

async function play(browser, base, name, screen) {
  const { context, page, errors } = await visitor(browser, SCREENS[screen])
  const bad = []
  const look = async (when, fn = LAYOUT) => bad.push(...(await page.evaluate(fn)).map((b) => when + ': ' + b))
  try {
    await page.addInitScript(clock)
    await RUN[name]({ page, look, touch: !!SCREENS[screen].hasTouch, screen, bad }, base)
  } catch (e) {
    bad.push(String(e.message || e).split('\n')[0])
  } finally {
    // SHOTS=folder keeps a picture of anything that went wrong.
    if (bad.length && process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}-${screen.replace(' ', '-')}.png` }).catch(() => {})
    await context.close()
  }
  return [...bad, ...errors.map((e) => 'script error: ' + e)]
}

// The arcade floor: walk to a cabinet, put a coin in, and come back out.
async function hub({ page, look }, base) {
  await page.goto(base)
  await look('arcade floor')
  const card = (act) => page.locator(`#card [data-act="${act}"]`)
  await card('next').click()
  for (let i = 0; i < 12 && !(await card('play').count()); i++) await card('next').click()
  await card('play').click()
  await page.waitForURL(/\/games\/[a-z-]+\/$/, { timeout: 15000 })
  await page.locator('#to-arcade svg').waitFor({ timeout: 10000 })
  await page.locator('#sheet [data-act="close"]').first().click({ timeout: 10000 })
  await page.locator('#to-arcade').click()
  await card('play').waitFor({ timeout: 15000 })
  // A game whose day is all played out sends its player to Today's round.
  await page.goto(base + 'games/herd/')
  await page.evaluate(() => (location.href = '../../#today'))
  await page.locator('#round[open]').waitFor({ timeout: 10000 })
}

// Floodlight is a story, so it has no practice level: start the first mission,
// fire a few shots, then stand still until the wall wins.
async function floodlight({ page, look, touch }, base) {
  await page.goto(base + 'games/floodlight/')
  await page.locator('#to-arcade svg').waitFor({ timeout: 10000 })
  await look('title')
  const on = () => page.evaluate(() => __floodlight.screen)
  for (let i = 0; i < 12 && (await on()) !== 'raid'; i++) {
    const sheet = page.locator('#sheet[open] [data-act="close"]').first()
    if (await sheet.count()) await sheet.click()
    else await page.locator('#overlay .primary:visible, #overlay .gold:visible').first().click({ timeout: 5000 })
  }
  if ((await on()) !== 'raid') throw new Error('never got to the first fight, only to: ' + (await on()))
  await page.waitForFunction(() => __floodlight.raid.phase === 'fight', null, { timeout: 10000 })
  const at = await onScreen(page, '#game', [[0.4, 0.5], [0.6, 0.4]])
  for (const p of at) await (touch ? page.touchscreen.tap(...p) : page.mouse.click(...p))
  await page.waitForFunction(() => __floodlight.raid.stats.shots > 0, null, { timeout: 5000 })
  await warp(page, true)
  await page.waitForFunction(() => __floodlight.screen !== 'raid', null, { timeout: 30000 })
  await warp(page, false)
  if (!(await page.locator('#overlay button:visible').count())) throw new Error('the fight ended with nothing to press')
}

const { url, stop } = await site(address)
const browser = await launch()
const jobs = []
for (const screen of Object.keys(SCREENS))
  for (const name of [...Object.keys(PLAY), 'floodlight', 'hub'])
    if ((!only.length || only.includes(name)) && (screen !== 'small phone' || PLAY[name])) jobs.push({ name: `${screen}: ${name}`, run: () => play(browser, url, name, screen) })
const failed = await pool(jobs, 4)
await browser.close()
await stop()
if (failed) {
  console.error(failed + ' play-through(s) failed')
  process.exit(1)
}
