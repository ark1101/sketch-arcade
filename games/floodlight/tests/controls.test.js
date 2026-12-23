import test from 'node:test'
import assert from 'node:assert/strict'
import { snapTap, targets } from '../src/aim.js'
import { newRaid, step, hitTest, hitBox, hostile, KIND } from '../src/sim.js'
import { standing, medals, starTip, lossTip } from '../src/report.js'
import { forePlaces, FORE_SPEED } from '../src/scenes.js'
import { MISSIONS } from '../src/story.js'
import { AW } from '../src/pixel.js'

const IDLE = { duck: false, shots: [], flash: false }
// A raid run on until someone's showing.
function upTo(area, when, max = 900) {
  const raid = newRaid(area)
  for (let i = 0; i < max && !when(raid); i++) {
    raid.events.length = 0
    step(raid, { ...IDLE, duck: true })
  }
  assert.ok(when(raid), 'nobody turned up')
  return raid
}
const market = MISSIONS[0].areas[1]
const showing = (raid) => raid.enemies.filter((e) => hostile(e) && !e.dead && hitBox(raid, e))

test('a tap just beside someone counts as a tap on them', () => {
  const raid = upTo(market, (r) => showing(r).length > 0)
  const e = showing(raid)[0]
  const [x, y, w, h] = hitBox(raid, e)
  const near = [Math.round(x + w + 5), Math.round(y + h / 2)]
  assert.equal(hitTest(raid, ...near), null, 'the tap itself should miss')
  const at = snapTap(raid, ...near, 10)
  assert.equal(hitTest(raid, ...at)?.e, e)
})

test('a tap that lands, or lands nowhere near, is left alone', () => {
  const raid = upTo(market, (r) => showing(r).length > 0)
  const [x, y, w, h] = hitBox(raid, showing(raid)[0])
  const on = [Math.round(x + w / 2), Math.round(y + h / 2)]
  assert.deepEqual(snapTap(raid, ...on, 10), on)
  assert.deepEqual(snapTap(raid, 4, 4, 10), [4, 4])
})

test('a snapped tap never lands on a picker', () => {
  const raid = upTo(market, (r) => r.enemies.some((e) => e.kind === 'scav' && !e.dead && hitBox(r, e)), 6000)
  const [x, y, w, h] = hitBox(raid, raid.enemies.find((e) => e.kind === 'scav' && !e.dead && hitBox(raid, e)))
  for (let dx = -14; dx <= w + 14; dx += 2)
    for (let dy = -14; dy <= h + 14; dy += 4) {
      const p = [Math.round(x + dx), Math.round(y + dy)]
      if (hitTest(raid, ...p)?.e.kind === 'scav') continue
      assert.notEqual(hitTest(raid, ...snapTap(raid, ...p, 10))?.e.kind, 'scav')
    }
  assert.ok(targets(raid, { crates: true }).every((q) => q.e?.kind !== 'scav'))
})

test('the stars as they stand match the ones paid out', () => {
  assert.equal(standing({ shots: 0, hits: 0, hurt: 0 }).stars, 3)
  assert.equal(standing({ shots: 10, hits: 7, hurt: 0 }).stars, 2)
  assert.equal(standing({ shots: 10, hits: 9, hurt: 1 }).stars, 2)
  assert.equal(standing({ shots: 10, hits: 9, hurt: 2 }).stars, 1)
  assert.deepEqual(medals({ stars: 2 }).map((m) => m.won), [true, true, false])
})

test('the tip after a fight names what cost you the star', () => {
  assert.match(starTip({ stars: 1, accuracy: 0.4, maxCombo: 3 }, 0), /40% of your shots.*60%/)
  assert.match(starTip({ stars: 1, accuracy: 0.9, maxCombo: 3 }, 2), /hit twice/)
  assert.match(starTip({ stars: 2, accuracy: 0.9, maxCombo: 3 }, 1), /One hit/)
  // Rounding never says you had what you needed.
  assert.match(starTip({ stars: 1, accuracy: 0.599, maxCombo: 3 }, 0), /59%/)
  for (const kind of Object.keys(KIND)) assert.match(lossTip('down', { kind, name: 'HERON' }), /\.$/)
  assert.match(lossTip('timeout'), /clock/)
})

test('what sweeps past in front is out of the picture during every fight', () => {
  for (const m of MISSIONS)
    for (const a of m.areas) {
      if (a.scroll) continue
      const cams = a.beats.map((b) => b.cam ?? 0)
      for (const at of forePlaces(cams)) for (const cam of cams) assert.ok(Math.abs(at - FORE_SPEED * cam - AW / 2) > AW / 2 + 35, a.name)
    }
})
