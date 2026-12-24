import test from 'node:test'
import assert from 'node:assert/strict'
import { makeReef, blocked, ridgeY, AH, SIBLINGS, RIDGES, CLEAR_FROM, CLEAR_R, clearStart } from '../src/reef.js'
import { newSwim, step, stepLog, play, scoreOf, recorder, validLog, LIMIT, STOP, DART, DART_COOL, SPEED, GAP, STEP } from '../src/swim.js'
import { encodeLog, decodeLog } from '../src/codec.js'
import { dayShift, parseHash } from '../src/rng.js'
import { solve, route, swimPath } from '../src/solver.js'
import { shareText, fishLine, validSave } from '../src/store.js'

const days = (n, from = '2026-12-01') => Array.from({ length: n }, (_, i) => dayShift(from, i))

// A minnow that waits at the start, steering nowhere: how many seconds it lasts.
function waitAtStart(f, secs = 60) {
  const s = newSwim(f)
  for (let t = 0; t < secs * 30; t++) {
    step(f, s, null)
    if (s.eaten) return t / 30
  }
  return null
}

test('from CLEAR_FROM, no barracuda can spot a minnow waiting at the start', () => {
  assert.equal(clearStart('2026-12-27'), false)
  assert.equal(clearStart(CLEAR_FROM), true)
  assert.equal(clearStart('practice:abc'), true)
  for (const d of [...days(120, CLEAR_FROM), 'practice:abc', 'practice:zz9']) {
    const f = makeReef(d)
    for (const b of f.barracudas) {
      // Its whole beat stays out of sight of the start, or the start is behind it.
      const near = Math.min(...[0, 0.25, 0.5, 0.75, 1].map((k) => Math.hypot(b.ax + (b.bx - b.ax) * k - f.start.x, b.ay + (b.by - b.ay) * k - f.start.y)))
      assert.ok(near >= CLEAR_R, d + ': a beat passes ' + near.toFixed(1) + ' px from the start')
    }
    assert.equal(waitAtStart(f), null, d + ': a minnow waiting at the start was eaten')
  }
})

test('days before CLEAR_FROM keep their reef, barracuda by the start and all', () => {
  // 21 December 2026 had a barracuda over the start that ate a waiting minnow
  // in about six seconds; its runs must replay as they were played.
  const t = waitAtStart(makeReef('2026-12-21'), 20)
  assert.ok(t != null && t < 10)
})

test('the same day always builds the same reef', () => {
  const a = makeReef('2026-12-15'),
    b = makeReef('2026-12-15')
  assert.deepEqual(a, b)
  assert.notDeepEqual(a.siblings, makeReef('2026-12-16').siblings)
})

test('every reef is fair', () => {
  for (const day of days(60)) {
    const f = makeReef(day)
    assert.equal(f.siblings.length, SIBLINGS, day)
    assert.equal(f.ridges.length, RIDGES, day)
    assert.ok(f.start.y > f.home.y + 200, day + ': home is too close')
    assert.ok(!blocked(f, f.start.x, f.start.y), day + ': the minnow starts in coral')
    assert.ok(!blocked(f, f.home.x, f.home.y), day + ': home is in coral')
    for (const s of f.siblings) {
      assert.ok(!blocked(f, s.x, s.y), day + ': a lost fish is stuck in coral')
      assert.ok(s.y > 10 && s.y < AH - 10, day)
    }
    // Some route home exists, even if it brings nobody along.
    assert.ok(route(f, []), day + ': no way home')
  }
})

test('the same input always swims the same way, through a share link too', () => {
  const f = makeReef('2026-12-15')
  const { log, score, swim } = swimPath(f, route(f, f.siblings.slice(0, 2)))
  assert.ok(validLog(log))
  const code = encodeLog(log)
  assert.ok(code.startsWith('2~') && code.length < 1500, 'code is ' + code.length)
  assert.deepEqual(decodeLog(code), log)
  const a = play(f, log),
    b = play(f, decodeLog(code))
  assert.ok(a.finished)
  assert.equal(a.score, score)
  assert.equal(b.score, score)
  assert.equal(a.used, log.length)
  assert.equal(a.swim.tick, swim.tick)
  assert.deepEqual(
    a.swim.fish.map((m) => m.state),
    swim.fish.map((m) => m.state),
  )
  // Swum part way, then on through the log a tick at a time, it's the same swim.
  const half = play(f, log, 100).swim
  let i = log.findIndex((e) => e[0] > 100),
    why = null
  if (i < 0) i = log.length
  while (why !== 'done') [i, why] = stepLog(f, half, log, i)
  assert.equal(scoreOf(half), score)
})

test('the minnow swims to where you point and stops there', () => {
  const f = makeReef('2026-12-15')
  const s = newSwim(f)
  // A clear spot a little way off.
  let to = null
  for (let dy = 10; dy < 60 && !to; dy += 2)
    for (const dx of [0, 6, -6, 12, -12]) if (!blocked(f, s.x + dx, s.y - dy, 4)) to = [Math.round(s.x + dx), Math.round(s.y - dy)]
  step(f, s, { to })
  for (let k = 0; k < 120; k++) step(f, s)
  assert.ok(Math.abs(s.x - to[0]) + Math.abs(s.y - to[1]) < 0.01, 'never got there')
  assert.equal(s.tx, null)
  const at = [s.x, s.y]
  step(f, s)
  assert.deepEqual([s.x, s.y], at, 'it should hover')
})

test('coral stops the minnow: it slides along, never through', () => {
  for (const day of days(15)) {
    const f = makeReef(day)
    const s = newSwim(f)
    step(f, s, { to: [Math.round(s.x), 4] })
    for (let k = 0; k < 400; k++) {
      step(f, s)
      assert.ok(!blocked(f, s.x, s.y), day + ': swam into coral')
    }
  }
})

test('a dart is quick, then has to wait', () => {
  const f = makeReef('2026-12-15')
  const far = (st) => {
    const s = newSwim(f)
    step(f, s, { to: [Math.round(s.x), Math.round(s.y) - 40], dart: st })
    for (let k = 0; k < 8; k++) step(f, s)
    return f.start.y - s.y
  }
  const plain = far(false),
    dart = far(true)
  assert.ok(dart > plain * 1.6, 'a dart should go further: ' + dart + ' vs ' + plain)
  const s = newSwim(f)
  step(f, s, { dart: true })
  const darted = s.darted
  step(f, s, { dart: true })
  assert.equal(s.darted, darted, 'darted again too soon')
  for (let k = 0; k < DART_COOL; k++) step(f, s)
  step(f, s, { dart: true })
  assert.notEqual(s.darted, darted)
})

test('the family follows in the minnow’s wake, evenly spaced', () => {
  const f = makeReef('2026-12-15')
  const r = solve(f)
  assert.ok(r.home >= 3)
  // Run it again and look at the line once a few have joined.
  const s = newSwim(f)
  let i = 0
  while (s.fish.filter((m) => m.state === 'swim').length < 3 && s.tick < LIMIT) [i] = stepLog(f, s, r.log, i)
  for (let k = 0; k < 30; k++) [i] = stepLog(f, s, r.log, i)
  const line = s.fish.filter((m) => m.state === 'swim')
  for (let k = 1; k < line.length; k++) {
    const d = Math.sqrt((line[k].x - line[k - 1].x) ** 2 + (line[k].y - line[k - 1].y) ** 2)
    assert.ok(d <= GAP * STEP + 0.5, 'too far apart: ' + d)
  }
})

test('a good route brings most of the family home, and doing nothing clever scores less', () => {
  let better = 0
  for (const day of days(12, '2026-11-01')) {
    const f = makeReef(day)
    const best = solve(f)
    assert.ok(best, day + ': the solver found nothing')
    assert.ok(best.home >= 3, day + ': only ' + best.home + ' home at best')
    const direct = swimPath(f, route(f, []))
    assert.ok(direct.score <= best.score, day)
    if (best.score > direct.score + 150) better++
  }
  assert.ok(better >= 10, 'gathering the family should usually pay')
})

test('crossing a ridge is noted, and the swim ends when everyone is home', () => {
  const f = makeReef('2026-12-12')
  const r = solve(f)
  const s = newSwim(f)
  let i = 0,
    why = null
  const stops = []
  while (why !== 'done') {
    ;[i, why] = stepLog(f, s, r.log, i)
    if (why) stops.push(why)
  }
  assert.deepEqual(stops, ['ridge', 'ridge', 'done'])
  assert.ok(s.fish.every((m) => m.state === 'home' || m.state === 'eaten'))
})

test('junk, old codes and broken logs are refused', () => {
  const f = makeReef('2026-12-15')
  for (const bad of ['', 'AKAUK~~', '2~!', '2~_', 7, null]) assert.equal(decodeLog(bad), null, String(bad))
  assert.equal(play(f, 'nope'), null)
  assert.equal(play(f, [[0, 3, 3]]), null)
  assert.equal(play(f, [[5, 3, 3], [4, STOP]]), null)
  assert.equal(play(f, [[5, 999, 3]]), null)
  assert.equal(play(f, [[LIMIT + 1, DART]]), null)
  assert.ok(play(f, []), 'doing nothing is a swim')
  assert.equal(validSave({ steps: [[[1, 2]]] }), false)
  assert.equal(validSave({ steps: [[[1, 2]]], done: true, score: 300 }), true)
  assert.equal(validSave({ log: [[3, 8, 9]], tick: 40 }), true)
  const h = parseHash('#day/2026-12-14/412/2~ABC', '2026-12-15')
  assert.equal(h.day, '2026-12-14')
  assert.equal(h.target, 412)
  assert.equal(h.digs, '2~ABC')
})

test('the recorder keeps the log small', () => {
  const rec = recorder()
  assert.deepEqual(rec.note(1, [10, 10], false), { to: [10, 10] })
  assert.deepEqual(rec.note(2, [11, 10], false), {}, 'hardly moved')
  assert.deepEqual(rec.note(3, [20, 10], false), {}, 'too soon')
  assert.deepEqual(rec.note(4, [20, 10], true), { to: [20, 10], dart: true })
  assert.deepEqual(rec.note(5, null, false), { stop: true })
  assert.deepEqual(rec.log, [[1, 10, 10], [4, 20, 10], [4, DART], [5, STOP]])
  const again = recorder(rec.log)
  assert.deepEqual(again.note(6, [20, 10], false), { to: [20, 10] }, 'after a stop, any point is news')
})

test('the share text shows who got home', () => {
  assert.equal(fishLine(3, 2, 6), '🐟🐟🐟🦴🦴·')
  const text = shareText({ title: 'Dec 15', score: 423, home: 4, eaten: 1, total: 6, url: 'https://x.test/#day/2026-12-15/423' })
  assert.match(text, /Minnow · Dec 15/)
  assert.match(text, /4 of 6 home · 423 points/)
  assert.ok(text.endsWith('https://x.test/#day/2026-12-15/423'))
})
