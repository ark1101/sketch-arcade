import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeNight, TEMPLATES } from '../src/level.js'
import { COLS, ROWS, FLOOR, WALL_ROWS, tileAt, clearOf, solidAt } from '../src/grid.js'
import { patrolAt } from '../src/guards.js'
import { buildPath, blockedAt, RADIUS } from '../src/thief.js'
import { simulate, preview, scoreRun, explain, DT } from '../src/sim.js'
import { parseHash, dayShift } from '../src/rng.js'
import { solveByRoom } from './bot.js'

const days = (n, from = '2026-12-01') => Array.from({ length: n }, (_, i) => dayShift(from, i))
const strip = (w) => JSON.stringify({ ...w, grid: Array.from(w.grid) })

test('the same date always builds the same museum', () => {
  assert.equal(makeNight('2026-12-15').map(strip).join(), makeNight('2026-12-15').map(strip).join())
  assert.notEqual(makeNight('2026-12-15').map(strip).join(), makeNight('2026-12-16').map(strip).join())
})

test('every wing is connected, and nothing spawns inside a wall', () => {
  for (const day of days(100)) {
    for (const w of makeNight(day)) {
      assert.ok(clearOf(w.grid, w.start, RADIUS), day + ' start is clear')
      for (const p of w.paintings) assert.ok(clearOf(w.grid, p, RADIUS), day + ' painting ' + p.title + ' is reachable')
      w.doors.forEach((x, k) => {
        assert.equal(tileAt(w.grid, x, WALL_ROWS[k]), FLOOR)
        assert.equal(tileAt(w.grid, x + 1, WALL_ROWS[k]), FLOOR)
      })
      // Flood fill from the entrance must reach the exit doorway.
      const seen = new Set([w.start.y * 0 + Math.floor(w.start.y) * COLS + Math.floor(w.start.x)])
      const queue = [[Math.floor(w.start.x), Math.floor(w.start.y)]]
      while (queue.length) {
        const [i, j] = queue.pop()
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const k = (j + dj) * COLS + i + di
          if (tileAt(w.grid, i + di, j + dj) !== FLOOR || seen.has(k)) continue
          seen.add(k)
          queue.push([i + di, j + dj])
        }
      }
      assert.ok(seen.has(0 * COLS + w.doors[3]), day + ' exit is reachable')
      // Guards walk their rounds on open floor.
      for (const g of w.guards)
        for (let t = 0; t < g.patrol.period; t += 0.1) {
          const p = patrolAt(g.patrol, t)
          assert.ok(clearOf(w.grid, p, 0.2), day + ' ' + g.name + ' stays on the floor at t=' + t.toFixed(1))
        }
    }
  }
})

test('patrol loops close: the end of a round is the start of the next', () => {
  for (const w of makeNight('2026-12-15'))
    for (const g of w.guards) {
      const a = patrolAt(g.patrol, 0),
        b = patrolAt(g.patrol, g.patrol.period - 1e-9)
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 1e-6)
      assert.ok(Math.abs(Math.cos(a.a) - Math.cos(b.a)) < 1e-6 && Math.abs(Math.sin(a.a) - Math.sin(b.a)) < 1e-6)
    }
})

test('a route through a wall is rejected', () => {
  const w = makeNight('2026-12-15')[0]
  const through = [{ x: w.start.x, y: 10 }]
  const wallBetween = w.doors[1] !== w.start.x - 1 && w.doors[1] + 1 !== w.start.x - 1
  if (wallBetween) assert.ok(blockedAt(w.grid, buildPath(w.start, through)) >= 0)
  assert.equal(blockedAt(w.grid, buildPath(w.start, [{ x: w.start.x, y: 17.3 }])), -1)
})

test('pausing and resuming replays exactly like one committed run', () => {
  for (const day of days(8)) {
    for (const w of makeNight(day)) {
      const solved = solveByRoom(w, 200, 6000)
      if (!solved.plan) continue
      // Step through the pauses one at a time, the way the game does.
      let run = simulate(w, solved.plan, { interactive: true })
      const cuts = []
      while (run.reason === 'pause') {
        cuts.push(solved.adjustments[cuts.length] ?? null)
        run = simulate(w, solved.plan, { interactive: true, adjustments: cuts })
      }
      const once = simulate(w, solved.plan, { adjustments: solved.adjustments })
      assert.equal(run.reason, 'escaped')
      assert.equal(once.reason, 'escaped')
      assert.equal(run.time, once.time)
      assert.deepEqual(run.taken, once.taken)
      assert.equal(run.frames.length, once.frames.length)
    }
  }
})

test('the planning preview walks exactly where the run walks', () => {
  const w = makeNight('2026-12-15')[0]
  const solved = solveByRoom(w, 200, 6000)
  const plan = preview(w, null, solved.plan)
  const run = simulate(w, solved.plan, { adjustments: solved.adjustments.map(() => null) })
  const n = Math.min(plan.samples.length, run.frames.length)
  for (let i = 0; i < n; i++) {
    assert.ok(Math.abs(plan.samples[i].x - run.frames[i].thief.x) < 1e-9)
    assert.ok(Math.abs(plan.samples[i].y - run.frames[i].thief.y) < 1e-9)
  }
})

test('every wing of the next 30 nights can be escaped', () => {
  const failures = []
  for (const day of days(30, '2026-12-15'))
    for (const w of makeNight(day)) if (!solveByRoom(w, 500, 25000).plan) failures.push(day + ' wing ' + (w.index + 1))
  assert.deepEqual(failures, [])
})

test('scoring and explanations', () => {
  const w = makeNight('2026-12-15')[0]
  const caught = { reason: 'caught', taken: w.paintings.map(() => true), caught: { guard: 0, touch: true, room: 1, lifting: -1 }, time: 9 }
  if (w.guards.length) {
    assert.equal(scoreRun(w, caught).points, 0)
    assert.match(explain(w, caught).detail, new RegExp(w.guards[0].name))
  }
  const escaped = { reason: 'escaped', taken: w.paintings.map(() => true), time: 20 }
  const s = scoreRun(w, escaped)
  assert.equal(s.mark, 'clean')
  assert.equal(s.points, 150 + w.paintings.reduce((n, p) => n + p.value, 0) + 100)
})

test('links', () => {
  assert.deepEqual(parseHash('#night/2026-12-14/1240', '2026-12-15'), { mode: 'daily', day: '2026-12-14', target: 1240 })
  assert.deepEqual(parseHash('#night/2026-12-16/10', '2026-12-15'), { mode: 'daily', day: '2026-12-15', target: null })
  assert.deepEqual(parseHash('#night/2026-02-30', '2026-12-15'), { mode: 'daily', day: '2026-12-15', target: null })
  assert.deepEqual(parseHash('#practice', '2026-12-15').mode, 'practice')
  assert.deepEqual(parseHash('', '2026-12-15'), { mode: 'daily', day: '2026-12-15', target: null })
})
