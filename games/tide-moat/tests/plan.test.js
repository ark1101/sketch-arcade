import test from 'node:test'
import assert from 'node:assert/strict'
import { makeBeach, CELL, GW, GH, idx } from '../src/beach.js'
import { newTide, play, validStep, pathLength } from '../src/tide.js'
import { encodeSteps, decodeSteps } from '../src/codec.js'
import { solve } from '../src/solver.js'
import { trench, within, cost, whereabouts, touches, foresee, outlook, leansOn, sidesHit, MIN_TRENCH } from '../src/plan.js'
import { newLog, replay, worst, advice } from '../src/report.js'
import { steps as howSteps } from '../src/howto.js'
import { looks } from '../src/sprites.js'
import { bestOther, finishedSave, keyFor, write } from '../src/store.js'

const DAYS = ['2026-12-23', '2026-12-24', '2027-01-08', '2027-03-02']
const NONE = [[], [], [], []]

// A scribble that's different every time but never by chance.
const wobble = (seed, n) => Array.from({ length: n }, (_, i) => [120 + Math.sin(seed + i * 0.7) * 90, 40 + ((i * 7 + seed * 13) % 210)])

test('a trench is always one the rules and the share code take, and never longer than the spade', () => {
  for (let seed = 0; seed < 40; seed++)
    for (const left of [150, 80, 41.3, 12, 7]) {
      const p = trench(wobble(seed, 2 + (seed % 25)), left)
      assert.ok(p, `scribble ${seed} with ${left}`)
      assert.ok(p.every(([x, y]) => Number.isInteger(x) && Number.isInteger(y)))
      assert.ok(validStep([p]))
      assert.ok(cost(p) <= left + 0.5, `${cost(p)} is more than ${left}`)
      const steps = [[p], [], [], []]
      assert.deepEqual(decodeSteps(encodeSteps(steps))[0], [p], 'it comes back out of a link as it went in')
    }
})

test('a trench dug with the keys keeps its bends', () => {
  const bends = [[100, 60], [140, 60], [140, 100]]
  assert.deepEqual(trench(bends, 150), bends)
  // And stops where the spade does.
  const short = trench(bends, 60)
  assert.deepEqual(short.slice(0, 2), bends.slice(0, 2))
  assert.ok(Math.abs(short[2][1] - 80) <= 1)
})

test('too little to dig is no trench', () => {
  assert.equal(trench([[50, 50]], 150), null)
  assert.equal(trench([[50, 50], [50 + MIN_TRENCH - 2, 50]], 150), null)
  assert.equal(trench([[50, 50], [120, 50]], 0), null)
  assert.ok(pathLength(within([[0, 0], [30, 0], [30, 30]], 40)) <= 40.001)
})

test('a spot is told from the castle, in steps of the arrow keys', () => {
  const b = makeBeach(DAYS[0]),
    c = b.castleBox
  assert.equal(whereabouts(b, [(c.x0 + 1) * CELL, (c.y0 + 1) * CELL]), 'on the castle')
  assert.equal(whereabouts(b, [c.x0 * CELL - 12, (c.y0 + 1) * CELL]), '3 left from the castle')
  assert.equal(whereabouts(b, [(c.x1 + 1) * CELL + 8, c.y0 * CELL - 20]), '2 right and 5 up from the castle')
})

test('water beside the castle is told by the side it’s on', () => {
  const b = makeBeach(DAYS[0]),
    c = b.castleBox,
    t = newTide(b)
  const mask = new Uint8Array(GW * GH)
  assert.deepEqual(sidesHit(touches(b, t.castle, mask)), [])
  mask[idx(c.x0 + 2, c.y1 + 1)] = 1
  assert.deepEqual(sidesHit(touches(b, t.castle, mask)), ['front'])
  mask[idx(c.x0 - 1, c.y0 + 2)] = 1
  assert.deepEqual(sidesHit(touches(b, t.castle, mask)), ['front', 'left'])
})

test('looking ahead changes nothing, and sees the stream coming', () => {
  const b = makeBeach(DAYS[0]),
    t = newTide(b)
  const was = JSON.stringify([[...t.height], [...t.water], [...t.castle], t.tick, t.dug, t.paths])
  const none = foresee(b, t, [])
  while (!none.run(50));
  const turned = foresee(b, t, solve(b).steps[0])
  while (!turned.run(50));
  assert.equal(JSON.stringify([[...t.height], [...t.water], [...t.castle], t.tick, t.dug, t.paths]), was)
  assert.ok(sidesHit(none.hit).length, 'left alone, the stream eats into the castle')
  assert.deepEqual(sidesHit(turned.hit), [], 'turned aside, it doesn’t')
  // A little at a time comes to the same as all at once.
  const whole = foresee(b, t, [])
  whole.run(1000)
  assert.deepEqual(whole.hit, none.hit)
})

test('a stream that nibbles at the castle and drains away isn’t said to miss it', () => {
  for (const day of ['2027-01-09', '2027-01-12']) {
    const b = makeBeach(day),
      { steps } = solve(b)
    const { log } = replay(b, steps)
    assert.ok(log.waves[0].stream > 0.9 && !log.waves[0].sea, day + ': the stream alone takes a little in the first wave')
    const f = foresee(b, newTide(b), steps[0])
    while (!f.run(12));
    assert.deepEqual(sidesHit(f.hit), ['back'], day)
  }
})

test('the outlook says what’s in the way, in words', () => {
  const calm = { front: 0, back: 0, left: 0, right: 0 }
  assert.deepEqual(outlook(1, calm, null), { wave: { ok: true, text: 'Wave 1 stays off the castle' }, stream: null })
  assert.equal(outlook(2, calm, null, true).wave.text, 'Wave 2 stays off, if your walls hold')
  assert.equal(outlook(4, { ...calm, left: 2 }, null, true).wave.text, 'Wave 4 reaches at least the left side')
  assert.match(outlook(4, { ...calm, front: 9, left: 2, right: 2 }, null).wave.text, /at least the front, /)
  const bad = outlook(3, { ...calm, front: 4, left: 1 }, { left: 0, hit: { ...calm, back: 2 } })
  assert.equal(bad.wave.ok, false)
  assert.equal(bad.wave.text, 'Wave 3 reaches the front and left side')
  assert.equal(bad.stream.text, 'The stream eats into the back')
  assert.equal(outlook(1, calm, { left: 9, hit: calm }).stream, null, 'it waits until the forecast is done')
})

test('a wave leans on a wall it comes right up to', () => {
  const heap = new Float32Array(GW * GH),
    reach = new Uint8Array(GW * GH)
  heap[idx(20, 40)] = 2
  assert.equal(leansOn(heap, reach), false)
  reach[idx(20, 41)] = 1
  assert.equal(leansOn(heap, reach), true)
})

test('a watched tide scores the same as an unwatched one, and every grain is accounted for', () => {
  for (const day of DAYS) {
    const b = makeBeach(day)
    for (const steps of [NONE, solve(b).steps]) {
      const plain = play(b, steps),
        seen = replay(b, steps)
      assert.equal(seen.score, plain.score, day)
      assert.deepEqual([...seen.tide.castle], [...plain.tide.castle])
      const lost = seen.log.waves.reduce((n, w) => n + w.lost, 0)
      assert.ok(Math.abs(lost - (100 - seen.score)) <= 1, `${day}: ${lost} lost, ${seen.score} standing`)
      for (const w of seen.log.waves) {
        assert.ok(Math.abs(w.sea + w.stream - w.lost) < 1e-6)
        assert.ok(Math.abs(Object.values(w.sides).reduce((a, n) => a + n, 0) - w.lost) < 1e-6)
      }
    }
  }
  assert.equal(replay(makeBeach(DAYS[0]), 'nonsense'), null)
})

test('the results name the wave that did the harm and what to try', () => {
  const b = makeBeach(DAYS[0])
  const log = newLog(b, newTide(b))
  assert.equal(worst(log), null)
  assert.match(advice({ log, score: 100 }, 0), /not a grain/)
  Object.assign(log.waves[2], { lost: 12, sea: 12, over: 5 })
  log.waves[2].sides.left = 12
  assert.deepEqual(worst(log), { wave: 3, lost: 12, side: 'left', by: 'sea', over: 5 })
  assert.match(advice({ log, score: 88 }, 10), /^Wave 3 did the worst of it: 12% gone, mostly on the left side\. It came over the wall\./)
  assert.match(advice({ log, score: 88 }, 90), /90 of digging to spare/)
  Object.assign(log.waves[2], { sea: 2, stream: 10 })
  assert.match(advice({ log, score: 88 }, 90), /^The stream did the worst of it.*Catch it above the castle/)
})

test('every builder has hair, skin and a top to wear', () => {
  const names = new Set(Array.from({ length: 80 }, (_, i) => makeBeach('smoke' + i).builder))
  assert.ok(names.size > 5)
  for (const name of names) assert.ok(Object.values(looks(name)).every((c) => /^#/.test(c)), name)
})

test('how to play is a few short lines, with the keys only where there are some', () => {
  for (const touch of [true, false]) {
    const s = howSteps(touch)
    assert.equal(s.length, 4)
    for (const { text, draw } of s) {
      assert.equal(typeof draw, 'function')
      assert.ok(text.replace(/<[^>]+>/g, '').length < 110, text)
    }
    assert.equal(/arrow keys/.test(s[0].text), !touch)
  }
})

test('the best of the other days, if there is one', () => {
  const held = new Map()
  globalThis.localStorage = { get length() { return held.size }, key: (i) => [...held.keys()][i], getItem: (k) => held.get(k) ?? null, setItem: (k, v) => held.set(k, v) }
  assert.equal(bestOther('2026-12-23'), null)
  held.set('tide-moat:1:2026-12-20', JSON.stringify({ steps: NONE, done: true, score: 71 }))
  held.set('tide-moat:1:2026-12-21', JSON.stringify({ steps: NONE, done: true, score: 40 }))
  held.set('tide-moat:1:2026-12-22', JSON.stringify({ steps: [[]] }))
  held.set('tide-moat:1:2026-12-23', JSON.stringify({ steps: NONE, done: true, score: 99 }))
  assert.equal(bestOther('2026-12-23').score, 71)
  assert.equal(bestOther('2026-12-20').score, 99, 'a day a link brings back has the later ones to beat too')
  delete globalThis.localStorage
})

test('a day finished in another tab is found, and one under way isn’t', () => {
  const kept = {}
  globalThis.localStorage = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => (kept[k] = v) }
  assert.equal(finishedSave('2026-12-15'), null)
  write(keyFor('2026-12-15'), { steps: [[]], drafts: [] })
  assert.equal(finishedSave('2026-12-15'), null)
  write(keyFor('2026-12-15'), { steps: NONE, done: true, score: 40 })
  assert.equal(finishedSave('2026-12-15').score, 40)
  delete globalThis.localStorage
})
