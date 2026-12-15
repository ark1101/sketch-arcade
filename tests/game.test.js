import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeNight, makeEndlessWing, makeWing, TEMPLATES, LEVEL_CAP, MODERN_FROM } from '../src/level.js'
import { COLS, ROWS, FLOOR, LOCK, WALL_ROWS, tileAt, clearOf, solidAt } from '../src/grid.js'
import { patrolAt, hear, sight } from '../src/guards.js'
import { buildPath, blockedAt, RADIUS } from '../src/thief.js'
import { simulate, preview, scoreRun, explain, DT } from '../src/sim.js'
import { parseHash, dayShift } from '../src/rng.js'
import { encodeRuns, decodeRuns, snap } from '../src/codec.js'
import { solveByRoom, hint } from './bot.js'
import { tilePath } from '../src/solver.js'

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
  assert.deepEqual(parseHash('#night/2026-12-14/1240', '2026-12-15'), { mode: 'daily', day: '2026-12-14', target: 1240, runs: null })
  assert.deepEqual(parseHash('#night/2026-12-14/1240/BAzx-_9', '2026-12-15').runs, 'BAzx-_9')
  assert.deepEqual(parseHash('#night/2026-12-16/10', '2026-12-15'), { mode: 'daily', day: '2026-12-15', target: null, runs: null })
  assert.deepEqual(parseHash('#night/2026-02-30', '2026-12-15'), { mode: 'daily', day: '2026-12-15', target: null, runs: null })
  assert.deepEqual(parseHash('#practice', '2026-12-15'), { mode: 'practice', day: '2026-12-15', id: null, target: null, runs: null })
  assert.deepEqual(parseHash('#practice/k3x9ab12/640/BAzx', '2026-12-15'), {
    mode: 'practice',
    day: '2026-12-15',
    id: 'k3x9ab12',
    target: 640,
    runs: 'BAzx',
  })
  assert.equal(parseHash('#practice/NOT OK/640', '2026-12-15').id, null)
  assert.deepEqual(parseHash('#endless/k3x9ab12/2140/BAzx', '2026-12-15'), { mode: 'endless', day: '2026-12-15', id: 'k3x9ab12', target: 2140, runs: null })
  assert.deepEqual(parseHash('', '2026-12-15'), { mode: 'daily', day: '2026-12-15', target: null, runs: null })
})

// The bot's routes, moved onto the link grid the way the editor places knots.
// A knot that waits where the thief stands follows the thief to its new spot.
function onGrid(w, plan, adjustments) {
  const same = (k, o) => o && k.x === o.x && k.y === o.y
  const put = (k, from, to) => (same(k, from) ? { x: to.x, y: to.y, wait: k.wait || 0 } : { x: snap(k.x), y: snap(k.y), wait: k.wait || 0 })
  const knots = plan.map((k) => put(k, w.start, w.start))
  const out = []
  for (const [i, adj] of adjustments.entries()) {
    const was = simulate(w, plan, { interactive: true, adjustments: adjustments.slice(0, i), film: false }).state
    const now = simulate(w, knots, { interactive: true, adjustments: out, film: false }).state
    if (!now) break
    out.push(adj && adj.map((k) => put(k, was?.thief, now.thief)))
  }
  return { knots, adjustments: out }
}

test('share codes carry routes exactly, and the replay earns the same score', () => {
  let checked = 0
  for (const day of days(6, '2026-12-10')) {
    const night = makeNight(day)
    const plans = []
    for (const w of night) {
      const solved = solveByRoom(w, 200, 6000)
      if (!solved.plan) break
      plans.push(onGrid(w, solved.plan, solved.adjustments))
    }
    if (!plans.length) continue
    const code = encodeRuns(night, plans)
    assert.match(code, /^[A-Za-z0-9_-]+$/)
    assert.ok(code.length < 400, 'code stays short: ' + code.length)
    const back = decodeRuns(night, code)
    assert.deepEqual(back, plans)
    for (const [i, plan] of plans.entries()) {
      const a = simulate(night[i], plan.knots, { adjustments: plan.adjustments, film: false })
      const b = simulate(night[i], back[i].knots, { adjustments: back[i].adjustments, film: false })
      assert.equal(scoreRun(night[i], a).points, scoreRun(night[i], b).points)
      assert.equal(a.time, b.time)
      checked++
    }
  }
  assert.ok(checked >= 10)
})

test('broken share codes are ignored', () => {
  const night = makeNight('2026-12-15')
  for (const bad of ['', 'x', 'AAAA', '////', '_'.repeat(30), 'B'.repeat(5000)]) assert.equal(decodeRuns(night, bad), null)
  const good = encodeRuns(night, [{ knots: [{ x: 7.5, y: 0.5, wait: 0 }], adjustments: [] }])
  assert.equal(decodeRuns(night, good.slice(0, 2)), null)
  assert.equal(decodeRuns(night, 'A' + good.slice(1)), null)
})

test('hints lead safely to the next doorway, from the start and from a pause', () => {
  for (const day of days(4, '2026-12-20')) {
    for (const w of makeNight(day)) {
      const leg = hint(w)
      assert.ok(leg, day + ' wing ' + w.index + ' has a hint')
      const run = simulate(w, leg, { interactive: true, film: false })
      assert.ok(['pause', 'escaped'].includes(run.reason), day + ' hint ran into ' + run.reason)
      if (run.reason !== 'pause') continue
      const next = hint(w, { knots: leg, adjustments: [], state: run.state })
      assert.ok(next)
      const run2 = simulate(w, leg, { interactive: true, adjustments: [next], film: false })
      assert.ok(['pause', 'escaped'].includes(run2.reason))
    }
  }
})

test('endless wings get harder up to a cap, and stay beatable', () => {
  const deep = makeEndlessWing('k3x9ab12', 9, (w) => !!solveByRoom(w, 120, 3000).plan)
  assert.ok(solveByRoom(deep, 500, 25000).plan)
  assert.equal(deep.level, 9)
  // Same id, same run.
  assert.equal(strip(makeEndlessWing('k3x9ab12', 4)), strip(makeEndlessWing('k3x9ab12', 4)))
  // The daily nights are untouched by the cap.
  assert.ok(LEVEL_CAP >= 2)
  const a = makeWing('cap', LEVEL_CAP),
    b = makeWing('cap', LEVEL_CAP + 4)
  assert.equal(a.guards[0]?.range, b.guards[0]?.range)
})

test('cameras watch but never hear, and only on nights from their first', () => {
  assert.equal(makeNight('2026-12-15').flatMap((w) => w.guards).filter((g) => g.kind === 'camera').length, 0)
  const night = makeNight('2026-12-16')
  assert.equal(night[0].guards.filter((g) => g.kind === 'camera').length, 0, 'the first wing stays gentle')
  const w = night.find((x) => x.guards.some((g) => g.kind === 'camera'))
  assert.ok(w)
  const i = w.guards.findIndex((g) => g.kind === 'camera')
  const def = w.guards[i]
  const cam = { x: def.patrol.points[0].x, y: def.patrol.points[0].y, a: Math.PI / 2, mode: 'patrol' }
  // Right in front of it: seen. A footstep next to it: not heard.
  const front = { x: cam.x, y: cam.y + 2 }
  assert.ok(sight(cam, def, w.grid, front) > 0)
  assert.equal(hear({ ...cam }, w.grid, front, 1, def), false)
  // A camera never touches: standing beside it is only a sighting, if that.
  assert.notEqual(sight(cam, def, w.grid, { x: cam.x, y: cam.y + 0.3 }), 0)
  // It sweeps in place.
  for (let t = 0; t < def.patrol.period; t += 0.25) {
    const p = patrolAt(def.patrol, t)
    assert.equal(p.x, cam.x)
    assert.equal(p.y, cam.y)
  }
  const caught = { reason: 'caught', taken: w.paintings.map(() => false), caught: { guard: i, touch: false, room: def.room, lifting: -1 }, time: 9 }
  assert.match(explain(w, caught).detail, /camera/)
})

test('nights before the update are exactly as they were', async () => {
  const { createHash } = await import('node:crypto')
  const h = createHash('sha256')
  for (const day of days(15)) for (const w of makeNight(day)) h.update(strip(w))
  assert.equal(h.digest('hex'), '07b0d98f18bd36fcb90000f1081cfded22f86fe9454c7c15861523ae63f9f003')
  assert.equal(MODERN_FROM, '2026-12-16')
})

test('vaults keep their painting inside, and locked doors need the key', () => {
  let vaults = 0,
    locks = 0
  for (const day of days(40, '2026-12-16'))
    for (const w of makeNight(day)) {
      w.rooms.forEach((room, k) => {
        if (room.key !== 'vault') return
        vaults++
        const art = w.paintings.find((p) => p.room === k)
        if (art) assert.equal(art.y, room.top + 2.5, day + ' vault painting hangs inside')
      })
      if (!w.lock) continue
      locks++
      const { lock } = w
      assert.equal(tileAt(w.grid, lock.x, lock.row), LOCK)
      assert.ok(clearOf(w.grid, lock.key, 0.3), day + ' key lies on open floor')
    }
  assert.ok(vaults > 5, 'vaults appear: ' + vaults)
  assert.ok(locks > 10, 'locked doors appear: ' + locks)
})

test('a locked door stops the thief until the key is picked up', () => {
  const w = makeNight('2026-12-16')
    .concat(makeNight('2026-12-17'), makeNight('2026-12-18'), makeNight('2026-12-19'))
    .find((x) => x.lock)
  assert.ok(w, 'a wing with a lock')
  const quiet = { ...w, guards: [] }
  const { lock } = w
  const below = { x: lock.x + 1, y: lock.row + 1.5 },
    above = { x: lock.x + 1, y: lock.row - 1.5 }
  // Walk the open floor up to the door: the solver's paths never use it.
  const walk = (...goals) => {
    let at = w.start
    const out = []
    for (const g of goals) {
      out.push(...tilePath(w, at, g).slice(1))
      at = g
    }
    return out
  }
  const opts = { film: false }
  const plain = [...walk(below), above]
  const shut = simulate(quiet, plain, opts)
  assert.equal(shut.reason, 'time')
  assert.ok(shut.locked, 'the door held')
  assert.ok(shut.end.y > lock.row + 0.5, 'the thief stayed on the near side')
  assert.match(explain(w, shut).detail, /key/)
  // The same route by way of the key goes through.
  const keyed = [...walk(lock.key, below), above]
  const open = simulate(quiet, keyed, opts)
  assert.ok(!open.locked)
  assert.ok(open.end.y < lock.row, 'through the door')
  assert.ok(open.events.some((e) => e.type === 'key'))
  assert.ok(blockedAt(w.grid, buildPath(below, [above])) < 0, 'routes may be planned through the door')
})
