import test from 'node:test'
import assert from 'node:assert/strict'
import { makeReef, blocked, ridgeY, AH, SIBLINGS, RIDGES } from '../src/reef.js'
import { newSwim, setPath, pathLeft, checkPath, step, play, scoreOf, validStep, LIMIT } from '../src/swim.js'
import { encodeSteps, decodeSteps } from '../src/codec.js'
import { dayShift, parseHash } from '../src/rng.js'
import { solve, route } from '../src/solver.js'
import { shareText, fishLine } from '../src/store.js'

const days = (n, from = '2026-12-01') => Array.from({ length: n }, (_, i) => dayShift(from, i))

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

test('the same paths always swim the same way', () => {
  const f = makeReef('2026-12-15')
  const p = route(f, f.siblings.slice(0, 2))
  const a = play(f, [p, null, null]),
    b = play(f, [p, null, null])
  assert.ok(a.finished)
  assert.equal(a.score, b.score)
  assert.equal(a.swim.tick, b.swim.tick)
  assert.deepEqual(
    a.swim.fish.map((m) => m.state),
    b.swim.fish.map((m) => m.state),
  )
})

test('the reef pauses at each ridge, and carrying on keeps the path', () => {
  const f = makeReef('2026-12-12')
  const p = solve(f).steps[0]
  const s = newSwim(f)
  setPath(s, p)
  const stops = []
  for (let t = 0; t < LIMIT + 5; t++) {
    const why = step(f, s)
    if (!why) continue
    stops.push(why)
    if (why === 'done') break
    assert.ok(s.y < ridgeY(f, s.ridge - 1, s.x), 'paused before the ridge was crossed')
    assert.ok(pathLeft(s).length >= 2, 'nothing left of the path at a ridge')
  }
  assert.deepEqual(stops, ['ridge', 'ridge', 'done'])
  assert.equal(scoreOf(s), play(f, [p, null, null]).score)
})

test('a good route brings most of the family home, and doing nothing clever scores less', () => {
  let better = 0
  for (const day of days(12, '2026-11-01')) {
    const f = makeReef(day)
    const best = solve(f)
    assert.ok(best, day + ': the solver found nothing')
    assert.ok(best.home >= 3, day + ': only ' + best.home + ' home at best')
    const direct = play(f, [route(f, []), null, null])
    assert.ok(direct.finished, day)
    assert.ok(direct.score <= best.score, day)
    if (best.score > direct.score + 150) better++
  }
  assert.ok(better >= 10, 'gathering the family should usually pay')
})

test('a path through coral, or far from the minnow, is refused', () => {
  const f = makeReef('2026-12-15')
  const s = newSwim(f)
  assert.ok(!checkPath(f, s, [[s.x, s.y]]).ok)
  const far = [
    [s.x + 60, s.y - 10],
    [s.x + 60, s.y - 60],
  ]
  assert.ok(!checkPath(f, s, far).ok)
  // Straight up from the start runs into a ridge somewhere on most reefs.
  let refused = 0
  for (const day of days(20)) {
    const g = makeReef(day)
    const t = newSwim(g)
    const up = [
      [Math.round(t.x), Math.round(t.y)],
      [Math.round(t.x), 6],
    ]
    const c = checkPath(g, t, up)
    if (!c.ok) {
      refused++
      assert.ok(c.error, day)
      assert.equal(play(g, [up, null, null]), null, day)
    }
  }
  assert.ok(refused >= 12, 'straight lines get through too often: ' + refused)
})

test('paths survive the trip through a link', () => {
  const f = makeReef('2026-12-15')
  const p = route(f, f.siblings.slice(1, 3))
  const steps = [p, null, [[10, 20], [30, 40]]]
  const code = encodeSteps(steps)
  assert.match(code, /^[A-Za-z0-9_.~-]+$/)
  const back = decodeSteps(code)
  assert.deepEqual(back[0], p)
  assert.equal(back[1], null)
  assert.deepEqual(back[2], [[10, 20], [30, 40]])
  assert.ok(back.every(validStep))
  assert.equal(decodeSteps('~~~~'), null)
  assert.equal(decodeSteps('!!'), null)
  const res = play(f, decodeSteps(encodeSteps([p, null, null])))
  assert.equal(res.score, play(f, [p, null, null]).score)
  const h = parseHash('#day/2026-12-14/412/' + encodeSteps([p]), '2026-12-15')
  assert.equal(h.day, '2026-12-14')
  assert.equal(h.target, 412)
  assert.deepEqual(decodeSteps(h.digs)[0], p)
  assert.equal(parseHash('#day/2027-01-01/9', '2026-12-15').day, '2026-12-15')
})

test('play refuses broken input', () => {
  const f = makeReef('2026-12-15')
  assert.equal(play(f, []), null)
  assert.equal(play(f, [null]), null)
  assert.equal(play(f, 'nope'), null)
  assert.equal(play(f, [[[1.5, 2]]]), null)
  const p = route(f, [])
  assert.equal(play(f, [p, null, null, null]), null)
})

test('the share text shows who got home', () => {
  assert.equal(fishLine(3, 2, 6), '🐟🐟🐟🦴🦴·')
  const text = shareText({ title: 'Dec 15', score: 423, home: 4, eaten: 1, total: 6, url: 'https://x.test/#day/2026-12-15/423' })
  assert.match(text, /Minnow · Dec 15/)
  assert.match(text, /4 of 6 home · 423 points/)
  assert.ok(text.endsWith('https://x.test/#day/2026-12-15/423'))
})
