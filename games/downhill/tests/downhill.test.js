import test from 'node:test'
import assert from 'node:assert/strict'
import { makeCourse, leftAt, rightAt, GATES, GW, FINISH } from '../src/course.js'
import { newRun, setPath, step, play, scoreOf, lineLeft, DOWN, MISS, TPS } from '../src/ski.js'
import { encodePaths, decodePaths } from '../src/codec.js'
import { dayShift, parseHash } from '../src/rng.js'
import { solve } from '../src/solver.js'
import { fmt, shareText } from '../src/store.js'

const days = (n, from = '2026-12-01') => Array.from({ length: n }, (_, i) => dayShift(from, i))
const skiOut = (c, r) => {
  let why = null
  while (!r.done && !(why = step(c, r)));
  return why
}

test('the same day always builds the same mountain', () => {
  assert.equal(JSON.stringify(makeCourse('2026-12-15')), JSON.stringify(makeCourse('2026-12-15')))
  assert.notEqual(JSON.stringify(makeCourse('2026-12-15')), JSON.stringify(makeCourse('2026-12-16')))
})

test('every course is fair', () => {
  for (const day of days(120)) {
    const c = makeCourse(day)
    assert.equal(c.gates.length, GATES)
    c.gates.forEach((g, i) => {
      if (i) assert.ok(g.y > c.gates[i - 1].y + 20, day + ': gates bunch up')
      assert.equal(g.x2 - g.x1, GW)
      assert.ok(g.x1 > leftAt(c, g.y) + 10 && g.x2 < rightAt(c, g.y) - 10, day + ': a gate is in the net')
      for (const s of c.splits) assert.ok(Math.abs(g.y - s) >= 10, day + ': a gate sits on a split')
      for (const o of [...c.trees, ...c.rocks]) {
        const nearest = Math.max(g.x1, Math.min(g.x2, o.x))
        assert.ok((o.x - nearest) ** 2 + (o.y - g.y) ** 2 >= 100, day + ': something stands in a gate')
      }
    })
    assert.ok(c.gates[GATES - 1].y < FINISH - 10)
    assert.ok(c.splits[0] < c.splits[1] && c.splits[1] < FINISH)
  }
})

test('a plain racer makes every gate on every course without falling', () => {
  for (const day of days(60)) {
    const c = makeCourse(day)
    const res = solve(c)
    assert.equal(res.ok, GATES, day + ': missed a gate')
    assert.equal(res.crashes, 0, day + ': fell')
    assert.ok(res.time > 700 && res.time < 3500, day + ': odd time ' + res.time)
  }
})

test('runs replay exactly, through a share link', () => {
  const c = makeCourse('2026-12-15')
  const { paths, score } = solve(c)
  const a = play(c, paths),
    b = play(c, decodePaths(encodePaths(paths)))
  assert.equal(a.score, score)
  assert.equal(b.score, score)
  assert.deepEqual(a.run.trail[a.run.trail.length - 1], b.run.trail[b.run.trail.length - 1])
  assert.deepEqual(
    a.stops.map((s) => s.why),
    ['split', 'split', 'done'],
  )
})

test('the clock stops at the splits and the rest of the line is kept', () => {
  const c = makeCourse('2026-12-15')
  const r = newRun(c)
  // One long line through every gate's middle.
  const line = [c.start, ...c.gates.map((g) => [g.x, g.y]), [c.gates[GATES - 1].x, FINISH + 8]]
  setPath(r, line)
  assert.equal(skiOut(c, r), 'split')
  assert.ok(r.y >= c.splits[0] && r.y < c.splits[0] + 3)
  const rest = lineLeft(r)
  assert.ok(rest.length >= 2 && rest.length <= line.length)
  assert.deepEqual(rest[rest.length - 1], line[line.length - 1])
  assert.ok((rest[0][0] - r.x) ** 2 + (rest[0][1] - r.y) ** 2 < 15 ** 2)
})

test('skiing into a tree is a fall that costs time and pauses', () => {
  const c = makeCourse('2026-12-15')
  const tree = c.trees[0]
  const r = newRun(c)
  setPath(r, [c.start, [tree.x, tree.y]])
  assert.equal(skiOut(c, r), 'crash')
  assert.equal(r.crashes, 1)
  assert.ok(r.events.some((e) => e.type === 'crash' && e.what === 'tree'))
  assert.ok((r.x - tree.x) ** 2 + (r.y - tree.y) ** 2 >= (tree.r + 2) ** 2, 'landed inside the tree')
  assert.equal(r.path, null)
  assert.ok(r.tick > DOWN)
})

test('a missed gate costs ten seconds', () => {
  const c = makeCourse('2026-12-15')
  const g = c.gates[0]
  const r = newRun(c)
  // Go wide of the first gate, then carry on through the rest.
  const wide = g.x < 120 ? g.x2 + 30 : g.x1 - 30
  setPath(r, [c.start, [wide, g.y], ...c.gates.slice(1).map((q) => [q.x, q.y]), [c.gates[GATES - 1].x, FINISH + 8]])
  while (!r.done) if (step(c, r) === 'crash') break
  assert.equal(r.gates[0], 'miss')
  const s = scoreOf(r)
  assert.ok(s.misses >= 1)
  assert.equal(s.score, s.time + s.misses * MISS)
})

test('the skier picks up speed down the fall line and skids in a hard turn', () => {
  const c = makeCourse('2026-12-15')
  const r = newRun(c)
  setPath(r, [c.start, [c.start[0], c.start[1] + 60]])
  for (let i = 0; i < 40; i++) step(c, r)
  assert.ok(r.s > 1, 'still slow: ' + r.s)
  const fast = r.s
  // Now ask for a right angle.
  setPath(r, [
    [Math.round(r.x), Math.round(r.y)],
    [Math.round(r.x) + 40, Math.round(r.y) + 2],
  ])
  let skids = 0
  for (let i = 0; i < 12; i++) {
    step(c, r)
    if (r.trail[r.trail.length - 1][4] === 1) skids++
  }
  assert.ok(skids > 3, 'no skid')
  assert.ok(r.s < fast, 'a skid should scrub speed')
})

test('share links and times', () => {
  const h = parseHash('#day/2026-12-15/1842/ABCD', '2026-12-16')
  assert.equal(h.day, '2026-12-15')
  assert.equal(h.target, 1842)
  assert.equal(h.digs, 'ABCD')
  assert.equal(fmt(1842), '18.42')
  assert.equal(fmt(6310), '1:03.10')
  const text = shareText({ title: 'Dec 15', gates: ['ok', 'miss', 'ok'], colors: ['red', 'blue', 'red'], time: 1842, misses: 1, crashes: 2, score: 2842, dnf: false, url: 'u' })
  assert.equal(text, 'Downhill Line · Dec 15\n⛷️ 🟥⬜🟥 🏁\n18.42 s · 1 missed +10.00 · 2 falls = 28.42\nu')
  assert.equal(TPS, 30)
})
