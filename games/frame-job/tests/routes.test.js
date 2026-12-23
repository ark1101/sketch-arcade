import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeNight } from '../src/level.js'
import { simulate } from '../src/sim.js'
import { snap } from '../src/codec.js'
import { solveByRoom } from '../src/solver.js'
import { buildPath, blockedAt } from '../src/thief.js'
import { routesFit, wingsThatFit } from '../src/routes.js'

const wing = makeNight('2026-12-23')[0]
const knots = solveByRoom(wing, 60, 1500).plan.map((k) => ({ x: snap(k.x), y: snap(k.y), wait: k.wait || 0 }))

test('a first route has to miss the walls', () => {
  assert.ok(routesFit(wing, knots))
  assert.ok(!routesFit(wing, []))
  assert.ok(!routesFit(wing, [{ x: 0.5, y: 0.5, wait: 0 }]))
})

test('and so does one redrawn at a doorway', () => {
  const at = simulate(wing, knots, { interactive: true, film: false }).state?.thief
  assert.ok(at, 'the thief gets to the first doorway')
  assert.ok(routesFit(wing, knots, [null]), 'carrying on is fine')
  let through = null
  let clear = null
  for (let x = 1; x < 14; x += 0.25)
    for (const y of [0.5, at.y - 1]) {
      const route = [{ x, y, wait: 0 }]
      if (blockedAt(wing.grid, buildPath(at, route)) >= 0) through ||= route
      else clear ||= route
    }
  assert.ok(through && clear)
  assert.ok(routesFit(wing, knots, [clear]))
  assert.ok(!routesFit(wing, knots, [through]))
})

test('a saved night counts up to the first wing that can’t be used', () => {
  const night = [wing, wing, wing]
  const good = { knots, adjustments: [] }
  const bad = { knots: [{ x: 0.5, y: 0.5, wait: 0 }], adjustments: [] }
  assert.equal(wingsThatFit(night, []), 0)
  assert.equal(wingsThatFit(night, [good, good]), 2)
  assert.equal(wingsThatFit(night, [good, bad, good]), 1)
  assert.equal(wingsThatFit(night, [good, good, good, good]), 3, 'there are only three wings')
})
