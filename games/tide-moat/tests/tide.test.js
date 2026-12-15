import test from 'node:test'
import assert from 'node:assert/strict'
import { makeBeach, carve, idx, GW, GH, WAVES, CELL, polyDist2 } from '../src/beach.js'
import { newTide, dig, step, play, flood, preview, SPADE } from '../src/tide.js'
import { encodeSteps, decodeSteps } from '../src/codec.js'
import { dayShift, parseHash } from '../src/rng.js'
import { solve } from '../src/solver.js'
import { shareText, partLine } from '../src/store.js'

const days = (n, from = '2026-12-01') => Array.from({ length: n }, (_, i) => dayShift(from, i))
const NONE = [[], [], [], []]

test('the same day always builds the same beach', () => {
  const a = makeBeach('2026-12-15'),
    b = makeBeach('2026-12-15')
  assert.deepEqual([...a.ground], [...b.ground])
  assert.deepEqual(a.tide, b.tide)
  assert.equal(a.name, b.name)
  assert.notDeepEqual([...a.ground], [...makeBeach('2026-12-16').ground])
})

test('every beach is fair', () => {
  for (const day of days(60)) {
    const b = makeBeach(day)
    const c = b.castleBox
    assert.ok(b.ok, day)
    assert.ok(c.x0 >= 3 && c.x1 <= GW - 4, day + ': the castle is jammed against an edge')
    // The stream runs straight into the castle.
    assert.ok(polyDist2(b.cx, b.cy, b.stream) < 1.5, day + ': the stream misses the castle')
    // No rock within four cells of the castle, so there's room to dig round it.
    for (let y = c.y0 - 4; y <= c.y1 + 4; y++)
      for (let x = c.x0 - 4; x <= c.x1 + 4; x++) if (x >= 0 && x < GW) assert.equal(b.rock[idx(x, y)], 0, day + ': a rock by the castle')
    // Each wave reaches higher than the last, and the last one reaches the castle.
    for (let w = 1; w < WAVES; w++) assert.ok(b.tide[w].peak > b.tide[w - 1].peak, day)
    const reach = flood(b.ground.map((h, i) => h + b.castle[i]), b.tide[WAVES - 1].peak)
    let touches = false
    for (let x = c.x0; x <= c.x1; x++) if (reach[idx(x, c.y1 + 1)]) touches = true
    assert.ok(touches, day + ': high tide never reaches the castle')
  }
})

test('the tide replays exactly from its trenches', () => {
  const b = makeBeach('2026-12-15')
  const best = solve(b)
  const a = play(b, best.steps),
    again = play(b, decodeSteps(encodeSteps(best.steps)))
  assert.equal(a.score, again.score)
  assert.deepEqual([...a.tide.castle], [...again.tide.castle])
  assert.deepEqual([...a.tide.water], [...again.tide.water])
})

test('left alone, the castle washes away', () => {
  for (const day of days(8, '2026-11-01')) {
    const res = play(makeBeach(day), NONE)
    assert.ok(res.finished)
    assert.ok(res.score <= 45, day + ': ' + res.score + '% still standing with no digging')
  }
})

test('a plain beachcomber saves most of every castle', () => {
  for (const day of days(8, '2026-12-08')) {
    const best = solve(makeBeach(day))
    assert.ok(best, day + ': no plan')
    assert.ok(best.score >= 85, day + ': only ' + best.score + '% saved')
  }
})

test('trenches heap their sand on the castle side', () => {
  const b = makeBeach('2026-12-15')
  const c = b.castleBox
  const y = (c.y1 + 5) * CELL + 2
  const { trench, wall } = carve(b, [
    [
      [(c.x0 - 2) * CELL, y],
      [(c.x1 + 2) * CELL, y],
    ],
  ])
  let above = 0,
    below = 0
  for (let i = 0; i < wall.length; i++) {
    if (!wall[i]) continue
    if (Math.floor(i / GW) < c.y1 + 5) above++
    else below++
    assert.equal(trench[i], 0)
  }
  assert.ok(above > 10 && below === 0)
  // A second pass heaps the wall twice as high.
  const t = newTide(b)
  const p = [
    [(c.x0 - 2) * CELL, y],
    [(c.x1 + 2) * CELL, y],
  ]
  dig(b, t, [p])
  const once = Math.max(...t.heap)
  dig(b, t, [p])
  assert.ok(Math.max(...t.heap) > once * 1.9)
})

test('the spade runs out', () => {
  const b = makeBeach('2026-12-15')
  const long = [
    [10, 100],
    [230, 100],
  ]
  assert.equal(play(b, [[long]]), null, 'a trench longer than the spade is refused')
  const t = newTide(b)
  assert.ok(dig(b, t, [[[10, 100], [150, 100]]]), 'a 140 pixel trench fits the first 150')
  assert.equal(dig(b, t, [[[10, 140], [80, 140]]]), false)
  // Unused digging carries over to the next wave.
  for (let k = 0; k < 300; k++) step(b, t)
  assert.equal(t.spade, SPADE[0] + SPADE[1])
})

test('the preview matches what gets dug', () => {
  const b = makeBeach('2026-12-20')
  const t = newTide(b)
  const p = [
    [40, 200],
    [120, 210],
  ]
  const look = preview(b, t, [p])
  dig(b, t, [p])
  assert.deepEqual([...look.height], [...t.height])
})

test('share links carry the trenches', () => {
  const steps = [[[[10, 20], [40, 60], [41, 99]]], [], [[[5, 5], [9, 9]], [[200, 300], [180, 250]]], []]
  assert.deepEqual(decodeSteps(encodeSteps(steps)), steps)
  assert.deepEqual(decodeSteps(''), [[]])
  assert.equal(decodeSteps('A~B~C~D~E'), null)
  const h = parseHash('#day/2026-12-10/87/' + encodeSteps(steps), '2026-12-15')
  assert.equal(h.day, '2026-12-10')
  assert.equal(h.target, 87)
  assert.deepEqual(decodeSteps(h.digs), steps)
  assert.equal(parseHash('#day/2027-01-01/50', '2026-12-15').day, '2026-12-15')
})

test('the share text shows the towers', () => {
  assert.equal(partLine([1, 0.5, 0.1, 0.9, 1, 1]), '🟨🟧🌊🟨🟨')
  const text = shareText({ title: 'Dec 15', score: 87, parts: [1, 1, 1, 0.5, 1, 1], url: 'https://x/#day/2026-12-15/87' })
  assert.match(text, /Tide Moat · Dec 15/)
  assert.match(text, /87% of the castle/)
})
