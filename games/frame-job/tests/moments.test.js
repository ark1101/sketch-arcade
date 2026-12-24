// Close calls and the score's make-up, read back from real runs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeNight } from '../src/level.js'
import { simulate, scoreRun } from '../src/sim.js'
import { dayShift } from '../src/rng.js'
import { sightings, closest, leftBehind, nightSum } from '../src/moments.js'
import { solveByRoom, randomRoute } from './bot.js'
import { rng } from '../src/rng.js'

const runs = []
for (const day of Array.from({ length: 6 }, (_, i) => dayShift('2026-12-20', i)))
  for (const w of makeNight(day)) {
    const r = rng('moments:' + day + w.index)
    for (let k = 0; k < 6; k++) runs.push({ w, run: simulate(w, randomRoute(w, r, { greedy: 0.5 })) })
    const solved = solveByRoom(w, 200, 6000)
    if (solved.plan) runs.push({ w, run: simulate(w, solved.plan, { adjustments: solved.adjustments }) })
  }

test('whoever caught the thief is named, once, last and in full', () => {
  let caught = 0
  for (const { w, run } of runs) {
    const list = sightings(w, run)
    const got = list.filter((s) => s.caught)
    if (run.reason !== 'caught') {
      assert.equal(got.length, 0)
      continue
    }
    caught++
    assert.equal(got.length, 1)
    assert.equal(got[0].guard, run.caught.guard)
    assert.equal(got[0].peak, 1)
    assert.ok(Math.abs(got[0].t - run.time) < 0.1)
    assert.equal(got[0].room, run.caught.room)
  }
  assert.ok(caught > 10, 'enough catches to judge by: ' + caught)
})

test('a sighting says what the frame it points to shows', () => {
  let near = 0
  for (const { w, run } of runs)
    for (const s of sightings(w, run)) {
      const f = run.frames[s.frame]
      assert.equal(f.t, s.t)
      assert.deepEqual([f.thief.x, f.thief.y], [s.x, s.y])
      assert.ok(s.peak > 0 && s.peak <= 1 && s.from <= s.t)
      if (!s.caught) {
        near++
        assert.equal(f.guards[s.guard].sus, s.peak)
      }
    }
  assert.ok(near > 5, 'some close calls among them: ' + near)
})

test('the short list keeps the catch and the closest calls, in order of time', () => {
  const list = [0.3, 0.1, 0.9, 0.2, 0.6].map((peak, t) => ({ peak, t, caught: false })).concat({ peak: 1, t: 9, caught: true })
  assert.deepEqual(closest(list, 3).map((s) => s.t), [2, 4, 9])
})

test('what the night was made of adds up to its score', () => {
  for (const { w, run } of runs) {
    const s = scoreRun(w, run)
    const sum = nightSum([s])
    assert.equal(sum.escapes + sum.art + sum.time, s.points)
    assert.equal(leftBehind(w, run).value + s.loot.reduce((n, p) => n + p.value, 0), w.paintings.reduce((n, p) => n + p.value, 0))
  }
})
