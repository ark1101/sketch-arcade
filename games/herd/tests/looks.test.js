import test from 'node:test'
import assert from 'node:assert/strict'
import { makeField, fenceY, SHEEP } from '../src/field.js'
import { newHerd, play, scoreOf, LIMIT, TPS } from '../src/flock.js'
import { solve } from '../src/solver.js'
import { strays, through } from '../src/strays.js'
import { legs, advice, share, mmss } from '../src/report.js'
import { track, growth } from '../src/paint.js'
import { dayShift } from '../src/rng.js'
import { finishedSave, keyFor, write } from '../src/store.js'

const DAY = '2026-12-15' // an ordinary black sheep
const TUESDAY = '2026-12-22' // the stubborn one

test('a flock together has no strays; one off alone is pointed out', () => {
  const f = makeField(DAY)
  const h = newHerd(f)
  assert.deepEqual(strays(f, h), [])
  h.sheep[3].x = h.sheep[3].x > 120 ? 20 : 220
  assert.deepEqual(strays(f, h), [3])
  const before = JSON.stringify(h)
  strays(f, h)
  through(f, h)
  assert.equal(JSON.stringify(h), before, 'looking changes nothing')
})

test('a flock split down the middle is not a dozen arrows, and the last few out are always shown', () => {
  const f = makeField(DAY)
  const h = newHerd(f)
  h.sheep.forEach((s, i) => (s.x = i < 6 ? 30 : 210))
  assert.deepEqual(strays(f, h), [])
  const late = newHerd(f)
  late.sheep.forEach((s, i) => (s.penned = i > 1 ? 1 : 0))
  assert.deepEqual(strays(f, late), [0, 1])
})

test('counting them through a gate', () => {
  const f = makeField(DAY)
  const h = newHerd(f)
  assert.equal(through(f, h), 0)
  for (const s of h.sheep.slice(0, 7)) s.y = fenceY(f.fences[0], s.x) - 10
  assert.equal(through(f, h), 7)
  h.gate = 2
  assert.equal(through(f, h), 0, 'then it counts the ones in the pen')
})

test('the legs of a run add up to the whole of it', () => {
  const f = makeField(DAY)
  const run = solve(f, { tries: 3 })
  const res = play(f, run.log)
  const cut = legs(res)
  assert.equal(cut.reduce((n, l) => n + l.ticks, 0), res.herd.tick)
  assert.deepEqual(cut.map((l) => l.name), ['Gate 1', 'Gate 2', 'Pen'])
  assert.equal(cut.at(-1).done, res.all)
  assert.ok(Math.abs(share(LIMIT) - 100) < 1e-9)
  // Nobody touched the dog: all of it went on the first gate.
  const idle = legs(play(f, []))
  assert.deepEqual(idle, [{ name: 'Gate 1', ticks: LIMIT, done: false }])
  // Both gates in the same moment.
  assert.deepEqual(legs({ gates: [900], herd: { tick: 1200, gate: 2 }, all: true }).map((l) => l.name), ['Gate 2', 'Pen'])
})

test('the advice fits the run', () => {
  const at = (day, penned, gate = 2, gates = [600, 1500], tick = LIMIT) => {
    const f = makeField(day)
    const h = newHerd(f)
    h.sheep.forEach((s, i) => (s.penned = penned(i, f) ? 1 : 0))
    h.gate = gate
    h.tick = tick
    return advice(f, { herd: h, gates, ...scoreOf(h) })
  }
  const all = at(DAY, () => true, 2, [600, 1500], 2000)
  assert.match(all, /second gate: 0:30.*worth 50/s)
  assert.match(at(TUESDAY, (i, f) => i !== f.black), /Only the black sheep.*200/s)
  const f = makeField(DAY)
  assert.ok(at(DAY, (i) => i > 1).startsWith(f.names[0] + ' and ' + f.names[1] + ' stayed out. That’s 200 points'))
  assert.match(at(DAY, () => false, 0, []), /first gate/)
  assert.match(at(DAY, (i) => i > 5), /6 stayed out, worth 600/)
  assert.equal(mmss(61 * TPS), '1:01')
})

test('the worn track goes from the flock to the pen without a break, round everything', () => {
  for (let k = 0; k < 40; k++) {
    const f = makeField(dayShift(DAY, k))
    const path = track(f)
    for (let i = 1; i < path.length; i++) assert.ok(Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]) < 4, f.seed + ': a gap in the track')
    for (const o of f.obstacles) if (o.kind === 'pond') for (const [x, y] of path) assert.ok(Math.hypot(x - o.x, y - o.y) > o.r - 1, f.seed + ': the track goes through the pond')
    for (const p of growth(f)) assert.ok(p.x >= 0 && p.y >= 3)
  }
  assert.equal(makeField(DAY).start.length, SHEEP)
})

test('a day finished in another tab is found, and one under way isn’t', () => {
  const kept = {}
  globalThis.localStorage = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => (kept[k] = v) }
  assert.equal(finishedSave('2026-12-15'), null)
  write(keyFor('2026-12-15'), { log: [], tick: 300 })
  assert.equal(finishedSave('2026-12-15'), null)
  write(keyFor('2026-12-15'), { log: [], tick: 900, done: true, score: 700 })
  assert.equal(finishedSave('2026-12-15').score, 700)
  delete globalThis.localStorage
})
