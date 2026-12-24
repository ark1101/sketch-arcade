import test from 'node:test'
import assert from 'node:assert/strict'
import { finishedSave, keyFor } from '../src/store.js'
import { makeField, blockedAt, beetleAt, ANTS } from '../src/field.js'
import { newColony, setTrail, step, play, LIMIT } from '../src/colony.js'
import { encodeSteps, decodeSteps } from '../src/codec.js'
import { dayShift, parseHash } from '../src/rng.js'
import { plan, solve } from '../src/solver.js'
import { shareText, crumbLine } from '../src/store.js'

const days = (n, from = '2026-12-01') => Array.from({ length: n }, (_, i) => dayShift(from, i))

test('the same day always builds the same garden', () => {
  assert.equal(JSON.stringify(makeField('2026-12-15')), JSON.stringify(makeField('2026-12-15')))
  assert.notEqual(JSON.stringify(makeField('2026-12-15')), JSON.stringify(makeField('2026-12-16')))
})

test('every garden is fair', () => {
  for (const day of days(60)) {
    const f = makeField(day)
    assert.equal(f.gaps.length, 6, day)
    // Each gap is open in the middle, and the nest, food and beetle stand clear.
    for (const g of f.gaps) assert.ok(!blockedAt(f, g.x, g.y, false, 1), day + ': a gap is blocked')
    assert.ok(!blockedAt(f, f.nest.x, f.nest.y, true, 4), day + ': the nest is under something')
    assert.ok(!blockedAt(f, f.food.x, f.food.y, true, 4), day + ': the food is under something')
    assert.equal(f.rainPuddles.length, 2)
    assert.ok(f.rain > 0 && f.rain < LIMIT)
    for (let t = 0; t < 600; t += 37) {
      const b = beetleAt(f, t)
      assert.ok(!blockedAt(f, b.x, b.y, true, 2), day + ': the beetle walks through a pebble')
    }
  }
})

test('a plain forager feeds the nest in every garden', () => {
  for (const day of days(16)) {
    const f = makeField(day)
    const res = solve(f)
    assert.ok(res, day + ': no trail found')
    assert.ok(res.finished)
    assert.ok(res.crumbs >= 80, day + ': only ' + res.crumbs + ' crumbs')
  }
})

test('the afternoon pauses for the trail home, then for the rain', () => {
  const f = makeField('2026-12-15')
  const res = solve(f)
  assert.deepEqual(
    res.stops.map((s) => s.why),
    ['food', 'rain', 'done'],
  )
  assert.equal(res.stops[1].tick, f.rain)
  assert.equal(res.colony.tick, LIMIT)
  assert.equal(res.colony.released, ANTS)
})

test('afternoons replay exactly, through a share link', () => {
  const f = makeField('2026-12-15')
  const { steps, score } = solve(f)
  const code = encodeSteps(steps)
  assert.match(code, /^[A-Za-z0-9_.~-]+$/)
  const again = play(f, decodeSteps(code))
  assert.equal(again.score, score)
  assert.deepEqual(
    again.colony.ants.map((a) => [a.x, a.y]),
    play(f, steps).colony.ants.map((a) => [a.x, a.y]),
  )
  const h = parseHash('#day/2026-12-15/' + score + '/' + code, '2026-12-16')
  assert.equal(h.digs, code)
  assert.equal(decodeSteps('o@@'), null)
})

test('ants coming the other way jam a shared trail', () => {
  let apart = 0,
    shared = 0
  for (const day of ['2026-12-10', '2026-12-14', '2026-12-18']) {
    const f = makeField(day)
    const p = plan(f)
    apart += play(f, [[[0, p.out]], [[1, p.home]], []]).crumbs
    shared += play(f, [[[0, p.out]], [[1, p.out.slice().reverse()]], []]).crumbs
  }
  assert.ok(shared < apart * 0.9, `shared ${shared} vs apart ${apart}`)
})

test('the beetle knocks a crumb away', () => {
  const f = makeField('2026-12-15')
  const c = newColony(f)
  const p = plan(f)
  setTrail(c, 0, p.out)
  setTrail(c, 1, p.home)
  // Put an ant with a crumb right where the beetle is about to be.
  const a = c.ants[0]
  const b = beetleAt(f, 1)
  Object.assign(a, { mode: 'home', carry: true, x: b.x, y: b.y })
  c.released = 1
  step(f, c)
  assert.equal(c.lost, 1)
  assert.equal(a.carry, false)
  assert.ok(a.stun > 0)
  assert.ok(c.events.some((e) => e.type === 'bump' && e.crumb))
})

test('share text', () => {
  assert.equal(crumbLine(45, 'cookie'), '🍪🍪')
  assert.equal(shareText({ title: 'Dec 15', crumbs: 183, lost: 2, kind: 'strawberry', url: 'u' }), 'Ant Trail · Dec 15\n🐜 🍓🍓🍓🍓🍓🍓🍓🍓🍓\n183 crumbs home · 🪲 2 lost to the beetle\nu')
})

test('a day finished in another tab is found, and one under way isn’t', () => {
  const kept = {}
  globalThis.localStorage = { getItem: (k) => kept[k] ?? null }
  assert.equal(finishedSave('2026-12-15'), null)
  kept[keyFor('2026-12-15')] = JSON.stringify({ steps: [] })
  assert.equal(finishedSave('2026-12-15'), null)
  kept[keyFor('2026-12-15')] = JSON.stringify({ steps: [], done: true, score: 120 })
  assert.equal(finishedSave('2026-12-15').score, 120)
  delete globalThis.localStorage
})
