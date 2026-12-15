import test from 'node:test'
import assert from 'node:assert/strict'
import { makeField, fenceY, SHEEP, AW, AH, inPen } from '../src/field.js'
import { newHerd, step, setPath, runPath, pauseReason, play, scoreOf, beyond, IDLE, LIMIT, TPS } from '../src/flock.js'
import { encodePaths, decodePaths, simplify } from '../src/codec.js'
import { dayShift, parseHash } from '../src/rng.js'
import { solve } from '../src/solver.js'

const days = (n, from = '2026-12-01') => Array.from({ length: n }, (_, i) => dayShift(from, i))

test('the same day always builds the same field', () => {
  assert.equal(JSON.stringify(makeField('2026-12-15')), JSON.stringify(makeField('2026-12-15')))
  assert.notEqual(JSON.stringify(makeField('2026-12-15')), JSON.stringify(makeField('2026-12-16')))
})

test('every field is fair', () => {
  for (const day of days(40)) {
    const f = makeField(day)
    assert.equal(f.fences.length, 2)
    assert.equal(f.start.length, SHEEP)
    assert.ok(Math.abs(f.fences[0].gx - f.fences[1].gx) >= 60, day + ': gates line up')
    const { pen } = f
    assert.ok(pen.x >= 0 && pen.x + pen.w <= AW && pen.y + pen.h < f.fences[1].y0 - 20)
    for (const o of f.obstacles) {
      for (const fe of f.fences) assert.ok((o.x - fe.gx) ** 2 + (o.y - fenceY(fe, fe.gx)) ** 2 >= (o.r + 30) ** 2, day + ': something blocks a gate')
      for (const [x, y] of f.start) assert.ok((o.x - x) ** 2 + (o.y - y) ** 2 > (o.r + 4) ** 2, day + ': a sheep starts in a ' + o.kind)
    }
    for (const [x, y] of f.start) assert.ok(!beyond(f.fences[0], { x, y }), day + ': a sheep starts past the first gate')
  }
})

test('a run replays exactly from its paths', () => {
  const f = makeField('2026-12-15')
  const best = solve(f, { tries: 1 })
  const a = play(f, best.paths),
    b = play(f, best.paths)
  assert.equal(JSON.stringify(a.herd.sheep), JSON.stringify(b.herd.sheep))
  assert.equal(a.score, best.score)
})

test('sheep cannot get through a fence except at the gate', () => {
  const f = makeField('2026-12-15')
  const fence = f.fences[0]
  const h = newHerd(f)
  // Drive the flock straight up into the fence, far from the gate.
  const x = fence.gx < AW / 2 ? AW - 40 : 40
  setPath(h, [[x, 290], [x, Math.round(fenceY(fence, x)) + 30]])
  for (let t = 0; t < 600; t++) step(f, h)
  for (const s of h.sheep) {
    if (Math.abs(s.x - fence.gx) < 20) continue
    assert.ok(!beyond(fence, s), 'a sheep slipped through the fence at x ' + s.x.toFixed(1))
  }
})

test('the run pauses at each gate, when the dog stops, and at the time limit', () => {
  const f = makeField('2026-12-15')
  // The dog runs a short way and sits: an idle pause after IDLE ticks.
  const h = newHerd(f)
  const why = runPath(f, h, [[f.dog[0], f.dog[1] - 4]])
  assert.equal(why, 'idle')
  assert.equal(h.dog.idle, IDLE)
  // Every sheep past the first fence: a gate pause, and the next fence is the target.
  const g = newHerd(f)
  for (const s of g.sheep) s.y = fenceY(f.fences[0], s.x) - 10
  assert.equal(pauseReason(f, g), 'gate')
  assert.equal(g.gate, 1)
  // The clock runs out.
  const t = newHerd(f)
  t.tick = LIMIT
  assert.equal(pauseReason(f, t), 'time')
  // Everyone home.
  const p = newHerd(f)
  for (const s of p.sheep) s.penned = 1
  assert.equal(pauseReason(f, p), 'done')
  const sc = scoreOf(p)
  assert.equal(sc.score, SHEEP * 100 + Math.floor(LIMIT / TPS) * 5)
})

test('paths survive a share link, and junk does not', () => {
  const paths = [
    [[10, 20], [14, 25], [200, 3], [0, 304]],
    [[240, 0]],
    [[120, 150], [121, 149]],
  ]
  assert.deepEqual(decodePaths(encodePaths(paths)), paths)
  assert.match(encodePaths(paths), /^[A-Za-z0-9_.-]+$/)
  assert.equal(decodePaths(''), null)
  assert.equal(decodePaths('AB'), null)
  assert.equal(decodePaths('AKAU!'), null)
  assert.equal(decodePaths('AKAUK'), null) // half a step
  // Simplifying keeps the corners and drops points on straight lines.
  const line = Array.from({ length: 30 }, (_, i) => [i * 2, 100])
  assert.deepEqual(simplify(line), [[0, 100], [58, 100]])
  const corner = [...line, ...Array.from({ length: 10 }, (_, i) => [58, 100 + (i + 1) * 3])]
  assert.deepEqual(simplify(corner), [[0, 100], [58, 100], [58, 130]])
  const h = parseHash('#day/2026-12-10/1500/' + encodePaths(paths), '2026-12-15')
  assert.deepEqual(decodePaths(h.digs), paths)
})

test('a plain sheepdog can pen the flock on every field', () => {
  for (const day of days(6, '2026-12-10')) {
    const f = makeField(day)
    const best = solve(f, { tries: 2 })
    assert.ok(best.penned >= 11, day + ': the bot only penned ' + best.penned)
    assert.equal(play(f, best.paths).score, best.score)
    for (const s of best.herd.sheep) if (s.penned) assert.ok(inPen(f.pen, s.x, s.y))
  }
})
