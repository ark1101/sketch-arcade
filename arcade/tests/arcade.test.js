import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { ATTRACTIONS, GAMES, layout, cameraFor, legacyTarget, playable, dayOf } from '../games.js'
import { textWidth } from '../pixel.js'

const root = fileURLToPath(new URL('../../', import.meta.url))

// A canvas that only records what is drawn, so the attract screens can run here.
function stubCanvas() {
  const calls = []
  const ctx = new Proxy(
    { calls, globalAlpha: 1 },
    {
      get: (o, k) => (k in o ? o[k] : (...args) => calls.push([k, args])),
      set: (o, k, v) => ((o[k] = v), true),
    },
  )
  return { width: 0, height: 0, getContext: () => ctx, ctx }
}
globalThis.document = { createElement: () => stubCanvas() }

test('every machine has a place on the floor, left to right, without overlaps', () => {
  const { items, width } = layout()
  assert.equal(items.length, ATTRACTIONS.length)
  for (let i = 1; i < items.length; i++) assert.ok(items[i].x >= items[i - 1].x + items[i - 1].w + 8, items[i].id)
  assert.ok(width > items.at(-1).x + items.at(-1).w)
  assert.equal(new Set(items.map((it) => it.id)).size, items.length, 'ids are unique')
})

test('playable games exist on disk, and the rest are marked coming soon', () => {
  assert.ok(GAMES.some(playable.bind(null)) || GAMES.some((g) => g.status === 'play'))
  for (const g of GAMES) {
    assert.ok(['play', 'soon'].includes(g.status), g.id)
    if (g.status === 'play') assert.ok(existsSync(root + g.href + 'index.html'), g.href + 'index.html exists')
    else assert.equal(g.href, undefined, g.id + ' has no page yet')
    for (const line of g.marquee) assert.ok(textWidth(line, 'big') <= 52, g.id + ' marquee fits: ' + line)
    for (const k of ['tagline', 'blurb', 'draw', 'twist', 'color', 'side']) assert.ok(g[k], g.id + ' has ' + k)
  }
})

test('the camera stays inside the room', () => {
  assert.equal(cameraFor(0, 300, 1000), 150)
  assert.equal(cameraFor(990, 300, 1000), 850)
  assert.equal(cameraFor(500, 300, 1000), 500)
  assert.equal(cameraFor(500, 1200, 1000), 500)
})

test('old Frame Job links at the site root still land in the game', () => {
  assert.equal(legacyTarget('#night/2026-12-15/838/abc'), 'games/frame-job/#night/2026-12-15/838/abc')
  assert.equal(legacyTarget('#practice/k3x9ab12'), 'games/frame-job/#practice/k3x9ab12')
  assert.equal(legacyTarget('#endless'), 'games/frame-job/#endless')
  assert.equal(legacyTarget('#nightly'), null)
  assert.equal(legacyTarget(''), null)
})

test('days are local calendar days', () => {
  assert.equal(dayOf(new Date(2026, 11, 5, 23, 59)), '2026-12-05')
})

test('every attract screen draws for a whole loop without errors', async () => {
  const { drawScreen, SW, SH } = await import('../screens.js')
  for (const g of GAMES) {
    const c = stubCanvas()
    for (let t = 0; t < 12; t += 0.37) drawScreen(c.ctx, g.id, t, { label: 'DEMO', title: 'X' })
    const bad = c.ctx.calls.filter(([k, a]) => k === 'fillRect' && a.some((v) => !Number.isFinite(v)))
    assert.equal(bad.length, 0, g.id + ' draws only finite rectangles')
    assert.ok(c.ctx.calls.length > 100, g.id + ' draws something')
  }
  assert.equal(SW, 38)
  assert.equal(SH, 32)
})

test('the blinking labels on the cabinet screens fit inside them', async () => {
  const { fitsScreen } = await import('../screens.js')
  const { SCREEN_LABELS } = await import('../scene.js')
  for (const label of Object.values(SCREEN_LABELS)) assert.ok(fitsScreen(label), label + ' fits')
  assert.ok(!fitsScreen('PRESS START'))
})
