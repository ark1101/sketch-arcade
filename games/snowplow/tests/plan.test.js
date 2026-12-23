import test from 'node:test'
import assert from 'node:assert/strict'
import { makeTown, EDGES, neighbour, nodeXY } from '../src/town.js'
import { newRun, move, blocked, drive, simulate, scoreRun, busPath, costOf, depthOf, quickest, cloneRun, END } from '../src/plow.js'
import { LOOK, lookOf, minutesFor, shifts, busNeeds, reachesGas, keepTo, laneLines, couldHave, gainOf } from '../src/plan.js'
import { solve, working } from '../src/solver.js'
import { dayShift, rng } from '../src/rng.js'
import { finishedSave, keyFor, write } from '../src/store.js'

const days = (n, from = '2026-12-19') => Array.from({ length: n }, (_, i) => dayShift(from, i))
// A plow that wanders, for runs of every sort.
function wander(town, seed, steps = 60) {
  const r = rng(seed)
  const run = newRun(town)
  for (let i = 0; i < steps; i++) move(town, run, Math.floor(r() * 4))
  return run
}

test('a street never looks quicker or slower than it is', () => {
  // The 26th is a Salt Saturday.
  for (const day of days(8)) {
    const town = makeTown(day)
    const run = wander(town, day)
    for (let t = run.t; t <= END; t += 7)
      for (let e = 0; e < EDGES; e++) {
        if (!town.open[e]) continue
        const depth = depthOf(town, run, e, t)
        const look = lookOf(depth, run.plowedAt[e] >= 0, !!run.saltAt && run.saltAt[e] >= 0)
        assert.equal(minutesFor(look), costOf(depth), `${day}: ${depth} cm looks like ${look}`)
        // Untouched snow never passes for a road that's been done.
        if (run.plowedAt[e] < 0) assert.ok(look <= LOOK.buried, day + ': untouched snow looks plowed')
      }
  }
})

test('early shifts are on time exactly when they score', () => {
  for (const day of days(6)) {
    const town = makeTown(day)
    const run = wander(town, day, 90)
    const seen = shifts(town, run, END)
    assert.deepEqual(seen.map((x) => x.state === 'ok'), scoreRun(town, run).early)
    for (const x of seen) if (x.at != null) assert.equal(x.spare, x.by - x.at)
    // Before anything's cleared, everyone's waiting; once their time's up, they've missed it.
    assert.ok(shifts(town, run, 0).every((x) => x.state === 'wait'))
    assert.ok(shifts(town, newRun(town), 61).some((x) => x.state === 'gone'))
  }
})

test('the bus needs nothing more exactly when it gets through', () => {
  for (const day of days(6)) {
    const town = makeTown(day)
    const run = newRun({ ...town, tank: 99 })
    const big = { ...town, tank: 99 }
    let before = busNeeds(big, run).left.length
    assert.ok(before >= 5)
    for (const to of [town.garage, town.school])
      for (const d of quickest(big, run, to)) {
        assert.ok(move(big, run, d))
        const { left, path } = busNeeds(big, run)
        assert.equal(left.length === 0, busPath(big, run).onTime)
        assert.ok(left.length <= before, 'plowing can only help')
        assert.deepEqual([path[0], path.at(-1)], [town.garage, town.school])
        before = left.length
      }
    assert.equal(before, 0)
  }
})

test('a line can be picked up at the last place it went through', () => {
  const town = makeTown('2026-12-20')
  const run = newRun(town)
  const d = [0, 1, 2, 3].find((d) => !blocked(town, run, d))
  const next = neighbour(town.depot, d)
  for (const step of [d, (d + 2) % 4, d]) assert.ok(move(town, run, step))
  assert.equal(keepTo(run, next, town.depot), 3)
  assert.equal(keepTo(run, town.depot, town.depot), 2)
  assert.equal(keepTo(run, town.school, town.depot), -1)
  assert.equal(keepTo(newRun(town), town.depot, town.depot), 0)
  assert.equal(drive(town, [d, (d + 2) % 4]).run.at, town.depot)
})

test('lanes join up, and keep right', () => {
  const town = makeTown('2026-12-20')
  const { run } = drive(town, solve(town, { tries: 1 }).route)
  const lines = laneLines(run.moves, nodeXY)
  assert.equal(lines.length, run.moves.length)
  for (let i = 1; i < lines.length; i++) assert.deepEqual(lines[i][0], lines[i - 1].at(-1), 'a gap at move ' + i)
  // There and back again are two lines, four pixels apart.
  const d = [0, 1, 2, 3].find((d) => !blocked(town, newRun(town), d))
  const [there, back] = laneLines(drive(town, [d, (d + 2) % 4]).run.moves, nodeXY)
  const middle = (l, k) => (l[0][k] + l[1][k]) / 2
  assert.equal(Math.abs(middle(there, 0) - middle(back, 0)) + Math.abs(middle(there, 1) - middle(back, 1)), 4)
})

test('the results know what was missed', () => {
  const town = makeTown('2026-12-22')
  // One street and home: everything's still to do.
  const d = [0, 1, 2, 3].find((d) => !blocked(town, newRun(town), d))
  const lazy = simulate(town, [d])
  const kinds = couldHave(town, lazy.run).map((x) => x.kind)
  assert.deepEqual(kinds.slice(0, 3), ['bus', 'missed', 'time'])
  const best = solve(town, { tries: 4 })
  const after = couldHave(town, best.run)
  assert.equal(after.some((x) => x.kind === 'bus'), !best.bus.onTime)
  assert.equal(after.some((x) => x.kind === 'early' || x.kind === 'missed'), best.earlyCount < 3)
  // What a stretch of road is worth is what it adds to the score, the bus aside.
  const run = newRun(town)
  const grown = cloneRun(run)
  for (const m of best.run.moves.slice(0, 9)) move(town, grown, m.d)
  const { homes, earlyCount } = scoreRun(town, grown)
  assert.equal(gainOf(town, run, grown), homes * 10 + earlyCount * 40)
  assert.equal(reachesGas(town, run), true)
  assert.equal(reachesGas(town, { ...run, fuel: 0 }), false)
})

test('the night crew gets the same result a little at a time', () => {
  const town = makeTown('2026-12-23')
  const work = working(town, { tries: 2 })
  let turns = 0,
    step
  while (!(step = work.next()).done) turns++
  assert.ok(turns > 20, 'the work comes in small pieces')
  assert.deepEqual(step.value.route, solve(town, { tries: 2 }).route)
})

test('a day finished in another tab is found, and one under way isn’t', () => {
  const kept = {}
  globalThis.localStorage = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => (kept[k] = v) }
  assert.equal(finishedSave('2026-12-15'), null)
  write(keyFor('2026-12-15'), { draft: [0, 1] })
  assert.equal(finishedSave('2026-12-15'), null)
  write(keyFor('2026-12-15'), { route: [0, 1], done: true, score: 700 })
  assert.equal(finishedSave('2026-12-15').score, 700)
  delete globalThis.localStorage
})
