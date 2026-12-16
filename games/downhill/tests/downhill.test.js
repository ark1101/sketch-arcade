import test from 'node:test'
import assert from 'node:assert/strict'
import { makeCourse, leftAt, rightAt, GATES, GW, FINISH } from '../src/course.js'
import { newRun, step, stepLog, play, scoreOf, recorder, headingToward, validLog, HEADINGS, DOWNHILL, NORMAL, TUCK, BRAKE, STANCE, DOWN, MISS, TPS, LIMIT } from '../src/ski.js'
import { encodeLog, decodeLog } from '../src/codec.js'
import { dayShift, parseHash } from '../src/rng.js'
import { solve } from '../src/solver.js'
import { fmt, shareText, validSave } from '../src/store.js'

const days = (n, from = '2026-12-01') => Array.from({ length: n }, (_, i) => dayShift(from, i))
// Holds one heading (and stance) until something happens.
const skiOut = (c, r, h = r.want, st = r.stance) => {
  r.want = h
  r.stance = st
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
    assert.ok(res.time > 600 && res.time < 3500, day + ': odd time ' + res.time)
  }
})

test('runs replay exactly from the input log, through a share link', () => {
  const c = makeCourse('2026-12-15')
  const { log, score, run } = solve(c)
  assert.ok(validLog(log))
  const code = encodeLog(log)
  assert.ok(code.startsWith('2~') && code.length < 1500, 'code is ' + code.length)
  assert.deepEqual(decodeLog(code), log)
  const a = play(c, log),
    b = play(c, decodeLog(code))
  assert.equal(a.score, score)
  assert.equal(b.score, score)
  assert.equal(a.used, log.length)
  assert.deepEqual(a.run.trail[a.run.trail.length - 1], run.trail[run.trail.length - 1])
  assert.deepEqual(b.run.splits, run.splits)
  // Played part way, then on through the log one tick at a time, it's the same run.
  const half = play(c, log, 120).run
  let i = log.findIndex((e) => e[0] > 120)
  if (i < 0) i = log.length
  while (!half.done) [i] = stepLog(c, half, log, i)
  assert.equal(scoreOf(half).score, score)
})

test('junk and old codes are refused', () => {
  for (const bad of ['', 'AKAUK.BCD', '2~!', '2~' + '_'.repeat(9), 7, null]) assert.equal(decodeLog(bad), null, String(bad))
  assert.equal(validLog([[0, 3]]), false)
  assert.equal(validLog([[5, 3], [4, 3]]), false)
  assert.equal(validLog([[5, STANCE + 3]]), false)
  assert.equal(validLog([[LIMIT + 1, 3]]), false)
  assert.equal(validSave({ paths: [[[1, 2]]] }), false)
  assert.equal(validSave({ paths: [[[1, 2]]], done: true, score: 1234 }), true)
  assert.equal(validSave({ log: [[3, 8]], tick: 40 }), true)
})

test('the recorder keeps only changes, and not too often', () => {
  const c = makeCourse('2026-12-15')
  const r = newRun(c)
  const rec = recorder()
  assert.deepEqual(rec.note(1, r, DOWNHILL, NORMAL), {}, 'nothing changed')
  const cmd = rec.note(2, r, 5, TUCK)
  assert.deepEqual(cmd, { h: 5, st: TUCK })
  step(c, r, cmd)
  assert.deepEqual(rec.note(3, r, 6, TUCK), {}, 'too soon')
  assert.deepEqual(rec.note(5, r, 6, NORMAL), { h: 6, st: NORMAL })
  assert.deepEqual(rec.log, [[2, 5], [2, STANCE + TUCK], [5, 6], [5, STANCE + NORMAL]])
  // Picking up a saved log carries on its timing.
  const again = recorder(rec.log)
  assert.deepEqual(again.note(6, r, 9, null), {})
  assert.deepEqual(again.note(8, r, 9, null), { h: 9 })
})

test('pointing picks the nearest heading, never back up the hill', () => {
  assert.equal(headingToward(0, 10), DOWNHILL)
  assert.equal(headingToward(10, 10), 12)
  assert.equal(headingToward(-10, -10), 0)
  assert.equal(headingToward(10, -1), HEADINGS.length - 1)
  for (const [x, y] of HEADINGS) assert.ok(y >= 0 && Math.abs(x * x + y * y - 1) < 1e-12)
})

test('the clock runs through the splits now', () => {
  const c = makeCourse('2026-12-15')
  const r = newRun(c)
  assert.equal(skiOut(c, r, DOWNHILL), r.crashes ? 'crash' : 'split')
  const res = solve(c)
  assert.equal(res.run.splits.length, 2)
  assert.ok(res.run.splits[0] < res.run.splits[1] && res.run.splits[1] < res.run.finish)
})

test('skiing into a tree is a fall that costs time', () => {
  const c = makeCourse('2026-12-15')
  const tree = c.trees.find((t) => t.y > c.start[1] + 20)
  const r = newRun(c)
  let why = null
  for (let k = 0; k < LIMIT && !why; k++) {
    if (!r.down) r.want = headingToward(tree.x - r.x, tree.y - r.y)
    why = step(c, r)
    if (r.crashes) break
  }
  assert.equal(r.crashes, 1)
  assert.ok(r.events.some((e) => e.type === 'crash' && e.what === 'tree'))
  assert.ok((r.x - tree.x) ** 2 + (r.y - tree.y) ** 2 >= (tree.r + 2) ** 2, 'landed inside the tree')
  assert.equal(r.down, DOWN)
  for (let k = 0; k < DOWN; k++) why = step(c, r)
  assert.equal(why, 'crash', 'back on their feet')
  assert.deepEqual([r.hx, r.hy], [0, 1])
})

test('a missed gate costs ten seconds', () => {
  const c = makeCourse('2026-12-15')
  const g = c.gates[0]
  const r = newRun(c)
  // Head wide of the first gate.
  const wide = g.x < 120 ? g.x2 + 30 : g.x1 - 30
  while (r.gates[0] == null && !r.done) {
    r.want = headingToward(wide - r.x, g.y + 10 - r.y)
    step(c, r)
  }
  assert.equal(r.gates[0], 'miss')
  // Then on down through the rest.
  while (!r.done) {
    const k = r.gates.findIndex((x) => x == null)
    const aim = k < 0 ? [r.x, c.finish + 12] : [c.gates[k].x, c.gates[k].y + 4]
    if (!r.down) r.want = headingToward(aim[0] - r.x, aim[1] - r.y)
    step(c, r)
  }
  const s = scoreOf(r)
  assert.equal(s.dnf, false)
  assert.ok(s.misses >= 1)
  assert.equal(s.score, s.time + s.misses * MISS)
})

test('speed: the fall line builds it, a tuck adds to it, a plough and a skid scrub it', () => {
  const c = makeCourse('2026-12-15')
  const go = (st, ticks = 40) => {
    const r = newRun(c)
    r.stance = st
    for (let i = 0; i < ticks && !r.done && !r.crashes; i++) step(c, r)
    return r
  }
  const plain = go(NORMAL),
    tuck = go(TUCK),
    plough = go(BRAKE)
  assert.ok(plain.s > 1, 'still slow: ' + plain.s)
  assert.ok(tuck.s >= plain.s, 'a tuck should be quicker')
  assert.ok(plough.s < plain.s * 0.6, 'a plough should hold you back')
  // Now ask for straight across: the skis come round in a skid.
  const fast = plain.s
  plain.want = 0
  let skids = 0
  for (let i = 0; i < 12; i++) {
    step(c, plain)
    if (plain.trail[plain.trail.length - 1][4] === 1) skids++
  }
  assert.ok(skids > 3, 'no skid')
  assert.ok(plain.s < fast, 'a skid should scrub speed')
})

test('share links and times', () => {
  const h = parseHash('#day/2026-12-15/1842/2~ABCD', '2026-12-16')
  assert.equal(h.day, '2026-12-15')
  assert.equal(h.target, 1842)
  assert.equal(h.digs, '2~ABCD')
  assert.equal(fmt(1842), '18.42')
  assert.equal(fmt(6310), '1:03.10')
  const text = shareText({ title: 'Dec 15', gates: ['ok', 'miss', 'ok'], colors: ['red', 'blue', 'red'], time: 1842, misses: 1, crashes: 2, score: 2842, dnf: false, url: 'u' })
  assert.equal(text, 'Downhill Line · Dec 15\n⛷️ 🟥⬜🟥 🏁\n18.42 s · 1 missed +10.00 · 2 falls = 28.42\nu')
  assert.equal(TPS, 30)
})
