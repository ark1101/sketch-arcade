import test from 'node:test'
import assert from 'node:assert/strict'
import { makeField, fenceY, SHEEP, AW, AH, inPen } from '../src/field.js'
import { newHerd, step, progress, play, scoreOf, beyond, recorder, LIMIT, TPS, BARK, BARK_COOL, STOP, BARK_CMD } from '../src/flock.js'
import { encodeLog, decodeLog } from '../src/codec.js'
import { verify } from '../src/verify.js'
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

test('a run replays exactly from its input log', () => {
  const f = makeField('2026-12-15')
  const best = solve(f, { tries: 1 })
  const a = play(f, best.log),
    b = play(f, best.log)
  assert.equal(JSON.stringify(a.herd.sheep), JSON.stringify(b.herd.sheep))
  assert.equal(a.score, best.score)
  assert.equal(verify('2026-12-15', encodeLog(best.log)), best.score)
})

test('sheep cannot get through a fence except at the gate', () => {
  const f = makeField('2026-12-15')
  const fence = f.fences[0]
  const h = newHerd(f)
  // Drive the flock straight up into the fence, far from the gate.
  const x = fence.gx < AW / 2 ? AW - 40 : 40
  step(f, h, { to: [x, 290] })
  for (let t = 0; t < 80; t++) step(f, h)
  step(f, h, { to: [x, Math.round(fenceY(fence, x)) + 30] })
  for (let t = 0; t < 600; t++) step(f, h)
  for (const s of h.sheep) {
    if (Math.abs(s.x - fence.gx) < 20) continue
    assert.ok(!beyond(fence, s), 'a sheep slipped through the fence at x ' + s.x.toFixed(1))
  }
})

test('the dog runs where you point and lies down there; a bark scatters the sheep near her', () => {
  const f = makeField('2026-12-15')
  const h = newHerd(f)
  step(f, h, { to: [f.dog[0], f.dog[1] - 20] })
  for (let t = 0; t < 30; t++) step(f, h)
  assert.deepEqual([h.dog.x, h.dog.y], [f.dog[0], f.dog[1] - 20])
  assert.equal(h.dog.tx, null)
  // Put a sheep beside her and bark.
  const s = h.sheep[0]
  s.x = h.dog.x + 10
  s.y = h.dog.y
  s.vx = s.vy = 0
  s.alarm = 0
  step(f, h, { bark: true })
  assert.equal(s.alarm > 0.9, true)
  assert.ok(s.vx > 0, 'pushed away from the dog')
  assert.equal(h.dog.cool, BARK_COOL - 1)
  // Too soon to bark again.
  const before = h.dog.barked
  step(f, h, { bark: true })
  assert.equal(h.dog.barked, before)
})

test('progress: each gate, the time limit, and everyone home', () => {
  const f = makeField('2026-12-15')
  const g = newHerd(f)
  for (const s of g.sheep) s.y = fenceY(f.fences[0], s.x) - 10
  assert.equal(progress(f, g), 'gate')
  assert.equal(g.gate, 1)
  const t = newHerd(f)
  t.tick = LIMIT
  assert.equal(progress(f, t), 'time')
  const p = newHerd(f)
  for (const s of p.sheep) s.penned = 1
  assert.equal(progress(f, p), 'done')
  assert.equal(scoreOf(p).score, SHEEP * 100 + Math.floor(LIMIT / TPS) * 5)
})

test('the input log survives a share link, and junk does not', () => {
  const log = [
    [1, 120, 280],
    [6, 124, 270],
    [40, STOP],
    [41, BARK_CMD],
    [90, 0, 304],
    [95, 240, 0],
  ]
  const code = encodeLog(log)
  assert.match(code, /^[A-Za-z0-9_~-]+$/)
  assert.deepEqual(decodeLog(code), log)
  assert.equal(decodeLog(''), null)
  assert.equal(decodeLog('AKAU'), null, 'an old-style code is not a run')
  assert.equal(decodeLog('2~!'), null)
  assert.equal(decodeLog('2~A'), null, 'a run point with no coordinates')
  assert.equal(play(makeField('2026-12-15'), [[5, 1, 1], [2, 1, 1]]), null, 'ticks must not go backwards')
  // The recorder only notes changes, and not too often.
  const rec = recorder()
  rec.note(1, [100, 100], false)
  rec.note(2, [101, 100], false)
  rec.note(3, [140, 100], false)
  rec.note(6, [140, 100], false)
  rec.note(7, null, true)
  assert.deepEqual(rec.log, [[1, 100, 100], [6, 140, 100], [7, STOP], [7, BARK_CMD]])
  const h = parseHash('#day/2026-12-10/1500/' + code, '2026-12-15')
  assert.deepEqual(decodeLog(h.digs), log)
})

test('a plain sheepdog can pen the flock on every field, live', () => {
  for (const day of days(6, '2026-12-10')) {
    const f = makeField(day)
    const best = solve(f, { tries: 3 })
    assert.ok(best.penned >= 11, day + ': the bot only penned ' + best.penned)
    assert.equal(play(f, best.log).score, best.score)
    assert.ok(encodeLog(best.log).length < 4000, 'the share code fits the board')
    for (const s of best.herd.sheep) if (s.penned) assert.ok(inPen(f.pen, s.x, s.y))
  }
})
